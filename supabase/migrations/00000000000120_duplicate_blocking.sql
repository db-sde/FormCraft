-- P1 spec 8: duplicate response blocking.
--
-- A form may stop the same person sending it twice, by one method:
-- the same answer to a chosen question, the same browser, or the same
-- IP address. The setting lives on the form (not in its schema), so a
-- change applies at once without publishing.
--
-- Answers and IP addresses are never copied for this: the server keeps
-- an HMAC of the normalised value (keyed per form with a server secret)
-- in response_fingerprints, one per response and kind. Deleting a
-- response deletes its fingerprints, so the person can answer again.
-- Blocked attempts keep only a masked value and the time, for 30 days.

alter table public.forms add column duplicate_blocking jsonb;
alter table public.forms add constraint forms_duplicate_blocking_shape check (
  duplicate_blocking is null
  or (
    jsonb_typeof(duplicate_blocking) = 'object'
    and duplicate_blocking ->> 'method' in ('answer', 'browser', 'ip')
    and pg_column_size(duplicate_blocking) < 4096
  )
);

create table public.response_fingerprints (
  response_id uuid not null references public.responses (id) on delete cascade,
  form_id uuid not null references public.forms (id) on delete cascade,
  -- "ip", or "q:<question id>" for an answer.
  kind text not null check (kind ~ '^(ip|q:[A-Za-z0-9_-]{1,64})$'),
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  primary key (response_id, kind)
);
create index response_fingerprints_lookup
  on public.response_fingerprints (form_id, kind, fingerprint);
-- Only the server reads or writes these: RLS on, and no policy lets
-- anyone else in.
alter table public.response_fingerprints enable row level security;
create policy "mfa: second factor when enrolled" on public.response_fingerprints as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));

create table public.blocked_repeats (
  id uuid primary key default gen_random_uuid(),
  form_id uuid not null references public.forms (id) on delete cascade,
  method text not null check (method in ('answer', 'browser', 'ip')),
  -- "+91 98•••••345": never the whole value.
  masked text check (char_length(masked) <= 80),
  created_at timestamptz not null default now()
);
create index blocked_repeats_form_idx on public.blocked_repeats (form_id, created_at desc);
create index blocked_repeats_created_idx on public.blocked_repeats (created_at);
alter table public.blocked_repeats enable row level security;
create policy "members read their forms' blocked repeats" on public.blocked_repeats
  for select to authenticated
  using (
    exists (
      select 1 from public.forms f
      where f.id = form_id and public.is_workspace_member(f.workspace_id)
    )
  );
create policy "mfa: second factor when enrolled" on public.blocked_repeats as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
grant select on public.blocked_repeats to authenticated;

-- An earlier response (not this one) with the same fingerprint that
-- counts: completed within the look-back, or a saved partial one when
-- the form counts those.
create or replace function public.repeat_exists(
  p_form_id uuid,
  p_kind text,
  p_fingerprint text,
  p_since timestamptz,
  p_count_partial boolean,
  p_except uuid default null
)
returns boolean
language sql
stable
as $$
  select exists (
    select 1
    from public.response_fingerprints f
    join public.responses r on r.id = f.response_id
    where f.form_id = p_form_id
      and f.kind = p_kind
      and f.fingerprint = p_fingerprint
      and r.id is distinct from p_except
      and not r.is_preview
      and not r.spam_suspected
      and (
        (r.status = 'completed' and (p_since is null or r.completed_at >= p_since))
        or (
          p_count_partial
          and r.status = 'partial'
          and (p_since is null or r.last_active_at >= p_since)
        )
      )
  );
$$;
revoke all on function public.repeat_exists(uuid, text, text, timestamptz, boolean, uuid)
  from public, anon, authenticated;
grant execute on function public.repeat_exists(uuid, text, text, timestamptz, boolean, uuid)
  to service_role;

-- Completing now also takes the duplicate check, inside the same
-- transaction: two submits with the same value take turns on an
-- advisory lock, so the second sees the first and only one is saved.
drop function public.complete_response_atomic(uuid, bigint, text, jsonb, text, text, boolean);
create function public.complete_response_atomic(
  p_response_id uuid,
  p_revision bigint,
  p_last_question_id text,
  -- Only answers on the path the respondent actually took.
  p_answers jsonb,
  p_ending_id text,
  p_idempotency_key text,
  p_spam boolean default false,
  -- Duplicate blocking (P1 spec 8): this response's fingerprint, when
  -- the form blocks repeats and the sender isn't a member testing.
  p_repeat_kind text default null,
  p_repeat_fingerprint text default null,
  p_repeat_since timestamptz default null,
  p_repeat_count_partial boolean default false,
  p_repeat_masked text default null,
  p_repeat_method text default null
)
returns table (outcome text, ending_id text, form_id uuid)
language plpgsql
as $$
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

  if v_closes_at is not null and now() >= v_closes_at then
    return query select 'closed'::text, null::text, r.form_id;
    return;
  end if;

  if p_repeat_kind is not null and p_repeat_fingerprint is not null then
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
    -- Suspected spam never uses up a place.
    select count(*) into v_taken
    from public.responses x
    where x.form_id = r.form_id and x.status = 'completed' and not x.spam_suspected;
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
$$;
revoke all on function public.complete_response_atomic(
  uuid, bigint, text, jsonb, text, text, boolean, text, text, timestamptz, boolean, text, text
) from public, anon, authenticated;
grant execute on function public.complete_response_atomic(
  uuid, bigint, text, jsonb, text, text, boolean, text, text, timestamptz, boolean, text, text
) to service_role;

-- "One response per browser" becomes the method "Same browser", with
-- no change in behaviour (the same message too): forms whose live
-- version had it on (or, with nothing live yet, whose draft has it).
update public.forms f
set duplicate_blocking = jsonb_build_object(
  'method', 'browser',
  'window', 'all',
  'message', 'You''ve already responded to this form. Thank you!'
)
where exists (
  select 1 from public.form_versions v
  where v.form_id = f.id
    and (v.schema -> 'meta' ->> 'oneResponsePerPerson') = 'true'
    and (
      v.status = 'published'
      or (
        v.status = 'draft'
        and not exists (
          select 1 from public.form_versions p
          where p.form_id = f.id and p.status = 'published'
        )
      )
    )
);
