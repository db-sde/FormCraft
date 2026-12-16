-- P3 spec 54: restrict a form by country.
--
-- 1. Plans: `country_rules` on Pro and up (scripts/plan-sql.ts).
-- 2. forms.geo_rule: allow only, or block, a list of countries; what to
--    do when the country can't be told; the message; phone numbers.
--    Null is off. Its shape is checked here; country codes against the
--    ISO list by the server on save.
-- 3. The log of blocked visits (geo_blocks): country, what was blocked,
--    device and a daily-salted visitor hash (one row per visitor, kind
--    and hour). No IP address, no answers. Kept 30 days (the retention
--    job); a daily total (geo_block_days) feeds the form's analytics.
--    Only the server writes either, through log_country_block.
-- 4. The lookups: form_public_gate for the proxy (archived, and the rule
--    with what the blocked page shows), is_form_member (a signed-in member
--    is never blocked) and country_rule_for for the respondent API. A rule
--    counts only while the workspace's plan has country rules.

-- ---------------------------------------------------------------------
-- 1. Plans and entitlement keys.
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
    ('shared_reports', 'feature'), ('country_rules', 'feature'), ('consent_certificates', 'feature'),
    ('custom_code', 'feature'), ('multiple_workspaces', 'feature'), ('granular_permissions', 'feature'),
    ('audit_log', 'feature'), ('security_controls', 'feature'), ('auto_deletion', 'feature'),
    ('sso', 'feature'), ('scim', 'feature'), ('client_workspaces', 'feature'),
    ('white_label', 'feature')
  ) e(key, kind);
$$;

insert into public.plans (id, name, sort_order, entitlements, monthly_usd, annual_usd, monthly_inr, annual_inr, is_public, tagline)
values
  ('free', 'Free', 0, '{"responses_per_month":5000,"members":1,"upload_mb":10,"storage_mb":1000,"custom_domains":0,"ai_credits_per_month":0,"emails_per_month":500,"address_lookups_per_month":0,"recording_seconds":60,"booking_types":1,"api_requests_per_minute":60,"api_burst":100,"api_requests_per_day":5000,"api_keys":2,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":false,"custom_fonts":false,"custom_seo":false,"email_templates":false,"confirmation_emails":false,"tracking_pixels":false,"calendar_sync":false,"business_apps":false,"partial_responses":false,"advanced_analytics":false,"pdf_documents":false,"ai_form_tools":false,"folders":false,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":false,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"shared_reports":false,"country_rules":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 0, 0, 0, 0, true, 'Individuals, students, testing'),
  ('starter', 'Starter', 1, '{"responses_per_month":10000,"members":3,"upload_mb":50,"storage_mb":10000,"custom_domains":1,"ai_credits_per_month":100,"emails_per_month":2000,"address_lookups_per_month":250,"recording_seconds":180,"booking_types":null,"api_requests_per_minute":150,"api_burst":1000,"api_requests_per_day":50000,"api_keys":5,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":true,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"shared_reports":false,"country_rules":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 19, 15, 1599, 1299, true, 'Creators, freelancers, small businesses'),
  ('pro', 'Pro', 2, '{"responses_per_month":25000,"members":10,"upload_mb":100,"storage_mb":50000,"custom_domains":3,"ai_credits_per_month":1000,"emails_per_month":10000,"address_lookups_per_month":500,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":300,"api_burst":10000,"api_requests_per_day":250000,"api_keys":25,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"consent_certificates":false,"custom_code":false,"multiple_workspaces":true,"granular_permissions":true,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 49, 39, 4199, 3299, true, 'Growing teams, marketers, agencies'),
  ('business', 'Business', 3, '{"responses_per_month":50000,"members":null,"upload_mb":100,"storage_mb":200000,"custom_domains":null,"ai_credits_per_month":2000,"emails_per_month":25000,"address_lookups_per_month":750,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, 89, 69, 7599, 5899, true, 'Larger teams, IT-managed companies'),
  ('agency', 'Agency', 4, '{"responses_per_month":150000,"members":null,"upload_mb":100,"storage_mb":500000,"custom_domains":null,"ai_credits_per_month":4000,"emails_per_month":60000,"address_lookups_per_month":1000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":10,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":true,"white_label":true}'::jsonb, 149, 119, 12499, 9999, true, 'Agencies running forms for clients'),
  ('enterprise', 'Enterprise', 5, '{"responses_per_month":null,"members":null,"upload_mb":100,"storage_mb":null,"custom_domains":null,"ai_credits_per_month":5000,"emails_per_month":100000,"address_lookups_per_month":10000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, null, null, null, null, false, null)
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
-- 2. The rule.
-- ---------------------------------------------------------------------
create function public.valid_geo_texts(p jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select jsonb_typeof(p) = 'object'
     and exists (select 1 from jsonb_each(p))
     and (select count(*) from jsonb_each(p)) <= 12
     and not exists (
       select 1 from jsonb_each(p) t
        where t.key !~ '^[a-z]{2}$'
           or jsonb_typeof(t.value) <> 'string'
           or char_length(t.value #>> '{}') not between 1 and 200);
$$;

create function public.valid_geo_rule(p jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p is null or (
    jsonb_typeof(p) = 'object'
    and coalesce(p ->> 'mode' in ('allow', 'block'), false)
    and coalesce(p ->> 'unknown' in ('allow', 'block'), false)
    and jsonb_typeof(p -> 'countries') = 'array'
    and jsonb_array_length(p -> 'countries') between 1 and 250
    and not exists (
      select 1 from jsonb_array_elements(p -> 'countries') c
       where jsonb_typeof(c) <> 'string' or (c #>> '{}') !~ '^[A-Z]{2}$')
    and public.valid_geo_texts(p -> 'message')
    and jsonb_typeof(p -> 'show_country') = 'boolean'
    and jsonb_typeof(p -> 'check_phone') = 'boolean'
    and (p -> 'phone_message' is null or public.valid_geo_texts(p -> 'phone_message'))
  );
$$;

alter table public.forms add column geo_rule jsonb
  constraint forms_geo_rule_valid check (public.valid_geo_rule(geo_rule));

-- ---------------------------------------------------------------------
-- 3. The log of blocked visits, and a daily total.
-- ---------------------------------------------------------------------
create table public.geo_blocks (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  form_id uuid not null references public.forms(id) on delete cascade,
  -- 'BR', or 'XX' when the country can't be told.
  country text not null check (country ~ '^[A-Z]{2}$'),
  kind text not null check (kind in ('view', 'submit', 'phone')),
  device text not null check (device in ('phone', 'computer', 'other')),
  -- Daily-salted, for the once-an-hour rule only.
  visitor_hash text not null check (char_length(visitor_hash) between 8 and 128),
  hour_bucket timestamptz not null default date_trunc('hour', now()),
  created_at timestamptz not null default now()
);
create index geo_blocks_form_created on public.geo_blocks (form_id, created_at desc);
create index geo_blocks_workspace on public.geo_blocks (workspace_id);
create unique index geo_blocks_hourly
  on public.geo_blocks (form_id, visitor_hash, kind, hour_bucket);

alter table public.geo_blocks enable row level security;
create policy "mfa: second factor when enrolled" on public.geo_blocks as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
revoke all on public.geo_blocks from anon, authenticated;
grant select on public.geo_blocks to authenticated;
create policy geo_blocks_members_read on public.geo_blocks
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

create table public.geo_block_days (
  form_id uuid not null references public.forms(id) on delete cascade,
  day date not null,
  blocked integer not null default 0 check (blocked >= 0),
  primary key (form_id, day)
);
alter table public.geo_block_days enable row level security;
create policy "mfa: second factor when enrolled" on public.geo_block_days as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
revoke all on public.geo_block_days from anon, authenticated;
grant select on public.geo_block_days to authenticated;
create policy geo_block_days_members_read on public.geo_block_days
  for select to authenticated
  using (exists (select 1 from public.forms f
                  where f.id = form_id and public.is_workspace_member(f.workspace_id)));

-- The log moves with its form.
create function public.geo_blocks_follow_form()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.geo_blocks set workspace_id = new.workspace_id where form_id = new.id;
  return new;
end;
$$;
revoke all on function public.geo_blocks_follow_form() from public, anon, authenticated;
create trigger geo_blocks_follow_form
  after update of workspace_id on public.forms
  for each row when (old.workspace_id is distinct from new.workspace_id)
  execute function public.geo_blocks_follow_form();

-- One row per visitor, kind and hour (a repeat is ignored); the day's
-- total counts the rows kept. The server only.
create function public.log_country_block(
  p_form_id uuid,
  p_country text,
  p_kind text,
  p_device text,
  p_visitor_hash text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_workspace uuid;
  v_rows integer;
begin
  select f.workspace_id into v_workspace
    from public.forms f where f.id = p_form_id and f.deleted_at is null;
  if v_workspace is null then return; end if;
  insert into public.geo_blocks (workspace_id, form_id, country, kind, device, visitor_hash)
  values (v_workspace, p_form_id,
          case when upper(coalesce(p_country, '')) ~ '^[A-Z]{2}$'
               then upper(p_country) else 'XX' end,
          p_kind, p_device, p_visitor_hash)
  on conflict (form_id, visitor_hash, kind, hour_bucket) do nothing;
  get diagnostics v_rows = row_count;
  if v_rows > 0 then
    insert into public.geo_block_days (form_id, day, blocked)
    values (p_form_id, (now() at time zone 'utc')::date, 1)
    on conflict (form_id, day)
      do update set blocked = public.geo_block_days.blocked + 1;
  end if;
end;
$$;
revoke all on function public.log_country_block(uuid, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.log_country_block(uuid, text, text, text, text)
  to service_role;

-- ---------------------------------------------------------------------
-- 4. The lookups.
-- ---------------------------------------------------------------------
create function private.has_country_rules(p_workspace uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select coalesce((w.entitlement_overrides ->> 'country_rules')::boolean,
                  (p.entitlements ->> 'country_rules')::boolean, false)
    from public.workspaces w
    left join public.plans p on p.id = w.plan_id
   where w.id = p_workspace;
$$;

-- For the proxy, by slug: whether the form is archived and, when it has
-- a rule its plan allows, the rule and what the blocked page shows (the
-- form's name, colours, logo and language). Nothing else about the form.
create function public.form_public_gate(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'archived', f.archived_at is not null,
    'geo', case
      when f.geo_rule is not null and f.archived_at is null
       and private.has_country_rules(f.workspace_id)
      then jsonb_build_object(
        'form_id', f.id,
        'rule', f.geo_rule,
        'title', coalesce(nullif(v.schema -> 'meta' ->> 'title', ''), f.title),
        'language', coalesce(v.schema -> 'languages' ->> 'default', 'en'),
        'theme', jsonb_build_object(
          'primaryColor', v.schema -> 'theme' -> 'primaryColor',
          'backgroundColor', v.schema -> 'theme' -> 'backgroundColor',
          'textColor', v.schema -> 'theme' -> 'textColor',
          'logoUrl', v.schema -> 'theme' -> 'logoUrl'))
    end)
    from public.forms f
    left join lateral (
      select fv.schema from public.form_versions fv
       where fv.form_id = f.id and fv.status = 'published'
       limit 1) v on true
   where f.slug = p_slug and f.deleted_at is null
   limit 1;
$$;
revoke all on function public.form_public_gate(text) from public;
grant execute on function public.form_public_gate(text) to anon, authenticated, service_role;

-- Whether the signed-in caller is a member of the form's workspace.
create function public.is_form_member(p_form_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.forms f
                  where f.id = p_form_id and public.is_workspace_member(f.workspace_id));
$$;
revoke all on function public.is_form_member(uuid) from public, anon;
grant execute on function public.is_form_member(uuid) to authenticated, service_role;

-- For the respondent API, by form or by response: the rule its plan
-- allows (or null), the form's language and the response's, and whether
-- the response is a test (a test link is never blocked).
create function public.country_rule_for(p_form_id uuid default null, p_response_id uuid default null)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'form_id', f.id,
    'workspace_id', f.workspace_id,
    'is_test', coalesce(r.is_test, false),
    'response_language', r.language,
    'rule', case when f.geo_rule is not null and private.has_country_rules(f.workspace_id)
                 then f.geo_rule end,
    'language', coalesce(
      (select fv.schema -> 'languages' ->> 'default' from public.form_versions fv
        where fv.form_id = f.id and fv.status = 'published' limit 1), 'en'))
    from (select coalesce(p_form_id, (select x.form_id from public.responses x
                                       where x.id = p_response_id)) as form_id) t
    join public.forms f on f.id = t.form_id and f.deleted_at is null
    left join public.responses r on r.id = p_response_id and r.form_id = f.id
   where p_response_id is null or r.id is not null
   limit 1;
$$;
revoke all on function public.country_rule_for(uuid, uuid) from public, anon, authenticated;
grant execute on function public.country_rule_for(uuid, uuid) to service_role;

-- The log's summary for Settings: blocked visits by country over the
-- last 30 days. As the caller (the log's own policy decides).
create function public.country_block_summary(p_form_id uuid)
returns table (country text, blocked bigint)
language sql
stable
set search_path = ''
as $$
  select g.country, count(*)
    from public.geo_blocks g
   where g.form_id = p_form_id and g.created_at >= now() - interval '30 days'
   group by g.country
   order by count(*) desc, g.country;
$$;
revoke all on function public.country_block_summary(uuid) from public, anon;
grant execute on function public.country_block_summary(uuid) to authenticated, service_role;
