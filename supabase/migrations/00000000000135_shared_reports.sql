-- P2 spec 9: shareable results reports.
--
-- 1. Plans: `shared_reports` on Pro and up (scripts/plan-sql.ts).
-- 2. `reports`: a saved view of one form's results with its own link.
--    Members who may see responses read them; the server writes them
--    (service role) after checking the member's permission and plan.
-- 3. `report_views`, `report_codes` (one-time codes for "emails on a
--    list"), `report_cache` (aggregates, 5 minutes): server only.
-- 4. `report_source(report, filters, offset, limit)`: the one way the
--    public page reads a form's answers. It refuses a revoked or ended
--    report, keeps to the report's questions, date range and allowed
--    filters, and leaves out preview, spam-suspected and unfinished
--    responses. Trashed responses are already out of `responses`.
-- 5. A form moved to another workspace takes its reports along, turned off.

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
    ('auto_deletion', 'feature'), ('sso', 'feature'), ('scim', 'feature'),
    ('client_workspaces', 'feature'), ('white_label', 'feature')
  ) e(key, kind);
$$;

insert into public.plans (id, name, sort_order, entitlements, monthly_usd, annual_usd, monthly_inr, annual_inr, is_public, tagline)
values
  ('free', 'Free', 0, '{"responses_per_month":5000,"members":1,"upload_mb":10,"storage_mb":1000,"custom_domains":0,"ai_credits_per_month":0,"emails_per_month":500,"address_lookups_per_month":0,"recording_seconds":60,"booking_types":1,"api_requests_per_minute":60,"api_burst":100,"api_requests_per_day":5000,"api_keys":2,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":false,"custom_fonts":false,"custom_seo":false,"email_templates":false,"confirmation_emails":false,"tracking_pixels":false,"calendar_sync":false,"business_apps":false,"partial_responses":false,"advanced_analytics":false,"pdf_documents":false,"ai_form_tools":false,"folders":false,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":false,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"shared_reports":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 0, 0, 0, 0, true, 'Individuals, students, testing'),
  ('starter', 'Starter', 1, '{"responses_per_month":10000,"members":3,"upload_mb":50,"storage_mb":10000,"custom_domains":1,"ai_credits_per_month":100,"emails_per_month":2000,"address_lookups_per_month":250,"recording_seconds":180,"booking_types":null,"api_requests_per_minute":150,"api_burst":1000,"api_requests_per_day":50000,"api_keys":5,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":true,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"shared_reports":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 19, 15, 1599, 1299, true, 'Creators, freelancers, small businesses'),
  ('pro', 'Pro', 2, '{"responses_per_month":25000,"members":10,"upload_mb":100,"storage_mb":50000,"custom_domains":3,"ai_credits_per_month":1000,"emails_per_month":10000,"address_lookups_per_month":500,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":300,"api_burst":10000,"api_requests_per_day":250000,"api_keys":25,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"consent_certificates":false,"custom_code":false,"multiple_workspaces":true,"granular_permissions":true,"audit_log":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 49, 39, 4199, 3299, true, 'Growing teams, marketers, agencies'),
  ('business', 'Business', 3, '{"responses_per_month":50000,"members":null,"upload_mb":100,"storage_mb":200000,"custom_domains":null,"ai_credits_per_month":2000,"emails_per_month":25000,"address_lookups_per_month":750,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, 89, 69, 7599, 5899, true, 'Larger teams, IT-managed companies'),
  ('agency', 'Agency', 4, '{"responses_per_month":150000,"members":null,"upload_mb":100,"storage_mb":500000,"custom_domains":null,"ai_credits_per_month":4000,"emails_per_month":60000,"address_lookups_per_month":1000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":10,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":true,"white_label":true}'::jsonb, 149, 119, 12499, 9999, true, 'Agencies running forms for clients'),
  ('enterprise', 'Enterprise', 5, '{"responses_per_month":null,"members":null,"upload_mb":100,"storage_mb":null,"custom_domains":null,"ai_credits_per_month":5000,"emails_per_month":100000,"address_lookups_per_month":10000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, null, null, null, null, false, null)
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
-- 2. Reports.
-- ---------------------------------------------------------------------
create table public.reports (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  form_id uuid not null references public.forms (id) on delete cascade,
  -- 22 random base62 characters; a new link replaces it.
  slug text not null unique check (slug ~ '^[A-Za-z0-9]{22}$'),
  title text not null check (char_length(btrim(title)) between 1 and 80),
  -- ReportConfig (src/domains/reports/config.ts), validated by the server.
  config jsonb not null check (jsonb_typeof(config) = 'object' and octet_length(config::text) <= 65536),
  access text not null default 'link' check (access in ('link', 'password', 'emails')),
  password_hash text check (char_length(password_hash) <= 300),
  allowed_emails text[] check (cardinality(allowed_emails) <= 200),
  expires_at timestamptz,
  revoked_at timestamptz,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (access <> 'password' or password_hash is not null),
  check (access <> 'emails' or coalesce(cardinality(allowed_emails), 0) > 0)
);
create index reports_form_idx on public.reports (form_id, created_at);
create index reports_workspace_idx on public.reports (workspace_id);

-- At most 10 reports per form.
create function private.reports_per_form_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('reports:' || new.form_id::text, 0));
  if (select count(*) from public.reports where form_id = new.form_id) >= 10 then
    raise exception 'A form can have up to 10 reports.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function private.reports_per_form_limit() from public, anon, authenticated;
create trigger reports_per_form_limit before insert on public.reports
  for each row execute function private.reports_per_form_limit();

create table public.report_views (
  id bigint generated always as identity primary key,
  report_id uuid not null references public.reports (id) on delete cascade,
  viewed_at timestamptz not null default now(),
  country text check (country ~ '^[A-Z]{2}$')
);
create index report_views_report_idx on public.report_views (report_id, viewed_at desc);

create table public.report_codes (
  report_id uuid not null references public.reports (id) on delete cascade,
  email text not null check (char_length(email) <= 320),
  code_hash text not null,
  expires_at timestamptz not null,
  attempts integer not null default 0,
  sends integer not null default 1,
  last_sent_at timestamptz not null default now(),
  primary key (report_id, email)
);

create table public.report_cache (
  report_id uuid not null references public.reports (id) on delete cascade,
  cache_key text not null check (char_length(cache_key) <= 128),
  payload jsonb not null,
  computed_at timestamptz not null default now(),
  primary key (report_id, cache_key)
);

alter table public.reports enable row level security;
alter table public.report_views enable row level security;
alter table public.report_codes enable row level security;
alter table public.report_cache enable row level security;

create policy "mfa: second factor when enrolled" on public.reports as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.report_views as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.report_codes as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.report_cache as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));

-- Members who may see responses read the workspace's reports and their
-- view counts. Nobody writes through the API.
create policy "reports: response viewers read" on public.reports
  for select to authenticated using (public.has_permission(workspace_id, 'view_responses'));
create policy "report_views: response viewers read" on public.report_views
  for select to authenticated using (exists (
    select 1 from public.reports r
     where r.id = report_id and public.has_permission(r.workspace_id, 'view_responses')
  ));

revoke all on public.reports, public.report_views, public.report_codes, public.report_cache
  from anon, authenticated;
-- Never the password hash.
grant select (
  id, workspace_id, form_id, slug, title, config, access, allowed_emails, expires_at,
  revoked_at, created_by, created_at, updated_at
) on public.reports to authenticated;
grant select on public.report_views to authenticated;
grant all on public.reports, public.report_views, public.report_codes, public.report_cache
  to service_role;

-- ---------------------------------------------------------------------
-- 4. The public read.
-- ---------------------------------------------------------------------
-- Completed responses of the report's form within its date range and
-- the viewer's filters (only those the owner allowed), newest first,
-- with answers to the report's questions only. The first page also
-- carries the totals the key numbers need. Raises when the report is
-- revoked, ended or its form is in Trash.
create function public.report_source(
  p_report_id uuid,
  p_filters jsonb default '{}',
  p_offset integer default 0,
  p_limit integer default 1000
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_report public.reports;
  v_questions text[];
  v_allowed text[];
  v_from timestamptz;
  v_to timestamptz;
  v_filters jsonb := '{}';
  v_key text;
  v_rows jsonb;
  v_stats jsonb := null;
begin
  select * into v_report from public.reports where id = p_report_id;
  if v_report.id is null or v_report.revoked_at is not null then
    raise exception 'report_unavailable' using errcode = 'P0002';
  end if;
  if v_report.expires_at is not null and v_report.expires_at <= now() then
    raise exception 'report_ended' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.forms f where f.id = v_report.form_id and f.deleted_at is not null) then
    raise exception 'report_unavailable' using errcode = 'P0002';
  end if;

  select coalesce(array_agg(q ->> 'questionId'), '{}') into v_questions
    from jsonb_array_elements(coalesce(v_report.config -> 'questions', '[]')) q;
  select coalesce(array_agg(f), '{}') into v_allowed
    from jsonb_array_elements_text(coalesce(v_report.config -> 'viewerFilters', '[]')) f;
  -- Only filters the owner allowed, each one value.
  if jsonb_typeof(p_filters) = 'object' then
    for v_key in select jsonb_object_keys(p_filters) loop
      if v_key = any (v_allowed) and jsonb_typeof(p_filters -> v_key) = 'string' then
        v_filters := v_filters || jsonb_build_object(v_key, p_filters -> v_key);
      end if;
    end loop;
  end if;

  case v_report.config -> 'dateRange' ->> 'kind'
    when 'last' then
      v_from := now() - make_interval(days => least(greatest((v_report.config -> 'dateRange' ->> 'days')::integer, 1), 3650));
    when 'fixed' then
      v_from := (v_report.config -> 'dateRange' ->> 'from')::date::timestamptz;
      v_to := ((v_report.config -> 'dateRange' ->> 'to')::date + 1)::timestamptz;
    else null;
  end case;

  with matching as (
    select r.id, r.completed_at
      from public.responses r
     where r.form_id = v_report.form_id
       and r.status = 'completed'
       and not r.is_preview
       and not r.spam_suspected
       and (v_from is null or r.completed_at >= v_from)
       and (v_to is null or r.completed_at < v_to)
       and not exists (
         select 1 from jsonb_each_text(v_filters) f
          where not exists (
            select 1 from public.answers a
             where a.response_id = r.id and a.question_id = f.key
               and (a.value #>> '{}' = f.value or a.value @> jsonb_build_array(f.value))))
     order by r.completed_at desc, r.id desc
     offset greatest(p_offset, 0)
     limit least(greatest(p_limit, 1), 1000)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', m.id,
           'at', m.completed_at,
           'answers', coalesce((
             select jsonb_object_agg(a.question_id, a.value)
               from public.answers a
              where a.response_id = m.id and a.question_id = any (v_questions)), '{}'))
         order by m.completed_at desc, m.id desc), '[]')
    into v_rows
    from matching m;

  if p_offset <= 0 then
    with base as (
      select r.status, r.started_at, r.completed_at
        from public.responses r
       where r.form_id = v_report.form_id
         and not r.is_preview
         and not r.spam_suspected
         and (v_from is null or coalesce(r.completed_at, r.started_at) >= v_from)
         and (v_to is null or coalesce(r.completed_at, r.started_at) < v_to)
         and not exists (
           select 1 from jsonb_each_text(v_filters) f
            where not exists (
              select 1 from public.answers a
               where a.response_id = r.id and a.question_id = f.key
                 and (a.value #>> '{}' = f.value or a.value @> jsonb_build_array(f.value))))
    )
    select jsonb_build_object(
      'completed', count(*) filter (where status = 'completed'),
      'started', count(*),
      -- Time to finish, leaving out anyone who took more than a day.
      'avgSeconds', round(avg(extract(epoch from completed_at - started_at)) filter (
        where status = 'completed' and completed_at - started_at between interval '0' and interval '1 day')),
      'firstAt', min(completed_at),
      'lastAt', max(completed_at)
    ) into v_stats
    from base;

    v_stats := v_stats || jsonb_build_object('payments', coalesce((
      select jsonb_object_agg(currency, total) from (
        select p.currency, sum(p.amount - coalesce(p.refunded_amount, 0)) as total
          from public.payments p
          join public.responses r on r.id = p.response_id
         where p.form_id = v_report.form_id
           and p.status = 'paid'
           and not r.is_preview
           and (v_from is null or r.completed_at >= v_from)
           and (v_to is null or r.completed_at < v_to)
         group by p.currency) t), '{}'));
  end if;

  return jsonb_build_object('rows', v_rows, 'stats', v_stats);
end;
$$;
revoke all on function public.report_source(uuid, jsonb, integer, integer) from public, anon, authenticated;
grant execute on function public.report_source(uuid, jsonb, integer, integer) to service_role;

-- ---------------------------------------------------------------------
-- 5. A form moved to another workspace.
-- ---------------------------------------------------------------------
create function public.revoke_reports_on_form_move()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.reports
     set workspace_id = new.workspace_id,
         revoked_at = coalesce(revoked_at, now()),
         updated_at = now()
   where form_id = new.id;
  return new;
end;
$$;
revoke all on function public.revoke_reports_on_form_move() from public, anon, authenticated;
create trigger revoke_reports_on_form_move
  after update of workspace_id on public.forms
  for each row when (old.workspace_id is distinct from new.workspace_id)
  execute function public.revoke_reports_on_form_move();
