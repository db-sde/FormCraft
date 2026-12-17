-- P3 spec 42: recurring surveys.
--
-- A schedule sends a form to a contact list every week, month or
-- quarter. Each run is a wave: a survey_sends row (spec 40) with
-- schedule_id and wave_no, sent exactly like a one-off send. Per-wave
-- numbers and the trend question's value are kept in survey_wave_stats.
--
-- Also fixes spec 40's worker query: sends that are done reminding are
-- no longer read every minute (`reminders_until`).

-- 1. Schedules.
create table public.survey_schedules (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  form_id uuid not null references public.forms(id) on delete cascade,
  -- No action, as for sends: a list a schedule uses can't be deleted on
  -- its own, and deleting the workspace still works.
  list_id uuid references public.contact_lists(id),
  name text not null check (char_length(name) between 1 and 80),
  -- { every: week|month|quarter, weekday?, day?, nth?, time } (minutes).
  rule jsonb not null,
  time_zone text not null check (char_length(time_zone) between 1 and 64),
  starts_on date not null,
  ends_on date,
  max_waves int check (max_waves between 2 and 52),
  skip_recent_days int check (skip_recent_days between 7 and 365),
  -- Null: each wave's links close when the next wave starts.
  link_days int check (link_days in (7, 14, 30)),
  email jsonb not null default '{}',
  first_question_in_email boolean not null default false,
  trend_question_id text check (char_length(trend_question_id) <= 100),
  -- How the trend question is summed up: NPS (0 to 10), an average, or
  -- each option's share.
  trend_kind text check (trend_kind in ('nps', 'average', 'choice')),
  status text not null default 'draft'
    check (status in ('draft', 'active', 'paused', 'ended')),
  paused_reason text check (char_length(paused_reason) <= 300),
  -- "Missed: our scheduler was down on 5 Jan."
  missed_note text check (char_length(missed_note) <= 300),
  next_run_at timestamptz,
  waves_sent int not null default 0,
  locked_until timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index survey_schedules_due on public.survey_schedules (next_run_at)
  where status = 'active';
create index survey_schedules_form on public.survey_schedules (form_id, created_at desc);

-- 2. Waves are sends.
alter table public.survey_sends
  -- When the send's links stop working (a wave's close when the next
  -- starts, or after the schedule's days).
  add column links_close_at timestamptz,
  -- Until when the worker looks for reminders to send.
  add column reminders_until timestamptz,
  add constraint survey_sends_schedule_fk foreign key (schedule_id)
    references public.survey_schedules(id) on delete set null,
  add constraint survey_sends_wave_unique unique (schedule_id, wave_no);
create index survey_sends_reminders on public.survey_sends (reminders_until)
  where status = 'sent';
update public.survey_sends
   set reminders_until = finished_at + interval '31 days'
 where status = 'sent' and reminders_until is null;

-- 3. Per-wave numbers, refreshed as recipients change.
create table public.survey_wave_stats (
  send_id uuid primary key references public.survey_sends(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  sent int not null default 0,
  skipped int not null default 0,
  responses int not null default 0,
  promoters int not null default 0,
  passives int not null default 0,
  detractors int not null default 0,
  -- NPS (whole number, -100 to 100), an average, or null for a choice.
  trend_value numeric,
  -- Completed responses that answered the trend question.
  trend_n int not null default 0,
  -- A choice question's answers by option.
  breakdown jsonb,
  updated_at timestamptz not null default now()
);

create or replace function public.survey_wave_refresh(p_send_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws uuid;
  v_q text;
  v_kind text;
  v_sent int;
  v_skipped int;
  v_responses int;
  v_p int := 0;
  v_pa int := 0;
  v_d int := 0;
  v_n int := 0;
  v_avg numeric;
  v_breakdown jsonb;
  v_value numeric;
begin
  select s.workspace_id, sch.trend_question_id, sch.trend_kind
    into v_ws, v_q, v_kind
    from public.survey_sends s
    join public.survey_schedules sch on sch.id = s.schedule_id
   where s.id = p_send_id;
  if not found then
    return;
  end if;
  select count(*) filter (where r.sent_at is not null),
         count(*) filter (where r.status = 'skipped'),
         count(*) filter (where r.status = 'completed')
    into v_sent, v_skipped, v_responses
    from public.survey_send_recipients r
   where r.send_id = p_send_id;
  if v_q is not null then
    with vals as (
      select a.value
        from public.survey_send_recipients r
        join public.answers a on a.response_id = r.response_id and a.question_id = v_q
       where r.send_id = p_send_id and r.status = 'completed'
    ), nums as (
      select (value #>> '{}')::numeric as v from vals where jsonb_typeof(value) = 'number'
    )
    select (select count(*) from nums where v >= 9),
           (select count(*) from nums where v >= 7 and v < 9),
           (select count(*) from nums where v < 7),
           (select count(*) from vals),
           (select avg(v) from nums),
           (select jsonb_object_agg(k, c)
              from (select value #>> '{}' as k, count(*) as c
                      from vals where jsonb_typeof(value) = 'string' group by 1) x)
      into v_p, v_pa, v_d, v_n, v_avg, v_breakdown;
    v_value := case v_kind
      when 'nps' then case when v_p + v_pa + v_d > 0
        then round(100.0 * (v_p - v_d) / (v_p + v_pa + v_d)) end
      when 'average' then round(v_avg, 2)
    end;
  end if;
  insert into public.survey_wave_stats as w (send_id, workspace_id, sent, skipped, responses,
      promoters, passives, detractors, trend_value, trend_n, breakdown, updated_at)
  values (p_send_id, v_ws, v_sent, v_skipped, v_responses, v_p, v_pa, v_d, v_value, v_n,
      case when v_kind = 'choice' then v_breakdown end, now())
  on conflict (send_id) do update set
    sent = excluded.sent, skipped = excluded.skipped, responses = excluded.responses,
    promoters = excluded.promoters, passives = excluded.passives,
    detractors = excluded.detractors, trend_value = excluded.trend_value,
    trend_n = excluded.trend_n, breakdown = excluded.breakdown, updated_at = now();
end;
$$;

-- Once per statement for each wave it touched: the worker updates a
-- hundred recipients at a time; a completed response marks one.
create or replace function private.survey_wave_touch()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v uuid;
begin
  for v in
    select distinct c.send_id
      from changed c
      join public.survey_sends s on s.id = c.send_id
     where s.schedule_id is not null
  loop
    perform public.survey_wave_refresh(v);
  end loop;
  return null;
end;
$$;
create trigger survey_wave_stats_insert
  after insert on public.survey_send_recipients
  referencing new table as changed
  for each statement execute function private.survey_wave_touch();
create trigger survey_wave_stats_update
  after update on public.survey_send_recipients
  referencing new table as changed
  for each statement execute function private.survey_wave_touch();

-- 4. The scheduler: due schedules, one worker each.
create or replace function public.survey_schedule_claim(p_limit int)
returns setof public.survey_schedules
language sql
security definer
set search_path = ''
as $$
  update public.survey_schedules s
     set locked_until = now() + interval '5 minutes'
   where s.id in (
     select id from public.survey_schedules
      where status = 'active' and next_run_at <= now()
        and (locked_until is null or locked_until < now())
      order by next_run_at
      limit greatest(1, least(p_limit, 100))
      for update skip locked)
  returning s.*;
$$;

-- A wave, in one transaction: earlier waves close (their links, their
-- reminders and anyone still waiting for one), the send is made with
-- the list's people (unsubscribed, bounced and suppressed skipped as in
-- spec 40), anyone who completed this form within the schedule's days
-- is skipped with when and which wave, and the schedule moves on. The
-- unique (schedule_id, wave_no) and the wave number check stop a
-- second worker making the same wave.
create or replace function public.survey_start_wave(
  p_schedule_id uuid,
  p_wave_no int,
  p_due timestamptz,
  p_next_run_at timestamptz,
  p_window_start int,
  p_window_end int
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  sch public.survey_schedules;
  v_send uuid;
  v_now timestamptz := now();
begin
  select * into sch from public.survey_schedules where id = p_schedule_id for update;
  if not found or sch.status <> 'active' or sch.waves_sent + 1 <> p_wave_no
     or sch.list_id is null then
    return null;
  end if;

  update public.survey_sends s
     set links_close_at = least(coalesce(s.links_close_at, v_now), v_now),
         reminders_until = least(coalesce(s.reminders_until, v_now), v_now)
   where s.schedule_id = p_schedule_id
     and (s.links_close_at is null or s.links_close_at > v_now);
  update public.survey_send_recipients r
     set status = 'skipped', skip_reason = 'next_wave', locked_until = null,
         last_change_at = v_now
    from public.survey_sends s
   where s.schedule_id = p_schedule_id and r.send_id = s.id and r.status = 'queued';
  update public.survey_sends
     set status = 'sent', finished_at = v_now
   where schedule_id = p_schedule_id and status in ('sending', 'paused');

  insert into public.survey_sends (workspace_id, form_id, list_id, schedule_id, wave_no,
      name, email, first_question_in_email, status, time_zone, window_start, window_end,
      scheduled_at, started_at, links_close_at, created_by)
  values (sch.workspace_id, sch.form_id, sch.list_id, sch.id, p_wave_no,
      left(sch.name, 68) || ' · wave ' || p_wave_no, sch.email, sch.first_question_in_email,
      'sending', sch.time_zone, p_window_start, p_window_end, p_due, v_now,
      -- Links close when the next wave is due (or after link_days, if
      -- sooner); the last wave's after link_days, or 30 days.
      case
        when p_next_run_at is null then v_now + make_interval(days => coalesce(sch.link_days, 30))
        when sch.link_days is null then p_next_run_at
        else least(p_next_run_at, v_now + make_interval(days => sch.link_days))
      end,
      sch.created_by)
  returning id into v_send;

  perform public.survey_add_recipients(v_send);

  if sch.skip_recent_days is not null then
    update public.survey_send_recipients r
       set status = 'skipped',
           skip_reason = 'answered:'
             || to_char(last.completed_at at time zone sch.time_zone, 'YYYY-MM-DD')
             || ':' || coalesce(last.wave_no::text, ''),
           last_change_at = v_now
      from (
        select distinct on (r2.contact_id) r2.contact_id, r2.completed_at, s2.wave_no
          from public.survey_send_recipients r2
          join public.survey_sends s2 on s2.id = r2.send_id
         where s2.form_id = sch.form_id and r2.status = 'completed'
           and r2.completed_at > v_now - make_interval(days => sch.skip_recent_days)
         order by r2.contact_id, r2.completed_at desc
      ) last
     where r.send_id = v_send and r.contact_id = last.contact_id and r.status = 'queued';
  end if;

  update public.survey_schedules
     set waves_sent = p_wave_no,
         next_run_at = p_next_run_at,
         status = case when p_next_run_at is null then 'ended' else status end,
         locked_until = null,
         updated_at = v_now
   where id = p_schedule_id;
  return v_send;
end;
$$;

-- 5. A respondent's link also says when it closes.
drop function public.survey_invite(text);
create function public.survey_invite(p_token_hash text)
returns table (
  recipient_id uuid,
  workspace_id uuid,
  send_id uuid,
  form_id uuid,
  status text,
  sent_at timestamptz,
  response_id uuid,
  send_status text,
  email jsonb,
  contact_email text,
  first_name text,
  last_name text,
  fields jsonb,
  links_close_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select r.id, r.workspace_id, r.send_id, s.form_id, r.status, r.sent_at, r.response_id,
    s.status, s.email, c.email, c.first_name, c.last_name, c.fields, s.links_close_at
  from public.survey_send_recipients r
  join public.survey_sends s on s.id = r.send_id
  join public.contacts c on c.id = r.contact_id
  where r.token_hash = p_token_hash;
$$;

revoke all on function public.survey_invite(text) from public, anon, authenticated;
revoke all on function public.survey_wave_refresh(uuid) from public, anon, authenticated;
revoke all on function private.survey_wave_touch() from public, anon, authenticated;
revoke all on function public.survey_schedule_claim(int) from public, anon, authenticated;
revoke all on function public.survey_start_wave(uuid, int, timestamptz, timestamptz, int, int)
  from public, anon, authenticated;
grant execute on function public.survey_invite(text) to service_role;
grant execute on function public.survey_wave_refresh(uuid) to service_role;
grant execute on function public.survey_schedule_claim(int) to service_role;
grant execute on function public.survey_start_wave(uuid, int, timestamptz, timestamptz, int, int)
  to service_role;

-- 6. Members read; the server writes.
alter table public.survey_schedules enable row level security;
alter table public.survey_wave_stats enable row level security;
create policy "survey_schedules: members read" on public.survey_schedules
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "survey_wave_stats: members read" on public.survey_wave_stats
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "mfa: second factor when enrolled" on public.survey_schedules as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.survey_wave_stats as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
revoke all on public.survey_schedules, public.survey_wave_stats from anon, authenticated;
grant select on public.survey_schedules, public.survey_wave_stats to authenticated;
grant all on public.survey_schedules, public.survey_wave_stats to service_role;

-- 7. Plans: recurring surveys on Pro and up.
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
    ('recording_seconds', 'limit'), ('booking_types', 'limit'), ('api_requests_per_minute', 'limit'),
    ('api_burst', 'limit'), ('api_requests_per_day', 'limit'), ('api_keys', 'limit'),
    ('client_workspace_slots', 'limit'), ('popup_embeds', 'feature'), ('multilingual', 'feature'),
    ('scheduling', 'feature'), ('slack', 'feature'), ('payments', 'feature'),
    ('api_access', 'feature'), ('remove_branding', 'feature'), ('custom_fonts', 'feature'),
    ('custom_seo', 'feature'), ('email_templates', 'feature'), ('confirmation_emails', 'feature'),
    ('tracking_pixels', 'feature'), ('calendar_sync', 'feature'), ('business_apps', 'feature'),
    ('partial_responses', 'feature'), ('advanced_analytics', 'feature'), ('pdf_documents', 'feature'),
    ('ai_form_tools', 'feature'), ('folders', 'feature'), ('advanced_pixels', 'feature'),
    ('team_hosts', 'feature'), ('crm', 'feature'), ('ai_insights', 'feature'),
    ('advanced_reports', 'feature'), ('step_timing', 'feature'), ('meta_capi', 'feature'),
    ('response_workflow', 'feature'), ('submission_editing', 'feature'), ('respondent_edits', 'feature'),
    ('team_notifications', 'feature'), ('block_library', 'feature'), ('advanced_logic', 'feature'),
    ('data_lookups', 'feature'), ('dynamic_themes', 'feature'), ('embed_controls', 'feature'),
    ('ending_media', 'feature'), ('ab_testing', 'feature'), ('email_otp', 'feature'),
    ('lead_checks', 'feature'), ('shared_reports', 'feature'), ('country_rules', 'feature'),
    ('exit_intent', 'feature'), ('quiz_timer', 'feature'), ('quiz_extra_time_links', 'feature'),
    ('outcome_quiz', 'feature'), ('document_templates', 'feature'), ('approvals', 'feature'),
    ('signatures', 'feature'), ('automations', 'feature'), ('survey_sends', 'feature'),
    ('recurring_surveys', 'feature'), ('automation_waits', 'feature'), ('custom_smtp', 'feature'),
    ('respondent_portal', 'feature'), ('consent_certificates', 'feature'), ('custom_code', 'feature'),
    ('multiple_workspaces', 'feature'), ('granular_permissions', 'feature'), ('audit_log', 'feature'),
    ('security_controls', 'feature'), ('auto_deletion', 'feature'), ('sso', 'feature'),
    ('scim', 'feature'), ('client_workspaces', 'feature'), ('white_label', 'feature')
  ) e(key, kind);
$$;

insert into public.plans (id, name, sort_order, entitlements, monthly_usd, annual_usd, monthly_inr, annual_inr, is_public, tagline)
values
  ('free', 'Free', 0, '{"responses_per_month":5000,"members":1,"upload_mb":10,"storage_mb":1000,"custom_domains":0,"ai_credits_per_month":0,"emails_per_month":500,"address_lookups_per_month":0,"documents_per_month":0,"document_templates_per_form":0,"pdf_templates_per_form":0,"approval_steps":0,"approvers_per_step":0,"signing_requests_per_month":0,"signers_per_request":0,"automations_per_form":0,"automation_steps":0,"automation_runs_per_month":0,"survey_emails_per_day":0,"contacts_per_list":0,"contact_lists":0,"recording_seconds":60,"booking_types":1,"api_requests_per_minute":60,"api_burst":100,"api_requests_per_day":5000,"api_keys":2,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":false,"custom_fonts":false,"custom_seo":false,"email_templates":false,"confirmation_emails":false,"tracking_pixels":false,"calendar_sync":false,"business_apps":false,"partial_responses":false,"advanced_analytics":false,"pdf_documents":false,"ai_form_tools":false,"folders":false,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":false,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"shared_reports":false,"country_rules":false,"exit_intent":false,"quiz_timer":false,"quiz_extra_time_links":false,"outcome_quiz":false,"document_templates":false,"approvals":false,"signatures":false,"automations":false,"survey_sends":false,"recurring_surveys":false,"automation_waits":false,"custom_smtp":false,"respondent_portal":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 0, 0, 0, 0, true, 'Individuals, students, testing'),
  ('starter', 'Starter', 1, '{"responses_per_month":10000,"members":3,"upload_mb":50,"storage_mb":10000,"custom_domains":1,"ai_credits_per_month":100,"emails_per_month":2000,"address_lookups_per_month":250,"documents_per_month":0,"document_templates_per_form":0,"pdf_templates_per_form":0,"approval_steps":0,"approvers_per_step":0,"signing_requests_per_month":0,"signers_per_request":0,"automations_per_form":3,"automation_steps":5,"automation_runs_per_month":1000,"survey_emails_per_day":200,"contacts_per_list":2000,"contact_lists":5,"recording_seconds":180,"booking_types":null,"api_requests_per_minute":150,"api_burst":1000,"api_requests_per_day":50000,"api_keys":5,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"respondent_edits":true,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ending_media":false,"ab_testing":false,"email_otp":false,"lead_checks":false,"shared_reports":false,"country_rules":false,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":false,"outcome_quiz":true,"document_templates":false,"approvals":false,"signatures":false,"automations":true,"survey_sends":true,"recurring_surveys":false,"automation_waits":false,"custom_smtp":false,"respondent_portal":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 19, 15, 1599, 1299, true, 'Creators, freelancers, small businesses'),
  ('pro', 'Pro', 2, '{"responses_per_month":25000,"members":10,"upload_mb":100,"storage_mb":50000,"custom_domains":3,"ai_credits_per_month":1000,"emails_per_month":10000,"address_lookups_per_month":500,"documents_per_month":500,"document_templates_per_form":5,"pdf_templates_per_form":5,"approval_steps":3,"approvers_per_step":5,"signing_requests_per_month":50,"signers_per_request":5,"automations_per_form":20,"automation_steps":25,"automation_runs_per_month":10000,"survey_emails_per_day":1000,"contacts_per_list":10000,"contact_lists":25,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":300,"api_burst":10000,"api_requests_per_day":250000,"api_keys":25,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"approvals":true,"signatures":true,"automations":true,"survey_sends":true,"recurring_surveys":true,"automation_waits":true,"custom_smtp":true,"respondent_portal":false,"consent_certificates":false,"custom_code":false,"multiple_workspaces":true,"granular_permissions":true,"audit_log":false,"security_controls":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false,"white_label":false}'::jsonb, 49, 39, 4199, 3299, true, 'Growing teams, marketers, agencies'),
  ('business', 'Business', 3, '{"responses_per_month":50000,"members":null,"upload_mb":100,"storage_mb":200000,"custom_domains":null,"ai_credits_per_month":2000,"emails_per_month":25000,"address_lookups_per_month":750,"documents_per_month":5000,"document_templates_per_form":20,"pdf_templates_per_form":20,"approval_steps":10,"approvers_per_step":20,"signing_requests_per_month":500,"signers_per_request":10,"automations_per_form":20,"automation_steps":25,"automation_runs_per_month":50000,"survey_emails_per_day":5000,"contacts_per_list":50000,"contact_lists":null,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"approvals":true,"signatures":true,"automations":true,"survey_sends":true,"recurring_surveys":true,"automation_waits":true,"custom_smtp":true,"respondent_portal":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, 89, 69, 7599, 5899, true, 'Larger teams, IT-managed companies'),
  ('agency', 'Agency', 4, '{"responses_per_month":150000,"members":null,"upload_mb":100,"storage_mb":500000,"custom_domains":null,"ai_credits_per_month":4000,"emails_per_month":60000,"address_lookups_per_month":1000,"documents_per_month":10000,"document_templates_per_form":20,"pdf_templates_per_form":20,"approval_steps":10,"approvers_per_step":20,"signing_requests_per_month":1000,"signers_per_request":10,"automations_per_form":20,"automation_steps":25,"automation_runs_per_month":100000,"survey_emails_per_day":5000,"contacts_per_list":50000,"contact_lists":null,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":10,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"approvals":true,"signatures":true,"automations":true,"survey_sends":true,"recurring_surveys":true,"automation_waits":true,"custom_smtp":true,"respondent_portal":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":true,"white_label":true}'::jsonb, 149, 119, 12499, 9999, true, 'Agencies running forms for clients'),
  ('enterprise', 'Enterprise', 5, '{"responses_per_month":null,"members":null,"upload_mb":100,"storage_mb":null,"custom_domains":null,"ai_credits_per_month":5000,"emails_per_month":100000,"address_lookups_per_month":10000,"documents_per_month":10000,"document_templates_per_form":20,"pdf_templates_per_form":20,"approval_steps":10,"approvers_per_step":20,"signing_requests_per_month":1000,"signers_per_request":10,"automations_per_form":20,"automation_steps":25,"automation_runs_per_month":100000,"survey_emails_per_day":5000,"contacts_per_list":50000,"contact_lists":null,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"respondent_edits":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ending_media":true,"ab_testing":true,"email_otp":true,"lead_checks":true,"shared_reports":true,"country_rules":true,"exit_intent":true,"quiz_timer":true,"quiz_extra_time_links":true,"outcome_quiz":true,"document_templates":true,"approvals":true,"signatures":true,"automations":true,"survey_sends":true,"recurring_surveys":true,"automation_waits":true,"custom_smtp":true,"respondent_portal":true,"consent_certificates":true,"custom_code":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"security_controls":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false,"white_label":false}'::jsonb, null, null, null, null, false, null)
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
