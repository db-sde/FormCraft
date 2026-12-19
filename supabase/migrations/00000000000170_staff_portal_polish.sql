-- Staff portal polish (bug list HF-96). Safe to run twice: every
-- function is replaced whole, an old signature is dropped before its new
-- one is made, and the grants are given again.

-- Sign-in events: "Changes only" in the audit trail leaves them out with
-- page views (AU-2). They keep their own "Sign-in" type there.
create or replace function private.audit_is_sign_in(p_action text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_action ~ '^staff\.(sign_in|sign_out|step_up|locked_out|new_ip|session_expired)$';
$$;
revoke all on function private.audit_is_sign_in(text) from public, anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.admin_audit_feed(p_limit integer DEFAULT 50, p_before bigint DEFAULT NULL::bigint, p_query text DEFAULT NULL::text, p_staff uuid DEFAULT NULL::uuid, p_changes_only boolean DEFAULT true, p_since timestamp with time zone DEFAULT NULL::timestamp with time zone, p_workspace uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET statement_timeout TO '8s'
AS $function$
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
               msg.subject as target_message_subject,
               case msg.audience ->> 'type'
                 when 'all' then 'every workspace'
                 when 'plans' then 'workspaces on ' || (
                   select string_agg(x, ', ') from jsonb_array_elements_text(msg.audience -> 'plans') x)
                 when 'workspaces' then (
                   select string_agg(coalesce(ws.name, 'a removed workspace'), ', ')
                     || case when jsonb_array_length(msg.audience -> 'ids') > 3
                             then ' and ' || (jsonb_array_length(msg.audience -> 'ids') - 3) || ' more'
                             else '' end
                   from (select x from jsonb_array_elements_text(msg.audience -> 'ids') x limit 3) ids
                   left join public.workspaces ws on ws.id::text = ids.x)
               end as target_message_audience,
               private.audit_is_view(l.action, l.outcome) as is_view
        from private.platform_audit_log l
        left join private.staff_members m on m.user_id = l.staff_id
        left join public.workspaces w on w.id = l.workspace_id
        left join auth.users su on su.id = l.staff_id
        left join auth.users au on au.id = l.actor_user_id
        left join private.messages msg
          on l.target_type = 'message' and msg.id::text = l.target_id
        where (p_before is null or l.id < p_before)
          and (p_since is null or l.at >= p_since)
          and (p_staff is null or l.staff_id = p_staff)
          and (p_workspace is null or l.workspace_id = p_workspace
               or (l.target_type = 'workspace' and l.target_id = p_workspace::text))
          and (not coalesce(p_changes_only, true)
               or not (private.audit_is_view(l.action, l.outcome) or private.audit_is_sign_in(l.action)))
          and (v_q = '' or lower(coalesce(m.display_name, '')) like '%' || v_q || '%'
               or lower(coalesce(su.email, au.email, '')) like '%' || v_q || '%'
               or lower(coalesce(w.name, '')) like '%' || v_q || '%'
               or lower(coalesce(l.target_id, '')) = v_q
               or lower(coalesce(l.reason, '')) like '%' || v_q || '%'
               or lower(coalesce(msg.subject, '')) like '%' || v_q || '%'
               or (replace(replace(l.action, '.', ' '), '_', ' ')
                   || case split_part(l.action, '.', 1)
                        when 'feature' then ' switch'
                        when 'message' then ' notice'
                        when 'change' then ' approval request'
                        when 'privacy' then ' privacy request'
                        when 'ops' then ' operations'
                        when 'staff' then ' staff'
                        else '' end) like '%' || v_q || '%'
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
    'hidden_sign_ins', case when coalesce(p_changes_only, true) then (
        select count(*) from private.platform_audit_log l
         where (p_since is null or l.at >= p_since)
           and (p_staff is null or l.staff_id = p_staff)
           and (p_workspace is null or l.workspace_id = p_workspace)
           and private.audit_is_sign_in(l.action)) else 0 end,
    'staff', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', s.user_id, 'display_name', s.display_name)
                       order by s.display_name)
      from private.staff_members s), '[]'::jsonb));
end;
$function$;

-- The sidebar's approvals count is what "Waiting for me" counts.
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
$function$;

-- A customer's activity a page at a time (CD-7), with what the sentences
-- need: who did it (staff or a person), the reason, plans and statuses.
drop function if exists public.admin_customer_activity(uuid, integer);
CREATE OR REPLACE FUNCTION public.admin_customer_activity(p_workspace_id uuid, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET statement_timeout TO '5s'
AS $function$
declare
  v_staff uuid := private.check_staff('customers.read');
begin
  if v_staff is null then return private.denial(); end if;
  return jsonb_build_object('ok', true,
    'total', (select count(*) from public.audit_logs x where x.workspace_id = p_workspace_id),
    'activity', coalesce((
    select jsonb_agg(jsonb_build_object(
             'at', a.created_at, 'action', a.action, 'outcome', a.outcome,
             'actor_email', coalesce(u.email, a.actor_email), 'actor_role', m.role,
             'actor_type', a.actor_type, 'reason', a.reason,
             -- Only the words a sentence needs: plans, statuses, days.
             'details', coalesce((
               select jsonb_object_agg(k.key, k.value)
                 from jsonb_each(a.metadata) k
                where k.key in ('from', 'to', 'days', 'status')
                  and jsonb_typeof(k.value) in ('string', 'number')), '{}'::jsonb),
             'form_title', case when a.target_type = 'form'
                                then (select f.title from public.forms f where f.id::text = a.target_id) end,
             'target_email', case when a.target_type in ('member', 'user', 'invitation')
                                  then (select t.email from auth.users t where t.id::text = a.target_id) end)
           order by a.created_at desc, a.id desc)
      from (select * from public.audit_logs x where x.workspace_id = p_workspace_id
             order by x.created_at desc, x.id desc
             limit least(greatest(coalesce(p_limit, 20), 1), 100)
             offset greatest(coalesce(p_offset, 0), 0)) a
      left join auth.users u on u.id = a.actor_id
      left join public.workspace_members m on m.workspace_id = a.workspace_id and m.user_id = a.actor_id),
    '[]'::jsonb));
end;
$function$;

-- Approvals' History a page at a time (AP-3).
drop function if exists public.admin_list_change_requests(text);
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
    ) order by coalesce(r.decided_at, r.requested_at) desc, r.id)
    from (select * from private.change_requests c
           where case p_status
                   when 'mine' then c.requested_by = v_staff and c.status in ('pending', 'approved')
                   when 'history' then c.status in ('rejected', 'executed', 'expired', 'withdrawn')
                   else p_status is null or c.status = p_status end
           order by coalesce(c.decided_at, c.requested_at) desc, c.id
           limit least(greatest(coalesce(p_limit, 100), 1), 100)
           offset greatest(coalesce(p_offset, 0), 0)) r
    left join lateral private.change_rules(r.action) rule on true
  ), '[]'::jsonb));
end;
$function$;

-- The workspace's name for the page title and trail (RS-8).
CREATE OR REPLACE FUNCTION public.admin_customer_responses(p_workspace_id uuid, p_form_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET statement_timeout TO '8s'
AS $function$
declare
  v_staff uuid := private.check_staff('responses.read');
  v_grant private.staff_access_grants;
begin
  if v_staff is null then return private.denial(); end if;
  select * into v_grant from private.staff_access_grants g
   where g.staff_id = v_staff and g.workspace_id = p_workspace_id and g.scope = 'responses'
     and g.expires_at > now()
   order by g.expires_at desc limit 1;
  if v_grant.id is null then
    return jsonb_build_object('ok', false, 'code', 'reason_needed',
      'workspace_name', (select w.name from public.workspaces w where w.id = p_workspace_id));
  end if;
  if p_form_id is null then
    return jsonb_build_object('ok', true, 'until', v_grant.expires_at, 'reason', v_grant.reason,
      'workspace_name', (select w.name from public.workspaces w where w.id = p_workspace_id),
      'forms', coalesce((
        select jsonb_agg(jsonb_build_object('id', f.id, 'title', f.title,
          'responses', (select count(*) from public.responses r
                         where r.form_id = f.id and r.status = 'completed'
                           and not r.is_preview))
          order by f.created_at desc)
          from public.forms f
         where f.workspace_id = p_workspace_id and f.deleted_at is null), '[]'::jsonb));
  end if;
  if not exists (select 1 from public.forms f where f.id = p_form_id and f.workspace_id = p_workspace_id) then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  perform private.log_admin_action(
    v_staff, 'customer.responses_read', 'succeeded', v_grant.reason, 'form',
    p_form_id::text, p_workspace_id, null, '{}'::jsonb);
  return jsonb_build_object('ok', true, 'until', v_grant.expires_at, 'reason', v_grant.reason,
    'workspace_name', (select w.name from public.workspaces w where w.id = p_workspace_id),
    'questions', coalesce((
      select v.schema -> 'questions' from public.form_versions v
       where v.form_id = p_form_id order by v.version_number desc limit 1), '[]'::jsonb),
    'responses', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'completed_at', r.completed_at,
        'answers', coalesce((select jsonb_object_agg(a.question_id, a.value)
                               from public.answers a where a.response_id = r.id), '{}'::jsonb))
        order by r.completed_at desc)
        from (select * from public.responses r
               where r.form_id = p_form_id and r.status = 'completed'
                 and not r.is_preview
               order by r.completed_at desc limit 25) r), '[]'::jsonb));
end;
$function$;

-- What ending a trial goes back to, so "End trial" can ask for exactly
-- that through the usual plan change request (PL-11).
CREATE OR REPLACE FUNCTION public.admin_workspace_trial(p_workspace_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_staff uuid := private.check_staff('customers.read');
  v_ws public.workspaces;
begin
  if v_staff is null then return private.denial(); end if;
  select * into v_ws from public.workspaces where id = p_workspace_id;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  -- Paying customers can't be put on a trial, so the plan form needs it too.
  return jsonb_build_object('ok', true,
    'paying', private.workspace_pays(v_ws.id),
    'trial',
    case when v_ws.trial_ends_at is null then null
         else jsonb_build_object(
           'ends_at', v_ws.trial_ends_at,
           'return_plan_id', coalesce(v_ws.trial_return_plan, 'free'),
           'return_plan_name', (select p.name from public.plans p
                                 where p.id = coalesce(v_ws.trial_return_plan, 'free')),
           'return_overrides', coalesce(v_ws.trial_return_overrides, '{}'::jsonb))
    end);
end;
$function$;

-- A plan change keeps only the limits it changed in the trail (PN-6).
CREATE OR REPLACE FUNCTION public.admin_apply_change(p_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET statement_timeout TO '5s'
AS $function$
declare
  v_req private.change_requests;
  v_rule record;
  v_staff uuid;
  v_ws public.workspaces;
  v_p jsonb;
  v_days integer;
  v_before jsonb;
  v_log jsonb;
begin
  -- Staff at all before anything is read; then the action's own permission.
  v_staff := private.check_staff('portal.access');
  if v_staff is null then return private.denial(); end if;
  select * into v_req from private.change_requests where id = p_request_id;
  if not found or v_req.action not in ('workspace.status', 'workspace.plan', 'plan.update') then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  select * into v_rule from private.change_rules(v_req.action);
  -- Whoever may ask for it may carry out the approved change.
  v_staff := private.check_staff(v_rule.request_permission, true);
  if v_staff is null then return private.denial(); end if;
  if private.consume_approval(p_request_id, v_req.action, v_req.target_id, v_req.payload) is null then
    perform private.log_admin_action(
      v_staff, v_req.action, 'denied', 'no approved request', v_req.target_type,
      v_req.target_id, null, p_request_id, '{}'::jsonb);
    return jsonb_build_object('ok', false, 'code', 'approval_required');
  end if;
  v_p := v_req.payload;
  perform pg_catalog.set_config('formcraft.admin_apply', 'on', true);

  if v_req.action = 'plan.update' then
    if not private.valid_entitlements(v_p -> 'entitlements')
       or not exists (select 1 from public.plans where id = v_req.target_id) then
      raise exception 'invalid_entitlements' using errcode = 'P0001';
    end if;
    select entitlements into v_before from public.plans where id = v_req.target_id;
    update public.plans set entitlements = v_p -> 'entitlements' where id = v_req.target_id;
    -- The trail keeps only what changed, before and after, not the
    -- plan's whole set of limits (bug list PN-6).
    v_log := jsonb_build_object(
      'entitlements', coalesce((
        select jsonb_object_agg(e.key, e.value)
          from jsonb_each(v_p -> 'entitlements') e
         where v_before -> e.key is distinct from e.value), '{}'::jsonb),
      'before', coalesce((
        select jsonb_object_agg(e.key, coalesce(v_before -> e.key, 'null'::jsonb))
          from jsonb_each(v_p -> 'entitlements') e
         where v_before -> e.key is distinct from e.value), '{}'::jsonb));
  else
    select * into v_ws from public.workspaces where id = v_req.target_id::uuid for update;
    if not found then raise exception 'workspace_not_found' using errcode = 'P0001'; end if;
    if v_req.action = 'workspace.status' then
      if coalesce(v_p ->> 'status', '') not in ('active', 'restricted', 'suspended') then
        raise exception 'invalid_status' using errcode = 'P0001';
      end if;
      update public.workspaces
         set status = v_p ->> 'status',
             status_message = nullif(left(btrim(coalesce(v_p ->> 'message', '')), 500), ''),
             status_changed_at = now()
       where id = v_ws.id;
    else
      if not exists (select 1 from public.plans where id = v_p ->> 'plan_id')
         or not private.valid_entitlements(coalesce(v_p -> 'overrides', '{}'::jsonb)) then
        raise exception 'invalid_plan' using errcode = 'P0001';
      end if;
      if v_p ? 'trial_days' then
        v_days := (v_p ->> 'trial_days')::integer;
        if v_days not between 1 and 30 or v_p ->> 'plan_id' = 'free'
           or private.workspace_pays(v_ws.id) then
          raise exception 'invalid_trial' using errcode = 'P0001';
        end if;
        -- Starting a trial keeps where to go back to; extending one keeps
        -- the plan from before the first.
        perform pg_catalog.set_config('formcraft.trial_start', 'on', true);
        update public.workspaces
           set plan_id = v_p ->> 'plan_id',
               entitlement_overrides = coalesce(v_p -> 'overrides', '{}'::jsonb),
               trial_ends_at = now() + make_interval(days => v_days),
               trial_return_plan = case when v_ws.trial_ends_at is not null
                                        then v_ws.trial_return_plan else v_ws.plan_id end,
               trial_return_overrides = case when v_ws.trial_ends_at is not null
                                             then v_ws.trial_return_overrides
                                             else v_ws.entitlement_overrides end
         where id = v_ws.id;
        perform pg_catalog.set_config('formcraft.trial_start', 'off', true);
      else
        update public.workspaces
           set plan_id = v_p ->> 'plan_id',
               entitlement_overrides = coalesce(v_p -> 'overrides', '{}'::jsonb)
         where id = v_ws.id;
      end if;
    end if;
    -- The customer sees what Haikuform staff did to their account.
    insert into public.audit_logs (workspace_id, actor_id, action, target_type, target_id,
                                   metadata, reason, outcome)
    values (v_ws.id, null,
            case when v_req.action = 'workspace.status' then 'support.status_changed'
                 when v_p ? 'trial_days' then 'support.trial_started'
                 else 'support.plan_changed' end,
            'workspace', v_ws.id::text,
            jsonb_build_object('by', 'Haikuform support') ||
              case when v_req.action = 'workspace.status'
                then jsonb_build_object('from', v_ws.status, 'to', v_p ->> 'status')
                when v_p ? 'trial_days'
                then jsonb_build_object('from', v_ws.plan_id, 'to', v_p ->> 'plan_id',
                                        'days', v_days)
                else jsonb_build_object('from', v_ws.plan_id, 'to', v_p ->> 'plan_id') end,
            null, 'succeeded');
  end if;

  perform private.log_admin_action(
    v_staff, v_req.action, 'succeeded', v_req.reason, v_req.target_type, v_req.target_id,
    case when v_req.target_type = 'workspace' then v_req.target_id::uuid end,
    p_request_id, coalesce(v_log, v_p));
  return jsonb_build_object('ok', true);
end;
$function$;

revoke all on function public.admin_audit_feed(integer, bigint, text, uuid, boolean, timestamptz, uuid) from public, anon;
revoke all on function public.admin_portal_counts() from public, anon;
revoke all on function public.admin_customer_activity(uuid, integer, integer) from public, anon;
revoke all on function public.admin_list_change_requests(text, integer, integer) from public, anon;
revoke all on function public.admin_customer_responses(uuid, uuid) from public, anon;
revoke all on function public.admin_workspace_trial(uuid) from public, anon;
revoke all on function public.admin_apply_change(uuid) from public, anon;
grant execute on function public.admin_audit_feed(integer, bigint, text, uuid, boolean, timestamptz, uuid) to authenticated;
grant execute on function public.admin_portal_counts() to authenticated;
grant execute on function public.admin_customer_activity(uuid, integer, integer) to authenticated;
grant execute on function public.admin_list_change_requests(text, integer, integer) to authenticated;
grant execute on function public.admin_customer_responses(uuid, uuid) to authenticated;
grant execute on function public.admin_workspace_trial(uuid) to authenticated;
grant execute on function public.admin_apply_change(uuid) to authenticated;
