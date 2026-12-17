-- P3 spec 28: e-signature workflows.
--
-- After a response, a document goes to signers who sign one after the
-- other by a private link; the last signature seals one PDF with an
-- audit certificate page. The server prepares documents, checks fields
-- and seals (TypeScript); these functions keep the signing order safe
-- under races (the request row is locked for every change) and keep the
-- audit trail append-only and hash-chained.
--
-- 1. Plans (scripts/plan-sql.ts): feature `signatures` (Pro and up),
--    signing_requests_per_month 50 / 500 / 1,000 / 1,000 and
--    signers_per_request 5 / 10 (Pro / Business, Agency, Enterprise).
--    Agency's count is per workspace, not pooled.
-- 2. forms.signing_setup; requests, signers, audit events.
-- 3. Functions for the server (service role only).
-- 4. The sealing key, in Vault.
-- 5. Files, and the job every 5 minutes (pg_cron, /api/cron/signatures).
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
    ('signatures', 'feature'), ('consent_certificates', 'feature'), ('custom_code', 'feature'),
    ('multiple_workspaces', 'feature'), ('granular_permissions', 'feature'), ('audit_log', 'feature'),
    ('security_controls', 'feature'), ('auto_deletion', 'feature'), ('sso', 'feature'),
    ('scim', 'feature'), ('client_workspaces', 'feature'), ('white_label', 'feature')
  ) e(key, kind);
$$;

insert into public.plans (id, name, sort_order, entitlements, monthly_usd, annual_usd, monthly_inr, annual_inr, is_public, tagline)
values
  ('free', 'Free', 0, '{"responses_per_month":5000,"members":1,"upload_mb":10,"storage_mb":1000,"custom_domains":0,"ai_credits_per_month":0,"emails_per_month":500,"address_lookups_per_month":0,"documents_per_month":0,"document_templates_per_form":0,"pdf_templates_per_form":0,"approval_steps":0,"approvers_per_step":0,"signing_requests_per_month":0,"signers_per_request":0,"recording_seconds":60,"booking_types":1,"api_requests_per_minute":60,"api_burst":100,"api_requests_per_day":5000,"api_keys":2,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":false,"custom_fonts":false,"custom_seo":false,"email_templates":false,"confirmation_emails":false,"tracking_pixels":false,"calendar_sync":false,"business_apps":false,"partial_responses":false,"advanced_analytics":false,"pdf_documents":false,"ai_form_tools":false,"folders":false,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":false,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"shared_reports":false,"country_rules":false,"exit_intent":false,"quiz_timer":false,"quiz_extra_time_links":false,"outcome_quiz":false,"document_templates":false,"approvals":false,"signatures":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 0, 0, 0, 0, true, 'Individuals, students, testing'),
  ('starter', 'Starter', 1, '{"responses_per_month":10000,"members":3,"upload_mb":50,"storage_mb":10000,"custom_domains":1,"ai_credits_per_month":100,"emails_per_month":2000,"address_lookups_per_month":250,"documents_per_month":0,"document_templates_per_form":0,"pdf_templates_per_form":0,"approval_steps":0,"approvers_per_step":0,"signing_requests_per_month":0,"signers_per_request":0,"recording_seconds":180,"booking_types":null,"api_requests_per_minute":150,"api_burst":1000,"api_requests_per_day":50000,"api_keys":5,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":true,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"shared_reports":false,"country_rules":false,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":false,"outcome_quiz":true,"document_templates":false,"approvals":false,"signatures":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 19, 15, 1599, 1299, true, 'Creators, freelancers, small businesses'),
  ('pro', 'Pro', 2, '{"responses_per_month":25000,"members":10,"upload_mb":100,"storage_mb":50000,"custom_domains":3,"ai_credits_per_month":1000,"emails_per_month":10000,"address_lookups_per_month":500,"documents_per_month":500,"document_templates_per_form":5,"pdf_templates_per_form":5,"approval_steps":3,"approvers_per_step":5,"signing_requests_per_month":50,"signers_per_request":5,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":300,"api_burst":10000,"api_requests_per_day":250000,"api_keys":25,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"approvals":true,"signatures":true,"consent_certificates":false,"custom_code":false,"multiple_workspaces":true,"granular_permissions":true,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 49, 39, 4199, 3299, true, 'Growing teams, marketers, agencies'),
  ('business', 'Business', 3, '{"responses_per_month":50000,"members":null,"upload_mb":100,"storage_mb":200000,"custom_domains":null,"ai_credits_per_month":2000,"emails_per_month":25000,"address_lookups_per_month":750,"documents_per_month":5000,"document_templates_per_form":20,"pdf_templates_per_form":20,"approval_steps":10,"approvers_per_step":20,"signing_requests_per_month":500,"signers_per_request":10,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"approvals":true,"signatures":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, 89, 69, 7599, 5899, true, 'Larger teams, IT-managed companies'),
  ('agency', 'Agency', 4, '{"responses_per_month":150000,"members":null,"upload_mb":100,"storage_mb":500000,"custom_domains":null,"ai_credits_per_month":4000,"emails_per_month":60000,"address_lookups_per_month":1000,"documents_per_month":10000,"document_templates_per_form":20,"pdf_templates_per_form":20,"approval_steps":10,"approvers_per_step":20,"signing_requests_per_month":1000,"signers_per_request":10,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":10,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"approvals":true,"signatures":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":true,"white_label":true}'::jsonb, 149, 119, 12499, 9999, true, 'Agencies running forms for clients'),
  ('enterprise', 'Enterprise', 5, '{"responses_per_month":null,"members":null,"upload_mb":100,"storage_mb":null,"custom_domains":null,"ai_credits_per_month":5000,"emails_per_month":100000,"address_lookups_per_month":10000,"documents_per_month":10000,"document_templates_per_form":20,"pdf_templates_per_form":20,"approval_steps":10,"approvers_per_step":20,"signing_requests_per_month":1000,"signers_per_request":10,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"approvals":true,"signatures":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, null, null, null, null, false, null)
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

-- Spec 28: "Agency: 1,000 a month per workspace", so signing requests
-- are counted per workspace even in an agency's shared pool.
create or replace function public.spend_usage(
  p_workspace_id uuid,
  p_metric text,
  p_limit bigint,
  p_amount bigint default 1
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_period date := date_trunc('month', now() at time zone 'utc')::date;
  v_value bigint;
  v_agency uuid;
  v_total bigint;
begin
  if p_amount <= 0 then
    raise exception 'amount must be positive';
  end if;
  if p_limit is not null and p_amount > p_limit then
    return null;
  end if;
  v_agency := case
    when p_limit is not null and p_metric <> 'signing_requests'
      then private.usage_pool_agency(p_workspace_id)
  end;
  if v_agency is null then
    insert into public.usage_counters as u (workspace_id, metric, period_start, value)
    values (p_workspace_id, p_metric, v_period, p_amount)
    on conflict (workspace_id, metric, period_start) do update
      set value = u.value + excluded.value
      where p_limit is null or u.value + excluded.value <= p_limit
    returning value into v_value;
    return v_value;
  end if;
  perform 1 from public.agencies where id = v_agency for update;
  select coalesce(sum(u.value), 0) into v_total
    from public.usage_counters u
    join public.workspaces w on w.id = u.workspace_id
   where w.agency_id = v_agency and u.metric = p_metric and u.period_start = v_period;
  if v_total + p_amount > p_limit then
    return null;
  end if;
  insert into public.usage_counters as u (workspace_id, metric, period_start, value)
  values (p_workspace_id, p_metric, v_period, p_amount)
  on conflict (workspace_id, metric, period_start) do update
    set value = u.value + excluded.value;
  return v_total + p_amount;
end;
$$;

-- ---------------------------------------------------------------------
-- 2. Tables.
-- ---------------------------------------------------------------------
-- Source, signers, order, fields, expiry, reminders (validated by the
-- server; see src/domains/signatures/setup.ts).
alter table public.forms add column signing_setup jsonb;

create table public.signature_requests (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  form_id uuid not null references public.forms (id) on delete cascade,
  -- The signed record outlives its response (a legal record).
  response_id uuid references public.responses (id) on delete set null,
  title text not null check (char_length(title) between 1 and 200),
  source_kind text not null check (source_kind in
    ('generated_document', 'pdf_template', 'upload', 'response_pdf')),
  -- The document template, fillable PDF or uploaded file it came from.
  source_ref text,
  generated_document_id uuid references public.generated_documents (id) on delete set null,
  -- Null while the document is being prepared.
  original_path text,
  original_sha256 text check (original_sha256 ~ '^[0-9a-f]{64}$'),
  page_count int,
  fields jsonb not null default '[]'::jsonb,
  -- The setup as it was when the request started (expiry, reminders,
  -- code, signature types, copies, Drive).
  settings jsonb not null default '{}'::jsonb,
  status text not null default 'preparing' check (status in
    ('preparing', 'sent', 'in_progress', 'sealing', 'completed', 'declined',
     'expired', 'voided', 'paused', 'failed')),
  made_by text not null check (made_by in ('trigger', 'automation', 'manual', 'edit')),
  created_by uuid references auth.users (id) on delete set null,
  expires_at timestamptz not null,
  sealed_path text,
  sealed_sha256 text unique check (sealed_sha256 ~ '^[0-9a-f]{64}$'),
  sealed_bytes int,
  sealed_at timestamptz,
  copies_sent_at timestamptz,
  drive_file_id text,
  -- Spec 27 (automations) adds its table and the foreign key.
  automation_run_id uuid,
  void_reason text,
  pause_reason text,
  error text,
  is_test boolean not null default false,
  -- The job (preparing, sealing): attempts so far, next try, who holds it.
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  locked_until timestamptz,
  -- The audit trail's newest row, so a deleted last row shows too.
  audit_count int not null default 0,
  audit_last_hash text,
  created_at timestamptz not null default now(),
  completed_at timestamptz
);
create index signature_requests_form_idx on public.signature_requests (form_id, created_at desc);
create index signature_requests_response_idx on public.signature_requests (response_id);
create index signature_requests_due_idx on public.signature_requests (next_attempt_at)
  where status in ('preparing', 'sealing');
-- One automatic request per response; edits and "Send for signing" add more.
create unique index signature_requests_trigger_once on public.signature_requests (response_id)
  where made_by = 'trigger';

create table public.signers (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  request_id uuid not null references public.signature_requests (id) on delete cascade,
  -- Signers with the same position sign at the same time.
  position int not null check (position between 1 and 10),
  -- Signer slot in the setup (1–10): the colour, and whose fields.
  slot int not null check (slot between 1 and 10),
  name text not null check (char_length(name) between 1 and 120),
  email text not null check (email = lower(email) and char_length(email) <= 254),
  label text check (char_length(label) <= 80),
  is_respondent boolean not null default false,
  -- The respondent signs on the ending page (no first email).
  on_ending boolean not null default false,
  -- Bumped when the email changes: the old link stops working.
  token_version int not null default 1,
  token_hash text unique,
  status text not null default 'waiting' check (status in
    ('waiting', 'sent', 'opened', 'signed', 'declined')),
  signature_kind text check (signature_kind in ('typed', 'drawn')),
  signature_svg text check (char_length(signature_svg) <= 200000),
  -- 600 x 200 PNG, base64.
  signature_png text check (char_length(signature_png) <= 400000),
  initials_png text check (char_length(initials_png) <= 200000),
  "values" jsonb,
  decline_reason text,
  sent_at timestamptz,
  opened_at timestamptz,
  signed_at timestamptz,
  reminders_sent int not null default 0,
  next_reminder_at timestamptz,
  -- The last email's id at the provider, to find a bounce.
  last_message_id text,
  -- Email code before signing: hash, expiry, tries.
  code_hash text,
  code_expires_at timestamptz,
  code_tries int not null default 0,
  code_ok_at timestamptz,
  sign_ip inet,
  sign_user_agent text,
  unique (request_id, slot)
);
create index signers_request_idx on public.signers (request_id, position);
create index signers_reminder_idx on public.signers (next_reminder_at)
  where status in ('sent', 'opened');
create index signers_message_idx on public.signers (last_message_id)
  where last_message_id is not null;

create table public.signature_audit_events (
  id bigserial primary key,
  workspace_id uuid not null,
  request_id uuid not null references public.signature_requests (id) on delete cascade,
  signer_id uuid references public.signers (id) on delete set null,
  -- created, sent, opened, code_sent, code_ok, signed, declined, reminded,
  -- email_changed, paused, expired, resent, voided, sealed, emailed.
  event text not null check (event ~ '^[a-z_]{2,30}$'),
  -- In words: "Sent to Ananya Rao", "Signed (drawn), 3 fields".
  detail text check (char_length(detail) <= 500),
  ip inet,
  user_agent text check (char_length(user_agent) <= 500),
  at timestamptz not null default now(),
  prev_hash text,
  row_hash text not null
);
create index signature_audit_events_request_idx on public.signature_audit_events (request_id, id);

alter table public.signature_requests enable row level security;
alter table public.signers enable row level security;
alter table public.signature_audit_events enable row level security;
create policy "signature_requests: members read" on public.signature_requests
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "signers: members read" on public.signers
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "signature_audit_events: members read" on public.signature_audit_events
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "mfa: second factor when enrolled" on public.signature_requests as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.signers as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.signature_audit_events as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
grant select on public.signature_requests to authenticated;
grant select (id, workspace_id, request_id, position, slot, name, email, label, is_respondent,
  on_ending, status, signature_kind, decline_reason, sent_at, opened_at, signed_at,
  reminders_sent, sign_ip, sign_user_agent)
  on public.signers to authenticated;
grant select on public.signature_audit_events to authenticated;
-- Append-only: no role may change or remove an event; the server adds
-- them through signature_audit_add (below), which chains the hashes.
revoke insert, update, delete, truncate on public.signature_audit_events
  from anon, authenticated, service_role;
grant select on public.signature_audit_events to service_role;
revoke all on sequence public.signature_audit_events_id_seq from anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. Functions (service role only).
-- ---------------------------------------------------------------------
-- An event's hash: the one before it, then its own fields.
create function private.signature_event_hash(
  p_prev text, p_request uuid, p_signer uuid, p_event text, p_detail text,
  p_ip inet, p_ua text, p_at timestamptz
)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(extensions.digest(convert_to(concat_ws('|',
    coalesce(p_prev, ''), p_request::text, coalesce(p_signer::text, ''), p_event,
    coalesce(p_detail, ''), coalesce(host(p_ip), ''), coalesce(p_ua, ''),
    to_char(p_at at time zone 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.US')
  ), 'UTF8'), 'sha256'), 'hex');
$$;

-- Appends one event. The caller holds (or takes) the request's row lock,
-- so two events never chain from the same row.
create function private.signature_audit_append(
  p_request uuid, p_signer uuid, p_event text, p_detail text, p_ip inet, p_ua text
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  req record;
  v_at timestamptz := clock_timestamp();
  v_hash text;
  v_id bigint;
begin
  select id, workspace_id, audit_last_hash into req
    from public.signature_requests where id = p_request for update;
  if not found then
    raise exception 'request not found';
  end if;
  v_hash := private.signature_event_hash(req.audit_last_hash, p_request, p_signer, p_event,
    left(p_detail, 500), p_ip, left(p_ua, 500), v_at);
  insert into public.signature_audit_events
    (workspace_id, request_id, signer_id, event, detail, ip, user_agent, at, prev_hash, row_hash)
  values (req.workspace_id, p_request, p_signer, p_event, left(p_detail, 500), p_ip,
    left(p_ua, 500), v_at, req.audit_last_hash, v_hash)
  returning id into v_id;
  update public.signature_requests
     set audit_last_hash = v_hash, audit_count = audit_count + 1
   where id = p_request;
  return v_id;
end;
$$;

create function public.signature_audit_add(
  p_request uuid, p_signer uuid, p_event text, p_detail text, p_ip inet, p_ua text
)
returns bigint
language sql
security definer
set search_path = ''
as $$
  select private.signature_audit_append(p_request, p_signer, p_event, p_detail, p_ip, p_ua);
$$;

-- True while every event is there and unchanged: each row's hash is
-- recomputed, each points at the one before, and the newest matches
-- the request's own copy (so removing the last row shows too).
create function public.signature_audit_intact(p_request uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  e record;
  v_prev text := null;
  v_count int := 0;
  req record;
begin
  select audit_last_hash, audit_count into req
    from public.signature_requests where id = p_request;
  if not found then
    return false;
  end if;
  for e in
    select * from public.signature_audit_events where request_id = p_request order by id
  loop
    if e.prev_hash is distinct from v_prev then
      return false;
    end if;
    if e.row_hash <> private.signature_event_hash(e.prev_hash, e.request_id, e.signer_id,
        e.event, e.detail, e.ip, e.user_agent, e.at) then
      return false;
    end if;
    v_prev := e.row_hash;
    v_count := v_count + 1;
  end loop;
  return v_prev is not distinct from req.audit_last_hash and v_count = req.audit_count;
end;
$$;

-- Members see whether the trail is intact (the request page).
create function public.signature_audit_intact_for_member(p_request uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.signature_requests r
     where r.id = p_request and public.is_workspace_member(r.workspace_id)
  ) then
    return null;
  end if;
  return public.signature_audit_intact(p_request);
end;
$$;

-- The first signers get their links (the document is ready).
create function public.signature_start(p_request uuid)
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  req record;
  v_first int;
  v_ids uuid[];
begin
  select * into req from public.signature_requests where id = p_request for update;
  if not found or req.status <> 'preparing' then
    return '{}'::uuid[];
  end if;
  select min(position) into v_first from public.signers where request_id = p_request;
  update public.signers
     set status = 'sent', sent_at = now()
   where request_id = p_request and position = v_first;
  select coalesce(array_agg(id), '{}'::uuid[]) into v_ids
    from public.signers where request_id = p_request and position = v_first;
  update public.signature_requests set status = 'sent', error = null, locked_until = null
   where id = p_request;
  return v_ids;
end;
$$;

-- The signer opened their link: recorded once.
create function public.signature_open(p_signer uuid, p_via text, p_ip inet, p_ua text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  s record;
begin
  select * into s from public.signers where id = p_signer;
  if not found then
    return false;
  end if;
  perform 1 from public.signature_requests where id = s.request_id for update;
  update public.signers set status = 'opened', opened_at = now()
   where id = p_signer and status = 'sent';
  if not found then
    return false;
  end if;
  perform private.signature_audit_append(s.request_id, p_signer, 'opened',
    case when p_via = 'ending' then 'Opened on the ending page' else 'Opened from email' end,
    p_ip, p_ua);
  return true;
end;
$$;

-- Signing (server rule 2): the signer's turn has come, the request is
-- live and not expired. Saves the signature and values, records the
-- event, and returns who is next, or that sealing starts.
create function public.signature_sign(
  p_signer uuid, p_kind text, p_svg text, p_png text, p_initials text, p_values jsonb,
  p_fields int, p_ip inet, p_ua text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  s record;
  req record;
  v_next int;
  v_ids uuid[];
begin
  select * into s from public.signers where id = p_signer;
  if not found then
    return jsonb_build_object('error', 'not_found');
  end if;
  select * into req from public.signature_requests where id = s.request_id for update;
  select * into s from public.signers where id = p_signer;
  if req.status not in ('sent', 'in_progress') then
    return jsonb_build_object('error', req.status);
  end if;
  if req.expires_at <= now() then
    return jsonb_build_object('error', 'expired');
  end if;
  if s.status = 'signed' then
    return jsonb_build_object('error', 'signed');
  end if;
  if s.status not in ('sent', 'opened') then
    return jsonb_build_object('error', 'not_your_turn');
  end if;
  if (req.settings ->> 'requireCode')::boolean is true and s.code_ok_at is null then
    return jsonb_build_object('error', 'code_needed');
  end if;
  update public.signers
     set status = 'signed', signed_at = now(), signature_kind = p_kind,
         signature_svg = p_svg, signature_png = p_png, initials_png = p_initials,
         "values" = p_values, sign_ip = p_ip, sign_user_agent = left(p_ua, 500),
         next_reminder_at = null
   where id = p_signer;
  perform private.signature_audit_append(req.id, p_signer, 'signed',
    format('Signed (%s), %s %s', p_kind, p_fields, case when p_fields = 1 then 'field' else 'fields' end),
    p_ip, p_ua);
  if exists (
    select 1 from public.signers
     where request_id = req.id and position = s.position and status <> 'signed'
  ) then
    update public.signature_requests set status = 'in_progress' where id = req.id;
    return jsonb_build_object('next', '[]'::jsonb, 'sealing', false);
  end if;
  select min(position) into v_next from public.signers
   where request_id = req.id and position > s.position;
  if v_next is null then
    update public.signature_requests
       set status = 'sealing', attempts = 0, next_attempt_at = now(), locked_until = null
     where id = req.id;
    return jsonb_build_object('next', '[]'::jsonb, 'sealing', true);
  end if;
  update public.signers set status = 'sent', sent_at = now()
   where request_id = req.id and position = v_next;
  select coalesce(array_agg(id), '{}'::uuid[]) into v_ids
    from public.signers where request_id = req.id and position = v_next;
  update public.signature_requests set status = 'in_progress' where id = req.id;
  return jsonb_build_object('next', to_jsonb(v_ids), 'sealing', false);
end;
$$;

-- Declining stops the request.
create function public.signature_decline(p_signer uuid, p_reason text, p_ip inet, p_ua text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  s record;
  req record;
begin
  select * into s from public.signers where id = p_signer;
  if not found then
    return 'not_found';
  end if;
  select * into req from public.signature_requests where id = s.request_id for update;
  select * into s from public.signers where id = p_signer;
  if req.status not in ('sent', 'in_progress') then
    return req.status;
  end if;
  if req.expires_at <= now() then
    return 'expired';
  end if;
  if s.status not in ('sent', 'opened') then
    return 'not_your_turn';
  end if;
  update public.signers set status = 'declined', decline_reason = left(p_reason, 500),
         next_reminder_at = null
   where id = p_signer;
  update public.signature_requests set status = 'declined', completed_at = now()
   where id = req.id;
  update public.signers set next_reminder_at = null where request_id = req.id;
  perform private.signature_audit_append(req.id, p_signer, 'declined',
    'Declined: ' || left(p_reason, 400), p_ip, p_ua);
  return 'ok';
end;
$$;

-- The owner voids, or the answers changed (spec: required reason).
create function public.signature_void(p_request uuid, p_reason text, p_who text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.signature_requests where id = p_request for update;
  update public.signature_requests
     set status = 'voided', void_reason = left(p_reason, 500), completed_at = now()
   where id = p_request and status in ('preparing', 'sent', 'in_progress', 'paused', 'failed');
  if not found then
    return false;
  end if;
  update public.signers set next_reminder_at = null where request_id = p_request;
  perform private.signature_audit_append(p_request, null, 'voided',
    left(coalesce(p_who || ' cancelled it: ', 'Cancelled: ') || p_reason, 500), null, null);
  return true;
end;
$$;

revoke all on function private.signature_event_hash(text, uuid, uuid, text, text, inet, text, timestamptz) from public, anon, authenticated;
revoke all on function private.signature_audit_append(uuid, uuid, text, text, inet, text) from public, anon, authenticated;
revoke all on function public.signature_audit_add(uuid, uuid, text, text, inet, text) from public, anon, authenticated;
revoke all on function public.signature_audit_intact(uuid) from public, anon, authenticated;
revoke all on function public.signature_audit_intact_for_member(uuid) from public, anon;
revoke all on function public.signature_start(uuid) from public, anon, authenticated;
revoke all on function public.signature_open(uuid, text, inet, text) from public, anon, authenticated;
revoke all on function public.signature_sign(uuid, text, text, text, text, jsonb, int, inet, text) from public, anon, authenticated;
revoke all on function public.signature_decline(uuid, text, inet, text) from public, anon, authenticated;
revoke all on function public.signature_void(uuid, text, text) from public, anon, authenticated;
grant execute on function public.signature_audit_add(uuid, uuid, text, text, inet, text) to service_role;
grant execute on function public.signature_audit_intact(uuid) to service_role;
grant execute on function public.signature_audit_intact_for_member(uuid) to authenticated;
grant execute on function public.signature_start(uuid) to service_role;
grant execute on function public.signature_open(uuid, text, inet, text) to service_role;
grant execute on function public.signature_sign(uuid, text, text, text, text, jsonb, int, inet, text) to service_role;
grant execute on function public.signature_decline(uuid, text, inet, text) to service_role;
grant execute on function public.signature_void(uuid, text, text) to service_role;

-- ---------------------------------------------------------------------
-- 4. The sealing key: a self-issued certificate and its key (PKCS#12,
-- base64), made by the server the first time it seals and kept in
-- Vault. The first one stored wins, so two servers sealing at once end
-- up with the same key.
-- ---------------------------------------------------------------------
create function public.signing_seal_key()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select decrypted_secret from vault.decrypted_secrets
   where name = 'haikuform_sealing_p12' limit 1;
$$;

create function public.signing_seal_key_store(p_p12 text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_existing text;
begin
  perform pg_advisory_xact_lock(hashtext('haikuform_sealing_p12'));
  select decrypted_secret into v_existing from vault.decrypted_secrets
   where name = 'haikuform_sealing_p12' limit 1;
  if v_existing is not null then
    return v_existing;
  end if;
  perform vault.create_secret(p_p12, 'haikuform_sealing_p12',
    'Haikuform document seal (P3 spec 28)');
  return p_p12;
end;
$$;
revoke all on function public.signing_seal_key() from public, anon, authenticated;
revoke all on function public.signing_seal_key_store(text) from public, anon, authenticated;
grant execute on function public.signing_seal_key() to service_role;
grant execute on function public.signing_seal_key_store(text) to service_role;

-- ---------------------------------------------------------------------
-- 5. Files: originals, uploaded fixed PDFs, sealed copies. Private;
-- downloads use signed links valid 10 minutes.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('signatures', 'signatures', false, 52428800, array['application/pdf'])
on conflict (id) do nothing;

create function private.signature_request_files_gone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.original_path is not null then
    insert into private.storage_deletions (bucket, path, reason)
    values ('signatures', old.original_path, 'signature');
  end if;
  if old.sealed_path is not null then
    insert into private.storage_deletions (bucket, path, reason)
    values ('signatures', old.sealed_path, 'signature');
  end if;
  return old;
end;
$$;
revoke all on function private.signature_request_files_gone() from public, anon, authenticated;
create trigger signature_requests_files_gone
  after delete on public.signature_requests
  for each row execute function private.signature_request_files_gone();

do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.schedule('haikuform-signatures', '*/5 * * * *',
      $j$select public.call_cron_endpoint('/api/cron/signatures')$j$);
  end if;
end;
$$;
