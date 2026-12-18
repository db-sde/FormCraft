-- P3 spec 60: importers for more tools.
--
-- Owners bring forms (and, from API tools, past responses) from
-- Typeform, Jotform, Google Forms, Microsoft Forms, SurveyMonkey, Tally,
-- Wufoo and Formstack. One `imports` row per source form; a batch of
-- forms ticked together shares `batch_id`. The owner's token is kept
-- encrypted (the app's key, P2 spec 1) only while the job runs, at most
-- 6 hours, or while "keep bringing in new responses" is on (30 days).
--
-- Imported past responses carry `import_id` and keep their original
-- submit time; they are written with the restore switch on, so they
-- don't count toward the monthly response limit. Responses brought in
-- by sync carry only `source_response_id` (no `import_id`): they are
-- normal responses and count, notify and sync as usual.

create table public.imports (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  batch_id uuid not null default gen_random_uuid(),
  tool text not null check (tool in ('typeform', 'jotform', 'google_forms', 'microsoft_forms',
                                     'surveymonkey', 'tally', 'wufoo', 'formstack')),
  source_form_id text not null check (length(source_form_id) between 1 and 300),
  source_name text not null default '' check (length(source_name) <= 300),
  form_id uuid references public.forms (id) on delete set null,
  -- The snapshot version imported responses point at (never published).
  form_version_id uuid references public.form_versions (id) on delete set null,
  include_responses boolean not null default false,
  status text not null default 'queued'
    check (status in ('queued', 'running', 'paused_limit', 'done', 'failed', 'undone')),
  -- form: the structure is still to build; responses: paging through
  -- past responses; finished: nothing left but sync.
  phase text not null default 'form' check (phase in ('form', 'responses', 'finished')),
  cursor jsonb,
  -- encryptJson's payload (AES-256-GCM, bound to the import's id).
  token_ciphertext jsonb,
  token_expires_at timestamptz,
  token_deleted_at timestamptz,
  sync_until timestamptz,
  last_synced_at timestamptz,
  locked_until timestamptz,
  counts jsonb not null default '{}',
  error text check (length(error) <= 1000),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  undone_at timestamptz
);
create index imports_workspace_idx on public.imports (workspace_id, created_at desc);
create index imports_batch_idx on public.imports (batch_id);
create index imports_due_idx on public.imports (created_at)
  where status in ('queued', 'running');
create index imports_sync_idx on public.imports (last_synced_at)
  where sync_until is not null and status = 'done';
create index imports_form_idx on public.imports (form_id) where form_id is not null;

create table public.import_items (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  import_id uuid not null references public.imports (id) on delete cascade,
  kind text not null check (kind in ('question', 'logic', 'setting', 'response')),
  source_ref text not null check (length(source_ref) <= 300),
  result text not null check (result in ('imported', 'changed', 'skipped')),
  label text not null default '' check (length(label) <= 1000),
  note text check (length(note) <= 2000),
  -- The Haikuform question, for "Show in builder".
  question_id text check (length(question_id) <= 100)
);
create index import_items_import_idx on public.import_items (import_id, id);
create index import_items_workspace_idx on public.import_items (workspace_id);

alter table public.responses
  add column import_id uuid references public.imports (id) on delete set null,
  add column source_response_id text check (length(source_response_id) <= 200);
create unique index responses_source_response_idx
  on public.responses (form_id, source_response_id)
  where source_response_id is not null;
create index responses_import_idx on public.responses (import_id) where import_id is not null;

-- ---------------------------------------------------------------------
-- Row-level security: members read; every write is the server's
-- (service role). The token column is never granted to members.
-- ---------------------------------------------------------------------
alter table public.imports enable row level security;
alter table public.import_items enable row level security;

create policy "imports: members read" on public.imports
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "mfa: second factor when enrolled" on public.imports as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
revoke all on public.imports from anon, authenticated;
grant select (id, workspace_id, batch_id, tool, source_form_id, source_name, form_id,
              form_version_id, include_responses, status, phase, token_expires_at,
              token_deleted_at, sync_until, last_synced_at, counts, error, created_by,
              created_at, finished_at, undone_at)
  on public.imports to authenticated;
grant all on public.imports to service_role;

create policy "import_items: members read" on public.import_items
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "mfa: second factor when enrolled" on public.import_items as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
revoke all on public.import_items from anon, authenticated;
grant select on public.import_items to authenticated;
grant all on public.import_items to service_role;

-- ---------------------------------------------------------------------
-- Claiming work. Queued and running imports (a crashed step's lock runs
-- out after 5 minutes), at most 2 running at once per workspace; or,
-- with p_sync, finished imports whose sync is due (every 15 minutes).
-- Google and Microsoft links are never claimed: the request that pasted
-- the link builds the form itself.
-- ---------------------------------------------------------------------
create function public.import_claim(p_id uuid, p_limit int, p_sync boolean)
returns setof uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_left int := greatest(coalesce(p_limit, 1), 0);
begin
  if p_sync then
    for r in
      select i.id from public.imports i
      where i.status = 'done'
        and i.sync_until is not null and i.sync_until > now()
        and i.token_ciphertext is not null
        and (p_id is null or i.id = p_id)
        and (i.last_synced_at is null or i.last_synced_at < now() - interval '15 minutes')
        and (i.locked_until is null or i.locked_until < now())
      order by i.last_synced_at nulls first
      for update skip locked
    loop
      exit when v_left <= 0;
      update public.imports set locked_until = now() + interval '5 minutes' where id = r.id;
      v_left := v_left - 1;
      return next r.id;
    end loop;
    return;
  end if;

  for r in
    select i.id, i.workspace_id, i.status from public.imports i
    where i.status in ('queued', 'running')
      -- Public links are built in the request that pasted them.
      and i.tool not in ('google_forms', 'microsoft_forms')
      and (p_id is null or i.id = p_id)
      and (i.locked_until is null or i.locked_until < now())
    order by i.created_at
    for update skip locked
  loop
    exit when v_left <= 0;
    if r.status = 'queued' and (
      select count(*) from public.imports o
      where o.workspace_id = r.workspace_id and o.status = 'running' and o.id <> r.id
    ) >= 2 then
      continue;
    end if;
    update public.imports
    set status = 'running', locked_until = now() + interval '5 minutes'
    where id = r.id;
    v_left := v_left - 1;
    return next r.id;
  end loop;
end;
$$;
revoke all on function public.import_claim(uuid, int, boolean) from public, anon, authenticated;
grant execute on function public.import_claim(uuid, int, boolean) to service_role;

-- ---------------------------------------------------------------------
-- One form's structure in one transaction: the form, its draft, the
-- snapshot version responses point at (when responses come too), the
-- report on the form and the review's items. Running it again for the
-- same import returns what the first run made.
-- ---------------------------------------------------------------------
create function public.import_create_form(
  p_import_id uuid,
  p_title text,
  p_slug text,
  p_draft jsonb,
  p_compiled jsonb,
  p_report jsonb,
  p_items jsonb,
  p_counts jsonb,
  p_next_phase text,
  p_cursor jsonb
)
returns table (form_id uuid, form_version_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_import public.imports;
  v_form uuid;
  v_version uuid;
begin
  select * into v_import from public.imports where id = p_import_id for update;
  if v_import.id is null then
    raise exception 'import_not_found' using errcode = 'P0001';
  end if;
  if v_import.form_id is not null then
    return query select v_import.form_id, v_import.form_version_id;
    return;
  end if;
  if p_next_phase not in ('responses', 'finished') then
    raise exception 'bad_phase' using errcode = 'P0001';
  end if;

  insert into public.forms (workspace_id, title, slug, created_by, import_report)
  values (v_import.workspace_id, left(p_title, 200), p_slug, v_import.created_by, p_report)
  returning id into v_form;

  if p_compiled is not null then
    insert into public.form_versions (form_id, status, version_number, schema)
    values (v_form, 'archived', 0, p_compiled)
    returning id into v_version;
  end if;
  insert into public.form_versions (form_id, version_number, schema)
  values (v_form, 1, p_draft);

  insert into public.import_items
    (workspace_id, import_id, kind, source_ref, result, label, note, question_id)
  select v_import.workspace_id, p_import_id, x.kind, left(x.source_ref, 300), x.result,
         left(coalesce(x.label, ''), 1000), left(x.note, 2000), x.question_id
  from jsonb_to_recordset(coalesce(p_items, '[]'::jsonb))
    as x(kind text, source_ref text, result text, label text, note text, question_id text);

  update public.imports
  set form_id = v_form,
      form_version_id = v_version,
      phase = p_next_phase,
      counts = coalesce(p_counts, '{}'::jsonb),
      cursor = p_cursor,
      source_name = left(p_title, 300)
  where id = p_import_id;

  return query select v_form, v_version;
end;
$$;
revoke all on function public.import_create_form(uuid, text, text, jsonb, jsonb, jsonb, jsonb, jsonb, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.import_create_form(uuid, text, text, jsonb, jsonb, jsonb, jsonb, jsonb, text, jsonb)
  to service_role;

-- ---------------------------------------------------------------------
-- A batch of responses (at most 500): each completed, with its answers.
-- A source response already written (same form, same source id) is
-- skipped, so a re-run never duplicates. Past responses (p_past) carry
-- the import and are written with the restore switch on: no monthly
-- count, and a paused or not-yet-open form doesn't refuse them.
-- Returns the rows actually written.
-- ---------------------------------------------------------------------
create function public.import_write_responses(p_import_id uuid, p_rows jsonb, p_past boolean)
returns table (source_response_id text, response_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_import public.imports;
  v_version uuid;
  r record;
  v_id uuid;
begin
  select * into v_import from public.imports where id = p_import_id;
  if v_import.id is null or v_import.form_id is null then
    raise exception 'import_not_ready' using errcode = 'P0001';
  end if;
  if jsonb_array_length(coalesce(p_rows, '[]'::jsonb)) > 500 then
    raise exception 'too_many_rows' using errcode = 'P0001';
  end if;
  v_version := v_import.form_version_id;
  if v_version is null or not p_past then
    -- Sync responses answer the live form, as new ones would.
    select v.id into v_version from public.form_versions v
    where v.form_id = v_import.form_id and v.status = 'published';
    if v_version is null then
      v_version := v_import.form_version_id;
    end if;
  end if;
  if v_version is null then
    raise exception 'import_no_version' using errcode = 'P0001';
  end if;

  if p_past then
    perform set_config('haikuform.restoring', 'on', true);
  end if;

  for r in
    select x.source_id, x.submitted_at, x.started_at, x.ending_id, x.hidden, x.answers
    from jsonb_to_recordset(p_rows)
      as x(source_id text, submitted_at timestamptz, started_at timestamptz,
           ending_id text, hidden jsonb, answers jsonb)
  loop
    insert into public.responses as t
      (form_id, form_version_id, status, client_revision, started_at, last_active_at,
       completed_at, created_at, ending_id, hidden_fields, import_id, source_response_id)
    values
      (v_import.form_id, v_version, 'completed', 1,
       coalesce(r.started_at, r.submitted_at, now()),
       coalesce(r.submitted_at, now()),
       coalesce(r.submitted_at, now()),
       case when p_past then coalesce(r.submitted_at, now()) else now() end,
       r.ending_id,
       coalesce(r.hidden, '{}'::jsonb),
       case when p_past then p_import_id else null end,
       left(r.source_id, 200))
    on conflict (form_id, source_response_id) where source_response_id is not null do nothing
    returning t.id into v_id;
    if v_id is null then
      continue;
    end if;
    insert into public.answers (response_id, question_id, value)
    select v_id, a.key, a.value
    from jsonb_each(coalesce(r.answers, '{}'::jsonb)) as a
    where a.value is not null and a.value <> 'null'::jsonb;
    source_response_id := r.source_id;
    response_id := v_id;
    return next;
    v_id := null;
  end loop;

  if p_past then
    perform set_config('haikuform.restoring', 'off', true);
  end if;
end;
$$;
revoke all on function public.import_write_responses(uuid, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.import_write_responses(uuid, jsonb, boolean) to service_role;

-- ---------------------------------------------------------------------
-- Tokens: wiped when the job ends (the app does that), and here for
-- anything left behind: an import over its 6 hours, a sync past its 30
-- days. Called by the importer's cron route.
-- ---------------------------------------------------------------------
create function public.import_wipe_expired_tokens()
returns integer
language sql
security definer
set search_path = ''
as $$
  with wiped as (
    update public.imports
    set token_ciphertext = null,
        token_deleted_at = now()
    where token_ciphertext is not null
      and (
        (sync_until is null and token_expires_at is not null and token_expires_at < now())
        or (sync_until is not null and sync_until < now())
        or status in ('failed', 'undone', 'paused_limit')
      )
    returning id
  )
  select count(*)::int from wiped;
$$;
revoke all on function public.import_wipe_expired_tokens() from public, anon, authenticated;
grant execute on function public.import_wipe_expired_tokens() to service_role;

-- ---------------------------------------------------------------------
-- Once a minute: the importer's steps and syncs.
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.schedule('haikuform-imports', '* * * * *',
      $j$select public.call_cron_endpoint('/api/cron/imports')$j$);
  end if;
end;
$$;

-- ---------------------------------------------------------------------
-- The integrations' recovery sweeps skip imported past responses. They
-- keep their source submit time, so one submitted after a connection
-- was added (an import resumed the next day) would otherwise look like
-- a missed delivery. Same bodies as migrations 063, 021 and 051, plus
-- `r.import_id is null`; grants are kept by `create or replace`.
-- ---------------------------------------------------------------------
create or replace function public.responses_missing_webhook_delivery(p_limit integer)
returns table (endpoint_id uuid, response_id uuid)
language sql
stable
set search_path = ''
as $$
  select we.id, r.id
  from public.webhook_endpoints we
  join public.responses r on r.form_id = we.form_id
  where we.enabled
    and public.webhook_endpoint_wants(we.config, 'response.completed')
    and r.status = 'completed'
    and not r.spam_suspected
    and r.import_id is null
    and r.completed_at > now() - interval '24 hours'
    and r.completed_at >= we.created_at
    and not exists (
      select 1 from public.webhook_deliveries d
      where d.endpoint_id = we.id
        and d.response_id = r.id
        and d.event_type = 'response.completed'
    )
  order by r.completed_at
  limit p_limit;
$$;

create or replace function public.responses_missing_sheets_sync(p_limit integer)
returns table (connection_id uuid, response_id uuid)
language sql
stable
as $$
  select sc.id, r.id
  from public.sheets_connections sc
  join public.responses r on r.form_id = sc.form_id
  where sc.enabled
    and sc.spreadsheet_id is not null
    and r.status = 'completed'
    and not r.spam_suspected
    and r.import_id is null
    and r.completed_at > now() - interval '24 hours'
    and r.completed_at >= sc.created_at
    and not exists (
      select 1 from public.sheets_sync_log l
      where l.connection_id = sc.id and l.response_id = r.id
    )
  order by r.completed_at
  limit p_limit;
$$;

create or replace function public.responses_missing_connector_sync(p_limit integer)
returns table (response_id uuid)
language sql
stable
as $$
  select distinct r.id
  from public.connector_links l
  join public.forms f on f.id = l.form_id and f.confidential is null
  join public.responses r on r.form_id = l.form_id
  where l.enabled
    and r.status = 'completed'
    and not r.spam_suspected
    and r.import_id is null
    and r.completed_at > now() - interval '24 hours'
    and r.completed_at < now() - interval '2 minutes'
    and r.completed_at >= l.created_at
    and not exists (
      select 1 from public.connector_jobs j
      where j.idempotency_key = l.provider || ':' || l.id || ':' || r.id
    )
  limit p_limit;
$$;
