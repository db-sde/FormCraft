-- P2 bug list group 5: results, reports and exports. Safe to run twice.

-- HF-40 (QA BUG-61): the owner's report page crashed once its link was
-- turned off (or had ended), because its preview reads through
-- report_source, which refuses those. p_owner (service role only, as
-- before) lets the owner's page read it; the shared page still passes
-- nothing and is refused.
drop function if exists public.report_source(uuid, jsonb, integer, integer);
CREATE OR REPLACE FUNCTION public.report_source(p_report_id uuid, p_filters jsonb DEFAULT '{}'::jsonb, p_offset integer DEFAULT 0, p_limit integer DEFAULT 1000, p_owner boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_report public.reports;
  v_questions text[];
  v_allowed text[];
  v_from timestamptz;
  v_to timestamptz;
  v_filters jsonb := '{}'::jsonb;
  v_key text;
  v_rows jsonb;
  v_stats jsonb := null;
begin
  select * into v_report from public.reports where id = p_report_id;
  -- The owner's own page reads a report whatever its link state; only
  -- a shared view is refused once the link is off or has ended.
  if v_report.id is null or (not p_owner and v_report.revoked_at is not null) then
    raise exception 'report_unavailable' using errcode = 'P0002';
  end if;
  if not p_owner and v_report.expires_at is not null and v_report.expires_at <= now() then
    raise exception 'report_ended' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.forms f where f.id = v_report.form_id and f.deleted_at is not null) then
    raise exception 'report_unavailable' using errcode = 'P0002';
  end if;

  select coalesce(array_agg(q ->> 'questionId'), '{}') into v_questions
    from jsonb_array_elements(coalesce(v_report.config -> 'questions', '[]')) q;
  select coalesce(array_agg(f), '{}') into v_allowed
    from jsonb_array_elements_text(coalesce(v_report.config -> 'viewerFilters', '[]')) f;
  -- Only filters the owner allowed, each one value.
  if jsonb_typeof(p_filters) = 'object' then
    for v_key in select jsonb_object_keys(p_filters) loop
      if v_key = any (v_allowed) and jsonb_typeof(p_filters -> v_key) = 'string' then
        v_filters := v_filters || jsonb_build_object(v_key, p_filters -> v_key);
      end if;
    end loop;
  end if;

  case v_report.config -> 'dateRange' ->> 'kind'
    when 'last' then
      v_from := now() - make_interval(days => least(greatest((v_report.config -> 'dateRange' ->> 'days')::integer, 1), 3650));
    when 'fixed' then
      v_from := (v_report.config -> 'dateRange' ->> 'from')::date::timestamptz;
      v_to := ((v_report.config -> 'dateRange' ->> 'to')::date + 1)::timestamptz;
    else null;
  end case;

  with matching as (
    select r.id, r.completed_at,
           case when r.outcome_points is not null
                then jsonb_build_object('key', r.outcome_key) end as outcome
      from public.responses r
     where r.form_id = v_report.form_id
       and r.status = 'completed'
       and not r.is_preview
       and not r.spam_suspected
       and (v_from is null or r.completed_at >= v_from)
       and (v_to is null or r.completed_at < v_to)
       and not exists (
         select 1 from jsonb_each_text(v_filters) f
          where not exists (
            select 1 from public.answers a
             where a.response_id = r.id and a.question_id = f.key
               and (a.value #>> '{}' = f.value or a.value @> jsonb_build_array(f.value))))
     order by r.completed_at desc, r.id desc
     offset greatest(p_offset, 0)
     limit least(greatest(p_limit, 1), 1000)
  )
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', m.id,
           'at', m.completed_at,
           -- An outcome quiz (P3 spec 56): {key} once scored (null key:
           -- no clear outcome); null otherwise.
           'outcome', m.outcome,
           'answers', coalesce((
             select jsonb_object_agg(a.question_id, a.value)
               from public.answers a
              where a.response_id = m.id and a.question_id = any (v_questions)), '{}'))
         order by m.completed_at desc, m.id desc), '[]')
    into v_rows
    from matching m;

  if p_offset <= 0 then
    with base as (
      select r.status, r.started_at, r.completed_at
        from public.responses r
       where r.form_id = v_report.form_id
         and not r.is_preview
         and not r.spam_suspected
         and (v_from is null or coalesce(r.completed_at, r.started_at) >= v_from)
         and (v_to is null or coalesce(r.completed_at, r.started_at) < v_to)
         and not exists (
           select 1 from jsonb_each_text(v_filters) f
            where not exists (
              select 1 from public.answers a
               where a.response_id = r.id and a.question_id = f.key
                 and (a.value #>> '{}' = f.value or a.value @> jsonb_build_array(f.value))))
    )
    select jsonb_build_object(
      'completed', count(*) filter (where status = 'completed'),
      'started', count(*),
      -- Time to finish, leaving out anyone who took more than a day.
      'avgSeconds', round(avg(extract(epoch from completed_at - started_at)) filter (
        where status = 'completed' and completed_at - started_at between interval '0' and interval '1 day')),
      'firstAt', min(completed_at),
      'lastAt', max(completed_at)
    ) into v_stats
    from base;

    v_stats := v_stats || jsonb_build_object('payments', coalesce((
      select jsonb_object_agg(currency, total) from (
        select p.currency, sum(p.amount - coalesce(p.refunded_amount, 0)) as total
          from public.payments p
          join public.responses r on r.id = p.response_id
         where p.form_id = v_report.form_id
           and p.status = 'paid'
           and not r.is_preview
           and (v_from is null or r.completed_at >= v_from)
           and (v_to is null or r.completed_at < v_to)
         group by p.currency) t), '{}'));
  end if;

  return jsonb_build_object('rows', v_rows, 'stats', v_stats);
end;
$function$;
revoke all on function public.report_source(uuid, jsonb, integer, integer, boolean) from public, anon, authenticated;
grant execute on function public.report_source(uuid, jsonb, integer, integer, boolean) to service_role;

-- HF-45 (QA BUG-72): Trash said "2 responses" for a form the forms list
-- showed with 1, because Trash counted unfinished ones too. item_count
-- is now completed responses, as everywhere else; unfinished ones are
-- counted apart ("+1 unfinished"). Rows already in Trash are recounted
-- (their responses are still there while the form is in Trash).
alter table public.trash_items
  add column if not exists unfinished_count integer not null default 0;
do $$ begin
  alter table public.trash_items
    add constraint trash_items_unfinished_count_check check (unfinished_count >= 0);
exception when duplicate_object then null;
end $$;

CREATE OR REPLACE FUNCTION public.trash_form(p_workspace_id uuid, p_form_id uuid, p_actor uuid DEFAULT NULL::uuid, p_actor_name text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    (workspace_id, kind, form_id, name, item_count, unfinished_count, deleted_by,
     deleted_by_name, deleted_at)
  values
    (p_workspace_id, 'form', v_form.id, left(v_form.title, 300),
     (select count(*) from public.responses r
       where r.form_id = v_form.id and r.status = 'completed'),
     (select count(*) from public.responses r
       where r.form_id = v_form.id and r.status <> 'completed'),
     p_actor, nullif(left(coalesce(p_actor_name, ''), 200), ''), v_now)
  returning id into v_item;
  return jsonb_build_object('item_id', v_item, 'name', v_form.title);
end;
$function$;

CREATE OR REPLACE FUNCTION public.trash_folder(p_workspace_id uuid, p_folder_id uuid, p_actor uuid DEFAULT NULL::uuid, p_actor_name text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    (workspace_id, kind, folder_id, form_ids, name, item_count, unfinished_count, deleted_by,
     deleted_by_name, deleted_at)
  values
    (p_workspace_id, 'folder', v_folder.id, v_forms, left(v_folder.name, 300),
     (select count(*) from public.responses r
       where r.form_id = any (v_forms) and r.status = 'completed'),
     (select count(*) from public.responses r
       where r.form_id = any (v_forms) and r.status <> 'completed'),
     p_actor, nullif(left(coalesce(p_actor_name, ''), 200), ''), v_now)
  returning id into v_item;
  return jsonb_build_object('item_id', v_item, 'name', v_folder.name, 'form_ids', v_forms);
end;
$function$;

revoke all on function public.trash_form(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.trash_form(uuid, uuid, uuid, text) to service_role;
revoke all on function public.trash_folder(uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.trash_folder(uuid, uuid, uuid, text) to service_role;

update public.trash_items t
   set item_count = c.completed, unfinished_count = c.unfinished
  from (
    select t2.id,
           count(r.id) filter (where r.status = 'completed')::integer as completed,
           count(r.id) filter (where r.status <> 'completed')::integer as unfinished
      from public.trash_items t2
      left join public.responses r
        on r.form_id = case when t2.kind = 'form' then t2.form_id end
        or r.form_id = any (case when t2.kind = 'folder' then t2.form_ids else '{}'::uuid[] end)
     where t2.kind in ('form', 'folder')
     group by t2.id
  ) c
 where t.id = c.id
   and (t.item_count, t.unfinished_count) is distinct from (c.completed, c.unfinished);
