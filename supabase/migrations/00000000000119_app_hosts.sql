-- P1 spec 3: full white-label, phase C (client sign-in on the agency's
-- domain).
--
-- An agency points a host it owns (forms.acme.agency) at Haikuform with a
-- CNAME and proves it owns it with a TXT record, as for form domains.
-- Once verified, that host serves the app itself, branded with the
-- agency's white-label settings and showing only the agency's
-- workspaces. One host per agency. Only the server writes; the proxy
-- looks hosts up through resolve_app_host, which says nothing but the
-- agency and whether its white-label is on.

create table public.app_hosts (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null unique references public.agencies (id) on delete cascade,
  host text not null unique
    check (host = lower(host) and char_length(host) between 4 and 253),
  status text not null default 'pending'
    check (status in ('pending', 'verified', 'error')),
  verification_token text not null check (verification_token ~ '^[0-9a-f]{32}$'),
  last_checked_at timestamptz,
  verified_at timestamptz,
  last_error text check (last_error is null or char_length(last_error) <= 500),
  created_at timestamptz not null default now()
);

alter table public.app_hosts enable row level security;
revoke all on public.app_hosts from anon, authenticated;
-- Two-factor sign-in, as on every table (migration 37).
create policy "mfa: second factor when enrolled" on public.app_hosts as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));

-- A host is either a form domain or an app host, never both.
create function private.app_host_not_form_domain()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from public.custom_domains d where d.hostname = new.host) then
    raise exception 'That host is already a form domain.' using errcode = '23505';
  end if;
  return new;
end;
$$;
create trigger app_hosts_not_form_domain
  before insert or update of host on public.app_hosts
  for each row execute function private.app_host_not_form_domain();

create function private.form_domain_not_app_host()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from public.app_hosts h where h.host = new.hostname) then
    raise exception 'That host is already a sign-in address.' using errcode = '23505';
  end if;
  return new;
end;
$$;
create trigger custom_domains_not_app_host
  before insert or update of hostname on public.custom_domains
  for each row execute function private.form_domain_not_app_host();

-- For the proxy (anonymous, every request, cached for a minute): a
-- verified host's agency, and whether the agency's white-label is on
-- (its own workspace's setting, while the agency is active). The server
-- checks the plan again before branding anything.
create function public.resolve_app_host(p_host text)
returns table (agency_id uuid, white_label_on boolean)
language sql
security definer
stable
set search_path = ''
as $$
  select h.agency_id,
         a.status = 'active'
           and coalesce((w.white_label ->> 'enabled')::boolean, false)
    from public.app_hosts h
    join public.agencies a on a.id = h.agency_id
    join public.workspaces w on w.id = a.home_workspace_id
   where h.host = lower(p_host) and h.status = 'verified';
$$;
revoke all on function public.resolve_app_host(text) from public;
grant execute on function public.resolve_app_host(text) to anon, authenticated, service_role;
