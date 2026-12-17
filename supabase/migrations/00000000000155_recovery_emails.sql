-- P3 spec 62: abandoned-form recovery emails.
--
-- Unfinished answers already live in `responses` (in_progress, partial)
-- when a form saves answers as people go, and resume links already exist
-- (`resume_tokens`, PRD P2.8). This adds who agreed to be emailed and
-- where (`recovery_contacts`, one per unfinished response), the emails
-- (`recovery_emails`, at most two each), opt-outs, the form's settings,
-- and `responses.recovered_by_email`.

-- 1. A form's settings (Form -> Settings -> Responses -> Recovery emails).
create table public.recovery_settings (
  form_id uuid primary key references public.forms(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  enabled boolean not null default false,
  email_question_id text check (char_length(email_question_id) <= 100),
  delay_minutes int not null default 60 check (delay_minutes in (30, 60, 180, 360, 1440)),
  -- Null: no second reminder.
  second_after_hours int check (second_after_hours in (24, 48)),
  link_days int not null default 7 check (link_days in (3, 7, 14)),
  consent_mode text not null default 'auto' check (consent_mode in ('auto', 'notice', 'tickbox')),
  notice_text text check (char_length(notice_text) <= 200),
  tickbox_text text check (char_length(tickbox_text) <= 200),
  -- Answers left out of saved progress, on top of payment, signature
  -- and encrypted questions.
  excluded_question_ids text[] not null default '{}'
    check (cardinality(excluded_question_ids) <= 100),
  subject text check (char_length(subject) <= 120),
  message text check (char_length(message) <= 1000),
  updated_at timestamptz not null default now()
);

-- 2. Who may be emailed about an unfinished response: the address the
-- email question holds, and the consent they saw.
create table public.recovery_contacts (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  form_id uuid not null references public.forms(id) on delete cascade,
  response_id uuid not null unique references public.responses(id) on delete cascade,
  email text not null check (char_length(email) <= 254),
  email_hash text not null check (char_length(email_hash) = 64),
  consent_mode text not null check (consent_mode in ('notice', 'tickbox')),
  consent_text text not null check (char_length(consent_text) <= 300),
  country text check (char_length(country) <= 2),
  status text not null default 'open'
    check (status in ('open', 'emailed', 'submitted', 'recovered', 'opted_out')),
  is_test boolean not null default false,
  -- Recovered: submitted within 7 days of a recovery email.
  recovered_at timestamptz,
  -- The submitted response, when it came from another device.
  recovered_response_id uuid references public.responses(id) on delete set null,
  created_at timestamptz not null default now(),
  last_active_at timestamptz not null default now()
);
create index recovery_contacts_quiet on public.recovery_contacts (status, last_active_at)
  where status in ('open', 'emailed');
create index recovery_contacts_form on public.recovery_contacts (form_id, email_hash);
create index recovery_contacts_created on public.recovery_contacts (form_id, created_at desc);

-- 3. The emails: at most two per unfinished response.
create table public.recovery_emails (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  form_id uuid not null references public.forms(id) on delete cascade,
  contact_id uuid not null references public.recovery_contacts(id) on delete cascade,
  seq int not null check (seq in (1, 2)),
  scheduled_for timestamptz not null,
  status text not null default 'queued'
    check (status in ('queued', 'sent', 'skipped', 'failed', 'bounced')),
  skip_reason text check (skip_reason in ('submitted', 'opted_out', 'suppressed',
    'already_emailed', 'form_closed', 'test', 'daily_cap', 'turned_off', 'form_cap')),
  via text check (via in ('provider', 'smtp')),
  provider_message_id text,
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  locked_until timestamptz,
  sent_at timestamptz,
  clicked_at timestamptz,
  link_expires_at timestamptz,
  created_at timestamptz not null default now(),
  unique (contact_id, seq)
);
create index recovery_emails_due on public.recovery_emails (next_attempt_at)
  where status = 'queued';
create index recovery_emails_form on public.recovery_emails (form_id, created_at desc);
create index recovery_emails_message on public.recovery_emails (provider_message_id)
  where provider_message_id is not null;

-- 4. "Don't email me about this form again" (form_id), or any form of
-- the workspace (null).
create table public.recovery_optouts (
  id bigserial primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  email_hash text not null check (char_length(email_hash) = 64),
  form_id uuid references public.forms(id) on delete cascade,
  created_at timestamptz not null default now()
);
create unique index recovery_optouts_unique
  on public.recovery_optouts (workspace_id, email_hash, coalesce(form_id, '00000000-0000-0000-0000-000000000000'));

-- 5. Responses: brought back by a recovery email. Resume links can come
-- from one (its clicks are counted, and it works while recovery is on
-- even when the form doesn't offer resume links itself).
alter table public.responses
  add column recovered_by_email boolean not null default false;
alter table public.resume_tokens
  add column recovery_email_id uuid references public.recovery_emails(id) on delete cascade;

-- 6. Submitting: in the same transaction, the contact is marked
-- submitted (or recovered, within 7 days of an email), queued emails are
-- skipped, and the response is tagged. A response from another device
-- with the same address counts too (answers are written before the
-- status changes).
create or replace function private.recovery_on_complete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_question text;
  v_hash text;
  c record;
begin
  if new.status <> 'completed' or old.status is not distinct from 'completed' then
    return new;
  end if;
  select s.email_question_id into v_question
    from public.recovery_settings s where s.form_id = new.form_id;
  if v_question is not null then
    select private.email_hash(a.value #>> '{}') into v_hash
      from public.answers a
     where a.response_id = new.id and a.question_id = v_question
       and jsonb_typeof(a.value) = 'string';
  end if;
  for c in
    select x.id, x.response_id,
           exists (select 1 from public.recovery_emails e
                    where e.contact_id = x.id and e.status = 'sent'
                      and e.sent_at > now() - interval '7 days') as emailed
      from public.recovery_contacts x
     where x.form_id = new.form_id
       and x.status in ('open', 'emailed')
       and (x.response_id = new.id or (v_hash is not null and x.email_hash = v_hash))
  loop
    update public.recovery_contacts
       set status = case when c.emailed then 'recovered' else 'submitted' end,
           recovered_at = case when c.emailed then now() end,
           recovered_response_id = new.id
     where id = c.id;
    update public.recovery_emails
       set status = 'skipped', skip_reason = 'submitted', locked_until = null
     where contact_id = c.id and status = 'queued';
    if c.emailed then
      new.recovered_by_email := true;
    end if;
  end loop;
  return new;
end;
$$;
create trigger responses_recovery_on_complete
  before update of status on public.responses
  for each row execute function private.recovery_on_complete();

-- 7. The worker: quiet contacts get their first email queued; due
-- emails are claimed 100 at a time (skip locked).
create or replace function public.recovery_schedule(p_now timestamptz default now())
returns int
language sql
security definer
set search_path = ''
as $$
  with due as (
    insert into public.recovery_emails (workspace_id, form_id, contact_id, seq,
        scheduled_for, next_attempt_at)
    select c.workspace_id, c.form_id, c.id, 1,
        greatest(c.last_active_at, r.last_active_at) + make_interval(mins => s.delay_minutes),
        -- The database's clock, which recovery_claim compares with.
        least(p_now, now())
      from public.recovery_contacts c
      join public.recovery_settings s on s.form_id = c.form_id and s.enabled
      join public.responses r on r.id = c.response_id
     where c.status = 'open'
       and r.status <> 'completed'
       and greatest(c.last_active_at, r.last_active_at)
           <= p_now - make_interval(mins => s.delay_minutes)
       and not exists (select 1 from public.recovery_emails e where e.contact_id = c.id)
     limit 1000
    on conflict (contact_id, seq) do nothing
    returning 1
  )
  select count(*)::int from due;
$$;

create or replace function public.recovery_claim(p_limit int)
returns setof public.recovery_emails
language sql
security definer
set search_path = ''
as $$
  update public.recovery_emails e
     set locked_until = now() + interval '2 minutes'
   where e.id in (
     select id from public.recovery_emails
      where status = 'queued' and next_attempt_at <= now()
        and (locked_until is null or locked_until < now())
      order by next_attempt_at, id
      limit greatest(1, least(p_limit, 100))
      for update skip locked)
  returning e.*;
$$;

-- Why an email shouldn't go, rechecked just before sending: null when
-- it may. The form's own state and the caps are checked by the worker.
create or replace function public.recovery_stop_reason(p_email_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  e public.recovery_emails;
  c public.recovery_contacts;
  s public.recovery_settings;
  r public.responses;
begin
  select * into e from public.recovery_emails where id = p_email_id;
  if not found then return 'submitted'; end if;
  select * into c from public.recovery_contacts where id = e.contact_id;
  select * into s from public.recovery_settings where form_id = e.form_id;
  select * into r from public.responses where id = c.response_id;
  if s.form_id is null or not s.enabled then return 'turned_off'; end if;
  if c.status in ('submitted', 'recovered') or r.status = 'completed' then
    return 'submitted';
  end if;
  -- Finished on another device with the same address.
  if exists (
    select 1 from public.responses x
      join public.answers a on a.response_id = x.id and a.question_id = s.email_question_id
     where x.form_id = e.form_id and x.status = 'completed'
       and x.completed_at > now() - interval '30 days'
       and jsonb_typeof(a.value) = 'string'
       and private.email_hash(a.value #>> '{}') = c.email_hash) then
    return 'submitted';
  end if;
  if c.status = 'opted_out' or exists (
    select 1 from public.recovery_optouts o
     where o.workspace_id = e.workspace_id and o.email_hash = c.email_hash
       and (o.form_id is null or o.form_id = e.form_id)) then
    return 'opted_out';
  end if;
  if exists (select 1 from public.survey_suppressions x where x.email_hash = c.email_hash) then
    return 'suppressed';
  end if;
  if c.is_test or r.is_test or r.is_preview then return 'test'; end if;
  if exists (
    select 1 from public.recovery_emails x
      join public.recovery_contacts y on y.id = x.contact_id
     where x.form_id = e.form_id and y.email_hash = c.email_hash
       and x.contact_id <> c.id and x.status = 'sent'
       and x.sent_at > now() - interval '7 days') then
    return 'already_emailed';
  end if;
  return null;
end;
$$;

-- Turning recovery off skips every queued email at once.
create or replace function private.recovery_turned_off()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.enabled and not new.enabled then
    update public.recovery_emails
       set status = 'skipped', skip_reason = 'turned_off', locked_until = null
     where form_id = new.form_id and status = 'queued';
  end if;
  return new;
end;
$$;
create trigger recovery_settings_turned_off
  after update of enabled on public.recovery_settings
  for each row execute function private.recovery_turned_off();

revoke all on function private.recovery_on_complete() from public, anon, authenticated;
revoke all on function private.recovery_turned_off() from public, anon, authenticated;
revoke all on function public.recovery_schedule(timestamptz) from public, anon, authenticated;
revoke all on function public.recovery_claim(int) from public, anon, authenticated;
revoke all on function public.recovery_stop_reason(uuid) from public, anon, authenticated;
grant execute on function public.recovery_stop_reason(uuid) to service_role;
grant execute on function public.recovery_schedule(timestamptz) to service_role;
grant execute on function public.recovery_claim(int) to service_role;

-- 8. RLS: members read their forms' settings, and the contacts and
-- emails of responses they may see; the server writes everything.
alter table public.recovery_settings enable row level security;
alter table public.recovery_contacts enable row level security;
alter table public.recovery_emails enable row level security;
alter table public.recovery_optouts enable row level security;
create policy "recovery_settings: members read" on public.recovery_settings
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "recovery_contacts: who can see the response" on public.recovery_contacts
  for select to authenticated using (
    exists (select 1 from public.responses r where r.id = response_id));
create policy "recovery_emails: who can see the response" on public.recovery_emails
  for select to authenticated using (
    exists (select 1 from public.recovery_contacts c where c.id = contact_id));
create policy "mfa: second factor when enrolled" on public.recovery_settings as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.recovery_contacts as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.recovery_emails as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.recovery_optouts as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
revoke all on public.recovery_settings, public.recovery_contacts, public.recovery_emails,
  public.recovery_optouts from anon, authenticated;
grant select on public.recovery_settings, public.recovery_contacts to authenticated;
grant select (id, workspace_id, form_id, contact_id, seq, scheduled_for, status, skip_reason,
  via, sent_at, clicked_at, link_expires_at, created_at) on public.recovery_emails to authenticated;
grant all on public.recovery_settings, public.recovery_contacts, public.recovery_emails,
  public.recovery_optouts to service_role;
grant usage, select on sequence public.recovery_optouts_id_seq to service_role;

-- 9. Plans: recovery emails on Pro and up.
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
    ('recurring_surveys', 'feature'), ('recovery_emails', 'feature'), ('automation_waits', 'feature'),
    ('custom_smtp', 'feature'), ('respondent_portal', 'feature'), ('consent_certificates', 'feature'),
    ('custom_code', 'feature'), ('multiple_workspaces', 'feature'), ('granular_permissions', 'feature'),
    ('audit_log', 'feature'), ('security_controls', 'feature'), ('auto_deletion', 'feature'),
    ('sso', 'feature'), ('scim', 'feature'), ('client_workspaces', 'feature'),
    ('white_label', 'feature')
  ) e(key, kind);
$$;

insert into public.plans (id, name, sort_order, entitlements, monthly_usd, annual_usd, monthly_inr, annual_inr, is_public, tagline)
values
  ('free', 'Free', 0, '{"responses_per_month":5000,"members":1,"upload_mb":10,"storage_mb":1000,"custom_domains":0,"ai_credits_per_month":0,"emails_per_month":500,"address_lookups_per_month":0,"documents_per_month":0,"document_templates_per_form":0,"pdf_templates_per_form":0,"approval_steps":0,"approvers_per_step":0,"signing_requests_per_month":0,"signers_per_request":0,"automations_per_form":0,"automation_steps":0,"automation_runs_per_month":0,"survey_emails_per_day":0,"contacts_per_list":0,"contact_lists":0,"recording_seconds":60,"booking_types":1,"api_requests_per_minute":60,"api_burst":100,"api_requests_per_day":5000,"api_keys":2,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":false,"custom_fonts":false,"custom_seo":false,"email_templates":false,"confirmation_emails":false,"tracking_pixels":false,"calendar_sync":false,"business_apps":false,"partial_responses":false,"advanced_analytics":false,"pdf_documents":false,"ai_form_tools":false,"folders":false,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":false,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"shared_reports":false,"country_rules":false,"exit_intent":false,"quiz_timer":false,"quiz_extra_time_links":false,"outcome_quiz":false,"document_templates":false,"approvals":false,"signatures":false,"automations":false,"survey_sends":false,"recurring_surveys":false,"recovery_emails":false,"automation_waits":false,"custom_smtp":false,"respondent_portal":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 0, 0, 0, 0, true, 'Individuals, students, testing'),
  ('starter', 'Starter', 1, '{"responses_per_month":10000,"members":3,"upload_mb":50,"storage_mb":10000,"custom_domains":1,"ai_credits_per_month":100,"emails_per_month":2000,"address_lookups_per_month":250,"documents_per_month":0,"document_templates_per_form":0,"pdf_templates_per_form":0,"approval_steps":0,"approvers_per_step":0,"signing_requests_per_month":0,"signers_per_request":0,"automations_per_form":3,"automation_steps":5,"automation_runs_per_month":1000,"survey_emails_per_day":200,"contacts_per_list":2000,"contact_lists":5,"recording_seconds":180,"booking_types":null,"api_requests_per_minute":150,"api_burst":1000,"api_requests_per_day":50000,"api_keys":5,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":true,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"shared_reports":false,"country_rules":false,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":false,"outcome_quiz":true,"document_templates":false,"approvals":false,"signatures":false,"automations":true,"survey_sends":true,"recurring_surveys":false,"recovery_emails":false,"automation_waits":false,"custom_smtp":false,"respondent_portal":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 19, 15, 1599, 1299, true, 'Creators, freelancers, small businesses'),
  ('pro', 'Pro', 2, '{"responses_per_month":25000,"members":10,"upload_mb":100,"storage_mb":50000,"custom_domains":3,"ai_credits_per_month":1000,"emails_per_month":10000,"address_lookups_per_month":500,"documents_per_month":500,"document_templates_per_form":5,"pdf_templates_per_form":5,"approval_steps":3,"approvers_per_step":5,"signing_requests_per_month":50,"signers_per_request":5,"automations_per_form":20,"automation_steps":25,"automation_runs_per_month":10000,"survey_emails_per_day":1000,"contacts_per_list":10000,"contact_lists":25,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":300,"api_burst":10000,"api_requests_per_day":250000,"api_keys":25,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"approvals":true,"signatures":true,"automations":true,"survey_sends":true,"recurring_surveys":true,"recovery_emails":true,"automation_waits":true,"custom_smtp":true,"respondent_portal":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":true,"granular_permissions":true,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 49, 39, 4199, 3299, true, 'Growing teams, marketers, agencies'),
  ('business', 'Business', 3, '{"responses_per_month":50000,"members":null,"upload_mb":100,"storage_mb":200000,"custom_domains":null,"ai_credits_per_month":2000,"emails_per_month":25000,"address_lookups_per_month":750,"documents_per_month":5000,"document_templates_per_form":20,"pdf_templates_per_form":20,"approval_steps":10,"approvers_per_step":20,"signing_requests_per_month":500,"signers_per_request":10,"automations_per_form":20,"automation_steps":25,"automation_runs_per_month":50000,"survey_emails_per_day":5000,"contacts_per_list":50000,"contact_lists":null,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"approvals":true,"signatures":true,"automations":true,"survey_sends":true,"recurring_surveys":true,"recovery_emails":true,"automation_waits":true,"custom_smtp":true,"respondent_portal":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, 89, 69, 7599, 5899, true, 'Larger teams, IT-managed companies'),
  ('agency', 'Agency', 4, '{"responses_per_month":150000,"members":null,"upload_mb":100,"storage_mb":500000,"custom_domains":null,"ai_credits_per_month":4000,"emails_per_month":60000,"address_lookups_per_month":1000,"documents_per_month":10000,"document_templates_per_form":20,"pdf_templates_per_form":20,"approval_steps":10,"approvers_per_step":20,"signing_requests_per_month":1000,"signers_per_request":10,"automations_per_form":20,"automation_steps":25,"automation_runs_per_month":100000,"survey_emails_per_day":5000,"contacts_per_list":50000,"contact_lists":null,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":10,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"approvals":true,"signatures":true,"automations":true,"survey_sends":true,"recurring_surveys":true,"recovery_emails":true,"automation_waits":true,"custom_smtp":true,"respondent_portal":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":true,"white_label":true}'::jsonb, 149, 119, 12499, 9999, true, 'Agencies running forms for clients'),
  ('enterprise', 'Enterprise', 5, '{"responses_per_month":null,"members":null,"upload_mb":100,"storage_mb":null,"custom_domains":null,"ai_credits_per_month":5000,"emails_per_month":100000,"address_lookups_per_month":10000,"documents_per_month":10000,"document_templates_per_form":20,"pdf_templates_per_form":20,"approval_steps":10,"approvers_per_step":20,"signing_requests_per_month":1000,"signers_per_request":10,"automations_per_form":20,"automation_steps":25,"automation_runs_per_month":100000,"survey_emails_per_day":5000,"contacts_per_list":50000,"contact_lists":null,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"approvals":true,"signatures":true,"automations":true,"survey_sends":true,"recurring_surveys":true,"recovery_emails":true,"automation_waits":true,"custom_smtp":true,"respondent_portal":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, null, null, null, null, false, null)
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
