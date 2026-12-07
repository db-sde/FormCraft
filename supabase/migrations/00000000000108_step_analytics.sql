-- Formflow features, stage 1: per-step analytics.
--
-- Where people leave and how long each question takes, question by
-- question, split by device (haikuform-formflow-features, 03).
--
-- * The public form sends small batches of step events (ids and times,
--   never answers) to /api/responses/steps, which writes them here in one
--   call (record_step_events, service role only): one row per browser
--   session and one per question it saw. Kept 35 days.
-- * Every 15 minutes (pg_cron) roll_up_step_stats() turns yesterday and
--   today into daily rows per question and device, with 12 time buckets,
--   so medians can be read for any date range. Days are UTC. The daily
--   retention job rebuilds the last 34 days and prunes.
-- * Owners read the daily rows through step_question_totals,
--   step_form_totals and step_question_days (row-level security: members
--   who can see responses).
-- * A new Pro entitlement, step_timing: time per question, the device
--   split and the question detail. Drop-off per question stays Starter's
--   (advanced_analytics).

-- ---------------------------------------------------------------------------
-- 1. Raw sessions and visits (35 days)
-- ---------------------------------------------------------------------------

create table public.step_sessions (
  -- The browser's id for one visit, kept in sessionStorage.
  id uuid primary key,
  -- No foreign key to forms: one to forms and one to form_versions would
  -- make PostgREST see a second forms<->form_versions path and refuse
  -- every embed between them (PGRST201). Deleting a form deletes its
  -- versions, which deletes these rows.
  form_id uuid not null,
  form_version_id uuid not null references public.form_versions (id) on delete cascade,
  device text not null check (device in ('phone', 'tablet', 'computer')),
  -- All questions on one page: times are approximate.
  classic boolean not null default false,
  started_at timestamptz not null,
  first_answer_at timestamptz,
  ended_at timestamptz,
  last_question_id text,
  last_seen_at timestamptz not null
);
create index step_sessions_form_started on public.step_sessions (form_id, started_at);
create index step_sessions_started on public.step_sessions (started_at);

create table public.step_visits (
  session_id uuid not null references public.step_sessions (id) on delete cascade,
  question_id text not null check (length(question_id) between 1 and 64),
  answered boolean not null default false,
  -- Moved on from an optional question without answering.
  skipped boolean not null default false,
  -- Time on screen while the tab was visible, capped at 10 minutes.
  active_ms integer not null default 0 check (active_ms between 0 and 600000),
  primary key (session_id, question_id)
);

alter table public.step_sessions enable row level security;
alter table public.step_visits enable row level security;
revoke all on public.step_sessions from anon, authenticated;
revoke all on public.step_visits from anon, authenticated;
-- No one but the server reads these; the second-factor policy is here so
-- every table has it (tests/unit/mfa-policy-coverage.test.ts).
create policy "mfa: second factor when enrolled" on public.step_sessions as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.step_visits as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));

-- ---------------------------------------------------------------------------
-- 2. Daily stats (kept as long as the form's responses)
-- ---------------------------------------------------------------------------

create table public.question_daily_stats (
  -- No foreign key to forms (see step_sessions).
  form_id uuid not null,
  form_version_id uuid not null references public.form_versions (id) on delete cascade,
  question_id text not null,
  day date not null,
  device text not null check (device in ('phone', 'tablet', 'computer')),
  saw integer not null default 0,
  answered integer not null default 0,
  skipped integer not null default 0,
  left_here integer not null default 0,
  -- 0-5s, 5-10s, 10-15s, 15-20s, 20-30s, 30-40s, 40-50s, 50-60s,
  -- 60-75s, 75-90s, 90s-2m, 2m+ (step_time_edges).
  time_buckets integer[] not null,
  primary key (form_id, form_version_id, question_id, day, device)
);

create table public.form_daily_stats (
  -- No foreign key to forms (see step_sessions).
  form_id uuid not null,
  form_version_id uuid not null references public.form_versions (id) on delete cascade,
  day date not null,
  device text not null check (device in ('phone', 'tablet', 'computer')),
  views integer not null default 0,
  starts integer not null default 0,
  completions integer not null default 0,
  -- From the first answer to the ending (step_finish_edges).
  finish_buckets integer[] not null,
  primary key (form_id, form_version_id, day, device)
);

alter table public.question_daily_stats enable row level security;
alter table public.form_daily_stats enable row level security;
create policy "mfa: second factor when enrolled" on public.question_daily_stats as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.form_daily_stats as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "question_daily_stats: permitted members read" on public.question_daily_stats
  for select using (exists (
    select 1 from public.forms f
    where f.id = form_id and public.has_permission(f.workspace_id, 'view_responses')
  ));
create policy "form_daily_stats: permitted members read" on public.form_daily_stats
  for select using (exists (
    select 1 from public.forms f
    where f.id = form_id and public.has_permission(f.workspace_id, 'view_responses')
  ));
grant select on public.question_daily_stats to authenticated;
grant select on public.form_daily_stats to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Buckets (the same edges as src/domains/analytics/steps.ts)
-- ---------------------------------------------------------------------------

create function public.step_time_edges()
returns integer[]
language sql
immutable
set search_path = ''
as $$ select '{5000,10000,15000,20000,30000,40000,50000,60000,75000,90000,120000}'::integer[] $$;

create function public.step_finish_edges()
returns integer[]
language sql
immutable
set search_path = ''
as $$ select '{15000,30000,45000,60000,90000,120000,150000,180000,240000,300000,420000,600000,900000,1200000,1800000,2700000,3600000,5400000,7200000}'::integer[] $$;

-- Which bucket (1-based) a value falls in: below the first edge is 1,
-- at or past the last edge is the last bucket.
create function public.step_bucket(p_value bigint, p_edges integer[])
returns integer
language sql
immutable
set search_path = ''
as $$
  select coalesce(
    (select min(e.i)::integer from unnest(p_edges) with ordinality e(edge, i) where p_value < e.edge),
    cardinality(p_edges) + 1
  )
$$;

-- Counts per bucket, as an array of p_size.
create function public.step_histogram(p_buckets integer[], p_size integer)
returns integer[]
language sql
immutable
set search_path = ''
as $$
  select array(
    select (select count(*) from unnest(coalesce(p_buckets, '{}')) b where b = g)::integer
      from generate_series(1, p_size) g
     order by g
  )
$$;

-- Adds two bucket arrays element by element (for sum_int_arrays).
create function public.int_arrays_add(a integer[], b integer[])
returns integer[]
language sql
immutable
set search_path = ''
as $$
  select case
    when a is null then b
    when b is null then a
    else array(
      select coalesce(a[i], 0) + coalesce(b[i], 0)
        from generate_series(1, greatest(cardinality(a), cardinality(b))) i
       order by i
    )
  end
$$;

create aggregate public.sum_int_arrays(integer[]) (
  sfunc = public.int_arrays_add,
  stype = integer[]
);

-- ---------------------------------------------------------------------------
-- 4. Writing events (the server, after it has checked the form and ids)
-- ---------------------------------------------------------------------------

-- One batch from one session: [{kind, q, at, ms}], kind one of open,
-- view, answer, skip, end. False when the session id belongs to another
-- form or version (nothing is written).
create function public.record_step_events(
  p_session_id uuid,
  p_form_id uuid,
  p_version_id uuid,
  p_device text,
  p_classic boolean,
  p_started_at timestamptz,
  p_events jsonb
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  e jsonb;
  v_kind text;
  v_q text;
  v_at timestamptz;
  v_ms integer;
begin
  insert into public.step_sessions (id, form_id, form_version_id, device, classic, started_at, last_seen_at)
  values (p_session_id, p_form_id, p_version_id, p_device, p_classic, p_started_at, p_started_at)
  on conflict (id) do nothing;
  perform 1 from public.step_sessions
   where id = p_session_id and form_id = p_form_id and form_version_id = p_version_id
     for update;
  if not found then
    return false;
  end if;

  for e in
    select value from jsonb_array_elements(p_events) order by (value ->> 'at')::timestamptz
  loop
    v_kind := e ->> 'kind';
    v_q := e ->> 'q';
    v_at := (e ->> 'at')::timestamptz;
    v_ms := least(greatest(coalesce((e ->> 'ms')::integer, 0), 0), 600000);
    if v_kind = 'end' then
      update public.step_sessions
         set ended_at = coalesce(ended_at, v_at), last_seen_at = greatest(last_seen_at, v_at)
       where id = p_session_id;
    elsif v_kind = 'open' then
      update public.step_sessions
         set last_seen_at = greatest(last_seen_at, v_at)
       where id = p_session_id;
    elsif v_kind in ('view', 'answer', 'skip') and v_q is not null then
      insert into public.step_visits as v (session_id, question_id, answered, skipped, active_ms)
      values (p_session_id, v_q, v_kind = 'answer', v_kind = 'skip', v_ms)
      on conflict (session_id, question_id) do update set
        answered = v.answered or excluded.answered,
        skipped = v.skipped or excluded.skipped,
        active_ms = least(v.active_ms + excluded.active_ms, 600000);
      update public.step_sessions
         set last_question_id = case when v_at >= last_seen_at then v_q else last_question_id end,
             last_seen_at = greatest(last_seen_at, v_at),
             first_answer_at = case
               when v_kind = 'answer' then least(coalesce(first_answer_at, v_at), v_at)
               else first_answer_at
             end
       where id = p_session_id;
    end if;
  end loop;
  return true;
end;
$$;

revoke all on function public.record_step_events(uuid, uuid, uuid, text, boolean, timestamptz, jsonb)
  from public, anon, authenticated;
grant execute on function public.record_step_events(uuid, uuid, uuid, text, boolean, timestamptz, jsonb)
  to service_role;

-- ---------------------------------------------------------------------------
-- 5. The roll-up (every 15 minutes) and pruning (daily)
-- ---------------------------------------------------------------------------

-- Rebuilds the daily rows from p_from (UTC) on; by default yesterday and
-- today. A session belongs to the day it started. "Left here": the last
-- question it saw, no ending, and nothing for 30 minutes.
create function public.roll_up_step_stats(p_from date default null)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_from date := coalesce(p_from, (now() at time zone 'utc')::date - 1);
  v_start timestamptz := v_from::timestamp at time zone 'utc';
  v_idle timestamptz := now() - interval '30 minutes';
  v_rows integer;
begin
  delete from public.question_daily_stats where day >= v_from;
  delete from public.form_daily_stats where day >= v_from;

  insert into public.question_daily_stats
    (form_id, form_version_id, question_id, day, device, saw, answered, skipped, left_here, time_buckets)
  select s.form_id, s.form_version_id, v.question_id, (s.started_at at time zone 'utc')::date, s.device,
         count(*)::integer,
         count(*) filter (where v.answered)::integer,
         count(*) filter (where v.skipped and not v.answered)::integer,
         count(*) filter (where l.left_here)::integer,
         public.step_histogram(
           array_agg(public.step_bucket(v.active_ms, public.step_time_edges()))
             filter (where v.active_ms > 0 and (v.answered or v.skipped or l.left_here)),
           12)
    from public.step_sessions s
    join public.step_visits v on v.session_id = s.id
    cross join lateral (
      select s.ended_at is null
             and s.last_question_id = v.question_id
             and s.last_seen_at < v_idle as left_here
    ) l
   where s.started_at >= v_start
   group by 1, 2, 3, 4, 5;
  get diagnostics v_rows = row_count;

  insert into public.form_daily_stats
    (form_id, form_version_id, day, device, views, starts, completions, finish_buckets)
  select s.form_id, s.form_version_id, (s.started_at at time zone 'utc')::date, s.device,
         count(*)::integer,
         count(*) filter (where s.first_answer_at is not null)::integer,
         count(*) filter (where s.ended_at is not null)::integer,
         public.step_histogram(
           array_agg(public.step_bucket(
             (extract(epoch from (s.ended_at - s.first_answer_at)) * 1000)::bigint,
             public.step_finish_edges()))
             filter (where s.ended_at is not null and s.first_answer_at is not null),
           20)
    from public.step_sessions s
   where s.started_at >= v_start
   group by 1, 2, 3, 4;
  return v_rows;
end;
$$;

-- Raw sessions past 35 days; daily stats past the workspace's response
-- retention (Business auto-deletion), so they go with the responses.
create function public.prune_step_stats()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_rows integer;
begin
  delete from public.step_sessions where started_at < now() - interval '35 days';
  get diagnostics v_rows = row_count;
  delete from public.question_daily_stats q
   using public.forms f, public.workspaces w
   where f.id = q.form_id and w.id = f.workspace_id
     and w.response_retention_days is not null
     and q.day < (now() at time zone 'utc')::date - w.response_retention_days;
  delete from public.form_daily_stats d
   using public.forms f, public.workspaces w
   where f.id = d.form_id and w.id = f.workspace_id
     and w.response_retention_days is not null
     and d.day < (now() at time zone 'utc')::date - w.response_retention_days;
  return v_rows;
end;
$$;

revoke all on function public.roll_up_step_stats(date) from public, anon, authenticated;
grant execute on function public.roll_up_step_stats(date) to service_role;
revoke all on function public.prune_step_stats() from public, anon, authenticated;
grant execute on function public.prune_step_stats() to service_role;

-- Every 15 minutes. Pure SQL, so it needs no app URL or secret.
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.schedule('haikuform-step-stats', '*/15 * * * *',
      $j$select public.roll_up_step_stats()$j$);
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Reading (row-level security decides what a member sees)
-- ---------------------------------------------------------------------------

create function public.step_question_totals(
  p_form_id uuid, p_version_id uuid, p_from date, p_to date
)
returns table (
  question_id text, device text, saw integer, answered integer, skipped integer,
  left_here integer, time_buckets integer[]
)
language sql
stable
security invoker
set search_path = ''
as $$
  select q.question_id, q.device, sum(q.saw)::integer, sum(q.answered)::integer,
         sum(q.skipped)::integer, sum(q.left_here)::integer, public.sum_int_arrays(q.time_buckets)
    from public.question_daily_stats q
   where q.form_id = p_form_id and q.form_version_id = p_version_id
     and q.day between p_from and p_to
   group by q.question_id, q.device
$$;

create function public.step_form_totals(
  p_form_id uuid, p_version_id uuid, p_from date, p_to date
)
returns table (
  device text, views integer, starts integer, completions integer, finish_buckets integer[]
)
language sql
stable
security invoker
set search_path = ''
as $$
  select d.device, sum(d.views)::integer, sum(d.starts)::integer, sum(d.completions)::integer,
         public.sum_int_arrays(d.finish_buckets)
    from public.form_daily_stats d
   where d.form_id = p_form_id and d.form_version_id = p_version_id
     and d.day between p_from and p_to
   group by d.device
$$;

create function public.step_question_days(
  p_form_id uuid, p_version_id uuid, p_question_id text, p_from date, p_to date,
  p_devices text[]
)
returns table (day date, saw integer, left_here integer)
language sql
stable
security invoker
set search_path = ''
as $$
  select q.day, sum(q.saw)::integer, sum(q.left_here)::integer
    from public.question_daily_stats q
   where q.form_id = p_form_id and q.form_version_id = p_version_id
     and q.question_id = p_question_id and q.device = any(p_devices)
     and q.day between p_from and p_to
   group by q.day
   order by q.day
$$;

revoke all on function public.step_question_totals(uuid, uuid, date, date) from public, anon;
revoke all on function public.step_form_totals(uuid, uuid, date, date) from public, anon;
revoke all on function public.step_question_days(uuid, uuid, text, date, date, text[]) from public, anon;
grant execute on function public.step_question_totals(uuid, uuid, date, date) to authenticated;
grant execute on function public.step_form_totals(uuid, uuid, date, date) to authenticated;
grant execute on function public.step_question_days(uuid, uuid, text, date, date, text[]) to authenticated;

-- ---------------------------------------------------------------------------
-- 7. Plans: step_timing on Pro and up (scripts/plan-sql.ts)
-- ---------------------------------------------------------------------------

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
    ('api_requests_per_day', 'limit'), ('api_keys', 'limit'), ('popup_embeds', 'feature'),
    ('multilingual', 'feature'), ('scheduling', 'feature'), ('slack', 'feature'),
    ('payments', 'feature'), ('api_access', 'feature'), ('remove_branding', 'feature'),
    ('custom_fonts', 'feature'), ('custom_seo', 'feature'), ('email_templates', 'feature'),
    ('confirmation_emails', 'feature'), ('tracking_pixels', 'feature'), ('calendar_sync', 'feature'),
    ('business_apps', 'feature'), ('partial_responses', 'feature'), ('advanced_analytics', 'feature'),
    ('pdf_documents', 'feature'), ('ai_form_tools', 'feature'), ('folders', 'feature'),
    ('advanced_pixels', 'feature'), ('team_hosts', 'feature'), ('crm', 'feature'),
    ('ai_insights', 'feature'), ('advanced_reports', 'feature'), ('step_timing', 'feature'),
    ('response_workflow', 'feature'), ('submission_editing', 'feature'), ('team_notifications', 'feature'),
    ('block_library', 'feature'), ('advanced_logic', 'feature'), ('data_lookups', 'feature'),
    ('dynamic_themes', 'feature'), ('embed_controls', 'feature'), ('ab_testing', 'feature'),
    ('email_otp', 'feature'), ('multiple_workspaces', 'feature'), ('granular_permissions', 'feature'),
    ('audit_log', 'feature'), ('auto_deletion', 'feature'), ('sso', 'feature'),
    ('scim', 'feature')
  ) e(key, kind);
$$;

insert into public.plans (id, name, sort_order, entitlements, monthly_usd, annual_usd, monthly_inr, annual_inr, is_public, tagline)
values
  ('free', 'Free', 0, '{"responses_per_month":5000,"members":1,"upload_mb":10,"storage_mb":1000,"custom_domains":0,"ai_credits_per_month":0,"emails_per_month":500,"address_lookups_per_month":0,"recording_seconds":60,"booking_types":1,"api_requests_per_minute":60,"api_burst":100,"api_requests_per_day":5000,"api_keys":2,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":false,"custom_fonts":false,"custom_seo":false,"email_templates":false,"confirmation_emails":false,"tracking_pixels":false,"calendar_sync":false,"business_apps":false,"partial_responses":false,"advanced_analytics":false,"pdf_documents":false,"ai_form_tools":false,"folders":false,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"response_workflow":false,"submission_editing":false,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ab_testing":false,"email_otp":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"auto_deletion":false,"sso":false,"scim":false}'::jsonb, 0, 0, 0, 0, true, 'Individuals, students, testing'),
  ('starter', 'Starter', 1, '{"responses_per_month":10000,"members":3,"upload_mb":50,"storage_mb":10000,"custom_domains":1,"ai_credits_per_month":100,"emails_per_month":2000,"address_lookups_per_month":500,"recording_seconds":180,"booking_types":null,"api_requests_per_minute":150,"api_burst":1000,"api_requests_per_day":50000,"api_keys":5,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"response_workflow":false,"submission_editing":false,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ab_testing":false,"email_otp":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"auto_deletion":false,"sso":false,"scim":false}'::jsonb, 19, 15, 1599, 1299, true, 'Creators, freelancers, small businesses'),
  ('pro', 'Pro', 2, '{"responses_per_month":25000,"members":10,"upload_mb":100,"storage_mb":50000,"custom_domains":3,"ai_credits_per_month":1000,"emails_per_month":10000,"address_lookups_per_month":2000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":300,"api_burst":10000,"api_requests_per_day":250000,"api_keys":25,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"response_workflow":true,"submission_editing":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ab_testing":true,"email_otp":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":false,"auto_deletion":false,"sso":false,"scim":false}'::jsonb, 49, 39, 4199, 3299, true, 'Growing teams, marketers, agencies'),
  ('business', 'Business', 3, '{"responses_per_month":50000,"members":null,"upload_mb":100,"storage_mb":200000,"custom_domains":null,"ai_credits_per_month":2000,"emails_per_month":25000,"address_lookups_per_month":2500,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"response_workflow":true,"submission_editing":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ab_testing":true,"email_otp":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"auto_deletion":true,"sso":true,"scim":true}'::jsonb, 89, 69, 7599, 5899, true, 'Larger teams, IT-managed companies'),
  ('enterprise', 'Enterprise', 4, '{"responses_per_month":null,"members":null,"upload_mb":100,"storage_mb":null,"custom_domains":null,"ai_credits_per_month":5000,"emails_per_month":100000,"address_lookups_per_month":10000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"response_workflow":true,"submission_editing":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ab_testing":true,"email_otp":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"auto_deletion":true,"sso":true,"scim":true}'::jsonb, null, null, null, null, false, null)
on conflict (id) do update set
  -- Only the new key: anything changed in Super Admin since stays.
  entitlements = public.plans.entitlements
    || jsonb_build_object('step_timing', excluded.entitlements -> 'step_timing');
