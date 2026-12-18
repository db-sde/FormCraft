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

-- Plans: every P3 feature so far (specs 62, 58, 50, 59, 60).
create or replace function private.entitlement_kinds()
returns table (key text, kind text)
language sql
immutable
set search_path = ''
as $$
  select * from (values
    ('responses_per_month', 'limit'), ('members', 'limit'), ('upload_mb', 'limit'),
    ('storage_mb', 'limit'), ('custom_domains', 'limit'), ('ai_credits_per_month', 'limit'),
    ('emails_per_month', 'limit'), ('address_lookups_per_month', 'limit'), ('documents_per_month', 'limit'),
    ('document_templates_per_form', 'limit'), ('pdf_templates_per_form', 'limit'), ('approval_steps', 'limit'),
    ('approvers_per_step', 'limit'), ('signing_requests_per_month', 'limit'), ('signers_per_request', 'limit'),
    ('automations_per_form', 'limit'), ('automation_steps', 'limit'), ('automation_runs_per_month', 'limit'),
    ('survey_emails_per_day', 'limit'), ('contacts_per_list', 'limit'), ('contact_lists', 'limit'),
    ('import_responses_per_import', 'limit'), ('recording_seconds', 'limit'), ('booking_types', 'limit'),
    ('api_requests_per_minute', 'limit'), ('api_burst', 'limit'), ('api_requests_per_day', 'limit'),
    ('api_keys', 'limit'), ('client_workspace_slots', 'limit'), ('version_history_days', 'limit'),
    ('popup_embeds', 'feature'), ('multilingual', 'feature'), ('scheduling', 'feature'),
    ('slack', 'feature'), ('payments', 'feature'), ('api_access', 'feature'),
    ('remove_branding', 'feature'), ('custom_fonts', 'feature'), ('custom_seo', 'feature'),
    ('email_templates', 'feature'), ('confirmation_emails', 'feature'), ('tracking_pixels', 'feature'),
    ('calendar_sync', 'feature'), ('business_apps', 'feature'), ('partial_responses', 'feature'),
    ('advanced_analytics', 'feature'), ('pdf_documents', 'feature'), ('ai_form_tools', 'feature'),
    ('folders', 'feature'), ('advanced_pixels', 'feature'), ('team_hosts', 'feature'),
    ('crm', 'feature'), ('ai_insights', 'feature'), ('advanced_reports', 'feature'),
    ('step_timing', 'feature'), ('meta_capi', 'feature'), ('response_workflow', 'feature'),
    ('submission_editing', 'feature'), ('respondent_edits', 'feature'), ('team_notifications', 'feature'),
    ('block_library', 'feature'), ('advanced_logic', 'feature'), ('data_lookups', 'feature'),
    ('dynamic_themes', 'feature'), ('embed_controls', 'feature'), ('ending_media', 'feature'),
    ('ab_testing', 'feature'), ('email_otp', 'feature'), ('lead_checks', 'feature'),
    ('shared_reports', 'feature'), ('country_rules', 'feature'), ('exit_intent', 'feature'),
    ('quiz_timer', 'feature'), ('quiz_extra_time_links', 'feature'), ('outcome_quiz', 'feature'),
    ('game_points', 'feature'), ('reward_games', 'feature'), ('document_templates', 'feature'),
    ('approvals', 'feature'), ('signatures', 'feature'), ('automations', 'feature'),
    ('survey_sends', 'feature'), ('recurring_surveys', 'feature'), ('recovery_emails', 'feature'),
    ('co_editing', 'feature'), ('lead_enrichment', 'feature'), ('automation_waits', 'feature'),
    ('custom_smtp', 'feature'), ('respondent_portal', 'feature'), ('import_responses', 'feature'),
    ('import_sync', 'feature'), ('consent_certificates', 'feature'), ('custom_code', 'feature'),
    ('multiple_workspaces', 'feature'), ('granular_permissions', 'feature'), ('audit_log', 'feature'),
    ('security_controls', 'feature'), ('auto_deletion', 'feature'), ('sso', 'feature'),
    ('scim', 'feature'), ('client_workspaces', 'feature'), ('white_label', 'feature')
  ) e(key, kind);
$$;

insert into public.plans (id, name, sort_order, entitlements, monthly_usd, annual_usd, monthly_inr, annual_inr, is_public, tagline)
values
  ('free', 'Free', 0, '{"responses_per_month":5000,"members":1,"upload_mb":10,"storage_mb":1000,"custom_domains":0,"ai_credits_per_month":0,"emails_per_month":500,"address_lookups_per_month":0,"documents_per_month":0,"document_templates_per_form":0,"pdf_templates_per_form":0,"approval_steps":0,"approvers_per_step":0,"signing_requests_per_month":0,"signers_per_request":0,"automations_per_form":0,"automation_steps":0,"automation_runs_per_month":0,"survey_emails_per_day":0,"contacts_per_list":0,"contact_lists":0,"import_responses_per_import":0,"recording_seconds":60,"booking_types":1,"api_requests_per_minute":60,"api_burst":100,"api_requests_per_day":5000,"api_keys":2,"client_workspace_slots":0,"version_history_days":7,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":false,"custom_fonts":false,"custom_seo":false,"email_templates":false,"confirmation_emails":false,"tracking_pixels":false,"calendar_sync":false,"business_apps":false,"partial_responses":false,"advanced_analytics":false,"pdf_documents":false,"ai_form_tools":false,"folders":false,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":false,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"shared_reports":false,"country_rules":false,"exit_intent":false,"quiz_timer":false,"quiz_extra_time_links":false,"outcome_quiz":false,"game_points":false,"reward_games":false,"document_templates":false,"approvals":false,"signatures":false,"automations":false,"survey_sends":false,"recurring_surveys":false,"recovery_emails":false,"co_editing":false,"lead_enrichment":false,"automation_waits":false,"custom_smtp":false,"respondent_portal":false,"import_responses":false,"import_sync":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 0, 0, 0, 0, true, 'Individuals, students, testing'),
  ('starter', 'Starter', 1, '{"responses_per_month":10000,"members":3,"upload_mb":50,"storage_mb":10000,"custom_domains":1,"ai_credits_per_month":100,"emails_per_month":2000,"address_lookups_per_month":250,"documents_per_month":0,"document_templates_per_form":0,"pdf_templates_per_form":0,"approval_steps":0,"approvers_per_step":0,"signing_requests_per_month":0,"signers_per_request":0,"automations_per_form":3,"automation_steps":5,"automation_runs_per_month":1000,"survey_emails_per_day":200,"contacts_per_list":2000,"contact_lists":5,"import_responses_per_import":10000,"recording_seconds":180,"booking_types":null,"api_requests_per_minute":150,"api_burst":1000,"api_requests_per_day":50000,"api_keys":5,"client_workspace_slots":0,"version_history_days":7,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":true,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"shared_reports":false,"country_rules":false,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":false,"outcome_quiz":true,"game_points":true,"reward_games":false,"document_templates":false,"approvals":false,"signatures":false,"automations":true,"survey_sends":true,"recurring_surveys":false,"recovery_emails":false,"co_editing":false,"lead_enrichment":false,"automation_waits":false,"custom_smtp":false,"respondent_portal":false,"import_responses":true,"import_sync":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 19, 15, 1599, 1299, true, 'Creators, freelancers, small businesses'),
  ('pro', 'Pro', 2, '{"responses_per_month":25000,"members":10,"upload_mb":100,"storage_mb":50000,"custom_domains":3,"ai_credits_per_month":1000,"emails_per_month":10000,"address_lookups_per_month":500,"documents_per_month":500,"document_templates_per_form":5,"pdf_templates_per_form":5,"approval_steps":3,"approvers_per_step":5,"signing_requests_per_month":50,"signers_per_request":5,"automations_per_form":20,"automation_steps":25,"automation_runs_per_month":10000,"survey_emails_per_day":1000,"contacts_per_list":10000,"contact_lists":25,"import_responses_per_import":50000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":300,"api_burst":10000,"api_requests_per_day":250000,"api_keys":25,"client_workspace_slots":0,"version_history_days":90,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"game_points":true,"reward_games":true,"document_templates":true,"approvals":true,"signatures":true,"automations":true,"survey_sends":true,"recurring_surveys":true,"recovery_emails":true,"co_editing":true,"lead_enrichment":true,"automation_waits":true,"custom_smtp":true,"respondent_portal":false,"import_responses":true,"import_sync":true,"consent_certificates":false,"custom_code":false,"multiple_workspaces":true,"granular_permissions":true,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 49, 39, 4199, 3299, true, 'Growing teams, marketers, agencies'),
  ('business', 'Business', 3, '{"responses_per_month":50000,"members":null,"upload_mb":100,"storage_mb":200000,"custom_domains":null,"ai_credits_per_month":2000,"emails_per_month":25000,"address_lookups_per_month":750,"documents_per_month":5000,"document_templates_per_form":20,"pdf_templates_per_form":20,"approval_steps":10,"approvers_per_step":20,"signing_requests_per_month":500,"signers_per_request":10,"automations_per_form":20,"automation_steps":25,"automation_runs_per_month":50000,"survey_emails_per_day":5000,"contacts_per_list":50000,"contact_lists":null,"import_responses_per_import":250000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"version_history_days":365,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"game_points":true,"reward_games":true,"document_templates":true,"approvals":true,"signatures":true,"automations":true,"survey_sends":true,"recurring_surveys":true,"recovery_emails":true,"co_editing":true,"lead_enrichment":true,"automation_waits":true,"custom_smtp":true,"respondent_portal":true,"import_responses":true,"import_sync":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, 89, 69, 7599, 5899, true, 'Larger teams, IT-managed companies'),
  ('agency', 'Agency', 4, '{"responses_per_month":150000,"members":null,"upload_mb":100,"storage_mb":500000,"custom_domains":null,"ai_credits_per_month":4000,"emails_per_month":60000,"address_lookups_per_month":1000,"documents_per_month":10000,"document_templates_per_form":20,"pdf_templates_per_form":20,"approval_steps":10,"approvers_per_step":20,"signing_requests_per_month":1000,"signers_per_request":10,"automations_per_form":20,"automation_steps":25,"automation_runs_per_month":100000,"survey_emails_per_day":5000,"contacts_per_list":50000,"contact_lists":null,"import_responses_per_import":250000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":10,"version_history_days":365,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"game_points":true,"reward_games":true,"document_templates":true,"approvals":true,"signatures":true,"automations":true,"survey_sends":true,"recurring_surveys":true,"recovery_emails":true,"co_editing":true,"lead_enrichment":true,"automation_waits":true,"custom_smtp":true,"respondent_portal":true,"import_responses":true,"import_sync":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":true,"white_label":true}'::jsonb, 149, 119, 12499, 9999, true, 'Agencies running forms for clients'),
  ('enterprise', 'Enterprise', 5, '{"responses_per_month":null,"members":null,"upload_mb":100,"storage_mb":null,"custom_domains":null,"ai_credits_per_month":5000,"emails_per_month":100000,"address_lookups_per_month":10000,"documents_per_month":10000,"document_templates_per_form":20,"pdf_templates_per_form":20,"approval_steps":10,"approvers_per_step":20,"signing_requests_per_month":1000,"signers_per_request":10,"automations_per_form":20,"automation_steps":25,"automation_runs_per_month":100000,"survey_emails_per_day":5000,"contacts_per_list":50000,"contact_lists":null,"import_responses_per_import":250000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"version_history_days":365,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"game_points":true,"reward_games":true,"document_templates":true,"approvals":true,"signatures":true,"automations":true,"survey_sends":true,"recurring_surveys":true,"recovery_emails":true,"co_editing":true,"lead_enrichment":true,"automation_waits":true,"custom_smtp":true,"respondent_portal":true,"import_responses":true,"import_sync":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, null, null, null, null, false, null)
on conflict (id) do update set
  name = excluded.name,
  sort_order = excluded.sort_order,
  entitlements = excluded.entitlements,
  monthly_usd = excluded.monthly_usd,
  annual_usd = excluded.annual_usd,
  monthly_inr = excluded.monthly_inr,
  annual_inr = excluded.annual_inr,
  is_public = excluded.is_public,
  tagline = excluded.tagline;
