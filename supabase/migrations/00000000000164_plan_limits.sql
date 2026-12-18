-- P2 bug list, group 2 (17 Dec 2026): plan limits and plan changes.
--
-- 1. Plans (scripts/plan-sql.ts): booking pages on endings are a
--    Starter feature (HF-10); Enterprise has client workspaces and
--    white-label, with 10 client slots like Agency (D-8); Agency gets
--    2,500 address suggestions, at least Business's (D-9).
-- 2. Plan requests (HF-13, HF-14): any public plan, up or down; one
--    open request at a time, shown to the workspace until staff settle
--    it or the owner withdraws it.
-- 3. Lead checks below Pro (HF-12, D-10): drafts on plans without them
--    lose the mail-server, throwaway, team-address and work-email checks
--    (the server already ignored them there), so the builder shows them
--    off. Published versions are left as they are.
--
-- Safe to run twice.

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
    ('import_responses_per_import', 'limit'), ('recording_seconds', 'limit'), ('booking_types', 'limit'),
    ('api_requests_per_minute', 'limit'), ('api_burst', 'limit'), ('api_requests_per_day', 'limit'),
    ('api_keys', 'limit'), ('client_workspace_slots', 'limit'), ('version_history_days', 'limit'),
    ('popup_embeds', 'feature'), ('multilingual', 'feature'), ('scheduling', 'feature'),
    ('slack', 'feature'), ('payments', 'feature'), ('api_access', 'feature'),
    ('remove_branding', 'feature'), ('custom_fonts', 'feature'), ('custom_seo', 'feature'),
    ('email_templates', 'feature'), ('confirmation_emails', 'feature'), ('tracking_pixels', 'feature'),
    ('calendar_sync', 'feature'), ('business_apps', 'feature'), ('partial_responses', 'feature'),
    ('advanced_analytics', 'feature'), ('pdf_documents', 'feature'), ('ai_form_tools', 'feature'),
    ('folders', 'feature'), ('ending_scheduler', 'feature'), ('advanced_pixels', 'feature'),
    ('team_hosts', 'feature'), ('crm', 'feature'), ('ai_insights', 'feature'),
    ('advanced_reports', 'feature'), ('step_timing', 'feature'), ('meta_capi', 'feature'),
    ('response_workflow', 'feature'), ('submission_editing', 'feature'), ('respondent_edits', 'feature'),
    ('team_notifications', 'feature'), ('block_library', 'feature'), ('advanced_logic', 'feature'),
    ('data_lookups', 'feature'), ('dynamic_themes', 'feature'), ('embed_controls', 'feature'),
    ('ending_media', 'feature'), ('ab_testing', 'feature'), ('email_otp', 'feature'),
    ('lead_checks', 'feature'), ('shared_reports', 'feature'), ('country_rules', 'feature'),
    ('exit_intent', 'feature'), ('quiz_timer', 'feature'), ('quiz_extra_time_links', 'feature'),
    ('outcome_quiz', 'feature'), ('game_points', 'feature'), ('reward_games', 'feature'),
    ('document_templates', 'feature'), ('approvals', 'feature'), ('signatures', 'feature'),
    ('automations', 'feature'), ('survey_sends', 'feature'), ('recurring_surveys', 'feature'),
    ('recovery_emails', 'feature'), ('co_editing', 'feature'), ('lead_enrichment', 'feature'),
    ('ai_chat_forms', 'feature'), ('automation_waits', 'feature'), ('custom_smtp', 'feature'),
    ('respondent_portal', 'feature'), ('import_responses', 'feature'), ('import_sync', 'feature'),
    ('encrypted_forms', 'feature'), ('consent_certificates', 'feature'), ('custom_code', 'feature'),
    ('multiple_workspaces', 'feature'), ('granular_permissions', 'feature'), ('audit_log', 'feature'),
    ('security_controls', 'feature'), ('auto_deletion', 'feature'), ('sso', 'feature'),
    ('scim', 'feature'), ('client_workspaces', 'feature'), ('white_label', 'feature')
  ) e(key, kind);
$$;

insert into public.plans (id, name, sort_order, entitlements, monthly_usd, annual_usd, monthly_inr, annual_inr, is_public, tagline)
values
  ('free', 'Free', 0, '{"responses_per_month":5000,"members":1,"upload_mb":10,"storage_mb":1000,"custom_domains":0,"ai_credits_per_month":0,"emails_per_month":500,"address_lookups_per_month":0,"documents_per_month":0,"document_templates_per_form":0,"pdf_templates_per_form":0,"approval_steps":0,"approvers_per_step":0,"signing_requests_per_month":0,"signers_per_request":0,"automations_per_form":0,"automation_steps":0,"automation_runs_per_month":0,"survey_emails_per_day":0,"contacts_per_list":0,"contact_lists":0,"import_responses_per_import":0,"recording_seconds":60,"booking_types":1,"api_requests_per_minute":60,"api_burst":100,"api_requests_per_day":5000,"api_keys":2,"client_workspace_slots":0,"version_history_days":7,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":false,"custom_fonts":false,"custom_seo":false,"email_templates":false,"confirmation_emails":false,"tracking_pixels":false,"calendar_sync":false,"business_apps":false,"partial_responses":false,"advanced_analytics":false,"pdf_documents":false,"ai_form_tools":false,"folders":false,"ending_scheduler":false,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":false,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"shared_reports":false,"country_rules":false,"exit_intent":false,"quiz_timer":false,"quiz_extra_time_links":false,"outcome_quiz":false,"game_points":false,"reward_games":false,"document_templates":false,"approvals":false,"signatures":false,"automations":false,"survey_sends":false,"recurring_surveys":false,"recovery_emails":false,"co_editing":false,"lead_enrichment":false,"ai_chat_forms":false,"automation_waits":false,"custom_smtp":false,"respondent_portal":false,"import_responses":false,"import_sync":false,"encrypted_forms":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 0, 0, 0, 0, true, 'Individuals, students, testing'),
  ('starter', 'Starter', 1, '{"responses_per_month":10000,"members":3,"upload_mb":50,"storage_mb":10000,"custom_domains":1,"ai_credits_per_month":100,"emails_per_month":2000,"address_lookups_per_month":250,"documents_per_month":0,"document_templates_per_form":0,"pdf_templates_per_form":0,"approval_steps":0,"approvers_per_step":0,"signing_requests_per_month":0,"signers_per_request":0,"automations_per_form":3,"automation_steps":5,"automation_runs_per_month":1000,"survey_emails_per_day":200,"contacts_per_list":2000,"contact_lists":5,"import_responses_per_import":10000,"recording_seconds":180,"booking_types":null,"api_requests_per_minute":150,"api_burst":1000,"api_requests_per_day":50000,"api_keys":5,"client_workspace_slots":0,"version_history_days":7,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"ending_scheduler":true,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":true,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"shared_reports":false,"country_rules":false,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":false,"outcome_quiz":true,"game_points":true,"reward_games":false,"document_templates":false,"approvals":false,"signatures":false,"automations":true,"survey_sends":true,"recurring_surveys":false,"recovery_emails":false,"co_editing":false,"lead_enrichment":false,"ai_chat_forms":false,"automation_waits":false,"custom_smtp":false,"respondent_portal":false,"import_responses":true,"import_sync":false,"encrypted_forms":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 19, 15, 1599, 1299, true, 'Creators, freelancers, small businesses'),
  ('pro', 'Pro', 2, '{"responses_per_month":25000,"members":10,"upload_mb":100,"storage_mb":50000,"custom_domains":3,"ai_credits_per_month":1000,"emails_per_month":10000,"address_lookups_per_month":500,"documents_per_month":500,"document_templates_per_form":5,"pdf_templates_per_form":5,"approval_steps":3,"approvers_per_step":5,"signing_requests_per_month":50,"signers_per_request":5,"automations_per_form":20,"automation_steps":25,"automation_runs_per_month":10000,"survey_emails_per_day":1000,"contacts_per_list":10000,"contact_lists":25,"import_responses_per_import":50000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":300,"api_burst":10000,"api_requests_per_day":250000,"api_keys":25,"client_workspace_slots":0,"version_history_days":90,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"ending_scheduler":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"game_points":true,"reward_games":true,"document_templates":true,"approvals":true,"signatures":true,"automations":true,"survey_sends":true,"recurring_surveys":true,"recovery_emails":true,"co_editing":true,"lead_enrichment":true,"ai_chat_forms":true,"automation_waits":true,"custom_smtp":true,"respondent_portal":false,"import_responses":true,"import_sync":true,"encrypted_forms":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":true,"granular_permissions":true,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 49, 39, 4199, 3299, true, 'Growing teams, marketers, agencies'),
  ('business', 'Business', 3, '{"responses_per_month":50000,"members":null,"upload_mb":100,"storage_mb":200000,"custom_domains":null,"ai_credits_per_month":2000,"emails_per_month":25000,"address_lookups_per_month":750,"documents_per_month":5000,"document_templates_per_form":20,"pdf_templates_per_form":20,"approval_steps":10,"approvers_per_step":20,"signing_requests_per_month":500,"signers_per_request":10,"automations_per_form":20,"automation_steps":25,"automation_runs_per_month":50000,"survey_emails_per_day":5000,"contacts_per_list":50000,"contact_lists":null,"import_responses_per_import":250000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"version_history_days":365,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"ending_scheduler":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"game_points":true,"reward_games":true,"document_templates":true,"approvals":true,"signatures":true,"automations":true,"survey_sends":true,"recurring_surveys":true,"recovery_emails":true,"co_editing":true,"lead_enrichment":true,"ai_chat_forms":true,"automation_waits":true,"custom_smtp":true,"respondent_portal":true,"import_responses":true,"import_sync":true,"encrypted_forms":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, 89, 69, 7599, 5899, true, 'Larger teams, IT-managed companies'),
  ('agency', 'Agency', 4, '{"responses_per_month":150000,"members":null,"upload_mb":100,"storage_mb":500000,"custom_domains":null,"ai_credits_per_month":4000,"emails_per_month":60000,"address_lookups_per_month":2500,"documents_per_month":10000,"document_templates_per_form":20,"pdf_templates_per_form":20,"approval_steps":10,"approvers_per_step":20,"signing_requests_per_month":1000,"signers_per_request":10,"automations_per_form":20,"automation_steps":25,"automation_runs_per_month":100000,"survey_emails_per_day":5000,"contacts_per_list":50000,"contact_lists":null,"import_responses_per_import":250000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":10,"version_history_days":365,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"ending_scheduler":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"game_points":true,"reward_games":true,"document_templates":true,"approvals":true,"signatures":true,"automations":true,"survey_sends":true,"recurring_surveys":true,"recovery_emails":true,"co_editing":true,"lead_enrichment":true,"ai_chat_forms":true,"automation_waits":true,"custom_smtp":true,"respondent_portal":true,"import_responses":true,"import_sync":true,"encrypted_forms":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":true,"white_label":true}'::jsonb, 149, 119, 12499, 9999, true, 'Agencies running forms for clients'),
  ('enterprise', 'Enterprise', 5, '{"responses_per_month":null,"members":null,"upload_mb":100,"storage_mb":null,"custom_domains":null,"ai_credits_per_month":5000,"emails_per_month":100000,"address_lookups_per_month":10000,"documents_per_month":10000,"document_templates_per_form":20,"pdf_templates_per_form":20,"approval_steps":10,"approvers_per_step":20,"signing_requests_per_month":1000,"signers_per_request":10,"automations_per_form":20,"automation_steps":25,"automation_runs_per_month":100000,"survey_emails_per_day":5000,"contacts_per_list":50000,"contact_lists":null,"import_responses_per_import":250000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":10,"version_history_days":365,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"ending_scheduler":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"game_points":true,"reward_games":true,"document_templates":true,"approvals":true,"signatures":true,"automations":true,"survey_sends":true,"recurring_surveys":true,"recovery_emails":true,"co_editing":true,"lead_enrichment":true,"ai_chat_forms":true,"automation_waits":true,"custom_smtp":true,"respondent_portal":true,"import_responses":true,"import_sync":true,"encrypted_forms":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":true,"white_label":true}'::jsonb, null, null, null, null, false, null)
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

-- ---------------------------------------------------------------------------
-- 2. Plan requests, up or down, with a pending state
-- ---------------------------------------------------------------------------

alter table private.upgrade_requests add column if not exists withdrawn_at timestamptz;

drop index if exists private.upgrade_requests_open_idx;
create index if not exists upgrade_requests_open_idx on private.upgrade_requests (created_at)
  where handled_at is null and withdrawn_at is null;
-- One open request per workspace: an older duplicate (the old rule
-- allowed one a day) is withdrawn first.
update private.upgrade_requests r set withdrawn_at = now()
 where r.handled_at is null and r.withdrawn_at is null
   and exists (
     select 1 from private.upgrade_requests n
      where n.workspace_id = r.workspace_id and n.handled_at is null
        and n.withdrawn_at is null and n.created_at > r.created_at);
create unique index if not exists upgrade_requests_one_open_idx
  on private.upgrade_requests (workspace_id)
  where handled_at is null and withdrawn_at is null;

/** A workspace owner or admin asks to move to another public plan, up or
 * down; Haikuform staff are told (an alert) and change the plan through
 * an approved request. One open request at a time (bug list HF-14). */
create or replace function public.request_plan_upgrade(
  p_workspace_id uuid,
  p_plan_id text,
  p_note text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '5s'
as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
  v_ws record;
begin
  if v_uid is null or not exists (
       select 1 from public.workspace_members
        where workspace_id = p_workspace_id and user_id = v_uid and role in ('owner', 'admin')) then
    return jsonb_build_object('ok', false, 'code', 'denied');
  end if;
  select id, name, plan_id into v_ws from public.workspaces where id = p_workspace_id;
  if not exists (select 1 from public.plans where id = p_plan_id and is_public)
     or p_plan_id = v_ws.plan_id then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if exists (select 1 from private.upgrade_requests
              where workspace_id = p_workspace_id
                and handled_at is null and withdrawn_at is null) then
    return jsonb_build_object('ok', false, 'code', 'already_requested');
  end if;
  insert into private.upgrade_requests (workspace_id, plan_id, requested_by, note)
  values (p_workspace_id, p_plan_id, v_uid, nullif(btrim(coalesce(p_note, '')), ''))
  returning id into v_id;
  perform private.raise_alert(
    'upgrade_requested:' || v_id, 'info',
    format('%s asked to move from %s to %s. Change it on Customers.',
           v_ws.name, v_ws.plan_id, p_plan_id),
    jsonb_build_object('workspace_id', p_workspace_id, 'plan_id', p_plan_id));
  return jsonb_build_object('ok', true);
exception when unique_violation then
  return jsonb_build_object('ok', false, 'code', 'already_requested');
end;
$$;
revoke all on function public.request_plan_upgrade(uuid, text, text) from public, anon;
grant execute on function public.request_plan_upgrade(uuid, text, text) to authenticated;

/** The workspace's open plan request, for its owners and admins: null
 * when there's none. */
create or replace function public.pending_plan_request(p_workspace_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('plan_id', r.plan_id, 'created_at', r.created_at)
    from private.upgrade_requests r
   where r.workspace_id = p_workspace_id
     and r.handled_at is null and r.withdrawn_at is null
     and exists (
       select 1 from public.workspace_members m
        where m.workspace_id = p_workspace_id and m.user_id = auth.uid()
          and m.role in ('owner', 'admin'))
   order by r.created_at desc
   limit 1;
$$;
revoke all on function public.pending_plan_request(uuid) from public, anon;
grant execute on function public.pending_plan_request(uuid) to authenticated;

/** Withdraws the workspace's open plan request (owners and admins), and
 * closes staff's alert for it. False when there was none. */
create or replace function public.withdraw_plan_request(p_workspace_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
set statement_timeout = '5s'
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null or not exists (
       select 1 from public.workspace_members
        where workspace_id = p_workspace_id and user_id = auth.uid()
          and role in ('owner', 'admin')) then
    return false;
  end if;
  update private.upgrade_requests set withdrawn_at = now()
   where workspace_id = p_workspace_id and handled_at is null and withdrawn_at is null
  returning id into v_id;
  if v_id is null then return false; end if;
  perform private.resolve_alert('upgrade_requested:' || v_id);
  return true;
end;
$$;
revoke all on function public.withdraw_plan_request(uuid) from public, anon;
grant execute on function public.withdraw_plan_request(uuid) to authenticated;

/** Open plan requests for the admin portal (withdrawn ones left out). */
create or replace function public.admin_list_upgrade_requests()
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
  return jsonb_build_object('ok', true, 'requests', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', r.id, 'workspace_id', r.workspace_id, 'workspace', w.name,
      'current_plan', w.plan_id, 'plan_id', r.plan_id, 'note', r.note,
      'created_at', r.created_at) order by r.created_at)
      from private.upgrade_requests r
      join public.workspaces w on w.id = r.workspace_id
     where r.handled_at is null and r.withdrawn_at is null), '[]'::jsonb));
end;
$$;
revoke all on function public.admin_list_upgrade_requests() from public, anon;
grant execute on function public.admin_list_upgrade_requests() to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Lead checks off in drafts on plans without them
-- ---------------------------------------------------------------------------

update public.form_versions v
   set schema = jsonb_set(
     v.schema, '{questions}',
     (select coalesce(jsonb_agg(
        case
          when q ->> 'type' = 'email' and q #> '{settings,checks}' is not null then
            jsonb_set(q, '{settings,checks}',
              (q #> '{settings,checks}') - 'mx' - 'disposable' - 'role' - 'workOnly')
          when q ->> 'type' = 'phone' and q #> '{settings,checks}' is not null then
            jsonb_set(q, '{settings,checks}', (q #> '{settings,checks}') - 'mobileOnly')
          else q
        end order by o), '[]'::jsonb)
        from jsonb_array_elements(v.schema -> 'questions') with ordinality as e(q, o)))
  from public.forms f
  join public.workspaces w on w.id = f.workspace_id
  left join public.plans p on p.id = w.plan_id
 where v.form_id = f.id
   and v.status = 'draft'
   and jsonb_typeof(v.schema -> 'questions') = 'array'
   and coalesce((w.entitlement_overrides ->> 'lead_checks')::boolean,
                (p.entitlements ->> 'lead_checks')::boolean, false) = false
   and exists (
     select 1 from jsonb_array_elements(v.schema -> 'questions') q
      where (q ->> 'type' = 'email'
             and (q #> '{settings,checks}') ?| array['mx', 'disposable', 'role', 'workOnly'])
         or (q ->> 'type' = 'phone' and (q #> '{settings,checks}') ? 'mobileOnly'));
