-- P2 spec 1: the integration hub, on the connector framework from
-- migrations 50 and 51 (owner, 15 Dec 2026: build on what's there).
--
-- * connector_jobs becomes the delivery log: which form link a job is
--   for, the event (new response, edited response, a test), the last
--   HTTP status, how long the last try took, a summary of what was sent
--   (field names and sizes, never values) and a "held" state for jobs
--   waiting on a reconnect, a resumed link or a plan.
-- * connector_links can be paused (20 failures in a row, a move to
--   another workspace, a plan that no longer includes the app) and can
--   also send edited responses (spec 6's response.updated).
-- * connector_connections remember when they broke and when admins were
--   last emailed about it.
-- * Seven apps connected with the owner's own key: Freshsales,
--   LeadSquared, Close, Supabase, Coda, Segment and Mixpanel.
-- * integration_requests: "Ask for an integration", listed for staff.

-- Delivery log ---------------------------------------------------------------

alter table public.connector_jobs
  add column link_id uuid references public.connector_links (id) on delete set null,
  add column event text not null default 'response.created'
    check (event in ('response.created', 'response.updated', 'test', 'other')),
  add column last_code integer check (last_code is null or last_code between 0 and 999),
  add column duration_ms integer check (duration_ms is null or duration_ms >= 0),
  add column request_summary jsonb
    check (request_summary is null or jsonb_typeof(request_summary) = 'array'),
  add column last_attempt_at timestamptz,
  add column held_reason text
    check (held_reason is null or held_reason in ('reconnect', 'paused', 'plan'));

-- Booking jobs and other non-response actions keep their own meaning.
update public.connector_jobs set event = 'other' where action <> 'sync_response';
update public.connector_jobs j
   set link_id = l.id
  from public.connector_links l
 where j.action = 'sync_response'
   and j.payload ? 'linkId'
   and l.id::text = j.payload ->> 'linkId';

alter table public.connector_jobs drop constraint connector_jobs_status_check;
alter table public.connector_jobs add constraint connector_jobs_status_check
  check (status in ('pending', 'running', 'succeeded', 'failed', 'exhausted',
                    'skipped', 'held'));
alter table public.connector_jobs add constraint connector_jobs_held_check
  check ((status = 'held') = (held_reason is not null));

create index connector_jobs_link_idx on public.connector_jobs (link_id, created_at desc)
  where link_id is not null;
create index connector_jobs_held_idx on public.connector_jobs (connection_id, held_reason)
  where status = 'held';
-- Rate limits count a connection's tries in the last minute.
create index connector_jobs_recent_idx on public.connector_jobs (connection_id, last_attempt_at)
  where last_attempt_at is not null;
-- The 90-day clean-up.
create index connector_jobs_created_idx on public.connector_jobs (created_at)
  where action = 'sync_response';

comment on column public.connector_jobs.request_summary is
  'What was sent: [{field, size}] (characters), never the values.';
comment on column public.connector_jobs.held_reason is
  'Why a held job waits: reconnect (the connection needs reconnecting), paused (its link is paused) or plan (the plan no longer includes the app).';

-- Links: pausing and events ---------------------------------------------------

alter table public.connector_links drop constraint connector_links_provider_check;
alter table public.connector_links add constraint connector_links_provider_check
  check (provider in ('airtable', 'salesforce', 'notion', 'mailchimp', 'zoho_crm',
                      'pipedrive', 'google_drive', 'freshsales', 'leadsquared',
                      'close', 'supabase', 'coda', 'segment', 'mixpanel'));

alter table public.connector_links
  add column events text[] not null default array['response.created']::text[]
    check (events <@ array['response.created', 'response.updated']::text[]
           and 'response.created' = any (events)),
  add column paused_reason text
    check (paused_reason is null
           or paused_reason in ('auto_paused_failures', 'moved_form', 'plan')),
  add column paused_at timestamptz,
  add column consecutive_failures integer not null default 0
    check (consecutive_failures >= 0);

comment on column public.connector_links.paused_reason is
  'auto_paused_failures: 20 failures in a row; moved_form: the form moved here from another workspace; plan: the plan no longer includes the app. New sends wait (held) until it is resumed.';

-- A move already turns the form's links off (move_form, migration 124):
-- say why, so the page can explain it.
create function private.note_moved_connector_links()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.workspace_id is distinct from new.workspace_id then
    update public.connector_links
       set paused_reason = 'moved_form', paused_at = now()
     where form_id = new.id and paused_reason is null;
  end if;
  return new;
end;
$$;
revoke all on function private.note_moved_connector_links() from public, anon, authenticated;

create trigger forms_note_moved_connector_links
  after update of workspace_id on public.forms
  for each row execute function private.note_moved_connector_links();

-- One finished delivery's outcome for its link (service role): a
-- success resets the run of failures; the 20th failure in a row pauses
-- the link. Returns true when this call paused it, so the caller emails.
create function public.connector_link_outcome(p_link_id uuid, p_failed boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
  v_paused text;
begin
  if not p_failed then
    update public.connector_links set consecutive_failures = 0
     where id = p_link_id and consecutive_failures > 0;
    return false;
  end if;
  update public.connector_links
     set consecutive_failures = consecutive_failures + 1
   where id = p_link_id
  returning consecutive_failures, paused_reason into v_count, v_paused;
  if v_count is null or v_count < 20 or v_paused is not null then
    return false;
  end if;
  update public.connector_links
     set paused_reason = 'auto_paused_failures', paused_at = now()
   where id = p_link_id and paused_reason is null;
  return found;
end;
$$;
revoke all on function public.connector_link_outcome(uuid, boolean) from public, anon, authenticated;
grant execute on function public.connector_link_outcome(uuid, boolean) to service_role;

-- Connections: broken and alerted ---------------------------------------------

alter table public.connector_connections
  add column broken_at timestamptz,
  add column alerted_at timestamptz;

update public.connector_connections
   set broken_at = updated_at
 where status = 'invalid';

-- Retention ---------------------------------------------------------------------

-- Response deliveries are kept 90 days (spec 1), then deleted, failed
-- ones included. Booking jobs keep the calendar event ids later updates
-- need, so they aren't touched. Service role only (the connectors cron).
create function public.purge_old_connector_deliveries(p_limit integer default 5000)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  with doomed as (
    select id from public.connector_jobs
     where action = 'sync_response'
       and created_at < now() - interval '90 days'
       and status <> 'running'
     limit greatest(1, least(p_limit, 20000))
  )
  delete from public.connector_jobs j using doomed d where j.id = d.id;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.purge_old_connector_deliveries(integer) from public, anon, authenticated;
grant execute on function public.purge_old_connector_deliveries(integer) to service_role;

-- The delivery log's counts for one link ----------------------------------------

-- Members who can see responses read connector_jobs already (migration
-- 50); this is the same check, with the numbers the page shows.
create function public.connector_link_stats(p_link_id uuid, p_since timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_ws uuid;
begin
  select f.workspace_id into v_ws
    from public.connector_links l join public.forms f on f.id = l.form_id
   where l.id = p_link_id;
  if v_ws is null or not public.has_permission(v_ws, 'view_responses') then
    return null;
  end if;
  return (
    select jsonb_build_object(
      'delivered', count(*) filter (where status = 'succeeded'),
      'retried', count(*) filter (where status = 'succeeded' and attempt_count > 1),
      'failed', count(*) filter (where status = 'exhausted'),
      'waiting', count(*) filter (where status in ('pending', 'running', 'failed', 'held')),
      'skipped', count(*) filter (where status = 'skipped'),
      'last_status', (select j2.status from public.connector_jobs j2
                       where j2.link_id = p_link_id and j2.event <> 'test'
                       order by j2.created_at desc limit 1),
      'last_at', max(created_at)
    )
    from public.connector_jobs
    where link_id = p_link_id and event <> 'test' and created_at >= p_since
  );
end;
$$;
revoke all on function public.connector_link_stats(uuid, timestamptz) from public, anon;
grant execute on function public.connector_link_stats(uuid, timestamptz) to authenticated, service_role;

-- "Ask for an integration" --------------------------------------------------------

create table public.integration_requests (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  user_id uuid references auth.users (id) on delete set null,
  service text not null check (char_length(btrim(service)) between 2 and 80),
  details text check (details is null or char_length(details) <= 500),
  created_at timestamptz not null default now()
);
create index integration_requests_created_idx on public.integration_requests (created_at desc);

alter table public.integration_requests enable row level security;
create policy "mfa: second factor when enrolled" on public.integration_requests as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
-- No member policies: the server writes requests (rate limited) and
-- staff read them through admin_integration_requests.

comment on table public.integration_requests is
  'P2 spec 1: integrations customers asked for from the catalogue. Service role writes; staff read.';

create function public.admin_integration_requests(p_days integer default 90)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '5s'
as $$
declare
  v_staff uuid := private.check_staff('ops.read');
  v_since timestamptz := now() - make_interval(days => greatest(1, least(p_days, 365)));
begin
  if v_staff is null then return private.denial(); end if;
  return jsonb_build_object(
    'ok', true,
    'by_service', coalesce((
      select jsonb_agg(row order by row.requests desc, row.service)
        from (
          select lower(btrim(r.service)) as service,
                 count(*) as requests,
                 count(distinct r.workspace_id) as workspaces,
                 max(r.created_at) as last_at
            from public.integration_requests r
           where r.created_at >= v_since
           group by lower(btrim(r.service))
           order by count(*) desc
           limit 50
        ) row
    ), '[]'::jsonb),
    'recent', coalesce((
      select jsonb_agg(row order by row.created_at desc)
        from (
          select r.id, r.service, r.details, r.created_at,
                 r.workspace_id, w.name as workspace_name
            from public.integration_requests r
            join public.workspaces w on w.id = r.workspace_id
           where r.created_at >= v_since
           order by r.created_at desc
           limit 50
        ) row
    ), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.admin_integration_requests(integer) from public, anon;
grant execute on function public.admin_integration_requests(integer) to authenticated;
