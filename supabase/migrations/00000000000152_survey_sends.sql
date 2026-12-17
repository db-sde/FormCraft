-- P3 spec 40: send surveys to a contact list.
--
-- 1. Plans: survey sends on Starter and up, with daily email caps,
--    contacts per list and lists.
-- 2. The workspace's time zone.
-- 3. Contacts and contact lists.
-- 4. Sends, recipients and the provider's message ids.
-- 5. Daily caps.
-- 6. Functions.
-- 7. Access.
-- 8. The every-minute job.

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
    ('signatures', 'feature'), ('automations', 'feature'), ('survey_sends', 'feature'),
    ('automation_waits', 'feature'), ('custom_smtp', 'feature'), ('respondent_portal', 'feature'),
    ('consent_certificates', 'feature'), ('custom_code', 'feature'), ('multiple_workspaces', 'feature'),
    ('granular_permissions', 'feature'), ('audit_log', 'feature'), ('security_controls', 'feature'),
    ('auto_deletion', 'feature'), ('sso', 'feature'), ('scim', 'feature'),
    ('client_workspaces', 'feature'), ('white_label', 'feature')
  ) e(key, kind);
$$;

insert into public.plans (id, name, sort_order, entitlements, monthly_usd, annual_usd, monthly_inr, annual_inr, is_public, tagline)
values
  ('free', 'Free', 0, '{"responses_per_month":5000,"members":1,"upload_mb":10,"storage_mb":1000,"custom_domains":0,"ai_credits_per_month":0,"emails_per_month":500,"address_lookups_per_month":0,"documents_per_month":0,"document_templates_per_form":0,"pdf_templates_per_form":0,"approval_steps":0,"approvers_per_step":0,"signing_requests_per_month":0,"signers_per_request":0,"automations_per_form":0,"automation_steps":0,"automation_runs_per_month":0,"survey_emails_per_day":0,"contacts_per_list":0,"contact_lists":0,"recording_seconds":60,"booking_types":1,"api_requests_per_minute":60,"api_burst":100,"api_requests_per_day":5000,"api_keys":2,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":false,"custom_fonts":false,"custom_seo":false,"email_templates":false,"confirmation_emails":false,"tracking_pixels":false,"calendar_sync":false,"business_apps":false,"partial_responses":false,"advanced_analytics":false,"pdf_documents":false,"ai_form_tools":false,"folders":false,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":false,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"shared_reports":false,"country_rules":false,"exit_intent":false,"quiz_timer":false,"quiz_extra_time_links":false,"outcome_quiz":false,"document_templates":false,"approvals":false,"signatures":false,"automations":false,"survey_sends":false,"automation_waits":false,"custom_smtp":false,"respondent_portal":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 0, 0, 0, 0, true, 'Individuals, students, testing'),
  ('starter', 'Starter', 1, '{"responses_per_month":10000,"members":3,"upload_mb":50,"storage_mb":10000,"custom_domains":1,"ai_credits_per_month":100,"emails_per_month":2000,"address_lookups_per_month":250,"documents_per_month":0,"document_templates_per_form":0,"pdf_templates_per_form":0,"approval_steps":0,"approvers_per_step":0,"signing_requests_per_month":0,"signers_per_request":0,"automations_per_form":3,"automation_steps":5,"automation_runs_per_month":1000,"survey_emails_per_day":200,"contacts_per_list":2000,"contact_lists":5,"recording_seconds":180,"booking_types":null,"api_requests_per_minute":150,"api_burst":1000,"api_requests_per_day":50000,"api_keys":5,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":true,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"shared_reports":false,"country_rules":false,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":false,"outcome_quiz":true,"document_templates":false,"approvals":false,"signatures":false,"automations":true,"survey_sends":true,"automation_waits":false,"custom_smtp":false,"respondent_portal":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 19, 15, 1599, 1299, true, 'Creators, freelancers, small businesses'),
  ('pro', 'Pro', 2, '{"responses_per_month":25000,"members":10,"upload_mb":100,"storage_mb":50000,"custom_domains":3,"ai_credits_per_month":1000,"emails_per_month":10000,"address_lookups_per_month":500,"documents_per_month":500,"document_templates_per_form":5,"pdf_templates_per_form":5,"approval_steps":3,"approvers_per_step":5,"signing_requests_per_month":50,"signers_per_request":5,"automations_per_form":20,"automation_steps":25,"automation_runs_per_month":10000,"survey_emails_per_day":1000,"contacts_per_list":10000,"contact_lists":25,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":300,"api_burst":10000,"api_requests_per_day":250000,"api_keys":25,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"approvals":true,"signatures":true,"automations":true,"survey_sends":true,"automation_waits":true,"custom_smtp":true,"respondent_portal":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":true,"granular_permissions":true,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 49, 39, 4199, 3299, true, 'Growing teams, marketers, agencies'),
  ('business', 'Business', 3, '{"responses_per_month":50000,"members":null,"upload_mb":100,"storage_mb":200000,"custom_domains":null,"ai_credits_per_month":2000,"emails_per_month":25000,"address_lookups_per_month":750,"documents_per_month":5000,"document_templates_per_form":20,"pdf_templates_per_form":20,"approval_steps":10,"approvers_per_step":20,"signing_requests_per_month":500,"signers_per_request":10,"automations_per_form":20,"automation_steps":25,"automation_runs_per_month":50000,"survey_emails_per_day":5000,"contacts_per_list":50000,"contact_lists":null,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"approvals":true,"signatures":true,"automations":true,"survey_sends":true,"automation_waits":true,"custom_smtp":true,"respondent_portal":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, 89, 69, 7599, 5899, true, 'Larger teams, IT-managed companies'),
  ('agency', 'Agency', 4, '{"responses_per_month":150000,"members":null,"upload_mb":100,"storage_mb":500000,"custom_domains":null,"ai_credits_per_month":4000,"emails_per_month":60000,"address_lookups_per_month":1000,"documents_per_month":10000,"document_templates_per_form":20,"pdf_templates_per_form":20,"approval_steps":10,"approvers_per_step":20,"signing_requests_per_month":1000,"signers_per_request":10,"automations_per_form":20,"automation_steps":25,"automation_runs_per_month":100000,"survey_emails_per_day":5000,"contacts_per_list":50000,"contact_lists":null,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":10,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"approvals":true,"signatures":true,"automations":true,"survey_sends":true,"automation_waits":true,"custom_smtp":true,"respondent_portal":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":true,"white_label":true}'::jsonb, 149, 119, 12499, 9999, true, 'Agencies running forms for clients'),
  ('enterprise', 'Enterprise', 5, '{"responses_per_month":null,"members":null,"upload_mb":100,"storage_mb":null,"custom_domains":null,"ai_credits_per_month":5000,"emails_per_month":100000,"address_lookups_per_month":10000,"documents_per_month":10000,"document_templates_per_form":20,"pdf_templates_per_form":20,"approval_steps":10,"approvers_per_step":20,"signing_requests_per_month":1000,"signers_per_request":10,"automations_per_form":20,"automation_steps":25,"automation_runs_per_month":100000,"survey_emails_per_day":5000,"contacts_per_list":50000,"contact_lists":null,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"approvals":true,"signatures":true,"automations":true,"survey_sends":true,"automation_waits":true,"custom_smtp":true,"respondent_portal":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, null, null, null, null, false, null)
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

-- 2. Where the workspace is: sending windows and daily caps follow its
--    time zone (set from the first send's screen). Support clears a
--    workspace stopped by three automatic pauses.
alter table public.workspaces
  add column if not exists time_zone text check (time_zone is null or char_length(time_zone) between 1 and 64),
  add column if not exists surveys_cleared_at timestamptz;

-- 3. Contacts: one per email in a workspace, on any number of lists.
create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  email text not null check (email = lower(email) and char_length(email) between 3 and 254),
  first_name text check (char_length(first_name) <= 100),
  last_name text check (char_length(last_name) <= 100),
  fields jsonb not null default '{}' check (jsonb_typeof(fields) = 'object'),
  -- Fields changed by hand: an import never overwrites them.
  edited text[] not null default '{}',
  status text not null default 'active'
    check (status in ('active', 'unsubscribed', 'bounced', 'complained')),
  status_at timestamptz,
  created_at timestamptz not null default now(),
  unique (workspace_id, email)
);

create table public.contact_lists (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  source text not null check (source in ('csv', 'responses', 'sheet')),
  -- Form ids and question ids, or a connection, spreadsheet and tab.
  source_ref jsonb,
  -- The custom fields this list's source brings (CSV and Sheet columns).
  field_names text[] not null default '{}',
  last_synced_at timestamptz,
  last_error text check (char_length(last_error) <= 300),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index contact_lists_workspace on public.contact_lists (workspace_id);

create table public.contact_list_members (
  list_id uuid not null references public.contact_lists(id) on delete cascade,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  primary key (list_id, contact_id)
);
create index contact_list_members_contact on public.contact_list_members (contact_id);

-- 4. Sends and their recipients.
create table public.survey_sends (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  form_id uuid not null references public.forms(id) on delete cascade,
  -- A list a send used can't be deleted on its own (no action, checked
  -- at the end of the statement, so deleting the workspace still works).
  list_id uuid references public.contact_lists(id),
  schedule_id uuid,
  wave_no int,
  name text not null check (char_length(name) between 1 and 80),
  -- From name, reply-to, subject, message, prefill and reminders.
  email jsonb not null default '{}',
  first_question_in_email boolean not null default false,
  status text not null default 'draft'
    check (status in ('draft', 'scheduled', 'sending', 'paused', 'sent', 'cancelled')),
  time_zone text not null default 'UTC' check (char_length(time_zone) between 1 and 64),
  -- The sending window, in minutes after local midnight.
  window_start smallint not null default 540 check (window_start between 0 and 1439),
  window_end smallint not null default 1140 check (window_end between 1 and 1440),
  scheduled_at timestamptz,
  started_at timestamptz,
  finished_at timestamptz,
  paused_reason text check (char_length(paused_reason) <= 300),
  auto_paused_at timestamptz,
  -- "Send reminder now": everyone who hasn't completed, once a day.
  manual_reminder_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (window_start < window_end)
);
create index survey_sends_form on public.survey_sends (form_id, created_at desc);
create index survey_sends_active on public.survey_sends (status)
  where status in ('scheduled', 'sending', 'paused', 'sent');

create table public.survey_send_recipients (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  send_id uuid not null references public.survey_sends(id) on delete cascade,
  contact_id uuid not null references public.contacts(id) on delete cascade,
  -- Set when the invite goes: the link's token is derived from the
  -- recipient (never stored); this is its SHA-256.
  token_hash text unique,
  status text not null default 'queued' check (status in
    ('queued', 'sent', 'opened', 'started', 'completed', 'bounced', 'unsubscribed', 'skipped', 'failed')),
  skip_reason text check (char_length(skip_reason) <= 300),
  provider_message_id text,
  sent_at timestamptz,
  opened_at timestamptz,
  started_at timestamptz,
  completed_at timestamptz,
  last_change_at timestamptz not null default now(),
  response_id uuid references public.responses(id) on delete set null,
  reminders_sent int not null default 0,
  last_reminder_at timestamptz,
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  locked_until timestamptz,
  inmail_answer jsonb,
  unique (send_id, contact_id)
);
create index survey_send_recipients_status on public.survey_send_recipients (send_id, status);
create index survey_send_recipients_response on public.survey_send_recipients (response_id)
  where response_id is not null;
create index survey_send_recipients_contact on public.survey_send_recipients (contact_id);

-- Each email's provider id, for the provider's webhooks (invites and
-- reminders each have their own).
create table public.survey_messages (
  message_id text primary key,
  recipient_id uuid not null references public.survey_send_recipients(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  kind text not null check (kind in ('invite', 'reminder')),
  created_at timestamptz not null default now()
);
create index survey_messages_recipient on public.survey_messages (recipient_id);

-- Webhook events already applied (the provider's event id).
create table public.survey_email_events (
  event_id text primary key check (char_length(event_id) <= 200),
  created_at timestamptz not null default now()
);

-- Addresses no workspace may email from the shared subdomain: SHA-256
-- of the address, after a hard bounce or a complaint anywhere.
create table public.survey_suppressions (
  email_hash text primary key check (char_length(email_hash) = 64),
  reason text not null check (reason in ('bounced', 'complained')),
  created_at timestamptz not null default now()
);

-- 5. Daily caps: per workspace (its own day) and across an agency.
create table public.send_daily_usage (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  day date not null,
  sent int not null default 0 check (sent >= 0),
  primary key (workspace_id, day)
);
create table public.agency_send_usage (
  agency_id uuid not null,
  day date not null,
  sent int not null default 0 check (sent >= 0),
  primary key (agency_id, day)
);

-- 6. Functions (service role).

-- The SHA-256 of an address, as the suppression list keeps it.
create or replace function private.email_hash(p_email text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(sha256(convert_to(lower(trim(p_email)), 'UTF8')), 'hex');
$$;

-- Adds or merges contacts and puts them on a list. A merge fills empty
-- fields only; fields edited by hand are never overwritten. Returns how
-- many joined the list and how many were already on it.
create or replace function public.contacts_import(
  p_workspace_id uuid,
  p_list_id uuid,
  p_rows jsonb,
  p_max int
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_added int;
  v_total int;
  v_count int;
begin
  if not exists (
    select 1 from public.contact_lists where id = p_list_id and workspace_id = p_workspace_id
  ) then
    raise exception 'list not found';
  end if;
  with incoming as (
    select distinct on (lower(trim(x.email)))
      lower(trim(x.email)) as email,
      nullif(trim(x.first_name), '') as first_name,
      nullif(trim(x.last_name), '') as last_name,
      coalesce(x.fields, '{}'::jsonb) as fields
    from jsonb_to_recordset(p_rows) as x(email text, first_name text, last_name text, fields jsonb)
    where x.email is not null
  ),
  upserted as (
    insert into public.contacts (workspace_id, email, first_name, last_name, fields)
    select p_workspace_id, i.email, left(i.first_name, 100), left(i.last_name, 100), i.fields
    from incoming i
    on conflict (workspace_id, email) do update set
      first_name = case
        when 'first_name' = any(public.contacts.edited) then public.contacts.first_name
        else coalesce(public.contacts.first_name, excluded.first_name) end,
      last_name = case
        when 'last_name' = any(public.contacts.edited) then public.contacts.last_name
        else coalesce(public.contacts.last_name, excluded.last_name) end,
      fields = excluded.fields || public.contacts.fields
    returning id
  ),
  joined as (
    insert into public.contact_list_members (list_id, contact_id, workspace_id)
    select p_list_id, u.id, p_workspace_id from upserted u
    on conflict do nothing
    returning contact_id
  )
  select (select count(*) from joined), (select count(*) from upserted)
    into v_added, v_count;
  select count(*) into v_total from public.contact_list_members where list_id = p_list_id;
  if p_max is not null and v_total > p_max then
    raise exception 'list_full: % of %', v_total, p_max;
  end if;
  return jsonb_build_object('added', v_added, 'already', v_count - v_added, 'total', v_total);
end;
$$;

-- A synced list (responses, a Sheet) keeps only the addresses its
-- source has now; the contacts stay in the workspace.
create or replace function public.contacts_list_keep(p_list_id uuid, p_emails text[])
returns int
language sql
security definer
set search_path = ''
as $$
  with gone as (
    delete from public.contact_list_members m
    using public.contacts c
    where m.list_id = p_list_id and c.id = m.contact_id
      and not (c.email = any(p_emails))
    returning 1
  )
  select count(*)::int from gone;
$$;

-- Who a send to this list would reach, and why the others are skipped.
create or replace function public.survey_audience(p_list_id uuid)
returns table (total int, reach int, unsubscribed int, bounced int, complained int, suppressed int)
language sql
stable
security definer
set search_path = ''
as $$
  select
    count(*)::int,
    count(*) filter (where c.status = 'active' and s.email_hash is null)::int,
    count(*) filter (where c.status = 'unsubscribed')::int,
    count(*) filter (where c.status = 'bounced')::int,
    count(*) filter (where c.status = 'complained')::int,
    count(*) filter (where c.status = 'active' and s.email_hash is not null)::int
  from public.contact_list_members m
  join public.contacts c on c.id = m.contact_id
  left join public.survey_suppressions s on s.email_hash = private.email_hash(c.email)
  where m.list_id = p_list_id;
$$;

-- Copies a list's members onto a send: active ones queued, the others
-- skipped with the reason. Run again before a scheduled send starts, it
-- adds whoever joined since.
create or replace function public.survey_add_recipients(p_send_id uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int;
begin
  with added as (
    insert into public.survey_send_recipients (workspace_id, send_id, contact_id, status, skip_reason)
    select s.workspace_id, s.id, c.id,
      case when c.status = 'active' and sup.email_hash is null then 'queued' else 'skipped' end,
      case
        when c.status <> 'active' then c.status
        when sup.email_hash is not null then 'suppressed'
      end
    from public.survey_sends s
    join public.contact_list_members m on m.list_id = s.list_id
    join public.contacts c on c.id = m.contact_id
    left join public.survey_suppressions sup on sup.email_hash = private.email_hash(c.email)
    where s.id = p_send_id
    on conflict (send_id, contact_id) do nothing
    returning 1
  )
  select count(*) into v_count from added;
  return v_count;
end;
$$;

-- Reserves up to p_n emails of today's cap (and the agency's); returns
-- how many may go now.
create or replace function public.survey_reserve(
  p_workspace_id uuid,
  p_day date,
  p_n int,
  p_cap int,
  p_agency_id uuid,
  p_agency_day date,
  p_agency_cap int
)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_used int;
  v_agency int;
  v_grant int;
begin
  insert into public.send_daily_usage (workspace_id, day) values (p_workspace_id, p_day)
    on conflict do nothing;
  select sent into v_used from public.send_daily_usage
    where workspace_id = p_workspace_id and day = p_day for update;
  v_grant := greatest(0, least(p_n, coalesce(p_cap - v_used, p_n)));
  if p_agency_id is not null and p_agency_cap is not null and v_grant > 0 then
    insert into public.agency_send_usage (agency_id, day) values (p_agency_id, p_agency_day)
      on conflict do nothing;
    select sent into v_agency from public.agency_send_usage
      where agency_id = p_agency_id and day = p_agency_day for update;
    v_grant := greatest(0, least(v_grant, p_agency_cap - v_agency));
    update public.agency_send_usage set sent = sent + v_grant
      where agency_id = p_agency_id and day = p_agency_day;
  end if;
  update public.send_daily_usage set sent = sent + v_grant
    where workspace_id = p_workspace_id and day = p_day;
  return v_grant;
end;
$$;

-- Gives back what a failed batch reserved.
create or replace function public.survey_release(
  p_workspace_id uuid,
  p_day date,
  p_n int,
  p_agency_id uuid,
  p_agency_day date
)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.send_daily_usage set sent = greatest(0, sent - p_n)
    where workspace_id = p_workspace_id and day = p_day;
  update public.agency_send_usage set sent = greatest(0, sent - p_n)
    where agency_id = p_agency_id and day = p_agency_day;
$$;

-- Takes a batch of due invites (or reminders) for one send, for two
-- minutes, so two runs never send the same email.
create or replace function public.survey_claim(
  p_send_id uuid,
  p_kind text,
  p_limit int,
  p_delays int[] default '{}',
  p_manual_at timestamptz default null
)
returns setof public.survey_send_recipients
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_kind = 'invite' then
    return query
    update public.survey_send_recipients r
       set locked_until = now() + interval '2 minutes'
     where r.id in (
       select id from public.survey_send_recipients
        where send_id = p_send_id and status = 'queued' and next_attempt_at <= now()
          and (locked_until is null or locked_until < now())
        order by next_attempt_at, id
        limit p_limit
        for update skip locked)
    returning r.*;
  else
    return query
    update public.survey_send_recipients r
       set locked_until = now() + interval '2 minutes'
     where r.id in (
       select id from public.survey_send_recipients
        where send_id = p_send_id
          and status in ('sent', 'opened', 'started')
          and next_attempt_at <= now()
          and (locked_until is null or locked_until < now())
          and (
            (reminders_sent < coalesce(array_length(p_delays, 1), 0)
              and sent_at + make_interval(days => p_delays[reminders_sent + 1]) <= now())
            or (p_manual_at is not null and sent_at < p_manual_at
              and (last_reminder_at is null or last_reminder_at < p_manual_at))
          )
        order by sent_at, id
        limit p_limit
        for update skip locked)
    returning r.*;
  end if;
end;
$$;

-- What a respondent's link reaches, by the token's hash: the only way
-- respondent pages find a recipient.
create or replace function public.survey_invite(p_token_hash text)
returns table (
  recipient_id uuid,
  workspace_id uuid,
  send_id uuid,
  form_id uuid,
  status text,
  sent_at timestamptz,
  response_id uuid,
  send_status text,
  email jsonb,
  contact_email text,
  first_name text,
  last_name text,
  fields jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.workspace_id, r.send_id, s.form_id, r.status, r.sent_at, r.response_id,
    s.status, s.email, c.email, c.first_name, c.last_name, c.fields
  from public.survey_send_recipients r
  join public.survey_sends s on s.id = r.send_id
  join public.contacts c on c.id = r.contact_id
  where r.token_hash = p_token_hash;
$$;

-- A response from a personal link moves its recipient on: Started once
-- something is answered, Completed when submitted. Never backwards.
create or replace function private.survey_response_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status is distinct from old.status and new.status in ('partial', 'completed') then
    update public.survey_send_recipients r set
      status = case when new.status = 'completed' then 'completed' else 'started' end,
      started_at = coalesce(r.started_at, now()),
      completed_at = case when new.status = 'completed' then now() else r.completed_at end,
      last_change_at = now()
    where r.response_id = new.id
      and (
        (new.status = 'completed' and r.status in ('sent', 'opened', 'started', 'unsubscribed'))
        or (new.status = 'partial' and r.status in ('sent', 'opened'))
      );
  end if;
  return new;
end;
$$;
create trigger responses_survey_status
  after update of status on public.responses
  for each row execute function private.survey_response_status();

-- Old counters and webhook ids.
create or replace function public.survey_prune()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v int := 0;
  n int;
begin
  delete from public.survey_email_events where created_at < now() - interval '7 days';
  get diagnostics n = row_count; v := v + n;
  delete from public.send_daily_usage where day < current_date - 60;
  get diagnostics n = row_count; v := v + n;
  delete from public.agency_send_usage where day < current_date - 60;
  get diagnostics n = row_count; v := v + n;
  return v;
end;
$$;

revoke all on function private.email_hash(text) from public, anon, authenticated;
revoke all on function private.survey_response_status() from public, anon, authenticated;
revoke all on function public.contacts_import(uuid, uuid, jsonb, int) from public, anon, authenticated;
revoke all on function public.contacts_list_keep(uuid, text[]) from public, anon, authenticated;
revoke all on function public.survey_audience(uuid) from public, anon, authenticated;
revoke all on function public.survey_add_recipients(uuid) from public, anon, authenticated;
revoke all on function public.survey_reserve(uuid, date, int, int, uuid, date, int) from public, anon, authenticated;
revoke all on function public.survey_release(uuid, date, int, uuid, date) from public, anon, authenticated;
revoke all on function public.survey_claim(uuid, text, int, int[], timestamptz) from public, anon, authenticated;
revoke all on function public.survey_invite(text) from public, anon, authenticated;
revoke all on function public.survey_prune() from public, anon, authenticated;
grant execute on function public.contacts_import(uuid, uuid, jsonb, int) to service_role;
grant execute on function public.contacts_list_keep(uuid, text[]) to service_role;
grant execute on function public.survey_audience(uuid) to service_role;
grant execute on function public.survey_add_recipients(uuid) to service_role;
grant execute on function public.survey_reserve(uuid, date, int, int, uuid, date, int) to service_role;
grant execute on function public.survey_release(uuid, date, int, uuid, date) to service_role;
grant execute on function public.survey_claim(uuid, text, int, int[], timestamptz) to service_role;
grant execute on function public.survey_invite(text) to service_role;
grant execute on function public.survey_prune() to service_role;

-- A send's numbers for its status page: recipients by status, emails
-- sent per local day, complaints, and who's still due each reminder.
create or replace function public.survey_send_stats(p_send_id uuid, p_time_zone text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'counts', coalesce((
      select jsonb_object_agg(status, n) from (
        select status, count(*) as n from public.survey_send_recipients
        where send_id = p_send_id group by status) x), '{}'::jsonb),
    'reached', (select count(*) from public.survey_send_recipients
      where send_id = p_send_id and sent_at is not null),
    'complained', (select count(*) from public.survey_send_recipients
      where send_id = p_send_id and skip_reason = 'complained'),
    'waiting', jsonb_build_array(
      (select count(*) from public.survey_send_recipients
        where send_id = p_send_id and status in ('sent', 'opened', 'started') and reminders_sent < 1),
      (select count(*) from public.survey_send_recipients
        where send_id = p_send_id and status in ('sent', 'opened', 'started') and reminders_sent < 2)),
    'days', coalesce((
      select jsonb_agg(jsonb_build_object('day', d, 'sent', n) order by d) from (
        select (sent_at at time zone p_time_zone)::date as d, count(*) as n
        from public.survey_send_recipients
        where send_id = p_send_id and sent_at is not null group by 1) y), '[]'::jsonb)
  );
$$;
revoke all on function public.survey_send_stats(uuid, text) from public, anon, authenticated;
grant execute on function public.survey_send_stats(uuid, text) to service_role;

-- 7. Access. Members read contacts, lists, sends and recipients; every
--    change goes through the server, which checks the member may edit.
--    Message ids, webhook ids, suppressions and counters are server only.
alter table public.contacts enable row level security;
alter table public.contact_lists enable row level security;
alter table public.contact_list_members enable row level security;
alter table public.survey_sends enable row level security;
alter table public.survey_send_recipients enable row level security;
alter table public.survey_messages enable row level security;
alter table public.survey_email_events enable row level security;
alter table public.survey_suppressions enable row level security;
alter table public.send_daily_usage enable row level security;
alter table public.agency_send_usage enable row level security;
create policy "contacts: members read" on public.contacts
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "contact_lists: members read" on public.contact_lists
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "contact_list_members: members read" on public.contact_list_members
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "survey_sends: members read" on public.survey_sends
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "survey_send_recipients: members read" on public.survey_send_recipients
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "send_daily_usage: members read" on public.send_daily_usage
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "mfa: second factor when enrolled" on public.contacts as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.contact_lists as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.contact_list_members as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.survey_sends as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.survey_send_recipients as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.survey_messages as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.survey_email_events as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.survey_suppressions as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.send_daily_usage as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.agency_send_usage as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
revoke all on public.contacts, public.contact_lists, public.contact_list_members,
  public.survey_sends, public.survey_send_recipients, public.survey_messages,
  public.survey_email_events, public.survey_suppressions, public.send_daily_usage,
  public.agency_send_usage from anon, authenticated;
grant select on public.contacts, public.contact_lists, public.contact_list_members,
  public.survey_sends, public.send_daily_usage to authenticated;
-- Recipients without the token's hash.
grant select (
  id, workspace_id, send_id, contact_id, status, skip_reason, sent_at, opened_at,
  started_at, completed_at, last_change_at, response_id, reminders_sent, last_reminder_at
) on public.survey_send_recipients to authenticated;
grant all on public.contacts, public.contact_lists, public.contact_list_members,
  public.survey_sends, public.survey_send_recipients, public.survey_messages,
  public.survey_email_events, public.survey_suppressions, public.send_daily_usage,
  public.agency_send_usage to service_role;

-- 8. The every-minute job that sends invites and reminders.
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.schedule('haikuform-surveys', '* * * * *',
      $j$select public.call_cron_endpoint('/api/cron/surveys')$j$);
  end if;
end;
$$;
