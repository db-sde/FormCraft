-- P2 spec 12 is 126; this is P2 spec 6: respondents edit their answers
-- after submitting, through a private link.
--
-- The link's token (32 random bytes) is shown once, in the link; only
-- its SHA-256 is kept here, so a leaked table can't be turned into
-- links. Every edit keeps the answers it replaced in response_versions.
-- An edit is one function (update_response_answers): it locks the
-- response, checks the version the page loaded (two tabs can't both
-- win), swaps limited-option places (spec 12) all or nothing, keeps the
-- old answers and writes the new ones.

-- ---------------------------------------------------------------------
-- 1. Settings and the response's edit state
-- ---------------------------------------------------------------------
-- Null: respondents can't edit. Otherwise {enabled, viaEnding, viaEmail,
-- window, until?, locked[], maxEdits?, notify, integrations}, checked by
-- the app (src/domains/responses/edit-settings.ts).
alter table public.forms add column response_edits jsonb
  check (response_edits is null or jsonb_typeof(response_edits) = 'object');

alter table public.responses
  add column edit_token_hash text
    check (edit_token_hash is null or edit_token_hash ~ '^[0-9a-f]{64}$'),
  add column edit_expires_at timestamptz,
  add column edit_count integer not null default 0 check (edit_count >= 0),
  add column edits_disabled boolean not null default false,
  add column version integer not null default 1 check (version >= 1),
  add column last_edited_at timestamptz;
create unique index responses_edit_token_hash_key
  on public.responses (edit_token_hash) where edit_token_hash is not null;

-- ---------------------------------------------------------------------
-- 2. Earlier versions
-- ---------------------------------------------------------------------
create table public.response_versions (
  response_id uuid not null references public.responses (id) on delete cascade,
  -- The version these answers were (1 = as first sent).
  version integer not null check (version >= 1),
  -- The full answers as they were before this version was replaced.
  answers jsonb not null check (jsonb_typeof(answers) = 'object'),
  -- Who replaced them: the respondent from their link, or a member.
  changed_by text not null check (changed_by in ('respondent', 'member')),
  member_id uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (response_id, version)
);

alter table public.response_versions enable row level security;
create policy "response_versions: permitted members read via response"
  on public.response_versions for select to authenticated
  using (exists (
    select 1 from public.responses r
      join public.forms f on f.id = r.form_id
     where r.id = response_versions.response_id
       and public.has_permission(f.workspace_id, 'view_responses')
       and not (select public.response_is_confidential(r.form_id))
  ));
create policy "mfa: second factor when enrolled" on public.response_versions as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
revoke all on public.response_versions from anon, authenticated;
grant select on public.response_versions to authenticated;
grant all on public.response_versions to service_role;

-- ---------------------------------------------------------------------
-- 3. One edit, all or nothing
-- ---------------------------------------------------------------------
-- p_places: the limited options the new answers take ([{q,o,n}], spec
-- 12), or null when the form has no limits. Returns the outcome:
-- ok, not_found, not_submitted, disabled, conflict, limit, full (with
-- the options that have no room in `short`). p_ending: the ending the
-- new answers lead to.
create function public.update_response_answers(
  p_response uuid,
  p_version integer,
  p_answers jsonb,
  p_calculations jsonb,
  p_changed_by text,
  p_member uuid,
  p_max_edits integer,
  p_places jsonb,
  p_ending text
)
returns table (outcome text, new_version integer, short jsonb)
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_short jsonb;
begin
  if p_changed_by not in ('respondent', 'member') then
    raise exception 'bad changed_by' using errcode = 'P0001';
  end if;
  select x.id, x.form_id, x.status, x.version, x.edit_count, x.edits_disabled
    into r
    from public.responses x where x.id = p_response for update;
  if not found then
    return query select 'not_found'::text, null::integer, null::jsonb; return;
  end if;
  if r.status <> 'completed' then
    return query select 'not_submitted'::text, null::integer, null::jsonb; return;
  end if;
  if p_changed_by = 'respondent' and r.edits_disabled then
    return query select 'disabled'::text, null::integer, null::jsonb; return;
  end if;
  if r.version <> p_version then
    return query select 'conflict'::text, r.version, null::jsonb; return;
  end if;
  if p_changed_by = 'respondent' and p_max_edits is not null
     and r.edit_count >= p_max_edits then
    return query select 'limit'::text, null::integer, null::jsonb; return;
  end if;

  -- Limits per option (spec 12): give back what's no longer picked and
  -- take what's new, or change nothing.
  if p_places is not null then
    drop table if exists pg_temp.edit_places;
    create temporary table edit_places on commit drop as
      select x.q, x.o, greatest(1, least(1000000, coalesce(x.n, 1))) as n
        from jsonb_to_recordset(p_places) as x (q text, o text, n integer)
       where x.q is not null and x.o is not null
         and exists (select 1 from public.option_limits l
                      where l.form_id = r.form_id and l.question_id = x.q and l.option_id = x.o);

    -- Every option involved (old and new), locked in one fixed order.
    perform 1 from public.option_limits l
     where l.form_id = r.form_id
       and ((l.question_id, l.option_id) in (select e.q, e.o from pg_temp.edit_places e)
         or (l.question_id, l.option_id) in (
              select p.question_id, p.option_id from public.option_places p
               where p.response_id = p_response))
     order by l.question_id, l.option_id
     for update of l;

    update public.option_places p set state = 'lapsed'
      from pg_temp.edit_places e
     where p.form_id = r.form_id and p.question_id = e.q and p.option_id = e.o
       and p.state = 'held' and p.expires_at < now();

    select jsonb_agg(jsonb_build_object('q', e.q, 'o', e.o, 'left', greatest(room, 0))
                     order by e.q, e.o)
      into v_short
      from (
        select e.q, e.o, e.n,
               l.max_count - l.taken - l.held
                 + coalesce((select p.qty from public.option_places p
                              where p.response_id = p_response and p.question_id = e.q
                                and p.option_id = e.o and p.state = 'taken'), 0) as room
          from pg_temp.edit_places e
          join public.option_limits l
            on l.form_id = r.form_id and l.question_id = e.q and l.option_id = e.o
      ) e
     where e.room < e.n;
    if v_short is not null then
      return query select 'full'::text, null::integer, v_short; return;
    end if;

    delete from public.option_places p
     where p.response_id = p_response and p.state = 'taken'
       and not exists (select 1 from pg_temp.edit_places e
                        where e.q = p.question_id and e.o = p.option_id);
    insert into public.option_places (response_id, form_id, question_id, option_id, qty, state)
    select p_response, r.form_id, e.q, e.o, e.n, 'taken' from pg_temp.edit_places e
    on conflict (response_id, question_id, option_id)
    do update set qty = excluded.qty, state = 'taken', expires_at = null;
  end if;

  insert into public.response_versions (response_id, version, answers, changed_by, member_id)
  select p_response, r.version,
         coalesce((select jsonb_object_agg(a.question_id, a.value)
                     from public.answers a where a.response_id = p_response), '{}'::jsonb),
         p_changed_by, p_member;

  delete from public.answers a where a.response_id = p_response;
  insert into public.answers (response_id, question_id, value, updated_at)
  select p_response, e.key, e.value, now()
    from jsonb_each(coalesce(p_answers, '{}'::jsonb)) as e
   where e.value not in ('""'::jsonb, '{}'::jsonb, '[]'::jsonb, 'null'::jsonb);

  update public.responses x
     set version = x.version + 1,
         edit_count = x.edit_count + case when p_changed_by = 'respondent' then 1 else 0 end,
         last_edited_at = now(),
         calculations = coalesce(p_calculations, x.calculations),
         ending_id = coalesce(p_ending, x.ending_id)
   where x.id = p_response;

  return query select 'ok'::text, r.version + 1, null::jsonb;
end;
$$;
revoke all on function public.update_response_answers(uuid, integer, jsonb, jsonb, text, uuid, integer, jsonb, text)
  from public, anon, authenticated;
grant execute on function public.update_response_answers(uuid, integer, jsonb, jsonb, text, uuid, integer, jsonb, text)
  to service_role;

-- A teammate's correction (roadmap #55) changes the answers too: an
-- edit page opened before it must not overwrite it unseen.
create function private.bump_response_version()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.responses set version = version + 1 where id = new.response_id;
  return new;
end;
$$;
create trigger answer_revisions_bump_version
  after insert on public.answer_revisions
  for each row execute function private.bump_response_version();
revoke all on function private.bump_response_version() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. Sheets: an edited response updates its row
-- ---------------------------------------------------------------------
-- The range Sheets reported when the row was added ("Sheet1!A5:K5"),
-- so an edit can write over that row; and what a pending job does.
alter table public.sheets_sync_log
  add column sheet_range text check (sheet_range is null or length(sheet_range) <= 200),
  add column action text not null default 'append' check (action in ('append', 'update'));

-- ---------------------------------------------------------------------
-- 5. Plans and entitlement keys (scripts/plan-sql.ts): respondent_edits
-- (edit links for respondents) on Starter and up.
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
    ('ab_testing', 'feature'), ('email_otp', 'feature'), ('multiple_workspaces', 'feature'),
    ('granular_permissions', 'feature'), ('audit_log', 'feature'), ('auto_deletion', 'feature'),
    ('sso', 'feature'), ('scim', 'feature'), ('client_workspaces', 'feature'),
    ('white_label', 'feature')
  ) e(key, kind);
$$;

insert into public.plans (id, name, sort_order, entitlements, monthly_usd, annual_usd, monthly_inr, annual_inr, is_public, tagline)
values
  ('free', 'Free', 0, '{"responses_per_month":5000,"members":1,"upload_mb":10,"storage_mb":1000,"custom_domains":0,"ai_credits_per_month":0,"emails_per_month":500,"address_lookups_per_month":0,"recording_seconds":60,"booking_types":1,"api_requests_per_minute":60,"api_burst":100,"api_requests_per_day":5000,"api_keys":2,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":false,"custom_fonts":false,"custom_seo":false,"email_templates":false,"confirmation_emails":false,"tracking_pixels":false,"calendar_sync":false,"business_apps":false,"partial_responses":false,"advanced_analytics":false,"pdf_documents":false,"ai_form_tools":false,"folders":false,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":false,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 0, 0, 0, 0, true, 'Individuals, students, testing'),
  ('starter', 'Starter', 1, '{"responses_per_month":10000,"members":3,"upload_mb":50,"storage_mb":10000,"custom_domains":1,"ai_credits_per_month":100,"emails_per_month":2000,"address_lookups_per_month":250,"recording_seconds":180,"booking_types":null,"api_requests_per_minute":150,"api_burst":1000,"api_requests_per_day":50000,"api_keys":5,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":true,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 19, 15, 1599, 1299, true, 'Creators, freelancers, small businesses'),
  ('pro', 'Pro', 2, '{"responses_per_month":25000,"members":10,"upload_mb":100,"storage_mb":50000,"custom_domains":3,"ai_credits_per_month":1000,"emails_per_month":10000,"address_lookups_per_month":500,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":300,"api_burst":10000,"api_requests_per_day":250000,"api_keys":25,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 49, 39, 4199, 3299, true, 'Growing teams, marketers, agencies'),
  ('business', 'Business', 3, '{"responses_per_month":50000,"members":null,"upload_mb":100,"storage_mb":200000,"custom_domains":null,"ai_credits_per_month":2000,"emails_per_month":25000,"address_lookups_per_month":750,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, 89, 69, 7599, 5899, true, 'Larger teams, IT-managed companies'),
  ('agency', 'Agency', 4, '{"responses_per_month":150000,"members":null,"upload_mb":100,"storage_mb":500000,"custom_domains":null,"ai_credits_per_month":4000,"emails_per_month":60000,"address_lookups_per_month":1000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":10,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":true,"white_label":true}'::jsonb, 149, 119, 12499, 9999, true, 'Agencies running forms for clients'),
  ('enterprise', 'Enterprise', 5, '{"responses_per_month":null,"members":null,"upload_mb":100,"storage_mb":null,"custom_domains":null,"ai_credits_per_month":5000,"emails_per_month":100000,"address_lookups_per_month":10000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, null, null, null, null, false, null)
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
