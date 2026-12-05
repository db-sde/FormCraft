-- Haikuform rename (5 Dec 2026): the two functions that write the
-- product's name into records a customer sees (their account's change
-- history and the erasure note) now say "Haikuform support". Bodies are
-- otherwise unchanged from migrations 71 and 96. Rows written before
-- this keep the old wording: they are a record of what happened.
--
-- Not renamed, on purpose: pg_cron job names (formcraft-*), the vault
-- secret names (formcraft_app_url, formcraft_cron_secret) and the
-- session settings formcraft.deny_reason / formcraft.admin_apply. They
-- are internal identifiers nobody sees, and renaming them means
-- rescheduling jobs and moving secrets on production (DECISIONS.md).

create or replace function public.admin_apply_change(p_request_id uuid)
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
  v_ws public.workspaces;
  v_p jsonb;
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
    update public.plans set entitlements = v_p -> 'entitlements' where id = v_req.target_id;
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
      update public.workspaces
         set plan_id = v_p ->> 'plan_id',
             entitlement_overrides = coalesce(v_p -> 'overrides', '{}'::jsonb)
       where id = v_ws.id;
    end if;
    -- The customer sees what Haikuform staff did to their account.
    insert into public.audit_logs (workspace_id, actor_id, action, target_type, target_id,
                                   metadata, reason, outcome)
    values (v_ws.id, null,
            case v_req.action when 'workspace.status' then 'support.status_changed'
                 else 'support.plan_changed' end,
            'workspace', v_ws.id::text,
            jsonb_build_object('by', 'Haikuform support') ||
              case v_req.action when 'workspace.status'
                then jsonb_build_object('from', v_ws.status, 'to', v_p ->> 'status')
                else jsonb_build_object('from', v_ws.plan_id, 'to', v_p ->> 'plan_id') end,
            null, 'succeeded');
  end if;

  perform private.log_admin_action(
    v_staff, v_req.action, 'succeeded', v_req.reason, v_req.target_type, v_req.target_id,
    case when v_req.target_type = 'workspace' then v_req.target_id::uuid end,
    p_request_id, v_p);
  return jsonb_build_object('ok', true);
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
            jsonb_build_object('by', 'Haikuform support', 'responses', v_ws.n),
            'A person asked Haikuform to erase their data', 'succeeded');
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
