-- P3 spec 31: respondent portals.
--
-- Respondents sign in with a 6-digit code sent to their email and see
-- what they sent to this workspace's portal forms: answers, where each
-- stands, documents, and Edit where the form allows it.
--
-- 1. Plans (scripts/plan-sql.ts): feature `respondent_portal`, Business
--    and up (Agency and Enterprise too).
-- 2. portal_settings, portal_forms, portal_codes, portal_sessions.
-- 3. responses.identity_email, kept from the chosen email answer by a
--    trigger on answers; a backfill for forms that join. The portal's
--    own short edit link.
-- 4. The code check, in one transaction (service role only).
-- 5. Access.
-- 6. The daily job: pruning, and plan downgrades.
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
    ('respondent_portal', 'feature'), ('consent_certificates', 'feature'), ('custom_code', 'feature'),
    ('multiple_workspaces', 'feature'), ('granular_permissions', 'feature'), ('audit_log', 'feature'),
    ('security_controls', 'feature'), ('auto_deletion', 'feature'), ('sso', 'feature'),
    ('scim', 'feature'), ('client_workspaces', 'feature'), ('white_label', 'feature')
  ) e(key, kind);
$$;

insert into public.plans (id, name, sort_order, entitlements, monthly_usd, annual_usd, monthly_inr, annual_inr, is_public, tagline)
values
  ('free', 'Free', 0, '{"responses_per_month":5000,"members":1,"upload_mb":10,"storage_mb":1000,"custom_domains":0,"ai_credits_per_month":0,"emails_per_month":500,"address_lookups_per_month":0,"documents_per_month":0,"document_templates_per_form":0,"pdf_templates_per_form":0,"approval_steps":0,"approvers_per_step":0,"signing_requests_per_month":0,"signers_per_request":0,"automations_per_form":0,"automation_steps":0,"automation_runs_per_month":0,"recording_seconds":60,"booking_types":1,"api_requests_per_minute":60,"api_burst":100,"api_requests_per_day":5000,"api_keys":2,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":false,"custom_fonts":false,"custom_seo":false,"email_templates":false,"confirmation_emails":false,"tracking_pixels":false,"calendar_sync":false,"business_apps":false,"partial_responses":false,"advanced_analytics":false,"pdf_documents":false,"ai_form_tools":false,"folders":false,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":false,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"shared_reports":false,"country_rules":false,"exit_intent":false,"quiz_timer":false,"quiz_extra_time_links":false,"outcome_quiz":false,"document_templates":false,"approvals":false,"signatures":false,"automations":false,"automation_waits":false,"respondent_portal":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 0, 0, 0, 0, true, 'Individuals, students, testing'),
  ('starter', 'Starter', 1, '{"responses_per_month":10000,"members":3,"upload_mb":50,"storage_mb":10000,"custom_domains":1,"ai_credits_per_month":100,"emails_per_month":2000,"address_lookups_per_month":250,"documents_per_month":0,"document_templates_per_form":0,"pdf_templates_per_form":0,"approval_steps":0,"approvers_per_step":0,"signing_requests_per_month":0,"signers_per_request":0,"automations_per_form":3,"automation_steps":5,"automation_runs_per_month":1000,"recording_seconds":180,"booking_types":null,"api_requests_per_minute":150,"api_burst":1000,"api_requests_per_day":50000,"api_keys":5,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":true,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"shared_reports":false,"country_rules":false,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":false,"outcome_quiz":true,"document_templates":false,"approvals":false,"signatures":false,"automations":true,"automation_waits":false,"respondent_portal":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 19, 15, 1599, 1299, true, 'Creators, freelancers, small businesses'),
  ('pro', 'Pro', 2, '{"responses_per_month":25000,"members":10,"upload_mb":100,"storage_mb":50000,"custom_domains":3,"ai_credits_per_month":1000,"emails_per_month":10000,"address_lookups_per_month":500,"documents_per_month":500,"document_templates_per_form":5,"pdf_templates_per_form":5,"approval_steps":3,"approvers_per_step":5,"signing_requests_per_month":50,"signers_per_request":5,"automations_per_form":20,"automation_steps":25,"automation_runs_per_month":10000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":300,"api_burst":10000,"api_requests_per_day":250000,"api_keys":25,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"approvals":true,"signatures":true,"automations":true,"automation_waits":true,"respondent_portal":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":true,"granular_permissions":true,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 49, 39, 4199, 3299, true, 'Growing teams, marketers, agencies'),
  ('business', 'Business', 3, '{"responses_per_month":50000,"members":null,"upload_mb":100,"storage_mb":200000,"custom_domains":null,"ai_credits_per_month":2000,"emails_per_month":25000,"address_lookups_per_month":750,"documents_per_month":5000,"document_templates_per_form":20,"pdf_templates_per_form":20,"approval_steps":10,"approvers_per_step":20,"signing_requests_per_month":500,"signers_per_request":10,"automations_per_form":20,"automation_steps":25,"automation_runs_per_month":50000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"approvals":true,"signatures":true,"automations":true,"automation_waits":true,"respondent_portal":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, 89, 69, 7599, 5899, true, 'Larger teams, IT-managed companies'),
  ('agency', 'Agency', 4, '{"responses_per_month":150000,"members":null,"upload_mb":100,"storage_mb":500000,"custom_domains":null,"ai_credits_per_month":4000,"emails_per_month":60000,"address_lookups_per_month":1000,"documents_per_month":10000,"document_templates_per_form":20,"pdf_templates_per_form":20,"approval_steps":10,"approvers_per_step":20,"signing_requests_per_month":1000,"signers_per_request":10,"automations_per_form":20,"automation_steps":25,"automation_runs_per_month":100000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":10,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"approvals":true,"signatures":true,"automations":true,"automation_waits":true,"respondent_portal":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":true,"white_label":true}'::jsonb, 149, 119, 12499, 9999, true, 'Agencies running forms for clients'),
  ('enterprise', 'Enterprise', 5, '{"responses_per_month":null,"members":null,"upload_mb":100,"storage_mb":null,"custom_domains":null,"ai_credits_per_month":5000,"emails_per_month":100000,"address_lookups_per_month":10000,"documents_per_month":10000,"document_templates_per_form":20,"pdf_templates_per_form":20,"approval_steps":10,"approvers_per_step":20,"signing_requests_per_month":1000,"signers_per_request":10,"automations_per_form":20,"automation_steps":25,"automation_runs_per_month":100000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"approvals":true,"signatures":true,"automations":true,"automation_waits":true,"respondent_portal":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, null, null, null, null, false, null)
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

-- 2. The portal's settings, its forms, codes and sessions.
create table public.portal_settings (
  workspace_id uuid primary key references public.workspaces(id) on delete cascade,
  enabled boolean not null default false,
  name text not null check (char_length(name) between 3 and 60),
  welcome text check (char_length(welcome) <= 300),
  help_email text check (help_email is null or char_length(help_email) <= 254),
  session_days int not null default 7 check (session_days in (1, 7, 30)),
  shared_computers boolean not null default false,
  -- When the portal closed because the plan dropped (the 14-day
  -- warning goes out once).
  downgrade_warned_at timestamptz,
  updated_at timestamptz not null default now()
);

create table public.portal_forms (
  form_id uuid primary key references public.forms(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  -- Question ids are stable text ids ("q_email"), not uuids.
  identity_question_id text not null check (char_length(identity_question_id) between 1 and 80),
  show_answers boolean not null default true,
  hidden_question_ids text[] not null default '{}',
  show_status boolean not null default true,
  show_documents boolean not null default true,
  added_at timestamptz not null default now()
);
create index portal_forms_workspace_idx on public.portal_forms (workspace_id);

create table public.portal_codes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  email_hash text not null,               -- sha256 of the normalised email
  code_hash text not null,                -- sha256 of salt + code
  salt text not null,
  attempts int not null default 0,
  expires_at timestamptz not null,
  used_at timestamptz,
  cancelled_at timestamptz,
  created_at timestamptz not null default now()
);
create index portal_codes_lookup_idx
  on public.portal_codes (workspace_id, email_hash, created_at desc);

create table public.portal_sessions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  email text not null,                    -- normalised
  token_hash text not null unique,        -- sha256 of the cookie value
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  ip inet,
  user_agent text check (user_agent is null or char_length(user_agent) <= 400)
);
create index portal_sessions_workspace_idx on public.portal_sessions (workspace_id, expires_at);

-- 3. Whose response it is: the chosen email answer, trimmed and
--    lowercased (no other folding: dots in Gmail addresses count).
alter table public.responses add column identity_email text;
create index responses_identity_email_idx
  on public.responses (form_id, identity_email) where identity_email is not null;

create or replace function private.portal_email(v jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(lower(btrim(case when jsonb_typeof(v) = 'string' then v #>> '{}' end)), '')
$$;

-- Kept in step on every answer write (submit and edit alike), so the
-- server never has to remember to.
create or replace function private.portal_identity_from_answer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_question text;
begin
  select pf.identity_question_id into v_question
  from public.responses r
  join public.portal_forms pf on pf.form_id = r.form_id
  where r.id = new.response_id;
  if v_question is not null and v_question = new.question_id then
    update public.responses
      set identity_email = private.portal_email(new.value)
      where id = new.response_id
        and identity_email is distinct from private.portal_email(new.value);
  end if;
  return new;
end;
$$;
create trigger answers_portal_identity
  after insert or update of value on public.answers
  for each row execute function private.portal_identity_from_answer();

-- A form joining (or changing its email question): fills its existing
-- responses in batches. Returns how many rows changed; the server calls
-- it until 0.
create or replace function public.portal_backfill(p_form_id uuid, p_limit int default 1000)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_question text;
  v_count int;
begin
  select identity_question_id into v_question from public.portal_forms where form_id = p_form_id;
  with todo as (
    select r.id, private.portal_email(a.value) as email
    from public.responses r
    left join public.answers a on a.response_id = r.id and a.question_id = v_question
    where r.form_id = p_form_id
      and r.identity_email is distinct from (case when v_question is null then null else private.portal_email(a.value) end)
    limit p_limit
  )
  update public.responses r
    set identity_email = case when v_question is null then null else todo.email end
    from todo
    where r.id = todo.id;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- The portal's Edit button mints its own short link (15 minutes), so
-- the respondent's emailed edit link keeps working beside it.
alter table public.responses
  add column portal_edit_token_hash text,
  add column portal_edit_expires_at timestamptz;
create unique index responses_portal_edit_token_idx
  on public.responses (portal_edit_token_hash) where portal_edit_token_hash is not null;

-- 4. Checking a code: one transaction locks the newest live code for
--    the email, counts the try and, on a match, uses it and opens the
--    session (the server makes the cookie token; only its hash comes
--    here). Returns ok, wrong (with tries left), expired, locked or none.
create or replace function public.portal_check_code(
  p_workspace_id uuid,
  p_email text,
  p_code text,
  p_token_hash text,
  p_session_days int,
  p_ip inet default null,
  p_user_agent text default null
)
returns table (result text, tries_left int, session_id uuid)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.portal_codes;
  v_email text := lower(btrim(p_email));
  v_session uuid;
begin
  select * into v_row from public.portal_codes
  where workspace_id = p_workspace_id
    and email_hash = encode(extensions.digest(v_email, 'sha256'), 'hex')
    and used_at is null and cancelled_at is null
  order by created_at desc
  limit 1
  for update;
  if not found then
    return query select 'none'::text, 0, null::uuid;
    return;
  end if;
  if v_row.attempts >= 5 then
    return query select 'locked'::text, 0, null::uuid;
    return;
  end if;
  if v_row.expires_at <= now() then
    return query select 'expired'::text, 0, null::uuid;
    return;
  end if;
  update public.portal_codes set attempts = attempts + 1 where id = v_row.id;
  if encode(extensions.digest(v_row.salt || coalesce(p_code, ''), 'sha256'), 'hex') <> v_row.code_hash then
    if v_row.attempts + 1 >= 5 then
      return query select 'locked'::text, 0, null::uuid;
    else
      return query select 'wrong'::text, 5 - (v_row.attempts + 1), null::uuid;
    end if;
    return;
  end if;
  update public.portal_codes set used_at = now() where id = v_row.id;
  insert into public.portal_sessions (workspace_id, email, token_hash, expires_at, ip, user_agent)
  values (
    p_workspace_id, v_email, p_token_hash,
    now() + make_interval(days => greatest(1, least(30, p_session_days))),
    p_ip, left(p_user_agent, 400)
  )
  returning id into v_session;
  return query select 'ok'::text, 0, v_session;
end;
$$;

-- 5. Access. Members read settings and forms; admins' writes go
--    through the server after its own role check. Codes and sessions
--    have no member policies at all.
alter table public.portal_settings enable row level security;
alter table public.portal_forms enable row level security;
alter table public.portal_codes enable row level security;
alter table public.portal_sessions enable row level security;
create policy "portal_settings: members read" on public.portal_settings
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "portal_forms: members read" on public.portal_forms
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "mfa: second factor when enrolled" on public.portal_settings as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.portal_forms as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.portal_codes as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.portal_sessions as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
grant select on public.portal_settings, public.portal_forms to authenticated;
revoke all on public.portal_codes, public.portal_sessions from anon, authenticated;
grant all on public.portal_settings, public.portal_forms, public.portal_codes, public.portal_sessions to service_role;

revoke all on function public.portal_backfill(uuid, int) from public, anon, authenticated;
grant execute on function public.portal_backfill(uuid, int) to service_role;
revoke all on function public.portal_check_code(uuid, text, text, text, int, inet, text) from public, anon, authenticated;
grant execute on function public.portal_check_code(uuid, text, text, text, int, inet, text) to service_role;
revoke all on function private.portal_identity_from_answer() from public, anon, authenticated;

-- 6. Daily: prune codes (a day) and old sessions (90 days after they
--    end), and warn owners whose plan dropped below Business (the portal
--    closes 14 days later).
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.schedule('haikuform-portal', '17 3 * * *',
      $j$select public.call_cron_endpoint('/api/cron/portal')$j$);
  end if;
end;
$$;
