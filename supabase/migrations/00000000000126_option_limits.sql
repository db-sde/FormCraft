-- P2 spec 12: limits per option (P2 + Flywheel pack, 14 Dec 2026).
--
-- An owner caps how many people pick each option of a choice question
-- (20 seats on the Saturday trek). Two people can never take the last
-- place at the same moment: taking places is one function that locks the
-- options' rows in a fixed order and checks room before writing.
--
-- option_limits: one row per limited option of a published form, with
--   the limit and two counters (taken, held), kept in step by a trigger
--   on option_places. Written at publish from the form's own settings.
-- option_places: one row per response and limited option it picked (the
--   spec's option_holds, widened into a ledger). Its foreign key to the
--   response cascades, so a response deleted, or sent to Trash (which
--   copies every row that references a response, then deletes it), gives
--   its places back; restoring it puts them back.

-- ---------------------------------------------------------------------
-- 1. Tables
-- ---------------------------------------------------------------------
create table public.option_limits (
  form_id uuid not null references public.forms (id) on delete cascade,
  question_id text not null check (length(question_id) between 1 and 64),
  option_id text not null check (length(option_id) between 1 and 64),
  max_count integer not null check (max_count between 1 and 1000000),
  taken integer not null default 0 check (taken >= 0),
  held integer not null default 0 check (held >= 0),
  -- When confirmed places reached the limit; cleared when one comes back.
  -- "Email me when an option fills up" and the option.full webhook are
  -- sent once per filling (filled_at newer than fill_notified_at).
  filled_at timestamptz,
  fill_notified_at timestamptz,
  primary key (form_id, question_id, option_id)
);

create table public.option_places (
  response_id uuid not null references public.responses (id) on delete cascade,
  form_id uuid not null references public.forms (id) on delete cascade,
  question_id text not null check (length(question_id) between 1 and 64),
  option_id text not null check (length(option_id) between 1 and 64),
  qty integer not null check (qty between 1 and 1000000),
  -- held: taken for a while (during submit, or until paid); taken:
  -- confirmed; lapsed: a hold that ran out or a payment that failed
  -- (kept so a late payment can try to take the place again).
  state text not null check (state in ('held', 'taken', 'lapsed')),
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (response_id, question_id, option_id),
  check (state <> 'held' or expires_at is not null)
);
create index option_places_option_idx
  on public.option_places (form_id, question_id, option_id);
create index option_places_holds_idx
  on public.option_places (expires_at) where state = 'held';

alter table public.option_limits enable row level security;
alter table public.option_places enable row level security;

-- Members see their forms' counts (the builder's "17 of 20 taken").
-- Counts only: who took a place is in option_places, server-side only.
create policy "option_limits: members read" on public.option_limits
  for select to authenticated
  using (exists (
    select 1 from public.forms f
     where f.id = option_limits.form_id and public.is_workspace_member(f.workspace_id)
  ));
create policy "mfa: second factor when enrolled" on public.option_limits as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.option_places as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));

revoke all on public.option_limits from anon, authenticated;
grant select on public.option_limits to authenticated;
revoke all on public.option_places from anon, authenticated;
grant all on public.option_limits, public.option_places to service_role;

-- ---------------------------------------------------------------------
-- 2. The counters follow the ledger
-- ---------------------------------------------------------------------
create function private.option_places_counted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_taken integer;
  v_held integer;
begin
  if tg_op in ('DELETE', 'UPDATE') and old.state in ('held', 'taken') then
    v_taken := case when old.state = 'taken' then old.qty else 0 end;
    v_held := case when old.state = 'held' then old.qty else 0 end;
    update public.option_limits l
       set taken = greatest(0, l.taken - v_taken),
           held = greatest(0, l.held - v_held),
           filled_at = case when greatest(0, l.taken - v_taken) >= l.max_count
                            then l.filled_at end
     where l.form_id = old.form_id and l.question_id = old.question_id
       and l.option_id = old.option_id;
  end if;
  if tg_op in ('INSERT', 'UPDATE') and new.state in ('held', 'taken') then
    v_taken := case when new.state = 'taken' then new.qty else 0 end;
    v_held := case when new.state = 'held' then new.qty else 0 end;
    update public.option_limits l
       set taken = l.taken + v_taken,
           held = l.held + v_held,
           filled_at = case when l.taken + v_taken >= l.max_count
                            then coalesce(l.filled_at, now()) end
     where l.form_id = new.form_id and l.question_id = new.question_id
       and l.option_id = new.option_id;
  end if;
  return null;
end;
$$;

create trigger option_places_counted
  after insert or update or delete on public.option_places
  for each row execute function private.option_places_counted();

-- ---------------------------------------------------------------------
-- 3. Taking places
-- ---------------------------------------------------------------------
-- p_items: [{"q": question id, "o": option id, "n": places}], the limited
-- options this response picked. All or nothing: the options' rows are
-- locked in a fixed order (question, then option), so two submits can't
-- deadlock or both take the last place. Returns the options without
-- enough room (nothing is taken then); no rows means taken.
-- Places are held until p_hold_until: the caller confirms them once the
-- response is complete (or, for a form that takes payment, once paid).
-- A response that already holds places (a retried submit) keeps them.
create function public.take_option_places(
  p_response uuid,
  p_items jsonb,
  p_hold_until timestamptz
)
returns table (out_question text, out_option text, out_left integer)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_form uuid;
  v_item record;
  v_left integer;
  v_short boolean := false;
begin
  select r.form_id into v_form from public.responses r where r.id = p_response for update;
  if v_form is null then
    raise exception 'no such response' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.option_places p
              where p.response_id = p_response and p.state in ('held', 'taken')) then
    return;
  end if;

  drop table if exists pg_temp.wanted_places;
  create temporary table wanted_places on commit drop as
    select x.q, x.o, greatest(1, least(1000000, coalesce(x.n, 1))) as n
      from jsonb_to_recordset(coalesce(p_items, '[]'::jsonb)) as x (q text, o text, n integer)
     where x.q is not null and x.o is not null;

  -- Lock every option involved, in one fixed order.
  perform 1 from public.option_limits l
    join pg_temp.wanted_places w on w.q = l.question_id and w.o = l.option_id
   where l.form_id = v_form
   order by l.question_id, l.option_id
   for update of l;

  -- Holds that ran out don't count (the minute job clears them too).
  update public.option_places p set state = 'lapsed'
    from pg_temp.wanted_places w
   where p.form_id = v_form and p.question_id = w.q and p.option_id = w.o
     and p.state = 'held' and p.expires_at < now();

  for v_item in
    select w.q, w.o, w.n, l.max_count - l.taken - l.held as room
      from pg_temp.wanted_places w
      join public.option_limits l
        on l.form_id = v_form and l.question_id = w.q and l.option_id = w.o
     order by w.q, w.o
  loop
    if v_item.room < v_item.n then
      v_short := true;
      out_question := v_item.q;
      out_option := v_item.o;
      out_left := greatest(v_item.room, 0);
      return next;
    end if;
  end loop;
  if v_short then
    return;
  end if;

  -- A fresh attempt replaces this response's lapsed places.
  delete from public.option_places p where p.response_id = p_response;
  insert into public.option_places (response_id, form_id, question_id, option_id, qty, state, expires_at)
  select p_response, v_form, w.q, w.o, w.n, 'held', coalesce(p_hold_until, now() + interval '10 minutes')
    from pg_temp.wanted_places w
   where exists (select 1 from public.option_limits l
                  where l.form_id = v_form and l.question_id = w.q and l.option_id = w.o);
  return;
end;
$$;

-- Locks a response's options in the fixed order, before changing them.
create function private.lock_response_options(p_response uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  select null from (
    select 1 from public.option_limits l
      join public.option_places p
        on p.form_id = l.form_id and p.question_id = l.question_id and p.option_id = l.option_id
     where p.response_id = p_response
     order by l.question_id, l.option_id
       for update of l
  ) locked;
$$;

-- The response is complete (no payment due): its held places are taken.
create function public.confirm_option_places(p_response uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  perform private.lock_response_options(p_response);
  update public.option_places
     set state = 'taken', expires_at = null
   where response_id = p_response and state = 'held';
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Gives back a response's held places. p_forget (the submit didn't go
-- through): the rows go. Otherwise (a payment failed or was cancelled)
-- they lapse, so paying later can try again.
create function public.release_option_places(p_response uuid, p_forget boolean)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  perform private.lock_response_options(p_response);
  if p_forget then
    delete from public.option_places where response_id = p_response and state <> 'taken';
  else
    update public.option_places set state = 'lapsed'
     where response_id = p_response and state = 'held';
  end if;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Payment confirmed: held places are taken. Places whose hold ran out
-- are taken again if there's still room. 'ok', 'none' (nothing limited)
-- or 'full' (a lapsed place couldn't be taken: the caller refunds).
create function public.pay_option_places(p_response uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row record;
begin
  if not exists (select 1 from public.option_places where response_id = p_response) then
    return 'none';
  end if;
  perform private.lock_response_options(p_response);
  update public.option_places
     set state = 'taken', expires_at = null
   where response_id = p_response and state = 'held';
  if not exists (select 1 from public.option_places
                  where response_id = p_response and state = 'lapsed') then
    return 'ok';
  end if;
  -- Others' holds that ran out don't count against this one.
  update public.option_places o set state = 'lapsed'
    from public.option_places mine
   where mine.response_id = p_response and mine.state = 'lapsed'
     and o.form_id = mine.form_id and o.question_id = mine.question_id
     and o.option_id = mine.option_id and o.state = 'held' and o.expires_at < now();
  for v_row in
    select p.question_id, p.option_id, p.qty, l.max_count - l.taken - l.held as room
      from public.option_places p
      join public.option_limits l
        on l.form_id = p.form_id and l.question_id = p.question_id and l.option_id = p.option_id
     where p.response_id = p_response and p.state = 'lapsed'
  loop
    if v_row.room < v_row.qty then
      return 'full';
    end if;
  end loop;
  update public.option_places
     set state = 'taken', expires_at = null
   where response_id = p_response and state = 'lapsed';
  return 'ok';
end;
$$;

-- The once-a-minute job: holds past their time go back, one option at a
-- time, each locked first (the same order as taking).
create function public.expire_option_holds()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_opt record;
  v_count integer := 0;
  v_rows integer;
begin
  for v_opt in
    select distinct p.form_id, p.question_id, p.option_id
      from public.option_places p
     where p.state = 'held' and p.expires_at < now()
     order by p.form_id, p.question_id, p.option_id
     limit 500
  loop
    perform 1 from public.option_limits l
     where l.form_id = v_opt.form_id and l.question_id = v_opt.question_id
       and l.option_id = v_opt.option_id
       for update;
    update public.option_places set state = 'lapsed'
     where form_id = v_opt.form_id and question_id = v_opt.question_id
       and option_id = v_opt.option_id and state = 'held' and expires_at < now();
    get diagnostics v_rows = row_count;
    v_count := v_count + v_rows;
  end loop;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Limits from the published form
-- ---------------------------------------------------------------------
-- p_limits: [{"q", "o", "max", "count_from"}] for every limited option of
-- the version just published. Options no longer limited lose their row
-- (their responses stay). An option limited for the first time counts
-- what it already has: its ledger rows, then completed responses that
-- picked it and have none yet (count_from: the number question whose
-- answer is the places; empty or skipped counts 1).
create function public.sync_option_limits(p_form uuid, p_limits jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item record;
begin
  delete from public.option_limits l
   where l.form_id = p_form
     and not exists (
       select 1 from jsonb_to_recordset(coalesce(p_limits, '[]'::jsonb)) as x (q text, o text)
        where x.q = l.question_id and x.o = l.option_id);

  for v_item in
    select x.q, x.o, greatest(1, least(1000000, x.max)) as max_count, x.count_from
      from jsonb_to_recordset(coalesce(p_limits, '[]'::jsonb))
           as x (q text, o text, max integer, count_from text)
     where x.q is not null and x.o is not null and x.max is not null
     order by x.q, x.o
  loop
    if exists (select 1 from public.option_limits l
                where l.form_id = p_form and l.question_id = v_item.q and l.option_id = v_item.o) then
      -- Raised or lowered: below what's taken just makes it full.
      update public.option_limits l
         set max_count = v_item.max_count,
             filled_at = case when l.taken >= v_item.max_count
                              then coalesce(l.filled_at, now()) end
       where l.form_id = p_form and l.question_id = v_item.q and l.option_id = v_item.o;
      continue;
    end if;

    insert into public.option_limits (form_id, question_id, option_id, max_count, taken, held)
    select p_form, v_item.q, v_item.o, v_item.max_count,
           coalesce(sum(p.qty) filter (where p.state = 'taken'), 0),
           coalesce(sum(p.qty) filter (where p.state = 'held'), 0)
      from public.option_places p
     where p.form_id = p_form and p.question_id = v_item.q and p.option_id = v_item.o;

    insert into public.option_places (response_id, form_id, question_id, option_id, qty, state)
    select r.id, p_form, v_item.q, v_item.o,
           coalesce((
             select greatest(1, least(1000000, floor((n.value #>> '{}')::numeric)))::integer
               from public.answers n
              where n.response_id = r.id and n.question_id = v_item.count_from
                and jsonb_typeof(n.value) = 'number'
           ), 1),
           'taken'
      from public.responses r
      join public.answers a on a.response_id = r.id and a.question_id = v_item.q
     where r.form_id = p_form and r.status = 'completed'
       and not r.is_preview and not r.spam_suspected
       and (a.value = to_jsonb(v_item.o)
            or (jsonb_typeof(a.value) = 'array' and a.value ? v_item.o))
    on conflict (response_id, question_id, option_id) do nothing;

    update public.option_limits l
       set filled_at = case when l.taken >= l.max_count then now() end
     where l.form_id = p_form and l.question_id = v_item.q and l.option_id = v_item.o;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------
-- 5. The nightly check
-- ---------------------------------------------------------------------
-- Rebuilds the counters from the ledger. A difference shouldn't happen;
-- if one is found it's fixed and raised as an ops alert.
create function public.reconcile_option_limits()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_fixed integer;
begin
  with sums as (
    select l.form_id, l.question_id, l.option_id,
           coalesce(sum(p.qty) filter (where p.state = 'taken'), 0)::integer as taken,
           coalesce(sum(p.qty) filter (where p.state = 'held'), 0)::integer as held
      from public.option_limits l
      left join public.option_places p
        on p.form_id = l.form_id and p.question_id = l.question_id and p.option_id = l.option_id
     group by l.form_id, l.question_id, l.option_id
  )
  update public.option_limits l
     set taken = s.taken, held = s.held,
         filled_at = case when s.taken >= l.max_count then coalesce(l.filled_at, now()) end
    from sums s
   where s.form_id = l.form_id and s.question_id = l.question_id and s.option_id = l.option_id
     and (s.taken <> l.taken or s.held <> l.held);
  get diagnostics v_fixed = row_count;
  if v_fixed > 0 then
    perform private.raise_alert(
      'option_limits_drift', 'warning',
      format('%s option limit counters differed from their responses and were rebuilt.', v_fixed),
      jsonb_build_object('fixed', v_fixed));
  end if;
  return v_fixed;
end;
$$;

revoke all on function public.take_option_places(uuid, jsonb, timestamptz) from public, anon, authenticated;
revoke all on function private.lock_response_options(uuid) from public, anon, authenticated;
revoke all on function public.confirm_option_places(uuid) from public, anon, authenticated;
revoke all on function public.release_option_places(uuid, boolean) from public, anon, authenticated;
revoke all on function public.pay_option_places(uuid) from public, anon, authenticated;
revoke all on function public.expire_option_holds() from public, anon, authenticated;
revoke all on function public.sync_option_limits(uuid, jsonb) from public, anon, authenticated;
revoke all on function public.reconcile_option_limits() from public, anon, authenticated;
revoke all on function private.option_places_counted() from public, anon, authenticated;
grant execute on function public.take_option_places(uuid, jsonb, timestamptz) to service_role;
grant execute on function public.confirm_option_places(uuid) to service_role;
grant execute on function public.release_option_places(uuid, boolean) to service_role;
grant execute on function public.pay_option_places(uuid) to service_role;
grant execute on function public.expire_option_holds() to service_role;
grant execute on function public.sync_option_limits(uuid, jsonb) to service_role;
grant execute on function public.reconcile_option_limits() to service_role;

-- Every minute: unpaid holds go back. Nightly: the counters are checked.
-- Pure SQL, so they need no app URL or secret.
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.schedule('haikuform-option-holds', '* * * * *',
      $j$select public.expire_option_holds()$j$);
    perform cron.schedule('haikuform-option-limits-check', '45 3 * * *',
      $j$select public.reconcile_option_limits()$j$);
  end if;
end;
$$;
