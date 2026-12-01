-- Staff invite links (decided 1 Dec 2026, DECISIONS.md): an owner invites
-- someone by email and role, and gets a one-time link to send them. The
-- invitee sets a password on it and becomes staff, with no Supabase step
-- and no customer workspace. Owner and Admin invites need a second
-- person's approval before the link works; the narrower roles don't.
-- Links last 48 hours, work once, for one email, and can be revoked. Only
-- a hash of each link's secret is stored. Two-factor set-up is still
-- required at first sign-in (private.check_staff wants aal2).

create table private.staff_invites (
  id uuid primary key default gen_random_uuid(),
  token_hash bytea not null unique,
  email text not null
    check (email = lower(btrim(email)) and char_length(email) between 3 and 254),
  role text not null
    check (role in ('owner', 'admin', 'support', 'billing', 'privacy', 'read_only')),
  display_name text not null check (char_length(btrim(display_name)) between 1 and 80),
  created_by uuid not null references private.staff_members (user_id),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '48 hours',
  request_id uuid references private.change_requests (id),
  used_at timestamptz,
  used_by uuid references auth.users (id) on delete set null,
  revoked_at timestamptz,
  revoked_by uuid references private.staff_members (user_id)
);
create index staff_invites_email_idx on private.staff_invites (email);
alter table private.staff_invites enable row level security;
revoke all on private.staff_invites from public, anon, authenticated, service_role;

/** The roles whose invites wait for a second person's approval. */
create function private.invite_needs_approval(p_role text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_role in ('owner', 'admin');
$$;

/** Where an invite stands, worked out from its row (and its request). */
create function private.invite_status(p_invite private.staff_invites)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p_invite.used_at is not null then 'used'
    when p_invite.revoked_at is not null then 'revoked'
    when p_invite.expires_at <= now() then 'expired'
    when p_invite.request_id is null then 'ready'
    else coalesce((
      select case r.status
        when 'pending' then case when r.expires_at <= now() then 'rejected' else 'awaiting_approval' end
        when 'approved' then 'ready'
        else 'rejected'
      end
      from private.change_requests r where r.id = p_invite.request_id
    ), 'rejected')
  end;
$$;

-- Inviting is a staff change like the others: same request rules.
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

/** What an invite's request approves: exactly this person and role. */
create function private.invite_payload(p_invite private.staff_invites)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'email', p_invite.email, 'role', p_invite.role, 'display_name', p_invite.display_name);
$$;

/**
 * An owner (staff.manage) invites someone. The server makes the link's
 * secret and sends only its SHA-256 (hex). Refused when the email already
 * has an account (staff or customer) or an open invite.
 */
create function public.admin_create_staff_invite(
  p_email text,
  p_role text,
  p_display_name text,
  p_token_hash text,
  p_reason text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '5s'
as $$
declare
  v_staff uuid := private.check_staff('staff.manage', true);
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_name text := btrim(coalesce(p_display_name, ''));
  v_invite private.staff_invites;
  v_request uuid;
begin
  if v_staff is null then return private.denial(); end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then
    return jsonb_build_object('ok', false, 'code', 'bad_email');
  end if;
  if p_role not in ('owner', 'admin', 'support', 'billing', 'privacy', 'read_only') then
    return jsonb_build_object('ok', false, 'code', 'bad_role');
  end if;
  if char_length(v_name) not between 1 and 80 then
    return jsonb_build_object('ok', false, 'code', 'bad_name');
  end if;
  if coalesce(p_token_hash, '') !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('ok', false, 'code', 'bad_token');
  end if;
  if private.invite_needs_approval(p_role)
     and char_length(btrim(coalesce(p_reason, ''))) not between 5 and 500 then
    return jsonb_build_object('ok', false, 'code', 'reason_required');
  end if;
  if exists (select 1 from auth.users u where lower(u.email) = v_email) then
    return jsonb_build_object('ok', false, 'code', 'account_exists');
  end if;
  if exists (
    select 1 from private.staff_invites i
    where i.email = v_email and i.used_at is null and i.revoked_at is null
      and i.expires_at > now()
      and private.invite_status(i) in ('ready', 'awaiting_approval')
  ) then
    return jsonb_build_object('ok', false, 'code', 'invite_open');
  end if;

  insert into private.staff_invites (token_hash, email, role, display_name, created_by)
  values (decode(p_token_hash, 'hex'), v_email, p_role, v_name, v_staff)
  returning * into v_invite;

  if private.invite_needs_approval(p_role) then
    insert into private.change_requests (
      action, target_type, target_id, payload, payload_hash, reason, requested_by, expires_at
    ) values (
      'staff.invite', 'staff_invite', v_invite.id::text, private.invite_payload(v_invite),
      pg_catalog.sha256(convert_to(private.invite_payload(v_invite)::text, 'UTF8')),
      btrim(p_reason), v_staff,
      -- Approved any time while the link lasts, not the usual 24 hours.
      v_invite.expires_at
    ) returning id into v_request;
    update private.staff_invites set request_id = v_request where id = v_invite.id;
    perform private.log_admin_action(
      v_staff, 'change.requested', 'succeeded', btrim(p_reason), 'staff_invite',
      v_invite.id::text, null, v_request, jsonb_build_object('action', 'staff.invite'));
  end if;
  perform private.log_admin_action(
    v_staff, 'staff.invited', 'succeeded', nullif(btrim(coalesce(p_reason, '')), ''),
    'staff_invite', v_invite.id::text, null, v_request,
    jsonb_build_object('email', v_email, 'role', p_role));
  return jsonb_build_object(
    'ok', true, 'id', v_invite.id, 'needs_approval', v_request is not null,
    'expires_at', v_invite.expires_at);
end;
$$;

/** Invites, newest first, for the Staff page (staff.manage). */
create function public.admin_list_staff_invites()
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
  return jsonb_build_object('ok', true, 'invites', coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', i.id, 'email', i.email, 'role', i.role, 'display_name', i.display_name,
      'status', private.invite_status(i), 'created_at', i.created_at,
      'expires_at', i.expires_at, 'used_at', i.used_at,
      'created_by_name', (select m.display_name from private.staff_members m
                          where m.user_id = i.created_by)
    ) order by i.created_at desc)
    from (select * from private.staff_invites order by created_at desc limit 50) i
  ), '[]'::jsonb));
end;
$$;

/** Revokes an invite that hasn't been used (staff.manage). */
create function public.admin_revoke_staff_invite(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '5s'
as $$
declare
  v_staff uuid := private.check_staff('staff.manage', true);
  v_invite private.staff_invites;
begin
  if v_staff is null then return private.denial(); end if;
  select * into v_invite from private.staff_invites where id = p_id for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  if v_invite.used_at is not null or v_invite.revoked_at is not null then
    return jsonb_build_object('ok', false, 'code', 'not_open');
  end if;
  update private.staff_invites set revoked_at = now(), revoked_by = v_staff where id = p_id;
  -- Its request, if still waiting, can't be approved any more.
  update private.change_requests set status = 'expired'
   where id = v_invite.request_id and status in ('pending', 'approved');
  perform private.log_admin_action(
    v_staff, 'staff.invite_revoked', 'succeeded', null, 'staff_invite', p_id::text, null,
    v_invite.request_id, jsonb_build_object('email', v_invite.email));
  return jsonb_build_object('ok', true);
end;
$$;

/**
 * The join page reads an invite by its secret's hash: who it's for, and
 * whether it can be used now. The server only (service role): the person
 * opening the link has no account yet.
 */
create function public.staff_invite_lookup(p_token_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '5s'
as $$
declare
  v_invite private.staff_invites;
begin
  if coalesce(p_token_hash, '') !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  select * into v_invite from private.staff_invites
   where token_hash = decode(p_token_hash, 'hex');
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  return jsonb_build_object(
    'ok', true, 'email', v_invite.email, 'role', v_invite.role,
    'display_name', v_invite.display_name, 'status', private.invite_status(v_invite),
    'expires_at', v_invite.expires_at);
end;
$$;

/**
 * Makes a just-created account staff, from its invite: the invite must be
 * ready (approved when its role needs it), unused and unexpired, and for
 * this account's email; the account must be in no workspace. The approval
 * is consumed, the invite marked used, and it's all logged. The server
 * only (service role), right after creating the account; on a refusal it
 * deletes that account again.
 */
create function public.staff_invite_accept(p_token_hash text, p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '5s'
as $$
declare
  v_invite private.staff_invites;
  v_email text;
  v_status text;
begin
  if coalesce(p_token_hash, '') !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  select * into v_invite from private.staff_invites
   where token_hash = decode(p_token_hash, 'hex') for update;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  v_status := private.invite_status(v_invite);
  if v_status <> 'ready' then
    return jsonb_build_object('ok', false, 'code', v_status);
  end if;
  select lower(email) into v_email from auth.users where id = p_user_id;
  if v_email is distinct from v_invite.email then
    return jsonb_build_object('ok', false, 'code', 'wrong_account');
  end if;
  if exists (select 1 from public.workspace_members where user_id = p_user_id)
     or exists (select 1 from private.staff_members where user_id = p_user_id) then
    return jsonb_build_object('ok', false, 'code', 'account_exists');
  end if;
  if v_invite.request_id is not null and private.consume_approval(
       v_invite.request_id, 'staff.invite', v_invite.id::text,
       private.invite_payload(v_invite)) is null then
    return jsonb_build_object('ok', false, 'code', 'awaiting_approval');
  end if;
  insert into private.staff_members (user_id, role, display_name, created_by)
  values (p_user_id, v_invite.role, v_invite.display_name, v_invite.created_by);
  update private.staff_invites set used_at = now(), used_by = p_user_id
   where id = v_invite.id;
  perform private.log_admin_action(
    p_user_id, 'staff.invite_accepted', 'succeeded', null, 'staff', p_user_id::text, null,
    v_invite.request_id,
    jsonb_build_object('invite', v_invite.id, 'role', v_invite.role,
                       'invited_by', v_invite.created_by));
  return jsonb_build_object('ok', true, 'role', v_invite.role);
end;
$$;

revoke all on function private.invite_needs_approval(text) from public, anon, authenticated;
revoke all on function private.invite_status(private.staff_invites) from public, anon, authenticated;
revoke all on function private.invite_payload(private.staff_invites) from public, anon, authenticated;
revoke all on function public.admin_create_staff_invite(text, text, text, text, text) from public, anon;
revoke all on function public.admin_list_staff_invites() from public, anon;
revoke all on function public.admin_revoke_staff_invite(uuid) from public, anon;
grant execute on function public.admin_create_staff_invite(text, text, text, text, text) to authenticated;
grant execute on function public.admin_list_staff_invites() to authenticated;
grant execute on function public.admin_revoke_staff_invite(uuid) to authenticated;
revoke all on function public.staff_invite_lookup(text) from public, anon, authenticated;
revoke all on function public.staff_invite_accept(text, uuid) from public, anon, authenticated;
grant execute on function public.staff_invite_lookup(text) to service_role;
grant execute on function public.staff_invite_accept(text, uuid) to service_role;
