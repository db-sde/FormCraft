-- P2 bug list, group 12: the staff portal. Safe to run twice.

-- HF-92: one "active workspace" rule for every staff page: a completed
-- response, a form edit or a member signing in, in the window.
create or replace function private.staff_active_workspaces(p_from timestamptz, p_to timestamptz)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select count(*) from (
    select f.workspace_id from public.responses r join public.forms f on f.id = r.form_id
     where r.status = 'completed' and not r.is_preview
       and r.completed_at > p_from and r.completed_at <= p_to
    union
    select f.workspace_id from public.forms f
     where f.updated_at > p_from and f.updated_at <= p_to
    union
    select m.workspace_id from public.workspace_members m join auth.users u on u.id = m.user_id
     where u.last_sign_in_at > p_from and u.last_sign_in_at <= p_to) a;
$$;
revoke all on function private.staff_active_workspaces(timestamptz, timestamptz)
  from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_home(p_tz text DEFAULT 'UTC'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET statement_timeout TO '15s'
AS $function$
declare
  v_staff uuid := private.check_staff('portal.access');
  v_tz text := private.staff_zone(p_tz);
  v_today date;
  v_start timestamptz;
  v_month date := date_trunc('month', now() at time zone 'UTC')::date;
  v_out jsonb := jsonb_build_object('ok', true);
begin
  if v_staff is null then return private.denial(); end if;
  v_today := (now() at time zone v_tz)::date;
  v_start := (v_today - 13)::timestamp at time zone v_tz;
  if private.staff_has(v_staff, 'ops.read') then
    v_out := v_out || jsonb_build_object(
      -- Active: one rule for every staff page (bug list HF-92).
      'active_7d', private.staff_active_workspaces(now() - interval '7 days', now()),
      'active_prev_7d', private.staff_active_workspaces(now() - interval '14 days',
                                                        now() - interval '7 days'),
      'workspaces', (select count(*) from public.workspaces where kind <> 'client'),
      'client_workspaces', (select count(*) from public.workspaces where kind = 'client'),
      'responses_today', (select count(*) from public.responses
                           where status = 'completed' and not is_preview
                             and completed_at >= v_today::timestamp at time zone v_tz),
      'by_day', (
        select coalesce(jsonb_agg(jsonb_build_object('day', g.d::date, 'count', coalesce(c.n, 0))
                                  order by g.d), '[]'::jsonb)
          from generate_series(v_today - 13, v_today, interval '1 day') g(d)
          left join (
            select (completed_at at time zone v_tz)::date as day, count(*) as n
              from public.responses
             where status = 'completed' and not is_preview and completed_at >= v_start
             group by 1) c on c.day = g.d::date),
      -- Paying customers are billing accounts: an agency's client
      -- workspaces are part of its one subscription, and a trial pays
      -- nothing yet (HF-92).
      'paying', (select count(*) from public.workspaces
                  where plan_id <> 'free' and kind <> 'client' and trial_ends_at is null),
      'subscriptions_new_7d', (select count(*) from public.billing_subscriptions
                                where status in ('active', 'past_due')
                                  and created_at > now() - interval '7 days'),
      'subscriptions_cancelled_7d', (select count(*) from public.billing_subscriptions
                                      where status in ('cancelled', 'ended')
                                        and updated_at > now() - interval '7 days'),
      'ai_month_micros', (select coalesce(sum(cost_micros), 0) from private.ai_daily_cost
                           where day >= v_month),
      'ai_daily_ceiling_usd', (select s.daily_ceiling_usd from private.ai_settings s
                                where s.feature = '*'),
      'zone', v_tz);
  end if;
  if private.staff_has(v_staff, 'customers.read') then
    v_out := v_out || jsonb_build_object('signups', coalesce((
      select jsonb_agg(to_jsonb(s) order by s.created_at desc) from (
        select w.id, w.name, w.plan_id, p.name as plan_name, w.status, w.created_at,
               (select u.email from auth.users u where u.id = w.owner_id) as owner_email
          from public.workspaces w left join public.plans p on p.id = w.plan_id
         order by w.created_at desc limit 5) s), '[]'::jsonb));
  end if;
  perform private.log_admin_action(v_staff, 'reports.home_viewed', 'succeeded');
  return v_out;
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_usage_overview()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET statement_timeout TO '15s'
AS $function$
declare
  v_staff uuid := private.check_staff('ops.read');
  v_month date := date_trunc('month', now() at time zone 'UTC')::date;
begin
  if v_staff is null then return private.denial(); end if;
  perform private.log_admin_action(v_staff, 'reports.usage_viewed', 'succeeded');
  return jsonb_build_object(
    'ok', true,
    'today', (now() at time zone 'UTC')::date,
    'totals', jsonb_build_object(
      'workspaces', (select count(*) from public.workspaces where kind <> 'client'),
      'client_workspaces', (select count(*) from public.workspaces where kind = 'client'),
      'users', (select count(*) from auth.users),
      'forms', (select count(*) from public.forms where deleted_at is null),
      'live_forms', (select count(distinct f.id) from public.forms f
                     join public.form_versions v on v.form_id = f.id and v.status = 'published'
                     where f.deleted_at is null),
      'responses', (select count(*) from public.responses
                    where status = 'completed' and not is_preview)),
    'active', (
      select jsonb_object_agg(p.label, jsonb_build_object(
        'users', (select count(*) from auth.users u where u.last_sign_in_at > now() - p.span),
        'workspaces', private.staff_active_workspaces(now() - p.span, now())))
      from (values ('7d', interval '7 days'), ('30d', interval '30 days')) p(label, span)),
    'signups_by_day', coalesce((
      select jsonb_agg(jsonb_build_object('day', d.day, 'count', d.n) order by d.day)
      from (select (created_at at time zone 'UTC')::date as day, count(*) as n
            from auth.users where created_at > now() - interval '30 days' group by 1) d),
      '[]'::jsonb),
    'submissions_by_day', coalesce((
      select jsonb_agg(jsonb_build_object('day', d.day, 'count', d.n) order by d.day)
      from (select (completed_at at time zone 'UTC')::date as day, count(*) as n
            from public.responses
            where status = 'completed' and not is_preview
              and completed_at > now() - interval '30 days'
            group by 1) d), '[]'::jsonb),
    'adoption', jsonb_build_object(
      'webhooks', (select count(distinct f.workspace_id) from public.webhook_endpoints we
                   join public.forms f on f.id = we.form_id where we.kind = 'webhook'),
      'n8n', (select count(distinct f.workspace_id) from public.webhook_endpoints we
              join public.forms f on f.id = we.form_id where we.kind = 'n8n'),
      'slack', (select count(distinct f.workspace_id) from public.webhook_endpoints we
                join public.forms f on f.id = we.form_id where we.kind = 'slack'),
      'apps', (select count(distinct workspace_id) from public.connector_connections),
      'sheets', (select count(distinct workspace_id) from public.sheets_connections where enabled),
      'payments', (select count(distinct workspace_id) from public.integration_credentials
                   where provider in ('stripe', 'razorpay')),
      'custom_domains', (select count(distinct workspace_id) from public.custom_domains),
      'api_keys', (select count(distinct workspace_id) from public.api_keys where revoked_at is null),
      'sso', (select count(*) from public.workspace_sso),
      'bookings', (select count(distinct workspace_id) from public.booking_types
                   where archived_at is null),
      'experiments', (select count(distinct workspace_id) from public.experiments),
      'ai_this_month', (select count(distinct workspace_id) from public.usage_counters
                        where metric = 'ai_credits' and period_start = v_month and value > 0)),
    'plans', coalesce((select jsonb_object_agg(plan_id, n) from (
               select plan_id, count(*) as n from public.workspaces where kind <> 'client' group by 1) p), '{}'::jsonb),
    'statuses', coalesce((select jsonb_object_agg(status, n) from (
                  select status, count(*) as n from public.workspaces group by 1) s), '{}'::jsonb)
  );
end;
$function$;

CREATE OR REPLACE FUNCTION private.staff_customer_rows(p_query text, p_plan text, p_since text)
 RETURNS TABLE(id uuid, name text, slug text, plan_id text, plan_name text, status text, created_at timestamp with time zone, owner_email text, monthly_usd numeric, billing_status text, forms bigint, members bigint, responses_30d bigint, trial_ends_at timestamp with time zone)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_q text := lower(btrim(coalesce(p_query, '')));
  v_since timestamptz := case p_since
    when '7d' then now() - interval '7 days'
    when '30d' then now() - interval '30 days'
    when '90d' then now() - interval '90 days'
    when '365d' then now() - interval '365 days'
    else null end;
begin
  v_q := replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_');
  return query
  select w.id, w.name, w.slug, w.plan_id, p.name, w.status, w.created_at,
         (select u.email::text from auth.users u where u.id = w.owner_id),
         -- A client workspace is paid for by its agency (HF-92).
         case when w.kind = 'client' then null else p.monthly_usd::numeric end,
         -- "trial" while on one, so the saved views can tell; "client" for
         -- an agency's client workspace.
         case when w.kind = 'client' then 'client'
              when w.trial_ends_at is not null then 'trial'
              else (select b.status from public.billing_subscriptions b
                     where b.workspace_id = w.id order by b.updated_at desc limit 1) end,
         (select count(*) from public.forms f where f.workspace_id = w.id and f.deleted_at is null),
         (select count(*) from public.workspace_members m where m.workspace_id = w.id),
         (select count(*) from public.responses r join public.forms f on f.id = r.form_id
           where f.workspace_id = w.id and r.status = 'completed' and not r.is_preview
             and r.completed_at > now() - interval '30 days'),
         w.trial_ends_at
    from public.workspaces w
    left join public.plans p on p.id = w.plan_id
   where (v_q = '' or lower(w.name) like '%' || v_q || '%' or w.slug like '%' || v_q || '%'
          or w.id::text = v_q
          or exists (select 1 from public.workspace_members m join auth.users u on u.id = m.user_id
                      where m.workspace_id = w.id and lower(u.email) like '%' || v_q || '%')
          or exists (select 1 from public.custom_domains d
                      where d.workspace_id = w.id and lower(d.hostname) like '%' || v_q || '%'))
     and (nullif(p_plan, '') is null or w.plan_id = p_plan)
     and (v_since is null or w.created_at >= v_since);
end;
$function$;

CREATE OR REPLACE FUNCTION private.staff_customer_in_view(p_view text, p_plan text, p_status text, p_billing text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case coalesce(p_view, 'all')
    when 'paying' then p_plan <> 'free' and p_billing is distinct from 'trial'
                     and p_billing is distinct from 'client'
    when 'clients' then p_billing = 'client'
    when 'trial' then p_billing = 'trial'
    when 'payment_failed' then p_billing = 'past_due'
    when 'held' then p_status in ('suspended', 'restricted')
    else true end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_list_customers(p_query text DEFAULT NULL::text, p_view text DEFAULT 'all'::text, p_plan text DEFAULT NULL::text, p_since text DEFAULT NULL::text, p_sort text DEFAULT 'newest'::text, p_limit integer DEFAULT 25, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET statement_timeout TO '10s'
AS $function$
declare
  v_staff uuid := private.check_staff('customers.read');
  v_rows jsonb;
  v_counts jsonb;
  v_total bigint;
begin
  if v_staff is null then return private.denial(); end if;
  with base as (
    select * from private.staff_customer_rows(p_query, p_plan, p_since)
  ), shown as (
    select * from base c
     where private.staff_customer_in_view(p_view, c.plan_id, c.status, c.billing_status)
  )
  select
    (select jsonb_build_object(
       'all', count(*),
       'paying', count(*) filter (where private.staff_customer_in_view('paying', plan_id, status, billing_status)),
       'trial', count(*) filter (where private.staff_customer_in_view('trial', plan_id, status, billing_status)),
       'payment_failed', count(*) filter (where private.staff_customer_in_view('payment_failed', plan_id, status, billing_status)),
       'held', count(*) filter (where private.staff_customer_in_view('held', plan_id, status, billing_status)),
       'clients', count(*) filter (where private.staff_customer_in_view('clients', plan_id, status, billing_status)))
       from base),
    (select count(*) from shown),
    (select coalesce(jsonb_agg(to_jsonb(x) - 'ord' order by x.ord), '[]'::jsonb)
       from (
         select c.*, row_number() over (order by
                  case when p_sort = 'responses' then c.responses_30d end desc nulls last,
                  case when p_sort = 'value' then c.monthly_usd end desc nulls last,
                  c.created_at desc) as ord
           from shown c
          order by ord
          limit least(greatest(coalesce(p_limit, 25), 1), 100)
         offset greatest(coalesce(p_offset, 0), 0)) x)
    into v_counts, v_total, v_rows;
  perform private.log_admin_action(
    v_staff, 'customers.listed', 'succeeded', null, null, null, null, null,
    jsonb_strip_nulls(jsonb_build_object('query', left(btrim(coalesce(p_query, '')), 120),
      'view', p_view, 'plan', p_plan, 'since', p_since, 'sort', p_sort)));
  return jsonb_build_object('ok', true, 'customers', v_rows, 'total', v_total,
                            'counts', v_counts);
end;
$function$;

-- Not STABLE: the staff check records activity, so as a read-only
-- function it always failed and the panel said "No agencies yet" (PN-4).
CREATE OR REPLACE FUNCTION public.admin_list_agencies()
 RETURNS jsonb
 LANGUAGE plpgsql
 VOLATILE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_staff uuid := private.check_staff('customers.read');
begin
  if v_staff is null then return private.denial(); end if;
  return jsonb_build_object('ok', true, 'agencies', coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', a.id, 'name', a.name, 'status', a.status,
             'home_workspace_id', a.home_workspace_id,
             'plan_id', w.plan_id, 'trial_ends_at', w.trial_ends_at,
             'extra_slots', a.extra_slots,
             'used', private.agency_slots_used(a.id),
             'allowed', private.agency_slots_allowed(a.id),
             'created_at', a.created_at)
           order by a.status, a.created_at desc)
      from public.agencies a
      join public.workspaces w on w.id = a.home_workspace_id), '[]'::jsonb)
    -- Workspaces on the Agency plan that haven't set up their agency yet
    -- are agencies too (bug list HF-92).
    || coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', null, 'name', w.name, 'status', 'not_set_up',
             'home_workspace_id', w.id, 'plan_id', w.plan_id,
             'trial_ends_at', w.trial_ends_at, 'extra_slots', 0, 'used', 0,
             'allowed', null, 'created_at', w.created_at)
           order by w.created_at desc)
      from public.workspaces w
     where w.plan_id = 'agency' and w.kind = 'standard'
       and not exists (select 1 from public.agencies a where a.home_workspace_id = w.id)),
    '[]'::jsonb));
end;
$function$;

-- HF-93 (D-6): every staff invite waits for a second person's approval.
create or replace function private.invite_needs_approval(p_role text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_role is not null;
$$;

-- HF-95: a practice access review is kept, but doesn't count.
alter table private.access_reviews add column if not exists practice boolean not null default false;

CREATE OR REPLACE FUNCTION public.admin_access_review()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET statement_timeout TO '10s'
AS $function$
declare
  v_staff uuid := private.check_staff('staff.manage');
  v_last private.access_reviews;
begin
  if v_staff is null then return private.denial(); end if;
  -- A practice run doesn't move the real schedule (HF-95).
  select * into v_last from private.access_reviews where not practice
   order by reviewed_at desc limit 1;
  return jsonb_build_object(
    'ok', true,
    'now', now(),
    'last_review', case when v_last.id is null then null else jsonb_build_object(
      'reviewed_at', v_last.reviewed_at,
      'reviewer', (select display_name from private.staff_members where user_id = v_last.reviewer),
      'notes', v_last.notes) end,
    'due_at', coalesce(v_last.reviewed_at, (select min(created_at) from private.staff_members))
              + interval '1 month',
    'staff', coalesce((
      select jsonb_agg(jsonb_build_object(
        'user_id', m.user_id, 'display_name', m.display_name, 'email', u.email,
        'role', m.role, 'status', m.status, 'added_at', m.created_at,
        'last_seen_at', (select max(a.last_seen_at) from private.staff_session_activity a
                          where a.user_id = m.user_id),
        'actions_30d', (select count(*) from private.platform_audit_log l
                         where l.staff_id = m.user_id and l.outcome = 'succeeded'
                           and l.at > now() - interval '30 days'),
        'denied_30d', (select count(*) from private.platform_audit_log l
                        where l.staff_id = m.user_id and l.outcome = 'denied'
                          and l.at > now() - interval '30 days'),
        'addresses', (select count(*) from private.staff_known_ips k where k.user_id = m.user_id),
        'removed_permissions', coalesce((
          select jsonb_agg(r.permission order by r.permission)
            from private.staff_permission_removals r where r.user_id = m.user_id), '[]'::jsonb))
        order by m.status, m.role, m.display_name)
        from private.staff_members m
        join auth.users u on u.id = m.user_id), '[]'::jsonb)
  );
end;
$function$;

drop function if exists public.admin_record_access_review(uuid[], text);
CREATE OR REPLACE FUNCTION public.admin_record_access_review(p_reviewed uuid[], p_notes text, p_practice boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET statement_timeout TO '10s'
AS $function$
declare
  v_staff uuid := private.check_staff('staff.manage', true);
  v_active uuid[];
  v_snapshot jsonb;
  v_id bigint;
begin
  if v_staff is null then return private.denial(); end if;
  select coalesce(array_agg(user_id order by user_id), '{}') into v_active
    from private.staff_members where status = 'active';
  if (select coalesce(array_agg(x order by x), '{}') from (select distinct unnest(p_reviewed) x) d)
     is distinct from v_active then
    return jsonb_build_object('ok', false, 'code', 'invalid', 'why', 'review_incomplete');
  end if;
  select jsonb_agg(jsonb_build_object('user_id', m.user_id, 'display_name', m.display_name,
                                      'role', m.role, 'status', m.status)
                   order by m.display_name)
    into v_snapshot from private.staff_members m;
  insert into private.access_reviews (reviewer, notes, staff, practice)
  values (v_staff, nullif(btrim(coalesce(p_notes, '')), ''), v_snapshot,
          coalesce(p_practice, false))
  returning id into v_id;
  if not coalesce(p_practice, false) then
    perform private.resolve_alert('access_review_due');
  end if;
  perform private.log_admin_action(
    v_staff, 'staff.access_reviewed', 'succeeded', nullif(btrim(coalesce(p_notes, '')), ''),
    'access_review', v_id::text, null, null,
    jsonb_build_object('staff', cardinality(v_active), 'practice', coalesce(p_practice, false)));
  return jsonb_build_object('ok', true, 'id', v_id);
end;
$function$;

revoke all on function public.admin_record_access_review(uuid[], text, boolean) from public, anon;
grant execute on function public.admin_record_access_review(uuid[], text, boolean) to authenticated;

CREATE OR REPLACE FUNCTION public.admin_record_restore_test(p_backup_time timestamp with time zone, p_restored_to text, p_checks text, p_evidence_url text, p_succeeded boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET statement_timeout TO '5s'
AS $function$
declare
  v_staff uuid := private.check_staff('ops.record');
  v_id bigint;
begin
  if v_staff is null then return private.denial(); end if;
  if char_length(btrim(coalesce(p_restored_to, ''))) < 2
     or char_length(btrim(coalesce(p_checks, ''))) < 5
     or (nullif(btrim(p_evidence_url), '') is not null and p_evidence_url !~ '^https://') then
    return jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  insert into private.restore_tests (backup_time, restored_to, checks, evidence_url, succeeded,
                                     recorded_by)
  values (p_backup_time, btrim(p_restored_to), btrim(p_checks), nullif(btrim(p_evidence_url), ''),
          p_succeeded, v_staff)
  returning id into v_id;
  perform private.log_admin_action(v_staff, 'ops.restore_test_recorded', 'succeeded', null,
    'restore_test', v_id::text, null, null,
    jsonb_build_object('succeeded', p_succeeded, 'restored_to', btrim(p_restored_to)));
  -- A failed drill is due again within 7 days, and says so (HF-95).
  if p_succeeded then
    perform private.resolve_alert('restore_drill_failed');
  else
    perform private.raise_alert(
      'restore_drill_failed', 'warning',
      'The last restore drill failed. Fix what went wrong and run another within 7 days.',
      jsonb_build_object('restore_test', v_id));
  end if;
  return jsonb_build_object('ok', true);
end;
$function$;

-- HF-95: a withdrawn request records when.
CREATE OR REPLACE FUNCTION public.admin_withdraw_change(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET statement_timeout TO '5s'
AS $function$
declare
  v_staff uuid := private.check_staff('portal.access');
  v_req private.change_requests;
begin
  if v_staff is null then return private.denial(); end if;
  select * into v_req from private.change_requests where id = p_id for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  if v_req.requested_by <> v_staff then
    return jsonb_build_object('ok', false, 'code', 'denied');
  end if;
  if v_req.status not in ('pending', 'approved') then
    return jsonb_build_object('ok', false, 'code', 'not_pending');
  end if;
  -- When, so the history shows "Withdrawn <time>", never the expiry (HF-95).
  update private.change_requests
     set status = 'withdrawn',
         -- An approved one keeps its approval time.
         decided_at = case when status = 'pending' then now() else decided_at end
   where id = p_id;
  -- An invite waiting for this approval can't be used any more either.
  if v_req.action = 'staff.invite' then
    update private.staff_invites set revoked_at = now(), revoked_by = v_staff
     where request_id = p_id and used_at is null and revoked_at is null;
  end if;
  perform private.log_admin_action(
    v_staff, 'change.withdrawn', 'succeeded', null, v_req.target_type, v_req.target_id,
    case when v_req.target_type = 'workspace' then v_req.target_id::uuid end, p_id,
    jsonb_build_object('action', v_req.action));
  return jsonb_build_object('ok', true);
end;
$function$;

-- Requests withdrawn before this: their time is unknown, so the time
-- they were asked for stands in (never their future expiry).
update private.change_requests set decided_at = requested_at
 where status = 'withdrawn' and decided_at is null;
