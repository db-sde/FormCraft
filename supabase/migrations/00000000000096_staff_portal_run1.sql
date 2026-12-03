-- Staff portal QA run 1 (admin-run1, 3 Dec 2026; DECISIONS.md):
--
-- * A disabled staff account can be switched back on ("staff.enable",
--   approved like the other staff changes). A role change for a disabled
--   account is refused instead of applying without effect.
-- * Every request is checked when it's made, not only when it's carried
--   out: nobody asks to change their own account, the last active owner
--   can't be disabled or demoted, plan overrides must be valid numbers,
--   a request that changes nothing is refused, and only one request per
--   change can be open at a time.
-- * Rejecting needs a reason; approving can carry a note. Both are kept
--   with the request and in the audit trail, with who asked.
-- * A requester can withdraw their own request; cancelling a notice
--   withdraws its request to send.
-- * Expired requests are written to the audit trail (change.expired), from
--   the 5-minute operations job and whenever requests are listed.
-- * Staff sign-ins, sign-outs, wrong passwords, wrong codes and lock-outs
--   are written to the audit trail (by the server, service role only).
-- * The audit trail names who did each thing and can be filtered.
-- * Approvals say who may decide each request, so the portal shows the
--   buttons only to them.
-- * An erasure closes the person's other open privacy requests.
-- * A notice's audience can be counted before it's saved.

-- ---------------------------------------------------------------------------
-- 1. Requests: a "withdrawn" state, and re-enabling staff
-- ---------------------------------------------------------------------------

alter table private.change_requests drop constraint change_requests_status_check;
alter table private.change_requests add constraint change_requests_status_check
  check (status in ('pending', 'approved', 'rejected', 'executed', 'expired', 'withdrawn'));

create or replace function private.change_rules(p_action text)
returns table (request_permission text, approve_permission text, approver_roles text[])
language sql
immutable
set search_path = ''
as $$
  select r.request_permission, r.approve_permission, r.approver_roles from (values
    ('staff.add', 'staff.manage', 'approvals.decide', array['owner', 'admin']),
    ('staff.set_role', 'staff.manage', 'approvals.decide', array['owner', 'admin']),
    ('staff.disable', 'staff.manage', 'approvals.decide', array['owner', 'admin']),
    ('staff.enable', 'staff.manage', 'approvals.decide', array['owner', 'admin']),
    ('staff.invite', 'staff.manage', 'approvals.decide', array['owner', 'admin']),
    ('workspace.status', 'customers.status', 'approvals.decide', array['owner', 'admin']),
    ('workspace.plan', 'plans.change', 'approvals.decide', array['owner', 'admin', 'billing']),
    ('plan.update', 'plans.change', 'approvals.decide', array['owner', 'admin']),
    ('ai.settings', 'ai.settings', 'approvals.decide', array['owner', 'admin']),
    ('privacy.erase', 'privacy.manage', 'approvals.decide', array['owner', 'admin', 'privacy']),
    ('message.send', 'comms.send', 'approvals.decide', array['owner', 'admin'])
  ) r(action, request_permission, approve_permission, approver_roles)
  where r.action = p_action;
$$;

-- ---------------------------------------------------------------------------
-- 2. Checking a request when it's made
-- ---------------------------------------------------------------------------

/** Plan overrides or entitlements a person could mean: known keys, true or
 * false for features, and for limits a whole number from 0 to 10 million
 * (or null for unlimited). Tighter than what carrying out accepts. */
create function private.sensible_entitlements(p jsonb)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select private.valid_entitlements(p) and not exists (
    select 1 from jsonb_each(p) e
    where jsonb_typeof(e.value) = 'number' and (e.value #>> '{}')::numeric > 10000000
  );
$$;

/** Why this request can't be made, or null when it can. */
create function private.change_problem(
  p_action text,
  p_target_type text,
  p_target_id text,
  p_payload jsonb,
  p_staff uuid
)
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_member private.staff_members;
  v_target uuid;
  v_ws public.workspaces;
  v_role text := p_payload ->> 'role';
  v_owners integer;
begin
  -- One open request per change (per staff account, for staff changes).
  if exists (
    select 1 from private.change_requests r
     where r.target_id = p_target_id
       and r.status in ('pending', 'approved') and r.expires_at > now()
       and (r.action = p_action
            or (p_target_type = 'staff' and r.target_type = 'staff'))
  ) then
    return 'request_open';
  end if;

  if p_target_type = 'staff' then
    if p_target_id !~ '^[0-9a-f-]{36}$' then return 'not_found'; end if;
    v_target := p_target_id::uuid;
    if v_target = p_staff then return 'self'; end if;
    select * into v_member from private.staff_members where user_id = v_target;
    select count(*) into v_owners from private.staff_members
     where role = 'owner' and status = 'active' and user_id <> v_target;
    if p_action = 'staff.add' then
      if v_member.user_id is not null then
        return case when v_member.status = 'disabled' then 'staff_disabled' else 'already_staff' end;
      end if;
      if not exists (select 1 from auth.users where id = v_target) then return 'not_found'; end if;
      if exists (select 1 from public.workspace_members where user_id = v_target) then
        return 'customer_account';
      end if;
      if v_role is null or v_role not in ('owner', 'admin', 'support', 'billing', 'privacy', 'read_only') then
        return 'bad_role';
      end if;
    else
      if v_member.user_id is null then return 'not_staff'; end if;
      if p_action = 'staff.set_role' then
        if v_member.status = 'disabled' then return 'staff_disabled'; end if;
        if v_role is null or v_role not in ('owner', 'admin', 'support', 'billing', 'privacy', 'read_only') then
          return 'bad_role';
        end if;
        if v_role = v_member.role then return 'no_change'; end if;
        if v_member.role = 'owner' and v_owners = 0 then return 'last_owner'; end if;
      elsif p_action = 'staff.disable' then
        if v_member.status = 'disabled' then return 'already_disabled'; end if;
        if v_member.role = 'owner' and v_owners = 0 then return 'last_owner'; end if;
      elsif p_action = 'staff.enable' then
        if v_member.status = 'active' then return 'already_active'; end if;
      end if;
    end if;
  elsif p_target_type = 'workspace' then
    if p_target_id !~ '^[0-9a-f-]{36}$' then return 'not_found'; end if;
    select * into v_ws from public.workspaces where id = p_target_id::uuid;
    if not found then return 'not_found'; end if;
    if p_action = 'workspace.status' then
      if coalesce(p_payload ->> 'status', '') not in ('active', 'restricted', 'suspended') then
        return 'bad_status';
      end if;
      if p_payload ->> 'status' = v_ws.status
         and nullif(btrim(coalesce(p_payload ->> 'message', '')), '')
             is not distinct from v_ws.status_message then
        return 'no_change';
      end if;
    elsif p_action = 'workspace.plan' then
      if not exists (select 1 from public.plans where id = p_payload ->> 'plan_id') then
        return 'bad_plan';
      end if;
      if not private.sensible_entitlements(coalesce(p_payload -> 'overrides', '{}'::jsonb)) then
        return 'bad_overrides';
      end if;
      if p_payload ->> 'plan_id' = v_ws.plan_id
         and coalesce(p_payload -> 'overrides', '{}'::jsonb) = v_ws.entitlement_overrides then
        return 'no_change';
      end if;
    end if;
  elsif p_action = 'plan.update' then
    if not exists (select 1 from public.plans where id = p_target_id) then return 'bad_plan'; end if;
    if not private.sensible_entitlements(p_payload -> 'entitlements') then
      return 'bad_overrides';
    end if;
  end if;
  return null;
end;
$$;

create or replace function public.admin_request_change(
  p_action text,
  p_target_type text,
  p_target_id text,
  p_payload jsonb,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '5s'
as $$
declare
  v_rule record;
  v_staff uuid;
  v_id uuid;
  v_problem text;
begin
  select * into v_rule from private.change_rules(p_action);
  if not found or p_action = 'staff.invite' then
    return jsonb_build_object('ok', false, 'code', 'unknown_action');
  end if;
  v_staff := private.check_staff(v_rule.request_permission);
  if v_staff is null then return private.denial(); end if;
  if char_length(btrim(coalesce(p_reason, ''))) not between 5 and 500 then
    return jsonb_build_object('ok', false, 'code', 'reason_required');
  end if;
  perform private.expire_change_requests();
  v_problem := private.change_problem(
    p_action, p_target_type, p_target_id, coalesce(p_payload, '{}'::jsonb), v_staff);
  if v_problem is not null then
    perform private.log_admin_action(
      v_staff, 'change.requested', 'denied', btrim(p_reason), p_target_type, p_target_id,
      null, null, jsonb_build_object('action', p_action, 'why', v_problem));
    return jsonb_build_object('ok', false, 'code', 'invalid', 'why', v_problem);
  end if;
  insert into private.change_requests (
    action, target_type, target_id, payload, payload_hash, reason, requested_by
  ) values (
    p_action, p_target_type, p_target_id, coalesce(p_payload, '{}'::jsonb),
    pg_catalog.sha256(convert_to(coalesce(p_payload, '{}'::jsonb)::text, 'UTF8')),
    btrim(p_reason), v_staff
  ) returning id into v_id;
  perform private.log_admin_action(
    v_staff, 'change.requested', 'succeeded', btrim(p_reason), p_target_type, p_target_id,
    case when p_target_type = 'workspace' then p_target_id::uuid end, v_id,
    jsonb_build_object('action', p_action, 'payload', coalesce(p_payload, '{}'::jsonb)));
  return jsonb_build_object('ok', true, 'id', v_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Expiry, written down
-- ---------------------------------------------------------------------------

/** Marks requests past their time as expired, each with an audit entry.
 * Returns how many. */
create function private.expire_change_requests()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
  v_count integer := 0;
begin
  for r in
    update private.change_requests set status = 'expired'
     where status in ('pending', 'approved') and expires_at <= now()
    returning id, action, target_type, target_id, requested_by, status
  loop
    perform private.log_admin_action(
      null, 'change.expired', 'succeeded', null, r.target_type, r.target_id,
      case when r.target_type = 'workspace' then r.target_id::uuid end, r.id,
      jsonb_build_object('action', r.action, 'requested_by', r.requested_by));
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

/** For the 5-minute operations job (service role). */
create function public.ops_expire_change_requests()
returns integer
language sql
security definer
set search_path = ''
as $$ select private.expire_change_requests(); $$;

-- ---------------------------------------------------------------------------
-- 4. Deciding: a reason to reject, a note to approve; withdrawing
-- ---------------------------------------------------------------------------

create or replace function public.admin_decide_change(p_id uuid, p_approve boolean, p_note text)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '5s'
as $$
declare
  v_req private.change_requests;
  v_rule record;
  v_staff uuid;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
begin
  -- Approving is a high-risk act itself: a code from the last 10 minutes.
  v_staff := private.check_staff('approvals.decide', true);
  if v_staff is null then return private.denial(); end if;
  if char_length(coalesce(v_note, '')) > 500
     or (not p_approve and char_length(coalesce(v_note, '')) < 5) then
    return jsonb_build_object('ok', false, 'code', 'reason_required');
  end if;
  perform private.expire_change_requests();
  select * into v_req from private.change_requests where id = p_id for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  if v_req.status = 'expired' then
    return jsonb_build_object('ok', false, 'code', 'expired');
  end if;
  if v_req.status <> 'pending' then
    return jsonb_build_object('ok', false, 'code', 'not_pending');
  end if;
  if v_req.requested_by = v_staff then
    perform private.log_admin_action(
      v_staff, 'change.decided', 'denied', 'own request', 'change_request', p_id::text,
      null, p_id, '{}'::jsonb);
    return jsonb_build_object('ok', false, 'code', 'own_request');
  end if;
  select * into v_rule from private.change_rules(v_req.action);
  if not private.staff_has(v_staff, v_rule.approve_permission)
     or not exists (
       select 1 from private.staff_members
       where user_id = v_staff and role = any (v_rule.approver_roles)
     ) then
    perform private.log_admin_action(
      v_staff, 'change.decided', 'denied', 'not an approver for this action',
      'change_request', p_id::text, null, p_id, jsonb_build_object('action', v_req.action));
    return jsonb_build_object('ok', false, 'code', 'denied', 'why', 'not_an_approver');
  end if;
  update private.change_requests
     set status = case when p_approve then 'approved' else 'rejected' end,
         decided_by = v_staff, decided_at = now(), decision_note = v_note
   where id = p_id;
  perform private.log_admin_action(
    v_staff, case when p_approve then 'change.approved' else 'change.rejected' end,
    'succeeded', v_note, v_req.target_type, v_req.target_id,
    case when v_req.target_type = 'workspace' then v_req.target_id::uuid end, p_id,
    jsonb_build_object('action', v_req.action, 'requested_by', v_req.requested_by,
                       'request_reason', v_req.reason));
  return jsonb_build_object('ok', true);
end;
$$;

/** The person who asked takes their request back (pending or approved,
 * not yet carried out). */
create function public.admin_withdraw_change(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '5s'
as $$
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
  update private.change_requests set status = 'withdrawn' where id = p_id;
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
$$;

/** Requests with what the caller may do with each (decide, carry out). */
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
      'mine', r.requested_by = v_staff,
      'approver_roles', to_jsonb(rule.approver_roles),
      'can_decide', r.requested_by <> v_staff
                    and private.staff_has(v_staff, rule.approve_permission)
                    and v_role = any (rule.approver_roles),
      'can_apply', private.staff_has(v_staff, rule.request_permission)
    ) order by r.requested_at desc)
    from (select * from private.change_requests c
           where p_status is null or c.status = p_status
           order by c.requested_at desc limit 100) r
    left join lateral private.change_rules(r.action) rule on true
  ), '[]'::jsonb));
end;
$$;

/** One workspace's change requests, with who asked, why, what for and who
 * decided (customers.read). */
create function public.admin_workspace_requests(p_workspace_id uuid)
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
  perform private.expire_change_requests();
  return jsonb_build_object('ok', true, 'requests', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', r.id, 'action', r.action, 'status', r.status, 'payload', r.payload,
      'reason', r.reason, 'requested_at', r.requested_at,
      'requested_by_name', (select m.display_name from private.staff_members m where m.user_id = r.requested_by),
      'decided_by_name', (select m.display_name from private.staff_members m where m.user_id = r.decided_by),
      'decided_at', r.decided_at, 'decision_note', r.decision_note, 'emergency', r.emergency,
      'executed_at', r.executed_at
    ) order by r.requested_at desc)
    from (select * from private.change_requests c
           where c.target_type = 'workspace' and c.target_id = p_workspace_id::text
           order by c.requested_at desc limit 50) r
  ), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Carrying out staff changes, re-enabling included
-- ---------------------------------------------------------------------------

create or replace function public.admin_apply_staff_change(p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '5s'
as $$
declare
  v_staff uuid;
  v_req private.change_requests;
  v_target uuid;
  v_member private.staff_members;
  v_ok uuid;
begin
  v_staff := private.check_staff('staff.manage', true);
  if v_staff is null then return private.denial(); end if;
  select * into v_req from private.change_requests where id = p_request_id;
  if not found or v_req.action not in ('staff.add', 'staff.set_role', 'staff.disable', 'staff.enable') then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  v_target := v_req.target_id::uuid;
  select * into v_member from private.staff_members where user_id = v_target for update;
  -- Still makes sense now (the account may have changed since it was asked).
  if (v_req.action = 'staff.set_role' and (v_member.user_id is null or v_member.status <> 'active'))
     or (v_req.action = 'staff.enable' and (v_member.user_id is null or v_member.status <> 'disabled'))
     or (v_req.action = 'staff.disable' and (v_member.user_id is null or v_member.status <> 'active'))
     or (v_req.action in ('staff.set_role', 'staff.disable')
         and v_member.role = 'owner'
         and coalesce(v_req.payload ->> 'role', '') <> 'owner'
         and not exists (select 1 from private.staff_members o
                          where o.role = 'owner' and o.status = 'active' and o.user_id <> v_target)) then
    return jsonb_build_object('ok', false, 'code', 'invalid', 'why', 'request does not match');
  end if;
  v_ok := private.consume_approval(p_request_id, v_req.action, v_req.target_id, v_req.payload);
  if v_ok is null then
    perform private.log_admin_action(
      v_staff, v_req.action, 'denied', 'no approved request', 'staff', v_req.target_id,
      null, p_request_id, '{}'::jsonb);
    return jsonb_build_object('ok', false, 'code', 'approval_required');
  end if;
  if v_req.action = 'staff.add' then
    if exists (select 1 from public.workspace_members where user_id = v_target) then
      raise exception 'this account belongs to a customer workspace; use a staff-only account'
        using errcode = 'P0001';
    end if;
    insert into private.staff_members (user_id, role, display_name, created_by)
    values (v_target, v_req.payload ->> 'role', v_req.payload ->> 'display_name', v_staff);
  elsif v_req.action = 'staff.set_role' then
    update private.staff_members set role = v_req.payload ->> 'role' where user_id = v_target;
  elsif v_req.action = 'staff.enable' then
    update private.staff_members set status = 'active', disabled_at = null
     where user_id = v_target;
  else
    update private.staff_members set status = 'disabled', disabled_at = now()
     where user_id = v_target;
    -- Signed out everywhere at once: check_staff needs a live session.
    delete from auth.sessions where user_id = v_target;
  end if;
  perform private.log_admin_action(
    v_staff, v_req.action, 'succeeded', v_req.reason, 'staff', v_req.target_id, null,
    p_request_id, v_req.payload || jsonb_build_object(
      'requested_by', v_req.requested_by, 'approved_by', v_req.decided_by,
      'approval_note', v_req.decision_note));
  return jsonb_build_object('ok', true);
end;
$$;

/** Staff, for the staff page (staff.manage): with when each was disabled. */
create or replace function public.admin_list_staff()
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '5s'
as $$
declare
  v_staff uuid := private.check_staff('staff.manage');
begin
  if v_staff is null then return private.denial(); end if;
  return jsonb_build_object('ok', true, 'staff', coalesce((
    select jsonb_agg(jsonb_build_object(
      'user_id', s.user_id, 'email', u.email, 'display_name', s.display_name,
      'role', s.role, 'status', s.status, 'created_at', s.created_at,
      'disabled_at', s.disabled_at, 'me', s.user_id = v_staff,
      'second_factor', exists (
        select 1 from auth.mfa_factors f where f.user_id = s.user_id and f.status = 'verified'),
      'open_request', exists (
        select 1 from private.change_requests r
         where r.target_type = 'staff' and r.target_id = s.user_id::text
           and r.status in ('pending', 'approved') and r.expires_at > now())
    ) order by s.created_at)
    from private.staff_members s join auth.users u on u.id = s.user_id
  ), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. The audit trail: who, and filters
-- ---------------------------------------------------------------------------

drop function public.admin_read_audit(integer, bigint);

/** The latest audit entries, newest first, with who did each (audit.read).
 * Optional filters: words in the action, one staff member, one outcome. */
create function public.admin_read_audit(
  p_limit integer default 50,
  p_before bigint default null,
  p_action text default null,
  p_staff uuid default null,
  p_outcome text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '5s'
as $$
declare
  v_staff uuid := private.check_staff('audit.read');
  v_action text := nullif(lower(btrim(coalesce(p_action, ''))), '');
begin
  if v_staff is null then return private.denial(); end if;
  return jsonb_build_object('ok', true,
    'entries', coalesce((
      select jsonb_agg(to_jsonb(e) order by e.id desc)
      from (
        select l.id, l.at, l.staff_id, l.actor_user_id, l.action, l.outcome, l.reason,
               l.target_type, l.target_id, l.workspace_id, l.approval_id, l.ip, l.details,
               m.display_name as staff_name,
               coalesce(su.email, au.email) as actor_email
        from private.platform_audit_log l
        left join private.staff_members m on m.user_id = l.staff_id
        left join auth.users su on su.id = l.staff_id
        left join auth.users au on au.id = l.actor_user_id
        where (p_before is null or l.id < p_before)
          and (v_action is null or position(v_action in l.action) > 0)
          and (p_staff is null or l.staff_id = p_staff)
          and (p_outcome is null or l.outcome = p_outcome)
        order by l.id desc
        limit least(greatest(coalesce(p_limit, 50), 1), 200)
      ) e
    ), '[]'::jsonb),
    'staff', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', s.user_id, 'display_name', s.display_name)
                       order by s.display_name)
      from private.staff_members s), '[]'::jsonb));
end;
$$;

/** Like private.log_admin_action, for events the server records on a
 * person's behalf before or outside a staff session (signing in): the
 * address comes from the request, not from a session. */
create function private.log_auth_event(
  p_staff_id uuid,
  p_actor uuid,
  p_action text,
  p_outcome text,
  p_ip inet,
  p_user_agent text,
  p_details jsonb
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_prev bytea;
  v_at timestamptz := clock_timestamp();
  v_id bigint;
  v_ua text := left(p_user_agent, 300);
  v_details jsonb := coalesce(p_details, '{}'::jsonb);
begin
  perform pg_catalog.pg_advisory_xact_lock(hashtext('private.platform_audit_log'));
  select l.row_hash into v_prev from private.platform_audit_log l order by l.id desc limit 1;
  insert into private.platform_audit_log (
    at, staff_id, actor_user_id, action, outcome, reason, target_type, target_id,
    workspace_id, approval_id, session_id, ip, user_agent, details, prev_hash, row_hash
  ) values (
    v_at, p_staff_id, p_actor, p_action, p_outcome, null, null, null, null, null, null,
    p_ip, v_ua, v_details, v_prev,
    private.audit_row_hash(
      v_prev, v_at, p_staff_id, p_actor, p_action, p_outcome, null, null, null, null, null,
      null, p_ip, v_ua, v_details)
  ) returning id into v_id;
  return v_id;
end;
$$;

/**
 * Staff sign-in events, written by the server (service role only):
 * staff.sign_in (password and code steps, lock-outs), staff.step_up (a
 * fresh code) and staff.sign_out. Failed attempts are kept with the
 * address typed, whether or not it's an account.
 */
create function public.staff_log_auth_event(
  p_event text,
  p_outcome text,
  p_email text,
  p_ip text,
  p_user_agent text,
  p_details jsonb
)
returns void
language plpgsql
security definer
set search_path = ''
set statement_timeout = '5s'
as $$
declare
  v_email text := left(lower(btrim(coalesce(p_email, ''))), 254);
  v_user uuid;
  v_staff uuid;
  v_ip inet;
begin
  if p_event not in ('staff.sign_in', 'staff.step_up', 'staff.sign_out')
     or p_outcome not in ('succeeded', 'failed', 'denied') then
    raise exception 'unknown sign-in event' using errcode = 'P0001';
  end if;
  if v_email <> '' then
    select id into v_user from auth.users where lower(email) = v_email;
    select user_id into v_staff from private.staff_members where user_id = v_user;
  end if;
  begin
    v_ip := nullif(btrim(coalesce(p_ip, '')), '')::inet;
  exception when others then
    v_ip := null;
  end;
  perform private.log_auth_event(
    v_staff, v_user, p_event, p_outcome, v_ip, p_user_agent,
    coalesce(p_details, '{}'::jsonb)
      || case when v_email <> '' then jsonb_build_object('email', v_email) else '{}'::jsonb end);
end;
$$;

-- ---------------------------------------------------------------------------
-- 7. Notices: cancelling withdraws the request; counting the audience
-- ---------------------------------------------------------------------------

create or replace function public.admin_message_cancel(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '5s'
as $$
declare
  v_staff uuid := private.check_staff('comms.send');
  r record;
begin
  if v_staff is null then return private.denial(); end if;
  update private.messages set status = 'cancelled', finished_at = now()
   where id = p_id and status in ('draft', 'sending');
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  update private.message_sends set status = 'skipped'
   where message_id = p_id and status = 'queued';
  -- Its request to send can't be approved or carried out any more.
  for r in
    update private.change_requests set status = 'withdrawn'
     where action = 'message.send' and target_id = p_id::text
       and status in ('pending', 'approved')
    returning id
  loop
    perform private.log_admin_action(
      v_staff, 'change.withdrawn', 'succeeded', 'notice cancelled', 'message', p_id::text,
      null, r.id, jsonb_build_object('action', 'message.send'));
  end loop;
  perform private.log_admin_action(v_staff, 'message.cancelled', 'succeeded', null,
                                   'message', p_id::text);
  return jsonb_build_object('ok', true);
end;
$$;

/** How many owners an audience reaches now, before a notice is saved. */
create function public.admin_message_audience_count(p_audience jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '10s'
as $$
declare
  v_staff uuid := private.check_staff('comms.send');
  v_problem text;
begin
  if v_staff is null then return private.denial(); end if;
  v_problem := private.audience_problem(p_audience);
  if v_problem is not null then
    return jsonb_build_object('ok', false, 'code', 'invalid', 'why', v_problem);
  end if;
  return jsonb_build_object('ok', true,
    'recipients', (select count(*) from private.audience_recipients(p_audience)),
    'workspaces', (select count(*) from public.workspaces));
end;
$$;

-- ---------------------------------------------------------------------------
-- 8. Privacy: owners to contact; an erasure closes the other requests
-- ---------------------------------------------------------------------------

/** Where the person's data is (as before), now with each workspace's
 * owner, who makes corrections to what their workspace collected. */
create or replace function public.admin_privacy_find(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '30s'
as $$
declare
  v_staff uuid := private.check_staff('privacy.manage');
  v_req private.privacy_requests;
  v_scope jsonb;
begin
  if v_staff is null then return private.denial(); end if;
  select * into v_req from private.privacy_requests where id = p_id;
  if not found or v_req.status <> 'open' then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  with found as (select * from private.person_responses(v_req.requester_email)),
  booked as (
    select f.workspace_id, count(*) as n
      from public.bookings b join public.forms f on f.id = b.form_id
     where lower(b.attendee_email) = v_req.requester_email
     group by f.workspace_id),
  per_ws as (
    select w.id, w.name, w.slug,
           (select u.email from auth.users u where u.id = w.owner_id) as owner_email,
           (select count(*) from found x where x.workspace_id = w.id) as responses,
           coalesce((select n from booked b where b.workspace_id = w.id), 0) as bookings
      from public.workspaces w
     where w.id in (select workspace_id from found union select workspace_id from booked))
  select jsonb_build_object(
    'responses', (select count(*) from found),
    'bookings', coalesce((select sum(n) from booked), 0),
    'workspaces', coalesce((select jsonb_agg(to_jsonb(p) order by p.responses desc) from per_ws p),
                           '[]'::jsonb),
    'account_exists', exists (select 1 from auth.users u
                               where lower(u.email) = v_req.requester_email))
    into v_scope;
  update private.privacy_requests
     set scope = v_scope, scoped_at = now(), handled_by = v_staff
   where id = p_id;
  perform private.log_admin_action(
    v_staff, 'privacy.searched', 'succeeded', null, 'privacy_request', p_id::text, null, null,
    jsonb_build_object('responses', v_scope -> 'responses', 'bookings', v_scope -> 'bookings'));
  return jsonb_build_object('ok', true, 'scope', v_scope);
end;
$$;

create or replace function public.admin_apply_privacy_erasure(p_request_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '120s'
as $$
declare
  v_staff uuid;
  v_change private.change_requests;
  v_req private.privacy_requests;
  v_ids uuid[];
  v_files integer;
  v_hooks integer;
  v_profiles integer;
  v_bookings integer;
  v_per_ws jsonb;
  v_evidence jsonb;
  v_ws record;
  v_other record;
  v_closed integer := 0;
begin
  v_staff := private.check_staff('privacy.manage', true);
  if v_staff is null then return private.denial(); end if;
  select * into v_change from private.change_requests where id = p_request_id;
  if not found or v_change.action <> 'privacy.erase' then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  select * into v_req from private.privacy_requests where id = v_change.target_id::uuid for update;
  if not found or v_req.status <> 'open' or v_req.type <> 'erasure'
     or v_change.payload ->> 'email' is distinct from v_req.requester_email then
    return jsonb_build_object('ok', false, 'code', 'invalid', 'why', 'request does not match');
  end if;
  if v_req.identity_verified_at is null then
    return jsonb_build_object('ok', false, 'code', 'not_verified');
  end if;
  if private.consume_approval(p_request_id, v_change.action, v_change.target_id, v_change.payload)
     is null then
    perform private.log_admin_action(
      v_staff, 'privacy.erase', 'denied', 'no approved request', 'privacy_request',
      v_req.id::text, null, p_request_id, '{}'::jsonb);
    return jsonb_build_object('ok', false, 'code', 'approval_required');
  end if;

  select coalesce(array_agg(distinct p.response_id), '{}') into v_ids
    from private.person_responses(v_req.requester_email) p;
  select coalesce(jsonb_object_agg(s.workspace_id, s.n), '{}'::jsonb) into v_per_ws
    from (select f.workspace_id, count(*) as n
            from public.responses r join public.forms f on f.id = r.form_id
           where r.id = any (v_ids)
           group by f.workspace_id) s;

  insert into private.storage_deletions (bucket, path, reason)
  select 'response-uploads', u.storage_path, 'privacy:' || v_req.id
    from public.uploads u where u.response_id = any (v_ids);
  get diagnostics v_files = row_count;

  -- Webhook payloads carry the answers and outlive the response.
  delete from public.webhook_deliveries where response_id = any (v_ids);
  get diagnostics v_hooks = row_count;

  -- Answers remembered for the person's browser ("ask once").
  delete from public.visitor_profiles v
   using (select distinct f.workspace_id, r.visitor_id
            from public.responses r join public.forms f on f.id = r.form_id
           where r.id = any (v_ids) and r.visitor_id is not null) e
   where v.workspace_id = e.workspace_id and v.visitor_id = e.visitor_id;
  get diagnostics v_profiles = row_count;

  -- Bookings keep the slot (calendars depend on it), not the person.
  update public.bookings
     set attendee_name = null, attendee_email = null, attendee_time_zone = null
   where lower(attendee_email) = v_req.requester_email or response_id = any (v_ids);
  get diagnostics v_bookings = row_count;

  -- Answers, follow-ups, uploads' rows, payments and the rest go with
  -- the response (foreign keys cascade).
  delete from public.responses where id = any (v_ids);

  -- Each workspace sees it in its own audit log.
  for v_ws in select key::uuid as id, value::int as n from jsonb_each_text(v_per_ws) loop
    insert into public.audit_logs (workspace_id, actor_id, action, target_type, target_id,
                                   metadata, reason, outcome)
    values (v_ws.id, null, 'support.privacy_erased', 'privacy_request', v_req.id::text,
            jsonb_build_object('by', 'FormCraft support', 'responses', v_ws.n),
            'A person asked FormCraft to erase their data', 'succeeded');
  end loop;

  -- The person's other open requests (a copy, a correction) have nothing
  -- left to act on: closed with the erasure, each logged.
  for v_other in
    update private.privacy_requests
       set status = 'completed', completed_at = now(), handled_by = v_staff,
           outcome_note = 'Closed with their erasure (request ' || v_req.id::text
                          || '): their responses were erased, so nothing is left to give or correct.'
     where requester_email = v_req.requester_email and status = 'open' and id <> v_req.id
    returning id
  loop
    v_closed := v_closed + 1;
    perform private.log_admin_action(
      v_staff, 'privacy.completed', 'succeeded', 'closed with the erasure', 'privacy_request',
      v_other.id::text, null, p_request_id, jsonb_build_object('erasure', v_req.id));
  end loop;

  v_evidence := jsonb_build_object(
    'erased_at', now(),
    'responses', cardinality(v_ids),
    'workspaces', v_per_ws,
    'files_queued', v_files,
    'webhook_payloads', v_hooks,
    'remembered_answers', v_profiles,
    'bookings_anonymised', v_bookings,
    'other_requests_closed', v_closed,
    'approval_id', p_request_id,
    'backups', 'Copies in database backups remain until the backups expire.');
  update private.privacy_requests
     set status = 'completed', completed_at = now(), handled_by = v_staff, evidence = v_evidence
   where id = v_req.id;
  perform private.log_admin_action(
    v_staff, 'privacy.erase', 'succeeded', v_change.reason, 'privacy_request', v_req.id::text,
    null, p_request_id, v_evidence - 'backups');
  return jsonb_build_object('ok', true, 'evidence', v_evidence);
end;
$$;

-- ---------------------------------------------------------------------------
-- 9. Grants
-- ---------------------------------------------------------------------------

-- Only the private helpers this migration creates; the others keep the
-- grants their own migrations gave them.
revoke all on function private.sensible_entitlements(jsonb) from public, anon, authenticated, service_role;
revoke all on function private.change_problem(text, text, text, jsonb, uuid) from public, anon, authenticated, service_role;
revoke all on function private.expire_change_requests() from public, anon, authenticated, service_role;
revoke all on function private.log_auth_event(uuid, uuid, text, text, inet, text, jsonb) from public, anon, authenticated, service_role;

revoke all on function public.admin_withdraw_change(uuid) from public, anon;
revoke all on function public.admin_workspace_requests(uuid) from public, anon;
revoke all on function public.admin_read_audit(integer, bigint, text, uuid, text) from public, anon;
revoke all on function public.admin_message_audience_count(jsonb) from public, anon;
grant execute on function public.admin_withdraw_change(uuid) to authenticated;
grant execute on function public.admin_workspace_requests(uuid) to authenticated;
grant execute on function public.admin_read_audit(integer, bigint, text, uuid, text) to authenticated;
grant execute on function public.admin_message_audience_count(jsonb) to authenticated;

-- Service role only: the server's sign-in log and the operations job.
revoke all on function public.staff_log_auth_event(text, text, text, text, text, jsonb)
  from public, anon, authenticated;
revoke all on function public.ops_expire_change_requests() from public, anon, authenticated;
grant execute on function public.staff_log_auth_event(text, text, text, text, text, jsonb)
  to service_role;
grant execute on function public.ops_expire_change_requests() to service_role;
