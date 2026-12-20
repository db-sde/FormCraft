-- Response numbers (retest HF-45): each completed response of a form gets
-- the next number, 1, 2, 3..., in the order they were sent, so the list,
-- the response page and Trash can say "#12" about the same response.
-- Previews and test responses get none. A deleted response leaves a gap,
-- as an invoice number would; a restored one keeps its number.
--
-- Safe to run twice: every step checks first.

-- The counter lives in its own table, not on forms: updating a form row
-- would move its "edited" time and run its guards on every response.
create table if not exists public.form_response_counters (
  form_id uuid primary key references public.forms (id) on delete cascade,
  last_number integer not null default 0
);
alter table public.form_response_counters enable row level security;
-- No read or write policies: only the numbering function below touches
-- it. The second-factor rule every table carries, all the same.
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'form_response_counters'
      and policyname = 'mfa: second factor when enrolled'
  ) then
    create policy "mfa: second factor when enrolled" on public.form_response_counters as restrictive
      for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
  end if;
end;
$$;
revoke all on table public.form_response_counters from anon, authenticated;

alter table public.responses
  add column if not exists number integer;

comment on column public.responses.number is
  'The form''s own count, in the order responses were completed (1, 2, 3...). Null for unfinished, preview and test responses.';

-- Existing responses: numbered by when they were completed, once.
do $$
begin
  if not exists (select 1 from public.responses where number is not null) then
    with ranked as (
      select id,
             row_number() over (
               partition by form_id
               order by completed_at, started_at, id
             ) as n
      from public.responses
      where status = 'completed' and not is_preview and not is_test
    )
    update public.responses r
       set number = ranked.n
      from ranked
     where r.id = ranked.id;

    insert into public.form_response_counters (form_id, last_number)
    select form_id, max(number)
      from public.responses
     where number is not null
     group by form_id
    on conflict (form_id) do update set last_number = excluded.last_number;
  end if;
end;
$$;

create unique index if not exists responses_form_number_key
  on public.responses (form_id, number)
  where number is not null;

-- The next number, taken under the counter row's lock so two responses
-- completing at once never share one.
create or replace function public.number_completed_response()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.number is not null
     or new.status <> 'completed'
     or new.is_preview
     or new.is_test then
    return new;
  end if;
  insert into public.form_response_counters as c (form_id, last_number)
  values (new.form_id, 1)
  on conflict (form_id) do update set last_number = c.last_number + 1
  returning c.last_number into new.number;
  return new;
end;
$$;

revoke all on function public.number_completed_response() from public, anon, authenticated;

drop trigger if exists responses_number_completed on public.responses;
create trigger responses_number_completed
  before insert or update of status on public.responses
  for each row execute function public.number_completed_response();
