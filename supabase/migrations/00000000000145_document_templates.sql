-- P3 spec 29: documents from the owner's own templates.
--
-- A form's document templates (HTML made in the editor, or an uploaded
-- Word file) turn each response into a PDF or DOCX. Every document made
-- is a row in generated_documents, which is also its job: queued, made
-- by the server (never inside the submit request), retried at 1, 5 and
-- 30 minutes, then failed. Spec 30's filled PDFs will share the table.

-- Plans (scripts/plan-sql.ts): `document_templates` on Pro and up;
-- documents_per_month 500 / 5,000 / 10,000 and document_templates_per_form
-- 5 / 20 / 20 on Pro / Business / Agency.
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
    ('document_templates_per_form', 'limit'), ('recording_seconds', 'limit'), ('booking_types', 'limit'),
    ('api_requests_per_minute', 'limit'), ('api_burst', 'limit'), ('api_requests_per_day', 'limit'),
    ('api_keys', 'limit'), ('client_workspace_slots', 'limit'), ('popup_embeds', 'feature'),
    ('multilingual', 'feature'), ('scheduling', 'feature'), ('slack', 'feature'),
    ('payments', 'feature'), ('api_access', 'feature'), ('remove_branding', 'feature'),
    ('custom_fonts', 'feature'), ('custom_seo', 'feature'), ('email_templates', 'feature'),
    ('confirmation_emails', 'feature'), ('tracking_pixels', 'feature'), ('calendar_sync', 'feature'),
    ('business_apps', 'feature'), ('partial_responses', 'feature'), ('advanced_analytics', 'feature'),
    ('pdf_documents', 'feature'), ('ai_form_tools', 'feature'), ('folders', 'feature'),
    ('advanced_pixels', 'feature'), ('team_hosts', 'feature'), ('crm', 'feature'),
    ('ai_insights', 'feature'), ('advanced_reports', 'feature'), ('step_timing', 'feature'),
    ('meta_capi', 'feature'), ('response_workflow', 'feature'), ('submission_editing', 'feature'),
    ('respondent_edits', 'feature'), ('team_notifications', 'feature'), ('block_library', 'feature'),
    ('advanced_logic', 'feature'), ('data_lookups', 'feature'), ('dynamic_themes', 'feature'),
    ('embed_controls', 'feature'), ('ending_media', 'feature'), ('ab_testing', 'feature'),
    ('email_otp', 'feature'), ('lead_checks', 'feature'), ('shared_reports', 'feature'),
    ('country_rules', 'feature'), ('exit_intent', 'feature'), ('quiz_timer', 'feature'),
    ('quiz_extra_time_links', 'feature'), ('outcome_quiz', 'feature'), ('document_templates', 'feature'),
    ('consent_certificates', 'feature'), ('custom_code', 'feature'), ('multiple_workspaces', 'feature'),
    ('granular_permissions', 'feature'), ('audit_log', 'feature'), ('security_controls', 'feature'),
    ('auto_deletion', 'feature'), ('sso', 'feature'), ('scim', 'feature'),
    ('client_workspaces', 'feature'), ('white_label', 'feature')
  ) e(key, kind);
$$;

insert into public.plans (id, name, sort_order, entitlements, monthly_usd, annual_usd, monthly_inr, annual_inr, is_public, tagline)
values
  ('free', 'Free', 0, '{"responses_per_month":5000,"members":1,"upload_mb":10,"storage_mb":1000,"custom_domains":0,"ai_credits_per_month":0,"emails_per_month":500,"address_lookups_per_month":0,"documents_per_month":0,"document_templates_per_form":0,"recording_seconds":60,"booking_types":1,"api_requests_per_minute":60,"api_burst":100,"api_requests_per_day":5000,"api_keys":2,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":false,"custom_fonts":false,"custom_seo":false,"email_templates":false,"confirmation_emails":false,"tracking_pixels":false,"calendar_sync":false,"business_apps":false,"partial_responses":false,"advanced_analytics":false,"pdf_documents":false,"ai_form_tools":false,"folders":false,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":false,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"shared_reports":false,"country_rules":false,"exit_intent":false,"quiz_timer":false,"quiz_extra_time_links":false,"outcome_quiz":false,"document_templates":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 0, 0, 0, 0, true, 'Individuals, students, testing'),
  ('starter', 'Starter', 1, '{"responses_per_month":10000,"members":3,"upload_mb":50,"storage_mb":10000,"custom_domains":1,"ai_credits_per_month":100,"emails_per_month":2000,"address_lookups_per_month":250,"documents_per_month":0,"document_templates_per_form":0,"recording_seconds":180,"booking_types":null,"api_requests_per_minute":150,"api_burst":1000,"api_requests_per_day":50000,"api_keys":5,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":true,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"shared_reports":false,"country_rules":false,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":false,"outcome_quiz":true,"document_templates":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 19, 15, 1599, 1299, true, 'Creators, freelancers, small businesses'),
  ('pro', 'Pro', 2, '{"responses_per_month":25000,"members":10,"upload_mb":100,"storage_mb":50000,"custom_domains":3,"ai_credits_per_month":1000,"emails_per_month":10000,"address_lookups_per_month":500,"documents_per_month":500,"document_templates_per_form":5,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":300,"api_burst":10000,"api_requests_per_day":250000,"api_keys":25,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"consent_certificates":false,"custom_code":false,"multiple_workspaces":true,"granular_permissions":true,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 49, 39, 4199, 3299, true, 'Growing teams, marketers, agencies'),
  ('business', 'Business', 3, '{"responses_per_month":50000,"members":null,"upload_mb":100,"storage_mb":200000,"custom_domains":null,"ai_credits_per_month":2000,"emails_per_month":25000,"address_lookups_per_month":750,"documents_per_month":5000,"document_templates_per_form":20,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, 89, 69, 7599, 5899, true, 'Larger teams, IT-managed companies'),
  ('agency', 'Agency', 4, '{"responses_per_month":150000,"members":null,"upload_mb":100,"storage_mb":500000,"custom_domains":null,"ai_credits_per_month":4000,"emails_per_month":60000,"address_lookups_per_month":1000,"documents_per_month":10000,"document_templates_per_form":20,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":10,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":true,"white_label":true}'::jsonb, 149, 119, 12499, 9999, true, 'Agencies running forms for clients'),
  ('enterprise', 'Enterprise', 5, '{"responses_per_month":null,"members":null,"upload_mb":100,"storage_mb":null,"custom_domains":null,"ai_credits_per_month":5000,"emails_per_month":100000,"address_lookups_per_month":10000,"documents_per_month":10000,"document_templates_per_form":20,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, null, null, null, null, false, null)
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

-- Tag keys: question id -> `answer.<key>` in templates. Made from the
-- question's title the first time a template is saved, then kept when
-- the title changes. On the form, not in its schema, so published
-- versions stay untouched and every version of a question has one key.
alter table public.forms
  add column document_tag_keys jsonb not null default '{}'::jsonb;

create table public.document_templates (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  form_id uuid not null references public.forms (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  kind text not null check (kind in ('html', 'docx')),
  -- html kind, up to 200 KB.
  html text check (html is null or octet_length(html) <= 204800),
  -- docx kind: the uploaded file in the private document-templates bucket.
  docx_path text,
  docx_name text,
  page jsonb not null default '{"size":"A4","marginMm":18,"pageNumbers":true}'::jsonb,
  -- Trigger, output, file name, respondent download, emails, Drive.
  settings jsonb not null default '{}'::jsonb,
  tags_used text[] not null default '{}',
  -- Upload checks for Word files ("This file uses text boxes…").
  warnings jsonb not null default '[]'::jsonb,
  -- Tags no longer on the form that the owner was already emailed about.
  missing_notified text[] not null default '{}',
  version int not null default 1,
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (
    (kind = 'html' and html is not null)
    or (kind = 'docx' and docx_path is not null)
  )
);
create index document_templates_form_idx on public.document_templates (form_id);
create index document_templates_workspace_idx on public.document_templates (workspace_id);

alter table public.document_templates enable row level security;
-- Members read; writes go through the server after an editor check.
create policy "document_templates: members read" on public.document_templates
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "mfa: second factor when enrolled" on public.document_templates as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
grant select on public.document_templates to authenticated;

create table public.generated_documents (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  form_id uuid not null references public.forms (id) on delete cascade,
  response_id uuid references public.responses (id) on delete cascade,
  document_template_id uuid references public.document_templates (id) on delete set null,
  -- Spec 30 (fillable PDFs) adds its table and the foreign key.
  pdf_template_id uuid,
  template_version int not null,
  -- Kept so the response's Documents panel can name a deleted template.
  template_name text not null,
  format text not null check (format in ('pdf', 'docx')),
  file_name text not null,
  status text not null default 'queued'
    check (status in ('queued', 'ready', 'failed', 'over_limit')),
  storage_path text,
  size_bytes int,
  sha256 text,
  drive_file_id text,
  error text,
  made_by text not null check (made_by in ('trigger', 'automation', 'manual', 'edit')),
  -- Spec 27 (automations) adds its table and the foreign key.
  automation_run_id uuid,
  -- The job: attempts so far, when the next may start, and who holds it.
  attempts int not null default 0,
  next_attempt_at timestamptz not null default now(),
  locked_until timestamptz,
  -- Counted against the month's documents (once, on the first attempt).
  counted boolean not null default false,
  is_test boolean not null default false,
  ready_at timestamptz,
  created_at timestamptz not null default now(),
  -- A template, or (spec 30) a fillable PDF; neither once deleted.
  check (num_nonnulls(document_template_id, pdf_template_id) <= 1)
);
create index generated_documents_response_idx on public.generated_documents (response_id);
create index generated_documents_due_idx on public.generated_documents (next_attempt_at)
  where status in ('queued', 'over_limit');
-- A response's automatic documents are made once per template and format;
-- edits, "Make again" and automations add more.
create unique index generated_documents_trigger_once
  on public.generated_documents (response_id, document_template_id, format)
  where made_by = 'trigger';
create index generated_documents_template_idx on public.generated_documents (document_template_id);
create index generated_documents_workspace_idx on public.generated_documents (workspace_id, created_at);

alter table public.generated_documents enable row level security;
-- Members read; only the server writes.
create policy "generated_documents: members read" on public.generated_documents
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "mfa: second factor when enrolled" on public.generated_documents as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
grant select on public.generated_documents to authenticated;

-- {{response.number}}: a response's number on its form, given the first
-- time a document needs it (1, 2, 3… per form, never reused) and the
-- same every time after.
alter table public.forms
  add column last_response_number int not null default 0;

create table public.response_numbers (
  response_id uuid primary key references public.responses (id) on delete cascade,
  form_id uuid not null references public.forms (id) on delete cascade,
  number int not null,
  unique (form_id, number)
);
alter table public.response_numbers enable row level security;
-- Members read (the editor's preview picker); only the server writes.
create policy "response_numbers: members read" on public.response_numbers
  for select to authenticated using (
    exists (select 1 from public.forms f
             where f.id = form_id and public.is_workspace_member(f.workspace_id)));
create policy "mfa: second factor when enrolled" on public.response_numbers as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
grant select on public.response_numbers to authenticated;

create or replace function public.response_number(p_response_id uuid)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_form uuid;
  v_number int;
begin
  select number into v_number from public.response_numbers where response_id = p_response_id;
  if v_number is not null then
    return v_number;
  end if;
  select form_id into v_form from public.responses where id = p_response_id;
  if v_form is null then
    return null;
  end if;
  -- The form's counter, under its row lock: no repeats from races, and
  -- a deleted (or trashed, then restored) response's number is never
  -- given to another.
  update public.forms set last_response_number = last_response_number + 1
  where id = v_form
  returning last_response_number into v_number;
  -- Two calls for one response at once: the second waited on the form
  -- row above; the first's number wins and the counter skips one.
  insert into public.response_numbers (response_id, form_id, number)
  values (p_response_id, v_form, v_number)
  on conflict (response_id) do nothing;
  select number into v_number from public.response_numbers where response_id = p_response_id;
  return v_number;
end;
$$;
revoke all on function public.response_number(uuid) from public, anon, authenticated;
grant execute on function public.response_number(uuid) to service_role;

-- Takes up to p_limit due documents (of one response, or any), at most
-- 3 being made at once per workspace (server rule 2). Each one taken is
-- held for 120 seconds and its attempt counted; a crashed run's hold
-- simply runs out and the next sweep takes it again.
create or replace function public.claim_documents(
  p_response_id uuid default null,
  p_limit int default 10,
  p_document_id uuid default null
)
returns setof public.generated_documents
language plpgsql
security definer
set search_path = ''
as $$
declare
  candidate public.generated_documents;
  busy int;
  taken int := 0;
begin
  for candidate in
    select * from public.generated_documents d
    where d.status in ('queued', 'over_limit')
      and d.next_attempt_at <= now()
      and (d.locked_until is null or d.locked_until < now())
      and (p_response_id is null or d.response_id = p_response_id)
      and (p_document_id is null or d.id = p_document_id)
    order by d.next_attempt_at, d.created_at
    limit greatest(p_limit, 1) * 4
    for update skip locked
  loop
    exit when taken >= p_limit;
    -- One workspace's count at a time, so two claims can't both see 2.
    perform pg_advisory_xact_lock(hashtext('documents:' || candidate.workspace_id::text));
    select count(*) into busy from public.generated_documents b
    where b.workspace_id = candidate.workspace_id
      and b.locked_until > now()
      and b.status in ('queued', 'over_limit');
    continue when busy >= 3;
    update public.generated_documents
    set locked_until = now() + interval '120 seconds',
        attempts = attempts + 1
    where id = candidate.id
    returning * into candidate;
    taken := taken + 1;
    return next candidate;
  end loop;
end;
$$;
revoke all on function public.claim_documents(uuid, int, uuid) from public, anon, authenticated;
grant execute on function public.claim_documents(uuid, int, uuid) to service_role;

-- Files: made documents, and uploaded Word templates. Private; only the
-- server reads and writes them (signed links for downloads).
insert into storage.buckets (id, name, public, file_size_limit)
values ('documents', 'documents', false, 52428800)
on conflict (id) do nothing;
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('document-templates', 'document-templates', false, 10485760,
        array['application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------
-- Files go with their documents (spec 29: "deleted with their response,
-- follow retention"). Deleting a document row (its response deleted,
-- retention, a privacy erasure, the form deleted) queues its file for
-- removal, except when the response is going to Trash: its documents
-- are kept in the Trash snapshot and come back on restore. A response
-- purged from Trash queues the files its snapshot holds.
-- ---------------------------------------------------------------------------
create function private.generated_document_file_gone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.storage_path is null then
    return old;
  end if;
  if old.response_id is not null and exists (
    select 1 from public.trashed_responses t where t.response_id = old.response_id
  ) then
    return old;
  end if;
  insert into private.storage_deletions (bucket, path, reason)
  values ('documents', old.storage_path, 'document');
  return old;
end;
$$;

create trigger generated_documents_file_gone
  after delete on public.generated_documents
  for each row execute function private.generated_document_file_gone();

create function private.trashed_response_documents_gone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Restored: the response (and its documents) are back.
  if exists (select 1 from public.responses r where r.id = old.response_id) then
    return old;
  end if;
  insert into private.storage_deletions (bucket, path, reason)
  select 'documents', d ->> 'storage_path', 'document'
    from jsonb_array_elements(
           coalesce(old.snapshot -> 'tables' -> 'public.generated_documents',
                    old.snapshot -> 'tables' -> 'generated_documents',
                    '[]'::jsonb)) as d
   where d ->> 'storage_path' is not null;
  return old;
end;
$$;

create trigger trashed_responses_documents_gone
  after delete on public.trashed_responses
  for each row execute function private.trashed_response_documents_gone();

-- A template's Word file goes with it (the form deleted, or the template).
create function private.document_template_file_gone()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.docx_path is not null then
    insert into private.storage_deletions (bucket, path, reason)
    values ('document-templates', old.docx_path, 'document_template');
  end if;
  return old;
end;
$$;

create trigger document_templates_file_gone
  after delete on public.document_templates
  for each row execute function private.document_template_file_gone();
