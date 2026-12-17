-- P3 spec 26: approvals.
--
-- A response goes to approvers step by step: each step's approvers
-- approve, reject or ask for changes; the respondent sees where it
-- stands on a status page. The server resolves approvers and conditions
-- (TypeScript, with the form's logic); these functions keep the state
-- machine safe under races: the response row is locked for every change.
--
-- 1. Plans (scripts/plan-sql.ts): feature `approvals` (Pro and up),
--    approval_steps 3 / 10 and approvers_per_step 5 / 20 (Pro / Business,
--    Agency, Enterprise).
-- 2. Flows, steps (kept per flow version), decisions, timeline events.
-- 3. responses: approval status, step, round, flow version, status token.
-- 4. Functions for the server (service role only).
-- 5. The job every 15 minutes (pg_cron, /api/cron/approvals).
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
    ('approvers_per_step', 'limit'), ('recording_seconds', 'limit'), ('booking_types', 'limit'),
    ('api_requests_per_minute', 'limit'), ('api_burst', 'limit'), ('api_requests_per_day', 'limit'),
    ('api_keys', 'limit'), ('client_workspace_slots', 'limit'), ('popup_embeds', 'feature'),
    ('multilingual', 'feature'), ('scheduling', 'feature'), ('slack', 'feature'),
    ('payments', 'feature'), ('api_access', 'feature'), ('remove_branding', 'feature'),
    ('custom_fonts', 'feature'), ('custom_seo', 'feature'), ('email_templates', 'feature'),
    ('confirmation_emails', 'feature'), ('tracking_pixels', 'feature'), ('calendar_sync', 'feature'),
    ('business_apps', 'feature'), ('partial_responses', 'feature'), ('advanced_analytics', 'feature'),
    ('pdf_documents', 'feature'), ('ai_form_tools', 'feature'), ('folders', 'feature'),
    ('advanced_pixels', 'feature'), ('team_hosts', 'feature'), ('crm', 'feature'),
    ('ai_insights', 'feature'), ('advanced_reports', 'feature'), ('step_timing', 'feature'),
    ('meta_capi', 'feature'), ('response_workflow', 'feature'), ('submission_editing', 'feature'),
    ('respondent_edits', 'feature'), ('team_notifications', 'feature'), ('block_library', 'feature'),
    ('advanced_logic', 'feature'), ('data_lookups', 'feature'), ('dynamic_themes', 'feature'),
    ('embed_controls', 'feature'), ('ending_media', 'feature'), ('ab_testing', 'feature'),
    ('email_otp', 'feature'), ('lead_checks', 'feature'), ('shared_reports', 'feature'),
    ('country_rules', 'feature'), ('exit_intent', 'feature'), ('quiz_timer', 'feature'),
    ('quiz_extra_time_links', 'feature'), ('outcome_quiz', 'feature'), ('document_templates', 'feature'),
    ('approvals', 'feature'), ('consent_certificates', 'feature'), ('custom_code', 'feature'),
    ('multiple_workspaces', 'feature'), ('granular_permissions', 'feature'), ('audit_log', 'feature'),
    ('security_controls', 'feature'), ('auto_deletion', 'feature'), ('sso', 'feature'),
    ('scim', 'feature'), ('client_workspaces', 'feature'), ('white_label', 'feature')
  ) e(key, kind);
$$;

insert into public.plans (id, name, sort_order, entitlements, monthly_usd, annual_usd, monthly_inr, annual_inr, is_public, tagline)
values
  ('free', 'Free', 0, '{"responses_per_month":5000,"members":1,"upload_mb":10,"storage_mb":1000,"custom_domains":0,"ai_credits_per_month":0,"emails_per_month":500,"address_lookups_per_month":0,"documents_per_month":0,"document_templates_per_form":0,"pdf_templates_per_form":0,"approval_steps":0,"approvers_per_step":0,"recording_seconds":60,"booking_types":1,"api_requests_per_minute":60,"api_burst":100,"api_requests_per_day":5000,"api_keys":2,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":false,"custom_fonts":false,"custom_seo":false,"email_templates":false,"confirmation_emails":false,"tracking_pixels":false,"calendar_sync":false,"business_apps":false,"partial_responses":false,"advanced_analytics":false,"pdf_documents":false,"ai_form_tools":false,"folders":false,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":false,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"shared_reports":false,"country_rules":false,"exit_intent":false,"quiz_timer":false,"quiz_extra_time_links":false,"outcome_quiz":false,"document_templates":false,"approvals":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 0, 0, 0, 0, true, 'Individuals, students, testing'),
  ('starter', 'Starter', 1, '{"responses_per_month":10000,"members":3,"upload_mb":50,"storage_mb":10000,"custom_domains":1,"ai_credits_per_month":100,"emails_per_month":2000,"address_lookups_per_month":250,"documents_per_month":0,"document_templates_per_form":0,"pdf_templates_per_form":0,"approval_steps":0,"approvers_per_step":0,"recording_seconds":180,"booking_types":null,"api_requests_per_minute":150,"api_burst":1000,"api_requests_per_day":50000,"api_keys":5,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":true,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"shared_reports":false,"country_rules":false,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":false,"outcome_quiz":true,"document_templates":false,"approvals":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 19, 15, 1599, 1299, true, 'Creators, freelancers, small businesses'),
  ('pro', 'Pro', 2, '{"responses_per_month":25000,"members":10,"upload_mb":100,"storage_mb":50000,"custom_domains":3,"ai_credits_per_month":1000,"emails_per_month":10000,"address_lookups_per_month":500,"documents_per_month":500,"document_templates_per_form":5,"pdf_templates_per_form":5,"approval_steps":3,"approvers_per_step":5,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":300,"api_burst":10000,"api_requests_per_day":250000,"api_keys":25,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"approvals":true,"consent_certificates":false,"custom_code":false,"multiple_workspaces":true,"granular_permissions":true,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 49, 39, 4199, 3299, true, 'Growing teams, marketers, agencies'),
  ('business', 'Business', 3, '{"responses_per_month":50000,"members":null,"upload_mb":100,"storage_mb":200000,"custom_domains":null,"ai_credits_per_month":2000,"emails_per_month":25000,"address_lookups_per_month":750,"documents_per_month":5000,"document_templates_per_form":20,"pdf_templates_per_form":20,"approval_steps":10,"approvers_per_step":20,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"approvals":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, 89, 69, 7599, 5899, true, 'Larger teams, IT-managed companies'),
  ('agency', 'Agency', 4, '{"responses_per_month":150000,"members":null,"upload_mb":100,"storage_mb":500000,"custom_domains":null,"ai_credits_per_month":4000,"emails_per_month":60000,"address_lookups_per_month":1000,"documents_per_month":10000,"document_templates_per_form":20,"pdf_templates_per_form":20,"approval_steps":10,"approvers_per_step":20,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":10,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"approvals":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":true,"white_label":true}'::jsonb, 149, 119, 12499, 9999, true, 'Agencies running forms for clients'),
  ('enterprise', 'Enterprise', 5, '{"responses_per_month":null,"members":null,"upload_mb":100,"storage_mb":null,"custom_domains":null,"ai_credits_per_month":5000,"emails_per_month":100000,"address_lookups_per_month":10000,"documents_per_month":10000,"document_templates_per_form":20,"pdf_templates_per_form":20,"approval_steps":10,"approvers_per_step":20,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"approvals":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, null, null, null, null, false, null)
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

-- ---------------------------------------------------------------------
-- 2. Tables.
-- ---------------------------------------------------------------------
create table public.approval_flows (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  form_id uuid not null unique references public.forms (id) on delete cascade,
  enabled boolean not null default false,
  version int not null default 1,
  start_when text not null default 'every_response'
    check (start_when in ('every_response', 'matching', 'automation_only')),
  start_filter jsonb,
  restart_on_changes text not null default 'same_step'
    check (restart_on_changes in ('same_step', 'first_step')),
  reminder_first_hours int not null default 24 check (reminder_first_hours between 4 and 72),
  reminder_repeat_hours int not null default 48 check (reminder_repeat_hours between 24 and 168),
  reminder_max int not null default 3 check (reminder_max between 0 and 5),
  timeout_days int not null default 7 check (timeout_days between 1 and 30),
  timeout_action text not null default 'notify'
    check (timeout_action in ('notify', 'approve', 'reject', 'backup')),
  block_self_approval boolean not null default true,
  status_page boolean not null default true,
  show_approver_names boolean not null default false,
  -- Answers shown in approvers' emails (up to 8), and the respondent's
  -- two emails' own words ({} for the standard ones).
  summary_question_ids text[] not null default '{}'
    check (cardinality(summary_question_ids) <= 8),
  changes_email jsonb not null default '{}',
  decision_email jsonb not null default '{}',
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index approval_flows_workspace_idx on public.approval_flows (workspace_id);

-- Steps are kept per flow version: a response keeps the steps it started
-- with when the flow is edited during reviews.
create table public.approval_steps (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  flow_id uuid not null references public.approval_flows (id) on delete cascade,
  flow_version int not null,
  position int not null check (position between 1 and 10),
  name text not null check (char_length(name) between 1 and 60),
  mode text not null default 'any' check (mode in ('any', 'all')),
  approvers jsonb not null check (jsonb_typeof(approvers) = 'array'),
  backup_email text check (backup_email = lower(backup_email)),
  run_when jsonb,
  created_at timestamptz not null default now(),
  unique (flow_id, flow_version, position)
);
create index approval_steps_workspace_idx on public.approval_steps (workspace_id);

create table public.approval_decisions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  response_id uuid not null references public.responses (id) on delete cascade,
  step_id uuid not null references public.approval_steps (id) on delete cascade,
  step_position int not null,
  flow_version int not null,
  round int not null default 1,
  -- Lower case ('-' on a skipped step's row).
  approver_email text not null check (approver_email = lower(approver_email)),
  approver_name text,
  approver_user_id uuid references auth.users (id) on delete set null,
  token_hash text unique,
  status text not null default 'pending' check (status in (
    'pending', 'approved', 'rejected', 'changes_requested', 'skipped', 'superseded', 'removed')),
  -- Why a row is skipped or removed ("Amount is 38,000", "Gave the
  -- response", "Left the workspace").
  note text,
  comment text check (char_length(comment) <= 2000),
  comment_shared boolean not null default false,
  reminders_sent int not null default 0,
  last_reminded_at timestamptz,
  decided_at timestamptz,
  decided_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index approval_decisions_response_idx on public.approval_decisions (response_id, round, step_position);
create index approval_decisions_workspace_idx on public.approval_decisions (workspace_id);
create index approval_decisions_step_idx on public.approval_decisions (step_id);
create index approval_decisions_pending_idx on public.approval_decisions (created_at)
  where status = 'pending';
create index approval_decisions_email_idx on public.approval_decisions (approver_email)
  where status = 'pending';
create index approval_decisions_user_idx on public.approval_decisions (approver_user_id);
create index approval_decisions_decided_by_idx on public.approval_decisions (decided_by);

-- The timeline's other entries: started, reminders, timeouts, edits,
-- overrides, stops.
create table public.approval_events (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  response_id uuid not null references public.responses (id) on delete cascade,
  round int not null default 1,
  step_position int,
  kind text not null check (kind in (
    'started', 'reminder', 'timeout', 'edited', 'updated', 'stopped',
    'override_approved', 'override_cancelled', 'cancelled')),
  detail text check (char_length(detail) <= 2000),
  actor_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index approval_events_response_idx on public.approval_events (response_id, created_at);
create index approval_events_workspace_idx on public.approval_events (workspace_id);
create index approval_events_actor_idx on public.approval_events (actor_id);
-- One timeout per step and round, however many jobs run at once.
create unique index approval_events_timeout_once on public.approval_events (response_id, round, step_position)
  where kind = 'timeout';
-- One "no approver" stop per step and round.
create unique index approval_events_stopped_once on public.approval_events (response_id, round, step_position)
  where kind = 'stopped';

alter table public.approval_flows enable row level security;
alter table public.approval_steps enable row level security;
alter table public.approval_decisions enable row level security;
alter table public.approval_events enable row level security;
-- Members read; writes go through the server (editors for flows, the
-- functions below for decisions).
create policy "approval_flows: members read" on public.approval_flows
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "approval_steps: members read" on public.approval_steps
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "approval_decisions: members read" on public.approval_decisions
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "approval_events: members read" on public.approval_events
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "mfa: second factor when enrolled" on public.approval_flows as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.approval_steps as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.approval_decisions as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.approval_events as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
grant select on public.approval_flows to authenticated;
grant select on public.approval_steps to authenticated;
grant select (id, workspace_id, response_id, step_id, step_position, flow_version, round,
  approver_email, approver_name, approver_user_id, status, note, comment, comment_shared,
  reminders_sent, last_reminded_at, decided_at, decided_by, created_at)
  on public.approval_decisions to authenticated;
grant select on public.approval_events to authenticated;

-- ---------------------------------------------------------------------
-- 3. Responses.
-- ---------------------------------------------------------------------
alter table public.responses
  add column approval_status text not null default 'none' check (approval_status in (
    'none', 'in_review', 'changes_requested', 'approved', 'rejected', 'cancelled')),
  add column approval_step int,
  add column approval_round int not null default 1,
  add column approval_flow_version int,
  add column approval_status_token_hash text unique,
  add column approval_decided_at timestamptz;
create index responses_approval_idx on public.responses (form_id, approval_status)
  where approval_status <> 'none';

-- ---------------------------------------------------------------------
-- 4. Functions (service role).
-- ---------------------------------------------------------------------

-- Starts the flow once: in review, round 1, no step yet.
create or replace function public.approval_start(
  p_response uuid, p_flow_version int, p_status_token_hash text
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.responses;
  ws uuid;
begin
  select * into r from public.responses where id = p_response for update;
  select f.workspace_id into ws from public.forms f where f.id = r.form_id;
  if not found or r.status <> 'completed' or r.approval_status <> 'none' then
    return false;
  end if;
  update public.responses
     set approval_status = 'in_review', approval_step = 0, approval_round = 1,
         approval_flow_version = p_flow_version,
         approval_status_token_hash = p_status_token_hash, approval_decided_at = null
   where id = p_response;
  insert into public.approval_events (workspace_id, response_id, round, kind)
  values (ws, p_response, 1, 'started');
  return true;
end;
$$;

-- Begins step p_position of the current round, once: writes a pending
-- row per approver, or one skipped row (p_skip_note) when the step
-- doesn't run. p_rows: [{email, name, userId, tokenHash}] plus
-- [{email, status: 'skipped', note}] for approvers left out.
create or replace function public.approval_begin_step(
  p_response uuid, p_round int, p_position int, p_step_id uuid,
  p_rows jsonb, p_skip_note text
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.responses;
  ws uuid;
  s public.approval_steps;
  row jsonb;
begin
  select * into r from public.responses where id = p_response for update;
  select f.workspace_id into ws from public.forms f where f.id = r.form_id;
  if not found or r.approval_status <> 'in_review' or r.approval_round <> p_round
     or coalesce(r.approval_step, 0) >= p_position then
    return false;
  end if;
  select * into s from public.approval_steps where id = p_step_id;
  if not found or s.position <> p_position then
    return false;
  end if;
  if p_skip_note is not null then
    insert into public.approval_decisions (workspace_id, response_id, step_id, step_position,
      flow_version, round, approver_email, status, note, decided_at)
    values (ws, p_response, p_step_id, p_position, s.flow_version, p_round,
      '-', 'skipped', p_skip_note, now());
  else
    for row in select * from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) loop
      insert into public.approval_decisions (id, workspace_id, response_id, step_id, step_position,
        flow_version, round, approver_email, approver_name, approver_user_id, token_hash,
        status, note, decided_at)
      values (coalesce(nullif(row->>'id', '')::uuid, gen_random_uuid()),
        ws, p_response, p_step_id, p_position, s.flow_version, p_round,
        row->>'email', row->>'name', nullif(row->>'userId', '')::uuid, row->>'tokenHash',
        coalesce(row->>'status', 'pending'), row->>'note',
        case when coalesce(row->>'status', 'pending') = 'pending' then null else now() end);
    end loop;
  end if;
  update public.responses set approval_step = p_position where id = p_response;
  return true;
end;
$$;

-- One decision. The response row is locked, so of two approvers in an
-- "any" step pressing at once, the second sees the first's decision.
-- Returns {outcome: 'decided' | 'stale', next: 'wait' | 'step_done' |
-- 'rejected' | 'changes', position, round, by, at, status}.
create or replace function public.approval_decide(
  p_decision uuid, p_status text, p_comment text, p_shared boolean, p_actor uuid
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.approval_decisions;
  r public.responses;
  s public.approval_steps;
  winner public.approval_decisions;
  left_pending int;
  next text;
begin
  if p_status not in ('approved', 'rejected', 'changes_requested') then
    raise exception 'bad decision %', p_status;
  end if;
  select * into d from public.approval_decisions where id = p_decision;
  if not found then
    return jsonb_build_object('outcome', 'gone');
  end if;
  select * into r from public.responses where id = d.response_id for update;
  select * into d from public.approval_decisions where id = p_decision;
  if d.status <> 'pending' or r.approval_status <> 'in_review'
     or r.approval_round <> d.round or r.approval_step <> d.step_position then
    select * into winner from public.approval_decisions
     where response_id = d.response_id and round = d.round and step_position = d.step_position
       and status in ('approved', 'rejected', 'changes_requested')
     order by decided_at desc limit 1;
    return jsonb_build_object('outcome', 'stale', 'status', r.approval_status,
      'by', coalesce(winner.approver_name, winner.approver_email),
      'decision', winner.status, 'at', winner.decided_at);
  end if;
  select * into s from public.approval_steps where id = d.step_id;
  update public.approval_decisions
     set status = p_status, comment = nullif(btrim(p_comment), ''),
         comment_shared = coalesce(p_shared, false) and nullif(btrim(p_comment), '') is not null,
         decided_at = now(), decided_by = p_actor
   where id = p_decision;

  if p_status = 'approved' then
    select count(*) into left_pending from public.approval_decisions
     where response_id = d.response_id and round = d.round
       and step_position = d.step_position and status = 'pending';
    if s.mode = 'any' or left_pending = 0 then
      update public.approval_decisions set status = 'superseded'
       where response_id = d.response_id and round = d.round
         and step_position = d.step_position and status = 'pending';
      next := 'step_done';
    else
      next := 'wait';
    end if;
  else
    update public.approval_decisions set status = 'superseded'
     where response_id = d.response_id and status = 'pending';
    update public.responses
       set approval_status = case when p_status = 'rejected' then 'rejected' else 'changes_requested' end,
           approval_decided_at = case when p_status = 'rejected' then now() else null end
     where id = d.response_id;
    next := case when p_status = 'rejected' then 'rejected' else 'changes' end;
  end if;
  return jsonb_build_object('outcome', 'decided', 'next', next,
    'position', d.step_position, 'round', d.round, 'response', d.response_id);
end;
$$;

-- Ends the flow (approved after the last step, or an admin's override,
-- or a timeout): only from in review (or changes requested, for an
-- override) in the given round.
create or replace function public.approval_finish(
  p_response uuid, p_round int, p_status text
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.responses;
begin
  if p_status not in ('approved', 'rejected', 'cancelled') then
    raise exception 'bad status %', p_status;
  end if;
  select * into r from public.responses where id = p_response for update;
  if not found or r.approval_status not in ('in_review', 'changes_requested')
     or (p_round is not null and r.approval_round <> p_round) then
    return false;
  end if;
  update public.approval_decisions set status = 'superseded'
   where response_id = p_response and status = 'pending';
  update public.responses set approval_status = p_status, approval_decided_at = now()
   where id = p_response;
  return true;
end;
$$;

-- A new round after the respondent's update (from changes requested),
-- or the current step again after an unasked edit (from in review):
-- pending rows of the current round are superseded, and the next
-- approval_begin_step starts at p_from_position.
create or replace function public.approval_restart(
  p_response uuid, p_from_position int, p_new_round boolean
) returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.responses;
  next_round int;
begin
  select * into r from public.responses where id = p_response for update;
  if not found then
    return null;
  end if;
  if p_new_round and r.approval_status <> 'changes_requested' then
    return null;
  end if;
  if not p_new_round and r.approval_status <> 'in_review' then
    return null;
  end if;
  update public.approval_decisions set status = 'superseded'
   where response_id = p_response and status = 'pending';
  next_round := r.approval_round + case when p_new_round then 1 else 0 end;
  update public.responses
     set approval_status = 'in_review', approval_round = next_round,
         approval_step = greatest(p_from_position - 1, 0)
   where id = p_response;
  -- An unasked edit runs the same step again in the same round: its
  -- earlier rows stay on the timeline, superseded.
  return next_round;
end;
$$;

-- Closes the current step as done (a timeout set to approve, or the
-- last approver needed left after the others approved): pending rows
-- are superseded and the server starts the next step.
create or replace function public.approval_close_step(
  p_response uuid, p_round int, p_position int
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.responses;
begin
  select * into r from public.responses where id = p_response for update;
  if not found or r.approval_status <> 'in_review' or r.approval_round <> p_round
     or r.approval_step <> p_position then
    return false;
  end if;
  update public.approval_decisions set status = 'superseded'
   where response_id = p_response and round = p_round
     and step_position = p_position and status = 'pending';
  return true;
end;
$$;

-- Moves the current step to someone else: pending rows matching
-- p_remove (an email, or all with '*') become 'removed' with p_note, and
-- p_row (when given) is a new pending approver. Only for the current
-- step and round.
create or replace function public.approval_reassign(
  p_response uuid, p_round int, p_position int, p_remove text, p_note text, p_row jsonb
) returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.responses;
  ws uuid;
  step_id uuid;
  version int;
begin
  select * into r from public.responses where id = p_response for update;
  select f.workspace_id into ws from public.forms f where f.id = r.form_id;
  if not found or r.approval_status <> 'in_review' or r.approval_round <> p_round
     or r.approval_step <> p_position then
    return false;
  end if;
  select d.step_id, d.flow_version into step_id, version from public.approval_decisions d
   where d.response_id = p_response and d.round = p_round and d.step_position = p_position
   order by d.created_at limit 1;
  if step_id is null then
    return false;
  end if;
  if p_remove is not null then
    update public.approval_decisions set status = 'removed', note = p_note, decided_at = now()
     where response_id = p_response and round = p_round and step_position = p_position
       and status = 'pending' and (p_remove = '*' or approver_email = lower(p_remove));
  end if;
  if p_row is not null and not exists (
    select 1 from public.approval_decisions
     where response_id = p_response and round = p_round and step_position = p_position
       and status = 'pending' and approver_email = lower(p_row->>'email')
  ) then
    insert into public.approval_decisions (id, workspace_id, response_id, step_id, step_position,
      flow_version, round, approver_email, approver_name, approver_user_id, token_hash, note)
    values (coalesce(nullif(p_row->>'id', '')::uuid, gen_random_uuid()), ws,
      p_response, step_id, p_position, version, p_round, lower(p_row->>'email'),
      p_row->>'name', nullif(p_row->>'userId', '')::uuid, p_row->>'tokenHash', p_row->>'note');
  end if;
  return true;
end;
$$;

-- Cancels the running approvals of these responses (they're going to
-- Trash): pending rows superseded, a "cancelled" event each.
create or replace function public.approval_cancel_many(
  p_ids uuid[], p_actor uuid, p_reason text
) returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  x record;
  n int := 0;
begin
  for x in
    select resp.id, f.workspace_id, resp.approval_round, resp.approval_step
      from public.responses resp join public.forms f on f.id = resp.form_id
     where resp.id = any(p_ids) and resp.approval_status in ('in_review', 'changes_requested')
     for update of resp
  loop
    update public.approval_decisions set status = 'superseded'
     where response_id = x.id and status = 'pending';
    update public.responses set approval_status = 'cancelled', approval_decided_at = now()
     where id = x.id;
    insert into public.approval_events (workspace_id, response_id, round, step_position, kind,
      detail, actor_id)
    values (x.workspace_id, x.id, x.approval_round, x.approval_step, 'cancelled', p_reason,
      p_actor);
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- A member leaves the workspace: their pending decisions there become
-- "Removed"; the approvals job then moves each step on (backup approver,
-- or the owners are told).
create or replace function private.approval_member_left()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.approval_decisions set status = 'removed',
         note = 'Left the workspace', decided_at = now()
   where workspace_id = old.workspace_id and approver_user_id = old.user_id
     and status = 'pending';
  return old;
end;
$$;

create trigger approval_member_left
  after delete on public.workspace_members
  for each row execute function private.approval_member_left();

revoke all on function public.approval_start(uuid, int, text) from public, anon, authenticated;
revoke all on function public.approval_begin_step(uuid, int, int, uuid, jsonb, text) from public, anon, authenticated;
revoke all on function public.approval_decide(uuid, text, text, boolean, uuid) from public, anon, authenticated;
revoke all on function public.approval_finish(uuid, int, text) from public, anon, authenticated;
revoke all on function public.approval_restart(uuid, int, boolean) from public, anon, authenticated;
grant execute on function public.approval_start(uuid, int, text) to service_role;
grant execute on function public.approval_begin_step(uuid, int, int, uuid, jsonb, text) to service_role;
grant execute on function public.approval_decide(uuid, text, text, boolean, uuid) to service_role;
grant execute on function public.approval_finish(uuid, int, text) to service_role;
grant execute on function public.approval_restart(uuid, int, boolean) to service_role;
revoke all on function public.approval_close_step(uuid, int, int) from public, anon, authenticated;
revoke all on function public.approval_reassign(uuid, int, int, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.approval_close_step(uuid, int, int) to service_role;
grant execute on function public.approval_reassign(uuid, int, int, text, text, jsonb) to service_role;
revoke all on function public.approval_cancel_many(uuid[], uuid, text) from public, anon, authenticated;
grant execute on function public.approval_cancel_many(uuid[], uuid, text) to service_role;
revoke all on function private.approval_member_left() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 5. Reminders and timeouts every 15 minutes.
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.schedule('haikuform-approvals', '*/15 * * * *',
      $j$select public.call_cron_endpoint('/api/cron/approvals')$j$);
  end if;
end;
$$;
