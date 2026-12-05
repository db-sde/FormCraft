-- 101: data for the staff portal redesign (Haikuform handoff step 3,
-- 5 Dec 2026). New read functions for the home dashboard, the customer
-- and form lists, the form side panel and the audit feed; approvals say
-- what a request changes; Operations sees each job's last run; and a
-- one-off alert ("new sign-in address") can be acknowledged.
--
-- Nothing here changes who may do what: every function asks
-- private.check_staff first, as before. Views are audit-logged like the
-- pages they replace; the sidebar's counts are not (they load on every
-- page and would bury the trail).

-- ---------------------------------------------------------------------------
-- 1. Sidebar counts and the single-owner warning
-- ---------------------------------------------------------------------------

create function public.admin_portal_counts()
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '5s'
as $$
declare
  v_staff uuid := private.check_staff('portal.access');
  v_role text;
  v_out jsonb;
begin
  if v_staff is null then return private.denial(); end if;
  select role into v_role from private.staff_members where user_id = v_staff;
  v_out := jsonb_build_object(
    'ok', true,
    'role', v_role,
    'owners', (select count(*) from private.staff_members
                where role = 'owner' and status = 'active'));
  if private.staff_has(v_staff, 'approvals.decide') then
    perform private.expire_change_requests();
    v_out := v_out || (
      select jsonb_build_object('approvals', count(*), 'approvals_next_expiry', min(r.expires_at))
        from private.change_requests r
        cross join lateral private.change_rules(r.action) rule
       where r.status = 'pending' and r.requested_by <> v_staff
         and private.staff_has(v_staff, rule.approve_permission)
         and v_role = any (rule.approver_roles));
  end if;
  if private.staff_has(v_staff, 'ops.read') then
    v_out := v_out || jsonb_build_object('alerts', (
      select count(*) from private.ops_alerts
       where resolved_at is null and severity in ('critical', 'warning')));
  end if;
  if private.staff_has(v_staff, 'privacy.manage') then
    v_out := v_out || (
      select jsonb_build_object('privacy', count(*), 'privacy_oldest', min(received_at),
                                'privacy_next_due', min(due_at))
        from private.privacy_requests where status = 'open');
  end if;
  return v_out;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Home: this week's numbers, responses per day, recent sign-ups
-- ---------------------------------------------------------------------------

/** A valid IANA zone name, or UTC. */
create function private.staff_zone(p_tz text)
returns text
language sql
stable
set search_path = ''
as $$
  select coalesce((select z.name from pg_catalog.pg_timezone_names z
                    where z.name = p_tz limit 1), 'UTC');
$$;

create function public.admin_home(p_tz text default 'UTC')
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '15s'
as $$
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
      -- Active: a completed response or a form edit in the window.
      'active_7d', (select count(*) from (
          select f.workspace_id from public.responses r join public.forms f on f.id = r.form_id
           where r.status = 'completed' and not r.is_preview
             and r.completed_at > now() - interval '7 days'
          union
          select f.workspace_id from public.forms f
           where f.updated_at > now() - interval '7 days') a),
      'active_prev_7d', (select count(*) from (
          select f.workspace_id from public.responses r join public.forms f on f.id = r.form_id
           where r.status = 'completed' and not r.is_preview
             and r.completed_at > now() - interval '14 days'
             and r.completed_at <= now() - interval '7 days'
          union
          select f.workspace_id from public.forms f
           where f.updated_at > now() - interval '14 days'
             and f.updated_at <= now() - interval '7 days') a),
      'workspaces', (select count(*) from public.workspaces),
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
      'paying', (select count(*) from public.workspaces where plan_id <> 'free'),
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
$$;

-- ---------------------------------------------------------------------------
-- 3. Customers: a browsable list with saved views, filters and sorting
-- ---------------------------------------------------------------------------

/** Workspaces matching the customer filters (shared by list and export). */
create function private.staff_customer_rows(
  p_query text, p_plan text, p_since text
)
returns table (
  id uuid, name text, slug text, plan_id text, plan_name text, status text,
  created_at timestamptz, owner_email text, monthly_usd numeric, billing_status text,
  forms bigint, members bigint, responses_30d bigint
)
language plpgsql
stable
security definer
set search_path = ''
as $$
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
         p.monthly_usd::numeric,
         (select b.status from public.billing_subscriptions b
           where b.workspace_id = w.id order by b.updated_at desc limit 1),
         (select count(*) from public.forms f where f.workspace_id = w.id and f.deleted_at is null),
         (select count(*) from public.workspace_members m where m.workspace_id = w.id),
         (select count(*) from public.responses r join public.forms f on f.id = r.form_id
           where f.workspace_id = w.id and r.status = 'completed' and not r.is_preview
             and r.completed_at > now() - interval '30 days')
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
$$;

/** Which saved view a row belongs to. */
create function private.staff_customer_in_view(p_view text, p_plan text, p_status text,
                                               p_billing text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case coalesce(p_view, 'all')
    when 'paying' then p_plan <> 'free'
    when 'payment_failed' then p_billing = 'past_due'
    when 'held' then p_status in ('suspended', 'restricted')
    else true end;
$$;

create function public.admin_list_customers(
  p_query text default null,
  p_view text default 'all',
  p_plan text default null,
  p_since text default null,
  p_sort text default 'newest',
  p_limit integer default 25,
  p_offset integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '10s'
as $$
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
       'payment_failed', count(*) filter (where private.staff_customer_in_view('payment_failed', plan_id, status, billing_status)),
       'held', count(*) filter (where private.staff_customer_in_view('held', plan_id, status, billing_status)))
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
$$;

/** Every row of the current filter, for a CSV. Recorded as an export. */
create function public.admin_export_customers(
  p_query text default null,
  p_view text default 'all',
  p_plan text default null,
  p_since text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '20s'
as $$
declare
  v_staff uuid := private.check_staff('customers.read');
  v_rows jsonb;
begin
  if v_staff is null then return private.denial(); end if;
  select coalesce(jsonb_agg(to_jsonb(c) order by c.created_at desc), '[]'::jsonb) into v_rows
    from (select * from private.staff_customer_rows(p_query, p_plan, p_since) r
           where private.staff_customer_in_view(p_view, r.plan_id, r.status, r.billing_status)
           order by r.created_at desc limit 10000) c;
  perform private.log_admin_action(
    v_staff, 'customers.exported', 'succeeded', null, null, null, null, null,
    jsonb_strip_nulls(jsonb_build_object('query', left(btrim(coalesce(p_query, '')), 120),
      'view', p_view, 'plan', p_plan, 'since', p_since,
      'rows', jsonb_array_length(v_rows))));
  return jsonb_build_object('ok', true, 'customers', v_rows);
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Forms: totals, state counts, sorting, test forms hidden, side panel
-- ---------------------------------------------------------------------------

/**
 * The one place that says what a test or QA form is (decided 5 Dec 2026,
 * DECISIONS.md): the form or its workspace is named "test…", "qa…" or
 * "e2e…" followed by a separator, or the form's link starts "e2e-".
 */
create function private.is_test_form(p_title text, p_slug text, p_workspace text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select coalesce(p_title, '') ~* '^\s*(test|qa|e2e)([\s_:\-]|$)'
      or coalesce(p_workspace, '') ~* '^\s*(test|qa|e2e)([\s_:\-]|$)'
      or coalesce(p_slug, '') ~* '^e2e-';
$$;

create function public.admin_list_forms(
  p_query text default null,
  p_state text default null,
  p_hide_test boolean default true,
  p_sort text default 'responses',
  p_desc boolean default true,
  p_limit integer default 25,
  p_offset integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '10s'
as $$
declare
  v_staff uuid := private.check_staff('customers.read');
  v_q text := lower(btrim(coalesce(p_query, '')));
  v_rows jsonb;
  v_counts jsonb;
  v_total bigint;
begin
  if v_staff is null then return private.denial(); end if;
  v_q := replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_');
  with base as (
    select f.id, f.title, f.slug, f.created_at, f.updated_at, w.id as workspace_id,
      w.name as workspace_name, w.status as workspace_status,
      case
        when not exists (select 1 from public.form_versions v
                         where v.form_id = f.id and v.status = 'published') then 'draft'
        when f.closes_at is not null and f.closes_at <= now() then 'closed'
        else 'live'
      end as state,
      (select count(*) from public.responses r
        where r.form_id = f.id and r.status = 'completed' and not r.is_preview) as responses,
      (select max(r.completed_at) from public.responses r
        where r.form_id = f.id and r.status = 'completed' and not r.is_preview)
        as last_response_at,
      private.is_test_form(f.title, f.slug, w.name) as is_test
      from public.forms f join public.workspaces w on w.id = f.workspace_id
     where f.deleted_at is null
       and (v_q = '' or lower(f.title) like '%' || v_q || '%' or f.slug like '%' || v_q || '%'
            or lower(w.name) like '%' || v_q || '%')
  ), kept as (
    select * from base where not (p_hide_test and is_test)
  ), shown as (
    select * from kept where nullif(p_state, '') is null or state = p_state
  )
  select
    (select jsonb_build_object(
       'all', (select count(*) from kept),
       'live', (select count(*) from kept where state = 'live'),
       'draft', (select count(*) from kept where state = 'draft'),
       'closed', (select count(*) from kept where state = 'closed'),
       'test', (select count(*) from base where is_test))),
    (select count(*) from shown),
    (select coalesce(jsonb_agg(to_jsonb(x) - 'ord' order by x.ord), '[]'::jsonb)
       from (
         select r.*, row_number() over (order by
                  case when p_sort = 'title' and p_desc then lower(r.title) end desc,
                  case when p_sort = 'title' and not p_desc then lower(r.title) end asc,
                  case when p_sort = 'workspace' and p_desc then lower(r.workspace_name) end desc,
                  case when p_sort = 'workspace' and not p_desc then lower(r.workspace_name) end asc,
                  case when p_sort = 'state' and p_desc then r.state end desc,
                  case when p_sort = 'state' and not p_desc then r.state end asc,
                  case when p_sort = 'last_response' and p_desc then r.last_response_at end desc nulls last,
                  case when p_sort = 'last_response' and not p_desc then r.last_response_at end asc nulls last,
                  case when p_sort = 'responses' and not p_desc then r.responses end asc,
                  r.responses desc, r.updated_at desc) as ord
           from shown r
          order by ord
          limit least(greatest(coalesce(p_limit, 25), 1), 100)
         offset greatest(coalesce(p_offset, 0), 0)) x)
    into v_counts, v_total, v_rows;
  perform private.log_admin_action(v_staff, 'reports.forms_listed', 'succeeded', null, null,
    null, null, null, jsonb_strip_nulls(jsonb_build_object(
      'query', left(btrim(coalesce(p_query, '')), 120), 'state', p_state,
      'hide_test', p_hide_test, 'sort', p_sort)));
  return jsonb_build_object('ok', true, 'forms', v_rows, 'total', v_total, 'counts', v_counts);
end;
$$;

/** One form at a glance, for the side panel. No answers. */
create function public.admin_form_detail(p_form_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '8s'
as $$
declare
  v_staff uuid := private.check_staff('customers.read');
  v_form public.forms;
  v_ws public.workspaces;
  v_schema jsonb;
begin
  if v_staff is null then return private.denial(); end if;
  select * into v_form from public.forms where id = p_form_id and deleted_at is null;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  select * into v_ws from public.workspaces where id = v_form.workspace_id;
  select v.schema into v_schema from public.form_versions v
   where v.form_id = p_form_id and v.status = 'published'
   order by v.version_number desc limit 1;
  perform private.log_admin_action(v_staff, 'form.viewed', 'succeeded', null, 'form',
    p_form_id::text, v_form.workspace_id, null, '{}'::jsonb);
  return jsonb_build_object(
    'ok', true,
    'form', jsonb_build_object(
      'id', v_form.id, 'title', v_form.title, 'slug', v_form.slug,
      'created_at', v_form.created_at, 'closes_at', v_form.closes_at,
      'state', case when v_schema is null then 'draft'
                    when v_form.closes_at is not null and v_form.closes_at <= now() then 'closed'
                    else 'live' end,
      'questions', case when v_schema is null then null
                        else jsonb_array_length(coalesce(v_schema -> 'questions', '[]'::jsonb)) end,
      'file_questions', case when v_schema is null then null else (
          select count(*) from jsonb_array_elements(coalesce(v_schema -> 'questions', '[]'::jsonb)) q
           where q ->> 'type' in ('file_upload', 'signature', 'audio_recording', 'video_recording')) end),
    'workspace', jsonb_build_object('id', v_ws.id, 'name', v_ws.name, 'status', v_ws.status),
    'responses', (select count(*) from public.responses r
                   where r.form_id = p_form_id and r.status = 'completed' and not r.is_preview),
    'responses_7d', (select count(*) from public.responses r
                      where r.form_id = p_form_id and r.status = 'completed' and not r.is_preview
                        and r.completed_at > now() - interval '7 days'),
    'spam_7d', (select count(*) from public.responses r
                 where r.form_id = p_form_id and r.spam_suspected and not r.is_preview
                   and r.created_at > now() - interval '7 days'),
    'destinations', jsonb_build_object(
      'webhooks', coalesce((select jsonb_object_agg(k.kind, k.n) from (
                    select we.kind, count(*) as n from public.webhook_endpoints we
                     where we.form_id = p_form_id group by we.kind) k), '{}'::jsonb),
      'sheets', exists (select 1 from public.sheets_connections s
                         where s.form_id = p_form_id and s.enabled),
      'confirmation_email', exists (select 1 from public.confirmation_emails c
                                     where c.form_id = p_form_id and c.enabled)));
end;
$$;

/**
 * A customer's recent activity with who did it and to what (handoff
 * §5.3): the member's email and role, and a form's title. No answers and
 * no event details (they can hold settings). The profile page that shows
 * it is already recorded as a view.
 */
create function public.admin_customer_activity(p_workspace_id uuid, p_limit integer default 20)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '5s'
as $$
declare
  v_staff uuid := private.check_staff('customers.read');
begin
  if v_staff is null then return private.denial(); end if;
  return jsonb_build_object('ok', true, 'activity', coalesce((
    select jsonb_agg(jsonb_build_object(
             'at', a.created_at, 'action', a.action, 'outcome', a.outcome,
             'actor_email', u.email, 'actor_role', m.role,
             'form_title', case when a.target_type = 'form'
                                then (select f.title from public.forms f where f.id::text = a.target_id) end,
             'target_email', case when a.target_type in ('member', 'user', 'invitation')
                                  then (select t.email from auth.users t where t.id::text = a.target_id) end)
           order by a.created_at desc)
      from (select * from public.audit_logs x where x.workspace_id = p_workspace_id
             order by x.created_at desc limit least(greatest(coalesce(p_limit, 20), 1), 100)) a
      left join auth.users u on u.id = a.actor_id
      left join public.workspace_members m on m.workspace_id = a.workspace_id and m.user_id = a.actor_id),
    '[]'::jsonb));
end;
$$;

/** Plans with their list price, for the plan-change summary (§5.3). */
create or replace function public.admin_list_plans()
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '5s'
as $$
declare
  v_staff uuid := private.check_staff('plans.read');
begin
  if v_staff is null then return private.denial(); end if;
  return jsonb_build_object('ok', true,
    'plans', coalesce((select jsonb_agg(jsonb_build_object(
      'id', p.id, 'name', p.name, 'sort_order', p.sort_order, 'entitlements', p.entitlements,
      'monthly_usd', p.monthly_usd, 'is_public', p.is_public,
      'workspaces', (select count(*) from public.workspaces w where w.plan_id = p.id))
      order by p.sort_order) from public.plans p), '[]'::jsonb),
    'keys', (select jsonb_agg(jsonb_build_object('key', k.key, 'kind', k.kind))
             from private.entitlement_kinds() k));
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Approvals: who and what a request is about, and how things are now
-- ---------------------------------------------------------------------------

/** How things stand now for what a request would change, and its name. */
create function private.change_context(p_action text, p_target_type text, p_target_id text,
                                       p_payload jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ws public.workspaces;
  v_out jsonb := '{}'::jsonb;
begin
  if p_target_type = 'workspace' then
    select * into v_ws from public.workspaces where id::text = p_target_id;
    if not found then return v_out; end if;
    v_out := jsonb_build_object('target_name', v_ws.name,
      'before', jsonb_build_object('status', v_ws.status, 'plan_id', v_ws.plan_id,
        'plan_name', (select p.name from public.plans p where p.id = v_ws.plan_id),
        'monthly_usd', (select p.monthly_usd from public.plans p where p.id = v_ws.plan_id),
        'effective', (select p.entitlements from public.plans p where p.id = v_ws.plan_id)
                     || coalesce(v_ws.entitlement_overrides, '{}'::jsonb)));
    if p_action = 'workspace.plan' then
      v_out := v_out || jsonb_build_object('after', jsonb_build_object(
        'plan_id', p_payload ->> 'plan_id',
        'plan_name', (select p.name from public.plans p where p.id = p_payload ->> 'plan_id'),
        'monthly_usd', (select p.monthly_usd from public.plans p where p.id = p_payload ->> 'plan_id'),
        'effective', (select p.entitlements from public.plans p where p.id = p_payload ->> 'plan_id')
                     || coalesce(p_payload -> 'overrides', '{}'::jsonb)));
    end if;
  elsif p_target_type = 'staff' then
    v_out := coalesce((select jsonb_build_object('target_name', m.display_name,
               'before', jsonb_build_object('role', m.role, 'status', m.status))
               from private.staff_members m where m.user_id::text = p_target_id), v_out);
  elsif p_target_type = 'plan' then
    v_out := coalesce((select jsonb_build_object('target_name', p.name,
               'before', jsonb_build_object('effective', p.entitlements))
               from public.plans p where p.id = p_target_id), v_out);
  elsif p_target_type = 'ai_setting' then
    v_out := jsonb_build_object('target_name',
               case when p_target_id = '*' then 'every AI feature' else p_target_id end,
               'before', coalesce((select to_jsonb(s) - 'updated_at' - 'updated_by'
                                    from private.ai_settings s where s.feature = p_target_id),
                                  '{}'::jsonb));
  end if;
  return v_out;
end;
$$;

/**
 * Change requests for the Approvals tabs. p_status is a request status,
 * or 'mine' (my open requests: pending or approved) or 'history'
 * (decided: rejected, carried out, expired or withdrawn).
 */
create or replace function public.admin_list_change_requests(p_status text default 'pending')
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '5s'
as $$
declare
  v_staff uuid := private.check_staff('portal.access');
  v_role text;
begin
  if v_staff is null then return private.denial(); end if;
  if not (private.staff_has(v_staff, 'approvals.decide') or private.staff_has(v_staff, 'staff.manage')) then
    perform private.log_admin_action(v_staff, 'approvals.read', 'denied', null, null, null, null, null, '{}'::jsonb);
    return jsonb_build_object('ok', false, 'code', 'denied');
  end if;
  perform private.expire_change_requests();
  select role into v_role from private.staff_members where user_id = v_staff;
  return jsonb_build_object('ok', true, 'requests', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', r.id, 'action', r.action, 'target_type', r.target_type, 'target_id', r.target_id,
      'target_email', (select u.email from auth.users u where u.id::text = r.target_id),
      'payload', r.payload, 'reason', r.reason, 'requested_by', r.requested_by,
      'requested_by_name', (select m.display_name from private.staff_members m where m.user_id = r.requested_by),
      'requested_at', r.requested_at, 'expires_at', r.expires_at, 'status', r.status,
      'decided_by', r.decided_by,
      'decided_by_name', (select m.display_name from private.staff_members m where m.user_id = r.decided_by),
      'decided_at', r.decided_at, 'decision_note', r.decision_note, 'emergency', r.emergency,
      'executed_at', r.executed_at,
      'mine', r.requested_by = v_staff,
      'approver_roles', to_jsonb(rule.approver_roles),
      'can_decide', r.requested_by <> v_staff
                    and private.staff_has(v_staff, rule.approve_permission)
                    and v_role = any (rule.approver_roles),
      'can_apply', private.staff_has(v_staff, rule.request_permission),
      'context', case when r.status in ('pending', 'approved')
                      then private.change_context(r.action, r.target_type, r.target_id, r.payload)
                      else jsonb_build_object('target_name',
                             private.change_context(r.action, r.target_type, r.target_id, r.payload)
                               -> 'target_name') end
    ) order by r.requested_at desc)
    from (select * from private.change_requests c
           where case p_status
                   when 'mine' then c.requested_by = v_staff and c.status in ('pending', 'approved')
                   when 'history' then c.status in ('rejected', 'executed', 'expired', 'withdrawn')
                   else p_status is null or c.status = p_status end
           order by coalesce(c.decided_at, c.requested_at) desc limit 100) r
    left join lateral private.change_rules(r.action) rule on true
  ), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Audit trail: search, changes only by default, and how many views hid
-- ---------------------------------------------------------------------------

/** A look rather than a change: page views, lists, searches, denials. */
create function private.audit_is_view(p_action text, p_outcome text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_action ~ '(\.viewed|\.listed|\.searched|^reports\.|^approvals\.read$)'
      or (p_outcome = 'denied' and p_action ~ '^[a-z_]+\.(read|access|manage|send|record|decide|status|change|settings)$');
$$;

create function public.admin_audit_feed(
  p_limit integer default 50,
  p_before bigint default null,
  p_query text default null,
  p_staff uuid default null,
  p_changes_only boolean default true,
  p_since timestamptz default null,
  p_workspace uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '8s'
as $$
declare
  v_staff uuid := private.check_staff('audit.read');
  v_q text := lower(btrim(coalesce(p_query, '')));
begin
  if v_staff is null then return private.denial(); end if;
  v_q := replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_');
  return jsonb_build_object('ok', true,
    'entries', coalesce((
      select jsonb_agg(to_jsonb(e) order by e.id desc)
      from (
        select l.id, l.at, l.staff_id, l.actor_user_id, l.action, l.outcome, l.reason,
               l.target_type, l.target_id, l.workspace_id, l.approval_id, l.details,
               m.display_name as staff_name, w.name as workspace_name,
               coalesce(su.email, au.email) as actor_email,
               case when l.target_type = 'staff'
                    then (select t.display_name from private.staff_members t
                           where t.user_id::text = l.target_id) end as target_staff_name,
               case when l.target_type = 'form'
                    then (select f.title from public.forms f where f.id::text = l.target_id) end
                 as target_form_title,
               private.audit_is_view(l.action, l.outcome) as is_view
        from private.platform_audit_log l
        left join private.staff_members m on m.user_id = l.staff_id
        left join public.workspaces w on w.id = l.workspace_id
        left join auth.users su on su.id = l.staff_id
        left join auth.users au on au.id = l.actor_user_id
        where (p_before is null or l.id < p_before)
          and (p_since is null or l.at >= p_since)
          and (p_staff is null or l.staff_id = p_staff)
          and (p_workspace is null or l.workspace_id = p_workspace
               or (l.target_type = 'workspace' and l.target_id = p_workspace::text))
          and (not coalesce(p_changes_only, true) or not private.audit_is_view(l.action, l.outcome))
          and (v_q = '' or lower(coalesce(m.display_name, '')) like '%' || v_q || '%'
               or lower(coalesce(su.email, au.email, '')) like '%' || v_q || '%'
               or lower(coalesce(w.name, '')) like '%' || v_q || '%'
               or lower(coalesce(l.target_id, '')) = v_q
               or lower(l.details::text) like '%' || v_q || '%')
        order by l.id desc
        limit least(greatest(coalesce(p_limit, 50), 1), 200)
      ) e
    ), '[]'::jsonb),
    'hidden_views', case when coalesce(p_changes_only, true) then (
        select count(*) from private.platform_audit_log l
         where (p_since is null or l.at >= p_since)
           and (p_staff is null or l.staff_id = p_staff)
           and (p_workspace is null or l.workspace_id = p_workspace)
           and private.audit_is_view(l.action, l.outcome)) else 0 end,
    'staff', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', s.user_id, 'display_name', s.display_name)
                       order by s.display_name)
      from private.staff_members s), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Operations: each job's last run, email delivery, acknowledging alerts
-- ---------------------------------------------------------------------------

create function public.admin_ops_jobs()
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '8s'
as $$
declare
  v_staff uuid := private.check_staff('ops.read');
  v_jobs jsonb;
begin
  if v_staff is null then return private.denial(); end if;
  begin
    select coalesce(jsonb_agg(jsonb_build_object(
             'name', j.jobname, 'schedule', j.schedule, 'active', j.active,
             'last_status', d.status, 'last_start', d.start_time,
             'last_ms', round(extract(epoch from (d.end_time - d.start_time)) * 1000),
             'failed_24h', (select count(*) from cron.job_run_details x
                             where x.jobid = j.jobid and x.status = 'failed'
                               and x.start_time > now() - interval '24 hours'))
             order by j.jobname), '[]'::jsonb)
      into v_jobs
      from cron.job j
      left join lateral (select * from cron.job_run_details r where r.jobid = j.jobid
                          order by r.start_time desc limit 1) d on true
     where j.jobname like 'formcraft-%';
  exception when undefined_table or invalid_schema_name or insufficient_privilege then
    v_jobs := '[]'::jsonb;
  end;
  return jsonb_build_object('ok', true, 'jobs', v_jobs,
    'email_60m', (select jsonb_build_object(
        'sent', count(*) filter (where status = 'sent'),
        'failed', count(*) filter (where status = 'failed'))
      from public.confirmation_email_log where created_at > now() - interval '60 minutes'),
    'drills', jsonb_build_object(
      'last_restore', (select max(tested_at) from private.restore_tests where succeeded),
      'last_drill', (select max(ran_at) from private.ops_drills)));
end;
$$;

/**
 * "It was me": closes a one-off alert (a sign-in from a new address, an
 * emergency approval, a change carried out) and records who and why.
 * Alerts about an ongoing condition close on their own once it's fixed.
 */
create function public.admin_ack_alert(p_id bigint, p_note text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff uuid := private.check_staff('ops.record');
  v_alert private.ops_alerts;
  v_note text := left(btrim(coalesce(p_note, '')), 500);
begin
  if v_staff is null then return private.denial(); end if;
  select * into v_alert from private.ops_alerts where id = p_id and resolved_at is null;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  if v_alert.kind !~ '^(staff_new_ip|emergency_approval|change_executed):' then
    return jsonb_build_object('ok', false, 'code', 'not_one_off');
  end if;
  if char_length(v_note) < 2 then
    return jsonb_build_object('ok', false, 'code', 'reason_required');
  end if;
  update private.ops_alerts set resolved_at = now() where id = p_id;
  perform private.log_admin_action(v_staff, 'ops.alert_acknowledged', 'succeeded', v_note,
    'ops_alert', p_id::text, null, null, jsonb_build_object('kind', v_alert.kind));
  return jsonb_build_object('ok', true);
end;
$$;

/** Open alerts with their ids, for Operations (admin_ops_health has none). */
create function public.admin_open_alerts()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff uuid := private.check_staff('ops.read');
begin
  if v_staff is null then return private.denial(); end if;
  return jsonb_build_object('ok', true, 'alerts', coalesce((
    select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'severity', a.severity,
                                        'message', a.message, 'details', a.details,
                                        'first_seen_at', a.first_seen_at,
                                        'last_seen_at', a.last_seen_at, 'seen', a.seen_count)
                     order by a.first_seen_at desc)
      from private.ops_alerts a where a.resolved_at is null), '[]'::jsonb));
end;
$$;

-- The audit trail as shown, for download (admin handoff §5.7): the same
-- filters as the feed, up to 5,000 entries, and the export itself is
-- recorded with how many rows left.
create function public.admin_export_audit(
  p_query text default null,
  p_staff uuid default null,
  p_changes_only boolean default true,
  p_since timestamptz default null,
  p_workspace uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '20s'
as $$
declare
  v_staff uuid := private.check_staff('audit.read');
  v_all jsonb := '[]'::jsonb;
  v_page jsonb;
  v_before bigint := null;
  v_n integer;
begin
  if v_staff is null then return private.denial(); end if;
  for i in 1..25 loop
    v_page := public.admin_audit_feed(200, v_before, p_query, p_staff, p_changes_only,
                                      p_since, p_workspace) -> 'entries';
    v_n := coalesce(jsonb_array_length(v_page), 0);
    exit when v_n = 0;
    v_all := v_all || v_page;
    v_before := (v_page -> (v_n - 1) ->> 'id')::bigint;
    exit when v_n < 200;
  end loop;
  perform private.log_admin_action(v_staff, 'audit.exported', 'succeeded', null, null, null,
    p_workspace, null, jsonb_build_object('rows', jsonb_array_length(v_all),
      'query', left(btrim(coalesce(p_query, '')), 120), 'changes_only', p_changes_only));
  return jsonb_build_object('ok', true, 'entries', v_all);
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Grants
-- ---------------------------------------------------------------------------

revoke all on function private.staff_zone(text) from public, anon, authenticated, service_role;
revoke all on function private.staff_customer_rows(text, text, text) from public, anon, authenticated, service_role;
revoke all on function private.staff_customer_in_view(text, text, text, text) from public, anon, authenticated, service_role;
revoke all on function private.is_test_form(text, text, text) from public, anon, authenticated, service_role;
revoke all on function private.change_context(text, text, text, jsonb) from public, anon, authenticated, service_role;
revoke all on function private.audit_is_view(text, text) from public, anon, authenticated, service_role;

revoke all on function public.admin_portal_counts() from public, anon;
revoke all on function public.admin_home(text) from public, anon;
revoke all on function public.admin_list_customers(text, text, text, text, text, integer, integer) from public, anon;
revoke all on function public.admin_export_customers(text, text, text, text) from public, anon;
revoke all on function public.admin_list_forms(text, text, boolean, text, boolean, integer, integer) from public, anon;
revoke all on function public.admin_form_detail(uuid) from public, anon;
revoke all on function public.admin_customer_activity(uuid, integer) from public, anon;
revoke all on function public.admin_audit_feed(integer, bigint, text, uuid, boolean, timestamptz, uuid) from public, anon;
revoke all on function public.admin_ops_jobs() from public, anon;
revoke all on function public.admin_ack_alert(bigint, text) from public, anon;
revoke all on function public.admin_open_alerts() from public, anon;
revoke all on function public.admin_export_audit(text, uuid, boolean, timestamptz, uuid) from public, anon;

grant execute on function public.admin_portal_counts() to authenticated;
grant execute on function public.admin_home(text) to authenticated;
grant execute on function public.admin_list_customers(text, text, text, text, text, integer, integer) to authenticated;
grant execute on function public.admin_export_customers(text, text, text, text) to authenticated;
grant execute on function public.admin_list_forms(text, text, boolean, text, boolean, integer, integer) to authenticated;
grant execute on function public.admin_form_detail(uuid) to authenticated;
grant execute on function public.admin_customer_activity(uuid, integer) to authenticated;
grant execute on function public.admin_audit_feed(integer, bigint, text, uuid, boolean, timestamptz, uuid) to authenticated;
grant execute on function public.admin_ops_jobs() to authenticated;
grant execute on function public.admin_ack_alert(bigint, text) to authenticated;
grant execute on function public.admin_open_alerts() to authenticated;
grant execute on function public.admin_export_audit(text, uuid, boolean, timestamptz, uuid) to authenticated;
