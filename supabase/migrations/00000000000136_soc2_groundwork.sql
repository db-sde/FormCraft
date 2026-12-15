-- P2 spec 13: SOC 2 groundwork, the parts that live in the product.
--
-- 1. Plans: `security_controls` (workspace security settings) on
--    Business and up (scripts/plan-sql.ts).
-- 2. The audit log: who (person, API key, system or Haikuform staff),
--    from where (IP, browser) and append-only: no update ever, and a
--    delete only for rows past retention (a year) or with their workspace.
-- 3. Workspace security settings: require 2FA, session length, "sign out
--    everyone" and allowed invite domains. Written by the server only
--    (a trigger keeps API writes out); checked on every signed-in request by
--    workspace_session_check.
-- 4. Staff access: two more roles (support with response access,
--    engineer), a `responses.read` permission, and a reason for every
--    look at a customer's responses, written to the customer's own
--    audit log. Opening a customer's profile shows there too, once an
--    hour per staff member.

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
    ('shared_reports', 'feature'), ('consent_certificates', 'feature'), ('custom_code', 'feature'),
    ('multiple_workspaces', 'feature'), ('granular_permissions', 'feature'), ('audit_log', 'feature'),
    ('security_controls', 'feature'), ('auto_deletion', 'feature'), ('sso', 'feature'),
    ('scim', 'feature'), ('client_workspaces', 'feature'), ('white_label', 'feature')
  ) e(key, kind);
$$;

insert into public.plans (id, name, sort_order, entitlements, monthly_usd, annual_usd, monthly_inr, annual_inr, is_public, tagline)
values
  ('free', 'Free', 0, '{"responses_per_month":5000,"members":1,"upload_mb":10,"storage_mb":1000,"custom_domains":0,"ai_credits_per_month":0,"emails_per_month":500,"address_lookups_per_month":0,"recording_seconds":60,"booking_types":1,"api_requests_per_minute":60,"api_burst":100,"api_requests_per_day":5000,"api_keys":2,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":false,"custom_fonts":false,"custom_seo":false,"email_templates":false,"confirmation_emails":false,"tracking_pixels":false,"calendar_sync":false,"business_apps":false,"partial_responses":false,"advanced_analytics":false,"pdf_documents":false,"ai_form_tools":false,"folders":false,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":false,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"shared_reports":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 0, 0, 0, 0, true, 'Individuals, students, testing'),
  ('starter', 'Starter', 1, '{"responses_per_month":10000,"members":3,"upload_mb":50,"storage_mb":10000,"custom_domains":1,"ai_credits_per_month":100,"emails_per_month":2000,"address_lookups_per_month":250,"recording_seconds":180,"booking_types":null,"api_requests_per_minute":150,"api_burst":1000,"api_requests_per_day":50000,"api_keys":5,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":true,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"shared_reports":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 19, 15, 1599, 1299, true, 'Creators, freelancers, small businesses'),
  ('pro', 'Pro', 2, '{"responses_per_month":25000,"members":10,"upload_mb":100,"storage_mb":50000,"custom_domains":3,"ai_credits_per_month":1000,"emails_per_month":10000,"address_lookups_per_month":500,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":300,"api_burst":10000,"api_requests_per_day":250000,"api_keys":25,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"consent_certificates":false,"custom_code":false,"multiple_workspaces":true,"granular_permissions":true,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 49, 39, 4199, 3299, true, 'Growing teams, marketers, agencies'),
  ('business', 'Business', 3, '{"responses_per_month":50000,"members":null,"upload_mb":100,"storage_mb":200000,"custom_domains":null,"ai_credits_per_month":2000,"emails_per_month":25000,"address_lookups_per_month":750,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, 89, 69, 7599, 5899, true, 'Larger teams, IT-managed companies'),
  ('agency', 'Agency', 4, '{"responses_per_month":150000,"members":null,"upload_mb":100,"storage_mb":500000,"custom_domains":null,"ai_credits_per_month":4000,"emails_per_month":60000,"address_lookups_per_month":1000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":10,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":true,"white_label":true}'::jsonb, 149, 119, 12499, 9999, true, 'Agencies running forms for clients'),
  ('enterprise', 'Enterprise', 5, '{"responses_per_month":null,"members":null,"upload_mb":100,"storage_mb":null,"custom_domains":null,"ai_credits_per_month":5000,"emails_per_month":100000,"address_lookups_per_month":10000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, null, null, null, null, false, null)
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
-- 2. The audit log.
-- ---------------------------------------------------------------------
alter table public.audit_logs
  add column actor_type text not null default 'user'
    check (actor_type in ('user', 'api_key', 'system', 'staff')),
  add column actor_email text check (char_length(actor_email) <= 320),
  add column ip inet,
  add column user_agent text check (char_length(user_agent) <= 400);

update public.audit_logs set actor_type = case
    when action like 'support.%' or action like 'staff.%' then 'staff'
    when metadata ? 'apiKeyId' then 'api_key'
    when actor_id is null then 'system'
    else 'user'
  end;

create index audit_logs_workspace_actor_idx
  on public.audit_logs (workspace_id, actor_id, created_at desc);
create index audit_logs_workspace_action_idx
  on public.audit_logs (workspace_id, action, created_at desc);

-- Nobody changes or deletes entries through the API, owners included.
revoke insert, update, delete, truncate on public.audit_logs from anon, authenticated;

-- Append-only, even for the server: never updated (except losing the
-- link to a deleted account); deleted only past
-- retention (the nightly job keeps a year, two on Agency) or along with
-- the workspace itself.
create function private.audit_logs_append_only()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' then
    -- The one change allowed: a deleted account's entries lose their
    -- link to it (the foreign key's "on delete set null"); the email
    -- kept with the entry still says who it was.
    if new.actor_id is null and old.actor_id is not null
       and (to_jsonb(new) - 'actor_id') = (to_jsonb(old) - 'actor_id') then
      return new;
    end if;
    raise exception 'Audit log entries can''t be changed.' using errcode = 'insufficient_privilege';
  end if;
  if old.created_at < now() - interval '365 days'
     or not exists (select 1 from public.workspaces w where w.id = old.workspace_id) then
    return old;
  end if;
  raise exception 'Audit log entries can''t be deleted.' using errcode = 'insufficient_privilege';
end;
$$;
revoke all on function private.audit_logs_append_only() from public, anon, authenticated;
create trigger audit_logs_append_only
  before update or delete on public.audit_logs
  for each row execute function private.audit_logs_append_only();

-- Nightly (the retention job): audit entries past a year, two years on
-- Agency and Enterprise. In batches; returns how many went.
create function public.prune_audit_logs()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  with old as (
    select a.id from public.audit_logs a
      join public.workspaces w on w.id = a.workspace_id
     where a.created_at < now() - case when w.plan_id in ('agency', 'enterprise')
                                       then interval '730 days' else interval '365 days' end
     limit 20000
  )
  delete from public.audit_logs a using old where a.id = old.id;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.prune_audit_logs() from public, anon, authenticated;
grant execute on function public.prune_audit_logs() to service_role;

-- ---------------------------------------------------------------------
-- 3. Workspace security settings.
-- ---------------------------------------------------------------------
alter table public.workspaces
  add column require_mfa boolean not null default false,
  add column session_days smallint not null default 30
    check (session_days in (1, 7, 14, 30)),
  add column sessions_revoked_at timestamptz,
  add column invite_domains text[] not null default '{}'
    check (
      cardinality(invite_domains) <= 20
      and array_to_string(invite_domains, ',') ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}(,([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63})*$|^$'
    );

-- Only the server sets them (after its own checks): a write through the
-- API keeps what was there, like the plan and custom code.
create function private.protect_workspace_security()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.require_mfa := false;
      new.session_days := 30;
      new.sessions_revoked_at := null;
      new.invite_domains := '{}';
    else
      new.require_mfa := old.require_mfa;
      new.session_days := old.session_days;
      new.sessions_revoked_at := old.sessions_revoked_at;
      new.invite_domains := old.invite_domains;
    end if;
  end if;
  return new;
end;
$$;
revoke all on function private.protect_workspace_security() from public, anon, authenticated;
create trigger workspaces_protect_security
  before insert or update on public.workspaces
  for each row execute function private.protect_workspace_security();

-- Whether this session may work in this workspace now: 'ok',
-- 'mfa_required' (the workspace requires 2FA and the person has none) or
-- 'session_ended' (older than the workspace's session length, or from
-- before "sign out everyone"). Read by the app on every signed-in request.
create function public.workspace_session_check(p_workspace_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ws public.workspaces;
  v_session uuid;
  v_started timestamptz;
begin
  select w.* into v_ws from public.workspaces w
   where w.id = p_workspace_id
     and exists (select 1 from public.workspace_members m
                  where m.workspace_id = w.id and m.user_id = auth.uid());
  if v_ws.id is null then return 'ok'; end if;
  begin
    v_session := nullif(auth.jwt() ->> 'session_id', '')::uuid;
  exception when others then
    v_session := null;
  end;
  if v_session is not null then
    select s.created_at into v_started from auth.sessions s where s.id = v_session;
    -- Gone: signed out everywhere (its access token lives on briefly).
    if v_started is null then return 'session_ended'; end if;
    if v_ws.sessions_revoked_at is not null and v_started < v_ws.sessions_revoked_at then
      return 'session_ended';
    end if;
    if v_started < now() - make_interval(days => v_ws.session_days) then
      return 'session_ended';
    end if;
  end if;
  if v_ws.require_mfa and not exists (
    select 1 from auth.mfa_factors f
     where f.user_id = auth.uid() and f.status = 'verified'
  ) then
    return 'mfa_required';
  end if;
  return 'ok';
end;
$$;
revoke all on function public.workspace_session_check(uuid) from public, anon;
grant execute on function public.workspace_session_check(uuid) to authenticated;

-- The security panel's figures, for the workspace's owner and admins.
create function public.workspace_security_summary(p_workspace_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select case when not public.can_admin_workspace(p_workspace_id) then null else (
    select jsonb_build_object(
      'require_mfa', w.require_mfa,
      'session_days', w.session_days,
      'invite_domains', to_jsonb(w.invite_domains),
      'without_mfa', (
        select count(*) from public.workspace_members m
         where m.workspace_id = w.id
           and not exists (select 1 from auth.mfa_factors f
                            where f.user_id = m.user_id and f.status = 'verified')))
      from public.workspaces w where w.id = p_workspace_id)
  end;
$$;
revoke all on function public.workspace_security_summary(uuid) from public, anon;
grant execute on function public.workspace_security_summary(uuid) to authenticated;

-- "Sign out everyone": every member's sessions end (their refresh tokens
-- with them), and access tokens issued before now stop working in this
-- workspace at their next request. Server only, after its checks.
create function public.end_workspace_sessions(p_workspace_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  update public.workspaces set sessions_revoked_at = now() where id = p_workspace_id;
  delete from auth.sessions s
   where s.user_id in (select m.user_id from public.workspace_members m
                        where m.workspace_id = p_workspace_id);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.end_workspace_sessions(uuid) from public, anon, authenticated;
grant execute on function public.end_workspace_sessions(uuid) to service_role;

-- ---------------------------------------------------------------------
-- 4. Staff access.
-- ---------------------------------------------------------------------
alter table private.staff_members drop constraint staff_members_role_check;
alter table private.staff_members add constraint staff_members_role_check
  check (role in ('owner', 'admin', 'support', 'support_responses', 'engineer', 'billing',
                  'privacy', 'read_only'));
alter table private.staff_invites drop constraint staff_invites_role_check;
alter table private.staff_invites add constraint staff_invites_role_check
  check (role in ('owner', 'admin', 'support', 'support_responses', 'engineer', 'billing',
                  'privacy', 'read_only'));

create or replace function private.role_permissions(p_role text)
returns text[]
language sql
immutable
set search_path = ''
as $$
  select case p_role
    when 'owner' then array[
      'portal.access', 'customers.read', 'customers.status', 'plans.read',
      'plans.change', 'ai.settings', 'privacy.manage', 'comms.send', 'ops.read',
      'ops.record', 'staff.manage', 'approvals.decide', 'audit.read', 'responses.read']
    when 'admin' then array[
      'portal.access', 'customers.read', 'customers.status', 'plans.read',
      'plans.change', 'ai.settings', 'privacy.manage', 'comms.send', 'ops.read',
      'ops.record', 'approvals.decide', 'audit.read']
    when 'support' then array[
      'portal.access', 'customers.read', 'customers.status', 'plans.read', 'ops.read']
    -- Support with response access (P2 spec 13): support, plus reading a
    -- customer's responses with a reason.
    when 'support_responses' then array[
      'portal.access', 'customers.read', 'customers.status', 'plans.read', 'ops.read',
      'responses.read']
    when 'engineer' then array[
      'portal.access', 'customers.read', 'plans.read', 'ops.read', 'ops.record']
    when 'billing' then array[
      'portal.access', 'customers.read', 'plans.read', 'plans.change', 'approvals.decide']
    when 'privacy' then array[
      'portal.access', 'customers.read', 'privacy.manage', 'approvals.decide']
    when 'read_only' then array['portal.access', 'customers.read', 'plans.read', 'ops.read']
    else array[]::text[]
  end;
$$;

-- The two functions that list the staff roles by hand (inviting staff
-- and checking a staff change) learn the new ones. Rewritten from their
-- live definitions, changing only the list, so nothing else drifts.
do $$
declare
  v_def text;
  v_done integer := 0;
begin
  for v_def in
    select pg_get_functiondef(p.oid)
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where (n.nspname = 'public' and p.proname = 'admin_create_staff_invite')
        or (n.nspname = 'private' and p.proname = 'change_problem')
  loop
    if position('''privacy'', ''read_only'')' in v_def) = 0 then
      raise exception 'Unexpected staff role list';
    end if;
    execute replace(v_def, '''privacy'', ''read_only'')',
                    '''privacy'', ''read_only'', ''support_responses'', ''engineer'')');
    v_done := v_done + 1;
  end loop;
  if v_done <> 2 then raise exception 'Expected 2 functions, found %', v_done; end if;
end;
$$;

-- A staff member's reason to look at one customer's responses: an hour.
create table private.staff_access_grants (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references private.staff_members (user_id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  scope text not null check (scope in ('responses')),
  reason text not null check (char_length(btrim(reason)) between 3 and 300),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index staff_access_grants_live_idx
  on private.staff_access_grants (staff_id, workspace_id, expires_at desc);

-- One line in the customer's own audit log for each staff access.
create function private.customer_visible_staff_event(
  p_staff uuid,
  p_workspace_id uuid,
  p_action text,
  p_reason text,
  p_details jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.audit_logs (
    workspace_id, actor_id, actor_type, actor_email, action, target_type, target_id,
    metadata, reason
  ) values (
    p_workspace_id, null, 'staff', 'Haikuform support', p_action, 'workspace',
    p_workspace_id::text, coalesce(p_details, '{}'::jsonb), p_reason
  );
end;
$$;
revoke all on function private.customer_visible_staff_event(uuid, uuid, text, text, jsonb)
  from public, anon, authenticated;

-- Opening a customer's profile in the portal: shown to the customer,
-- once an hour per staff member (the profile holds no answers or files).
create function private.staff_view_to_customer_log()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.action = 'customer.viewed' and new.workspace_id is not null and new.outcome = 'succeeded'
     and not exists (
       select 1 from private.platform_audit_log l
        where l.staff_id = new.staff_id and l.workspace_id = new.workspace_id
          and l.action = 'customer.viewed' and l.id <> new.id
          and l.at > now() - interval '1 hour') then
    perform private.customer_visible_staff_event(
      new.staff_id, new.workspace_id, 'staff.workspace_viewed', null, '{}'::jsonb);
  end if;
  return new;
end;
$$;
revoke all on function private.staff_view_to_customer_log() from public, anon, authenticated;
create trigger staff_view_to_customer_log
  after insert on private.platform_audit_log
  for each row execute function private.staff_view_to_customer_log();

/** A staff member asks to read a customer's responses, with a reason (a
 * ticket number and why). Opens them for an hour; the customer sees it. */
create function public.admin_open_responses(p_workspace_id uuid, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff uuid := private.check_staff('responses.read');
  v_reason text := btrim(coalesce(p_reason, ''));
  v_until timestamptz := now() + interval '1 hour';
begin
  if v_staff is null then return private.denial(); end if;
  if char_length(v_reason) < 3 or char_length(v_reason) > 300 then
    return jsonb_build_object('ok', false, 'code', 'reason_needed',
      'message', 'Give a reason, with the ticket number.');
  end if;
  if not exists (select 1 from public.workspaces where id = p_workspace_id) then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  insert into private.staff_access_grants (staff_id, workspace_id, scope, reason, expires_at)
  values (v_staff, p_workspace_id, 'responses', v_reason, v_until);
  perform private.log_admin_action(
    v_staff, 'customer.responses_opened', 'succeeded', v_reason, 'workspace',
    p_workspace_id::text, p_workspace_id, null, '{}'::jsonb);
  perform private.customer_visible_staff_event(
    v_staff, p_workspace_id, 'staff.responses_viewed', v_reason, '{}'::jsonb);
  return jsonb_build_object('ok', true, 'until', v_until);
end;
$$;

/** A customer's forms, or one form's newest 25 finished responses, for
 * a staff member who gave a reason in the last hour. */
create function public.admin_customer_responses(p_workspace_id uuid, p_form_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '8s'
as $$
declare
  v_staff uuid := private.check_staff('responses.read');
  v_grant private.staff_access_grants;
begin
  if v_staff is null then return private.denial(); end if;
  select * into v_grant from private.staff_access_grants g
   where g.staff_id = v_staff and g.workspace_id = p_workspace_id and g.scope = 'responses'
     and g.expires_at > now()
   order by g.expires_at desc limit 1;
  if v_grant.id is null then
    return jsonb_build_object('ok', false, 'code', 'reason_needed');
  end if;
  if p_form_id is null then
    return jsonb_build_object('ok', true, 'until', v_grant.expires_at, 'reason', v_grant.reason,
      'forms', coalesce((
        select jsonb_agg(jsonb_build_object('id', f.id, 'title', f.title,
          'responses', (select count(*) from public.responses r
                         where r.form_id = f.id and r.status = 'completed'))
          order by f.created_at desc)
          from public.forms f
         where f.workspace_id = p_workspace_id and f.deleted_at is null), '[]'::jsonb));
  end if;
  if not exists (select 1 from public.forms f where f.id = p_form_id and f.workspace_id = p_workspace_id) then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  perform private.log_admin_action(
    v_staff, 'customer.responses_read', 'succeeded', v_grant.reason, 'form',
    p_form_id::text, p_workspace_id, null, '{}'::jsonb);
  return jsonb_build_object('ok', true, 'until', v_grant.expires_at, 'reason', v_grant.reason,
    'questions', coalesce((
      select v.schema -> 'questions' from public.form_versions v
       where v.form_id = p_form_id order by v.version_number desc limit 1), '[]'::jsonb),
    'responses', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'completed_at', r.completed_at,
        'answers', coalesce((select jsonb_object_agg(a.question_id, a.value)
                               from public.answers a where a.response_id = r.id), '{}'::jsonb))
        order by r.completed_at desc)
        from (select * from public.responses r
               where r.form_id = p_form_id and r.status = 'completed'
               order by r.completed_at desc limit 25) r), '[]'::jsonb));
end;
$$;
revoke all on function public.admin_open_responses(uuid, text) from public, anon;
revoke all on function public.admin_customer_responses(uuid, uuid) from public, anon;
grant execute on function public.admin_open_responses(uuid, text) to authenticated;
grant execute on function public.admin_customer_responses(uuid, uuid) to authenticated;
