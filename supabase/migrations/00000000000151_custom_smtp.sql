-- P3 spec 39: custom SMTP.
--
-- Owners send their forms' notification, confirmation, approval and
-- portal sign-in emails through their own mail server.
--
-- 1. Plans (scripts/plan-sql.ts): feature `custom_smtp`, Pro and up.
-- 2. smtp_settings (the password lives in Supabase Vault; the row holds
--    only the secret's id), smtp_events (30 days), smtp_retired_secrets.
-- 3. outgoing_emails: the queue for emails that go through a workspace's
--    own server, and smtp_hourly, the per-workspace hourly counter.
-- 4. Functions (service role only): save settings and secret in one
--    transaction, read the password, turn off, claim queued emails,
--    take an hourly slot, prune.
-- 5. Access.
-- 6. The every-minute job that sends the queue.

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
    ('custom_smtp', 'feature'), ('respondent_portal', 'feature'), ('consent_certificates', 'feature'),
    ('custom_code', 'feature'), ('multiple_workspaces', 'feature'), ('granular_permissions', 'feature'),
    ('audit_log', 'feature'), ('security_controls', 'feature'), ('auto_deletion', 'feature'),
    ('sso', 'feature'), ('scim', 'feature'), ('client_workspaces', 'feature'),
    ('white_label', 'feature')
  ) e(key, kind);
$$;

insert into public.plans (id, name, sort_order, entitlements, monthly_usd, annual_usd, monthly_inr, annual_inr, is_public, tagline)
values
  ('free', 'Free', 0, '{"responses_per_month":5000,"members":1,"upload_mb":10,"storage_mb":1000,"custom_domains":0,"ai_credits_per_month":0,"emails_per_month":500,"address_lookups_per_month":0,"documents_per_month":0,"document_templates_per_form":0,"pdf_templates_per_form":0,"approval_steps":0,"approvers_per_step":0,"signing_requests_per_month":0,"signers_per_request":0,"automations_per_form":0,"automation_steps":0,"automation_runs_per_month":0,"recording_seconds":60,"booking_types":1,"api_requests_per_minute":60,"api_burst":100,"api_requests_per_day":5000,"api_keys":2,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":false,"custom_fonts":false,"custom_seo":false,"email_templates":false,"confirmation_emails":false,"tracking_pixels":false,"calendar_sync":false,"business_apps":false,"partial_responses":false,"advanced_analytics":false,"pdf_documents":false,"ai_form_tools":false,"folders":false,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":false,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"shared_reports":false,"country_rules":false,"exit_intent":false,"quiz_timer":false,"quiz_extra_time_links":false,"outcome_quiz":false,"document_templates":false,"approvals":false,"signatures":false,"automations":false,"automation_waits":false,"custom_smtp":false,"respondent_portal":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 0, 0, 0, 0, true, 'Individuals, students, testing'),
  ('starter', 'Starter', 1, '{"responses_per_month":10000,"members":3,"upload_mb":50,"storage_mb":10000,"custom_domains":1,"ai_credits_per_month":100,"emails_per_month":2000,"address_lookups_per_month":250,"documents_per_month":0,"document_templates_per_form":0,"pdf_templates_per_form":0,"approval_steps":0,"approvers_per_step":0,"signing_requests_per_month":0,"signers_per_request":0,"automations_per_form":3,"automation_steps":5,"automation_runs_per_month":1000,"recording_seconds":180,"booking_types":null,"api_requests_per_minute":150,"api_burst":1000,"api_requests_per_day":50000,"api_keys":5,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":true,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"shared_reports":false,"country_rules":false,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":false,"outcome_quiz":true,"document_templates":false,"approvals":false,"signatures":false,"automations":true,"automation_waits":false,"custom_smtp":false,"respondent_portal":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 19, 15, 1599, 1299, true, 'Creators, freelancers, small businesses'),
  ('pro', 'Pro', 2, '{"responses_per_month":25000,"members":10,"upload_mb":100,"storage_mb":50000,"custom_domains":3,"ai_credits_per_month":1000,"emails_per_month":10000,"address_lookups_per_month":500,"documents_per_month":500,"document_templates_per_form":5,"pdf_templates_per_form":5,"approval_steps":3,"approvers_per_step":5,"signing_requests_per_month":50,"signers_per_request":5,"automations_per_form":20,"automation_steps":25,"automation_runs_per_month":10000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":300,"api_burst":10000,"api_requests_per_day":250000,"api_keys":25,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"approvals":true,"signatures":true,"automations":true,"automation_waits":true,"custom_smtp":true,"respondent_portal":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":true,"granular_permissions":true,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 49, 39, 4199, 3299, true, 'Growing teams, marketers, agencies'),
  ('business', 'Business', 3, '{"responses_per_month":50000,"members":null,"upload_mb":100,"storage_mb":200000,"custom_domains":null,"ai_credits_per_month":2000,"emails_per_month":25000,"address_lookups_per_month":750,"documents_per_month":5000,"document_templates_per_form":20,"pdf_templates_per_form":20,"approval_steps":10,"approvers_per_step":20,"signing_requests_per_month":500,"signers_per_request":10,"automations_per_form":20,"automation_steps":25,"automation_runs_per_month":50000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"approvals":true,"signatures":true,"automations":true,"automation_waits":true,"custom_smtp":true,"respondent_portal":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, 89, 69, 7599, 5899, true, 'Larger teams, IT-managed companies'),
  ('agency', 'Agency', 4, '{"responses_per_month":150000,"members":null,"upload_mb":100,"storage_mb":500000,"custom_domains":null,"ai_credits_per_month":4000,"emails_per_month":60000,"address_lookups_per_month":1000,"documents_per_month":10000,"document_templates_per_form":20,"pdf_templates_per_form":20,"approval_steps":10,"approvers_per_step":20,"signing_requests_per_month":1000,"signers_per_request":10,"automations_per_form":20,"automation_steps":25,"automation_runs_per_month":100000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":10,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"approvals":true,"signatures":true,"automations":true,"automation_waits":true,"custom_smtp":true,"respondent_portal":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":true,"white_label":true}'::jsonb, 149, 119, 12499, 9999, true, 'Agencies running forms for clients'),
  ('enterprise', 'Enterprise', 5, '{"responses_per_month":null,"members":null,"upload_mb":100,"storage_mb":null,"custom_domains":null,"ai_credits_per_month":5000,"emails_per_month":100000,"address_lookups_per_month":10000,"documents_per_month":10000,"document_templates_per_form":20,"pdf_templates_per_form":20,"approval_steps":10,"approvers_per_step":20,"signing_requests_per_month":1000,"signers_per_request":10,"automations_per_form":20,"automation_steps":25,"automation_runs_per_month":100000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"approvals":true,"signatures":true,"automations":true,"automation_waits":true,"custom_smtp":true,"respondent_portal":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, null, null, null, null, false, null)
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

-- 2. Settings and events.
create table public.smtp_settings (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  enabled boolean not null default false,
  host text not null check (char_length(host) between 3 and 253),
  port int not null check (port in (465, 587, 2525)),
  username text not null check (char_length(username) between 1 and 200),
  -- Supabase Vault secret; the password itself is never in this table.
  password_secret_id uuid,
  from_name text check (from_name is null or char_length(from_name) <= 60),
  from_address text not null check (char_length(from_address) between 3 and 254),
  reply_to text check (reply_to is null or char_length(reply_to) <= 254),
  dkim_selector text check (dkim_selector is null or dkim_selector ~ '^[A-Za-z0-9._-]{1,63}$'),
  hourly_limit int not null default 200 check (hourly_limit between 10 and 5000),
  fallback text not null default 'haikuform' check (fallback in ('haikuform', 'hold')),
  state text not null default 'working' check (state in ('working', 'failing')),
  failing_since timestamptz,
  -- Temporary failures in a row; 3 makes the server Failing.
  temp_failures int not null default 0,
  -- While failing: when the server was last tried, and what happened to
  -- the emails since it started failing.
  last_try_at timestamptz,
  affected_fallback int not null default 0,
  affected_held int not null default 0,
  alerted_at timestamptz,
  last_error text check (last_error is null or char_length(last_error) <= 300),
  last_error_at timestamptz,
  last_tested_at timestamptz,
  last_tested_by uuid references auth.users (id) on delete set null,
  dns_checks jsonb,
  dns_checked_at timestamptz,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);

create table public.smtp_events (
  id bigserial primary key,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  email_id uuid,
  kind text not null check (kind in ('sent', 'temp_fail', 'perm_fail', 'fallback', 'held', 'test', 'state_change')),
  -- What the email was ("Confirmation to meera.i…@outlook.com"); never its body.
  label text check (label is null or char_length(label) <= 160),
  -- The server's reply line, trimmed to 300 characters.
  reply text check (reply is null or char_length(reply) <= 300),
  at timestamptz not null default now()
);
create index smtp_events_workspace_idx on public.smtp_events (workspace_id, at desc);

-- Secrets of turned-off settings, deleted from Vault 7 days later.
create table public.smtp_retired_secrets (
  secret_id uuid primary key,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  delete_after timestamptz not null
);

-- 3. The queue. Only emails that go through a workspace's own server
--    wait here; everything else is sent straight away as before.
create table public.outgoing_emails (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  label text not null check (char_length(label) <= 160),
  idempotency_key text check (idempotency_key is null or char_length(idempotency_key) <= 256),
  -- {to, subject, html, text, fromName, from, replyTo, attachments}; cleared
  -- a day after the email is sent.
  payload jsonb,
  -- Portal sign-in codes: Haikuform's email when the server fails, even
  -- when the owner chose to hold failed emails.
  always_deliver boolean not null default false,
  via text not null default 'smtp' check (via in ('provider', 'smtp', 'fallback')),
  status text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'failed', 'held')),
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  locked_until timestamptz,
  last_reply text check (last_reply is null or char_length(last_reply) <= 300),
  created_at timestamptz not null default now(),
  -- When it last joined the queue (a resent held email starts again);
  -- one waiting over 2 hours for the hourly limit uses the fallback rule.
  queued_at timestamptz not null default now(),
  sent_at timestamptz,
  unique (workspace_id, idempotency_key)
);
create index outgoing_emails_due_idx on public.outgoing_emails (next_attempt_at)
  where status in ('queued', 'sending');
create index outgoing_emails_workspace_idx on public.outgoing_emails (workspace_id, created_at desc);

create table public.smtp_hourly (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  hour timestamptz not null,
  sent int not null default 0,
  primary key (workspace_id, hour)
);

-- 4. Functions.

-- Saves the settings, and the password when a new one is given, in one
-- transaction: the old secret is deleted from Vault with it.
create or replace function public.smtp_save_settings(
  p_workspace_id uuid,
  p_settings jsonb,
  p_password text,
  p_user_id uuid
) returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old uuid;
  v_new uuid;
begin
  select password_secret_id into v_old
    from public.smtp_settings where workspace_id = p_workspace_id for update;
  if p_password is not null then
    if char_length(p_password) not between 1 and 500 then
      raise exception 'password length' using errcode = '22023';
    end if;
    v_new := vault.create_secret(p_password, null, 'smtp password for workspace ' || p_workspace_id);
  else
    v_new := v_old;
  end if;
  if v_new is null then
    raise exception 'no password' using errcode = '22023';
  end if;
  insert into public.smtp_settings (
    workspace_id, enabled, host, port, username, password_secret_id, from_name,
    from_address, reply_to, dkim_selector, hourly_limit, fallback, state,
    failing_since, temp_failures, last_try_at, affected_fallback, affected_held,
    last_error, last_error_at, last_tested_at, last_tested_by, updated_by, updated_at
  ) values (
    p_workspace_id, true, p_settings ->> 'host', (p_settings ->> 'port')::int,
    p_settings ->> 'username', v_new, nullif(p_settings ->> 'fromName', ''),
    p_settings ->> 'fromAddress', nullif(p_settings ->> 'replyTo', ''),
    nullif(p_settings ->> 'dkimSelector', ''), (p_settings ->> 'hourlyLimit')::int,
    p_settings ->> 'fallback', 'working', null, 0, null, 0, 0, null, null, now(),
    p_user_id, p_user_id, now()
  )
  on conflict (workspace_id) do update set
    enabled = true,
    host = excluded.host,
    port = excluded.port,
    username = excluded.username,
    password_secret_id = excluded.password_secret_id,
    from_name = excluded.from_name,
    from_address = excluded.from_address,
    reply_to = excluded.reply_to,
    dkim_selector = excluded.dkim_selector,
    hourly_limit = excluded.hourly_limit,
    fallback = excluded.fallback,
    state = 'working',
    failing_since = null,
    temp_failures = 0,
    last_try_at = null,
    affected_fallback = 0,
    affected_held = 0,
    last_error = null,
    last_error_at = null,
    last_tested_at = now(),
    last_tested_by = p_user_id,
    updated_by = p_user_id,
    updated_at = now();
  -- A replaced password goes at once; one kept for a turned-off server
  -- isn't retired any more.
  delete from public.smtp_retired_secrets where secret_id = v_new;
  if v_old is not null and v_old is distinct from v_new then
    delete from public.smtp_retired_secrets where secret_id = v_old;
    delete from vault.secrets where id = v_old;
  end if;
end;
$$;

-- The password, for the sending worker and the test send only.
create or replace function public.smtp_password(p_workspace_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select d.decrypted_secret
    from public.smtp_settings s
    join vault.decrypted_secrets d on d.id = s.password_secret_id
   where s.workspace_id = p_workspace_id;
$$;

-- Turning it off: everything goes through Haikuform's email at once; the
-- password is deleted 7 days later unless it's turned on again.
create or replace function public.smtp_turn_off(p_workspace_id uuid, p_user_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_secret uuid;
begin
  update public.smtp_settings
     set enabled = false, state = 'working', failing_since = null, temp_failures = 0,
         updated_by = p_user_id, updated_at = now()
   where workspace_id = p_workspace_id and enabled
  returning password_secret_id into v_secret;
  if not found then
    return false;
  end if;
  if v_secret is not null then
    insert into public.smtp_retired_secrets (secret_id, workspace_id, delete_after)
    values (v_secret, p_workspace_id, now() + interval '7 days')
    on conflict (secret_id) do update set delete_after = excluded.delete_after;
  end if;
  return true;
end;
$$;

-- Claims queued emails that are due (and ones whose claim ran out), for
-- 2 minutes. Oldest first; one workspace's only when given.
create or replace function public.outgoing_email_claim(p_limit int, p_workspace_id uuid default null)
returns setof public.outgoing_emails
language sql
security definer
set search_path = ''
as $$
  update public.outgoing_emails e
     set status = 'sending', locked_until = now() + interval '2 minutes'
   where e.id in (
     select id from public.outgoing_emails
      where ((status = 'queued' and next_attempt_at <= now())
          or (status = 'sending' and locked_until < now()))
        and (p_workspace_id is null or workspace_id = p_workspace_id)
      order by created_at
      limit greatest(1, least(p_limit, 500))
      for update skip locked
   )
  returning e.*;
$$;

-- One more email this hour, if the workspace's hourly limit allows it.
create or replace function public.smtp_take_slot(p_workspace_id uuid, p_limit int)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ok boolean;
begin
  insert into public.smtp_hourly as h (workspace_id, hour, sent)
  values (p_workspace_id, date_trunc('hour', now()), 1)
  on conflict (workspace_id, hour) do update
    set sent = h.sent + 1
    where h.sent + 1 <= p_limit
  returning true into v_ok;
  return coalesce(v_ok, false);
end;
$$;

-- Daily tidying: retired passwords past their 7 days, events and queue
-- rows older than 30 days, email bodies a day after sending, old counters.
create or replace function public.smtp_prune()
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_secret record;
  v_count int := 0;
begin
  for v_secret in
    delete from public.smtp_retired_secrets where delete_after <= now() returning secret_id
  loop
    update public.smtp_settings set password_secret_id = null
     where password_secret_id = v_secret.secret_id and not enabled;
    delete from vault.secrets where id = v_secret.secret_id;
    v_count := v_count + 1;
  end loop;
  delete from public.smtp_events where at < now() - interval '30 days';
  delete from public.outgoing_emails where created_at < now() - interval '30 days';
  update public.outgoing_emails set payload = null
   where status = 'sent' and payload is not null and sent_at < now() - interval '1 day';
  delete from public.smtp_hourly where hour < now() - interval '2 days';
  return v_count;
end;
$$;

-- A deleted workspace (or settings row) takes its password with it.
create or replace function private.smtp_drop_secret()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_table_name = 'smtp_settings' then
    if old.password_secret_id is not null then
      delete from vault.secrets where id = old.password_secret_id;
    end if;
  elsif not exists (
    select 1 from public.smtp_settings s
     where s.password_secret_id = old.secret_id and s.enabled
  ) then
    -- Not when the server was turned on again with the same password.
    delete from vault.secrets where id = old.secret_id;
  end if;
  return old;
end;
$$;
create trigger smtp_settings_drop_secret
  after delete on public.smtp_settings
  for each row execute function private.smtp_drop_secret();
create trigger smtp_retired_secrets_drop_secret
  after delete on public.smtp_retired_secrets
  for each row execute function private.smtp_drop_secret();
revoke all on function private.smtp_drop_secret() from public, anon, authenticated;

-- 5. Access. Admins read the settings (never the secret's id); members
--    read the events. The queue, counters and secrets are server only.
alter table public.smtp_settings enable row level security;
alter table public.smtp_events enable row level security;
alter table public.smtp_retired_secrets enable row level security;
alter table public.outgoing_emails enable row level security;
alter table public.smtp_hourly enable row level security;
create policy "smtp_settings: admins read" on public.smtp_settings
  for select to authenticated using (public.can_admin_workspace(workspace_id));
create policy "smtp_events: members read" on public.smtp_events
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "mfa: second factor when enrolled" on public.smtp_settings as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.smtp_events as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.smtp_retired_secrets as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.outgoing_emails as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.smtp_hourly as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
revoke all on public.smtp_settings, public.smtp_events, public.smtp_retired_secrets,
  public.outgoing_emails, public.smtp_hourly from anon, authenticated;
grant select (
  workspace_id, enabled, host, port, username, from_name, from_address, reply_to,
  dkim_selector, hourly_limit, fallback, state, failing_since, last_error,
  last_error_at, last_tested_at, dns_checks, dns_checked_at, updated_at
) on public.smtp_settings to authenticated;
grant select on public.smtp_events to authenticated;
grant all on public.smtp_settings, public.smtp_events, public.smtp_retired_secrets,
  public.outgoing_emails, public.smtp_hourly to service_role;
grant usage on sequence public.smtp_events_id_seq to service_role;

revoke all on function public.smtp_save_settings(uuid, jsonb, text, uuid) from public, anon, authenticated;
grant execute on function public.smtp_save_settings(uuid, jsonb, text, uuid) to service_role;
revoke all on function public.smtp_password(uuid) from public, anon, authenticated;
grant execute on function public.smtp_password(uuid) to service_role;
revoke all on function public.smtp_turn_off(uuid, uuid) from public, anon, authenticated;
grant execute on function public.smtp_turn_off(uuid, uuid) to service_role;
revoke all on function public.outgoing_email_claim(int, uuid) from public, anon, authenticated;
grant execute on function public.outgoing_email_claim(int, uuid) to service_role;
revoke all on function public.smtp_take_slot(uuid, int) from public, anon, authenticated;
grant execute on function public.smtp_take_slot(uuid, int) to service_role;
revoke all on function public.smtp_prune() from public, anon, authenticated;
grant execute on function public.smtp_prune() to service_role;

-- 6. Every minute: send what's queued, try failing servers again, and
--    once a day re-check DNS and tidy up.
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.schedule('haikuform-smtp', '* * * * *',
      $j$select public.call_cron_endpoint('/api/cron/smtp')$j$);
  end if;
end;
$$;
