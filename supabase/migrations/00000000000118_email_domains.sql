-- P1 spec 3: full white-label, phase B (emails from the agency's domain).
--
-- An agency adds a sending domain (mail.acme.agency). Haikuform registers
-- it with the email provider (Resend's Domains API) and shows the DNS
-- records the provider returns. Once the provider says it's verified,
-- every email from a white-labelled workspace goes from
-- "<sender name> <forms@mail.acme.agency>".
--
-- A domain added on the agency's own workspace is shared by all its
-- workspaces (workspace_id null); one added on a client workspace is that
-- client's alone and wins over the shared one. A domain belongs to one
-- agency only. Only the server reads and writes these tables.

create table public.email_domains (
  id uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies (id) on delete cascade,
  -- Null: shared by every workspace of the agency.
  workspace_id uuid references public.workspaces (id) on delete cascade,
  domain text not null
    check (domain = lower(domain) and char_length(domain) between 4 and 253),
  -- The part before the @: forms@mail.acme.agency.
  from_local text not null default 'forms'
    check (from_local ~ '^[a-z0-9]([a-z0-9._-]{0,62}[a-z0-9])?$'),
  resend_domain_id text not null,
  status text not null default 'pending'
    check (status in ('pending', 'verified', 'failed')),
  -- The provider's DNS records, each with its own status.
  records jsonb not null default '[]'::jsonb check (jsonb_typeof(records) = 'array'),
  last_error text check (last_error is null or char_length(last_error) <= 500),
  created_at timestamptz not null default now(),
  last_checked_at timestamptz,
  -- The scheduled check: every 10 minutes for 72 hours, then every 6 hours.
  next_check_at timestamptz not null default now(),
  verified_at timestamptz,
  -- More than 5% bounces in a day pauses sending from the domain until an
  -- agency admin resumes it; emails fall back to Haikuform's address.
  paused_at timestamptz,
  paused_reason text check (paused_reason is null or char_length(paused_reason) <= 300)
);

create unique index email_domains_domain on public.email_domains (domain);
create unique index email_domains_one_per_workspace
  on public.email_domains (workspace_id) where workspace_id is not null;
create unique index email_domains_one_shared_per_agency
  on public.email_domains (agency_id) where workspace_id is null;
create index email_domains_due on public.email_domains (next_check_at);

alter table public.email_domains enable row level security;
revoke all on public.email_domains from anon, authenticated;

-- Sending health per domain and UTC day, from the provider's delivery
-- events (delivered, bounced, complained).
create table public.email_domain_days (
  domain_id uuid not null references public.email_domains (id) on delete cascade,
  day date not null,
  delivered integer not null default 0 check (delivered >= 0),
  bounced integer not null default 0 check (bounced >= 0),
  complained integer not null default 0 check (complained >= 0),
  primary key (domain_id, day)
);
alter table public.email_domain_days enable row level security;
revoke all on public.email_domain_days from anon, authenticated;

-- Two-factor sign-in, as on every table (migration 37).
create policy "mfa: second factor when enrolled" on public.email_domains as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.email_domain_days as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));

-- One delivery event for the domain an email was sent from. Returns the
-- domain and whether this event paused it: at least 3 hard bounces and
-- more than 5% of the day's emails (a handful of emails with one bad
-- address doesn't stop a client's receipts).
create function public.email_domain_event(p_domain text, p_kind text)
returns table (domain_id uuid, paused boolean)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_day date := (now() at time zone 'utc')::date;
  v_row public.email_domain_days;
begin
  if p_kind not in ('delivered', 'bounced', 'complained') then
    raise exception 'unknown event kind %', p_kind;
  end if;
  select d.id into v_id from public.email_domains d where d.domain = lower(p_domain);
  if v_id is null then
    return;
  end if;
  insert into public.email_domain_days as t (domain_id, day, delivered, bounced, complained)
  values (
    v_id, v_day,
    (p_kind = 'delivered')::int, (p_kind = 'bounced')::int, (p_kind = 'complained')::int
  )
  on conflict on constraint email_domain_days_pkey do update set
    delivered = t.delivered + excluded.delivered,
    bounced = t.bounced + excluded.bounced,
    complained = t.complained + excluded.complained
  returning * into v_row;

  if p_kind = 'bounced'
     and v_row.bounced >= 3
     and v_row.bounced * 100 > 5 * (v_row.delivered + v_row.bounced) then
    update public.email_domains d
       set paused_at = now(),
           paused_reason = format(
             '%s of %s emails bounced on %s.',
             v_row.bounced, v_row.delivered + v_row.bounced, to_char(v_day, 'DD Mon YYYY'))
     where d.id = v_id and d.paused_at is null;
    if found then
      return query select v_id, true;
      return;
    end if;
  end if;
  return query select v_id, false;
end;
$$;
revoke all on function public.email_domain_event(text, text) from public, anon, authenticated;
grant execute on function public.email_domain_event(text, text) to service_role;
