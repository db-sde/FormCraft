-- P2 spec 11: choices and prefill from a Google Sheet or an Airtable table.
--
-- Both read through a workspace's connected Google Sheets or Airtable
-- account (connector_connections, P2 spec 1). Tokens stay there,
-- encrypted, and are only used by the server.

-- ---- Choices from a sheet ----------------------------------------------
-- One per question. Respondents always get `snapshot`, never a live call,
-- so a slow or broken sheet never slows a form. A failed refresh keeps
-- the last good snapshot.
create table public.choice_sources (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  form_id uuid not null references public.forms (id) on delete cascade,
  question_id text not null check (question_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  -- Null when the connection was removed: the snapshot stays.
  connection_id uuid references public.connector_connections (id) on delete set null,
  provider text not null check (provider in ('google_sheets', 'airtable')),
  -- {spreadsheetId, sheetTitle} or {baseId, tableId}
  locator jsonb not null check (jsonb_typeof(locator) = 'object'),
  -- {labelColumn, valueColumn, where?, sort, limit}
  mapping jsonb not null check (jsonb_typeof(mapping) = 'object'),
  refresh text not null default '15m' check (refresh in ('15m', '1h', 'manual')),
  -- [{id, value, label}], at most 5,000.
  snapshot jsonb check (snapshot is null or jsonb_typeof(snapshot) = 'array'),
  option_count integer not null default 0,
  skipped_duplicates integer not null default 0,
  refreshed_at timestamptz,
  next_refresh_at timestamptz not null default now(),
  last_error text check (last_error is null or char_length(last_error) <= 500),
  -- While refreshes keep failing; the owner is emailed once a day.
  failing_since timestamptz,
  failure_emailed_at timestamptz,
  -- Copied with a duplicated or moved form: off until the owner confirms
  -- the connection in the new workspace.
  paused boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (form_id, question_id)
);

create index choice_sources_due_idx
  on public.choice_sources (next_refresh_at)
  where not paused and refresh <> 'manual';

-- Every option a sheet ever gave a question, so a response keeps the
-- label it was shown after the row leaves the sheet.
create table public.choice_source_options (
  form_id uuid not null references public.forms (id) on delete cascade,
  question_id text not null,
  option_id text not null check (option_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  value text not null check (char_length(value) <= 500),
  label text not null check (char_length(label) <= 500),
  seen_at timestamptz not null default now(),
  primary key (form_id, question_id, option_id)
);

-- ---- Prefill from a sheet ----------------------------------------------
-- A live lookup of one row when the form opens, through the server.
create table public.prefill_sources (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  form_id uuid not null unique references public.forms (id) on delete cascade,
  connection_id uuid references public.connector_connections (id) on delete set null,
  provider text not null check (provider in ('google_sheets', 'airtable')),
  locator jsonb not null check (jsonb_typeof(locator) = 'object'),
  -- {from: 'param'|'hidden'|'signed', name, column}
  key jsonb not null check (jsonb_typeof(key) = 'object'),
  -- [{column, questionId, locked}]
  fields jsonb not null check (jsonb_typeof(fields) = 'array'),
  on_no_match text not null default 'empty' check (on_no_match in ('empty', 'stop')),
  stop_message text check (stop_message is null or char_length(stop_message) <= 300),
  -- Signs ?pf= links (HMAC-SHA256), encrypted for this form. Members
  -- can't read it: owners see it through the app.
  link_secret jsonb not null check (jsonb_typeof(link_secret) = 'object'),
  enabled boolean not null default true,
  paused boolean not null default false,
  last_error text check (last_error is null or char_length(last_error) <= 500),
  failing_since timestamptz,
  failure_emailed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- "Last 7 days: 186 lookups, 7 no match, 0 timeouts". Counts only: keys
-- are personal data and never stored.
create table public.prefill_lookup_days (
  form_id uuid not null references public.forms (id) on delete cascade,
  day date not null,
  lookups integer not null default 0,
  no_match integer not null default 0,
  timeouts integer not null default 0,
  failures integer not null default 0,
  primary key (form_id, day)
);

create function public.count_prefill_lookup(p_form_id uuid, p_outcome text)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.prefill_lookup_days (form_id, day, lookups, no_match, timeouts, failures)
  values (
    p_form_id,
    (now() at time zone 'utc')::date,
    1,
    (p_outcome = 'no_match')::int,
    (p_outcome = 'timeout')::int,
    (p_outcome = 'failed')::int
  )
  on conflict (form_id, day) do update set
    lookups = prefill_lookup_days.lookups + 1,
    no_match = prefill_lookup_days.no_match + excluded.no_match,
    timeouts = prefill_lookup_days.timeouts + excluded.timeouts,
    failures = prefill_lookup_days.failures + excluded.failures;
$$;
revoke all on function public.count_prefill_lookup(uuid, text) from public, anon, authenticated;
grant execute on function public.count_prefill_lookup(uuid, text) to service_role;

-- ---- Access --------------------------------------------------------------
-- Members read; changes go through the server, which checks the
-- manage_integrations permission and the plan first.
alter table public.choice_sources enable row level security;
alter table public.choice_source_options enable row level security;
alter table public.prefill_sources enable row level security;
alter table public.prefill_lookup_days enable row level security;

create policy "mfa: second factor when enrolled" on public.choice_sources as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.choice_source_options as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.prefill_sources as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.prefill_lookup_days as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));

create policy "choice_sources: members read" on public.choice_sources
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "choice_source_options: members read" on public.choice_source_options
  for select to authenticated using (exists (
    select 1 from public.forms f where f.id = form_id and public.is_workspace_member(f.workspace_id)
  ));
create policy "prefill_sources: members read" on public.prefill_sources
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "prefill_lookup_days: members read" on public.prefill_lookup_days
  for select to authenticated using (exists (
    select 1 from public.forms f where f.id = form_id and public.is_workspace_member(f.workspace_id)
  ));

revoke all on public.choice_sources, public.choice_source_options, public.prefill_sources,
  public.prefill_lookup_days from anon, authenticated;
grant select on public.choice_sources, public.choice_source_options,
  public.prefill_lookup_days to authenticated;
grant select (
  id, workspace_id, form_id, connection_id, provider, locator, key, fields, on_no_match,
  stop_message, enabled, paused, last_error, failing_since, created_at, updated_at
) on public.prefill_sources to authenticated;
grant all on public.choice_sources, public.choice_source_options, public.prefill_sources,
  public.prefill_lookup_days to service_role;

-- ---- A form moved to another workspace -------------------------------------
-- Its sources stay with it, paused and without a connection: the old
-- workspace's account must never read for the new one. The snapshot keeps
-- serving until the owner picks a connection in the new workspace.
create function public.pause_sources_on_form_move()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.workspace_id is distinct from old.workspace_id then
    update public.choice_sources
      set workspace_id = new.workspace_id, connection_id = null, paused = true,
          updated_at = now()
      where form_id = new.id;
    update public.prefill_sources
      set workspace_id = new.workspace_id, connection_id = null, paused = true,
          updated_at = now()
      where form_id = new.id;
  end if;
  return new;
end;
$$;
revoke all on function public.pause_sources_on_form_move() from public, anon, authenticated;

create trigger forms_pause_sources_on_move
  after update of workspace_id on public.forms
  for each row execute function public.pause_sources_on_form_move();
