-- Webhook deliveries (other screens §4), 2026-12-05.
--
-- The delivery log shows how long each attempt took, keeps test sends
-- (so "Tests" can be filtered), and links a redelivery to the delivery
-- it repeats. Endpoints get custom headers, readable only by the server
-- (values are shown masked), and pause themselves after 20 failed
-- attempts in a row. Deliveries are kept 15 days.

alter table public.webhook_deliveries
  add column duration_ms integer check (duration_ms is null or duration_ms >= 0),
  add column is_test boolean not null default false,
  add column redelivery_of uuid references public.webhook_deliveries (id) on delete set null;

create index webhook_deliveries_endpoint_created_idx
  on public.webhook_deliveries (endpoint_id, created_at desc);

-- [{ "name": "...", "value": "..." }]. Not in the members' column grant
-- (migration 61), like signing_secret: the values may be API keys.
alter table public.webhook_endpoints
  add column custom_headers jsonb not null default '[]'::jsonb
    check (jsonb_typeof(custom_headers) = 'array' and jsonb_array_length(custom_headers) <= 10),
  add column consecutive_failures integer not null default 0,
  add column paused_at timestamptz;

-- Members can see that an endpoint was paused and why.
grant select (consecutive_failures, paused_at) on public.webhook_endpoints to authenticated;

-- Turning an endpoint back on clears the pause and its failure count.
create function public.webhook_endpoints_clear_pause()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.enabled and not old.enabled then
    new.paused_at := null;
    new.consecutive_failures := 0;
  end if;
  return new;
end;
$$;

create trigger webhook_endpoints_clear_pause
  before update of enabled on public.webhook_endpoints
  for each row execute function public.webhook_endpoints_clear_pause();

-- One attempt's outcome on its endpoint: a success resets the count, a
-- failure adds one, and the 20th in a row pauses the endpoint. Returns
-- true only for the attempt that paused it, so the owner is emailed once.
create function public.record_webhook_attempt(p_endpoint_id uuid, p_ok boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_failures integer;
begin
  if p_ok then
    update public.webhook_endpoints
    set consecutive_failures = 0
    where id = p_endpoint_id and consecutive_failures <> 0;
    return false;
  end if;
  update public.webhook_endpoints
  set consecutive_failures = consecutive_failures + 1
  where id = p_endpoint_id
  returning consecutive_failures into v_failures;
  if v_failures >= 20 then
    update public.webhook_endpoints
    set enabled = false, paused_at = now()
    where id = p_endpoint_id and enabled;
    return found;
  end if;
  return false;
end;
$$;

revoke all on function public.record_webhook_attempt(uuid, boolean) from public, anon, authenticated;
grant execute on function public.record_webhook_attempt(uuid, boolean) to service_role;

-- Webhook deliveries now go after 15 days, whatever their state (a
-- retrying one finishes within the hour). The rest is unchanged.
create or replace function public.prune_operational_data(p_batch integer default 5000)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_webhooks integer;
  v_sheets integer;
  v_jobs integer;
  v_attempts integer;
begin
  delete from public.webhook_deliveries where id in (
    select id from public.webhook_deliveries
    where created_at < now() - interval '15 days'
    limit p_batch
  );
  get diagnostics v_webhooks = row_count;

  delete from public.sheets_sync_log where id in (
    select id from public.sheets_sync_log
    where status in ('succeeded', 'exhausted') and updated_at < now() - interval '90 days'
    limit p_batch
  );
  get diagnostics v_sheets = row_count;

  delete from public.connector_jobs where id in (
    select id from public.connector_jobs
    where status in ('succeeded', 'exhausted', 'skipped') and updated_at < now() - interval '90 days'
    limit p_batch
  );
  get diagnostics v_jobs = row_count;

  delete from public.payment_attempts where id in (
    select id from public.payment_attempts
    where status in ('failed', 'expired') and updated_at < now() - interval '180 days'
    limit p_batch
  );
  get diagnostics v_attempts = row_count;

  return jsonb_build_object(
    'webhookDeliveries', v_webhooks,
    'sheetsSyncs', v_sheets,
    'connectorJobs', v_jobs,
    'paymentAttempts', v_attempts
  );
end;
$$;

revoke all on function public.prune_operational_data(integer) from public, anon, authenticated;
grant execute on function public.prune_operational_data(integer) to service_role;
