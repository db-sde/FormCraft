-- P2 spec 5: lead checks. Email and phone checks on the questions
-- themselves (form schema, no columns); here the lists the email checks
-- read, a cache of mail-server lookups, and consent certificates sealed
-- with the response they belong to.

-- ---------------------------------------------------------------------
-- 1. Domain lists: throwaway domains, free providers, team-address
--    prefixes ('role_prefix': the part before the @). Read by the server
--    only. The throwaway list is refreshed weekly from a maintained open
--    list (source 'disposable-email-domains'); ours are 'haikuform'.
-- ---------------------------------------------------------------------
create table public.email_domain_lists (
  domain text primary key check (domain = lower(domain) and length(domain) between 1 and 253),
  kind text not null check (kind in ('disposable', 'free', 'role_prefix')),
  source text not null,
  updated_at timestamptz not null default now()
);
create index email_domain_lists_source_idx on public.email_domain_lists (source, updated_at);
alter table public.email_domain_lists enable row level security;
-- No member reads it (service role only); the second-factor policy
-- every table carries (migration 37) all the same.
create policy "mfa: second factor when enrolled" on public.email_domain_lists as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
revoke all on public.email_domain_lists from anon, authenticated;
grant all on public.email_domain_lists to service_role;

insert into public.email_domain_lists (domain, kind, source) select v.d, v.k, 'haikuform' from (values
  ('gmail.com', 'free'), ('googlemail.com', 'free'), ('yahoo.com', 'free'), ('yahoo.co.in', 'free'),
  ('yahoo.in', 'free'), ('yahoo.co.uk', 'free'), ('yahoo.fr', 'free'), ('yahoo.de', 'free'),
  ('yahoo.es', 'free'), ('yahoo.it', 'free'), ('yahoo.ca', 'free'), ('yahoo.com.au', 'free'),
  ('ymail.com', 'free'), ('rocketmail.com', 'free'), ('outlook.com', 'free'), ('outlook.in', 'free'),
  ('hotmail.com', 'free'), ('hotmail.co.uk', 'free'), ('hotmail.fr', 'free'), ('hotmail.de', 'free'),
  ('hotmail.it', 'free'), ('hotmail.es', 'free'), ('live.com', 'free'), ('live.in', 'free'),
  ('live.co.uk', 'free'), ('msn.com', 'free'), ('rediffmail.com', 'free'), ('icloud.com', 'free'),
  ('me.com', 'free'), ('mac.com', 'free'), ('proton.me', 'free'), ('protonmail.com', 'free'),
  ('pm.me', 'free'), ('aol.com', 'free'), ('gmx.com', 'free'), ('gmx.de', 'free'),
  ('gmx.net', 'free'), ('web.de', 'free'), ('mail.com', 'free'), ('zoho.com', 'free'),
  ('zohomail.com', 'free'), ('zohomail.in', 'free'), ('yandex.com', 'free'), ('yandex.ru', 'free'),
  ('mail.ru', 'free'), ('inbox.com', 'free'), ('fastmail.com', 'free'), ('tutanota.com', 'free'),
  ('tuta.io', 'free'), ('hey.com', 'free'), ('qq.com', 'free'), ('163.com', 'free'),
  ('126.com', 'free')
) as v(d, k)
on conflict (domain) do nothing;

insert into public.email_domain_lists (domain, kind, source) select v.d, v.k, 'haikuform' from (values
  ('info', 'role_prefix'), ('sales', 'role_prefix'), ('admin', 'role_prefix'), ('administrator', 'role_prefix'),
  ('noreply', 'role_prefix'), ('no-reply', 'role_prefix'), ('donotreply', 'role_prefix'), ('do-not-reply', 'role_prefix'),
  ('support', 'role_prefix'), ('contact', 'role_prefix'), ('hello', 'role_prefix'), ('office', 'role_prefix'),
  ('team', 'role_prefix'), ('marketing', 'role_prefix'), ('billing', 'role_prefix'), ('accounts', 'role_prefix'),
  ('hr', 'role_prefix'), ('jobs', 'role_prefix'), ('careers', 'role_prefix'), ('webmaster', 'role_prefix'),
  ('postmaster', 'role_prefix'), ('hostmaster', 'role_prefix'), ('abuse', 'role_prefix'), ('help', 'role_prefix'),
  ('enquiries', 'role_prefix'), ('enquiry', 'role_prefix'), ('inquiries', 'role_prefix'), ('feedback', 'role_prefix'),
  ('mail', 'role_prefix'), ('press', 'role_prefix'), ('media', 'role_prefix'), ('privacy', 'role_prefix'),
  ('security', 'role_prefix'), ('service', 'role_prefix')
) as v(d, k)
on conflict (domain) do nothing;

insert into public.email_domain_lists (domain, kind, source) select v.d, v.k, 'haikuform' from (values
  ('mailinator.com', 'disposable'), ('10minutemail.com', 'disposable'), ('10minutemail.net', 'disposable'), ('guerrillamail.com', 'disposable'),
  ('guerrillamail.net', 'disposable'), ('guerrillamail.org', 'disposable'), ('guerrillamailblock.com', 'disposable'), ('sharklasers.com', 'disposable'),
  ('grr.la', 'disposable'), ('guerrillamail.biz', 'disposable'), ('pokemail.net', 'disposable'), ('spam4.me', 'disposable'),
  ('yopmail.com', 'disposable'), ('yopmail.net', 'disposable'), ('yopmail.fr', 'disposable'), ('temp-mail.org', 'disposable'),
  ('tempmail.com', 'disposable'), ('tempmail.net', 'disposable'), ('tempmailo.com', 'disposable'), ('throwawaymail.com', 'disposable'),
  ('trashmail.com', 'disposable'), ('trashmail.de', 'disposable'), ('trashmail.net', 'disposable'), ('getnada.com', 'disposable'),
  ('nada.email', 'disposable'), ('dispostable.com', 'disposable'), ('maildrop.cc', 'disposable'), ('mailnesia.com', 'disposable'),
  ('mintemail.com', 'disposable'), ('mohmal.com', 'disposable'), ('emailondeck.com', 'disposable'), ('fakeinbox.com', 'disposable'),
  ('fakemail.net', 'disposable'), ('mailcatch.com', 'disposable'), ('mytemp.email', 'disposable'), ('tempinbox.com', 'disposable'),
  ('temp-mail.io', 'disposable'), ('burnermail.io', 'disposable'), ('33mail.com', 'disposable'), ('spamgourmet.com', 'disposable'),
  ('mailpoof.com', 'disposable'), ('moakt.com', 'disposable'), ('tmail.ws', 'disposable'), ('tmpmail.org', 'disposable'),
  ('tmpmail.net', 'disposable'), ('emailfake.com', 'disposable'), ('mail.tm', 'disposable'), ('discard.email', 'disposable')
) as v(d, k)
on conflict (domain) do nothing;

-- Whether a domain can receive email (MX, else A/AAAA, RFC 5321), as last
-- looked up: kept 24 hours. Lookups that timed out aren't stored.
create table public.email_domain_checks (
  domain text primary key check (domain = lower(domain)),
  accepts_mail boolean not null,
  checked_at timestamptz not null default now()
);
alter table public.email_domain_checks enable row level security;
-- No member reads it (service role only); the second-factor policy
-- every table carries (migration 37) all the same.
create policy "mfa: second factor when enrolled" on public.email_domain_checks as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
revoke all on public.email_domain_checks from anon, authenticated;
grant all on public.email_domain_checks to service_role;

-- ---------------------------------------------------------------------
-- 2. Consent certificates: what the respondent saw and agreed to, sealed
--    when the response is sent. Insert-only: no write policies, and a
--    trigger refuses every update (the service role too). Deleting the
--    response deletes its certificate.
-- ---------------------------------------------------------------------
alter table public.forms
  add column keep_consent_certificates boolean not null default false;

create table public.consent_certificates (
  id text primary key check (id ~ '^HKC(-[0-9A-HJKMNP-TV-Z]{4}){3}$'),
  response_id uuid not null unique references public.responses (id) on delete cascade,
  workspace_id uuid not null,
  body jsonb not null check (jsonb_typeof(body) = 'object'),
  content_hash text not null check (content_hash ~ '^[0-9a-f]{64}$'),
  signature text not null check (signature ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);
create index consent_certificates_workspace_idx on public.consent_certificates (workspace_id);

create function private.consent_certificates_insert_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'consent certificates can''t be changed' using errcode = '42501';
end;
$$;
create trigger consent_certificates_insert_only
  before update on public.consent_certificates
  for each row execute function private.consent_certificates_insert_only();

alter table public.consent_certificates enable row level security;
create policy "consent_certificates: permitted members read via response"
  on public.consent_certificates for select to authenticated
  using (exists (
    select 1 from public.responses r
      join public.forms f on f.id = r.form_id
     where r.id = consent_certificates.response_id
       and public.has_permission(f.workspace_id, 'view_responses')
       and not (select public.response_is_confidential(r.form_id))
  ));
create policy "mfa: second factor when enrolled" on public.consent_certificates as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
revoke all on public.consent_certificates from anon, authenticated;
grant select on public.consent_certificates to authenticated;
grant select, insert, delete on public.consent_certificates to service_role;

-- ---------------------------------------------------------------------
-- 3. Completing a response also seals its certificate, in the same
--    transaction (same body as migration 120, plus p_certificate).
-- ---------------------------------------------------------------------
drop function public.complete_response_atomic(
  uuid, bigint, text, jsonb, text, text, boolean, text, text, timestamptz, boolean, text, text
);
create function public.complete_response_atomic(
  p_response_id uuid,
  p_revision bigint,
  p_last_question_id text,
  -- Only answers on the path the respondent actually took.
  p_answers jsonb,
  p_ending_id text,
  p_idempotency_key text,
  p_spam boolean default false,
  -- Duplicate blocking (P1 spec 8): this response's fingerprint, when
  -- the form blocks repeats and the sender isn't a member testing.
  p_repeat_kind text default null,
  p_repeat_fingerprint text default null,
  p_repeat_since timestamptz default null,
  p_repeat_count_partial boolean default false,
  p_repeat_masked text default null,
  p_repeat_method text default null,
  -- Consent certificate (P2 spec 5): sealed with the response, in this
  -- transaction. {id, workspace_id, body, content_hash, signature}.
  p_certificate jsonb default null
)
returns table (outcome text, ending_id text, form_id uuid)
language plpgsql
as $$
declare
  r public.responses;
  v_closes_at timestamptz;
  v_cap integer;
  v_taken bigint;
begin
  select * into r from public.responses where id = p_response_id for update;
  if not found then
    return query select 'not_found'::text, null::text, null::uuid;
    return;
  end if;

  -- A retried submit of a response that already went through still
  -- succeeds, whatever has happened to the form since.
  if r.status = 'completed' then
    return query select 'already'::text, r.ending_id, r.form_id;
    return;
  end if;

  select f.closes_at, f.response_cap into v_closes_at, v_cap
  from public.forms f where f.id = r.form_id;

  if v_closes_at is not null and now() >= v_closes_at then
    return query select 'closed'::text, null::text, r.form_id;
    return;
  end if;

  if p_repeat_kind is not null and p_repeat_fingerprint is not null then
    perform pg_advisory_xact_lock(
      hashtextextended(r.form_id::text || '|' || p_repeat_kind || '|' || p_repeat_fingerprint, 0)
    );
    if public.repeat_exists(
      r.form_id, p_repeat_kind, p_repeat_fingerprint, p_repeat_since,
      p_repeat_count_partial, p_response_id
    ) then
      -- Nothing of this attempt is kept but a masked note for the owner.
      insert into public.blocked_repeats (form_id, method, masked)
      values (r.form_id, coalesce(p_repeat_method, 'answer'), left(p_repeat_masked, 80));
      delete from public.responses where id = p_response_id;
      return query select 'duplicate'::text, null::text, r.form_id;
      return;
    end if;
    insert into public.response_fingerprints (response_id, form_id, kind, fingerprint)
    values (p_response_id, r.form_id, p_repeat_kind, p_repeat_fingerprint)
    on conflict (response_id, kind)
    do update set fingerprint = excluded.fingerprint, created_at = now();
  end if;

  if v_cap is not null then
    -- Completions of a capped form take turns on the form's row, so the
    -- count below always includes the one that finished just before.
    -- (NO KEY UPDATE: new responses, which only reference the form, can
    -- still be started meanwhile.)
    perform 1 from public.forms f where f.id = r.form_id for no key update;
    -- Suspected spam never uses up a place.
    select count(*) into v_taken
    from public.responses x
    where x.form_id = r.form_id and x.status = 'completed' and not x.spam_suspected;
    if v_taken >= v_cap then
      return query select 'full'::text, null::text, r.form_id;
      return;
    end if;
  end if;

  insert into public.answers (response_id, question_id, value, updated_at)
  select p_response_id, e.key, e.value, now()
  from jsonb_each(p_answers) as e
  where e.value not in ('""'::jsonb, '{}'::jsonb, '[]'::jsonb, 'null'::jsonb)
  on conflict (response_id, question_id)
  do update set value = excluded.value, updated_at = excluded.updated_at;

  -- Answers left behind on a branch the respondent later logic-jumped
  -- away from, and ones the respondent cleared, aren't part of this
  -- submission.
  delete from public.answers a
  where a.response_id = p_response_id
    and not (
      a.question_id = any (
        select e.key from jsonb_each(p_answers) as e where e.value not in ('""'::jsonb, '{}'::jsonb, '[]'::jsonb, 'null'::jsonb)
      )
    );

  if p_certificate is not null then
    insert into public.consent_certificates
      (id, response_id, workspace_id, body, content_hash, signature)
    values (
      p_certificate->>'id', p_response_id, (p_certificate->>'workspace_id')::uuid,
      p_certificate->'body', p_certificate->>'content_hash', p_certificate->>'signature'
    );
  end if;

  update public.responses as t
  set status = 'completed',
      -- Never move the revision backwards (a trigger rejects that).
      client_revision = greatest(p_revision, t.client_revision + 1),
      last_question_id = p_last_question_id,
      last_active_at = now(),
      completed_at = now(),
      ending_id = p_ending_id,
      idempotency_key = p_idempotency_key,
      spam_suspected = p_spam
  where t.id = p_response_id;

  return query select 'completed'::text, p_ending_id, r.form_id;
end;
$$;
revoke all on function public.complete_response_atomic(
  uuid, bigint, text, jsonb, text, text, boolean, text, text, timestamptz, boolean, text, text, jsonb
) from public, anon, authenticated;
grant execute on function public.complete_response_atomic(
  uuid, bigint, text, jsonb, text, text, boolean, text, text, timestamptz, boolean, text, text, jsonb
) to service_role;

-- ---------------------------------------------------------------------
-- 4. Plans and entitlement keys (scripts/plan-sql.ts): lead_checks (Pro
--    and up), consent_certificates (Business and Agency).
-- ---------------------------------------------------------------------
create or replace function private.entitlement_kinds()
returns table (key text, kind text)
language sql
immutable
set search_path = ''
as $$
  select * from (values
    ('responses_per_month', 'limit'), ('members', 'limit'), ('upload_mb', 'limit'),
    ('storage_mb', 'limit'), ('custom_domains', 'limit'), ('ai_credits_per_month', 'limit'),
    ('emails_per_month', 'limit'), ('address_lookups_per_month', 'limit'), ('recording_seconds', 'limit'),
    ('booking_types', 'limit'), ('api_requests_per_minute', 'limit'), ('api_burst', 'limit'),
    ('api_requests_per_day', 'limit'), ('api_keys', 'limit'), ('client_workspace_slots', 'limit'),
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
    ('consent_certificates', 'feature'), ('multiple_workspaces', 'feature'), ('granular_permissions', 'feature'),
    ('audit_log', 'feature'), ('auto_deletion', 'feature'), ('sso', 'feature'),
    ('scim', 'feature'), ('client_workspaces', 'feature'), ('white_label', 'feature')
  ) e(key, kind);
$$;

insert into public.plans (id, name, sort_order, entitlements, monthly_usd, annual_usd, monthly_inr, annual_inr, is_public, tagline)
values
  ('free', 'Free', 0, '{"responses_per_month":5000,"members":1,"upload_mb":10,"storage_mb":1000,"custom_domains":0,"ai_credits_per_month":0,"emails_per_month":500,"address_lookups_per_month":0,"recording_seconds":60,"booking_types":1,"api_requests_per_minute":60,"api_burst":100,"api_requests_per_day":5000,"api_keys":2,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":false,"custom_fonts":false,"custom_seo":false,"email_templates":false,"confirmation_emails":false,"tracking_pixels":false,"calendar_sync":false,"business_apps":false,"partial_responses":false,"advanced_analytics":false,"pdf_documents":false,"ai_form_tools":false,"folders":false,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":false,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"consent_certificates":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 0, 0, 0, 0, true, 'Individuals, students, testing'),
  ('starter', 'Starter', 1, '{"responses_per_month":10000,"members":3,"upload_mb":50,"storage_mb":10000,"custom_domains":1,"ai_credits_per_month":100,"emails_per_month":2000,"address_lookups_per_month":250,"recording_seconds":180,"booking_types":null,"api_requests_per_minute":150,"api_burst":1000,"api_requests_per_day":50000,"api_keys":5,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":true,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"consent_certificates":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 19, 15, 1599, 1299, true, 'Creators, freelancers, small businesses'),
  ('pro', 'Pro', 2, '{"responses_per_month":25000,"members":10,"upload_mb":100,"storage_mb":50000,"custom_domains":3,"ai_credits_per_month":1000,"emails_per_month":10000,"address_lookups_per_month":500,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":300,"api_burst":10000,"api_requests_per_day":250000,"api_keys":25,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"consent_certificates":false,"multiple_workspaces":true,"granular_permissions":true,"audit_log":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 49, 39, 4199, 3299, true, 'Growing teams, marketers, agencies'),
  ('business', 'Business', 3, '{"responses_per_month":50000,"members":null,"upload_mb":100,"storage_mb":200000,"custom_domains":null,"ai_credits_per_month":2000,"emails_per_month":25000,"address_lookups_per_month":750,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"consent_certificates":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, 89, 69, 7599, 5899, true, 'Larger teams, IT-managed companies'),
  ('agency', 'Agency', 4, '{"responses_per_month":150000,"members":null,"upload_mb":100,"storage_mb":500000,"custom_domains":null,"ai_credits_per_month":4000,"emails_per_month":60000,"address_lookups_per_month":1000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":10,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"consent_certificates":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":true,"white_label":true}'::jsonb, 149, 119, 12499, 9999, true, 'Agencies running forms for clients'),
  ('enterprise', 'Enterprise', 5, '{"responses_per_month":null,"members":null,"upload_mb":100,"storage_mb":null,"custom_domains":null,"ai_credits_per_month":5000,"emails_per_month":100000,"address_lookups_per_month":10000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"consent_certificates":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, null, null, null, null, false, null)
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
