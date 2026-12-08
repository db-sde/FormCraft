-- Formflow features, stage 3: Meta Conversions API (Pro).
--
-- Lead (on submit) and Purchase (when the form's payment succeeds) go to
-- Meta from the server as well as from the browser pixel, with the same
-- event id, so Meta counts each once and ad reporting keeps working when
-- a browser blocks the pixel.
--
-- * meta_capi_settings: one row per form. The browser pixel's id stays
--   in forms.meta_pixel_id (one pixel per form). The access token is
--   encrypted by the app (AES-256-GCM, src/lib/crypto) and never read by
--   anyone but the server: no grants at all.
-- * meta_capi_deliveries: one row per event sent from the server, with
--   hashed customer details only (never a raw email or phone, never the
--   token). Deleted with the response (erasure requests included).
-- * responses: whether the respondent agreed to the consent line, when,
--   and which wording (its hash); and meta_signals, what Meta needs to
--   match the event (IP, browser, click and browser ids), kept only when
--   the form sends to Meta and consent allows it.
-- * The sender runs from the once-a-minute webhooks job; nothing calls
--   Meta inside the submit request.

-- ---------------------------------------------------------------------------
-- 1. Settings
-- ---------------------------------------------------------------------------

create table public.meta_capi_settings (
  form_id          uuid primary key references public.forms (id) on delete cascade,
  enabled          boolean not null default true,
  token            jsonb,
  token_hint       text check (token_hint is null or char_length(token_hint) <= 20),
  test_event_code  text check (test_event_code is null or test_event_code ~ '^[A-Za-z0-9]{1,40}$'),
  events           jsonb not null default
    '{"Lead":true,"Purchase":true,"ViewContent":false,"CompleteRegistration":false}'::jsonb
    check (jsonb_typeof(events) = 'object'),
  match_fields     jsonb not null default
    '{"em":true,"ph":true,"fn":false,"ln":false,"ct":false,"zp":false}'::jsonb
    check (jsonb_typeof(match_fields) = 'object'),
  consent_mode     text not null default 'ask_everyone'
    check (consent_mode in ('ask_everyone', 'ask_regulated', 'dont_ask')),
  consent_text     text not null check (char_length(consent_text) between 10 and 500),
  -- (Postgres caps a regex repeat at 255, so the length is its own check.)
  privacy_url      text check (
    privacy_url is null or (privacy_url ~ '^https://[^\s]{3,}$' and char_length(privacy_url) <= 500)
  ),
  default_country_code text not null default '91' check (default_country_code ~ '^[0-9]{1,3}$'),
  status           text not null default 'needs_token'
    check (status in ('ok', 'needs_token', 'paused')),
  last_error       text check (last_error is null or char_length(last_error) <= 500),
  token_alerted_at timestamptz,
  last_event_at    timestamptz,
  updated_at       timestamptz not null default now()
);

comment on table public.meta_capi_settings is
  'Meta Conversions API per form (Formflow features, stage 3). Server only.';

-- ---------------------------------------------------------------------------
-- 2. Deliveries
-- ---------------------------------------------------------------------------

create table public.meta_capi_deliveries (
  id               uuid primary key default gen_random_uuid(),
  form_id          uuid not null references public.forms (id) on delete cascade,
  response_id      uuid references public.responses (id) on delete cascade,
  event_name       text not null check (event_name in ('Lead', 'Purchase', 'CompleteRegistration')),
  event_id         text not null check (char_length(event_id) <= 100),
  event_time       timestamptz not null,
  payload          jsonb not null check (jsonb_typeof(payload) = 'object'),
  status           text not null default 'queued'
    check (status in ('queued', 'sent', 'failed', 'retrying', 'held', 'test')),
  attempts         int not null default 0,
  next_attempt_at  timestamptz,
  http_status      int,
  fbtrace_id       text,
  error_code       int,
  error_message    text check (error_message is null or char_length(error_message) <= 500),
  meta_response    jsonb,
  pixel_fired      boolean,
  created_at       timestamptz not null default now(),
  sent_at          timestamptz
);

-- One server event per response and kind (a retried submit or a
-- repeated payment webhook adds nothing).
create unique index meta_capi_deliveries_once
  on public.meta_capi_deliveries (response_id, event_name)
  where response_id is not null;
create index meta_capi_deliveries_due
  on public.meta_capi_deliveries (status, next_attempt_at);
create index meta_capi_deliveries_form
  on public.meta_capi_deliveries (form_id, created_at desc);

comment on table public.meta_capi_deliveries is
  'Events sent to Meta from the server, hashed details only (Formflow features, stage 3).';

-- ---------------------------------------------------------------------------
-- 3. Responses
-- ---------------------------------------------------------------------------

alter table public.responses
  add column meta_consent boolean,
  add column meta_consent_at timestamptz,
  add column meta_consent_text_hash text
    check (meta_consent_text_hash is null or meta_consent_text_hash ~ '^[0-9a-f]{64}$'),
  add column meta_signals jsonb
    check (meta_signals is null or jsonb_typeof(meta_signals) = 'object');

comment on column public.responses.meta_consent is
  'Ticked the Meta consent line: true, false, or null when it wasn''t asked.';
comment on column public.responses.meta_signals is
  'What Meta needs to match the event (IP, browser, fbp, fbc, page), kept only when sending is allowed.';

-- ---------------------------------------------------------------------------
-- 4. Access: the server only
-- ---------------------------------------------------------------------------

alter table public.meta_capi_settings enable row level security;
alter table public.meta_capi_deliveries enable row level security;
revoke all on public.meta_capi_settings from anon, authenticated;
revoke all on public.meta_capi_deliveries from anon, authenticated;
create policy "mfa: second factor when enrolled" on public.meta_capi_settings as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.meta_capi_deliveries as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));

-- ---------------------------------------------------------------------------
-- 5. Plans: meta_capi on Pro and up (scripts/plan-sql.ts)
-- ---------------------------------------------------------------------------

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
    ('api_requests_per_day', 'limit'), ('api_keys', 'limit'), ('popup_embeds', 'feature'),
    ('multilingual', 'feature'), ('scheduling', 'feature'), ('slack', 'feature'),
    ('payments', 'feature'), ('api_access', 'feature'), ('remove_branding', 'feature'),
    ('custom_fonts', 'feature'), ('custom_seo', 'feature'), ('email_templates', 'feature'),
    ('confirmation_emails', 'feature'), ('tracking_pixels', 'feature'), ('calendar_sync', 'feature'),
    ('business_apps', 'feature'), ('partial_responses', 'feature'), ('advanced_analytics', 'feature'),
    ('pdf_documents', 'feature'), ('ai_form_tools', 'feature'), ('folders', 'feature'),
    ('advanced_pixels', 'feature'), ('team_hosts', 'feature'), ('crm', 'feature'),
    ('ai_insights', 'feature'), ('advanced_reports', 'feature'), ('step_timing', 'feature'),
    ('meta_capi', 'feature'), ('response_workflow', 'feature'), ('submission_editing', 'feature'),
    ('team_notifications', 'feature'), ('block_library', 'feature'), ('advanced_logic', 'feature'),
    ('data_lookups', 'feature'), ('dynamic_themes', 'feature'), ('embed_controls', 'feature'),
    ('ab_testing', 'feature'), ('email_otp', 'feature'), ('multiple_workspaces', 'feature'),
    ('granular_permissions', 'feature'), ('audit_log', 'feature'), ('auto_deletion', 'feature'),
    ('sso', 'feature'), ('scim', 'feature')
  ) e(key, kind);
$$;

insert into public.plans (id, name, sort_order, entitlements, monthly_usd, annual_usd, monthly_inr, annual_inr, is_public, tagline)
values
  ('free', 'Free', 0, '{"responses_per_month":5000,"members":1,"upload_mb":10,"storage_mb":1000,"custom_domains":0,"ai_credits_per_month":0,"emails_per_month":500,"address_lookups_per_month":0,"recording_seconds":60,"booking_types":1,"api_requests_per_minute":60,"api_burst":100,"api_requests_per_day":5000,"api_keys":2,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":false,"custom_fonts":false,"custom_seo":false,"email_templates":false,"confirmation_emails":false,"tracking_pixels":false,"calendar_sync":false,"business_apps":false,"partial_responses":false,"advanced_analytics":false,"pdf_documents":false,"ai_form_tools":false,"folders":false,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ab_testing":false,"email_otp":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"auto_deletion":false,"sso":false,"scim":false}'::jsonb, 0, 0, 0, 0, true, 'Individuals, students, testing'),
  ('starter', 'Starter', 1, '{"responses_per_month":10000,"members":3,"upload_mb":50,"storage_mb":10000,"custom_domains":1,"ai_credits_per_month":100,"emails_per_month":2000,"address_lookups_per_month":500,"recording_seconds":180,"booking_types":null,"api_requests_per_minute":150,"api_burst":1000,"api_requests_per_day":50000,"api_keys":5,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ab_testing":false,"email_otp":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"auto_deletion":false,"sso":false,"scim":false}'::jsonb, 19, 15, 1599, 1299, true, 'Creators, freelancers, small businesses'),
  ('pro', 'Pro', 2, '{"responses_per_month":25000,"members":10,"upload_mb":100,"storage_mb":50000,"custom_domains":3,"ai_credits_per_month":1000,"emails_per_month":10000,"address_lookups_per_month":2000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":300,"api_burst":10000,"api_requests_per_day":250000,"api_keys":25,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ab_testing":true,"email_otp":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":false,"auto_deletion":false,"sso":false,"scim":false}'::jsonb, 49, 39, 4199, 3299, true, 'Growing teams, marketers, agencies'),
  ('business', 'Business', 3, '{"responses_per_month":50000,"members":null,"upload_mb":100,"storage_mb":200000,"custom_domains":null,"ai_credits_per_month":2000,"emails_per_month":25000,"address_lookups_per_month":2500,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ab_testing":true,"email_otp":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"auto_deletion":true,"sso":true,"scim":true}'::jsonb, 89, 69, 7599, 5899, true, 'Larger teams, IT-managed companies'),
  ('enterprise', 'Enterprise', 4, '{"responses_per_month":null,"members":null,"upload_mb":100,"storage_mb":null,"custom_domains":null,"ai_credits_per_month":5000,"emails_per_month":100000,"address_lookups_per_month":10000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ab_testing":true,"email_otp":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"auto_deletion":true,"sso":true,"scim":true}'::jsonb, null, null, null, null, false, null)
on conflict (id) do update set
  -- Only the new key: anything changed in Super Admin since stays.
  entitlements = public.plans.entitlements
    || jsonb_build_object('meta_capi', excluded.entitlements -> 'meta_capi');
