-- P1 spec 12, part B: moving a form to another of the agency's
-- workspaces.
--
-- The form keeps its id, slug and versions, so its Haikuform link, embeds
-- (which use the slug), builder and API addresses keep working.
-- Responses have no workspace of their own (they follow their form), so
-- they move with it in the same transaction whatever their number, and
-- so do their files (storage access follows the form) and fingerprints.
-- What belongs to the old workspace is turned off: integrations and
-- payments (the server names each one in the form's reconnect note);
-- webhooks move, paused. The old workspace's custom domains redirect
-- the form's path for 12 months (form_redirects).
--
-- "Leave the responses behind": the finished responses, the versions
-- they were given and their payments, orders, bookings and logs go to a
-- new archived form in the old workspace, "Name (moved 10 Dec)".
-- Unfinished responses on the live version stay with the form, so a
-- person filling it in finishes in the new workspace.

-- ---------------------------------------------------------------------
-- 1. Where a moved form came from (for its note)
-- ---------------------------------------------------------------------
-- { "workspace_name": text, "moved_at": timestamptz,
--   "payment_config": jsonb (payments waiting to be turned back on) }
alter table public.forms
  add column moved_from jsonb
    check (moved_from is null or jsonb_typeof(moved_from) = 'object');

-- ---------------------------------------------------------------------
-- 2. Old custom-domain paths, redirected (308) for 12 months
-- ---------------------------------------------------------------------
create table public.form_redirects (
  from_host text not null check (from_host ~ '^[a-z0-9.-]{1,253}$'),
  from_path text not null check (from_path ~ '^/[a-z0-9][a-z0-9-]{0,80}$'),
  to_url text not null check (to_url ~ '^https?://[^\s"<>]+$' and length(to_url) <= 400),
  form_id uuid not null references public.forms (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '12 months',
  primary key (from_host, from_path)
);
create index form_redirects_expires_idx on public.form_redirects (expires_at);
alter table public.form_redirects enable row level security;
-- Read and written by the server only (the public form page and the
-- move); no member policies.
create policy "mfa: second factor when enrolled" on public.form_redirects as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
revoke all on public.form_redirects from anon, authenticated;
grant all on public.form_redirects to service_role;

-- ---------------------------------------------------------------------
-- 3. The move
-- ---------------------------------------------------------------------
/**
 * Moves a form to another workspace of the same agency, in one
 * transaction. The person must be an owner or admin of both workspaces.
 * Returns what was turned off and, when the responses were left behind,
 * the archive form's id. The server checks the person first and calls
 * this with the service role.
 */
create function public.move_form(
  p_form uuid,
  p_target uuid,
  p_actor uuid,
  p_leave_responses boolean,
  p_app_url text,
  p_archive_slug text,
  p_archive_title text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '120s'
as $$
declare
  v_form public.forms%rowtype;
  v_source public.workspaces%rowtype;
  v_target public.workspaces%rowtype;
  v_archive uuid;
  v_live uuid;
  v_copy uuid;
  v_moved uuid[] := '{}';
  v_hooks jsonb;
  v_connectors jsonb;
  v_lookups jsonb;
  v_sheets boolean;
  v_capi boolean;
  v_to text;
  v_redirects integer := 0;
begin
  select * into v_form from public.forms where id = p_form for update;
  if not found or v_form.deleted_at is not null then
    raise exception 'not_found' using errcode = 'P0001';
  end if;
  if v_form.archived_at is not null then
    raise exception 'archived' using errcode = 'P0001';
  end if;
  select * into v_source from public.workspaces where id = v_form.workspace_id;
  select * into v_target from public.workspaces where id = p_target;
  if not found or v_target.id = v_source.id then
    raise exception 'bad_target' using errcode = 'P0001';
  end if;
  -- Two workspaces of one active agency, the target in use.
  if v_source.agency_id is null
     or v_target.agency_id is distinct from v_source.agency_id
     or v_target.archived_at is not null
     or not exists (select 1 from public.agencies a
                     where a.id = v_source.agency_id and a.status = 'active') then
    raise exception 'bad_target' using errcode = 'P0001';
  end if;
  -- An owner or admin of both.
  if (select count(*) from public.workspace_members m
       where m.user_id = p_actor and m.workspace_id in (v_source.id, v_target.id)
         and m.role in ('owner', 'admin')) < 2 then
    raise exception 'not_admin_in_both' using errcode = 'P0001';
  end if;
  -- An A/B test running on it would split across two workspaces.
  if exists (select 1 from public.experiments e
              where (e.form_id = p_form or e.variant_form_id = p_form)
                and e.status = 'running') then
    raise exception 'in_experiment' using errcode = 'P0001';
  end if;

  -- Leave the responses behind: they and the versions they were given
  -- go to an archive form in the old workspace.
  if p_leave_responses then
    if p_archive_slug !~ '^[a-z0-9][a-z0-9-]{0,80}$'
       or length(btrim(coalesce(p_archive_title, ''))) = 0 then
      raise exception 'bad_archive' using errcode = 'P0001';
    end if;
    select id into v_live from public.form_versions
     where form_id = p_form and status = 'published';
    select coalesce(array_agg(r.id), '{}') into v_moved
      from public.responses r
     where r.form_id = p_form
       and (r.status = 'completed' or v_live is null or r.form_version_id <> v_live);
    if cardinality(v_moved) > 0
       or exists (select 1 from public.trashed_responses t where t.form_id = p_form) then
      v_archive := gen_random_uuid();
      insert into public.forms
      select (jsonb_populate_record(
        null::public.forms,
        to_jsonb(v_form) || jsonb_build_object(
          'id', v_archive,
          'slug', p_archive_slug,
          'title', left(btrim(p_archive_title), 200),
          'created_at', now(),
          'updated_at', now(),
          'payment_config', null,
          'moved_from', null,
          'reconnect_after_restore', '[]'::jsonb,
          'opened_notified_at', null))).*;
      -- Earlier versions go as they are; the live one is copied, so the
      -- form keeps it.
      update public.form_versions set form_id = v_archive
       where form_id = p_form and status = 'archived';
      if v_live is not null then
        v_copy := gen_random_uuid();
        insert into public.form_versions
          (id, form_id, status, version_number, schema, published_at, created_at,
           updated_at, revision, published_by)
        select v_copy, v_archive, 'archived', version_number, schema, published_at,
               created_at, now(), revision, published_by
          from public.form_versions where id = v_live;
        update public.responses set form_version_id = v_copy
         where id = any(v_moved) and form_version_id = v_live;
      end if;
      update public.responses set form_id = v_archive where id = any(v_moved);
      -- What belongs to those responses goes with them.
      update public.payments set form_id = v_archive where response_id = any(v_moved);
      update public.payment_attempts set form_id = v_archive where response_id = any(v_moved);
      update public.response_orders set form_id = v_archive where response_id = any(v_moved);
      update public.bookings set form_id = v_archive where response_id = any(v_moved);
      update public.response_insights set form_id = v_archive where response_id = any(v_moved);
      update public.response_fingerprints set form_id = v_archive
       where response_id = any(v_moved);
      update public.confirmation_email_log set form_id = v_archive
       where response_id = any(v_moved);
      update public.owner_email_log set form_id = v_archive where response_id = any(v_moved);
      update public.meta_capi_deliveries set form_id = v_archive
       where response_id = any(v_moved);
      update public.trashed_responses set form_id = v_archive where form_id = p_form;
      update public.trash_items set form_id = v_archive
       where form_id = p_form and kind <> 'form';
      update public.forms set archived_at = now(), archived_by = p_actor
       where id = v_archive;
    end if;
  end if;

  -- Turned off: what belongs to the old workspace. Names come back for
  -- the note; the server words them.
  select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'url', url, 'config', config)),
                  '[]'::jsonb)
    into v_hooks
    from public.webhook_endpoints where form_id = p_form and enabled;
  update public.webhook_endpoints set enabled = false, paused_at = coalesce(paused_at, now())
   where form_id = p_form and enabled;
  select coalesce(jsonb_agg(provider), '[]'::jsonb) into v_connectors
    from public.connector_links where form_id = p_form and enabled;
  update public.connector_links set enabled = false where form_id = p_form and enabled;
  select coalesce(jsonb_agg(name), '[]'::jsonb) into v_lookups
    from public.form_lookups where form_id = p_form and enabled;
  update public.form_lookups set enabled = false where form_id = p_form and enabled;
  select exists (select 1 from public.meta_capi_settings where form_id = p_form and enabled)
    into v_capi;
  update public.meta_capi_settings set enabled = false where form_id = p_form and enabled;
  -- Google Sheets' sign-in is the old workspace's: the connection goes.
  with gone as (delete from public.sheets_connections where form_id = p_form returning 1)
  select count(*) > 0 into v_sheets from gone;

  -- Alerts and documents go to the new workspace's people only.
  update public.notification_rules set member_ids = array(
      select m from unnest(member_ids) m
       where exists (select 1 from public.workspace_members w
                      where w.workspace_id = p_target and w.user_id = m))
   where form_id = p_form;
  update public.notification_settings set member_ids = array(
      select m from unnest(member_ids) m
       where exists (select 1 from public.workspace_members w
                      where w.workspace_id = p_target and w.user_id = m))
   where form_id = p_form;
  update public.form_documents set member_ids = array(
      select m from unnest(member_ids) m
       where exists (select 1 from public.workspace_members w
                      where w.workspace_id = p_target and w.user_id = m))
   where form_id = p_form;

  -- Rows that name the workspace as well as the form.
  update public.email_templates set workspace_id = p_target where form_id = p_form;
  update public.form_email_status set workspace_id = p_target where form_id = p_form;
  update public.owner_email_log set workspace_id = p_target where form_id = p_form;
  update private.deferred_notifications set workspace_id = p_target where form_id = p_form;
  update public.trash_items set workspace_id = p_target where form_id = p_form;
  update public.custom_domains set default_form_id = null where default_form_id = p_form;

  -- The old workspace's domains send the form's path on (12 months).
  select 'https://' || lower(d.hostname) || '/' || v_form.slug into v_to
    from public.custom_domains d
   where d.workspace_id = p_target and d.status = 'verified'
   order by d.verified_at nulls last limit 1;
  v_to := coalesce(v_to, rtrim(p_app_url, '/') || '/f/' || v_form.slug);
  insert into public.form_redirects (from_host, from_path, to_url, form_id)
  select lower(d.hostname), '/' || v_form.slug, v_to, p_form
    from public.custom_domains d
   where d.workspace_id = v_source.id and d.status = 'verified'
  on conflict (from_host, from_path) do update
    set to_url = excluded.to_url, form_id = excluded.form_id,
        created_at = now(), expires_at = now() + interval '12 months';
  get diagnostics v_redirects = row_count;
  -- A form moving back home needs no redirect to itself.
  delete from public.form_redirects r
   using public.custom_domains d
   where r.form_id = p_form and d.workspace_id = p_target and d.status = 'verified'
     and r.from_host = lower(d.hostname);

  update public.forms
     set workspace_id = p_target,
         folder_id = null,
         payment_config = null,
         moved_from = jsonb_strip_nulls(jsonb_build_object(
           'workspace_name', v_source.name,
           'moved_at', now(),
           'payment_config', v_form.payment_config))
   where id = p_form;

  return jsonb_build_object(
    'archive_form_id', v_archive,
    'responses_left', cardinality(v_moved),
    'webhooks', v_hooks,
    'connectors', v_connectors,
    'lookups', v_lookups,
    'sheets', v_sheets,
    'meta_capi', v_capi,
    'payment_provider', v_form.payment_config ->> 'provider',
    'redirects', v_redirects,
    'redirect_to', v_to);
end;
$$;
revoke all on function public.move_form(uuid, uuid, uuid, boolean, text, text, text)
  from public, anon, authenticated;
grant execute on function public.move_form(uuid, uuid, uuid, boolean, text, text, text)
  to service_role;
