-- P3 spec 30: fillable PDFs.
--
-- An owner uploads a PDF they already use, links its fields to questions
-- (or draws fields onto a flat PDF), and every response fills it. Filled
-- files are documents of spec 29 (generated_documents.pdf_template_id),
-- made by the same queue and counted against the same monthly documents.

-- Plans (scripts/plan-sql.ts): pdf_templates_per_form 5 / 20 / 20 on
-- Pro / Business / Agency (and Enterprise); the feature itself is spec
-- 29's `document_templates`.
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
    ('document_templates_per_form', 'limit'), ('pdf_templates_per_form', 'limit'), ('recording_seconds', 'limit'),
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
    ('shared_reports', 'feature'), ('country_rules', 'feature'), ('exit_intent', 'feature'),
    ('quiz_timer', 'feature'), ('quiz_extra_time_links', 'feature'), ('outcome_quiz', 'feature'),
    ('document_templates', 'feature'), ('consent_certificates', 'feature'), ('custom_code', 'feature'),
    ('multiple_workspaces', 'feature'), ('granular_permissions', 'feature'), ('audit_log', 'feature'),
    ('security_controls', 'feature'), ('auto_deletion', 'feature'), ('sso', 'feature'),
    ('scim', 'feature'), ('client_workspaces', 'feature'), ('white_label', 'feature')
  ) e(key, kind);
$$;

insert into public.plans (id, name, sort_order, entitlements, monthly_usd, annual_usd, monthly_inr, annual_inr, is_public, tagline)
values
  ('free', 'Free', 0, '{"responses_per_month":5000,"members":1,"upload_mb":10,"storage_mb":1000,"custom_domains":0,"ai_credits_per_month":0,"emails_per_month":500,"address_lookups_per_month":0,"documents_per_month":0,"document_templates_per_form":0,"pdf_templates_per_form":0,"recording_seconds":60,"booking_types":1,"api_requests_per_minute":60,"api_burst":100,"api_requests_per_day":5000,"api_keys":2,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":false,"custom_fonts":false,"custom_seo":false,"email_templates":false,"confirmation_emails":false,"tracking_pixels":false,"calendar_sync":false,"business_apps":false,"partial_responses":false,"advanced_analytics":false,"pdf_documents":false,"ai_form_tools":false,"folders":false,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":false,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"shared_reports":false,"country_rules":false,"exit_intent":false,"quiz_timer":false,"quiz_extra_time_links":false,"outcome_quiz":false,"document_templates":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 0, 0, 0, 0, true, 'Individuals, students, testing'),
  ('starter', 'Starter', 1, '{"responses_per_month":10000,"members":3,"upload_mb":50,"storage_mb":10000,"custom_domains":1,"ai_credits_per_month":100,"emails_per_month":2000,"address_lookups_per_month":250,"documents_per_month":0,"document_templates_per_form":0,"pdf_templates_per_form":0,"recording_seconds":180,"booking_types":null,"api_requests_per_minute":150,"api_burst":1000,"api_requests_per_day":50000,"api_keys":5,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":true,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"shared_reports":false,"country_rules":false,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":false,"outcome_quiz":true,"document_templates":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 19, 15, 1599, 1299, true, 'Creators, freelancers, small businesses'),
  ('pro', 'Pro', 2, '{"responses_per_month":25000,"members":10,"upload_mb":100,"storage_mb":50000,"custom_domains":3,"ai_credits_per_month":1000,"emails_per_month":10000,"address_lookups_per_month":500,"documents_per_month":500,"document_templates_per_form":5,"pdf_templates_per_form":5,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":300,"api_burst":10000,"api_requests_per_day":250000,"api_keys":25,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"consent_certificates":false,"custom_code":false,"multiple_workspaces":true,"granular_permissions":true,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 49, 39, 4199, 3299, true, 'Growing teams, marketers, agencies'),
  ('business', 'Business', 3, '{"responses_per_month":50000,"members":null,"upload_mb":100,"storage_mb":200000,"custom_domains":null,"ai_credits_per_month":2000,"emails_per_month":25000,"address_lookups_per_month":750,"documents_per_month":5000,"document_templates_per_form":20,"pdf_templates_per_form":20,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, 89, 69, 7599, 5899, true, 'Larger teams, IT-managed companies'),
  ('agency', 'Agency', 4, '{"responses_per_month":150000,"members":null,"upload_mb":100,"storage_mb":500000,"custom_domains":null,"ai_credits_per_month":4000,"emails_per_month":60000,"address_lookups_per_month":1000,"documents_per_month":10000,"document_templates_per_form":20,"pdf_templates_per_form":20,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":10,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":true,"white_label":true}'::jsonb, 149, 119, 12499, 9999, true, 'Agencies running forms for clients'),
  ('enterprise', 'Enterprise', 5, '{"responses_per_month":null,"members":null,"upload_mb":100,"storage_mb":null,"custom_domains":null,"ai_credits_per_month":5000,"emails_per_month":100000,"address_lookups_per_month":10000,"documents_per_month":10000,"document_templates_per_form":20,"pdf_templates_per_form":20,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, null, null, null, null, false, null)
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

create table public.pdf_templates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  form_id uuid not null references public.forms (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  -- The uploaded PDF in the private document-templates bucket.
  source_path text not null,
  source_name text not null check (char_length(source_name) between 1 and 200),
  source_sha256 text not null,
  source_bytes int not null check (source_bytes > 0 and source_bytes <= 20971520),
  page_count int not null check (page_count between 1 and 50),
  -- Each page's [width, height] in PDF points.
  page_sizes jsonb not null,
  -- [{ id, pdfName, kind, page, rect: [x, y, w, h], drawn, options, ... }]
  fields jsonb not null default '[]'::jsonb
    check (jsonb_typeof(fields) = 'array' and jsonb_array_length(fields) <= 300),
  -- { fieldId: { question } | { meta } | { fixed } | { empty }, plus format }
  links jsonb not null default '{}'::jsonb,
  -- Trigger, flatten, file name, delivery (as document templates).
  settings jsonb not null default '{}'::jsonb,
  -- The last form made from this PDF ("Make a form from this PDF").
  made_form_id uuid references public.forms (id) on delete set null,
  -- Linked questions no longer on the form that the owner was emailed about.
  missing_notified text[] not null default '{}',
  version int not null default 1,
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index pdf_templates_form_idx on public.pdf_templates (form_id);
create index pdf_templates_workspace_idx on public.pdf_templates (workspace_id);
create index pdf_templates_made_form_idx on public.pdf_templates (made_form_id)
  where made_form_id is not null;

alter table public.pdf_templates enable row level security;
-- Members read; writes go through the server after an editor check.
create policy "pdf_templates: members read" on public.pdf_templates
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "mfa: second factor when enrolled" on public.pdf_templates as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
grant select on public.pdf_templates to authenticated;

-- Filled PDFs are documents (spec 29 left the column for this).
alter table public.generated_documents
  add constraint generated_documents_pdf_template_id_fkey
  foreign key (pdf_template_id) references public.pdf_templates (id) on delete set null;
create index generated_documents_pdf_template_idx
  on public.generated_documents (pdf_template_id);
-- Once per response and PDF, like a template's automatic document.
create unique index generated_documents_pdf_trigger_once
  on public.generated_documents (response_id, pdf_template_id, format)
  where made_by = 'trigger' and pdf_template_id is not null;

-- Uploaded PDFs share the templates bucket: up to 20 MB (Word files are
-- still held to 10 MB by the server).
update storage.buckets
   set file_size_limit = 20971520,
       allowed_mime_types = array[
         'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
         'application/pdf'
       ]
 where id = 'document-templates';

-- The uploaded PDF goes with its template (the form deleted, or the
-- template), and an older upload goes when a new version replaces it.
create function private.pdf_template_file_gone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' then
    insert into private.storage_deletions (bucket, path, reason)
    values ('document-templates', old.source_path, 'pdf_template');
    return old;
  end if;
  if new.source_path is distinct from old.source_path then
    insert into private.storage_deletions (bucket, path, reason)
    values ('document-templates', old.source_path, 'pdf_template');
  end if;
  return new;
end;
$$;

create trigger pdf_templates_file_gone
  after delete or update of source_path on public.pdf_templates
  for each row execute function private.pdf_template_file_gone();
