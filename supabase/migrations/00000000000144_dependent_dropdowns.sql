-- P3 spec 57: dependent dropdowns.
--
-- 1. choice_lists: a workspace's own lists (pasted or a CSV) and lists
--    read from a Google Sheet, shared by every form in the workspace.
-- 2. choice_list_items: the choices, one row per item, found by the
--    values above them (`parent_path`).
-- 3. Saving a list replaces its items in one transaction.
-- 4. Which forms use each list ("Used by 3 forms").
-- 5. Places: countries, states or regions, and cities from GeoNames
--    (CC BY 4.0), read-only for everyone, loaded by the app.
-- 6. Every 3 months: reload the place data (pg_cron).
--
-- A question stores `dependent: {source, listId?, level, parentQuestionId,
-- places?}` in the form definition. Answers keep their value and label,
-- so a list edited later never changes a saved response.

-- ---------------------------------------------------------------------
-- 1. Lists
-- ---------------------------------------------------------------------
create table public.choice_lists (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 80),
  levels text[] not null check (
    array_length(levels, 1) between 2 and 4
    and array_position(levels, null) is null
  ),
  source text not null check (source in ('own', 'sheet')),
  -- A list copied with a moved form or a template: the list it came from
  -- (the first one), so the form's saved `listId` still finds it here.
  copied_from uuid,
  item_count integer not null default 0 check (item_count between 0 and 50000),
  -- Sheet lists (P2 spec 11's connection, reader and refresh).
  connection_id uuid references public.connector_connections (id) on delete set null,
  -- {spreadsheetId, sheetTitle}
  locator jsonb check (locator is null or jsonb_typeof(locator) = 'object'),
  -- {levels: [{label, value?}], ...}: the column for each level.
  columns jsonb check (columns is null or jsonb_typeof(columns) = 'object'),
  refreshed_at timestamptz,
  next_refresh_at timestamptz,
  last_error text check (last_error is null or char_length(last_error) <= 500),
  failing_since timestamptz,
  -- Copied to another workspace: off until the owner confirms the sheet.
  paused boolean not null default false,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (source = 'own' or locator is not null)
);

create index choice_lists_workspace_idx on public.choice_lists (workspace_id, name);
create index choice_lists_copied_from_idx on public.choice_lists (workspace_id, copied_from)
  where copied_from is not null;
create index choice_lists_due_idx on public.choice_lists (next_refresh_at)
  where source = 'sheet' and not paused;

-- Up to 200 lists in a workspace.
create function private.choice_lists_cap()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtext('choice_lists:' || new.workspace_id::text));
  if (select count(*) from public.choice_lists where workspace_id = new.workspace_id) >= 200 then
    raise exception 'list_limit' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger choice_lists_cap
  before insert on public.choice_lists
  for each row execute function private.choice_lists_cap();

-- ---------------------------------------------------------------------
-- 2. Items
-- ---------------------------------------------------------------------
create table public.choice_list_items (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  list_id uuid not null references public.choice_lists (id) on delete cascade,
  -- 1 = the top level.
  level smallint not null check (level between 1 and 4),
  -- The values of the items above it, top first ('{}' on level 1).
  parent_path text[] not null check (cardinality(parent_path) = level - 1),
  value text not null check (char_length(value) between 1 and 200),
  label text not null check (char_length(label) between 1 and 200),
  position integer not null
);

create unique index choice_list_items_path_idx
  on public.choice_list_items (list_id, parent_path, value);
create index choice_list_items_children_idx
  on public.choice_list_items (list_id, parent_path, position);

-- ---------------------------------------------------------------------
-- Access: members read; changes go through the server, which checks the
-- editor role, the plan (sheet lists) and the rate limit first.
-- ---------------------------------------------------------------------
alter table public.choice_lists enable row level security;
alter table public.choice_list_items enable row level security;

create policy "mfa: second factor when enrolled" on public.choice_lists as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.choice_list_items as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
-- Members read (the Lists page, the builder); every write goes through
-- the service role after an editor check.
grant select on public.choice_lists, public.choice_list_items to authenticated;

create policy "choice_lists: members read" on public.choice_lists
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "choice_list_items: members read" on public.choice_list_items
  for select to authenticated using (public.is_workspace_member(workspace_id));

-- ---------------------------------------------------------------------
-- 3. Saving a list's items: delete and insert in one transaction.
--    p_items: [{level, parent_path, value, label, position}], already
--    checked by the app (limits, duplicates, levels).
-- ---------------------------------------------------------------------
create function public.replace_choice_list_items(p_list_id uuid, p_items jsonb)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_workspace uuid;
  v_count integer;
begin
  if jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'bad_items' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 50000 then
    raise exception 'too_many_items' using errcode = '22023';
  end if;
  select workspace_id into v_workspace
    from public.choice_lists where id = p_list_id for update;
  if v_workspace is null then
    raise exception 'list_not_found' using errcode = 'P0002';
  end if;

  delete from public.choice_list_items where list_id = p_list_id;
  insert into public.choice_list_items (workspace_id, list_id, level, parent_path, value, label, position)
  select v_workspace, p_list_id, x.level, x.parent_path, x.value, x.label, x.position
  from jsonb_to_recordset(p_items)
    as x(level smallint, parent_path text[], value text, label text, position integer);
  get diagnostics v_count = row_count;

  update public.choice_lists
    set item_count = v_count, updated_at = now()
    where id = p_list_id;
  return v_count;
end;
$$;

revoke all on function public.replace_choice_list_items(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.replace_choice_list_items(uuid, jsonb) to service_role;

-- ---------------------------------------------------------------------
-- 4. "Used by 3 forms": forms whose draft or live version picks a list
--    (by its id, or the id it was copied from).
-- ---------------------------------------------------------------------
create function public.choice_list_usage(p_workspace_id uuid)
returns table (list_id uuid, forms integer)
language sql
stable
security invoker
set search_path = ''
as $$
  with refs as (
    select distinct f.id as form_id, ref #>> '{}' as ref
    from public.forms f
    join public.form_versions v on v.form_id = f.id
      and v.status in ('draft', 'published')
    cross join lateral jsonb_path_query(
      v.schema, '$.questions[*].settings.dependent.listId'
    ) as ref
    where f.workspace_id = p_workspace_id
      and f.deleted_at is null
  )
  select l.id, count(distinct r.form_id)::integer
  from public.choice_lists l
  join refs r on r.ref = l.id::text or r.ref = l.copied_from::text
  where l.workspace_id = p_workspace_id
  group by l.id;
$$;

revoke all on function public.choice_list_usage(uuid) from public, anon;
grant execute on function public.choice_list_usage(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 5. Places (GeoNames, CC BY 4.0): shared, read-only, no workspace.
--    `loaded_at` marks the load that last saw a row; a reload removes
--    the rows it didn't see. Saved answers keep their labels.
-- ---------------------------------------------------------------------
create table public.geo_countries (
  iso2 text primary key check (iso2 ~ '^[A-Z]{2}$'),
  name text not null,
  geoname_id integer,
  loaded_at timestamptz not null default now()
);

-- `code` is GeoNames' admin1 code with its country: "IN.16". A country's
-- places with no region of their own share "{iso2}.00".
create table public.geo_admin1 (
  code text primary key check (code ~ '^[A-Z]{2}\.[A-Za-z0-9]{1,20}$'),
  country_iso2 text not null,
  name text not null,
  geoname_id integer,
  loaded_at timestamptz not null default now()
);

create index geo_admin1_country_idx on public.geo_admin1 (country_iso2, name);

create table public.geo_cities (
  geoname_id integer primary key,
  country_iso2 text not null,
  admin1_code text not null,
  name text not null,
  ascii_name text not null,
  population integer not null default 0,
  -- PPLC (capital) and PPLA (a region's seat) always count, whatever
  -- the size the form asks for.
  feature_code text not null default '',
  loaded_at timestamptz not null default now()
);

create index geo_cities_admin1_idx on public.geo_cities (admin1_code, population desc);

alter table public.geo_countries enable row level security;
alter table public.geo_admin1 enable row level security;
alter table public.geo_cities enable row level security;

create policy "geo_countries: everyone reads" on public.geo_countries
  for select to anon, authenticated using (true);
create policy "geo_admin1: everyone reads" on public.geo_admin1
  for select to anon, authenticated using (true);
create policy "geo_cities: everyone reads" on public.geo_cities
  for select to anon, authenticated using (true);
grant select on public.geo_countries, public.geo_admin1, public.geo_cities
  to anon, authenticated;
-- Signed-in sessions follow the workspace 2FA rule like every table.
create policy "mfa: second factor when enrolled" on public.geo_countries as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.geo_admin1 as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.geo_cities as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));

-- ---------------------------------------------------------------------
-- 6. Every 3 months (1 January, April, July, October): reload the place
--    data from GeoNames (/api/cron/places).
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    perform cron.schedule('haikuform-places-reload', '30 3 1 1,4,7,10 *',
      $j$select public.call_cron_endpoint('/api/cron/places')$j$);
  end if;
end;
$$;
