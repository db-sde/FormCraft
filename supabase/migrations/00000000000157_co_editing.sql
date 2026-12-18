-- P3 spec 50: co-editing in the builder.
--
-- Several teammates edit one form's draft at once. Presence and live
-- cursors travel over the private Realtime channel `form:{form_id}`
-- (nothing stored). Edits are commands: the server applies a batch of
-- changed parts ("q:{id}", "ending:{id}", "design", "settings:{key}")
-- or structure changes onto the stored draft, checks the per-part
-- locks in the same transaction as the write, bumps the draft's
-- revision (the spec's draft_rev: form_versions.revision, which the
-- draft row already has) and broadcasts the batch.
--
-- The spec's `form_versions` history table is `form_snapshots` here:
-- form_versions already holds the draft and published versions.

-- 1. One row per applied batch of commands; kept 7 days.
create table public.form_draft_ops (
  form_id uuid not null references public.forms(id) on delete cascade,
  rev bigint not null,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid references auth.users(id) on delete set null,
  -- The browser tab that sent it (a lock belongs to a tab).
  session_id text not null check (char_length(session_id) between 8 and 64),
  -- The parts the batch changed ("structure" for adds, moves, deletes).
  targets text[] not null default '{}',
  ops jsonb not null,
  created_at timestamptz not null default now(),
  primary key (form_id, rev)
);
create index form_draft_ops_created on public.form_draft_ops (created_at);

-- 2. Locks: a part being edited, and "seats" (target 'seat:{tab}': a
-- tab that holds one may edit; 10 people at once, 1 below Pro). '*' is
-- a restore's hold on everything for 5 seconds.
create table public.form_edit_locks (
  form_id uuid not null references public.forms(id) on delete cascade,
  target text not null check (char_length(target) between 1 and 120),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  session_id text not null check (char_length(session_id) between 8 and 64),
  expires_at timestamptz not null,
  -- "Ask to edit": who asked and when; after 15 seconds the lock moves.
  asked_by uuid references auth.users(id) on delete cascade,
  asked_session text check (char_length(asked_session) between 8 and 64),
  asked_at timestamptz,
  primary key (form_id, target)
);
create index form_edit_locks_expires on public.form_edit_locks (expires_at);

-- 3. Version history: on publish, every 10 minutes of editing, before
-- a restore. Unnamed ones are kept for the plan's days.
create table public.form_snapshots (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  form_id uuid not null references public.forms(id) on delete cascade,
  draft jsonb not null,
  draft_rev bigint not null,
  kind text not null check (kind in ('publish', 'auto', 'before_restore')),
  published_version int,
  name text check (char_length(name) between 1 and 80),
  named_by uuid references auth.users(id) on delete set null,
  editors uuid[] not null default '{}',
  created_at timestamptz not null default now()
);
create index form_snapshots_form on public.form_snapshots (form_id, created_at desc);

-- 4. Comments on a question, ending or Design. Never on the live form.
create table public.form_comments (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  form_id uuid not null references public.forms(id) on delete cascade,
  target text not null check (char_length(target) between 1 and 120),
  -- What the part was called when the thread started (shown under
  -- "Comments on deleted questions").
  target_label text check (char_length(target_label) <= 300),
  parent_id uuid references public.form_comments(id) on delete cascade,
  author_id uuid references auth.users(id) on delete set null,
  body text not null check (char_length(body) between 1 and 2000),
  mentions uuid[] not null default '{}',
  resolved_at timestamptz,
  resolved_by uuid references auth.users(id) on delete set null,
  -- When the part left the draft; threads go 30 days later.
  target_gone_at timestamptz,
  created_at timestamptz not null default now(),
  edited_at timestamptz
);
create index form_comments_form on public.form_comments (form_id, target, created_at);
create index form_comments_parent on public.form_comments (parent_id);

-- 5. "Ana Fernandes mentioned you": the bell, and the email digest (one
-- per person per form every 10 minutes at most).
create table public.form_comment_mentions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  form_id uuid not null references public.forms(id) on delete cascade,
  comment_id uuid not null references public.form_comments(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  emailed_at timestamptz,
  unique (comment_id, user_id)
);
create index form_comment_mentions_user on public.form_comment_mentions (user_id, created_at desc);
create index form_comment_mentions_unsent on public.form_comment_mentions (created_at)
  where emailed_at is null;

-- 6. Who may edit (the same roles can_edit_workspace allows), for the
-- server-side functions below, which act for a user they're given.
create or replace function private.coedit_is_editor(p_form uuid, p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.forms f
      join public.workspace_members wm on wm.workspace_id = f.workspace_id
     where f.id = p_form and f.deleted_at is null
       and wm.user_id = p_user and wm.role::text in ('owner', 'admin', 'editor'));
$$;

-- Who changed the draft since a revision (for a snapshot's "who").
create or replace function private.coedit_editors_since(p_form uuid, p_rev bigint)
returns uuid[]
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(array_agg(distinct o.user_id) filter (where o.user_id is not null), '{}')
    from public.form_draft_ops o
   where o.form_id = p_form and o.rev > coalesce(p_rev, -1);
$$;

-- Broadcast on the form's server-only private channel
-- `form-server:{id}` (delivered on commit). Browsers may only listen
-- there (section 12), so a draft, lock, ask or restore event can't be
-- forged by a member's own broadcast.
create or replace function private.coedit_send(p_form uuid, p_event text, p_payload jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform realtime.send(p_payload, p_event, 'form-server:' || p_form::text, true);
exception when others then
  -- Realtime missing or down: the write still stands; browsers catch up
  -- on their next save or reload.
  null;
end;
$$;

-- A tab's session id isn't a secret (presence and lock events carry it),
-- so the server ties it to the person who took its seat: only they may
-- act for it. `p_live`: the seat must also be unexpired.
create or replace function private.coedit_owns_seat(
  p_form uuid, p_user uuid, p_session text, p_live boolean)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.form_edit_locks
     where form_id = p_form and target = 'seat:' || p_session and user_id = p_user
       and (not p_live or expires_at >= now()));
$$;

-- 7. Seats: take or renew this tab's seat, or give it up. Counts people,
-- not tabs: two tabs of one person take one place.
create or replace function public.coedit_seat(
  p_form uuid, p_user uuid, p_session text, p_limit int, p_release boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws uuid;
  v_others int;
  v_mine boolean;
  v_got boolean;
begin
  if p_release then
    -- Only the tab's own person can let its seat and locks go.
    delete from public.form_edit_locks
     where form_id = p_form and session_id = p_session and user_id = p_user;
    if found then
      perform private.coedit_send(p_form, 'locks',
        jsonb_build_object('session', p_session, 'released', true));
    end if;
    return jsonb_build_object('ok', true);
  end if;
  if not private.coedit_is_editor(p_form, p_user) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  select workspace_id into v_ws from public.forms where id = p_form for update;
  delete from public.form_edit_locks where form_id = p_form and expires_at < now();
  select exists (select 1 from public.form_edit_locks
                  where form_id = p_form and target like 'seat:%' and user_id = p_user)
    into v_mine;
  select count(distinct user_id) into v_others from public.form_edit_locks
   where form_id = p_form and target like 'seat:%' and user_id <> p_user;
  if not v_mine and p_limit is not null and v_others >= p_limit then
    return jsonb_build_object('ok', false, 'code', 'full',
      'editors', (select coalesce(jsonb_agg(distinct user_id), '[]') from public.form_edit_locks
                   where form_id = p_form and target like 'seat:%'));
  end if;
  insert into public.form_edit_locks (form_id, target, workspace_id, user_id, session_id, expires_at)
  values (p_form, 'seat:' || p_session, v_ws, p_user, p_session, now() + interval '30 seconds')
  on conflict (form_id, target) do update set expires_at = excluded.expires_at
   where public.form_edit_locks.session_id = excluded.session_id
     and public.form_edit_locks.user_id = excluded.user_id
  returning true into v_got;
  -- Someone else's live seat under this tab id: never take it over.
  if v_got is null then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  -- Locks this tab holds are renewed with its seat only while it keeps
  -- working on them (see coedit_lock 'renew').
  return jsonb_build_object('ok', true);
end;
$$;

-- 8. A part's lock: take, renew, release, ask, hand over, keep.
-- Rule 1 of the spec: insert ... on conflict do update where the old
-- lock has lapsed or is this tab's own; no row back means someone else
-- holds it.
create or replace function public.coedit_lock(
  p_form uuid, p_user uuid, p_session text, p_target text, p_action text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws uuid;
  v_row public.form_edit_locks;
  v_got boolean;
begin
  if p_target like 'seat:%' or p_target = '*' then
    return jsonb_build_object('ok', false, 'code', 'bad_target');
  end if;
  if not private.coedit_is_editor(p_form, p_user) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;
  select workspace_id into v_ws from public.forms where id = p_form;

  if p_action = 'release' then
    delete from public.form_edit_locks
     where form_id = p_form and target = p_target and session_id = p_session
       and user_id = p_user;
    if found then
      perform private.coedit_send(p_form, 'locks',
        jsonb_build_object('target', p_target, 'released', true, 'session', p_session));
    end if;
    return jsonb_build_object('ok', true);
  end if;

  -- Acting for a tab needs that tab's live seat, held by this person.
  if not private.coedit_owns_seat(p_form, p_user, p_session, true) then
    return jsonb_build_object('ok', false, 'code', 'forbidden');
  end if;

  select * into v_row from public.form_edit_locks
   where form_id = p_form and target = p_target for update;

  if p_action = 'ask' then
    if v_row.form_id is null or v_row.expires_at < now()
       or (v_row.session_id = p_session and v_row.user_id = p_user) then
      p_action := 'take';
    else
      update public.form_edit_locks
         set asked_by = p_user, asked_session = p_session, asked_at = now()
       where form_id = p_form and target = p_target;
      perform private.coedit_send(p_form, 'ask', jsonb_build_object(
        'target', p_target, 'holder_session', v_row.session_id,
        'user', p_user, 'session', p_session));
      return jsonb_build_object('ok', false, 'code', 'asked', 'holder', v_row.user_id,
        'handover_at', now() + interval '15 seconds');
    end if;
  end if;

  if p_action in ('handover', 'keep') then
    if v_row.form_id is null or v_row.session_id <> p_session or v_row.user_id <> p_user
       or v_row.asked_session is null then
      return jsonb_build_object('ok', false, 'code', 'not_held');
    end if;
    if p_action = 'keep' then
      update public.form_edit_locks set asked_by = null, asked_session = null, asked_at = null
       where form_id = p_form and target = p_target;
      perform private.coedit_send(p_form, 'locks', jsonb_build_object(
        'target', p_target, 'user', v_row.user_id, 'session', v_row.session_id,
        'expires_at', v_row.expires_at, 'declined_session', v_row.asked_session));
      return jsonb_build_object('ok', true);
    end if;
    update public.form_edit_locks
       set user_id = v_row.asked_by, session_id = v_row.asked_session,
           expires_at = now() + interval '30 seconds',
           asked_by = null, asked_session = null, asked_at = null
     where form_id = p_form and target = p_target;
    perform private.coedit_send(p_form, 'locks', jsonb_build_object(
      'target', p_target, 'user', v_row.asked_by, 'session', v_row.asked_session,
      'expires_at', now() + interval '30 seconds', 'handed_over', true));
    return jsonb_build_object('ok', true);
  end if;

  -- take / renew. An ask that waited 15 seconds without an answer wins.
  if v_row.form_id is not null and v_row.expires_at >= now()
     and (v_row.session_id <> p_session or v_row.user_id <> p_user)
     and v_row.asked_session = p_session and v_row.asked_by = p_user
     and v_row.asked_at <= now() - interval '15 seconds' then
    update public.form_edit_locks
       set user_id = p_user, session_id = p_session, expires_at = now() + interval '30 seconds',
           asked_by = null, asked_session = null, asked_at = null
     where form_id = p_form and target = p_target;
    perform private.coedit_send(p_form, 'locks', jsonb_build_object(
      'target', p_target, 'user', p_user, 'session', p_session,
      'expires_at', now() + interval '30 seconds', 'handed_over', true));
    return jsonb_build_object('ok', true, 'expires_at', now() + interval '30 seconds');
  end if;
  if p_action = 'renew' and (v_row.form_id is null or v_row.session_id <> p_session
                             or v_row.user_id <> p_user) then
    -- Lost meanwhile: take it again only if nobody else has it.
    p_action := 'take';
  end if;

  insert into public.form_edit_locks as l (form_id, target, workspace_id, user_id, session_id, expires_at)
  values (p_form, p_target, v_ws, p_user, p_session, now() + interval '30 seconds')
  on conflict (form_id, target) do update
     set user_id = excluded.user_id, session_id = excluded.session_id,
         expires_at = excluded.expires_at,
         asked_by = case when l.session_id = excluded.session_id then l.asked_by end,
         asked_session = case when l.session_id = excluded.session_id then l.asked_session end,
         asked_at = case when l.session_id = excluded.session_id then l.asked_at end
   where l.expires_at < now()
      or (l.session_id = excluded.session_id and l.user_id = excluded.user_id)
  returning true into v_got;
  if v_got is null then
    return jsonb_build_object('ok', false, 'code', 'held', 'holder', v_row.user_id,
      'expires_at', v_row.expires_at);
  end if;
  if v_row.form_id is null or v_row.session_id <> p_session or v_row.user_id <> p_user
     or v_row.expires_at < now() then
    perform private.coedit_send(p_form, 'locks', jsonb_build_object(
      'target', p_target, 'user', p_user, 'session', p_session,
      'expires_at', now() + interval '30 seconds'));
  end if;
  return jsonb_build_object('ok', true, 'expires_at', now() + interval '30 seconds');
end;
$$;

-- 9. Applies a batch the server has already merged and validated: in one
-- transaction, the draft row is locked, the revision checked (a moved
-- revision means "merge again"), every changed part's lock checked and
-- taken, deletes of held questions refused, then the draft written, the
-- batch logged and broadcast. Every 10 minutes of editing the draft as
-- it was is kept as a version first (skipped when nothing changed since
-- the last one).
--
-- `p_base` is the revision the browser's changes were made on. If
-- someone else's batch changed one of the same parts after it (a lock
-- that lapsed while this tab was offline, spec step 4), nothing is
-- written: the reply names every such part, so the browser keeps the
-- server's version of them and shows the person what they had typed.
create or replace function public.coedit_commit(
  p_form uuid,
  p_draft uuid,
  p_user uuid,
  p_session text,
  p_base bigint,
  p_expected_rev bigint,
  p_schema jsonb,
  p_targets text[],
  p_deleted text[],
  p_ops jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws uuid;
  v_rev bigint;
  v_old jsonb;
  v_lock public.form_edit_locks;
  v_t text;
  v_last public.form_snapshots;
  v_new_rev bigint;
  v_parts text[] := coalesce(p_targets, '{}') || coalesce(p_deleted, '{}');
  v_prev_session text;
  v_prev_expires timestamptz;
  v_changed text[];
  v_by uuid;
begin
  if not private.coedit_is_editor(p_form, p_user) then
    return jsonb_build_object('code', 'forbidden');
  end if;
  select f.workspace_id, fv.revision, fv.schema into v_ws, v_rev, v_old
    from public.form_versions fv join public.forms f on f.id = fv.form_id
   where fv.id = p_draft and fv.form_id = p_form and fv.status = 'draft'
     for update of fv;
  if v_ws is null then
    return jsonb_build_object('code', 'not_found');
  end if;
  -- A seat this person holds: the 10-people limit (1 below Pro) is the
  -- server's, and a tab id alone proves nothing.
  if not private.coedit_owns_seat(p_form, p_user, p_session, true) then
    return jsonb_build_object('code', 'no_seat');
  end if;
  if v_rev <> p_expected_rev then
    return jsonb_build_object('code', 'retry', 'revision', v_rev);
  end if;
  -- A lock is this tab's own only when both its tab and person match.
  select * into v_lock from public.form_edit_locks
   where form_id = p_form and target = '*' and expires_at >= now()
     and (session_id <> p_session or user_id <> p_user);
  if v_lock.form_id is not null then
    return jsonb_build_object('code', 'held', 'target', '*', 'targets', array['*'],
      'holder', v_lock.user_id);
  end if;
  foreach v_t in array v_parts loop
    select * into v_lock from public.form_edit_locks
     where form_id = p_form and target = v_t and expires_at >= now()
       and (session_id <> p_session or user_id <> p_user);
    if v_lock.form_id is not null then
      return jsonb_build_object('code', 'held', 'target', v_t, 'targets', array[v_t],
        'holder', v_lock.user_id, 'deleting', v_t = any(coalesce(p_deleted, '{}')));
    end if;
  end loop;
  -- Changed by someone else since this tab's copy (or restored: '*').
  if p_base is not null and p_base < v_rev and cardinality(v_parts) > 0 then
    select array_agg(distinct t.part), (array_agg(o.user_id order by o.rev desc))[1]
      into v_changed, v_by
      from public.form_draft_ops o
      cross join lateral unnest(o.targets) as t(part)
     where o.form_id = p_form and o.rev > p_base
       and not (o.session_id = p_session and o.user_id is not distinct from p_user)
       and (t.part = '*' or t.part = any(v_parts));
    if v_changed is not null then
      return jsonb_build_object('code', 'held', 'conflict', true,
        'target', case when '*' = any(v_changed) then '*' else v_changed[1] end,
        'targets', to_jsonb(v_changed), 'holder', v_by,
        'deleting', v_changed && coalesce(p_deleted, '{}'));
    end if;
  end if;
  foreach v_t in array coalesce(p_targets, '{}') loop
    v_prev_session := null;
    v_prev_expires := null;
    select l.session_id, l.expires_at into v_prev_session, v_prev_expires
      from public.form_edit_locks l
     where l.form_id = p_form and l.target = v_t;
    insert into public.form_edit_locks as l (form_id, target, workspace_id, user_id, session_id, expires_at)
    values (p_form, v_t, v_ws, p_user, p_session, now() + interval '30 seconds')
    on conflict (form_id, target) do update
       set user_id = excluded.user_id, session_id = excluded.session_id,
           expires_at = excluded.expires_at,
           asked_by = case when l.session_id = excluded.session_id then l.asked_by end,
           asked_session = case when l.session_id = excluded.session_id then l.asked_session end,
           asked_at = case when l.session_id = excluded.session_id then l.asked_at end;
    -- Tell the others: when this tab takes the part, and again before
    -- their copy of the lock would lapse (about every 10 seconds while
    -- it keeps editing), not on every save.
    if v_prev_session is distinct from p_session
       or v_prev_expires is null
       or v_prev_expires < now() + interval '20 seconds' then
      perform private.coedit_send(p_form, 'locks', jsonb_build_object(
        'target', v_t, 'user', p_user, 'session', p_session,
        'expires_at', now() + interval '30 seconds'));
    end if;
  end loop;
  delete from public.form_edit_locks
   where form_id = p_form and target = any(coalesce(p_deleted, '{}'));
  update public.form_edit_locks set expires_at = now() + interval '30 seconds'
   where form_id = p_form and target = 'seat:' || p_session;

  select * into v_last from public.form_snapshots
   where form_id = p_form order by created_at desc limit 1;
  if (v_last.id is null or v_last.created_at < now() - interval '10 minutes')
     and (v_last.id is null or v_last.draft_rev <> v_rev) then
    insert into public.form_snapshots (workspace_id, form_id, draft, draft_rev, kind, editors)
    values (v_ws, p_form, v_old, v_rev, 'auto',
            private.coedit_editors_since(p_form, v_last.draft_rev));
  end if;

  perform set_config('coedit.in_commit', 'on', true);
  update public.form_versions set schema = p_schema, revision = v_rev + 1
   where id = p_draft
  returning revision into v_new_rev;
  perform set_config('coedit.in_commit', 'off', true);

  insert into public.form_draft_ops (form_id, rev, workspace_id, user_id, session_id, targets, ops)
  values (p_form, v_new_rev, v_ws, p_user, p_session, coalesce(p_targets, '{}'), p_ops);

  -- Threads on parts that left the draft start their 30 days; parts
  -- back again (undo, restore) keep theirs.
  perform private.coedit_mark_gone(p_form, p_schema);

  perform private.coedit_send(p_form, 'draft', jsonb_build_object(
    'rev', v_new_rev, 'session', p_session, 'user', p_user, 'ops', p_ops));
  return jsonb_build_object('code', 'ok', 'revision', v_new_rev);
end;
$$;

create or replace function private.coedit_mark_gone(p_form uuid, p_schema jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids text[];
begin
  select coalesce(array_agg('q:' || (q->>'id')), '{}') into v_ids
    from jsonb_array_elements(coalesce(p_schema->'questions', '[]')) q;
  select v_ids || coalesce(array_agg('ending:' || (e->>'id')), '{}') into v_ids
    from jsonb_array_elements(coalesce(p_schema->'endings', '[]')) e;
  update public.form_comments set target_gone_at = now()
   where form_id = p_form and target_gone_at is null
     and (target like 'q:%' or target like 'ending:%') and not (target = any(v_ids));
  update public.form_comments set target_gone_at = null
   where form_id = p_form and target_gone_at is not null and target = any(v_ids);
end;
$$;

-- Any other write to a draft (the single-person save, AI edits, a
-- restore from Settings → Versions) tells open builders to reload it.
create or replace function private.coedit_draft_written()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'draft' and new.revision is distinct from old.revision
     and coalesce(current_setting('coedit.in_commit', true), 'off') <> 'on' then
    perform private.coedit_send(new.form_id, 'draft',
      jsonb_build_object('rev', new.revision, 'reload', true));
    perform private.coedit_mark_gone(new.form_id, new.schema);
  end if;
  return null;
end;
$$;
create trigger form_versions_coedit_broadcast
  after update of schema, revision on public.form_versions
  for each row execute function private.coedit_draft_written();

-- Every publish keeps the draft it came from as a version.
create or replace function private.coedit_snapshot_on_publish()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws uuid;
  v_draft jsonb;
  v_rev bigint;
  v_last_rev bigint;
begin
  if new.status <> 'published' or (tg_op = 'UPDATE' and old.status = 'published') then
    return null;
  end if;
  select f.workspace_id into v_ws from public.forms f where f.id = new.form_id;
  select fv.schema, fv.revision into v_draft, v_rev from public.form_versions fv
   where fv.form_id = new.form_id and fv.status = 'draft';
  select s.draft_rev into v_last_rev from public.form_snapshots s
   where s.form_id = new.form_id order by s.created_at desc limit 1;
  insert into public.form_snapshots (workspace_id, form_id, draft, draft_rev, kind,
      published_version, editors)
  values (v_ws, new.form_id, coalesce(v_draft, new.schema), coalesce(v_rev, 0), 'publish',
      new.version_number, private.coedit_editors_since(new.form_id, v_last_rev));
  return null;
end;
$$;
create trigger form_versions_coedit_publish_snapshot
  after insert or update of status on public.form_versions
  for each row execute function private.coedit_snapshot_on_publish();

-- 10. Restore: the current draft is kept as a version first, the old one
-- copied in (not published), every lock dropped and taken by the
-- restorer for 5 seconds, and everyone told.
create or replace function public.coedit_restore(
  p_form uuid, p_draft uuid, p_snapshot uuid, p_user uuid, p_session text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws uuid;
  v_rev bigint;
  v_old jsonb;
  v_snap public.form_snapshots;
  v_new_rev bigint;
  v_last_rev bigint;
  v_before uuid;
begin
  if not private.coedit_is_editor(p_form, p_user) then
    return jsonb_build_object('code', 'forbidden');
  end if;
  select f.workspace_id, fv.revision, fv.schema into v_ws, v_rev, v_old
    from public.form_versions fv join public.forms f on f.id = fv.form_id
   where fv.id = p_draft and fv.form_id = p_form and fv.status = 'draft'
     for update of fv;
  if v_ws is null then
    return jsonb_build_object('code', 'not_found');
  end if;
  select * into v_snap from public.form_snapshots where id = p_snapshot and form_id = p_form;
  if v_snap.id is null then
    return jsonb_build_object('code', 'not_found');
  end if;
  if not private.coedit_owns_seat(p_form, p_user, p_session, true) then
    return jsonb_build_object('code', 'no_seat');
  end if;
  if exists (select 1 from public.form_edit_locks where form_id = p_form and target = '*'
              and expires_at >= now() and (session_id <> p_session or user_id <> p_user)) then
    return jsonb_build_object('code', 'held', 'target', '*');
  end if;
  select s.draft_rev into v_last_rev from public.form_snapshots s
   where s.form_id = p_form order by s.created_at desc limit 1;
  insert into public.form_snapshots (workspace_id, form_id, draft, draft_rev, kind, editors)
  values (v_ws, p_form, v_old, v_rev, 'before_restore',
          private.coedit_editors_since(p_form, v_last_rev) || array[p_user])
  returning id into v_before;

  perform set_config('coedit.in_commit', 'on', true);
  update public.form_versions set schema = v_snap.draft, revision = v_rev + 1
   where id = p_draft returning revision into v_new_rev;
  perform set_config('coedit.in_commit', 'off', true);

  delete from public.form_edit_locks where form_id = p_form and target not like 'seat:%';
  insert into public.form_edit_locks (form_id, target, workspace_id, user_id, session_id, expires_at)
  values (p_form, '*', v_ws, p_user, p_session, now() + interval '5 seconds');
  insert into public.form_draft_ops (form_id, rev, workspace_id, user_id, session_id, targets, ops)
  values (p_form, v_new_rev, v_ws, p_user, p_session, array['*'],
          jsonb_build_array(jsonb_build_object('op', 'restore', 'snapshot', p_snapshot)));
  perform private.coedit_mark_gone(p_form, v_snap.draft);
  perform private.coedit_send(p_form, 'restored', jsonb_build_object(
    'rev', v_new_rev, 'user', p_user, 'session', p_session,
    'snapshot_at', v_snap.created_at));
  return jsonb_build_object('code', 'ok', 'revision', v_new_rev, 'before', v_before);
end;
$$;

-- 11. Nightly: ops past 7 days, lapsed locks, unnamed versions past the
-- plan's days (7 on Free and Starter, 90 on Pro, 365 on Business and
-- up; overrides win), threads on parts gone for 30 days.
create or replace function public.coedit_prune()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ops int;
  v_locks int;
  v_snaps int;
  v_comments int;
begin
  delete from public.form_draft_ops where created_at < now() - interval '7 days';
  get diagnostics v_ops = row_count;
  delete from public.form_edit_locks where expires_at < now() - interval '1 minute';
  get diagnostics v_locks = row_count;
  with keep as (
    select w.id as workspace_id,
           case
             when w.entitlement_overrides ? 'version_history_days'
               then (w.entitlement_overrides->>'version_history_days')::int
             when p.entitlements ? 'version_history_days'
               then (p.entitlements->>'version_history_days')::int
             -- A plan row without the key (not seeded yet): keep everything
             -- rather than guess a window.
             else null
           end as days
      from public.workspaces w left join public.plans p on p.id = w.plan_id
  ), old as (
    select s.id from public.form_snapshots s join keep k on k.workspace_id = s.workspace_id
     where s.name is null and k.days is not null
       and s.created_at < now() - make_interval(days => k.days)
     limit 20000
  )
  delete from public.form_snapshots s using old where s.id = old.id;
  get diagnostics v_snaps = row_count;
  delete from public.form_comments
   where parent_id is null and target_gone_at < now() - interval '30 days';
  get diagnostics v_comments = row_count;
  return jsonb_build_object('ops', v_ops, 'locks', v_locks, 'versions', v_snaps,
    'comments', v_comments);
end;
$$;

-- 11b. A form moved to another workspace (move_form) takes its history,
-- comments and ops along, so the old workspace stops reading them and the
-- new one sees them. Mentions of people outside the new workspace go (as
-- move_form does for alert recipients), and every lock and seat is
-- dropped: open builders join again under the new workspace's rules.
create or replace function private.coedit_follow_form()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.form_snapshots set workspace_id = new.workspace_id where form_id = new.id;
  update public.form_comments set workspace_id = new.workspace_id where form_id = new.id;
  update public.form_draft_ops set workspace_id = new.workspace_id where form_id = new.id;
  delete from public.form_comment_mentions m
   where m.form_id = new.id
     and not exists (select 1 from public.workspace_members w
                      where w.workspace_id = new.workspace_id and w.user_id = m.user_id);
  update public.form_comment_mentions set workspace_id = new.workspace_id where form_id = new.id;
  delete from public.form_edit_locks where form_id = new.id;
  return new;
end;
$$;
create trigger forms_coedit_follow_form
  after update of workspace_id on public.forms
  for each row when (old.workspace_id is distinct from new.workspace_id)
  execute function private.coedit_follow_form();

-- 12. The private channels: only a token the server minted for this form
-- and person (claims coedit_form, coedit_user), and only while they
-- still edit in its workspace. The token's role is anon, so it opens
-- nothing else; the user id is in a claim of its own, not `sub`, so
-- auth.uid() stays empty for it. `form:{id}` carries presence and
-- cursors (browsers send); `form-server:{id}` carries the server's
-- draft, lock, ask and restore events (browsers only listen; only
-- realtime.send from the database posts there).
create or replace function public.coedit_channel_ok(p_topic text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(p_topic in ('form:' || (auth.jwt() ->> 'coedit_form'),
                              'form-server:' || (auth.jwt() ->> 'coedit_form')), false)
     and exists (
       select 1 from public.forms f
         join public.workspace_members wm on wm.workspace_id = f.workspace_id
        where f.id::text = auth.jwt() ->> 'coedit_form' and f.deleted_at is null
          and wm.user_id::text = auth.jwt() ->> 'coedit_user'
          and wm.role::text in ('owner', 'admin', 'editor'));
$$;

create policy "form channels: editors receive" on realtime.messages
  for select to anon, authenticated
  using ((realtime.topic() like 'form:%' or realtime.topic() like 'form-server:%')
         and public.coedit_channel_ok(realtime.topic()));
create policy "form channels: editors send" on realtime.messages
  for insert to anon, authenticated
  with check (realtime.topic() like 'form:%' and public.coedit_channel_ok(realtime.topic()));

revoke all on function private.coedit_is_editor(uuid, uuid) from public, anon, authenticated;
revoke all on function private.coedit_owns_seat(uuid, uuid, text, boolean) from public, anon, authenticated;
revoke all on function private.coedit_follow_form() from public, anon, authenticated;
revoke all on function private.coedit_editors_since(uuid, bigint) from public, anon, authenticated;
revoke all on function private.coedit_send(uuid, text, jsonb) from public, anon, authenticated;
revoke all on function private.coedit_mark_gone(uuid, jsonb) from public, anon, authenticated;
revoke all on function private.coedit_draft_written() from public, anon, authenticated;
revoke all on function private.coedit_snapshot_on_publish() from public, anon, authenticated;
revoke all on function public.coedit_seat(uuid, uuid, text, int, boolean) from public, anon, authenticated;
revoke all on function public.coedit_lock(uuid, uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.coedit_commit(uuid, uuid, uuid, text, bigint, bigint, jsonb, text[], text[], jsonb)
  from public, anon, authenticated;
revoke all on function public.coedit_restore(uuid, uuid, uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.coedit_prune() from public, anon, authenticated;
grant execute on function public.coedit_seat(uuid, uuid, text, int, boolean) to service_role;
grant execute on function public.coedit_lock(uuid, uuid, text, text, text) to service_role;
grant execute on function public.coedit_commit(uuid, uuid, uuid, text, bigint, bigint, jsonb, text[], text[], jsonb)
  to service_role;
grant execute on function public.coedit_restore(uuid, uuid, uuid, uuid, text) to service_role;
grant execute on function public.coedit_prune() to service_role;
-- The channel check runs as whoever joins (the Realtime policy), so it
-- is the one function those roles may call; it only answers for the
-- caller's own token.
revoke all on function public.coedit_channel_ok(text) from public;
grant execute on function public.coedit_channel_ok(text) to anon, authenticated, service_role;

-- 13. Members read; the server writes. Mentions: only your own.
alter table public.form_draft_ops enable row level security;
alter table public.form_edit_locks enable row level security;
alter table public.form_snapshots enable row level security;
alter table public.form_comments enable row level security;
alter table public.form_comment_mentions enable row level security;
create policy "form_draft_ops: members read" on public.form_draft_ops
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "form_edit_locks: members read" on public.form_edit_locks
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "form_snapshots: members read" on public.form_snapshots
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "form_comments: members read" on public.form_comments
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "form_comment_mentions: your own" on public.form_comment_mentions
  for select to authenticated
  using (user_id = (select auth.uid()) and public.is_workspace_member(workspace_id));
create policy "mfa: second factor when enrolled" on public.form_draft_ops as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.form_edit_locks as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.form_snapshots as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.form_comments as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.form_comment_mentions as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
revoke all on public.form_draft_ops, public.form_edit_locks, public.form_snapshots,
  public.form_comments, public.form_comment_mentions from anon, authenticated;
grant select on public.form_draft_ops, public.form_edit_locks, public.form_snapshots,
  public.form_comments, public.form_comment_mentions to authenticated;
grant all on public.form_draft_ops, public.form_edit_locks, public.form_snapshots,
  public.form_comments, public.form_comment_mentions to service_role;
