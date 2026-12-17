-- P3 spec 27: the built-in automation builder.
--
-- Owners chain steps after a response (email, Sheets, HubSpot, webhooks,
-- apps, documents, approvals, signatures, waits, if / else). Events
-- insert runs; a worker (pg_cron every minute, /api/cron/automations)
-- claims due runs and runs one step per claim, so each call stays short.
-- The steps themselves are TypeScript (src/domains/automations).
--
-- 1. Plans (scripts/plan-sql.ts): feature `automations` (Starter and
--    up), `automation_waits` (the Scheduled trigger and the Wait step,
--    Pro and up), automations_per_form 3 / 20, automation_steps 5 / 25
--    and automation_runs_per_month 1,000 / 10,000 / 50,000 / 100,000
--    (Starter / Pro / Business / Agency and Enterprise). An agency's
--    runs are pooled with its client workspaces (spend_usage's default).
-- 2. automations, automation_runs, the usage alerts sent.
-- 3. The worker's claim (service role only).
-- 4. Signature requests started by a run point at it (spec 28 left the
--    column without a foreign key).
-- 5. The job every minute.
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
    ('recording_seconds', 'limit'), ('booking_types', 'limit'), ('api_requests_per_minute', 'limit'),
    ('api_burst', 'limit'), ('api_requests_per_day', 'limit'), ('api_keys', 'limit'),
    ('client_workspace_slots', 'limit'), ('popup_embeds', 'feature'), ('multilingual', 'feature'),
    ('scheduling', 'feature'), ('slack', 'feature'), ('payments', 'feature'),
    ('api_access', 'feature'), ('remove_branding', 'feature'), ('custom_fonts', 'feature'),
    ('custom_seo', 'feature'), ('email_templates', 'feature'), ('confirmation_emails', 'feature'),
    ('tracking_pixels', 'feature'), ('calendar_sync', 'feature'), ('business_apps', 'feature'),
    ('partial_responses', 'feature'), ('advanced_analytics', 'feature'), ('pdf_documents', 'feature'),
    ('ai_form_tools', 'feature'), ('folders', 'feature'), ('advanced_pixels', 'feature'),
    ('team_hosts', 'feature'), ('crm', 'feature'), ('ai_insights', 'feature'),
    ('advanced_reports', 'feature'), ('step_timing', 'feature'), ('meta_capi', 'feature'),
    ('response_workflow', 'feature'), ('submission_editing', 'feature'), ('respondent_edits', 'feature'),
    ('team_notifications', 'feature'), ('block_library', 'feature'), ('advanced_logic', 'feature'),
    ('data_lookups', 'feature'), ('dynamic_themes', 'feature'), ('embed_controls', 'feature'),
    ('ending_media', 'feature'), ('ab_testing', 'feature'), ('email_otp', 'feature'),
    ('lead_checks', 'feature'), ('shared_reports', 'feature'), ('country_rules', 'feature'),
    ('exit_intent', 'feature'), ('quiz_timer', 'feature'), ('quiz_extra_time_links', 'feature'),
    ('outcome_quiz', 'feature'), ('document_templates', 'feature'), ('approvals', 'feature'),
    ('signatures', 'feature'), ('automations', 'feature'), ('automation_waits', 'feature'),
    ('consent_certificates', 'feature'), ('custom_code', 'feature'), ('multiple_workspaces', 'feature'),
    ('granular_permissions', 'feature'), ('audit_log', 'feature'), ('security_controls', 'feature'),
    ('auto_deletion', 'feature'), ('sso', 'feature'), ('scim', 'feature'),
    ('client_workspaces', 'feature'), ('white_label', 'feature')
  ) e(key, kind);
$$;

insert into public.plans (id, name, sort_order, entitlements, monthly_usd, annual_usd, monthly_inr, annual_inr, is_public, tagline)
values
  ('free', 'Free', 0, '{"responses_per_month":5000,"members":1,"upload_mb":10,"storage_mb":1000,"custom_domains":0,"ai_credits_per_month":0,"emails_per_month":500,"address_lookups_per_month":0,"documents_per_month":0,"document_templates_per_form":0,"pdf_templates_per_form":0,"approval_steps":0,"approvers_per_step":0,"signing_requests_per_month":0,"signers_per_request":0,"automations_per_form":0,"automation_steps":0,"automation_runs_per_month":0,"recording_seconds":60,"booking_types":1,"api_requests_per_minute":60,"api_burst":100,"api_requests_per_day":5000,"api_keys":2,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":false,"custom_fonts":false,"custom_seo":false,"email_templates":false,"confirmation_emails":false,"tracking_pixels":false,"calendar_sync":false,"business_apps":false,"partial_responses":false,"advanced_analytics":false,"pdf_documents":false,"ai_form_tools":false,"folders":false,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":false,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"shared_reports":false,"country_rules":false,"exit_intent":false,"quiz_timer":false,"quiz_extra_time_links":false,"outcome_quiz":false,"document_templates":false,"approvals":false,"signatures":false,"automations":false,"automation_waits":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 0, 0, 0, 0, true, 'Individuals, students, testing'),
  ('starter', 'Starter', 1, '{"responses_per_month":10000,"members":3,"upload_mb":50,"storage_mb":10000,"custom_domains":1,"ai_credits_per_month":100,"emails_per_month":2000,"address_lookups_per_month":250,"documents_per_month":0,"document_templates_per_form":0,"pdf_templates_per_form":0,"approval_steps":0,"approvers_per_step":0,"signing_requests_per_month":0,"signers_per_request":0,"automations_per_form":3,"automation_steps":5,"automation_runs_per_month":1000,"recording_seconds":180,"booking_types":null,"api_requests_per_minute":150,"api_burst":1000,"api_requests_per_day":50000,"api_keys":5,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":true,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"shared_reports":false,"country_rules":false,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":false,"outcome_quiz":true,"document_templates":false,"approvals":false,"signatures":false,"automations":true,"automation_waits":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 19, 15, 1599, 1299, true, 'Creators, freelancers, small businesses'),
  ('pro', 'Pro', 2, '{"responses_per_month":25000,"members":10,"upload_mb":100,"storage_mb":50000,"custom_domains":3,"ai_credits_per_month":1000,"emails_per_month":10000,"address_lookups_per_month":500,"documents_per_month":500,"document_templates_per_form":5,"pdf_templates_per_form":5,"approval_steps":3,"approvers_per_step":5,"signing_requests_per_month":50,"signers_per_request":5,"automations_per_form":20,"automation_steps":25,"automation_runs_per_month":10000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":300,"api_burst":10000,"api_requests_per_day":250000,"api_keys":25,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"approvals":true,"signatures":true,"automations":true,"automation_waits":true,"consent_certificates":false,"custom_code":false,"multiple_workspaces":true,"granular_permissions":true,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 49, 39, 4199, 3299, true, 'Growing teams, marketers, agencies'),
  ('business', 'Business', 3, '{"responses_per_month":50000,"members":null,"upload_mb":100,"storage_mb":200000,"custom_domains":null,"ai_credits_per_month":2000,"emails_per_month":25000,"address_lookups_per_month":750,"documents_per_month":5000,"document_templates_per_form":20,"pdf_templates_per_form":20,"approval_steps":10,"approvers_per_step":20,"signing_requests_per_month":500,"signers_per_request":10,"automations_per_form":20,"automation_steps":25,"automation_runs_per_month":50000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"approvals":true,"signatures":true,"automations":true,"automation_waits":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, 89, 69, 7599, 5899, true, 'Larger teams, IT-managed companies'),
  ('agency', 'Agency', 4, '{"responses_per_month":150000,"members":null,"upload_mb":100,"storage_mb":500000,"custom_domains":null,"ai_credits_per_month":4000,"emails_per_month":60000,"address_lookups_per_month":1000,"documents_per_month":10000,"document_templates_per_form":20,"pdf_templates_per_form":20,"approval_steps":10,"approvers_per_step":20,"signing_requests_per_month":1000,"signers_per_request":10,"automations_per_form":20,"automation_steps":25,"automation_runs_per_month":100000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":10,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"approvals":true,"signatures":true,"automations":true,"automation_waits":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":true,"white_label":true}'::jsonb, 149, 119, 12499, 9999, true, 'Agencies running forms for clients'),
  ('enterprise', 'Enterprise', 5, '{"responses_per_month":null,"members":null,"upload_mb":100,"storage_mb":null,"custom_domains":null,"ai_credits_per_month":5000,"emails_per_month":100000,"address_lookups_per_month":10000,"documents_per_month":10000,"document_templates_per_form":20,"pdf_templates_per_form":20,"approval_steps":10,"approvers_per_step":20,"signing_requests_per_month":1000,"signers_per_request":10,"automations_per_form":20,"automation_steps":25,"automation_runs_per_month":100000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"approvals":true,"signatures":true,"automations":true,"automation_waits":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, null, null, null, null, false, null)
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
-- `trigger` and `definition` are checked by the server
-- (src/domains/automations/definition.ts). `versions` keeps the last 20
-- definitions, so a run finishes on the version it started with.
create table public.automations (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  form_id uuid not null references public.forms(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  enabled boolean not null default false,
  version int not null default 1,
  trigger jsonb not null,
  definition jsonb not null,
  versions jsonb not null default '[]',
  paused_reason text,
  consecutive_failures int not null default 0,
  last_failure_email_at timestamptz,
  -- The Scheduled trigger's next time, and the last (its window start).
  next_run_at timestamptz,
  last_scheduled_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index automations_form_idx on public.automations (form_id, created_at);
create index automations_schedule_idx on public.automations (next_run_at)
  where enabled and next_run_at is not null;

create table public.automation_runs (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  automation_id uuid not null references public.automations(id) on delete cascade,
  automation_version int not null,
  response_id uuid references public.responses(id) on delete set null,
  trigger_kind text not null,
  event_id text not null,
  -- How many automations led to this one; past 3 it stops ("Stopped to
  -- prevent a loop").
  depth int not null default 0 check (depth between 0 and 10),
  status text not null check (status in
    ('running', 'waiting', 'retrying', 'done', 'failed', 'stopped', 'over_limit')),
  -- A test run (the builder's "Test with a response"): emails go only to
  -- the tester; apps are called only with "Call apps for real".
  is_test boolean not null default false,
  tester_id uuid references auth.users(id) on delete set null,
  call_apps boolean not null default false,
  current_step text,
  resume_at timestamptz,
  waiting_on jsonb,
  steps jsonb not null default '[]',
  -- Bumped by "Retry from this step": part of each call's delivery id.
  attempt_group int not null default 0,
  error text,
  locked_until timestamptz,
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  unique (automation_id, response_id, event_id)
);
create index automation_runs_due_idx on public.automation_runs (status, resume_at);
create index automation_runs_automation_idx on public.automation_runs (automation_id, created_at desc);
create index automation_runs_response_idx on public.automation_runs (response_id);
create index automation_runs_waiting_idx on public.automation_runs using gin (waiting_on)
  where status = 'waiting';

-- The 80% and 100% emails, once a month each.
create table public.automation_usage_alerts (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  period_start date not null,
  level int not null check (level in (80, 100)),
  sent_at timestamptz not null default now(),
  primary key (workspace_id, period_start, level)
);

alter table public.automations enable row level security;
alter table public.automation_runs enable row level security;
alter table public.automation_usage_alerts enable row level security;
create policy "automations: members read" on public.automations
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "automation_runs: members read" on public.automation_runs
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "mfa: second factor when enrolled" on public.automations as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.automation_runs as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.automation_usage_alerts as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
-- Members read; the server writes (after its own editor check).
grant select on public.automations to authenticated;
grant select on public.automation_runs to authenticated;
revoke all on public.automation_usage_alerts from anon, authenticated;
grant all on public.automations, public.automation_runs, public.automation_usage_alerts to service_role;

-- ---------------------------------------------------------------------
-- 3. The worker's claim: due runs, oldest first, each locked for 2
--    minutes so a second worker skips it. With p_ids, only those runs
--    (the ones an event or a test just made).
-- ---------------------------------------------------------------------
create function public.automation_claim(p_limit int default 20, p_ids uuid[] default null)
returns setof public.automation_runs
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  update public.automation_runs r
     set locked_until = now() + interval '2 minutes'
   where r.id in (
     select id from public.automation_runs
      where status in ('running', 'retrying', 'waiting')
        -- A few seconds' grace: the app's clock and the database's can
        -- differ, and a run made due "now" mustn't wait for the next minute.
        and resume_at is not null and resume_at <= now() + interval '10 seconds'
        and (locked_until is null or locked_until < now())
        and (p_ids is null or id = any(p_ids))
      order by resume_at
      limit greatest(1, least(p_limit, 100))
      for update skip locked
   )
  returning r.*;
end;
$$;
revoke all on function public.automation_claim(int, uuid[]) from public, anon, authenticated;
grant execute on function public.automation_claim(int, uuid[]) to service_role;

-- ---------------------------------------------------------------------
-- 4. Spec 28's requests and spec 29's documents started by a run.
-- ---------------------------------------------------------------------
alter table public.signature_requests
  add constraint signature_requests_automation_run_fk
  foreign key (automation_run_id) references public.automation_runs(id) on delete set null;
-- Spec 29's documents made by a run, the same way.
alter table public.generated_documents
  add constraint generated_documents_automation_run_fk
  foreign key (automation_run_id) references public.automation_runs(id) on delete set null;

-- ---------------------------------------------------------------------
-- 5. The job, every minute.
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.schedule('haikuform-automations', '* * * * *',
      $j$select public.call_cron_endpoint('/api/cron/automations')$j$);
  end if;
end;
$$;
