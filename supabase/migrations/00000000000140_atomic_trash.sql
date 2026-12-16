-- Moving a form or a folder to Trash in one step (QA retest, 16 Dec
-- 2026). It used to be three requests: take the form offline, mark it
-- deleted, add the Trash item. A failure part way left a form offline
-- but still in the list ("Couldn't delete. Nothing was removed."), and
-- a second try then worked. Now it all happens in one transaction, or
-- none of it does. The server only (service role), after its own checks.

create function public.trash_form(
  p_workspace_id uuid,
  p_form_id uuid,
  -- Null for a delete through the API (an API key, no person).
  p_actor uuid default null,
  p_actor_name text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_form record;
  v_item uuid;
  v_now timestamptz := now();
begin
  select f.id, f.title into v_form
    from public.forms f
   where f.id = p_form_id and f.workspace_id = p_workspace_id and f.deleted_at is null
     for update;
  if not found then return null; end if;

  -- Offline at once: the link says the form isn't available.
  update public.form_versions set status = 'archived'
   where form_id = v_form.id and status = 'published';
  update public.forms set deleted_at = v_now, deleted_by = p_actor
   where id = v_form.id;
  insert into public.trash_items
    (workspace_id, kind, form_id, name, item_count, deleted_by, deleted_by_name, deleted_at)
  values
    (p_workspace_id, 'form', v_form.id, left(v_form.title, 300),
     (select count(*) from public.responses r where r.form_id = v_form.id),
     p_actor, nullif(left(coalesce(p_actor_name, ''), 200), ''), v_now)
  returning id into v_item;
  return jsonb_build_object('item_id', v_item, 'name', v_form.title);
end;
$$;
revoke all on function public.trash_form(uuid, uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.trash_form(uuid, uuid, uuid, text) to service_role;

create function public.trash_folder(
  p_workspace_id uuid,
  p_folder_id uuid,
  p_actor uuid default null,
  p_actor_name text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_folder record;
  v_forms uuid[];
  v_item uuid;
  v_now timestamptz := now();
begin
  select fo.id, fo.name into v_folder
    from public.folders fo
   where fo.id = p_folder_id and fo.workspace_id = p_workspace_id and fo.deleted_at is null
     for update;
  if not found then return null; end if;

  select coalesce(array_agg(f.id order by f.id), '{}') into v_forms
    from (select f.id from public.forms f
           where f.folder_id = v_folder.id and f.deleted_at is null
             for update) f;

  update public.form_versions set status = 'archived'
   where form_id = any (v_forms) and status = 'published';
  update public.forms set deleted_at = v_now, deleted_by = p_actor
   where id = any (v_forms);
  update public.folders set deleted_at = v_now, deleted_by = p_actor
   where id = v_folder.id;
  insert into public.trash_items
    (workspace_id, kind, folder_id, form_ids, name, item_count, deleted_by,
     deleted_by_name, deleted_at)
  values
    (p_workspace_id, 'folder', v_folder.id, v_forms, left(v_folder.name, 300),
     (select count(*) from public.responses r where r.form_id = any (v_forms)),
     p_actor, nullif(left(coalesce(p_actor_name, ''), 200), ''), v_now)
  returning id into v_item;
  return jsonb_build_object('item_id', v_item, 'name', v_folder.name, 'form_ids', v_forms);
end;
$$;
revoke all on function public.trash_folder(uuid, uuid, uuid, text)
  from public, anon, authenticated;
grant execute on function public.trash_folder(uuid, uuid, uuid, text) to service_role;
