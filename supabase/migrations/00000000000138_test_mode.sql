-- P3 spec 55: test or staging mode.
--
-- 1. `form_test_links`: a form's test links (up to 5 active). Only the
--    SHA-256 of the token is kept. Members who can see responses read
--    them; the server writes them after checking the member may edit.
-- 2. Test responses: `is_test` (set only by the server, from a valid
--    test token), the link and the revision tested ("v12", "draft:14").
--    A test response is also `is_preview`, which every count, analytics
--    rollup, poll total, option limit and duplicate check already leaves
--    out. Neither flag ever changes after the row is made.
-- 3. Tests don't count towards the plan's monthly responses.
-- 4. complete_response_atomic: a test goes through a closed form, is
--    never a repeat and never takes one of the form's places. Its
--    deliveries are logged as skipped (Sheets gets a `skipped` state).
-- 5. Test keys for Stripe and Razorpay live beside the live ones in
--    integration_credentials, as `stripe_test` and `razorpay_test`.
-- 6. A form moved to another workspace takes its test links along,
--    revoked.
-- 7. Drop-off, leads and staff's customer view leave tests out.

-- ---------------------------------------------------------------------
-- 1. Test links.
-- ---------------------------------------------------------------------
create table public.form_test_links (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  form_id uuid not null references public.forms (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  target text not null default 'live' check (target in ('live', 'draft')),
  -- TestLinkSettings (src/domains/testing/links.ts), validated by the
  -- server: notifications, confirmation, webhooks, keep_days.
  settings jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object'),
  expires_at timestamptz,
  revoked_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index form_test_links_form_idx on public.form_test_links (form_id, created_at desc);

-- Up to 5 links a form that are neither revoked nor expired.
create function private.test_links_per_form_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform 1 from public.forms f where f.id = new.form_id for no key update;
  if (select count(*) from public.form_test_links l
       where l.form_id = new.form_id and l.id <> new.id
         and l.revoked_at is null
         and (l.expires_at is null or l.expires_at > now())) >= 5 then
    raise exception 'test_links_limit' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function private.test_links_per_form_limit() from public, anon, authenticated;
create trigger form_test_links_limit
  before insert on public.form_test_links
  for each row execute function private.test_links_per_form_limit();

alter table public.form_test_links enable row level security;
create policy "mfa: second factor when enrolled" on public.form_test_links as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "form_test_links: response viewers read" on public.form_test_links
  for select to authenticated using (public.has_permission(workspace_id, 'view_responses'));
revoke all on public.form_test_links from anon, authenticated;
-- Never the token hash.
grant select (
  id, workspace_id, form_id, name, target, settings, expires_at, revoked_at,
  created_by, created_at
) on public.form_test_links to authenticated;
grant all on public.form_test_links to service_role;

-- ---------------------------------------------------------------------
-- 2. Test responses.
-- ---------------------------------------------------------------------
alter table public.responses
  add column is_test boolean not null default false,
  add column test_link_id uuid references public.form_test_links (id) on delete set null,
  add column form_revision text
    check (form_revision is null or form_revision ~ '^(v[0-9]{1,9}|draft:[0-9]{1,9})$'),
  add constraint responses_test_is_preview check (not is_test or is_preview);
create index responses_test_idx on public.responses (form_id, created_at desc) where is_test;

create function private.keep_response_test_flags()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.is_test is distinct from old.is_test
     or new.is_preview is distinct from old.is_preview then
    raise exception 'a response''s test flag never changes' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function private.keep_response_test_flags() from public, anon, authenticated;
create trigger responses_keep_test_flags
  before update of is_test, is_preview on public.responses
  for each row execute function private.keep_response_test_flags();

-- A test's Sheets row is logged as skipped, not sent ("Send this one"
-- sends it).
alter type public.sheets_sync_status add value if not exists 'skipped';

-- ---------------------------------------------------------------------
-- 3. Tests (and previews) aren't counted towards the plan.
-- ---------------------------------------------------------------------
create or replace function public.count_completed_response()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if current_setting('haikuform.restoring', true) = 'on' then
    return new;
  end if;
  if new.is_preview then
    return new;
  end if;
  if new.status = 'completed'
     and (tg_op = 'INSERT' or old.status is distinct from 'completed') then
    perform public.increment_usage(f.workspace_id, 'completed_responses', 1)
    from public.forms f
    where f.id = new.form_id;
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------
-- 4. Completing a test response.
-- ---------------------------------------------------------------------
create or replace function public.complete_response_atomic(p_response_id uuid, p_revision bigint, p_last_question_id text, p_answers jsonb, p_ending_id text, p_idempotency_key text, p_spam boolean DEFAULT false, p_repeat_kind text DEFAULT NULL::text, p_repeat_fingerprint text DEFAULT NULL::text, p_repeat_since timestamp with time zone DEFAULT NULL::timestamp with time zone, p_repeat_count_partial boolean DEFAULT false, p_repeat_masked text DEFAULT NULL::text, p_repeat_method text DEFAULT NULL::text, p_certificate jsonb DEFAULT NULL::jsonb)
 RETURNS TABLE(outcome text, ending_id text, form_id uuid)
 LANGUAGE plpgsql
AS $function$
declare
  r public.responses;
  v_closes_at timestamptz;
  v_cap integer;
  v_taken bigint;
begin
  select * into r from public.responses where id = p_response_id for update;
  if not found then
    return query select 'not_found'::text, null::text, null::uuid;
    return;
  end if;

  -- A retried submit of a response that already went through still
  -- succeeds, whatever has happened to the form since.
  if r.status = 'completed' then
    return query select 'already'::text, r.ending_id, r.form_id;
    return;
  end if;

  select f.closes_at, f.response_cap into v_closes_at, v_cap
  from public.forms f where f.id = r.form_id;

  -- A test response (P3 spec 55) goes through a closed form, is never a
  -- repeat and never takes a place.
  if r.is_test then
    v_closes_at := null;
    v_cap := null;
  end if;

  if v_closes_at is not null and now() >= v_closes_at then
    return query select 'closed'::text, null::text, r.form_id;
    return;
  end if;

  if p_repeat_kind is not null and p_repeat_fingerprint is not null and not r.is_test then
    perform pg_advisory_xact_lock(
      hashtextextended(r.form_id::text || '|' || p_repeat_kind || '|' || p_repeat_fingerprint, 0)
    );
    if public.repeat_exists(
      r.form_id, p_repeat_kind, p_repeat_fingerprint, p_repeat_since,
      p_repeat_count_partial, p_response_id
    ) then
      -- Nothing of this attempt is kept but a masked note for the owner.
      insert into public.blocked_repeats (form_id, method, masked)
      values (r.form_id, coalesce(p_repeat_method, 'answer'), left(p_repeat_masked, 80));
      delete from public.responses where id = p_response_id;
      return query select 'duplicate'::text, null::text, r.form_id;
      return;
    end if;
    insert into public.response_fingerprints (response_id, form_id, kind, fingerprint)
    values (p_response_id, r.form_id, p_repeat_kind, p_repeat_fingerprint)
    on conflict (response_id, kind)
    do update set fingerprint = excluded.fingerprint, created_at = now();
  end if;

  if v_cap is not null then
    -- Completions of a capped form take turns on the form's row, so the
    -- count below always includes the one that finished just before.
    -- (NO KEY UPDATE: new responses, which only reference the form, can
    -- still be started meanwhile.)
    perform 1 from public.forms f where f.id = r.form_id for no key update;
    -- Suspected spam and tests never use up a place.
    select count(*) into v_taken
    from public.responses x
    where x.form_id = r.form_id and x.status = 'completed' and not x.spam_suspected
      and not x.is_preview;
    if v_taken >= v_cap then
      return query select 'full'::text, null::text, r.form_id;
      return;
    end if;
  end if;

  insert into public.answers (response_id, question_id, value, updated_at)
  select p_response_id, e.key, e.value, now()
  from jsonb_each(p_answers) as e
  where e.value not in ('""'::jsonb, '{}'::jsonb, '[]'::jsonb, 'null'::jsonb)
  on conflict (response_id, question_id)
  do update set value = excluded.value, updated_at = excluded.updated_at;

  -- Answers left behind on a branch the respondent later logic-jumped
  -- away from, and ones the respondent cleared, aren't part of this
  -- submission.
  delete from public.answers a
  where a.response_id = p_response_id
    and not (
      a.question_id = any (
        select e.key from jsonb_each(p_answers) as e where e.value not in ('""'::jsonb, '{}'::jsonb, '[]'::jsonb, 'null'::jsonb)
      )
    );

  if p_certificate is not null then
    insert into public.consent_certificates
      (id, response_id, workspace_id, body, content_hash, signature)
    values (
      p_certificate->>'id', p_response_id, (p_certificate->>'workspace_id')::uuid,
      p_certificate->'body', p_certificate->>'content_hash', p_certificate->>'signature'
    );
  end if;

  update public.responses as t
  set status = 'completed',
      -- Never move the revision backwards (a trigger rejects that).
      client_revision = greatest(p_revision, t.client_revision + 1),
      last_question_id = p_last_question_id,
      last_active_at = now(),
      completed_at = now(),
      ending_id = p_ending_id,
      idempotency_key = p_idempotency_key,
      spam_suspected = p_spam
  where t.id = p_response_id;

  return query select 'completed'::text, p_ending_id, r.form_id;
end;
$function$;

-- ---------------------------------------------------------------------
-- 5. Test keys.
-- ---------------------------------------------------------------------
alter table public.integration_credentials drop constraint integration_credentials_provider_check;
alter table public.integration_credentials add constraint integration_credentials_provider_check
  check (provider in ('hubspot', 'stripe', 'razorpay', 'stripe_test', 'razorpay_test'));

-- ---------------------------------------------------------------------
-- 6. A form moved to another workspace.
-- ---------------------------------------------------------------------
create function public.revoke_test_links_on_form_move()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.form_test_links
     set workspace_id = new.workspace_id,
         revoked_at = coalesce(revoked_at, now())
   where form_id = new.id;
  return new;
end;
$$;
revoke all on function public.revoke_test_links_on_form_move() from public, anon, authenticated;
create trigger revoke_test_links_on_form_move
  after update of workspace_id on public.forms
  for each row when (old.workspace_id is distinct from new.workspace_id)
  execute function public.revoke_test_links_on_form_move();

-- ---------------------------------------------------------------------
-- 7. Drop-off, leads and Haikuform staff's view of a customer's
--    responses leave tests (and previews) out, as every count does.
-- ---------------------------------------------------------------------
create or replace function public.response_dropoff(target_form_id uuid, idle_minutes integer)
 RETURNS TABLE(question_id text, stopped integer)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
  select r.last_question_id, count(*)::integer
  from public.responses r
  where r.form_id = target_form_id
    and r.status in ('in_progress', 'partial')
    and not r.is_preview
    and r.last_question_id is not null
    and r.last_active_at < now() - make_interval(mins => idle_minutes)
  group by r.last_question_id
$function$;

create or replace function public.list_leads(p_workspace_id uuid, p_form_id uuid DEFAULT NULL::uuid, p_search text DEFAULT NULL::text, p_limit integer DEFAULT 25, p_offset integer DEFAULT 0)
 RETURNS TABLE(response_id uuid, form_id uuid, form_title text, value jsonb, captured_at timestamp with time zone, status response_status, last_active_at timestamp with time zone, referrer text, utm_source text, total_count bigint)
 LANGUAGE sql
 STABLE
AS $function$
  with first_blocks as (
    select distinct on (v.id) f.id as form_id, f.title as form_title, q ->> 'id' as question_id
    from public.forms f
    join public.form_versions v on v.form_id = f.id
    cross join lateral jsonb_array_elements(v.schema -> 'questions') as q
    where f.workspace_id = p_workspace_id
      and f.deleted_at is null
      and (p_form_id is null or f.id = p_form_id)
      and q ->> 'type' = 'contact_info'
    order by v.id, (q ->> 'order')::integer
  ),
  -- The same block appears in every version of a form (draft, published,
  -- archived): collapse to one row per form + question so a response
  -- isn't joined once per version.
  contact as (
    select distinct form_id, form_title, question_id from first_blocks
  ),
  hits as (
    select r.id as response_id, c.form_id, c.form_title, a.value,
           a.updated_at as captured_at, r.status, r.last_active_at,
           r.referrer, r.utm_source
    from contact c
    join public.responses r on r.form_id = c.form_id
    join public.answers a on a.response_id = r.id and a.question_id = c.question_id
    where a.value <> '{}'::jsonb
      and not r.is_preview
      and (
        nullif(trim(p_search), '') is null
        or (a.value ->> 'name') ilike '%' || replace(replace(trim(p_search), '%', '\%'), '_', '\_') || '%'
        or (a.value ->> 'email') ilike '%' || replace(replace(trim(p_search), '%', '\%'), '_', '\_') || '%'
        or (a.value ->> 'phone') ilike '%' || replace(replace(trim(p_search), '%', '\%'), '_', '\_') || '%'
        or (a.value ->> 'company') ilike '%' || replace(replace(trim(p_search), '%', '\%'), '_', '\_') || '%'
      )
  )
  select h.*, count(*) over () as total_count
  from hits h
  order by h.captured_at desc, h.response_id
  limit p_limit offset p_offset;
$function$;

create or replace function public.admin_customer_responses(p_workspace_id uuid, p_form_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET statement_timeout TO '8s'
AS $function$
declare
  v_staff uuid := private.check_staff('responses.read');
  v_grant private.staff_access_grants;
begin
  if v_staff is null then return private.denial(); end if;
  select * into v_grant from private.staff_access_grants g
   where g.staff_id = v_staff and g.workspace_id = p_workspace_id and g.scope = 'responses'
     and g.expires_at > now()
   order by g.expires_at desc limit 1;
  if v_grant.id is null then
    return jsonb_build_object('ok', false, 'code', 'reason_needed');
  end if;
  if p_form_id is null then
    return jsonb_build_object('ok', true, 'until', v_grant.expires_at, 'reason', v_grant.reason,
      'forms', coalesce((
        select jsonb_agg(jsonb_build_object('id', f.id, 'title', f.title,
          'responses', (select count(*) from public.responses r
                         where r.form_id = f.id and r.status = 'completed'
                           and not r.is_preview))
          order by f.created_at desc)
          from public.forms f
         where f.workspace_id = p_workspace_id and f.deleted_at is null), '[]'::jsonb));
  end if;
  if not exists (select 1 from public.forms f where f.id = p_form_id and f.workspace_id = p_workspace_id) then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  perform private.log_admin_action(
    v_staff, 'customer.responses_read', 'succeeded', v_grant.reason, 'form',
    p_form_id::text, p_workspace_id, null, '{}'::jsonb);
  return jsonb_build_object('ok', true, 'until', v_grant.expires_at, 'reason', v_grant.reason,
    'questions', coalesce((
      select v.schema -> 'questions' from public.form_versions v
       where v.form_id = p_form_id order by v.version_number desc limit 1), '[]'::jsonb),
    'responses', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id, 'completed_at', r.completed_at,
        'answers', coalesce((select jsonb_object_agg(a.question_id, a.value)
                               from public.answers a where a.response_id = r.id), '{}'::jsonb))
        order by r.completed_at desc)
        from (select * from public.responses r
               where r.form_id = p_form_id and r.status = 'completed'
                 and not r.is_preview
               order by r.completed_at desc limit 25) r), '[]'::jsonb));
end;
$function$;
