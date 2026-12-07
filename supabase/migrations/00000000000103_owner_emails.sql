-- Owner emails you can trust (phone-fixes handoff P0-8, OWNER-EMAILS.md).
--
-- 1. owner_email_log: one row per new-response email to one recipient.
--    It is both the queue (queued → sending → sent / retrying / failed)
--    and the log the owner, the timeline and staff read. The
--    idempotency key (response + recipient) makes a second enqueue a
--    no-op, and the provider gets the same key, so a retry after a
--    crash never sends twice.
-- 2. form_email_status: per form, kept from the log by a trigger. The
--    dashboard badge shows only while consecutive_failures > 0.
-- 3. email_suppressions: addresses that hard-bounced or complained; no
--    more email goes to them.
-- 4. notification_settings.member_ids: teammates who also get the
--    owner's new-response email.
-- 5. A once-a-minute job sends what's due (retries after about 1, 5
--    and 30 minutes).

-- ---------------------------------------------------------------------------
-- 1. The log (and queue)
-- ---------------------------------------------------------------------------

create table public.owner_email_log (
  id uuid primary key default gen_random_uuid(),
  kind text not null default 'response' check (kind in ('response', 'test')),
  response_id uuid references public.responses (id) on delete cascade,
  form_id uuid not null references public.forms (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  recipient text not null check (char_length(recipient) between 3 and 320),
  idempotency_key text not null unique check (char_length(idempotency_key) <= 400),
  status text not null default 'queued'
    check (status in ('queued', 'sending', 'sent', 'retrying', 'failed', 'bounced',
                      'deferred', 'suppressed')),
  attempts integer not null default 0 check (attempts >= 0),
  -- When it's due; while 'sending', when the claim lapses.
  next_attempt_at timestamptz not null default now(),
  provider_message_id text check (char_length(provider_message_id) <= 200),
  last_error text check (char_length(last_error) <= 500),
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (kind = 'test' or response_id is not null)
);

comment on table public.owner_email_log is
  'New-response emails to form owners and teammates: the send queue and its log (P0-8).';

create index owner_email_log_due_idx on public.owner_email_log (next_attempt_at)
  where status in ('queued', 'retrying', 'sending');
create index owner_email_log_form_idx on public.owner_email_log (form_id, created_at desc);
create index owner_email_log_response_idx on public.owner_email_log (response_id);
create index owner_email_log_recent_idx on public.owner_email_log (updated_at)
  where kind = 'response';
create unique index owner_email_log_message_idx on public.owner_email_log (provider_message_id)
  where provider_message_id is not null;

create trigger owner_email_log_set_updated_at
  before update on public.owner_email_log
  for each row execute function public.set_updated_at();

alter table public.owner_email_log enable row level security;
create policy "mfa: second factor when enrolled" on public.owner_email_log as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
-- Members read their workspace's log; only the server (service role) writes.
create policy "owner_email_log: members read" on public.owner_email_log
  for select to authenticated using (public.is_workspace_member(workspace_id));
grant select on public.owner_email_log to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Per-form status, kept from the log
-- ---------------------------------------------------------------------------

create table public.form_email_status (
  form_id uuid primary key references public.forms (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  last_attempt_at timestamptz,
  last_success_at timestamptz,
  last_error text check (char_length(last_error) <= 500),
  consecutive_failures integer not null default 0 check (consecutive_failures >= 0),
  updated_at timestamptz not null default now()
);

alter table public.form_email_status enable row level security;
create policy "mfa: second factor when enrolled" on public.form_email_status as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "form_email_status: members read" on public.form_email_status
  for select to authenticated using (public.is_workspace_member(workspace_id));
grant select on public.form_email_status to authenticated;

/** An attempt's outcome moves the form's status: a send clears the
 * failures, anything that didn't reach the inbox counts one. Test emails
 * and deferrals (the month's emails used up, sent in the daily summary
 * instead) don't count either way. */
create function private.track_form_email_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kind <> 'response' or new.status is not distinct from old.status then
    return new;
  end if;
  if new.status = 'sent' then
    insert into public.form_email_status as s
      (form_id, workspace_id, last_attempt_at, last_success_at, last_error, consecutive_failures)
    values (new.form_id, new.workspace_id, now(), now(), null, 0)
    on conflict (form_id) do update
      set last_attempt_at = now(), last_success_at = now(), last_error = null,
          consecutive_failures = 0, updated_at = now();
  elsif new.status in ('retrying', 'failed', 'bounced', 'suppressed') then
    insert into public.form_email_status as s
      (form_id, workspace_id, last_attempt_at, last_error, consecutive_failures)
    values (new.form_id, new.workspace_id, now(), new.last_error, 1)
    on conflict (form_id) do update
      set last_attempt_at = now(), last_error = excluded.last_error,
          consecutive_failures = s.consecutive_failures + 1, updated_at = now();
  end if;
  return new;
end;
$$;

create trigger owner_email_log_track_status
  after update of status on public.owner_email_log
  for each row execute function private.track_form_email_status();

-- Backfill (P0-8 step 4): the old "Emails not sending" badges came from
-- the first days, before email was set up. Every form starts clean; a
-- form whose last email went keeps when that was. A form that's had no
-- attempt since shows nothing until its next response.
insert into public.form_email_status (form_id, workspace_id, last_attempt_at, last_success_at)
select f.id, f.workspace_id, max(e.created_at), max(e.created_at) filter (where e.outcome = 'ok')
  from public.response_events e
  join public.responses r on r.id = e.response_id
  join public.forms f on f.id = r.form_id
 where e.kind = 'email_owner'
 group by f.id, f.workspace_id
on conflict (form_id) do nothing;

-- ---------------------------------------------------------------------------
-- 3. Addresses we stop sending to
-- ---------------------------------------------------------------------------

create table public.email_suppressions (
  email text primary key check (email = lower(email) and char_length(email) between 3 and 320),
  reason text not null check (reason in ('hard_bounce', 'complaint')),
  provider_message_id text,
  created_at timestamptz not null default now()
);

comment on table public.email_suppressions is
  'Addresses that hard-bounced or marked us as spam: the server sends them nothing more. Service role only.';

-- RLS with no permissive policy: only the service role reads or writes it.
alter table public.email_suppressions enable row level security;
create policy "mfa: second factor when enrolled" on public.email_suppressions as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
revoke all on public.email_suppressions from anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Teammates on the owner's new-response email
-- ---------------------------------------------------------------------------

alter table public.notification_settings
  add column member_ids uuid[] not null default '{}'
    check (cardinality(member_ids) <= 20);

-- ---------------------------------------------------------------------------
-- 5. Claiming due emails, staff numbers, and the schedule
-- ---------------------------------------------------------------------------

/** Takes up to p_limit due emails (one response's, or any), marks them
 * 'sending' for two minutes and returns them. Two runs never take the
 * same row; one that dies mid-send lets the claim lapse. Service role. */
create function public.claim_owner_emails(p_limit integer, p_response_id uuid default null)
returns setof public.owner_email_log
language plpgsql
security definer
set search_path = ''
as $$
begin
  return query
  update public.owner_email_log l
     set status = 'sending', attempts = l.attempts + 1,
         next_attempt_at = now() + interval '2 minutes'
   where l.id in (
     select x.id from public.owner_email_log x
      where x.status in ('queued', 'retrying', 'sending')
        and x.next_attempt_at <= now()
        and (p_response_id is null or x.response_id = p_response_id)
      order by x.next_attempt_at
      limit greatest(1, least(p_limit, 200))
      for update skip locked)
  returning l.*;
end;
$$;

/** For staff (Operations, P0-8 step 7) and the alert: the last hour's
 * new-response emails, and forms whose latest one failed. Service role. */
create function public.ops_email_delivery()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'sent', (select count(*) from public.owner_email_log
              where kind = 'response' and status = 'sent' and updated_at > now() - interval '1 hour'),
    'failed', (select count(*) from public.owner_email_log
                where kind = 'response' and status in ('retrying', 'failed', 'bounced', 'suppressed')
                  and updated_at > now() - interval '1 hour'),
    'failing_forms', (select count(*) from public.form_email_status where consecutive_failures > 0));
$$;

revoke all on function public.claim_owner_emails(integer, uuid) from public, anon, authenticated;
grant execute on function public.claim_owner_emails(integer, uuid) to service_role;
revoke all on function public.ops_email_delivery() from public, anon, authenticated;
grant execute on function public.ops_email_delivery() to service_role;
revoke all on function private.track_form_email_status() from public, anon, authenticated;

create or replace function public.schedule_background_jobs(p_app_url text, p_cron_secret text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if p_app_url !~ '^https?://[^/]+$' then
    raise exception 'app url must be like https://app.example.com (no path)';
  end if;
  if length(coalesce(p_cron_secret, '')) < 16 then
    raise exception 'cron secret is too short';
  end if;
  select id into v_id from vault.secrets where name = 'formcraft_app_url';
  if v_id is null then
    perform vault.create_secret(p_app_url, 'formcraft_app_url');
  else
    perform vault.update_secret(v_id, p_app_url);
  end if;
  v_id := null;
  select id into v_id from vault.secrets where name = 'formcraft_cron_secret';
  if v_id is null then
    perform vault.create_secret(p_cron_secret, 'formcraft_cron_secret');
  else
    perform vault.update_secret(v_id, p_cron_secret);
  end if;

  perform cron.schedule('formcraft-webhooks', '* * * * *',
    $j$select public.call_cron_endpoint('/api/cron/webhooks/dispatch')$j$);
  perform cron.schedule('formcraft-sheets', '* * * * *',
    $j$select public.call_cron_endpoint('/api/cron/sheets/dispatch')$j$);
  perform cron.schedule('formcraft-connectors', '* * * * *',
    $j$select public.call_cron_endpoint('/api/cron/connectors')$j$);
  perform cron.schedule('formcraft-digests', '5 * * * *',
    $j$select public.call_cron_endpoint('/api/cron/digests')$j$);
  perform cron.schedule('formcraft-domains', '20 */6 * * *',
    $j$select public.call_cron_endpoint('/api/cron/domains')$j$);
  perform cron.schedule('formcraft-retention', '30 3 * * *',
    $j$select public.call_cron_endpoint('/api/cron/retention')$j$);
  perform cron.schedule('formcraft-payments', '*/15 * * * *',
    $j$select public.call_cron_endpoint('/api/cron/payments')$j$);
  perform cron.schedule('formcraft-ops-checks', '*/5 * * * *',
    $j$select public.ops_run_checks()$j$);
  perform cron.schedule('formcraft-ops-alerts', '*/5 * * * *',
    $j$select public.call_cron_endpoint('/api/cron/ops')$j$);
  perform cron.schedule('formcraft-emails', '* * * * *',
    $j$select public.call_cron_endpoint('/api/cron/emails')$j$);
end;
$$;

create or replace function public.unschedule_background_jobs()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job text;
begin
  foreach v_job in array array[
    'formcraft-webhooks', 'formcraft-sheets', 'formcraft-connectors',
    'formcraft-digests', 'formcraft-domains', 'formcraft-retention',
    'formcraft-payments', 'formcraft-ops-checks', 'formcraft-ops-alerts',
    'formcraft-emails'
  ] loop
    if exists (select 1 from cron.job where jobname = v_job) then
      perform cron.unschedule(v_job);
    end if;
  end loop;
end;
$$;

do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron')
     and exists (select 1 from cron.job where jobname = 'formcraft-webhooks') then
    perform cron.schedule('formcraft-emails', '* * * * *',
      $j$select public.call_cron_endpoint('/api/cron/emails')$j$);
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Staff Operations' "Email delivery" reads the same log (§7), and the
--    "Restore drills" card reads the latest drill like the Backups
--    section (phone fixes P0-7)
-- ---------------------------------------------------------------------------

create or replace function public.admin_ops_jobs()
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '8s'
as $$
declare
  v_staff uuid := private.check_staff('ops.read');
  v_jobs jsonb;
begin
  if v_staff is null then return private.denial(); end if;
  begin
    select coalesce(jsonb_agg(jsonb_build_object(
             'name', j.jobname, 'schedule', j.schedule, 'active', j.active,
             'last_status', d.status, 'last_start', d.start_time,
             'last_ms', round(extract(epoch from (d.end_time - d.start_time)) * 1000),
             'failed_24h', (select count(*) from cron.job_run_details x
                             where x.jobid = j.jobid and x.status = 'failed'
                               and x.start_time > now() - interval '24 hours'))
             order by j.jobname), '[]'::jsonb)
      into v_jobs
      from cron.job j
      left join lateral (select * from cron.job_run_details r where r.jobid = j.jobid
                          order by r.start_time desc limit 1) d on true
     where j.jobname like 'formcraft-%';
  exception when undefined_table or invalid_schema_name or insufficient_privilege then
    v_jobs := '[]'::jsonb;
  end;
  return jsonb_build_object('ok', true, 'jobs', v_jobs,
    -- New-response emails to owners, from the email log (P0-8 §7).
    'email_60m', public.ops_email_delivery(),
    -- The latest restore drill, worked or not: the same row the Backups
    -- section shows (phone fixes P0-7).
    'drills', (select jsonb_build_object(
        'last_restore', t.tested_at,
        'last_restore_ok', t.succeeded,
        'last_drill', (select max(ran_at) from private.ops_drills))
      from (select null) x
      left join lateral (select tested_at, succeeded from private.restore_tests
                          order by tested_at desc limit 1) t on true));
end;
$$;
