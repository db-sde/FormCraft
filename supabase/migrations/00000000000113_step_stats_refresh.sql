-- Per-step analytics: fresher numbers (QA NF26-16, NF26-30).
--
-- The roll-up ran only every 15 minutes, so an owner opening Question
-- by question could see a visit caught half way (Views 1, Starts 1,
-- Completions 0 after two finished visits), and "left here" could take
-- up to 45 minutes to show. roll_up_step_stats now takes an optional
-- form: the app rebuilds that one form's rows when its owner opens the
-- view (at most once a minute), so the numbers are as of the moment
-- they're looked at, and a visit left alone for 30 minutes shows as
-- left here. The every-15-minutes job is unchanged (all forms).

drop function public.roll_up_step_stats(date);

create function public.roll_up_step_stats(p_from date default null, p_form_id uuid default null)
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
  delete from public.question_daily_stats
   where day >= v_from and (p_form_id is null or form_id = p_form_id);
  delete from public.form_daily_stats
   where day >= v_from and (p_form_id is null or form_id = p_form_id);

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
     and (p_form_id is null or s.form_id = p_form_id)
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
     and (p_form_id is null or s.form_id = p_form_id)
   group by 1, 2, 3, 4;
  return v_rows;
end;
$$;

revoke all on function public.roll_up_step_stats(date, uuid) from public, anon, authenticated;
grant execute on function public.roll_up_step_stats(date, uuid) to service_role;
