-- Round-two retest, staff portal: the nav badge and Home count an
-- overdue restore drill with the open alerts, as Operations does; and
-- opening a customer logs one "opened", not one per read; Usage's table
-- says which workspaces are agency clients. Safe to run
-- twice (create or replace; grants as before).

CREATE OR REPLACE FUNCTION public.admin_portal_counts()
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET statement_timeout TO '5s'
AS $function$
declare
  v_staff uuid := private.check_staff('portal.access');
  v_role text;
  v_out jsonb;
  v_drill_due timestamptz;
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
       where r.requested_by <> v_staff
         and ((r.status = 'pending'
               and private.staff_has(v_staff, rule.approve_permission)
               and v_role = any (rule.approver_roles))
              -- Approved and still to carry out, as Approvals' "Waiting
              -- for me" counts it (bug list HF-96).
              or (r.status = 'approved' and r.action <> 'staff.invite'
                  and private.staff_has(v_staff, rule.request_permission))));
  end if;
  if private.staff_has(v_staff, 'ops.read') then
    -- An overdue restore drill is an alert too, as Operations shows it:
    -- due 90 days after the last drill, or 7 after a failed one; none
    -- recorded yet isn't overdue (round-two retest).
    select t.tested_at + case when t.succeeded then interval '90 days'
                              else interval '7 days' end
      into v_drill_due
      from private.restore_tests t
     order by t.tested_at desc
     limit 1;
    v_out := v_out || jsonb_build_object(
      'alerts', (select count(*) from private.ops_alerts
                  where resolved_at is null and severity in ('critical', 'warning'))
                + case when v_drill_due < now() then 1 else 0 end,
      'drill_overdue', coalesce(v_drill_due < now(), false),
      'drill_due', v_drill_due);
  end if;
  if private.staff_has(v_staff, 'privacy.manage') then
    v_out := v_out || (
      select jsonb_build_object('privacy', count(*), 'privacy_oldest', min(received_at),
                                'privacy_next_due', min(due_at))
        from private.privacy_requests where status = 'open');
  end if;
  return v_out;
end;
$function$;

revoke all on function public.admin_portal_counts() from public, anon;
grant execute on function public.admin_portal_counts() to authenticated;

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
  -- One "opened" per visit (round-two retest: one open logged four):
  -- the page's title, prefetches and refreshes read it again within
  -- moments, so a repeat by the same staff member inside a minute isn't
  -- logged again.
  if not exists (
    select 1 from private.platform_audit_log l
     where l.target_type = 'workspace' and l.target_id = p_workspace_id::text
       and l.action = 'customer.viewed' and l.staff_id = v_staff
       and l.at > now() - interval '1 minute'
  ) then
    perform private.log_admin_action(
      v_staff, 'customer.viewed', 'succeeded', null, 'workspace', p_workspace_id::text,
      p_workspace_id, null, '{}'::jsonb);
  end if;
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

revoke all on function public.admin_customer_profile(uuid) from public, anon;
grant execute on function public.admin_customer_profile(uuid) to authenticated;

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
    -- kind: agency client workspaces are marked in the table, as the
    -- totals already set them apart (round-two retest).
    select w.id, w.name, w.plan_id, w.status, w.kind,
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

revoke all on function public.admin_resource_usage(text, integer) from public, anon;
grant execute on function public.admin_resource_usage(text, integer) to authenticated;
