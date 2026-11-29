-- QA FC17-01: an archived form could be published (from its builder),
-- which showed it as live while its link said "no longer available", and
-- a later restore then brought it back live although it said unpublished.
--
-- 1. An archived form can't have a published version: restore it first.
-- 2. Restoring always brings a form back unpublished, whatever happened
--    while it was archived.

create function private.refuse_publish_while_archived()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'published'
     and exists (select 1 from public.forms f
                  where f.id = new.form_id and f.archived_at is not null) then
    raise exception 'this form is archived: restore it before publishing'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger form_versions_no_publish_while_archived
  before insert or update of status on public.form_versions
  for each row execute function private.refuse_publish_while_archived();

create or replace function public.restore_form(p_form_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_form record;
begin
  select f.id, f.workspace_id, f.archived_at into v_form
    from public.forms f
   where f.id = p_form_id and f.deleted_at is null
   for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if coalesce(auth.role(), '') <> 'service_role'
     and not public.can_edit_workspace(v_form.workspace_id) then
    return jsonb_build_object('ok', false, 'code', 'denied');
  end if;
  -- Back unpublished, always: nothing goes live until the owner publishes.
  if v_form.archived_at is not null then
    update public.form_versions set status = 'archived'
     where form_id = p_form_id and status = 'published';
  end if;
  update public.forms set archived_at = null, archived_by = null where id = p_form_id;
  return jsonb_build_object('ok', true, 'already', v_form.archived_at is null);
end;
$$;
revoke all on function public.restore_form(uuid) from public, anon;
grant execute on function public.restore_form(uuid) to authenticated, service_role;
