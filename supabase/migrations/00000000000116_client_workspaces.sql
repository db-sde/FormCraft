-- P1 spec 1: client workspaces and the Agency plan.
--
-- An agency is a workspace on the Agency plan (its "home") plus the client
-- workspaces it runs. Decisions are in DECISIONS.md ("P1 features, spec
-- 1"); in short:
--
-- * The agency team is the home workspace's members. Their access to
--   client workspaces is kept as ordinary workspace_members rows, marked
--   with via_agency_id and kept in step by private.agency_sync_members, so
--   every existing policy and permission check applies unchanged.
-- * A client workspace carries plan_id 'agency' while its agency is
--   active, so every feature gate reads the right plan. The plan, and the
--   client workspaces, follow the home workspace's plan: a trigger starts
--   the agency when the home moves onto Agency and ends it when it moves
--   off (a cancelled subscription at its period end, a trial that ends, a
--   staff change).
-- * Quotas are pooled across an agency's workspaces in spend_usage and
--   pooled_storage_bytes; counters stay per workspace.
-- * An archived client workspace reads as 'suspended' to
--   workspace_status(), which makes it read-only, closes its forms to
--   responses and stops publishing (migration 71's rules).

-- ---------------------------------------------------------------------
-- 1. Agencies, client workspaces, team access and handovers
-- ---------------------------------------------------------------------
create table public.agencies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  owner_user_id uuid not null references public.profiles (id),
  home_workspace_id uuid not null unique references public.workspaces (id) on delete cascade,
  status text not null default 'active' check (status in ('active', 'ended')),
  -- Client workspaces bought on top of the plan's, confirmed by Stripe or
  -- Razorpay (billing_apply_subscription).
  extra_slots integer not null default 0 check (extra_slots between 0 and 1000),
  -- Shown to client users on their Plan page.
  support_email text check (support_email is null or char_length(support_email) <= 254),
  -- The period end the 14-day "your plan is ending" email went out for.
  ending_notice_for timestamptz,
  ended_at timestamptz,
  created_at timestamptz not null default now()
);
alter table public.agencies enable row level security;
-- The agency team (the home workspace's members) can read it; client
-- users see only the name and support email (public.workspace_manager).
create policy "agencies: the agency team reads" on public.agencies
  for select to authenticated using (public.is_workspace_member(home_workspace_id));
revoke all on public.agencies from anon, authenticated;
grant select on public.agencies to authenticated;

alter table public.workspaces
  add column agency_id uuid references public.agencies (id) on delete set null,
  add column kind text not null default 'standard'
    check (kind in ('standard', 'agency_home', 'client')),
  add column archived_at timestamptz,
  add constraint workspaces_kind_agency check (
    (kind = 'standard' and agency_id is null) or (kind <> 'standard' and agency_id is not null)),
  add constraint workspaces_archived_client check (archived_at is null or kind <> 'agency_home');
create index workspaces_agency_idx on public.workspaces (agency_id) where agency_id is not null;

-- Rows the agency keeps (its team inside a client workspace).
alter table public.workspace_members
  add column via_agency_id uuid references public.agencies (id) on delete cascade;
create index workspace_members_via_agency_idx on public.workspace_members (via_agency_id)
  where via_agency_id is not null;

-- How each agency team member reaches the client workspaces. No row:
-- every client, as an editor. Owners and admins of the home workspace
-- are admins in every client workspace whatever this says.
create table public.agency_members (
  agency_id uuid not null references public.agencies (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  all_clients boolean not null default true,
  default_workspace_role text not null default 'editor'
    check (default_workspace_role in ('admin', 'editor', 'viewer')),
  primary key (agency_id, user_id)
);
alter table public.agency_members enable row level security;

-- Used only when all_clients is false.
create table public.agency_member_workspaces (
  agency_id uuid not null,
  user_id uuid not null,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  role text not null check (role in ('admin', 'editor', 'viewer')),
  primary key (agency_id, user_id, workspace_id),
  foreign key (agency_id, user_id) references public.agency_members (agency_id, user_id)
    on delete cascade
);
alter table public.agency_member_workspaces enable row level security;

create table public.workspace_handovers (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  agency_id uuid not null references public.agencies (id) on delete cascade,
  to_email text not null check (to_email = lower(to_email) and char_length(to_email) <= 320),
  keep_agency_access boolean not null default false,
  status text not null default 'pending'
    check (status in ('pending', 'accepted', 'cancelled', 'expired')),
  -- SHA-256 of the link's token (the token is only in the email).
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  -- Who opened the link signed in as to_email: they become the owner.
  claimed_by uuid references public.profiles (id) on delete set null,
  expires_at timestamptz not null,
  created_by uuid not null references public.profiles (id),
  created_at timestamptz not null default now(),
  accepted_at timestamptz
);
create unique index workspace_handovers_one_pending
  on public.workspace_handovers (workspace_id) where status = 'pending';
alter table public.workspace_handovers enable row level security;
-- No policies: the server reads these after checking the caller's role.
revoke all on public.agency_members, public.agency_member_workspaces,
  public.workspace_handovers from anon, authenticated;
-- Two-factor sign-in, as on every table (migration 37).
create policy "mfa: second factor when enrolled" on public.agencies as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.agency_members as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.agency_member_workspaces as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.workspace_handovers as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));

-- ---------------------------------------------------------------------
-- 2. Who manages a workspace (client users' Plan page), and slots
-- ---------------------------------------------------------------------
create function public.workspace_manager(p_workspace_id uuid)
returns table (agency_name text, support_email text, owner_email text,
               home_workspace_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select a.name, a.support_email, p.email, a.home_workspace_id
    from public.workspaces w
    join public.agencies a on a.id = w.agency_id and a.status = 'active'
    left join public.profiles p on p.id = a.owner_user_id
   where w.id = p_workspace_id and w.kind = 'client'
     and public.is_workspace_member(p_workspace_id);
$$;
revoke all on function public.workspace_manager(uuid) from public, anon;
grant execute on function public.workspace_manager(uuid) to authenticated, service_role;

/** Client workspaces the agency may run at once: the plan's (3 on a
 * trial that isn't paid for yet) plus the slots it bought. */
create function private.agency_slots_allowed(p_agency_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case
           when h.trial_ends_at is not null and not private.workspace_pays(h.id) then 3
           else coalesce(
                  case when h.entitlement_overrides ? 'client_workspace_slots'
                       then coalesce((h.entitlement_overrides ->> 'client_workspace_slots')::integer, 1000) end,
                  case when p.entitlements ? 'client_workspace_slots'
                       then coalesce((p.entitlements ->> 'client_workspace_slots')::integer, 1000) end,
                  0) + a.extra_slots
         end
    from public.agencies a
    join public.workspaces h on h.id = a.home_workspace_id
    join public.plans p on p.id = h.plan_id
   where a.id = p_agency_id;
$$;

create function private.agency_slots_used(p_agency_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer from public.workspaces
   where agency_id = p_agency_id and kind = 'client' and archived_at is null;
$$;
revoke all on function private.agency_slots_allowed(uuid), private.agency_slots_used(uuid)
  from public, anon, authenticated;

create function public.agency_slots(p_agency_id uuid)
returns table (used integer, allowed integer, extra integer)
language sql
stable
security definer
set search_path = ''
as $$
  select private.agency_slots_used(a.id), private.agency_slots_allowed(a.id), a.extra_slots
    from public.agencies a
   where a.id = p_agency_id;
$$;
revoke all on function public.agency_slots(uuid) from public, anon, authenticated;
grant execute on function public.agency_slots(uuid) to service_role;

-- ---------------------------------------------------------------------
-- 3. The agency team inside client workspaces
-- ---------------------------------------------------------------------
-- Rows the agency keeps change only through the functions below (which
-- set haikuform.agency_sync), never by a member's own write.
create function private.guard_agency_memberships()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(current_setting('haikuform.agency_sync', true), '') <> 'on'
     and coalesce(auth.role(), '') in ('authenticated', 'anon')
     and ((tg_op <> 'INSERT' and old.via_agency_id is not null)
          or (tg_op <> 'DELETE' and new.via_agency_id is not null)) then
    raise exception 'The agency manages this person''s access from its Clients page.'
      using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end;
$$;
create trigger workspace_members_guard_agency
  before insert or update or delete on public.workspace_members
  for each row execute function private.guard_agency_memberships();

/** Who from the agency team should be in each client workspace, and
 * with which role. */
create function private.agency_desired_members(p_agency_id uuid)
returns table (workspace_id uuid, user_id uuid, role text)
language sql
stable
security definer
set search_path = ''
as $$
  with a as (
    select * from public.agencies where id = p_agency_id and status = 'active'
  ), team as (
    select m.user_id, m.role::text as home_role,
           coalesce(am.all_clients, true) as all_clients,
           coalesce(am.default_workspace_role, 'editor') as default_role
      from a
      join public.workspace_members m on m.workspace_id = a.home_workspace_id
      left join public.agency_members am on am.agency_id = a.id and am.user_id = m.user_id
  ), clients as (
    select w.id from public.workspaces w join a on w.agency_id = a.id where w.kind = 'client'
  )
  select c.id, t.user_id,
         case when t.user_id = a.owner_user_id then 'owner'
              when t.home_role in ('owner', 'admin') then 'admin'
              when t.all_clients then t.default_role
              else x.role end
    from clients c
    cross join team t
    cross join a
    left join public.agency_member_workspaces x
      on x.agency_id = a.id and x.user_id = t.user_id and x.workspace_id = c.id
   where t.user_id = a.owner_user_id or t.home_role in ('owner', 'admin')
      or t.all_clients or x.role is not null;
$$;

create function private.agency_sync_members(p_agency_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_catalog.set_config('haikuform.agency_sync', 'on', true);
  delete from public.workspace_members wm
   where wm.via_agency_id = p_agency_id
     and wm.user_id <> (select w.owner_id from public.workspaces w where w.id = wm.workspace_id)
     and not exists (select 1 from private.agency_desired_members(p_agency_id) d
                      where d.workspace_id = wm.workspace_id and d.user_id = wm.user_id);
  insert into public.workspace_members as wm (workspace_id, user_id, role, via_agency_id)
  select d.workspace_id, d.user_id, d.role::public.workspace_role, p_agency_id
    from private.agency_desired_members(p_agency_id) d
  on conflict (workspace_id, user_id) do update set role = excluded.role
   where wm.via_agency_id = p_agency_id and wm.role is distinct from excluded.role
     and wm.user_id <> (select w.owner_id from public.workspaces w where w.id = wm.workspace_id);
  perform pg_catalog.set_config('haikuform.agency_sync', 'off', true);
end;
$$;

-- Changes to the home team, or to who reaches which client, re-sync.
create function private.agency_team_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_agency uuid;
begin
  if tg_table_name = 'workspace_members' then
    if coalesce(new.via_agency_id, old.via_agency_id) is not null then
      return null;
    end if;
    select a.id into v_agency from public.agencies a
     where a.home_workspace_id = coalesce(new.workspace_id, old.workspace_id)
       and a.status = 'active';
  else
    v_agency := coalesce(new.agency_id, old.agency_id);
  end if;
  if v_agency is not null then
    perform private.agency_sync_members(v_agency);
  end if;
  return null;
end;
$$;
create trigger workspace_members_agency_team
  after insert or update or delete on public.workspace_members
  for each row execute function private.agency_team_changed();
create trigger agency_members_sync
  after insert or update or delete on public.agency_members
  for each row execute function private.agency_team_changed();
create trigger agency_member_workspaces_sync
  after insert or update or delete on public.agency_member_workspaces
  for each row execute function private.agency_team_changed();

-- ---------------------------------------------------------------------
-- 4. The agency follows the home workspace's plan
-- ---------------------------------------------------------------------
create function private.agency_start(p_home uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws public.workspaces;
  v_agency uuid;
begin
  select * into v_ws from public.workspaces where id = p_home;
  insert into public.agencies (name, owner_user_id, home_workspace_id)
  values (left(v_ws.name, 80), v_ws.owner_id, v_ws.id)
  on conflict (home_workspace_id) do update
    set status = 'active', ended_at = null, owner_user_id = excluded.owner_user_id
  returning id into v_agency;
  update public.workspaces set kind = 'agency_home', agency_id = v_agency where id = p_home;
  insert into public.audit_logs (workspace_id, actor_id, action, target_type, target_id, metadata, outcome)
  values (p_home, null, 'agency.started', 'agency', v_agency::text,
          jsonb_build_object('agency', v_ws.name), 'succeeded');
  return v_agency;
end;
$$;

/** The agency's plan has ended: each client workspace becomes a Free
 * workspace of its own, with its data. Its owner is its first client
 * admin, or the agency owner when it has none; the agency team stays in
 * as editors, whom the new owner can remove. */
create function private.agency_end(p_agency_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a public.agencies;
  v_ws record;
  v_owner uuid;
begin
  select * into v_a from public.agencies where id = p_agency_id for update;
  if not found or v_a.status = 'ended' then return; end if;
  perform pg_catalog.set_config('formcraft.admin_apply', 'on', true);
  perform pg_catalog.set_config('haikuform.agency_sync', 'on', true);
  update public.agencies set status = 'ended', ended_at = now() where id = p_agency_id;
  update public.workspace_handovers set status = 'cancelled'
   where agency_id = p_agency_id and status = 'pending';
  for v_ws in
    select id, name from public.workspaces where agency_id = p_agency_id and kind = 'client'
  loop
    select m.user_id into v_owner from public.workspace_members m
     where m.workspace_id = v_ws.id and m.via_agency_id is null and m.role = 'admin'
     order by m.created_at limit 1;
    v_owner := coalesce(v_owner, v_a.owner_user_id);
    update public.workspaces
       set owner_id = v_owner, agency_id = null, kind = 'standard', plan_id = 'free'
     where id = v_ws.id;
    insert into public.workspace_members (workspace_id, user_id, role)
    values (v_ws.id, v_owner, 'owner')
    on conflict (workspace_id, user_id) do update set role = 'owner', via_agency_id = null;
    update public.workspace_members
       set via_agency_id = null, role = 'editor'
     where workspace_id = v_ws.id and via_agency_id = p_agency_id and user_id <> v_owner;
    insert into public.audit_logs (workspace_id, actor_id, action, target_type, target_id, metadata, outcome)
    values (v_ws.id, null, 'agency.client_released', 'workspace', v_ws.id::text,
            jsonb_build_object('agency', v_a.name, 'to', 'free'), 'succeeded');
  end loop;
  update public.workspaces set kind = 'standard', agency_id = null
   where id = v_a.home_workspace_id;
  perform pg_catalog.set_config('haikuform.agency_sync', 'off', true);
  insert into public.audit_logs (workspace_id, actor_id, action, target_type, target_id, metadata, outcome)
  values (v_a.home_workspace_id, null, 'agency.ended', 'agency', p_agency_id::text,
          jsonb_build_object('agency', v_a.name), 'succeeded');
end;
$$;

-- Address-suggestion quotas cut on 9 Dec 2026 reach existing paid
-- workspaces at renewal: they keep the old quota as an override until
-- then (section 9). A plan change ends that early.
create table private.address_quota_grandfathered (
  workspace_id uuid primary key references public.workspaces (id) on delete cascade,
  old_quota integer not null,
  until timestamptz not null
);
alter table private.address_quota_grandfathered enable row level security;

create function private.workspace_plan_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.plan_id is not distinct from old.plan_id then
    return null;
  end if;
  if exists (select 1 from private.address_quota_grandfathered g where g.workspace_id = new.id) then
    perform private.end_address_grandfathering(new.id);
  end if;
  if new.plan_id = 'agency' and new.kind = 'standard' then
    perform private.agency_start(new.id);
  elsif old.plan_id = 'agency' and new.kind = 'agency_home' then
    perform private.agency_end(new.agency_id);
  end if;
  return null;
end;
$$;

create function private.end_address_grandfathering(p_workspace_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_g private.address_quota_grandfathered;
begin
  delete from private.address_quota_grandfathered where workspace_id = p_workspace_id
  returning * into v_g;
  if not found then return; end if;
  perform pg_catalog.set_config('formcraft.admin_apply', 'on', true);
  -- Only the override this put there: staff may have set another since.
  update public.workspaces
     set entitlement_overrides = entitlement_overrides - 'address_lookups_per_month'
   where id = p_workspace_id
     and (entitlement_overrides ->> 'address_lookups_per_month')::integer = v_g.old_quota;
end;
$$;

create trigger workspaces_plan_changed
  after update of plan_id on public.workspaces
  for each row execute function private.workspace_plan_changed();

-- ---------------------------------------------------------------------
-- 5. Client workspaces: create, archive, restore, attach, hand over
-- ---------------------------------------------------------------------
-- Called by the server (service role) once it has checked the caller is
-- an owner or admin of the agency's home workspace; each re-checks that.
create function private.agency_admin(p_agency_id uuid, p_actor uuid)
returns public.agencies
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a public.agencies;
begin
  select * into v_a from public.agencies where id = p_agency_id for update;
  if not found or v_a.status <> 'active' then
    raise exception 'agency_not_active' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.workspace_members m
                  where m.workspace_id = v_a.home_workspace_id and m.user_id = p_actor
                    and m.role in ('owner', 'admin') and m.via_agency_id is null) then
    raise exception 'not_agency_admin' using errcode = 'P0001';
  end if;
  return v_a;
end;
$$;

create function public.agency_create_client(
  p_agency_id uuid, p_actor uuid, p_name text, p_slug text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a public.agencies;
  v_id uuid;
begin
  -- The agency row is locked (agency_admin): two quick clicks queue here.
  v_a := private.agency_admin(p_agency_id, p_actor);
  if private.agency_slots_used(p_agency_id) >= private.agency_slots_allowed(p_agency_id) then
    raise exception 'no_free_slot' using errcode = 'P0001';
  end if;
  insert into public.workspaces (name, slug, owner_id, plan_id, agency_id, kind)
  values (p_name, p_slug, v_a.owner_user_id, 'agency', p_agency_id, 'client')
  returning id into v_id;
  perform private.agency_sync_members(p_agency_id);
  return v_id;
end;
$$;

create function public.agency_set_archived(
  p_agency_id uuid, p_actor uuid, p_workspace_id uuid, p_archived boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a public.agencies;
  v_ws public.workspaces;
begin
  v_a := private.agency_admin(p_agency_id, p_actor);
  select * into v_ws from public.workspaces
   where id = p_workspace_id and agency_id = p_agency_id and kind = 'client' for update;
  if not found then raise exception 'not_a_client' using errcode = 'P0001'; end if;
  if p_archived then
    if v_ws.archived_at is not null then return; end if;
    update public.workspace_handovers set status = 'cancelled'
     where workspace_id = p_workspace_id and status = 'pending';
    update public.workspaces set archived_at = now() where id = p_workspace_id;
  else
    if v_ws.archived_at is null then return; end if;
    if private.agency_slots_used(p_agency_id) >= private.agency_slots_allowed(p_agency_id) then
      raise exception 'no_free_slot' using errcode = 'P0001';
    end if;
    update public.workspaces set archived_at = null where id = p_workspace_id;
  end if;
end;
$$;

/** An existing workspace the agency owner also owns becomes a client
 * workspace (its own subscription is cancelled by the server). */
create function public.agency_attach_workspace(
  p_agency_id uuid, p_actor uuid, p_workspace_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a public.agencies;
  v_ws public.workspaces;
begin
  v_a := private.agency_admin(p_agency_id, p_actor);
  select * into v_ws from public.workspaces where id = p_workspace_id for update;
  if not found or v_ws.owner_id <> p_actor or v_a.owner_user_id <> p_actor then
    raise exception 'not_owner_of_both' using errcode = 'P0001';
  end if;
  if v_ws.kind <> 'standard' or v_ws.plan_id = 'enterprise' then
    raise exception 'cannot_attach' using errcode = 'P0001';
  end if;
  if private.agency_slots_used(p_agency_id) >= private.agency_slots_allowed(p_agency_id) then
    raise exception 'no_free_slot' using errcode = 'P0001';
  end if;
  perform pg_catalog.set_config('formcraft.admin_apply', 'on', true);
  update public.workspaces
     set agency_id = p_agency_id, kind = 'client', plan_id = 'agency',
         trial_ends_at = null, trial_return_plan = null, trial_return_overrides = null
   where id = p_workspace_id;
  perform private.agency_sync_members(p_agency_id);
end;
$$;

/** The new owner took the workspace: it leaves the agency, on the plan
 * they chose (Free, or the one they just paid for). */
create function private.agency_complete_handover(p_handover_id uuid, p_plan_id text)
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
    update public.workspace_members set via_agency_id = null, role = 'editor'
     where workspace_id = v_h.workspace_id and via_agency_id = v_h.agency_id;
  else
    delete from public.workspace_members
     where workspace_id = v_h.workspace_id and via_agency_id = v_h.agency_id;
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

/** Picking Free on the handover page (paid plans complete when the
 * provider confirms the payment, in billing_apply_subscription). */
create function public.agency_accept_handover_free(p_handover_id uuid, p_actor uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.workspace_handovers
                  where id = p_handover_id and claimed_by = p_actor) then
    raise exception 'handover_not_open' using errcode = 'P0001';
  end if;
  perform private.agency_complete_handover(p_handover_id, 'free');
end;
$$;

revoke all on function private.agency_desired_members(uuid), private.agency_sync_members(uuid),
  private.agency_start(uuid), private.agency_end(uuid), private.agency_admin(uuid, uuid),
  private.agency_complete_handover(uuid, text), private.end_address_grandfathering(uuid)
  from public, anon, authenticated;
revoke all on function public.agency_create_client(uuid, uuid, text, text),
  public.agency_set_archived(uuid, uuid, uuid, boolean),
  public.agency_attach_workspace(uuid, uuid, uuid),
  public.agency_accept_handover_free(uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.agency_create_client(uuid, uuid, text, text),
  public.agency_set_archived(uuid, uuid, uuid, boolean),
  public.agency_attach_workspace(uuid, uuid, uuid),
  public.agency_accept_handover_free(uuid, uuid)
  to service_role;

/** Deletes a client workspace archived for 30 days or more, once its
 * name is typed (the server checks that too). Its stored files are
 * queued for the ops job; the agency's audit log keeps the record. */
create function public.agency_delete_client(
  p_agency_id uuid, p_actor uuid, p_workspace_id uuid, p_typed_name text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a public.agencies;
  v_ws public.workspaces;
  v_files integer;
begin
  v_a := private.agency_admin(p_agency_id, p_actor);
  select * into v_ws from public.workspaces
   where id = p_workspace_id and agency_id = p_agency_id and kind = 'client' for update;
  if not found then raise exception 'not_a_client' using errcode = 'P0001'; end if;
  if v_ws.archived_at is null or v_ws.archived_at > now() - interval '30 days' then
    raise exception 'not_archived_long_enough' using errcode = 'P0001';
  end if;
  if btrim(coalesce(p_typed_name, '')) <> v_ws.name then
    raise exception 'name_mismatch' using errcode = 'P0001';
  end if;
  insert into private.storage_deletions (bucket, path, reason)
  select 'response-uploads', u.storage_path, 'client_deleted:' || v_ws.id
    from public.uploads u
    join public.responses r on r.id = u.response_id
    join public.forms f on f.id = r.form_id
   where f.workspace_id = v_ws.id;
  get diagnostics v_files = row_count;
  insert into public.audit_logs (workspace_id, actor_id, action, target_type, target_id, metadata, outcome)
  values (v_a.home_workspace_id, p_actor, 'agency.client_deleted', 'workspace', v_ws.id::text,
          jsonb_build_object('agency', v_a.name, 'client', v_ws.name, 'files', v_files),
          'succeeded');
  delete from public.workspaces where id = v_ws.id;
end;
$$;
revoke all on function public.agency_delete_client(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.agency_delete_client(uuid, uuid, uuid, text) to service_role;

-- ---------------------------------------------------------------------
-- 6. Archived client workspaces are read-only and closed (migration 71)
-- ---------------------------------------------------------------------
create or replace function public.workspace_status(p_workspace_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case when archived_at is not null then 'suspended' else status end
      from public.workspaces where id = p_workspace_id), 'active');
$$;

create or replace function public.form_workspace_status(p_form_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case when w.archived_at is not null then 'suspended' else w.status end
      from public.forms f join public.workspaces w on w.id = f.workspace_id
     where f.id = p_form_id), 'active');
$$;

-- ---------------------------------------------------------------------
-- 7. Limits shared across an agency
-- ---------------------------------------------------------------------
/** The agency whose limits this workspace shares, if any. */
create function private.usage_pool_agency(p_workspace_id uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select a.id from public.workspaces w
    join public.agencies a on a.id = w.agency_id and a.status = 'active'
   where w.id = p_workspace_id;
$$;

-- As before for one workspace. In an agency, the limit is the agency's
-- total across its workspaces: the agency row is locked so two takes at
-- once can't both pass, and the counter is still kept per workspace.
create or replace function public.spend_usage(
  p_workspace_id uuid,
  p_metric text,
  p_limit bigint,
  p_amount bigint default 1
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_period date := date_trunc('month', now() at time zone 'utc')::date;
  v_value bigint;
  v_agency uuid;
  v_total bigint;
begin
  if p_amount <= 0 then
    raise exception 'amount must be positive';
  end if;
  if p_limit is not null and p_amount > p_limit then
    return null;
  end if;
  v_agency := case when p_limit is not null then private.usage_pool_agency(p_workspace_id) end;
  if v_agency is null then
    insert into public.usage_counters as u (workspace_id, metric, period_start, value)
    values (p_workspace_id, p_metric, v_period, p_amount)
    on conflict (workspace_id, metric, period_start) do update
      set value = u.value + excluded.value
      where p_limit is null or u.value + excluded.value <= p_limit
    returning value into v_value;
    return v_value;
  end if;
  perform 1 from public.agencies where id = v_agency for update;
  select coalesce(sum(u.value), 0) into v_total
    from public.usage_counters u
    join public.workspaces w on w.id = u.workspace_id
   where w.agency_id = v_agency and u.metric = p_metric and u.period_start = v_period;
  if v_total + p_amount > p_limit then
    return null;
  end if;
  insert into public.usage_counters as u (workspace_id, metric, period_start, value)
  values (p_workspace_id, p_metric, v_period, p_amount)
  on conflict (workspace_id, metric, period_start) do update
    set value = u.value + excluded.value;
  return v_total + p_amount;
end;
$$;

/** Bytes stored by every workspace sharing this one's limits. */
create function public.pooled_storage_bytes(p_workspace_id uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
set statement_timeout = '10s'
as $$
  select coalesce(sum(u.size_bytes), 0)::bigint
    from public.uploads u
    join public.responses r on r.id = u.response_id
    join public.forms f on f.id = r.form_id
   where u.status <> 'deleted'
     and f.workspace_id in (
       select p_workspace_id where private.usage_pool_agency(p_workspace_id) is null
       union all
       select w.id from public.workspaces w
        where w.agency_id = private.usage_pool_agency(p_workspace_id));
$$;

/** A monthly counter summed across the workspaces sharing limits. */
create function public.pooled_usage(p_workspace_id uuid, p_metric text)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(u.value), 0)::bigint
    from public.usage_counters u
   where u.metric = p_metric
     and u.period_start = date_trunc('month', now() at time zone 'utc')::date
     and u.workspace_id in (
       select p_workspace_id where private.usage_pool_agency(p_workspace_id) is null
       union all
       select w.id from public.workspaces w
        where w.agency_id = private.usage_pool_agency(p_workspace_id));
$$;

/** The Clients page: each of the agency's workspaces with its share. */
create function public.agency_usage(p_agency_id uuid)
returns table (
  workspace_id uuid, name text, kind text, archived_at timestamptz,
  forms integer, responses bigint, emails bigint, ai_credits bigint, address_lookups bigint,
  storage_bytes bigint, custom_domain text, last_activity timestamptz,
  handover_pending boolean
)
language sql
stable
security definer
set search_path = ''
set statement_timeout = '15s'
as $$
  with ws as (
    select w.* from public.workspaces w where w.agency_id = p_agency_id
  ), counters as (
    select u.workspace_id,
           sum(u.value) filter (where u.metric = 'completed_responses') as responses,
           sum(u.value) filter (where u.metric = 'emails') as emails,
           sum(u.value) filter (where u.metric = 'ai_credits') as ai_credits,
           sum(u.value) filter (where u.metric = 'address_lookups') as address_lookups
      from public.usage_counters u
     where u.workspace_id in (select id from ws)
       and u.period_start = date_trunc('month', now() at time zone 'utc')::date
     group by u.workspace_id
  ), files as (
    select f.workspace_id, sum(up.size_bytes)::bigint as bytes
      from public.uploads up
      join public.responses r on r.id = up.response_id
      join public.forms f on f.id = r.form_id
     where f.workspace_id in (select id from ws) and up.status <> 'deleted'
     group by f.workspace_id
  )
  select ws.id, ws.name, ws.kind, ws.archived_at,
         (select count(*)::integer from public.forms f
           where f.workspace_id = ws.id and f.deleted_at is null and f.archived_at is null),
         coalesce(c.responses, 0), coalesce(c.emails, 0), coalesce(c.ai_credits, 0),
         coalesce(c.address_lookups, 0), coalesce(fl.bytes, 0),
         (select d.hostname from public.custom_domains d
           where d.workspace_id = ws.id and d.status = 'verified'
           order by d.verified_at limit 1),
         greatest(ws.updated_at,
                  (select max(f.updated_at) from public.forms f where f.workspace_id = ws.id),
                  (select max(r.created_at) from public.responses r
                     join public.forms f on f.id = r.form_id where f.workspace_id = ws.id)),
         exists (select 1 from public.workspace_handovers h
                  where h.workspace_id = ws.id and h.status = 'pending' and h.expires_at > now())
    from ws
    left join counters c on c.workspace_id = ws.id
    left join files fl on fl.workspace_id = ws.id
   order by ws.kind <> 'agency_home', lower(ws.name);
$$;
revoke all on function private.usage_pool_agency(uuid) from public, anon, authenticated;
revoke all on function public.pooled_storage_bytes(uuid), public.pooled_usage(uuid, text),
  public.agency_usage(uuid) from public, anon, authenticated;
grant execute on function public.pooled_storage_bytes(uuid), public.pooled_usage(uuid, text),
  public.agency_usage(uuid) to service_role;

-- ---------------------------------------------------------------------
-- 8. Billing: extra slots and handovers
-- ---------------------------------------------------------------------
-- A Razorpay plan object for Agency with extra slots built in (Razorpay
-- subscriptions hold one plan): which slot count it carries.
alter table private.billing_provider_plans
  add column extra_slots integer not null default 0 check (extra_slots between 0 and 1000);

create function public.billing_remember_provider_plan_slots(
  p_provider text, p_plan_id text, p_interval text, p_currency text, p_amount integer,
  p_provider_plan_id text, p_extra_slots integer
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into private.billing_provider_plans
    (provider, plan_id, billing_interval, currency, amount_minor, provider_plan_id, extra_slots)
  values (p_provider, p_plan_id, p_interval, p_currency, p_amount, p_provider_plan_id,
          p_extra_slots)
  on conflict do nothing;
$$;

drop function public.billing_plan_for_provider_plan(text, text);
create function public.billing_plan_for_provider_plan(p_provider text, p_provider_plan_id text)
returns table (plan_id text, billing_interval text, extra_slots integer)
language sql
stable
security definer
set search_path = ''
as $$
  select plan_id, billing_interval, extra_slots from private.billing_provider_plans
   where provider = p_provider and provider_plan_id = p_provider_plan_id
   limit 1;
$$;

drop function public.billing_apply_subscription(uuid, text, text, text, text, text, text, text, timestamptz, boolean);
/**
 * Applies a provider's subscription state (migration 84), and now:
 * - p_extra_slots (Agency): the slots the provider has confirmed.
 * - A client workspace's own subscription is its handover being paid
 *   for: when it's active, the handover completes and the workspace takes
 *   the plan. Otherwise (a workspace attached to an agency whose old
 *   subscription runs to its period end) it never moves the plan.
 */
create function public.billing_apply_subscription(
  p_workspace_id uuid,
  p_provider text,
  p_subscription_id text,
  p_customer_id text,
  p_plan_id text,
  p_interval text,
  p_currency text,
  p_status text,
  p_current_period_end timestamptz,
  p_cancel_at_period_end boolean,
  p_extra_slots integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws public.workspaces;
  v_from text;
  v_to text;
  v_handover uuid;
begin
  if not exists (select 1 from public.plans where id = p_plan_id and is_public and id <> 'free') then
    raise exception 'not a paid plan: %', p_plan_id;
  end if;
  select * into v_ws from public.workspaces where id = p_workspace_id for update;
  if not found then
    raise exception 'no such workspace';
  end if;
  v_from := v_ws.plan_id;

  insert into public.billing_subscriptions as s
    (workspace_id, provider, provider_subscription_id, provider_customer_id, plan_id,
     billing_interval, currency, status, current_period_end, cancel_at_period_end)
  values (p_workspace_id, p_provider, p_subscription_id, p_customer_id, p_plan_id,
          p_interval, p_currency, p_status, p_current_period_end, coalesce(p_cancel_at_period_end, false))
  on conflict (provider, provider_subscription_id) do update set
    provider_customer_id = coalesce(excluded.provider_customer_id, s.provider_customer_id),
    plan_id = excluded.plan_id,
    billing_interval = excluded.billing_interval,
    status = excluded.status,
    current_period_end = coalesce(excluded.current_period_end, s.current_period_end),
    cancel_at_period_end = excluded.cancel_at_period_end,
    updated_at = now()
  where s.workspace_id = p_workspace_id;

  if v_ws.kind = 'client' then
    if p_status in ('active', 'past_due') and p_plan_id <> 'agency' then
      select h.id into v_handover from public.workspace_handovers h
       where h.workspace_id = p_workspace_id and h.status = 'pending'
         and h.expires_at > now() and h.claimed_by is not null;
      if v_handover is not null then
        perform private.agency_complete_handover(v_handover, p_plan_id);
        return jsonb_build_object('plan_changed', true, 'from', v_from, 'to', p_plan_id,
                                  'handover', v_handover);
      end if;
    end if;
    return jsonb_build_object('plan_changed', false, 'from', v_from, 'to', v_from);
  end if;

  v_to := v_from;
  if p_status in ('active', 'past_due') then
    v_to := p_plan_id;
  elsif p_status in ('cancelled', 'ended') and v_from = p_plan_id
        and not exists (select 1 from public.billing_subscriptions o
                         where o.workspace_id = p_workspace_id
                           and o.provider_subscription_id <> p_subscription_id
                           and o.status in ('active', 'past_due')) then
    v_to := 'free';
  end if;
  if v_to is distinct from v_from then
    update public.workspaces set plan_id = v_to where id = p_workspace_id;
  end if;
  if p_extra_slots is not null and p_plan_id = 'agency' and p_status in ('active', 'past_due') then
    update public.agencies set extra_slots = greatest(0, least(p_extra_slots, 1000))
     where home_workspace_id = p_workspace_id and status = 'active'
       and extra_slots is distinct from greatest(0, least(p_extra_slots, 1000));
  end if;
  return jsonb_build_object('plan_changed', v_to is distinct from v_from, 'from', v_from, 'to', v_to);
end;
$$;
revoke all on function public.billing_apply_subscription(uuid, text, text, text, text, text, text, text, timestamptz, boolean, integer) from public, anon, authenticated;
revoke all on function public.billing_plan_for_provider_plan(text, text) from public, anon, authenticated;
revoke all on function public.billing_remember_provider_plan_slots(text, text, text, text, integer, text, integer) from public, anon, authenticated;
grant execute on function public.billing_apply_subscription(uuid, text, text, text, text, text, text, text, timestamptz, boolean, integer) to service_role;
grant execute on function public.billing_plan_for_provider_plan(text, text) to service_role;
grant execute on function public.billing_remember_provider_plan_slots(text, text, text, text, integer, text, integer) to service_role;

-- ---------------------------------------------------------------------
-- 9. Address-suggestion quotas (9 Dec 2026): existing paid workspaces
--    keep the old quota until their renewal (owner's answer, 10 Dec)
-- ---------------------------------------------------------------------
insert into private.address_quota_grandfathered (workspace_id, old_quota, until)
select w.id,
       case w.plan_id when 'starter' then 500 when 'pro' then 2000 else 2500 end,
       coalesce((select max(b.current_period_end) from public.billing_subscriptions b
                  where b.workspace_id = w.id and b.status in ('active', 'past_due')),
                now() + interval '30 days')
  from public.workspaces w
 where w.plan_id in ('starter', 'pro', 'business')
   and w.trial_ends_at is null
   and not (w.entitlement_overrides ? 'address_lookups_per_month');

update public.workspaces w
   set entitlement_overrides = w.entitlement_overrides
         || jsonb_build_object('address_lookups_per_month', g.old_quota)
  from private.address_quota_grandfathered g
 where g.workspace_id = w.id;

/** From the ops job: grandfathered quotas whose renewal has come. */
create function public.ops_end_address_grandfathering()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_count integer := 0;
begin
  for v_id in
    select g.workspace_id from private.address_quota_grandfathered g
     where g.until <= now() limit 500
  loop
    perform private.end_address_grandfathering(v_id);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

/** From the ops job: pending handovers past their 14 days expire. */
create function public.ops_expire_handovers()
returns integer
language sql
security definer
set search_path = ''
as $$
  with expired as (
    update public.workspace_handovers set status = 'expired'
     where status = 'pending' and expires_at <= now()
    returning 1)
  select count(*)::integer from expired;
$$;
revoke all on function public.ops_end_address_grandfathering(), public.ops_expire_handovers()
  from public, anon, authenticated;
grant execute on function public.ops_end_address_grandfathering(), public.ops_expire_handovers()
  to service_role;

/** Agencies whose plan ends within 14 days and whose owner hasn't been
 * told yet for that date: the ops job emails the owner the clients to
 * hand over, then marks it (agency_ending_noticed). */
create function public.ops_agencies_ending()
returns table (agency_id uuid, agency_name text, owner_email text, ends_at timestamptz,
               clients text[])
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.name, p.email, s.current_period_end,
         coalesce((select array_agg(w.name order by w.name) from public.workspaces w
                    where w.agency_id = a.id and w.kind = 'client' and w.archived_at is null),
                  '{}')
    from public.agencies a
    join public.profiles p on p.id = a.owner_user_id
    join lateral (
      select b.current_period_end from public.billing_subscriptions b
       where b.workspace_id = a.home_workspace_id and b.plan_id = 'agency'
         and b.status in ('active', 'past_due') and b.cancel_at_period_end
       order by b.updated_at desc limit 1) s on true
   where a.status = 'active'
     and s.current_period_end between now() and now() + interval '14 days'
     and a.ending_notice_for is distinct from s.current_period_end
   limit 100;
$$;

create function public.agency_ending_noticed(p_agency_id uuid, p_ends_at timestamptz)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.agencies set ending_notice_for = p_ends_at where id = p_agency_id;
$$;
revoke all on function public.ops_agencies_ending(), public.agency_ending_noticed(uuid, timestamptz)
  from public, anon, authenticated;
grant execute on function public.ops_agencies_ending(), public.agency_ending_noticed(uuid, timestamptz)
  to service_role;

/** Staff: a workspace's agency, if any (P1 spec 1): its own workspace
 * or the agency it's a client of, with slots. */
create function public.admin_workspace_agency(p_workspace_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_staff uuid := private.check_staff('customers.read');
  v_ws public.workspaces;
  v_a public.agencies;
begin
  if v_staff is null then return private.denial(); end if;
  select * into v_ws from public.workspaces where id = p_workspace_id;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  if v_ws.agency_id is null then return jsonb_build_object('ok', true, 'agency', null); end if;
  select * into v_a from public.agencies where id = v_ws.agency_id;
  return jsonb_build_object('ok', true,
    'kind', v_ws.kind,
    'archived_at', v_ws.archived_at,
    'agency', jsonb_build_object(
      'id', v_a.id, 'name', v_a.name, 'status', v_a.status,
      'home_workspace_id', v_a.home_workspace_id,
      'extra_slots', v_a.extra_slots,
      'used', private.agency_slots_used(v_a.id),
      'allowed', private.agency_slots_allowed(v_a.id)));
end;
$$;

/** Staff: every agency, with its plan, slots and status. */
create function public.admin_list_agencies()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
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
      join public.workspaces w on w.id = a.home_workspace_id), '[]'::jsonb));
end;
$$;
revoke all on function public.admin_workspace_agency(uuid), public.admin_list_agencies()
  from public, anon;
grant execute on function public.admin_workspace_agency(uuid), public.admin_list_agencies()
  to authenticated;

-- ---------------------------------------------------------------------
-- Templates "for all my clients": saved in the agency's own workspace,
-- offered in every client workspace's library under the agency's name.
-- ---------------------------------------------------------------------
alter table public.workspace_templates drop constraint workspace_templates_visibility_check;
alter table public.workspace_templates add constraint workspace_templates_visibility_check
  check (visibility in ('private', 'workspace', 'clients'));

create function private.workspace_templates_clients_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.visibility = 'clients' and not exists (
       select 1 from public.workspaces where id = new.workspace_id and kind = 'agency_home') then
    raise exception 'Only an agency''s own workspace can share templates with its clients.'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger workspace_templates_clients_guard
  before insert or update of visibility on public.workspace_templates
  for each row execute function private.workspace_templates_clients_guard();

/** Whether the signed-in person is in a client workspace of the agency
 * whose own workspace this is (for its shared templates). */
create function public.reads_agency_templates(p_home uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.agencies a
      join public.workspaces w on w.agency_id = a.id and w.kind = 'client'
                              and w.archived_at is null
      join public.workspace_members m on m.workspace_id = w.id
                                     and m.user_id = (select auth.uid())
     where a.home_workspace_id = p_home and a.status = 'active');
$$;
revoke all on function public.reads_agency_templates(uuid) from public, anon;
grant execute on function public.reads_agency_templates(uuid) to authenticated;

drop policy "workspace_templates: members read shared, creators their own"
  on public.workspace_templates;
create policy "workspace_templates: members read shared, creators their own"
  on public.workspace_templates for select to authenticated
  using (
    public.is_workspace_member(workspace_id)
    and (visibility in ('workspace', 'clients') or created_by = (select auth.uid()))
  );
create policy "workspace_templates: an agency's clients read its shared ones"
  on public.workspace_templates for select to authenticated
  using (visibility = 'clients' and public.reads_agency_templates(workspace_id));

-- ---------------------------------------------------------------------
-- 10. API: a key that may read the agency's workspaces
-- ---------------------------------------------------------------------
alter table public.api_keys drop constraint if exists api_keys_scopes_check;
alter table public.api_keys add constraint api_keys_scopes_check
  check (scopes <@ array['forms:read', 'forms:write', 'responses:read', 'hooks:write',
                         'agency:read']::text[]);

-- ---------------------------------------------------------------------
-- 11. Plans and entitlement keys (scripts/plan-sql.ts)
-- ---------------------------------------------------------------------
create or replace function private.entitlement_kinds()
returns table (key text, kind text)
language sql
immutable
set search_path = ''
as $$
  select * from (values
    ('responses_per_month', 'limit'), ('members', 'limit'), ('upload_mb', 'limit'),
    ('storage_mb', 'limit'), ('custom_domains', 'limit'), ('ai_credits_per_month', 'limit'),
    ('emails_per_month', 'limit'), ('address_lookups_per_month', 'limit'), ('recording_seconds', 'limit'),
    ('booking_types', 'limit'), ('api_requests_per_minute', 'limit'), ('api_burst', 'limit'),
    ('api_requests_per_day', 'limit'), ('api_keys', 'limit'), ('client_workspace_slots', 'limit'),
    ('popup_embeds', 'feature'), ('multilingual', 'feature'), ('scheduling', 'feature'),
    ('slack', 'feature'), ('payments', 'feature'), ('api_access', 'feature'),
    ('remove_branding', 'feature'), ('custom_fonts', 'feature'), ('custom_seo', 'feature'),
    ('email_templates', 'feature'), ('confirmation_emails', 'feature'), ('tracking_pixels', 'feature'),
    ('calendar_sync', 'feature'), ('business_apps', 'feature'), ('partial_responses', 'feature'),
    ('advanced_analytics', 'feature'), ('pdf_documents', 'feature'), ('ai_form_tools', 'feature'),
    ('folders', 'feature'), ('advanced_pixels', 'feature'), ('team_hosts', 'feature'),
    ('crm', 'feature'), ('ai_insights', 'feature'), ('advanced_reports', 'feature'),
    ('step_timing', 'feature'), ('meta_capi', 'feature'), ('response_workflow', 'feature'),
    ('submission_editing', 'feature'), ('team_notifications', 'feature'), ('block_library', 'feature'),
    ('advanced_logic', 'feature'), ('data_lookups', 'feature'), ('dynamic_themes', 'feature'),
    ('embed_controls', 'feature'), ('ab_testing', 'feature'), ('email_otp', 'feature'),
    ('multiple_workspaces', 'feature'), ('granular_permissions', 'feature'), ('audit_log', 'feature'),
    ('auto_deletion', 'feature'), ('sso', 'feature'), ('scim', 'feature'),
    ('client_workspaces', 'feature')
  ) e(key, kind);
$$;

insert into public.plans (id, name, sort_order, entitlements, monthly_usd, annual_usd, monthly_inr, annual_inr, is_public, tagline)
values
  ('free', 'Free', 0, '{"responses_per_month":5000,"members":1,"upload_mb":10,"storage_mb":1000,"custom_domains":0,"ai_credits_per_month":0,"emails_per_month":500,"address_lookups_per_month":0,"recording_seconds":60,"booking_types":1,"api_requests_per_minute":60,"api_burst":100,"api_requests_per_day":5000,"api_keys":2,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":false,"custom_fonts":false,"custom_seo":false,"email_templates":false,"confirmation_emails":false,"tracking_pixels":false,"calendar_sync":false,"business_apps":false,"partial_responses":false,"advanced_analytics":false,"pdf_documents":false,"ai_form_tools":false,"folders":false,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ab_testing":false,"email_otp":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false}'::jsonb, 0, 0, 0, 0, true, 'Individuals, students, testing'),
  ('starter', 'Starter', 1, '{"responses_per_month":10000,"members":3,"upload_mb":50,"storage_mb":10000,"custom_domains":1,"ai_credits_per_month":100,"emails_per_month":2000,"address_lookups_per_month":250,"recording_seconds":180,"booking_types":null,"api_requests_per_minute":150,"api_burst":1000,"api_requests_per_day":50000,"api_keys":5,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":false,"team_hosts":false,"crm":false,"ai_insights":false,"advanced_reports":false,"step_timing":false,"meta_capi":false,"response_workflow":false,"submission_editing":false,"team_notifications":false,"block_library":false,"advanced_logic":false,"data_lookups":false,"dynamic_themes":false,"embed_controls":false,"ab_testing":false,"email_otp":false,"multiple_workspaces":false,"granular_permissions":false,"audit_log":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false}'::jsonb, 19, 15, 1599, 1299, true, 'Creators, freelancers, small businesses'),
  ('pro', 'Pro', 2, '{"responses_per_month":25000,"members":10,"upload_mb":100,"storage_mb":50000,"custom_domains":3,"ai_credits_per_month":1000,"emails_per_month":10000,"address_lookups_per_month":500,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":300,"api_burst":10000,"api_requests_per_day":250000,"api_keys":25,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ab_testing":true,"email_otp":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":false,"auto_deletion":false,"sso":false,"scim":false,"client_workspaces":false}'::jsonb, 49, 39, 4199, 3299, true, 'Growing teams, marketers, agencies'),
  ('business', 'Business', 3, '{"responses_per_month":50000,"members":null,"upload_mb":100,"storage_mb":200000,"custom_domains":null,"ai_credits_per_month":2000,"emails_per_month":25000,"address_lookups_per_month":750,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ab_testing":true,"email_otp":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false}'::jsonb, 89, 69, 7599, 5899, true, 'Larger teams, IT-managed companies'),
  ('agency', 'Agency', 4, '{"responses_per_month":150000,"members":null,"upload_mb":100,"storage_mb":500000,"custom_domains":null,"ai_credits_per_month":4000,"emails_per_month":60000,"address_lookups_per_month":1000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":10,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ab_testing":true,"email_otp":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":true}'::jsonb, 149, 119, 12499, 9999, true, 'Agencies running forms for clients'),
  ('enterprise', 'Enterprise', 5, '{"responses_per_month":null,"members":null,"upload_mb":100,"storage_mb":null,"custom_domains":null,"ai_credits_per_month":5000,"emails_per_month":100000,"address_lookups_per_month":10000,"recording_seconds":600,"booking_types":null,"api_requests_per_minute":1000,"api_burst":50000,"api_requests_per_day":null,"api_keys":null,"client_workspace_slots":0,"popup_embeds":true,"multilingual":true,"scheduling":true,"slack":true,"payments":true,"api_access":true,"remove_branding":true,"custom_fonts":true,"custom_seo":true,"email_templates":true,"confirmation_emails":true,"tracking_pixels":true,"calendar_sync":true,"business_apps":true,"partial_responses":true,"advanced_analytics":true,"pdf_documents":true,"ai_form_tools":true,"folders":true,"advanced_pixels":true,"team_hosts":true,"crm":true,"ai_insights":true,"advanced_reports":true,"step_timing":true,"meta_capi":true,"response_workflow":true,"submission_editing":true,"team_notifications":true,"block_library":true,"advanced_logic":true,"data_lookups":true,"dynamic_themes":true,"embed_controls":true,"ab_testing":true,"email_otp":true,"multiple_workspaces":true,"granular_permissions":true,"audit_log":true,"auto_deletion":true,"sso":true,"scim":true,"client_workspaces":false}'::jsonb, null, null, null, null, false, null)
on conflict (id) do update set
  name = excluded.name,
  sort_order = excluded.sort_order,
  entitlements = excluded.entitlements,
  monthly_usd = excluded.monthly_usd,
  annual_usd = excluded.annual_usd,
  monthly_inr = excluded.monthly_inr,
  annual_inr = excluded.annual_inr,
  is_public = excluded.is_public,
  tagline = excluded.tagline;
