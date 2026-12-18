-- P3 spec 59: lead enrichment.
--
-- From a work email in a response, the server adds the company's name,
-- size, industry, location, LinkedIn page, website and logo: from the
-- owner's own Apollo, People Data Labs or Hunter key (kept encrypted in
-- connector_connections with provider 'apollo', 'peopledatalabs' or
-- 'hunter'), or from a free reader of the company's own website.
--
-- * forms.enrichment holds the form's settings (null: off).
-- * enrichment_cache: one answer per workspace and domain (30 days when
--   found, 7 when not), so a domain is looked up once.
-- * response_enrichments: one per response; also the job queue (pending
--   rows are claimed by the worker, with a lease and retries).
-- * enrichment_usage: provider lookups, cache hits and website reads per
--   workspace and month (UTC), with the provider's balance when it says.
-- * enrichment_domain_leases: two responses from the same new domain at
--   once spend one lookup (a short lease on workspace + domain).
--
-- Members who may see responses read a response's enrichment (as the
-- response itself, hidden on confidential forms) and the cache; members
-- read the counter. Only the server writes.

-- 1. The form's settings ------------------------------------------------------
alter table public.forms
  add column enrichment jsonb
  check (enrichment is null or jsonb_typeof(enrichment) = 'object');

-- The monthly provider-lookup limit is the workspace's, not a form's: one
-- number, changed by admins or members who manage integrations.
alter table public.workspaces
  add column enrichment_monthly_limit integer not null default 500
  check (enrichment_monthly_limit between 0 and 100000);

-- 2. The cache -----------------------------------------------------------------
create table public.enrichment_cache (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  domain text not null check (char_length(domain) between 3 and 253),
  source text not null check (source in ('website', 'apollo', 'peopledatalabs', 'hunter')),
  found boolean not null,
  -- { name, size, industry, location, linkedin, website, logo_path,
  --   description, logoFrom }: company data only, never people.
  data jsonb check (data is null or jsonb_typeof(data) = 'object'),
  fetched_at timestamptz not null default now(),
  primary key (workspace_id, domain)
);

-- 3. Each response's enrichment (and the job queue) ----------------------------
create table public.response_enrichments (
  response_id uuid primary key references public.responses (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  form_id uuid not null references public.forms (id) on delete cascade,
  domain text check (domain is null or char_length(domain) <= 253),
  status text not null
    check (status in ('pending', 'enriched', 'not_found', 'skipped', 'failed')),
  -- 'free_domain', 'disposable_domain', 'no_email', 'limit_reached',
  -- 'website_limit', 'provider_401', 'out_of_credits', 'network', …
  reason text check (reason is null or char_length(reason) <= 200),
  source text check (source is null or source in ('website', 'apollo', 'peopledatalabs', 'hunter')),
  data jsonb check (data is null or jsonb_typeof(data) = 'object'),
  -- For the responses table's filters.
  company_size text generated always as (data ->> 'size') stored,
  company_industry text generated always as (data ->> 'industry') stored,
  -- "Look up again": skip the cache (and count a lookup).
  refresh boolean not null default false,
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index response_enrichments_due_idx
  on public.response_enrichments (next_attempt_at) where status = 'pending';
create index response_enrichments_workspace_idx
  on public.response_enrichments (workspace_id, finished_at);
create index response_enrichments_size_idx
  on public.response_enrichments (form_id, company_size) where company_size is not null;
create index response_enrichments_industry_idx
  on public.response_enrichments (form_id, company_industry) where company_industry is not null;

-- 4. The counter ---------------------------------------------------------------
create table public.enrichment_usage (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  month date not null,
  provider_lookups integer not null default 0 check (provider_lookups >= 0),
  cache_hits integer not null default 0 check (cache_hits >= 0),
  website_lookups integer not null default 0 check (website_lookups >= 0),
  provider_balance integer,
  balance_provider text
    check (balance_provider is null or balance_provider in ('apollo', 'peopledatalabs', 'hunter')),
  balance_checked_at timestamptz,
  -- "Out of credits at People Data Labs", until a lookup works again.
  out_of_credits_provider text
    check (out_of_credits_provider is null or out_of_credits_provider in ('apollo', 'peopledatalabs', 'hunter')),
  out_of_credits_at timestamptz,
  -- The admins' emails at 80% and 100% of the month's limit, once each.
  warned_at timestamptz,
  paused_at timestamptz,
  primary key (workspace_id, month)
);

-- 5. One lookup per new domain at a time ---------------------------------------
create table public.enrichment_domain_leases (
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  domain text not null,
  until timestamptz not null,
  primary key (workspace_id, domain)
);

-- 6. Functions (service role only) ---------------------------------------------

-- This month, as the counter keeps it (UTC).
create function public.enrichment_month()
returns date
language sql
stable
set search_path = ''
as $$ select (date_trunc('month', now() at time zone 'utc'))::date $$;

-- Reserves one lookup: 'provider' against the workspace's monthly limit,
-- 'website' against the free reader's own cap. Returns the new count, or
-- null when the limit is reached (nothing is spent).
create function public.enrichment_reserve(p_workspace_id uuid, p_kind text, p_limit integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_month date := public.enrichment_month();
  v_count integer;
begin
  if p_kind not in ('provider', 'website') then
    raise exception 'unknown lookup kind %', p_kind;
  end if;
  insert into public.enrichment_usage (workspace_id, month)
    values (p_workspace_id, v_month)
    on conflict (workspace_id, month) do nothing;
  if p_kind = 'provider' then
    update public.enrichment_usage
      set provider_lookups = provider_lookups + 1
      where workspace_id = p_workspace_id and month = v_month
        and provider_lookups < p_limit
      returning provider_lookups into v_count;
  else
    update public.enrichment_usage
      set website_lookups = website_lookups + 1
      where workspace_id = p_workspace_id and month = v_month
        and website_lookups < p_limit
      returning website_lookups into v_count;
  end if;
  return v_count;
end;
$$;

-- Gives back a reserved provider lookup the provider never charged for
-- (it refused the key, or was out of credits).
create function public.enrichment_unreserve(p_workspace_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.enrichment_usage
    set provider_lookups = greatest(0, provider_lookups - 1)
    where workspace_id = p_workspace_id and month = public.enrichment_month();
$$;

-- A lookup answered from the cache: "Saved by cache".
create function public.enrichment_cache_hit(p_workspace_id uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.enrichment_usage (workspace_id, month, cache_hits)
    values (p_workspace_id, public.enrichment_month(), 1)
    on conflict (workspace_id, month)
    do update set cache_hits = public.enrichment_usage.cache_hits + 1;
$$;

-- Takes the lease on a workspace's domain for p_seconds: true when this
-- caller holds it (a free or expired lease), false while another job
-- is looking the same domain up.
create function public.enrichment_take_domain(p_workspace_id uuid, p_domain text, p_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_taken boolean;
begin
  insert into public.enrichment_domain_leases (workspace_id, domain, until)
    values (p_workspace_id, p_domain, now() + make_interval(secs => p_seconds))
    on conflict (workspace_id, domain) do update
      set until = excluded.until
      where public.enrichment_domain_leases.until < now()
    returning true into v_taken;
  return coalesce(v_taken, false);
end;
$$;

-- Claims due enrichment jobs (skip locked, leased), like the delivery
-- workers. Scoped to one response when p_response_id is given.
create function public.enrichment_claim(p_response_id uuid, p_limit integer, p_lease_seconds integer)
returns setof public.response_enrichments
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
    update public.response_enrichments e
      set attempts = e.attempts + 1,
          next_attempt_at = now() + make_interval(secs => p_lease_seconds)
      where e.response_id in (
        select c.response_id from public.response_enrichments c
        where c.status = 'pending'
          and c.next_attempt_at <= now()
          and (p_response_id is null or c.response_id = p_response_id)
        order by c.next_attempt_at
        limit p_limit
        for update skip locked
      )
      returning e.*;
end;
$$;

revoke all on function public.enrichment_month() from public, anon, authenticated;
revoke all on function public.enrichment_reserve(uuid, text, integer) from public, anon, authenticated;
revoke all on function public.enrichment_unreserve(uuid) from public, anon, authenticated;
revoke all on function public.enrichment_cache_hit(uuid) from public, anon, authenticated;
revoke all on function public.enrichment_take_domain(uuid, text, integer) from public, anon, authenticated;
revoke all on function public.enrichment_claim(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.enrichment_month() to service_role;
grant execute on function public.enrichment_reserve(uuid, text, integer) to service_role;
grant execute on function public.enrichment_unreserve(uuid) to service_role;
grant execute on function public.enrichment_cache_hit(uuid) to service_role;
grant execute on function public.enrichment_take_domain(uuid, text, integer) to service_role;
grant execute on function public.enrichment_claim(uuid, integer, integer) to service_role;

-- 7. Logos: stored once as PNG, never loaded from the company's site ------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('enrichment-logos', 'enrichment-logos', false, 524288, array['image/png'])
on conflict (id) do update
  set public = false, file_size_limit = 524288, allowed_mime_types = array['image/png'];

-- 8. Who reads; the server writes ---------------------------------------------
alter table public.enrichment_cache enable row level security;
alter table public.response_enrichments enable row level security;
alter table public.enrichment_usage enable row level security;
alter table public.enrichment_domain_leases enable row level security;
-- The cache says which companies' people answered: only for members who
-- see responses.
create policy "enrichment_cache: members who see responses read" on public.enrichment_cache
  for select to authenticated
  using (public.has_permission(workspace_id, 'view_responses'));
-- A response's enrichment is read as the response is (migration 034),
-- through its current form, never the denormalized workspace_id.
create policy "response_enrichments: permitted members read via response"
  on public.response_enrichments for select to authenticated
  using (exists (
    select 1 from public.responses r
      join public.forms f on f.id = r.form_id
     where r.id = response_enrichments.response_id
       and public.has_permission(f.workspace_id, 'view_responses')
  ));
create policy "response_enrichments: confidential forms hide individuals"
  on public.response_enrichments as restrictive for select to authenticated
  using (not exists (
    select 1 from public.responses r
     where r.id = response_enrichments.response_id
       and (select public.response_is_confidential(r.form_id))
  ));
create policy "enrichment_usage: members read" on public.enrichment_usage
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "mfa: second factor when enrolled" on public.enrichment_cache as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.response_enrichments as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.enrichment_usage as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.enrichment_domain_leases as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
revoke all on public.enrichment_cache, public.response_enrichments, public.enrichment_usage,
  public.enrichment_domain_leases from anon, authenticated;
grant select on public.enrichment_cache, public.response_enrichments, public.enrichment_usage
  to authenticated;
grant all on public.enrichment_cache, public.response_enrichments, public.enrichment_usage,
  public.enrichment_domain_leases to service_role;

-- Members read their workspace's logos (the first folder is the
-- workspace id); only the server writes them.
create policy "enrichment-logos: members read" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'enrichment-logos'
    and public.is_workspace_member(((storage.foldername(name))[1])::uuid)
  );

-- 9. A form moved to another workspace (move_form, migration 124) takes
--    its responses' enrichment along; responses left behind in the
--    archive form keep theirs there. Triggers, so any move path stays in
--    step without redefining move_form.
create function private.response_enrichments_follow_response()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.response_enrichments e
     set form_id = new.form_id,
         workspace_id = f.workspace_id
    from public.forms f
   where f.id = new.form_id and e.response_id = new.id;
  return null;
end;
$$;
create trigger response_enrichments_follow_response
  after update of form_id on public.responses
  for each row when (old.form_id is distinct from new.form_id)
  execute function private.response_enrichments_follow_response();

create function private.response_enrichments_follow_form()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.response_enrichments
     set workspace_id = new.workspace_id
   where form_id = new.id;
  return null;
end;
$$;
create trigger response_enrichments_follow_form
  after update of workspace_id on public.forms
  for each row when (old.workspace_id is distinct from new.workspace_id)
  execute function private.response_enrichments_follow_form();

revoke all on function private.response_enrichments_follow_response() from public, anon, authenticated;
revoke all on function private.response_enrichments_follow_form() from public, anon, authenticated;
