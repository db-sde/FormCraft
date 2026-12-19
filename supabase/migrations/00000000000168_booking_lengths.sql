-- P2 bug list HF-90: a booking type can offer several meeting lengths
-- (for example 15, 30 and 60 minutes). `duration_minutes` stays the
-- default; `other_durations` are the others a respondent may pick. The
-- booking holds the chosen length, so its end time, buffers, emails and
-- calendar event follow it. Safe to run twice.

alter table public.booking_types
  add column if not exists other_durations integer[] not null default '{}';

alter table public.booking_types
  drop constraint if exists booking_types_other_durations_check;
alter table public.booking_types
  add constraint booking_types_other_durations_check check (
    cardinality(other_durations) <= 5
    and 5 <= all (other_durations)
    and 480 >= all (other_durations)
  );

comment on column public.booking_types.other_durations is
  'Other meeting lengths (minutes) a respondent may choose, besides duration_minutes.';

-- book_slot takes the chosen length; the old signature goes so there's
-- one function to grant.
drop function if exists public.book_slot(uuid, uuid[], timestamptz, uuid, uuid, text, text, text, text, uuid);

create or replace function public.book_slot(
  p_booking_type_id uuid,
  p_host_ids uuid[],
  p_starts_at timestamptz,
  p_form_id uuid,
  p_response_id uuid,
  p_attendee_name text,
  p_attendee_email text,
  p_attendee_time_zone text,
  p_manage_token_hash text,
  p_rescheduled_from uuid default null,
  p_duration_minutes integer default null
)
returns table (id uuid, host_id uuid, starts_at timestamptz, ends_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  t public.booking_types;
  v_end timestamptz;
  v_host uuid;
  v_try integer;
begin
  select * into t from public.booking_types bt where bt.id = p_booking_type_id and bt.archived_at is null;
  if not found then
    raise exception 'booking type not found';
  end if;
  -- The length the respondent chose, if it's one this type offers.
  if p_duration_minutes is not null
     and p_duration_minutes <> t.duration_minutes
     and not (p_duration_minutes = any (t.other_durations)) then
    raise exception 'length not offered';
  end if;
  v_end := p_starts_at + make_interval(mins => coalesce(p_duration_minutes, t.duration_minutes));

  begin
    update public.bookings b set status = 'cancelled', cancelled_at = now(), cancelled_by = 'system'
      where b.status = 'pending' and b.created_at < now() - interval '15 minutes'
        and b.host_id = any (p_host_ids);
  exception when deadlock_detected then
    -- Another request is lapsing the same holds; it will finish them.
    null;
  end;

  foreach v_host in array p_host_ids loop
    v_try := 0;
    loop
      v_try := v_try + 1;
      begin
        return query
          insert into public.bookings as b (
            booking_type_id, host_id, form_id, response_id, starts_at, ends_at, blocked,
            attendee_name, attendee_email, attendee_time_zone, manage_token_hash, rescheduled_from
          ) values (
            p_booking_type_id, v_host, p_form_id, p_response_id, p_starts_at, v_end,
            tstzrange(
              p_starts_at - make_interval(mins => t.buffer_before_minutes),
              v_end + make_interval(mins => t.buffer_after_minutes),
              '[)'
            ),
            p_attendee_name, p_attendee_email, p_attendee_time_zone, p_manage_token_hash, p_rescheduled_from
          )
          returning b.id, b.host_id, b.starts_at, b.ends_at;
        return;
      exception
        when exclusion_violation then
          -- That host is taken; try the next.
          exit;
        when deadlock_detected then
          -- Racing another request for this host: ours was undone, so
          -- theirs can finish. Try this host again, then move on.
          exit when v_try >= 3;
          perform pg_sleep(0.01 * v_try);
      end;
    end loop;
  end loop;
end;
$$;
revoke all on function public.book_slot(uuid, uuid[], timestamptz, uuid, uuid, text, text, text, text, uuid, integer)
  from public, anon, authenticated;
grant execute on function public.book_slot(uuid, uuid[], timestamptz, uuid, uuid, text, text, text, text, uuid, integer)
  to service_role;
