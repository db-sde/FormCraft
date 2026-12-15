-- 130: custom HTML blocks and custom code (P2 spec 7).
--
-- Owner's calls (15 Dec 2026): custom code runs only on the workspace's
-- own custom domains, never on Haikuform's addresses; head and body code
-- never load on a form that takes payments (after-submit code still runs
-- on the ending); HTML blocks are served from the form's own address in
-- a sandbox; saved code is scanned and matches are flagged for staff,
-- who can turn custom code off for a form, a workspace or everyone.
--
-- 1. Plans: `custom_code` on Business, Agency and Enterprise.
-- 2. `forms.custom_code` and `workspaces.custom_code`: written by the
--    server only (it checks the plan and permission, scans the code and
--    records the change in the audit log); members' own writes keep the
--    old value.
-- 3. A staff switch per form, and the `custom_code` feature switch for
--    a workspace or everyone.
-- 4. `custom_code_flags`: what the scan found, for staff.
-- 5. `form_custom_code_hosts`: the hosts a form page's
--    Content-Security-Policy allows when its custom code may run there.

-- ---------------------------------------------------------------------
-- 1. Plans and entitlement keys (scripts/plan-sql.ts).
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
    ('consent_certificates', 'feature'), ('custom_code', 'feature'), ('multiple_workspaces', 'feature'),
    ('granular_permissions', 'feature'), ('audit_log', 'feature'), ('auto_deletion', 'feature'),
    ('sso', 'feature'), ('scim', 'feature'), ('client_workspaces', 'feature'),
    ('white_label', 'feature')
  ) e(key, kind);
$$;

insert into public.plans (id, name, sort_order, entitlements, monthly_usd, annual_usd, monthly_inr, annual_inr, is_public, tagline)
values
  ('free', 'Free', 0, '{"responses_per_month":5000,"members":1,"upload_mb":10,"storage_mb":1000,"custom_domains":0,"ai_credits_per_month":0,"emails_per_month":500,"address_lookups_per_month":0,"recording_seconds":60,"booking_types":1,"api_requests_per_minute":60,"api_burst":100,"api_requests_per_day":5000,"api_keys":2,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":false,"custom_fonts":false,"custom_seo":false,"email_templates":false,"confirmation_emails":false,"tracking_pixels":false,"calendar_sync":false,"business_apps":false,"partial_responses":false,"advanced_analytics":false,"pdf_documents":false,"ai_form_tools":false,"folders":false,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":false,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 0, 0, 0, 0, true, 'Individuals, students, testing'),
  ('starter', 'Starter', 1, '{"responses_per_month":10000,"members":3,"upload_mb":50,"storage_mb":10000,"custom_domains":1,"ai_credits_per_month":100,"emails_per_month":2000,"address_lookups_per_month":250,"recording_seconds":180,"booking_types":null,"api_requests_per_minute":150,"api_burst":1000,"api_requests_per_day":50000,"api_keys":5,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":true,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 19, 15, 1599, 1299, true, 'Creators, freelancers, small businesses'),
  ('pro', 'Pro', 2, '{"responses_per_month":25000,"members":10,"upload_mb":100,"storage_mb":50000,"custom_domains":3,"ai_credits_per_month":1000,"emails_per_month":10000,"address_lookups_per_month":500,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":300,"api_burst":10000,"api_requests_per_day":250000,"api_keys":25,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"consent_certificates":false,"custom_code":false,"multiple_workspaces":true,"granular_permissions":true,"audit_log":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 49, 39, 4199, 3299, true, 'Growing teams, marketers, agencies'),
  ('business', 'Business', 3, '{"responses_per_month":50000,"members":null,"upload_mb":100,"storage_mb":200000,"custom_domains":null,"ai_credits_per_month":2000,"emails_per_month":25000,"address_lookups_per_month":750,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, 89, 69, 7599, 5899, true, 'Larger teams, IT-managed companies'),
  ('agency', 'Agency', 4, '{"responses_per_month":150000,"members":null,"upload_mb":100,"storage_mb":500000,"custom_domains":null,"ai_credits_per_month":4000,"emails_per_month":60000,"address_lookups_per_month":1000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":10,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":true,"white_label":true}'::jsonb, 149, 119, 12499, 9999, true, 'Agencies running forms for clients'),
  ('enterprise', 'Enterprise', 5, '{"responses_per_month":null,"members":null,"upload_mb":100,"storage_mb":null,"custom_domains":null,"ai_credits_per_month":5000,"emails_per_month":100000,"address_lookups_per_month":10000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, null, null, null, null, false, null)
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
-- 2. The code, on forms and workspaces.
-- ---------------------------------------------------------------------

/** A host the owner allows scripts and connections from: a plain
 * hostname (its subdomains are allowed too), never a scheme, path,
 * port or wildcard. */
create function private.valid_code_hosts(p_hosts text[])
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(cardinality(p_hosts), 0) <= 30
     and not exists (
       select 1 from unnest(coalesce(p_hosts, '{}'::text[])) h
        where h !~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$'
           or char_length(h) > 253);
$$;
revoke all on function private.valid_code_hosts(text[]) from public, anon, authenticated;

/** `{ head, bodyEnd, afterSubmit, allowedHosts, useWorkspaceCode,
 * updatedAt, updatedBy }`; each code box up to 20 KB. */
create function private.valid_custom_code(p_code jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_code is null or (
    jsonb_typeof(p_code) = 'object'
    and octet_length(coalesce(p_code ->> 'head', '')) <= 20480
    and octet_length(coalesce(p_code ->> 'bodyEnd', '')) <= 20480
    and octet_length(coalesce(p_code ->> 'afterSubmit', '')) <= 20480
    and jsonb_typeof(coalesce(p_code -> 'allowedHosts', '[]'::jsonb)) = 'array'
    and private.valid_code_hosts(
          array(select jsonb_array_elements_text(coalesce(p_code -> 'allowedHosts', '[]'::jsonb)))));
$$;
revoke all on function private.valid_custom_code(jsonb) from public, anon, authenticated;

-- Checked by the triggers below (a check constraint would run as the
-- member writing the row, who can't reach the private schema).
alter table public.forms
  add column custom_code jsonb,
  add column custom_code_off_at timestamptz,
  add column custom_code_off_by uuid,
  add column custom_code_off_reason text
    check (custom_code_off_reason is null or char_length(custom_code_off_reason) <= 500);
alter table public.workspaces
  add column custom_code jsonb;

comment on column public.forms.custom_code is
  'Custom code (P2 spec 7), written by the server only: head, bodyEnd, afterSubmit, allowedHosts, useWorkspaceCode.';
comment on column public.forms.custom_code_off_at is
  'Custom code turned off by Haikuform staff (admin_set_form_custom_code).';
comment on column public.workspaces.custom_code is
  'Workspace custom code (P2 spec 7), applied to every form that uses it. Written by the server only.';

/** Only the server (service role) writes custom code, and only staff
 * (admin_set_form_custom_code) the staff switch. A member's write keeps
 * the old values; a new or copied form starts without code. What's
 * written must be valid (sizes and hosts). */
create function private.protect_form_custom_code()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.custom_code := null;
    else
      new.custom_code := old.custom_code;
    end if;
    if coalesce(current_setting('formcraft.admin_apply', true), '') <> 'on' then
      if tg_op = 'INSERT' then
        new.custom_code_off_at := null;
        new.custom_code_off_by := null;
        new.custom_code_off_reason := null;
      else
        new.custom_code_off_at := old.custom_code_off_at;
        new.custom_code_off_by := old.custom_code_off_by;
        new.custom_code_off_reason := old.custom_code_off_reason;
      end if;
    end if;
  end if;
  if not private.valid_custom_code(new.custom_code) then
    raise exception 'custom code is too long or lists a domain that isn''t a hostname'
      using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger forms_protect_custom_code
  before insert or update on public.forms
  for each row execute function private.protect_form_custom_code();
revoke all on function private.protect_form_custom_code() from public, anon, authenticated, service_role;

create function private.protect_workspace_custom_code()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.custom_code := null;
    else
      new.custom_code := old.custom_code;
    end if;
  end if;
  if not private.valid_custom_code(new.custom_code) then
    raise exception 'custom code is too long or lists a domain that isn''t a hostname'
      using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger workspaces_protect_custom_code
  before insert or update on public.workspaces
  for each row execute function private.protect_workspace_custom_code();
revoke all on function private.protect_workspace_custom_code() from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- 3. Staff switches: the feature switch (everyone or a workspace) and
--    one form.
-- ---------------------------------------------------------------------
alter table public.feature_flags drop constraint feature_flags_key_check;
alter table public.feature_flags add constraint feature_flags_key_check
  check (key in ('form_archiving', 'link_preview_seo', 'api_free', 'font_library',
                 'email_templates', 'checkout', 'custom_code'));
insert into public.feature_flags (key) values ('custom_code') on conflict do nothing;

/** Turns custom code off (or back on) for one form: one staff member
 * with a reason, like pausing a form. The form's owners see it in their
 * audit log and in the Custom code panel. */
create function public.admin_set_form_custom_code(
  p_form_id uuid,
  p_off boolean,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '5s'
as $$
declare
  v_staff uuid := private.check_staff('customers.status', true);
  v_form public.forms;
begin
  if v_staff is null then return private.denial(); end if;
  if char_length(btrim(coalesce(p_reason, ''))) not between 5 and 500 then
    return jsonb_build_object('ok', false, 'code', 'reason_required');
  end if;
  select * into v_form from public.forms
   where id = p_form_id and deleted_at is null for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  if p_off = (v_form.custom_code_off_at is not null) then
    return jsonb_build_object('ok', false, 'code', case when p_off then 'already_off' else 'not_off' end);
  end if;
  perform pg_catalog.set_config('formcraft.admin_apply', 'on', true);
  update public.forms
     set custom_code_off_at = case when p_off then now() end,
         custom_code_off_by = case when p_off then v_staff end,
         custom_code_off_reason = case when p_off then left(btrim(p_reason), 500) end
   where id = p_form_id;
  perform private.log_admin_action(
    v_staff, case when p_off then 'form.custom_code_off' else 'form.custom_code_on' end,
    'succeeded', btrim(p_reason), 'form', p_form_id::text, v_form.workspace_id, null,
    jsonb_build_object('title', v_form.title));
  insert into public.audit_logs (workspace_id, actor_id, action, target_type, target_id,
                                 metadata, reason, outcome)
  values (v_form.workspace_id, null,
          case when p_off then 'support.custom_code_off' else 'support.custom_code_on' end,
          'form', p_form_id::text,
          jsonb_build_object('by', 'Haikuform support', 'title', v_form.title),
          null, 'succeeded');
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.admin_set_form_custom_code(uuid, boolean, text) from public, anon;
grant execute on function public.admin_set_form_custom_code(uuid, boolean, text) to authenticated;

-- ---------------------------------------------------------------------
-- 4. What the scan found.
-- ---------------------------------------------------------------------
create table public.custom_code_flags (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  form_id uuid references public.forms (id) on delete cascade,
  -- head | body_end | after_submit | html_block
  part text not null check (part in ('head', 'body_end', 'after_submit', 'html_block')),
  block_id text check (block_id is null or block_id ~ '^[A-Za-z0-9_-]{1,64}$'),
  -- keylogger | card_or_password | miner | phishing | obfuscated
  pattern text not null check (pattern ~ '^[a-z_]{1,40}$'),
  excerpt text not null check (char_length(excerpt) <= 300),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid,
  review_note text check (review_note is null or char_length(review_note) <= 500)
);
create index custom_code_flags_open on public.custom_code_flags (created_at desc)
  where reviewed_at is null;
create index custom_code_flags_form on public.custom_code_flags (form_id);

alter table public.custom_code_flags enable row level security;
create policy "mfa: second factor when enrolled" on public.custom_code_flags as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
revoke all on public.custom_code_flags from anon, authenticated;
grant all on public.custom_code_flags to service_role;

/** Flagged code for staff, newest first: open ones, or all. */
create function public.admin_custom_code_flags(p_include_reviewed boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '5s'
as $$
declare
  v_staff uuid := private.check_staff('customers.read');
begin
  if v_staff is null then return private.denial(); end if;
  return jsonb_build_object('ok', true, 'flags', coalesce((
    select jsonb_agg(row order by row.created_at desc) from (
      select fl.id, fl.part, fl.block_id, fl.pattern, fl.excerpt, fl.created_at,
             fl.reviewed_at, fl.review_note,
             fl.form_id, f.title as form_title, f.slug as form_slug,
             f.custom_code_off_at as form_code_off_at,
             fl.workspace_id, w.name as workspace_name
        from public.custom_code_flags fl
        join public.workspaces w on w.id = fl.workspace_id
        left join public.forms f on f.id = fl.form_id
       where p_include_reviewed or fl.reviewed_at is null
       order by fl.created_at desc
       limit 200
    ) row), '[]'::jsonb),
    'open', (select count(*) from public.custom_code_flags where reviewed_at is null));
end;
$$;
revoke all on function public.admin_custom_code_flags(boolean) from public, anon;
grant execute on function public.admin_custom_code_flags(boolean) to authenticated;

/** Marks a flag looked at, with what was found. */
create function public.admin_review_code_flag(p_flag_id uuid, p_note text)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '5s'
as $$
declare
  v_staff uuid := private.check_staff('customers.status');
  v_flag public.custom_code_flags;
begin
  if v_staff is null then return private.denial(); end if;
  if char_length(btrim(coalesce(p_note, ''))) not between 5 and 500 then
    return jsonb_build_object('ok', false, 'code', 'reason_required');
  end if;
  update public.custom_code_flags
     set reviewed_at = now(), reviewed_by = v_staff, review_note = btrim(p_note)
   where id = p_flag_id and reviewed_at is null
  returning * into v_flag;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  perform private.log_admin_action(
    v_staff, 'custom_code.flag_reviewed', 'succeeded', btrim(p_note), 'form',
    v_flag.form_id::text, v_flag.workspace_id, null,
    jsonb_build_object('pattern', v_flag.pattern, 'part', v_flag.part));
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.admin_review_code_flag(uuid, text) from public, anon;
grant execute on function public.admin_review_code_flag(uuid, text) to authenticated;

/** A form's custom code for the staff panel: whether it has any, the
 * switch, and its open flags (the code itself stays in the form). */
create function public.admin_form_custom_code(p_form_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '5s'
as $$
declare
  v_staff uuid := private.check_staff('customers.read');
  v_form public.forms;
  v_ws public.workspaces;
begin
  if v_staff is null then return private.denial(); end if;
  select * into v_form from public.forms where id = p_form_id;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  select * into v_ws from public.workspaces where id = v_form.workspace_id;
  return jsonb_build_object(
    'ok', true,
    'has_code', coalesce(nullif(v_form.custom_code ->> 'head', ''),
                         nullif(v_form.custom_code ->> 'bodyEnd', ''),
                         nullif(v_form.custom_code ->> 'afterSubmit', '')) is not null,
    'workspace_has_code', coalesce(nullif(v_ws.custom_code ->> 'head', ''),
                         nullif(v_ws.custom_code ->> 'bodyEnd', ''),
                         nullif(v_ws.custom_code ->> 'afterSubmit', '')) is not null,
    'off_at', v_form.custom_code_off_at,
    'off_reason', v_form.custom_code_off_reason,
    'open_flags', (select count(*) from public.custom_code_flags
                    where form_id = p_form_id and reviewed_at is null));
end;
$$;
revoke all on function public.admin_form_custom_code(uuid) from public, anon;
grant execute on function public.admin_form_custom_code(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 5. The page policy's hosts.
-- ---------------------------------------------------------------------

/** The hosts a form page on a custom domain allows for its custom code,
 * or null when no custom code runs there: the domain is verified and
 * the form's workspace's, staff haven't turned it off, and the form (or
 * its workspace, when used) has code. The plan, and payments (no head or
 * body code on a form that takes them, though after-submit code still
 * runs on its ending), are checked by the page, which runs nothing it
 * shouldn't.
 * Hosts aren't secret: they go in the page's own header. */
create function public.form_custom_code_hosts(p_slug text, p_domain_id uuid)
returns text[]
language sql
stable
security definer
set search_path = ''
as $$
  with f as (
    select f.custom_code as fc, w.custom_code as wc, w.id as workspace_id,
           coalesce((f.custom_code ->> 'useWorkspaceCode')::boolean, true) as use_ws
      from public.forms f
      join public.workspaces w on w.id = f.workspace_id
      join public.custom_domains d on d.id = p_domain_id
                                  and d.workspace_id = f.workspace_id
                                  and d.status = 'verified'
     where f.slug = p_slug
       and f.deleted_at is null
       and f.custom_code_off_at is null
       and public.feature_enabled('custom_code', w.id)
  ), parts as (
    select fc as code from f
    union all
    select wc from f where use_ws
  ), live as (
    select code from parts
     where coalesce(nullif(code ->> 'head', ''), nullif(code ->> 'bodyEnd', ''),
                    nullif(code ->> 'afterSubmit', '')) is not null
  )
  select case when exists (select 1 from live) then
    array(select distinct h from live,
          jsonb_array_elements_text(coalesce(live.code -> 'allowedHosts', '[]'::jsonb)) h
          order by h)
  end;
$$;
revoke all on function public.form_custom_code_hosts(text, uuid) from public;
grant execute on function public.form_custom_code_hosts(text, uuid) to anon, authenticated, service_role;
