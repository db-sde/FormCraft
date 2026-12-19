-- Bug list group 3: agencies, client workspaces and white-label.
--
-- HF-20: an Agency trial was capped at 3 client workspaces. Agency is
-- its own workspace plus 10 clients, on a trial too; bought slots add on
-- top. Safe to run twice (create or replace).

create or replace function private.agency_slots_allowed(p_agency_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
           case when h.entitlement_overrides ? 'client_workspace_slots'
                then coalesce((h.entitlement_overrides ->> 'client_workspace_slots')::integer, 1000) end,
           case when p.entitlements ? 'client_workspace_slots'
                then coalesce((p.entitlements ->> 'client_workspace_slots')::integer, 1000) end,
           0) + a.extra_slots
    from public.agencies a
    join public.workspaces h on h.id = a.home_workspace_id
    join public.plans p on p.id = h.plan_id
   where a.id = p_agency_id;
$$;
revoke all on function private.agency_slots_allowed(uuid) from public, anon, authenticated;

-- HF-23: Resend and "Copy invite link" give invitations and hand-overs
-- a new token; the old link then says it was replaced rather than that
-- it doesn't work. An invitee can also decline in the app.
alter table public.workspace_invitations
  add column if not exists replaced_token_hashes text[] not null default '{}',
  add column if not exists declined_at timestamptz;
alter table public.workspace_handovers
  add column if not exists replaced_token_hashes text[] not null default '{}';

-- Looking an old link up by its hash.
create index if not exists workspace_invitations_replaced_idx
  on public.workspace_invitations using gin (replaced_token_hashes);
create index if not exists workspace_handovers_replaced_idx
  on public.workspace_handovers using gin (replaced_token_hashes);
-- The dashboard lists what's waiting for the signed-in address.
create index if not exists workspace_invitations_email_idx
  on public.workspace_invitations (email)
  where accepted_at is null and revoked_at is null;
create index if not exists workspace_handovers_email_idx
  on public.workspace_handovers (to_email)
  where status = 'pending';

-- D-4 (QA BUG-114): with "keep the agency team" unticked, taking a
-- workspace over removes every agency person from it: those added
-- through the agency and any of the agency's own team added directly
-- (the agency owner who made it, say). Ticked, they all stay as
-- editors. The new owner is never removed.
create or replace function private.agency_complete_handover(p_handover_id uuid, p_plan_id text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_h public.workspace_handovers;
  v_a public.agencies;
begin
  select * into v_h from public.workspace_handovers where id = p_handover_id for update;
  if not found or v_h.status <> 'pending' or v_h.expires_at <= now() or v_h.claimed_by is null then
    raise exception 'handover_not_open' using errcode = 'P0001';
  end if;
  select * into v_a from public.agencies where id = v_h.agency_id;
  if not exists (select 1 from public.workspaces
                  where id = v_h.workspace_id and agency_id = v_h.agency_id and kind = 'client') then
    raise exception 'handover_not_open' using errcode = 'P0001';
  end if;
  perform pg_catalog.set_config('formcraft.admin_apply', 'on', true);
  perform pg_catalog.set_config('haikuform.agency_sync', 'on', true);
  update public.workspaces
     set owner_id = v_h.claimed_by, agency_id = null, kind = 'standard', plan_id = p_plan_id,
         archived_at = null
   where id = v_h.workspace_id;
  insert into public.workspace_members (workspace_id, user_id, role)
  values (v_h.workspace_id, v_h.claimed_by, 'owner')
  on conflict (workspace_id, user_id) do update set role = 'owner', via_agency_id = null;
  if v_h.keep_agency_access then
    update public.workspace_members m set via_agency_id = null, role = 'editor'
     where m.workspace_id = v_h.workspace_id
       and m.user_id <> v_h.claimed_by
       and (m.via_agency_id = v_h.agency_id
            or m.user_id in (select t.user_id from public.workspace_members t
                              where t.workspace_id = v_a.home_workspace_id));
  else
    delete from public.workspace_members m
     where m.workspace_id = v_h.workspace_id
       and m.user_id <> v_h.claimed_by
       and (m.via_agency_id = v_h.agency_id
            or m.user_id in (select t.user_id from public.workspace_members t
                              where t.workspace_id = v_a.home_workspace_id));
  end if;
  update public.workspace_handovers set status = 'accepted', accepted_at = now()
   where id = p_handover_id;
  perform pg_catalog.set_config('haikuform.agency_sync', 'off', true);
  insert into public.audit_logs (workspace_id, actor_id, action, target_type, target_id, metadata, outcome)
  values (v_a.home_workspace_id, v_h.claimed_by, 'agency.handover_accepted', 'workspace',
          v_h.workspace_id::text,
          jsonb_build_object('agency', v_a.name, 'plan', p_plan_id,
                             'kept_access', v_h.keep_agency_access), 'succeeded'),
         (v_h.workspace_id, v_h.claimed_by, 'agency.handover_accepted', 'workspace',
          v_h.workspace_id::text,
          jsonb_build_object('agency', v_a.name, 'plan', p_plan_id,
                             'kept_access', v_h.keep_agency_access), 'succeeded');
end;
$$;
revoke all on function private.agency_complete_handover(uuid, text) from public, anon, authenticated;
