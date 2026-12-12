-- P1 spec 11: Trash with 30-day restore.
--
-- Forms and folders stay where they are, marked deleted_at / deleted_by,
-- and RLS now leaves them out, so nothing reads them through a member's
-- session. Responses move instead: each trashed response, with every row
-- that hangs off it, is kept as a snapshot in trashed_responses and
-- removed from responses, so no query anywhere (counts, analytics,
-- exports, the API, duplicate blocking) can see it. Restoring puts the
-- rows back as they were. trash_items is what the Trash page lists.

alter table public.forms
  add column deleted_by uuid references auth.users (id) on delete set null;

alter table public.folders
  add column deleted_at timestamptz,
  add column deleted_by uuid references auth.users (id) on delete set null;

-- What a restore turned off, named on the form's Integrations page until
-- someone dismisses it.
alter table public.forms
  add column reconnect_after_restore text[] not null default '{}';

-- Members never see what's in Trash through their own session.
drop policy "forms: members can read" on public.forms;
create policy "forms: members can read" on public.forms
  for select using (public.is_workspace_member(workspace_id) and deleted_at is null);

drop policy "folders: members can read" on public.folders;
create policy "folders: members can read" on public.folders
  for select using (public.is_workspace_member(workspace_id) and deleted_at is null);
drop policy "folders: editors can manage" on public.folders;
create policy "folders: editors can manage" on public.folders
  for all using (public.can_edit_workspace(workspace_id) and deleted_at is null)
  with check (public.can_edit_workspace(workspace_id) and deleted_at is null);

create table public.trash_items (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  kind text not null check (kind in ('form', 'folder', 'responses')),
  -- The form (kind form), or the form the responses came from.
  form_id uuid references public.forms (id) on delete cascade,
  folder_id uuid references public.folders (id) on delete cascade,
  name text not null check (char_length(name) <= 300),
  -- Responses in it (a form's own, or the ones deleted).
  item_count integer not null default 0 check (item_count >= 0),
  -- A folder's forms that went to Trash with it.
  form_ids uuid[] not null default '{}',
  deleted_by uuid references auth.users (id) on delete set null,
  deleted_by_name text check (char_length(deleted_by_name) <= 200),
  deleted_at timestamptz not null default now(),
  check ((kind = 'folder') = (folder_id is not null)),
  check (kind = 'folder' or form_id is not null)
);
create index trash_items_workspace_idx on public.trash_items (workspace_id, deleted_at);
create index trash_items_deleted_at_idx on public.trash_items (deleted_at);
create unique index trash_items_one_per_form on public.trash_items (form_id)
  where kind = 'form';

alter table public.trash_items enable row level security;
-- Admins see the workspace's Trash; editors see what they deleted;
-- viewers see none of it.
create policy "trash: admins, and editors their own" on public.trash_items
  for select to authenticated using (
    public.can_admin_workspace(workspace_id)
    or (public.can_edit_workspace(workspace_id) and deleted_by = (select auth.uid()))
  );
create policy "mfa: second factor when enrolled" on public.trash_items as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
grant select on public.trash_items to authenticated;

create table public.trashed_responses (
  response_id uuid primary key,
  trash_item_id uuid not null references public.trash_items (id) on delete cascade,
  form_id uuid not null references public.forms (id) on delete cascade,
  created_at timestamptz not null,
  -- { response: <row>, tables: { "public.answers": [<rows>], ... } }
  snapshot jsonb not null,
  -- Rows that only lost their link (ON DELETE SET NULL): which to link back.
  relinks jsonb not null default '{}',
  -- Its files, still in storage until it's deleted for good.
  upload_paths text[] not null default '{}'
);
create index trashed_responses_item_idx on public.trashed_responses (trash_item_id);
create index trashed_responses_form_idx on public.trashed_responses (form_id);
alter table public.trashed_responses enable row level security;
-- No policy: only the service role reads it.
create policy "mfa: second factor when enrolled" on public.trashed_responses as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));

-- Moves responses of the item's form into Trash: a snapshot of each
-- response and every row that references it (found from the foreign
-- keys, so tables added later are covered), then the delete.
create function public.trash_responses(p_item uuid, p_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_form uuid;
  v_rel record;
  v_count integer;
begin
  select form_id into v_form from public.trash_items
   where id = p_item and kind = 'responses';
  if v_form is null then
    raise exception 'no such trash item' using errcode = 'P0001';
  end if;

  drop table if exists pg_temp.trash_snap;
  create temporary table trash_snap (
    response_id uuid primary key,
    tables jsonb not null default '{}',
    relinks jsonb not null default '{}'
  ) on commit drop;
  insert into pg_temp.trash_snap (response_id)
  select r.id from public.responses r
   where r.id = any (p_ids) and r.form_id = v_form
  for update;

  for v_rel in
    select c.conrelid::regclass::text as tbl, a.attname::text as col, c.confdeltype as del
      from pg_constraint c
      join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
     where c.contype = 'f' and c.confrelid = 'public.responses'::regclass
  loop
    if v_rel.del = 'c' then
      execute format(
        'update pg_temp.trash_snap s set tables = s.tables || jsonb_build_object(%L, x.rows)
           from (select t.%I as rid, jsonb_agg(to_jsonb(t)) as rows
                   from %s t where t.%I in (select response_id from pg_temp.trash_snap)
                  group by t.%I) x
          where x.rid = s.response_id',
        v_rel.tbl, v_rel.col, v_rel.tbl, v_rel.col, v_rel.col);
    elsif v_rel.del = 'n' then
      execute format(
        'update pg_temp.trash_snap s
            set relinks = s.relinks || jsonb_build_object(%L, jsonb_build_object(''column'', %L, ''ids'', x.ids))
           from (select t.%I as rid, jsonb_agg(t.id) as ids
                   from %s t where t.%I in (select response_id from pg_temp.trash_snap)
                  group by t.%I) x
          where x.rid = s.response_id',
        v_rel.tbl, v_rel.col, v_rel.col, v_rel.tbl, v_rel.col, v_rel.col);
    end if;
  end loop;

  insert into public.trashed_responses
    (response_id, trash_item_id, form_id, created_at, snapshot, relinks, upload_paths)
  select s.response_id, p_item, r.form_id, r.created_at,
         jsonb_build_object('response', to_jsonb(r), 'tables', s.tables),
         s.relinks,
         coalesce((select array_agg(u.storage_path) from public.uploads u
                    where u.response_id = s.response_id), '{}')
    from pg_temp.trash_snap s
    join public.responses r on r.id = s.response_id;

  delete from public.responses where id in (select response_id from pg_temp.trash_snap);
  get diagnostics v_count = row_count;
  update public.trash_items set item_count = item_count + v_count where id = p_item;
  drop table pg_temp.trash_snap;
  return v_count;
end;
$$;

-- Puts rows back into a table from their JSON, leaving out generated
-- columns and keeping identity values.
create function private.restore_rows(p_table regclass, p_rows jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cols text;
  v_identity boolean;
begin
  if p_rows is null or jsonb_array_length(p_rows) = 0 then
    return;
  end if;
  select string_agg(quote_ident(attname), ', ' order by attnum),
         bool_or(attidentity = 'a')
    into v_cols, v_identity
    from pg_attribute
   where attrelid = p_table and attnum > 0 and not attisdropped and attgenerated = '';
  execute format(
    'insert into %s (%s) %s select %s from jsonb_populate_recordset(null::%s, $1)',
    p_table, v_cols, case when v_identity then 'overriding system value' else '' end,
    v_cols, p_table)
  using p_rows;
end;
$$;

-- Puts a Trash item's responses back on their form, as they were. The
-- checks a new response meets (form archived, paused, not open yet) and
-- the monthly count don't apply: they were sent, and counted, already.
create function public.restore_trashed_responses(p_item uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_table text;
  v_row record;
  v_rel record;
  v_count integer;
begin
  perform set_config('haikuform.restoring', 'on', true);
  perform private.restore_rows(
    'public.responses'::regclass,
    (select jsonb_agg(t.snapshot -> 'response' order by t.created_at)
       from public.trashed_responses t where t.trash_item_id = p_item));
  for v_table in
    select distinct jsonb_object_keys(t.snapshot -> 'tables')
      from public.trashed_responses t where t.trash_item_id = p_item
  loop
    perform private.restore_rows(
      v_table::regclass,
      (select jsonb_agg(e)
         from public.trashed_responses t,
              jsonb_array_elements(t.snapshot -> 'tables' -> v_table) e
        where t.trash_item_id = p_item));
  end loop;
  for v_row in
    select response_id, relinks from public.trashed_responses
     where trash_item_id = p_item and relinks <> '{}'
  loop
    for v_rel in select key, value from jsonb_each(v_row.relinks) loop
      execute format('update %s set %I = $1 where id in (select (jsonb_array_elements_text($2))::uuid) and %I is null',
                     v_rel.key::regclass, v_rel.value ->> 'column', v_rel.value ->> 'column')
      using v_row.response_id, v_rel.value -> 'ids';
    end loop;
  end loop;
  delete from public.trashed_responses where trash_item_id = p_item;
  get diagnostics v_count = row_count;
  perform set_config('haikuform.restoring', 'off', true);
  return v_count;
end;
$$;

revoke all on function public.trash_responses(uuid, uuid[]) from public, anon, authenticated;
revoke all on function private.restore_rows(regclass, jsonb) from public, anon, authenticated;
revoke all on function public.restore_trashed_responses(uuid) from public, anon, authenticated;
grant execute on function public.trash_responses(uuid, uuid[]) to service_role;
grant execute on function public.restore_trashed_responses(uuid) to service_role;

-- A restore skips the checks for new responses and isn't counted again.
create or replace function public.count_completed_response()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if current_setting('haikuform.restoring', true) = 'on' then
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
$function$;

create or replace function private.refuse_archived_form_responses()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if current_setting('haikuform.restoring', true) = 'on' then
    return new;
  end if;
  if exists (select 1 from public.forms f
              where f.id = new.form_id and f.archived_at is not null) then
    raise exception 'this form is archived' using errcode = 'P0001';
  end if;
  return new;
end;
$function$;

create or replace function private.refuse_paused_form_responses()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if current_setting('haikuform.restoring', true) = 'on' then
    return new;
  end if;
  if (tg_op = 'INSERT' or (new.status = 'completed' and old.status <> 'completed'))
     and exists (select 1 from public.forms f
                  where f.id = new.form_id and f.staff_paused_at is not null) then
    raise exception 'form_paused' using errcode = 'P0001';
  end if;
  return new;
end;
$function$;

create or replace function private.refuse_unopened_form_responses()
 returns trigger
 language plpgsql
 security definer
 set search_path to ''
as $function$
begin
  if current_setting('haikuform.restoring', true) = 'on' then
    return new;
  end if;
  if not new.is_preview
     and (tg_op = 'INSERT' or (new.status = 'completed' and old.status <> 'completed'))
     and exists (select 1 from public.forms f
                  where f.id = new.form_id and f.opens_at is not null and f.opens_at > now()) then
    raise exception 'form_not_open' using errcode = 'P0001';
  end if;
  return new;
end;
$function$;

-- Whether a trashed response has an answer with this email (data
-- erasure reaches Trash too).
create function private.trashed_response_has_email(p_snapshot jsonb, p_email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select length(btrim(p_email)) >= 3 and exists (
    select 1 from jsonb_array_elements(coalesce(p_snapshot -> 'tables' -> 'public.answers', '[]')) a
     where private.answer_email(a -> 'value') = lower(btrim(p_email)));
$$;

-- Forms deleted in the last 30 days, before Trash had a page, are listed.
insert into public.trash_items (workspace_id, kind, form_id, name, item_count, deleted_at)
select f.workspace_id, 'form', f.id, left(f.title, 300),
       (select count(*) from public.responses r where r.form_id = f.id)::integer,
       f.deleted_at
  from public.forms f
 where f.deleted_at is not null and f.deleted_at > now() - interval '30 days';

-- Data erasure (privacy requests) reaches responses in Trash.
CREATE OR REPLACE FUNCTION public.admin_apply_privacy_erasure(p_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET statement_timeout TO '120s'
AS $function$
declare
  v_staff uuid;
  v_change private.change_requests;
  v_req private.privacy_requests;
  v_ids uuid[];
  v_files integer;
  v_trashed integer;
  v_hooks integer;
  v_profiles integer;
  v_bookings integer;
  v_per_ws jsonb;
  v_evidence jsonb;
  v_ws record;
  v_other record;
  v_closed integer := 0;
begin
  v_staff := private.check_staff('privacy.manage', true);
  if v_staff is null then return private.denial(); end if;
  select * into v_change from private.change_requests where id = p_request_id;
  if not found or v_change.action <> 'privacy.erase' then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  select * into v_req from private.privacy_requests where id = v_change.target_id::uuid for update;
  if not found or v_req.status <> 'open' or v_req.type <> 'erasure'
     or v_change.payload ->> 'email' is distinct from v_req.requester_email then
    return jsonb_build_object('ok', false, 'code', 'invalid', 'why', 'request does not match');
  end if;
  if v_req.identity_verified_at is null then
    return jsonb_build_object('ok', false, 'code', 'not_verified');
  end if;
  if private.consume_approval(p_request_id, v_change.action, v_change.target_id, v_change.payload)
     is null then
    perform private.log_admin_action(
      v_staff, 'privacy.erase', 'denied', 'no approved request', 'privacy_request',
      v_req.id::text, null, p_request_id, '{}'::jsonb);
    return jsonb_build_object('ok', false, 'code', 'approval_required');
  end if;

  select coalesce(array_agg(distinct p.response_id), '{}') into v_ids
    from private.person_responses(v_req.requester_email) p;
  select coalesce(jsonb_object_agg(s.workspace_id, s.n), '{}'::jsonb) into v_per_ws
    from (select f.workspace_id, count(*) as n
            from public.responses r join public.forms f on f.id = r.form_id
           where r.id = any (v_ids)
           group by f.workspace_id) s;

  insert into private.storage_deletions (bucket, path, reason)
  select 'response-uploads', u.storage_path, 'privacy:' || v_req.id
    from public.uploads u where u.response_id = any (v_ids);
  get diagnostics v_files = row_count;

  -- Webhook payloads carry the answers and outlive the response.
  delete from public.webhook_deliveries where response_id = any (v_ids);
  get diagnostics v_hooks = row_count;

  -- Answers remembered for the person's browser ("ask once").
  delete from public.visitor_profiles v
   using (select distinct f.workspace_id, r.visitor_id
            from public.responses r join public.forms f on f.id = r.form_id
           where r.id = any (v_ids) and r.visitor_id is not null) e
   where v.workspace_id = e.workspace_id and v.visitor_id = e.visitor_id;
  get diagnostics v_profiles = row_count;

  -- Bookings keep the slot (calendars depend on it), not the person.
  update public.bookings
     set attendee_name = null, attendee_email = null, attendee_time_zone = null
   where lower(attendee_email) = v_req.requester_email or response_id = any (v_ids);
  get diagnostics v_bookings = row_count;

  -- Answers, follow-ups, uploads' rows, payments and the rest go with
  -- the response (foreign keys cascade).
  delete from public.responses where id = any (v_ids);

  -- Responses in Trash (P1 spec 11) go too, for good, with their files.
  insert into private.storage_deletions (bucket, path, reason)
  select 'response-uploads', p.path, 'privacy:' || v_req.id
    from public.trashed_responses t, unnest(t.upload_paths) as p(path)
   where private.trashed_response_has_email(t.snapshot, v_req.requester_email);
  delete from public.trashed_responses t
   where private.trashed_response_has_email(t.snapshot, v_req.requester_email);
  get diagnostics v_trashed = row_count;

  -- Each workspace sees it in its own audit log.
  for v_ws in select key::uuid as id, value::int as n from jsonb_each_text(v_per_ws) loop
    insert into public.audit_logs (workspace_id, actor_id, action, target_type, target_id,
                                   metadata, reason, outcome)
    values (v_ws.id, null, 'support.privacy_erased', 'privacy_request', v_req.id::text,
            jsonb_build_object('by', 'Haikuform support', 'responses', v_ws.n),
            'A person asked Haikuform to erase their data', 'succeeded');
  end loop;

  -- The person's other open requests (a copy, a correction) have nothing
  -- left to act on: closed with the erasure, each logged.
  for v_other in
    update private.privacy_requests
       set status = 'completed', completed_at = now(), handled_by = v_staff,
           outcome_note = 'Closed with their erasure (request ' || v_req.id::text
                          || '): their responses were erased, so nothing is left to give or correct.'
     where requester_email = v_req.requester_email and status = 'open' and id <> v_req.id
    returning id
  loop
    v_closed := v_closed + 1;
    perform private.log_admin_action(
      v_staff, 'privacy.completed', 'succeeded', 'closed with the erasure', 'privacy_request',
      v_other.id::text, null, p_request_id, jsonb_build_object('erasure', v_req.id));
  end loop;

  v_evidence := jsonb_build_object(
    'erased_at', now(),
    'responses', cardinality(v_ids),
    'responses_in_trash', v_trashed,
    'workspaces', v_per_ws,
    'files_queued', v_files,
    'webhook_payloads', v_hooks,
    'remembered_answers', v_profiles,
    'bookings_anonymised', v_bookings,
    'other_requests_closed', v_closed,
    'approval_id', p_request_id,
    'backups', 'Copies in database backups remain until the backups expire.');
  update private.privacy_requests
     set status = 'completed', completed_at = now(), handled_by = v_staff, evidence = v_evidence
   where id = v_req.id;
  perform private.log_admin_action(
    v_staff, 'privacy.erase', 'succeeded', v_change.reason, 'privacy_request', v_req.id::text,
    null, p_request_id, v_evidence - 'backups');
  return jsonb_build_object('ok', true, 'evidence', v_evidence);
end;
$function$;

-- The API can delete responses (to Trash, or for good) with its own scope.
alter table public.api_keys drop constraint if exists api_keys_scopes_check;
alter table public.api_keys add constraint api_keys_scopes_check
  check (scopes <@ array['forms:read', 'forms:write', 'responses:read', 'responses:write',
                         'hooks:write', 'agency:read']::text[]);

