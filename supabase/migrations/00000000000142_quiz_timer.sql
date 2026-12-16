-- P3 spec 49: quiz timer.
--
-- 1. Plans: `quiz_timer` on Starter and up, `quiz_extra_time_links` on
--    Pro and up (scripts/plan-sql.ts).
-- 2. responses.time_taken_ms and timed_out.
-- 3. quiz_extra_time_links: a link that gives a named person extra time.
-- 4. quiz_attempts: the server's clock for a timed response. The answers
--    stay where every response keeps them (public.answers); the attempt
--    holds when it started, its deadlines and who submitted.
-- 5. Functions for start, a question shown, "Continue here", saving,
--    submitting and the once-a-minute job (service role only).
-- 6. The job (pg_cron, /api/cron/quiz).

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
    ('quiz_timer', 'feature'), ('quiz_extra_time_links', 'feature'), ('consent_certificates', 'feature'),
    ('custom_code', 'feature'), ('multiple_workspaces', 'feature'), ('granular_permissions', 'feature'),
    ('audit_log', 'feature'), ('security_controls', 'feature'), ('auto_deletion', 'feature'),
    ('sso', 'feature'), ('scim', 'feature'), ('client_workspaces', 'feature'),
    ('white_label', 'feature')
  ) e(key, kind);
$$;

insert into public.plans (id, name, sort_order, entitlements, monthly_usd, annual_usd, monthly_inr, annual_inr, is_public, tagline)
values
  ('free', 'Free', 0, '{"responses_per_month":5000,"members":1,"upload_mb":10,"storage_mb":1000,"custom_domains":0,"ai_credits_per_month":0,"emails_per_month":500,"address_lookups_per_month":0,"recording_seconds":60,"booking_types":1,"api_requests_per_minute":60,"api_burst":100,"api_requests_per_day":5000,"api_keys":2,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":false,"custom_fonts":false,"custom_seo":false,"email_templates":false,"confirmation_emails":false,"tracking_pixels":false,"calendar_sync":false,"business_apps":false,"partial_responses":false,"advanced_analytics":false,"pdf_documents":false,"ai_form_tools":false,"folders":false,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":false,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"shared_reports":false,"country_rules":false,"exit_intent":false,"quiz_timer":false,"quiz_extra_time_links":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 0, 0, 0, 0, true, 'Individuals, students, testing'),
  ('starter', 'Starter', 1, '{"responses_per_month":10000,"members":3,"upload_mb":50,"storage_mb":10000,"custom_domains":1,"ai_credits_per_month":100,"emails_per_month":2000,"address_lookups_per_month":250,"recording_seconds":180,"booking_types":null,"api_requests_per_minute":150,"api_burst":1000,"api_requests_per_day":50000,"api_keys":5,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":true,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"shared_reports":false,"country_rules":false,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 19, 15, 1599, 1299, true, 'Creators, freelancers, small businesses'),
  ('pro', 'Pro', 2, '{"responses_per_month":25000,"members":10,"upload_mb":100,"storage_mb":50000,"custom_domains":3,"ai_credits_per_month":1000,"emails_per_month":10000,"address_lookups_per_month":500,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":300,"api_burst":10000,"api_requests_per_day":250000,"api_keys":25,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"consent_certificates":false,"custom_code":false,"multiple_workspaces":true,"granular_permissions":true,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 49, 39, 4199, 3299, true, 'Growing teams, marketers, agencies'),
  ('business', 'Business', 3, '{"responses_per_month":50000,"members":null,"upload_mb":100,"storage_mb":200000,"custom_domains":null,"ai_credits_per_month":2000,"emails_per_month":25000,"address_lookups_per_month":750,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, 89, 69, 7599, 5899, true, 'Larger teams, IT-managed companies'),
  ('agency', 'Agency', 4, '{"responses_per_month":150000,"members":null,"upload_mb":100,"storage_mb":500000,"custom_domains":null,"ai_credits_per_month":4000,"emails_per_month":60000,"address_lookups_per_month":1000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":10,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":true,"white_label":true}'::jsonb, 149, 119, 12499, 9999, true, 'Agencies running forms for clients'),
  ('enterprise', 'Enterprise', 5, '{"responses_per_month":null,"members":null,"upload_mb":100,"storage_mb":null,"custom_domains":null,"ai_credits_per_month":5000,"emails_per_month":100000,"address_lookups_per_month":10000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, null, null, null, null, false, null)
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
-- 2. Responses: how long it took and whether the time ran out.
-- ---------------------------------------------------------------------
alter table public.responses
  add column time_taken_ms integer check (time_taken_ms is null or time_taken_ms >= 0),
  add column timed_out boolean not null default false;

-- ---------------------------------------------------------------------
-- 3. Extra-time links (Pro): a link for a named person, one attempt.
--    Only the SHA-256 of its token is kept.
-- ---------------------------------------------------------------------
create table public.quiz_extra_time_links (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  form_id uuid not null references public.forms (id) on delete cascade,
  label text not null check (char_length(btrim(label)) between 1 and 80),
  factor numeric(3,2) not null check (factor in (1.25, 1.5, 2)),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  used_at timestamptz,
  response_id uuid references public.responses (id) on delete set null,
  revoked_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index quiz_extra_time_links_form on public.quiz_extra_time_links (form_id, created_at desc);

-- Up to 200 a form.
create function private.extra_time_links_per_form_limit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('extra-time-links:' || new.form_id::text, 0));
  if (select count(*) from public.quiz_extra_time_links l where l.form_id = new.form_id) >= 200 then
    raise exception 'A form can have up to 200 extra-time links.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function private.extra_time_links_per_form_limit() from public, anon, authenticated;
create trigger extra_time_links_per_form_limit
  before insert on public.quiz_extra_time_links
  for each row execute function private.extra_time_links_per_form_limit();

alter table public.quiz_extra_time_links enable row level security;
create policy "mfa: second factor when enrolled" on public.quiz_extra_time_links as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "quiz_extra_time_links: response viewers read" on public.quiz_extra_time_links
  for select to authenticated using (public.has_permission(workspace_id, 'view_responses'));
revoke all on public.quiz_extra_time_links from anon, authenticated;
-- Never the token hash.
grant select (
  id, workspace_id, form_id, label, factor, used_at, response_id, revoked_at, created_by, created_at
) on public.quiz_extra_time_links to authenticated;
grant all on public.quiz_extra_time_links to service_role;

-- ---------------------------------------------------------------------
-- 4. Attempts: one a timed response, kept by the database's clock.
--    limits (src/domains/quiz/timer.ts TimerLimits) is copied when the
--    quiz starts, so a later change to the form never moves it.
--    question_started: when each question was first shown (a timed one's
--    clock starts then), as
--    {"<question id>": "<timestamptz>"}.
-- ---------------------------------------------------------------------
create table public.quiz_attempts (
  response_id uuid primary key references public.responses (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  form_id uuid not null references public.forms (id) on delete cascade,
  started_at timestamptz not null default now(),
  deadline_at timestamptz,
  extra_factor numeric(3,2) not null default 1 check (extra_factor between 1 and 2),
  extra_source text check (extra_source in ('checkbox', 'link')),
  extra_link_id uuid references public.quiz_extra_time_links (id) on delete set null,
  limits jsonb not null check (jsonb_typeof(limits) = 'object'),
  question_started jsonb not null default '{}'::jsonb check (jsonb_typeof(question_started) = 'object'),
  current_question_id text check (char_length(current_question_id) <= 64),
  timed_out_questions text[] not null default '{}',
  tab_id text check (tab_id ~ '^[A-Za-z0-9_-]{8,64}$'),
  status text not null default 'running' check (status in ('running', 'submitted')),
  finalized_by text check (finalized_by in ('respondent', 'auto_browser', 'auto_server')),
  finalizing_at timestamptz,
  finished_at timestamptz,
  check ((extra_source is null) = (extra_factor = 1)),
  check ((status = 'submitted') = (finalized_by is not null))
);
create index quiz_attempts_due on public.quiz_attempts (deadline_at) where status = 'running';
create index quiz_attempts_form on public.quiz_attempts (form_id);

alter table public.quiz_attempts enable row level security;
create policy "mfa: second factor when enrolled" on public.quiz_attempts as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "quiz_attempts: response viewers read" on public.quiz_attempts
  for select to authenticated using (public.has_permission(workspace_id, 'view_responses'));
revoke all on public.quiz_attempts from anon, authenticated;
grant select (
  response_id, workspace_id, form_id, started_at, deadline_at, extra_factor, extra_source,
  extra_link_id, question_started, timed_out_questions, status, finalized_by, finished_at
) on public.quiz_attempts to authenticated;
grant all on public.quiz_attempts to service_role;

-- ---------------------------------------------------------------------
-- 5. The clock. Every function locks the attempt and reads now().
-- ---------------------------------------------------------------------
create function private.epoch_ms(p_at timestamptz)
returns bigint
language sql
immutable
set search_path = ''
as $$ select (extract(epoch from p_at) * 1000)::bigint $$;
revoke all on function private.epoch_ms(timestamptz) from public, anon, authenticated;

-- When a timed question's own time ends (null: untimed or not shown yet).
create function private.quiz_question_deadline(a public.quiz_attempts, p_question text)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select case
    when a.limits -> 'questions' ? p_question and a.question_started ? p_question then
      (a.question_started ->> p_question)::timestamptz
        + make_interval(secs => (a.limits -> 'questions' ->> p_question)::numeric / 1000 * a.extra_factor)
  end
$$;
revoke all on function private.quiz_question_deadline(public.quiz_attempts, text) from public, anon, authenticated;

create function private.quiz_grace(a public.quiz_attempts)
returns interval
language sql
stable
set search_path = ''
as $$ select make_interval(secs => coalesce((a.limits ->> 'grace_ms')::numeric, 0) / 1000) $$;
revoke all on function private.quiz_grace(public.quiz_attempts) from public, anon, authenticated;

-- What the browser needs: times in epoch ms by the server's clock.
create function private.quiz_state(a public.quiz_attempts, p_outcome text, p_tab text)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'outcome', p_outcome,
    'status', a.status,
    'server_now', private.epoch_ms(now()),
    'started_at', private.epoch_ms(a.started_at),
    'deadline', case when a.deadline_at is null then null else private.epoch_ms(a.deadline_at) end,
    'factor', a.extra_factor,
    'extra', a.extra_source,
    'question', case
      when private.quiz_question_deadline(a, a.current_question_id) is null then null
      else jsonb_build_object(
        'id', a.current_question_id,
        'deadline', private.epoch_ms(private.quiz_question_deadline(a, a.current_question_id)))
    end,
    'timed_out', to_jsonb(a.timed_out_questions),
    'elsewhere', a.tab_id is distinct from p_tab,
    'on_question_end', coalesce(a.limits ->> 'on_question_end', 'next'),
    'grace_ms', coalesce((a.limits ->> 'grace_ms')::bigint, 0)
  )
$$;
revoke all on function private.quiz_state(public.quiz_attempts, text, text) from public, anon, authenticated;

-- Start quiz. Pressed again (a refresh), the same attempt comes back
-- with the same deadline. p_factor and p_source are the server's own
-- choice (the form's extra-time setting), never the browser's; a link's
-- factor is the link's, and the link is used once.
create function public.quiz_start(
  p_response_id uuid,
  p_limits jsonb,
  p_factor numeric,
  p_source text,
  p_link_hash text,
  p_tab text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.responses;
  a public.quiz_attempts;
  v_link public.quiz_extra_time_links;
  v_factor numeric := 1;
  v_source text := null;
  v_workspace uuid;
begin
  select * into r from public.responses where id = p_response_id for update;
  if not found then
    return jsonb_build_object('outcome', 'not_found');
  end if;
  select * into a from public.quiz_attempts where response_id = p_response_id for update;
  if found then
    return private.quiz_state(a, 'running', p_tab);
  end if;
  if r.status = 'completed' then
    return jsonb_build_object('outcome', 'submitted');
  end if;
  select f.workspace_id into v_workspace from public.forms f where f.id = r.form_id;

  if p_link_hash is not null then
    update public.quiz_extra_time_links l
    set used_at = now(), response_id = p_response_id
    where l.token_hash = p_link_hash and l.form_id = r.form_id
      and l.used_at is null and l.revoked_at is null
    returning * into v_link;
    if not found then
      return jsonb_build_object('outcome', 'link_used');
    end if;
    v_factor := v_link.factor;
    v_source := 'link';
  elsif p_source = 'checkbox' and p_factor > 1 then
    v_factor := least(p_factor, 2);
    v_source := 'checkbox';
  end if;

  insert into public.quiz_attempts (
    response_id, workspace_id, form_id, started_at, deadline_at, extra_factor, extra_source,
    extra_link_id, limits, tab_id
  ) values (
    p_response_id, v_workspace, r.form_id, now(),
    case when p_limits ->> 'quiz_ms' is null then null
      else now() + make_interval(secs => (p_limits ->> 'quiz_ms')::numeric / 1000 * v_factor) end,
    v_factor, v_source, v_link.id, p_limits, p_tab
  )
  returning * into a;
  return private.quiz_state(a, 'started', p_tab);
end;
$$;

-- A question shown. Its own clock starts the first time only, so a
-- refresh returns it with the time it has left. p_timed_out: the
-- question the browser left at zero, believed only when its time is up.
create function public.quiz_enter(
  p_response_id uuid,
  p_question_id text,
  p_tab text,
  p_timed_out text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.quiz_attempts;
begin
  select * into a from public.quiz_attempts where response_id = p_response_id for update;
  if not found then
    return jsonb_build_object('outcome', 'not_started');
  end if;
  if a.status <> 'running' then
    return private.quiz_state(a, 'submitted', p_tab);
  end if;
  if a.tab_id is distinct from p_tab then
    return private.quiz_state(a, 'elsewhere', p_tab);
  end if;
  if p_timed_out is not null
     and not p_timed_out = any (a.timed_out_questions)
     and now() >= private.quiz_question_deadline(a, p_timed_out) - interval '2 seconds' then
    a.timed_out_questions := a.timed_out_questions || p_timed_out;
  end if;
  -- Every question's first showing: a timed one's clock starts, and
  -- the time spent on each (quiz analytics) and when a timed one was
  -- left both read it. Bounded, as a form is.
  if char_length(p_question_id) between 1 and 64
     and not a.question_started ? p_question_id
     and (select count(*) from jsonb_object_keys(a.question_started)) < 1000 then
    a.question_started := a.question_started || jsonb_build_object(p_question_id, now());
  end if;
  a.current_question_id := left(p_question_id, 64);
  update public.quiz_attempts t
  set question_started = a.question_started,
      timed_out_questions = a.timed_out_questions,
      current_question_id = a.current_question_id
  where t.response_id = p_response_id;
  return private.quiz_state(a, 'running', p_tab);
end;
$$;

-- "Continue here": this window takes the attempt; the other one stops.
create function public.quiz_claim(p_response_id uuid, p_tab text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.quiz_attempts;
begin
  select * into a from public.quiz_attempts where response_id = p_response_id for update;
  if not found then
    return jsonb_build_object('outcome', 'not_started');
  end if;
  if a.status = 'running' then
    update public.quiz_attempts t set tab_id = p_tab where t.response_id = p_response_id
    returning * into a;
  end if;
  return private.quiz_state(a, case when a.status = 'running' then 'running' else 'submitted' end, p_tab);
end;
$$;

-- An answer save on a timed response: refused once the quiz's time (or
-- a changed answer's own time) is over, grace included; then the same
-- write as save_response_progress, except that a timed quiz always
-- keeps its answers (the server submits them if the browser can't).
create function public.save_timed_progress(
  p_response_id uuid,
  p_revision bigint,
  p_last_question_id text,
  p_answers jsonb,
  p_has_answer boolean,
  p_tab text
)
returns table (outcome text, status public.response_status, client_revision bigint, question_id text)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  a public.quiz_attempts;
  r public.responses;
  v_q text;
  v_deadline timestamptz;
  v_given jsonb;
  v_stored jsonb;
  v_empty constant jsonb[] := array['""'::jsonb, '{}'::jsonb, '[]'::jsonb, 'null'::jsonb];
begin
  select * into r from public.responses where id = p_response_id for update;
  if not found then
    return query select 'not_found'::text, null::public.response_status, null::bigint, null::text;
    return;
  end if;
  if r.status = 'completed' then
    return query select 'completed'::text, r.status, r.client_revision, null::text;
    return;
  end if;
  select * into a from public.quiz_attempts where response_id = p_response_id for update;
  if not found or a.status <> 'running' then
    return query select 'not_started'::text, r.status, r.client_revision, null::text;
    return;
  end if;

  if a.deadline_at is not null and now() > a.deadline_at + private.quiz_grace(a) then
    return query select 'quiz_over'::text, r.status, r.client_revision, null::text;
    return;
  end if;
  for v_q in select jsonb_object_keys(a.limits -> 'questions') loop
    v_given := p_answers -> v_q;
    if v_given = any (v_empty) then v_given := null; end if;
    v_deadline := private.quiz_question_deadline(a, v_q);
    if v_deadline is null then
      -- Answered before it was shown to the server: its clock starts now.
      if v_given is not null then
        a.question_started := a.question_started || jsonb_build_object(v_q, now());
      end if;
      continue;
    end if;
    if now() > v_deadline + private.quiz_grace(a) then
      select an.value into v_stored from public.answers an
      where an.response_id = p_response_id and an.question_id = v_q;
      if v_given is distinct from v_stored then
        return query select 'question_over'::text, r.status, r.client_revision, v_q;
        return;
      end if;
    end if;
  end loop;
  if a.tab_id is distinct from p_tab then
    return query select 'moved'::text, r.status, r.client_revision, null::text;
    return;
  end if;
  if r.client_revision >= p_revision then
    return query select 'stale'::text, r.status, r.client_revision, null::text;
    return;
  end if;

  update public.quiz_attempts t set question_started = a.question_started
  where t.response_id = p_response_id;
  update public.responses as t
  set status = case when p_has_answer then 'partial'::public.response_status else t.status end,
      client_revision = p_revision,
      last_question_id = p_last_question_id,
      last_active_at = now()
  where t.id = p_response_id
  returning t.status, t.client_revision into r.status, r.client_revision;
  delete from public.answers an
  where an.response_id = p_response_id
    and an.question_id in (select e.key from jsonb_each(p_answers) as e where e.value = any (v_empty));
  insert into public.answers (response_id, question_id, value, updated_at)
  select p_response_id, e.key, e.value, now()
  from jsonb_each(p_answers) as e
  where not e.value = any (v_empty)
  on conflict (response_id, question_id)
  do update set value = excluded.value, updated_at = excluded.updated_at;
  return query select 'ok'::text, r.status, r.client_revision, null::text;
end;
$$;

-- At submit: which answers still count. Questions whose time is over
-- keep what the server had; once the quiz's time is over, only what the
-- server had counts. Also says which questions ran out (their time ended
-- before the next one was shown, or before now for the one on screen),
-- which may be left blank, and whether time is up (p_auto: the browser
-- says it submits at zero; believed only when it is).
create function public.quiz_submit_view(p_response_id uuid, p_auto boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.quiz_attempts;
  v_q text;
  v_deadline timestamptz;
  v_over text[] := array[]::text[];
  v_ran_out text[] := array[]::text[];
  v_quiz_over boolean;
  v_quiz_up boolean;
  v_question_up boolean := false;
  v_left timestamptz;
begin
  select * into a from public.quiz_attempts where response_id = p_response_id for update;
  if not found then
    return jsonb_build_object('outcome', 'not_started');
  end if;
  v_quiz_over := a.deadline_at is not null and now() > a.deadline_at + private.quiz_grace(a);
  v_quiz_up := a.deadline_at is not null and now() >= a.deadline_at - interval '2 seconds';
  for v_q in select jsonb_object_keys(a.limits -> 'questions') loop
    v_deadline := private.quiz_question_deadline(a, v_q);
    continue when v_deadline is null;
    if now() > v_deadline + private.quiz_grace(a) then v_over := v_over || v_q; end if;
    -- When they left it: the next question shown after it, or now.
    select coalesce(min(e.value::timestamptz), now()) into v_left
    from jsonb_each_text(a.question_started) e
    where e.value::timestamptz > (a.question_started ->> v_q)::timestamptz;
    if v_left >= v_deadline - interval '2 seconds' then
      v_ran_out := v_ran_out || v_q;
      if v_q = a.current_question_id then v_question_up := true; end if;
    end if;
  end loop;
  return jsonb_build_object(
    'outcome', a.status,
    'quiz_over', v_quiz_over,
    -- At zero on the question on screen, the browser submits ("Submit
    -- the quiz now", or the last question): what they have counts.
    'time_up', v_quiz_up or (p_auto and v_question_up),
    'over', to_jsonb(v_over),
    'ran_out', to_jsonb(v_ran_out || a.timed_out_questions),
    'stored', coalesce((
      select jsonb_object_agg(an.question_id, an.value) from public.answers an
      where an.response_id = p_response_id
    ), '{}'::jsonb)
  );
end;
$$;

-- After the response completed: who submitted, how long it took (never
-- more than the limit) and which questions ran out.
create function public.quiz_finish(p_response_id uuid, p_by text, p_ran_out text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.quiz_attempts;
  v_taken bigint;
begin
  select * into a from public.quiz_attempts where response_id = p_response_id for update;
  if not found or a.status = 'submitted' then
    return;
  end if;
  v_taken := private.epoch_ms(now()) - private.epoch_ms(a.started_at);
  if a.deadline_at is not null then
    v_taken := least(v_taken, private.epoch_ms(a.deadline_at) - private.epoch_ms(a.started_at));
  end if;
  update public.quiz_attempts t
  set status = 'submitted',
      finalized_by = p_by,
      finished_at = now(),
      finalizing_at = null,
      timed_out_questions = (
        select coalesce(array_agg(distinct q), '{}') from unnest(t.timed_out_questions || coalesce(p_ran_out, '{}')) q
      )
  where t.response_id = p_response_id;
  update public.responses t
  set time_taken_ms = greatest(v_taken, 0)::integer,
      timed_out = p_by <> 'respondent'
  where t.id = p_response_id;
end;
$$;

-- For the once-a-minute job: attempts whose time (and grace) is over,
-- each taken by one run only (a run that dies frees them in 5 minutes).
create function public.quiz_due_attempts(p_limit integer default 500)
returns table (response_id uuid)
language sql
security definer
set search_path = ''
as $$
  update public.quiz_attempts t
  set finalizing_at = now()
  where t.response_id in (
    select d.response_id from public.quiz_attempts d
    where d.status = 'running'
      and d.deadline_at is not null
      and d.deadline_at + private.quiz_grace(d) < now()
      and (d.finalizing_at is null or d.finalizing_at < now() - interval '5 minutes')
    order by d.deadline_at
    limit least(greatest(p_limit, 1), 500)
    for update skip locked
  )
  returning t.response_id
$$;

revoke all on function public.quiz_start(uuid, jsonb, numeric, text, text, text) from public, anon, authenticated;
revoke all on function public.quiz_enter(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.quiz_claim(uuid, text) from public, anon, authenticated;
revoke all on function public.save_timed_progress(uuid, bigint, text, jsonb, boolean, text) from public, anon, authenticated;
revoke all on function public.quiz_submit_view(uuid, boolean) from public, anon, authenticated;
revoke all on function public.quiz_finish(uuid, text, text[]) from public, anon, authenticated;
revoke all on function public.quiz_due_attempts(integer) from public, anon, authenticated;
grant execute on function public.quiz_start(uuid, jsonb, numeric, text, text, text) to service_role;
grant execute on function public.quiz_enter(uuid, text, text, text) to service_role;
grant execute on function public.quiz_claim(uuid, text) to service_role;
grant execute on function public.save_timed_progress(uuid, bigint, text, jsonb, boolean, text) to service_role;
grant execute on function public.quiz_submit_view(uuid, boolean) to service_role;
grant execute on function public.quiz_finish(uuid, text, text[]) to service_role;
grant execute on function public.quiz_due_attempts(integer) to service_role;

-- A timed quiz that started before the form's close date still finishes:
-- complete_response_atomic as in migration 138, plus that exception.
create or replace function public.complete_response_atomic(p_response_id uuid, p_revision bigint, p_last_question_id text, p_answers jsonb, p_ending_id text, p_idempotency_key text, p_spam boolean DEFAULT false, p_repeat_kind text DEFAULT NULL::text, p_repeat_fingerprint text DEFAULT NULL::text, p_repeat_since timestamp with time zone DEFAULT NULL::timestamp with time zone, p_repeat_count_partial boolean DEFAULT false, p_repeat_masked text DEFAULT NULL::text, p_repeat_method text DEFAULT NULL::text, p_certificate jsonb DEFAULT NULL::jsonb)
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
      spam_suspected = p_spam
  where t.id = p_response_id;

  return query select 'completed'::text, p_ending_id, r.form_id;
end;
$function$;

-- ---------------------------------------------------------------------
-- 6. Once a minute: submit attempts whose browser never did.
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.schedule('haikuform-quiz-timer', '* * * * *',
      $j$select public.call_cron_endpoint('/api/cron/quiz')$j$);
  end if;
end;
$$;
