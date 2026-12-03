-- Staff portal QA run 1 retest (4 Dec 2026).
--
-- * Clear audit names: a lock-out is staff.locked_out, and a session that
--   timed out or ran out is staff.session_expired (QA RT-05), not a
--   generic sign-in or portal.access entry.
-- * Requests that expired before migration 96 get their change.expired
--   entry now, marked as back-filled (QA AR1-07).
-- * Apply takes an optional note, kept in the audit trail with the
--   change it went with, in one call (QA AR1-04).

-- ---------------------------------------------------------------------------
-- 1. Sign-in events: a dedicated lock-out name
-- ---------------------------------------------------------------------------

create or replace function public.staff_log_auth_event(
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
  if p_event not in ('staff.sign_in', 'staff.step_up', 'staff.sign_out', 'staff.locked_out')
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
-- 2. The gate: an ended session is logged as staff.session_expired
-- ---------------------------------------------------------------------------

create or replace function private.check_staff(p_permission text, p_step_up boolean default false)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_jwt jsonb := auth.jwt();
  v_why text;
  v_staff uuid;
begin
  if v_uid is null then
    v_why := 'not_signed_in';
  elsif coalesce(v_jwt ->> 'aal', 'aal1') <> 'aal2' then
    v_why := 'no_second_factor';
  elsif not exists (
    select 1 from auth.sessions s
    where s.id = nullif(v_jwt ->> 'session_id', '')::uuid
      and s.user_id = v_uid
      and s.created_at > now() - interval '12 hours'
  ) then
    v_why := 'session_expired';
  elsif exists (
    select 1 from private.staff_session_activity a
    where a.session_id = (v_jwt ->> 'session_id')::uuid
      and a.last_seen_at < now() - interval '30 minutes'
  ) then
    v_why := 'session_idle';
  elsif not private.staff_has(v_uid, p_permission) then
    v_why := 'not_permitted';
  elsif p_step_up and not private.recent_totp(v_jwt, interval '10 minutes') then
    v_why := 'step_up_required';
  end if;

  if v_why is not null then
    -- For the caller's own answer (private.denial()), this transaction only.
    perform pg_catalog.set_config('formcraft.deny_reason', v_why, true);
    select user_id into v_staff from private.staff_members where user_id = v_uid;
    if v_why in ('session_idle', 'session_expired') then
      perform private.log_admin_action(
        v_staff, 'staff.session_expired', 'denied', null, null, null, null, null,
        jsonb_build_object('why', v_why, 'permission', p_permission));
    else
      perform private.log_admin_action(
        v_staff, p_permission, 'denied', null, null, null, null, null,
        jsonb_build_object('why', v_why));
    end if;
    return null;
  end if;
  insert into private.staff_session_activity (session_id, user_id, last_seen_at)
  values ((v_jwt ->> 'session_id')::uuid, v_uid, now())
  on conflict (session_id) do update set last_seen_at = excluded.last_seen_at;
  return v_uid;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Back-fill: requests that expired before their expiry was logged
-- ---------------------------------------------------------------------------

do $$
declare
  r record;
begin
  for r in
    select c.* from private.change_requests c
     where c.status = 'expired'
       and not exists (
         select 1 from private.platform_audit_log l
          where l.action = 'change.expired' and l.approval_id = c.id)
     order by c.expires_at
  loop
    perform private.log_admin_action(
      null, 'change.expired', 'succeeded', null, r.target_type, r.target_id,
      case when r.target_type = 'workspace' then r.target_id::uuid end, r.id,
      jsonb_build_object(
        'action', r.action, 'requested_by', r.requested_by,
        'expired_at', r.expires_at, 'backfilled', true));
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Apply, with an optional note
-- ---------------------------------------------------------------------------

/**
 * Carries out an approved request with the function for its kind (each
 * still checks the approval, a fresh code and the current state). A note,
 * when given, is logged with it, in the same transaction: no note is kept
 * for a change that didn't happen.
 */
create function public.admin_apply(p_request_id uuid, p_note text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '30s'
as $$
declare
  v_req private.change_requests;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_result jsonb;
begin
  -- Any staff member first; the function for the request's kind then
  -- checks the permission, the approval and a fresh code.
  if private.check_staff('portal.access') is null then return private.denial(); end if;
  if char_length(coalesce(v_note, '')) > 500 then
    return jsonb_build_object('ok', false, 'code', 'invalid', 'why', 'note_too_long');
  end if;
  select * into v_req from private.change_requests where id = p_request_id;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  v_result := case
    when v_req.action like 'staff.%' then public.admin_apply_staff_change(p_request_id)
    when v_req.action like 'ai.%' then public.admin_apply_ai_change(p_request_id)
    when v_req.action like 'privacy.%' then public.admin_apply_privacy_erasure(p_request_id)
    when v_req.action like 'message.%' then public.admin_apply_message_send(p_request_id)
    else public.admin_apply_change(p_request_id)
  end;
  if coalesce((v_result ->> 'ok')::boolean, false) and v_note is not null then
    perform private.log_admin_action(
      auth.uid(), 'change.apply_note', 'succeeded', v_note, v_req.target_type,
      v_req.target_id,
      case when v_req.target_type = 'workspace' then v_req.target_id::uuid end,
      p_request_id, jsonb_build_object('action', v_req.action));
  end if;
  return v_result;
end;
$$;

revoke all on function public.admin_apply(uuid, text) from public, anon;
grant execute on function public.admin_apply(uuid, text) to authenticated;
revoke all on function public.staff_log_auth_event(text, text, text, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.staff_log_auth_event(text, text, text, text, text, jsonb)
  to service_role;
