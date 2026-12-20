-- Retest HF-92: the staff portal counts workspaces one way everywhere.
-- Client workspaces (an agency's) are counted apart on the Usage page,
-- so the Plans tiles and "Workspaces by status" leave them out too, as
-- "Workspaces by plan" already does. Approval history is sorted by the
-- date each row shows (done, declined, expired or withdrawn), so page 2
-- carries on in order. A customer's Forms tile splits live forms the
-- way the Forms list does (closed, paused). One Usage visit is one audit
-- entry: the resource list no longer logs its own. Safe to run twice.

CREATE OR REPLACE FUNCTION public.admin_list_plans()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET statement_timeout TO '5s'
AS $function$
declare
  v_staff uuid := private.check_staff('plans.read');
begin
  if v_staff is null then return private.denial(); end if;
  return jsonb_build_object('ok', true,
    'plans', coalesce((select jsonb_agg(jsonb_build_object(
      'id', p.id, 'name', p.name, 'sort_order', p.sort_order, 'entitlements', p.entitlements,
      'monthly_usd', p.monthly_usd, 'is_public', p.is_public,
      'workspaces', (select count(*) from public.workspaces w
                     where w.plan_id = p.id and w.kind <> 'client'))
      order by p.sort_order) from public.plans p), '[]'::jsonb),
    'keys', (select jsonb_agg(jsonb_build_object('key', k.key, 'kind', k.kind))
             from private.entitlement_kinds() k));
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
                  select status, count(*) as n from public.workspaces where kind <> 'client' group by 1) s), '{}'::jsonb)
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_list_change_requests(p_status text DEFAULT 'pending'::text, p_limit integer DEFAULT 100, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET statement_timeout TO '5s'
AS $function$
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
  return jsonb_build_object('ok', true,
    -- How many there are in all, for paging History (bug list AP-3).
    'total', (select count(*) from private.change_requests c
               where case p_status
                       when 'mine' then c.requested_by = v_staff and c.status in ('pending', 'approved')
                       when 'history' then c.status in ('rejected', 'executed', 'expired', 'withdrawn')
                       else p_status is null or c.status = p_status end),
    'requests', coalesce((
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
    ) order by coalesce(r.executed_at, r.decided_at,
                      case when r.status = 'expired' then r.expires_at else r.requested_at end) desc, r.id)
    from (select * from private.change_requests c
           where case p_status
                   when 'mine' then c.requested_by = v_staff and c.status in ('pending', 'approved')
                   when 'history' then c.status in ('rejected', 'executed', 'expired', 'withdrawn')
                   else p_status is null or c.status = p_status end
           order by coalesce(c.executed_at, c.decided_at,
                      case when c.status = 'expired' then c.expires_at else c.requested_at end) desc, c.id
           limit least(greatest(coalesce(p_limit, 100), 1), 100)
           offset greatest(coalesce(p_offset, 0), 0)) r
    left join lateral private.change_rules(r.action) rule on true
  ), '[]'::jsonb));
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_customer_profile(p_workspace_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET statement_timeout TO '8s'
AS $function$
declare
  v_staff uuid := private.check_staff('customers.read');
  v_ws public.workspaces;
  v_period date := date_trunc('month', now() at time zone 'UTC')::date;
begin
  if v_staff is null then return private.denial(); end if;
  select * into v_ws from public.workspaces where id = p_workspace_id;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  perform private.log_admin_action(
    v_staff, 'customer.viewed', 'succeeded', null, 'workspace', p_workspace_id::text,
    p_workspace_id, null, '{}'::jsonb);
  return jsonb_build_object(
    'ok', true,
    'workspace', jsonb_build_object(
      'id', v_ws.id, 'name', v_ws.name, 'slug', v_ws.slug, 'created_at', v_ws.created_at,
      'plan_id', v_ws.plan_id, 'overrides', v_ws.entitlement_overrides,
      'status', v_ws.status, 'status_message', v_ws.status_message,
      'status_changed_at', v_ws.status_changed_at),
    'plan', (select jsonb_build_object('id', p.id, 'name', p.name, 'entitlements', p.entitlements)
             from public.plans p where p.id = v_ws.plan_id),
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
        'email', u.email, 'role', m.role, 'joined_at', m.created_at,
        'last_sign_in_at', u.last_sign_in_at,
        'second_factor', exists (
          select 1 from auth.mfa_factors f where f.user_id = u.id and f.status = 'verified'))
        order by m.created_at)
      from public.workspace_members m join auth.users u on u.id = m.user_id
      where m.workspace_id = p_workspace_id), '[]'::jsonb),
    'usage', coalesce((
      select jsonb_object_agg(c.metric, c.value) from public.usage_counters c
      where c.workspace_id = p_workspace_id and c.period_start = v_period), '{}'::jsonb),
    'counts', jsonb_build_object(
      'forms', (select count(*) from public.forms f
                where f.workspace_id = p_workspace_id and f.deleted_at is null),
      'live_forms', (select count(*) from public.forms f
                     join public.form_versions v on v.form_id = f.id and v.status = 'published'
                     where f.workspace_id = p_workspace_id and f.deleted_at is null),
      -- Of the live ones, as the Forms list splits them (retest N-12).
      'paused_forms', (select count(*) from public.forms f
                       where f.workspace_id = p_workspace_id and f.deleted_at is null
                         and f.staff_paused_at is not null
                         and exists (select 1 from public.form_versions v
                                     where v.form_id = f.id and v.status = 'published')),
      'closed_forms', (select count(*) from public.forms f
                       where f.workspace_id = p_workspace_id and f.deleted_at is null
                         and f.staff_paused_at is null
                         and f.closes_at is not null and f.closes_at <= now()
                         and exists (select 1 from public.form_versions v
                                     where v.form_id = f.id and v.status = 'published')),
      'responses', (select count(*) from public.responses r join public.forms f on f.id = r.form_id
                    where f.workspace_id = p_workspace_id and r.status = 'completed'
                      and not r.is_preview),
      'responses_30d', (select count(*) from public.responses r
                        join public.forms f on f.id = r.form_id
                        where f.workspace_id = p_workspace_id and r.status = 'completed'
                          and not r.is_preview and r.completed_at > now() - interval '30 days'),
      'storage_bytes', (select coalesce(sum(up.size_bytes), 0) from public.uploads up
                        join public.responses r on r.id = up.response_id
                        join public.forms f on f.id = r.form_id
                        where f.workspace_id = p_workspace_id and up.status <> 'deleted')),
    'integrations', jsonb_build_object(
      'webhooks', coalesce((select jsonb_object_agg(k.kind, k.n) from (
                    select we.kind, count(*) as n from public.webhook_endpoints we
                    join public.forms f on f.id = we.form_id
                    where f.workspace_id = p_workspace_id group by we.kind) k), '{}'::jsonb),
      'connections', coalesce((select jsonb_agg(distinct c.provider)
                      from public.integration_credentials c
                      where c.workspace_id = p_workspace_id), '[]'::jsonb),
      'custom_domains', coalesce((select jsonb_agg(d.hostname) from public.custom_domains d
                         where d.workspace_id = p_workspace_id), '[]'::jsonb)),
    'recent_activity', coalesce((
      select jsonb_agg(jsonb_build_object('at', a.created_at, 'action', a.action,
                                          'outcome', a.outcome) order by a.created_at desc)
      from (select * from public.audit_logs a where a.workspace_id = p_workspace_id
            order by a.created_at desc limit 20) a), '[]'::jsonb),
    'requests', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'action', r.action, 'status', r.status,
                                          'requested_at', r.requested_at, 'payload', r.payload)
                       order by r.requested_at desc)
      from private.change_requests r
      where r.target_type = 'workspace' and r.target_id = p_workspace_id::text), '[]'::jsonb)
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_resource_usage(p_sort text DEFAULT 'responses'::text, p_limit integer DEFAULT 25)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET statement_timeout TO '10s'
AS $function$
declare
  v_staff uuid := private.check_staff('ops.read');
  v_month date := date_trunc('month', now() at time zone 'UTC')::date;
  v_rows jsonb;
begin
  if v_staff is null then return private.denial(); end if;
  if coalesce(p_sort, '') not in ('responses', 'ai_credits', 'storage', 'forms') then
    return jsonb_build_object('ok', false, 'code', 'bad_sort');
  end if;
  with usage as (
    select w.id, w.name, w.plan_id, w.status,
      coalesce((select value from public.usage_counters c where c.workspace_id = w.id
                and c.metric = 'completed_responses' and c.period_start = v_month), 0) as responses,
      coalesce((select value from public.usage_counters c where c.workspace_id = w.id
                and c.metric = 'ai_credits' and c.period_start = v_month), 0) as ai_credits,
      coalesce((select sum(up.size_bytes) from public.uploads up
                join public.responses r on r.id = up.response_id
                join public.forms f on f.id = r.form_id
                where f.workspace_id = w.id and up.status <> 'deleted'), 0) as storage,
      (select count(*) from public.forms f where f.workspace_id = w.id and f.deleted_at is null)
        as forms
    from public.workspaces w
  )
  select coalesce(jsonb_agg(to_jsonb(u) order by case p_sort
      when 'responses' then u.responses when 'ai_credits' then u.ai_credits
      when 'storage' then u.storage else u.forms end desc), '[]'::jsonb)
    into v_rows
  from (select * from usage order by case p_sort
      when 'responses' then responses when 'ai_credits' then ai_credits
      when 'storage' then storage else forms end desc
    limit least(greatest(coalesce(p_limit, 25), 1), 100)) u;
  -- The Usage page logs the visit once (reports.usage_viewed; retest N-15).
  return jsonb_build_object('ok', true, 'workspaces', v_rows);
end;
$function$;
