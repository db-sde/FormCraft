-- P1 spec 12, part A: the shared brand kit.
--
-- * media_files: a workspace's picture library (logos, favicons,
--   backgrounds, pictures) in the theme-assets bucket. Only agencies
--   and their clients use it; other plans keep today's per-form files.
-- * brand_items: what an agency's own workspace shares with its client
--   workspaces (a file, a brand theme or a template), with a scope:
--   every client workspace, chosen ones (brand_item_shares), or none.
-- * Templates spec 1 shared "for all my clients" (visibility 'clients')
--   become brand items shared with all; there is one place for shared
--   things, not two.
-- * Storage: library files count toward the workspace's (and the
--   agency's pooled) storage, once each, however many clients use one.
-- * forms.workspace_template_id remembers the template a form started
--   from, for "18 uses".
--
-- Clients read shared items through row-level security; every write
-- goes through the server (service role) after it checks the person.

-- ---------------------------------------------------------------------
-- 1. The picture library
-- ---------------------------------------------------------------------
create table public.media_files (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 80),
  kind text not null default 'picture'
    check (kind in ('logo', 'favicon', 'background', 'picture')),
  -- theme-assets object key: "<workspace>/library/<uuid>.<ext>" or a
  -- builder upload "<workspace>/<form>/<uuid>.<ext>".
  storage_path text not null unique
    check (storage_path ~ '^[0-9a-f-]{36}/[0-9a-z-]{7,36}/[0-9a-f-]{36}\.(png|jpg|webp|gif)$'),
  url text not null check (url ~ '^https?://' and length(url) <= 2000),
  mime_type text not null
    check (mime_type in ('image/png', 'image/jpeg', 'image/webp', 'image/gif')),
  size_bytes bigint not null check (size_bytes between 0 and 5242880),
  width integer check (width is null or width between 1 and 20000),
  height integer check (height is null or height between 1 and 20000),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index media_files_workspace_idx on public.media_files (workspace_id, created_at desc);
create index media_files_url_idx on public.media_files (url);
alter table public.media_files enable row level security;

-- ---------------------------------------------------------------------
-- 2. Brand items and who they're shared with
-- ---------------------------------------------------------------------
create table public.brand_items (
  id uuid primary key default gen_random_uuid(),
  -- The agency's own workspace (spec: "agency_id").
  agency_id uuid not null references public.workspaces (id) on delete cascade,
  kind text not null check (kind in ('file', 'theme', 'template')),
  ref_id uuid not null,
  share_scope text not null default 'all' check (share_scope in ('all', 'chosen', 'none')),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (kind, ref_id)
);
create index brand_items_agency_idx on public.brand_items (agency_id, created_at desc);
alter table public.brand_items enable row level security;

create table public.brand_item_shares (
  brand_item_id uuid not null references public.brand_items (id) on delete cascade,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  primary key (brand_item_id, workspace_id)
);
create index brand_item_shares_workspace_idx on public.brand_item_shares (workspace_id);
alter table public.brand_item_shares enable row level security;

-- Only an agency's own workspace has a brand kit, and an item names a
-- row of that workspace.
create function private.brand_items_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (select 1 from public.workspaces
                  where id = new.agency_id and kind = 'agency_home') then
    raise exception 'Only an agency''s own workspace has a brand kit.' using errcode = 'P0001';
  end if;
  if not (
    (new.kind = 'file' and exists (select 1 from public.media_files
                                    where id = new.ref_id and workspace_id = new.agency_id))
    or (new.kind = 'theme' and exists (select 1 from public.brand_themes
                                        where id = new.ref_id and workspace_id = new.agency_id))
    or (new.kind = 'template' and exists (select 1 from public.workspace_templates
                                           where id = new.ref_id and workspace_id = new.agency_id
                                             and visibility <> 'private'))
  ) then
    raise exception 'That item isn''t in the agency''s workspace.' using errcode = 'P0001';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
create trigger brand_items_guard before insert or update of agency_id, kind, ref_id, share_scope
  on public.brand_items for each row execute function private.brand_items_guard();

-- A share names one of the agency's own client workspaces.
create function private.brand_item_shares_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.brand_items b
      join public.agencies a on a.home_workspace_id = b.agency_id
      join public.workspaces w on w.agency_id = a.id and w.kind = 'client'
     where b.id = new.brand_item_id and w.id = new.workspace_id) then
    raise exception 'Share with the agency''s own client workspaces only.' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger brand_item_shares_guard before insert or update on public.brand_item_shares
  for each row execute function private.brand_item_shares_guard();

-- The row an item names goes, so does the item.
create function private.brand_items_drop_ref()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.brand_items
   where ref_id = old.id
     and kind = case tg_table_name
                  when 'media_files' then 'file'
                  when 'brand_themes' then 'theme'
                  else 'template' end;
  return old;
end;
$$;
create trigger media_files_drop_brand_item after delete on public.media_files
  for each row execute function private.brand_items_drop_ref();
create trigger brand_themes_drop_brand_item after delete on public.brand_themes
  for each row execute function private.brand_items_drop_ref();
create trigger workspace_templates_drop_brand_item after delete on public.workspace_templates
  for each row execute function private.brand_items_drop_ref();

-- A private template can't stay shared.
create function private.workspace_templates_unshare_private()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.visibility = 'private' then
    delete from public.brand_items where kind = 'template' and ref_id = new.id;
  end if;
  return new;
end;
$$;
create trigger workspace_templates_unshare_private after update of visibility
  on public.workspace_templates
  for each row execute function private.workspace_templates_unshare_private();

-- New pictures and themes in an agency's own workspace join its brand
-- kit, shared with every client workspace (the spec's default).
-- Templates join when they're shared from the brand kit or the template
-- card. Pictures uploaded in the builder (a form's folder, not the
-- library) stay out of it.
create function private.brand_items_auto_add()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind text := 'theme';
begin
  if not exists (select 1 from public.workspaces
                  where id = new.workspace_id and kind = 'agency_home') then
    return new;
  end if;
  -- (A record's fields are read only for the table that has them.)
  if tg_table_name = 'media_files' then
    if to_jsonb(new) ->> 'storage_path' not like '%/library/%' then
      return new;
    end if;
    v_kind := 'file';
  end if;
  insert into public.brand_items (agency_id, kind, ref_id, share_scope, created_by)
  values (new.workspace_id, v_kind, new.id, 'all', new.created_by)
  on conflict (kind, ref_id) do nothing;
  return new;
end;
$$;
create trigger media_files_brand_item after insert on public.media_files
  for each row execute function private.brand_items_auto_add();
create trigger brand_themes_brand_item after insert on public.brand_themes
  for each row execute function private.brand_items_auto_add();

-- ---------------------------------------------------------------------
-- 3. Who sees a brand item
-- ---------------------------------------------------------------------
/** Whether a brand item shows in a workspace: always in the agency's
 * own; in a live client workspace of that agency when shared with all,
 * or with it by name. */
create function private.brand_item_visible_in(p_item uuid, p_workspace uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.brand_items b
     where b.id = p_item
       and (b.agency_id = p_workspace
            or (b.share_scope <> 'none'
                and exists (
                  select 1 from public.workspaces w
                    join public.agencies a on a.id = w.agency_id and a.status = 'active'
                   where w.id = p_workspace and w.kind = 'client' and w.archived_at is null
                     and a.home_workspace_id = b.agency_id)
                and (b.share_scope = 'all'
                     or exists (select 1 from public.brand_item_shares s
                                 where s.brand_item_id = b.id and s.workspace_id = p_workspace)))));
$$;
revoke all on function private.brand_item_visible_in(uuid, uuid) from public, anon, authenticated;

/** Whether the signed-in person may see a brand item: it shows in one
 * of their workspaces. */
create function public.can_see_brand_item(p_item uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.workspace_members m
     where m.user_id = (select auth.uid())
       and private.brand_item_visible_in(p_item, m.workspace_id));
$$;
revoke all on function public.can_see_brand_item(uuid) from public, anon;
grant execute on function public.can_see_brand_item(uuid) to authenticated;

/** The shared item for a row, if any (for row-level security). */
create function public.brand_item_for(p_kind text, p_ref uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from public.brand_items where kind = p_kind and ref_id = p_ref;
$$;
revoke all on function public.brand_item_for(text, uuid) from public, anon;
grant execute on function public.brand_item_for(text, uuid) to authenticated;

/** Every brand item showing in a workspace, with its agency's name (for
 * the Shared badge). Members of the workspace (and the server) only. */
create function public.brand_items_in(p_workspace uuid)
returns table (id uuid, kind text, ref_id uuid, share_scope text, agency_id uuid,
               agency_name text, own boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select b.id, b.kind, b.ref_id, b.share_scope, b.agency_id, a.name, b.agency_id = p_workspace
    from public.brand_items b
    join public.agencies a on a.home_workspace_id = b.agency_id
   where (auth.role() = 'service_role' or public.is_workspace_member(p_workspace))
     and private.brand_item_visible_in(b.id, p_workspace)
   order by b.created_at desc;
$$;
revoke all on function public.brand_items_in(uuid) from public, anon;
grant execute on function public.brand_items_in(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 4. Row-level security
-- ---------------------------------------------------------------------
create policy "media_files: members read their own" on public.media_files
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "media_files: shared ones are read where shared" on public.media_files
  for select to authenticated
  using (public.can_see_brand_item(public.brand_item_for('file', id)));
create policy "mfa: second factor when enrolled" on public.media_files as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
revoke all on public.media_files from anon, authenticated;
grant select on public.media_files to authenticated;
grant all on public.media_files to service_role;

create policy "brand_items: the agency's team and where shared" on public.brand_items
  for select to authenticated
  using (public.is_workspace_member(agency_id) or public.can_see_brand_item(id));
create policy "mfa: second factor when enrolled" on public.brand_items as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
revoke all on public.brand_items from anon, authenticated;
grant select on public.brand_items to authenticated;
grant all on public.brand_items to service_role;

create policy "brand_item_shares: the agency's team" on public.brand_item_shares
  for select to authenticated
  using (exists (select 1 from public.brand_items b
                  where b.id = brand_item_id and public.is_workspace_member(b.agency_id)));
create policy "mfa: second factor when enrolled" on public.brand_item_shares as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
revoke all on public.brand_item_shares from anon, authenticated;
grant select on public.brand_item_shares to authenticated;
grant all on public.brand_item_shares to service_role;

create policy "brand_themes: shared ones are read where shared" on public.brand_themes
  for select to authenticated
  using (public.can_see_brand_item(public.brand_item_for('theme', id)));

-- ---------------------------------------------------------------------
-- 5. Templates: from visibility 'clients' to the brand kit
-- ---------------------------------------------------------------------
insert into public.brand_items (agency_id, kind, ref_id, share_scope, created_by)
select t.workspace_id, 'template', t.id, 'all', t.created_by
  from public.workspace_templates t
  join public.workspaces w on w.id = t.workspace_id and w.kind = 'agency_home'
 where t.visibility = 'clients'
on conflict (kind, ref_id) do nothing;
update public.workspace_templates set visibility = 'workspace' where visibility = 'clients';

drop policy "workspace_templates: an agency's clients read its shared ones"
  on public.workspace_templates;
drop policy "workspace_templates: members read shared, creators their own"
  on public.workspace_templates;
create policy "workspace_templates: members read shared, creators their own"
  on public.workspace_templates for select to authenticated
  using (
    public.is_workspace_member(workspace_id)
    and (visibility = 'workspace' or created_by = (select auth.uid()))
  );
create policy "workspace_templates: shared ones are read where shared"
  on public.workspace_templates for select to authenticated
  using (visibility = 'workspace'
         and public.can_see_brand_item(public.brand_item_for('template', id)));
drop trigger workspace_templates_clients_guard on public.workspace_templates;
drop function private.workspace_templates_clients_guard();
drop function public.reads_agency_templates(uuid);
alter table public.workspace_templates drop constraint workspace_templates_visibility_check;
alter table public.workspace_templates add constraint workspace_templates_visibility_check
  check (visibility in ('private', 'workspace'));

-- Existing themes in agencies' own workspaces join the kit, but stay
-- there until shared: nothing is shown to clients without being asked.
insert into public.brand_items (agency_id, kind, ref_id, share_scope, created_by)
select t.workspace_id, 'theme', t.id, 'none', t.created_by
  from public.brand_themes t
  join public.workspaces w on w.id = t.workspace_id and w.kind = 'agency_home'
on conflict (kind, ref_id) do nothing;

-- ---------------------------------------------------------------------
-- 6. Which template a form started from ("18 uses")
-- ---------------------------------------------------------------------
alter table public.forms
  add column workspace_template_id uuid references public.workspace_templates (id) on delete set null;
create index forms_workspace_template_idx on public.forms (workspace_template_id)
  where workspace_template_id is not null;

-- ---------------------------------------------------------------------
-- 7. Storage: library files count, once each
-- ---------------------------------------------------------------------
create or replace function public.workspace_storage_bytes(p_workspace_id uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
set statement_timeout = '10s'
as $$
  select (select coalesce(sum(u.size_bytes), 0)
            from public.uploads u
            join public.responses r on r.id = u.response_id
            join public.forms f on f.id = r.form_id
           where f.workspace_id = p_workspace_id
             and u.status <> 'deleted')::bigint
       + (select coalesce(sum(m.size_bytes), 0)
            from public.media_files m where m.workspace_id = p_workspace_id)::bigint;
$$;

create or replace function public.pooled_storage_bytes(p_workspace_id uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
set statement_timeout = '10s'
as $$
  with pool as (
    select p_workspace_id as id where private.usage_pool_agency(p_workspace_id) is null
    union all
    select w.id from public.workspaces w
     where w.agency_id = private.usage_pool_agency(p_workspace_id))
  select (select coalesce(sum(u.size_bytes), 0)
            from public.uploads u
            join public.responses r on r.id = u.response_id
            join public.forms f on f.id = r.form_id
           where u.status <> 'deleted' and f.workspace_id in (select id from pool))::bigint
       + (select coalesce(sum(m.size_bytes), 0)
            from public.media_files m where m.workspace_id in (select id from pool))::bigint;
$$;

-- ---------------------------------------------------------------------
-- 8. Where items are used, and replacing a file everywhere
-- ---------------------------------------------------------------------
/** The agency's own workspace and its clients. */
create function private.agency_workspace_ids(p_home uuid)
returns setof uuid
language sql
stable
security definer
set search_path = ''
as $$
  select p_home
  union
  select w.id from public.workspaces w
    join public.agencies a on a.id = w.agency_id
   where a.home_workspace_id = p_home;
$$;
revoke all on function private.agency_workspace_ids(uuid) from public, anon, authenticated;

/** For each of the agency's brand items: how many forms (not in the
 * trash) use it, and in which workspaces. A file is used when a form's
 * draft names its address; a theme when a draft's theme came from it;
 * a template when a form was started from it. The agency's team (and
 * the server) only. */
create function public.brand_kit_usage(p_home uuid)
returns table (item_id uuid, form_count integer, workspace_names text[])
language sql
stable
security definer
set search_path = ''
set statement_timeout = '15s'
as $$
  with drafts as (
    select f.id as form_id, f.workspace_id, f.workspace_template_id, v.schema::text as body,
           v.schema -> 'theme' ->> 'brandThemeId' as theme_id
      from public.forms f
      join public.form_versions v on v.form_id = f.id and v.status = 'draft'
     where (auth.role() = 'service_role' or public.is_workspace_member(p_home))
       and f.workspace_id in (select private.agency_workspace_ids(p_home))
       and f.deleted_at is null),
  uses as (
    select b.id as item_id, d.form_id, d.workspace_id
      from public.brand_items b
      left join public.media_files m on b.kind = 'file' and m.id = b.ref_id
      join drafts d on (b.kind = 'file' and strpos(d.body, m.url) > 0)
                    or (b.kind = 'theme' and d.theme_id = b.ref_id::text)
                    or (b.kind = 'template' and d.workspace_template_id = b.ref_id)
     where b.agency_id = p_home)
  select u.item_id, count(distinct u.form_id)::integer,
         array_agg(distinct w.name order by w.name)
    from uses u join public.workspaces w on w.id = u.workspace_id
   group by u.item_id;
$$;
revoke all on function public.brand_kit_usage(uuid) from public, anon;
grant execute on function public.brand_kit_usage(uuid) to authenticated, service_role;

/** The forms in the agency whose draft names a file's address, with
 * their draft and live schemas (so the server can tell which have no
 * other unpublished changes). */
create function public.brand_forms_using(p_home uuid, p_url text)
returns table (form_id uuid, workspace_id uuid, workspace_name text, title text,
               draft jsonb, published jsonb)
language sql
stable
security definer
set search_path = ''
set statement_timeout = '15s'
as $$
  select f.id, f.workspace_id, w.name, f.title, d.schema,
         (select p.schema from public.form_versions p
           where p.form_id = f.id and p.status = 'published' limit 1)
    from public.forms f
    join public.workspaces w on w.id = f.workspace_id
    join public.form_versions d on d.form_id = f.id and d.status = 'draft'
   where f.workspace_id in (select private.agency_workspace_ids(p_home))
     and f.deleted_at is null
     and length(p_url) > 20
     and strpos(d.schema::text, p_url) > 0;
$$;
revoke all on function public.brand_forms_using(uuid, text) from public, anon, authenticated;
grant execute on function public.brand_forms_using(uuid, text) to service_role;

/** Swaps one file address for another in the agency's drafts, brand
 * themes and templates (published versions never change: each form
 * takes the new file on its next publish). Returns the drafts changed. */
create function public.brand_replace_url(p_home uuid, p_old text, p_new text)
returns integer
language plpgsql
security definer
set search_path = ''
set statement_timeout = '30s'
as $$
declare
  v_count integer;
begin
  if length(p_old) <= 20 or p_new !~ '^https?://' or strpos(p_new, '"') > 0
     or strpos(p_old, '"') > 0 or strpos(p_new, '\') > 0 then
    raise exception 'Not a file address.' using errcode = 'P0001';
  end if;
  update public.form_versions v
     set schema = replace(v.schema::text, p_old, p_new)::jsonb
    from public.forms f
   where f.id = v.form_id and v.status = 'draft'
     and f.workspace_id in (select private.agency_workspace_ids(p_home))
     and strpos(v.schema::text, p_old) > 0;
  get diagnostics v_count = row_count;
  update public.brand_themes
     set theme = replace(theme::text, p_old, p_new)::jsonb, updated_at = now()
   where workspace_id in (select private.agency_workspace_ids(p_home))
     and strpos(theme::text, p_old) > 0;
  update public.workspace_templates
     set schema = replace(schema::text, p_old, p_new)::jsonb, updated_at = now()
   where workspace_id in (select private.agency_workspace_ids(p_home))
     and strpos(schema::text, p_old) > 0;
  return v_count;
end;
$$;
revoke all on function public.brand_replace_url(uuid, text, text) from public, anon, authenticated;
grant execute on function public.brand_replace_url(uuid, text, text) to service_role;

-- The Clients page meters: library files count in the workspace that holds them.
CREATE OR REPLACE FUNCTION public.agency_usage(p_agency_id uuid)
 RETURNS TABLE(workspace_id uuid, name text, kind text, archived_at timestamp with time zone, forms integer, responses bigint, emails bigint, ai_credits bigint, address_lookups bigint, storage_bytes bigint, custom_domain text, last_activity timestamp with time zone, handover_pending boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
 SET statement_timeout TO '15s'
AS $function$
  with ws as (
    select w.* from public.workspaces w where w.agency_id = p_agency_id
  ), counters as (
    select u.workspace_id,
           sum(u.value) filter (where u.metric = 'completed_responses') as responses,
           sum(u.value) filter (where u.metric = 'emails') as emails,
           sum(u.value) filter (where u.metric = 'ai_credits') as ai_credits,
           sum(u.value) filter (where u.metric = 'address_lookups') as address_lookups
      from public.usage_counters u
     where u.workspace_id in (select id from ws)
       and u.period_start = date_trunc('month', now() at time zone 'utc')::date
     group by u.workspace_id
  ), files as (
    select f.workspace_id, sum(up.size_bytes)::bigint as bytes
      from public.uploads up
      join public.responses r on r.id = up.response_id
      join public.forms f on f.id = r.form_id
     where f.workspace_id in (select id from ws) and up.status <> 'deleted'
     group by f.workspace_id
     union all
    select m.workspace_id, sum(m.size_bytes)::bigint
      from public.media_files m
     where m.workspace_id in (select id from ws)
     group by m.workspace_id
  ), file_totals as (
    select files.workspace_id, sum(files.bytes)::bigint as bytes from files group by files.workspace_id
  )
  select ws.id, ws.name, ws.kind, ws.archived_at,
         (select count(*)::integer from public.forms f
           where f.workspace_id = ws.id and f.deleted_at is null and f.archived_at is null),
         coalesce(c.responses, 0), coalesce(c.emails, 0), coalesce(c.ai_credits, 0),
         coalesce(c.address_lookups, 0), coalesce(fl.bytes, 0),
         (select d.hostname from public.custom_domains d
           where d.workspace_id = ws.id and d.status = 'verified'
           order by d.verified_at limit 1),
         greatest(ws.updated_at,
                  (select max(f.updated_at) from public.forms f where f.workspace_id = ws.id),
                  (select max(r.created_at) from public.responses r
                     join public.forms f on f.id = r.form_id where f.workspace_id = ws.id)),
         exists (select 1 from public.workspace_handovers h
                  where h.workspace_id = ws.id and h.status = 'pending' and h.expires_at > now())
    from ws
    left join counters c on c.workspace_id = ws.id
    left join file_totals fl on fl.workspace_id = ws.id
   order by ws.kind <> 'agency_home', lower(ws.name);
$function$;
