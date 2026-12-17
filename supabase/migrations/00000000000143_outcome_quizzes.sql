-- P3 spec 56: personality quizzes with outcomes.
--
-- 1. Plans: `outcome_quiz` on Starter and up (scripts/plan-sql.ts).
-- 2. responses.outcome_key, outcome_points and outcome_scored_with: the
--    outcome the server scored at submit, every outcome's points, and a
--    fingerprint of the scoring it used (to tell when points changed).
--    The outcomes themselves, their points and tie-break settings live
--    in the form definition, so they're part of each published version.
-- 3. complete_response_atomic saves the outcome in the same transaction
--    as the response (a new p_outcome argument).
-- 4. recalculate_outcomes: "Recalculate outcomes" after points change,
--    in batches of up to 500 responses.
-- 5. report_source returns each row's outcome (shared reports).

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
    ('shared_reports', 'feature'), ('country_rules', 'feature'), ('exit_intent', 'feature'),
    ('quiz_timer', 'feature'), ('quiz_extra_time_links', 'feature'), ('outcome_quiz', 'feature'),
    ('consent_certificates', 'feature'), ('custom_code', 'feature'), ('multiple_workspaces', 'feature'),
    ('granular_permissions', 'feature'), ('audit_log', 'feature'), ('security_controls', 'feature'),
    ('auto_deletion', 'feature'), ('sso', 'feature'), ('scim', 'feature'),
    ('client_workspaces', 'feature'), ('white_label', 'feature')
  ) e(key, kind);
$$;

insert into public.plans (id, name, sort_order, entitlements, monthly_usd, annual_usd, monthly_inr, annual_inr, is_public, tagline)
values
  ('free', 'Free', 0, '{"responses_per_month":5000,"members":1,"upload_mb":10,"storage_mb":1000,"custom_domains":0,"ai_credits_per_month":0,"emails_per_month":500,"address_lookups_per_month":0,"recording_seconds":60,"booking_types":1,"api_requests_per_minute":60,"api_burst":100,"api_requests_per_day":5000,"api_keys":2,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":false,"custom_fonts":false,"custom_seo":false,"email_templates":false,"confirmation_emails":false,"tracking_pixels":false,"calendar_sync":false,"business_apps":false,"partial_responses":false,"advanced_analytics":false,"pdf_documents":false,"ai_form_tools":false,"folders":false,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":false,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"shared_reports":false,"country_rules":false,"exit_intent":false,"quiz_timer":false,"quiz_extra_time_links":false,"outcome_quiz":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 0, 0, 0, 0, true, 'Individuals, students, testing'),
  ('starter', 'Starter', 1, '{"responses_per_month":10000,"members":3,"upload_mb":50,"storage_mb":10000,"custom_domains":1,"ai_credits_per_month":100,"emails_per_month":2000,"address_lookups_per_month":250,"recording_seconds":180,"booking_types":null,"api_requests_per_minute":150,"api_burst":1000,"api_requests_per_day":50000,"api_keys":5,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":true,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"shared_reports":false,"country_rules":false,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":false,"outcome_quiz":true,"consent_certificates":false,"custom_code":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 19, 15, 1599, 1299, true, 'Creators, freelancers, small businesses'),
  ('pro', 'Pro', 2, '{"responses_per_month":25000,"members":10,"upload_mb":100,"storage_mb":50000,"custom_domains":3,"ai_credits_per_month":1000,"emails_per_month":10000,"address_lookups_per_month":500,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":300,"api_burst":10000,"api_requests_per_day":250000,"api_keys":25,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"consent_certificates":false,"custom_code":false,"multiple_workspaces":true,"granular_permissions":true,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 49, 39, 4199, 3299, true, 'Growing teams, marketers, agencies'),
  ('business', 'Business', 3, '{"responses_per_month":50000,"members":null,"upload_mb":100,"storage_mb":200000,"custom_domains":null,"ai_credits_per_month":2000,"emails_per_month":25000,"address_lookups_per_month":750,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, 89, 69, 7599, 5899, true, 'Larger teams, IT-managed companies'),
  ('agency', 'Agency', 4, '{"responses_per_month":150000,"members":null,"upload_mb":100,"storage_mb":500000,"custom_domains":null,"ai_credits_per_month":4000,"emails_per_month":60000,"address_lookups_per_month":1000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":10,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":true,"white_label":true}'::jsonb, 149, 119, 12499, 9999, true, 'Agencies running forms for clients'),
  ('enterprise', 'Enterprise', 5, '{"responses_per_month":null,"members":null,"upload_mb":100,"storage_mb":null,"custom_domains":null,"ai_credits_per_month":5000,"emails_per_month":100000,"address_lookups_per_month":10000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, null, null, null, null, false, null)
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
-- 2. The outcome on the response.
-- ---------------------------------------------------------------------
alter table public.responses
  add column outcome_key text check (outcome_key is null or outcome_key ~ '^[a-z0-9_]{1,40}$'),
  add column outcome_points jsonb check (
    outcome_points is null
    or (jsonb_typeof(outcome_points) = 'object' and pg_column_size(outcome_points) <= 4096)
  ),
  add column outcome_scored_with text check (
    outcome_scored_with is null or char_length(outcome_scored_with) <= 64
  );

comment on column public.responses.outcome_key is
  'Outcome quizzes (P3 spec 56): the outcome''s key. Null with points: no clear outcome.';
comment on column public.responses.outcome_points is
  'Outcome quizzes: points by outcome key, e.g. {"explorer": 11, "foodie": 7}.';
comment on column public.responses.outcome_scored_with is
  'Outcome quizzes: a fingerprint of the scoring used (outcomes, points, weights, tie-break).';

create index responses_form_outcome on public.responses (form_id, outcome_key)
  where outcome_points is not null;

-- ---------------------------------------------------------------------
-- 3. Submit saves the outcome (a new last argument, so the old
--    signature is dropped).
-- ---------------------------------------------------------------------
drop function public.complete_response_atomic(
  uuid, bigint, text, jsonb, text, text, boolean, text, text, timestamptz, boolean, text, text, jsonb
);

-- complete_response_atomic as in migration 142, plus p_outcome.
create function public.complete_response_atomic(p_response_id uuid, p_revision bigint, p_last_question_id text, p_answers jsonb, p_ending_id text, p_idempotency_key text, p_spam boolean DEFAULT false, p_repeat_kind text DEFAULT NULL::text, p_repeat_fingerprint text DEFAULT NULL::text, p_repeat_since timestamp with time zone DEFAULT NULL::timestamp with time zone, p_repeat_count_partial boolean DEFAULT false, p_repeat_masked text DEFAULT NULL::text, p_repeat_method text DEFAULT NULL::text, p_certificate jsonb DEFAULT NULL::jsonb, p_outcome jsonb DEFAULT NULL::jsonb)
 RETURNS TABLE(outcome text, ending_id text, form_id uuid)
 LANGUAGE plpgsql
AS $function$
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

  -- A test response (P3 spec 55) goes through a closed form, is never a
  -- repeat and never takes a place.
  if r.is_test then
    v_closes_at := null;
    v_cap := null;
  end if;

  -- A timed quiz (P3 spec 49) that started before the form closed still
  -- finishes.
  if v_closes_at is not null and exists (
    select 1 from public.quiz_attempts q
    where q.response_id = p_response_id and q.started_at < v_closes_at
  ) then
    v_closes_at := null;
  end if;

  if v_closes_at is not null and now() >= v_closes_at then
    return query select 'closed'::text, null::text, r.form_id;
    return;
  end if;

  if p_repeat_kind is not null and p_repeat_fingerprint is not null and not r.is_test then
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
    -- Suspected spam and tests never use up a place.
    select count(*) into v_taken
    from public.responses x
    where x.form_id = r.form_id and x.status = 'completed' and not x.spam_suspected
      and not x.is_preview;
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
      spam_suspected = p_spam,
      -- Outcome quizzes (P3 spec 56): scored by the server, saved with
      -- the response. A null key with points is "No clear outcome".
      outcome_key = case when p_outcome is null then null else p_outcome->>'key' end,
      outcome_points = case when p_outcome is null then null else p_outcome->'points' end,
      outcome_scored_with = case when p_outcome is null then null else p_outcome->>'scored_with' end
  where t.id = p_response_id;

  return query select 'completed'::text, p_ending_id, r.form_id;
end;
$function$;
revoke all on function public.complete_response_atomic(
  uuid, bigint, text, jsonb, text, text, boolean, text, text, timestamptz, boolean, text, text, jsonb, jsonb
) from public, anon, authenticated;
grant execute on function public.complete_response_atomic(
  uuid, bigint, text, jsonb, text, text, boolean, text, text, timestamptz, boolean, text, text, jsonb, jsonb
) to service_role;

-- ---------------------------------------------------------------------
-- 4. "Recalculate outcomes": one batch of rescored responses (up to
--    500) in one statement, so a batch lands whole or not at all. Only
--    the outcome changes: the ending shown and the answers stay, and
--    integrations aren't sent again. Service role only.
-- ---------------------------------------------------------------------
create function public.recalculate_outcomes(p_form_id uuid, p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 500 then
    raise exception 'recalculate_outcomes takes up to 500 rows';
  end if;
  update public.responses as r
  set outcome_key = x.key,
      outcome_points = x.points,
      outcome_scored_with = x.scored_with
  from jsonb_to_recordset(p_rows) as x(id uuid, key text, points jsonb, scored_with text)
  where r.id = x.id
    and r.form_id = p_form_id
    and r.status = 'completed'
    and r.outcome_points is not null;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke all on function public.recalculate_outcomes(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.recalculate_outcomes(uuid, jsonb) to service_role;

-- ---------------------------------------------------------------------
-- 5. report_source: each row carries its outcome, so a shared report
--    draws the same outcome chart as Analytics. Otherwise unchanged
--    from 135.
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.report_source(p_report_id uuid, p_filters jsonb DEFAULT '{}'::jsonb, p_offset integer DEFAULT 0, p_limit integer DEFAULT 1000)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_report public.reports;
  v_questions text[];
  v_allowed text[];
  v_from timestamptz;
  v_to timestamptz;
  v_filters jsonb := '{}'::jsonb;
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
    select r.id, r.completed_at,
           case when r.outcome_points is not null
                then jsonb_build_object('key', r.outcome_key) end as outcome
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
           -- An outcome quiz (P3 spec 56): {key} once scored (null key:
           -- no clear outcome); null otherwise.
           'outcome', m.outcome,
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
$function$;
