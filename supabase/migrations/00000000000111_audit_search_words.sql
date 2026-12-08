-- QA run 24 (AD24-07, AD24-08): the staff audit trail.
--
-- AD24-07: search now also looks in the reason typed for a change, in the
-- action's own words ("feature.disabled" → "feature disabled", plus the
-- words the trail shows for it, such as "switch" for feature switches and
-- "notice" for customer notices) and in a notice's subject.
--
-- AD24-08: rows about a notice carry its subject and who it was for, so
-- "drafted a service notice" and "cancelled a notice" say which one.
--
-- Same signature as migration 101, so the grants stand.

create or replace function public.admin_audit_feed(
  p_limit integer default 50,
  p_before bigint default null,
  p_query text default null,
  p_staff uuid default null,
  p_changes_only boolean default true,
  p_since timestamptz default null,
  p_workspace uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '8s'
as $$
declare
  v_staff uuid := private.check_staff('audit.read');
  v_q text := lower(btrim(coalesce(p_query, '')));
begin
  if v_staff is null then return private.denial(); end if;
  v_q := replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_');
  return jsonb_build_object('ok', true,
    'entries', coalesce((
      select jsonb_agg(to_jsonb(e) order by e.id desc)
      from (
        select l.id, l.at, l.staff_id, l.actor_user_id, l.action, l.outcome, l.reason,
               l.target_type, l.target_id, l.workspace_id, l.approval_id, l.details,
               m.display_name as staff_name, w.name as workspace_name,
               coalesce(su.email, au.email) as actor_email,
               case when l.target_type = 'staff'
                    then (select t.display_name from private.staff_members t
                           where t.user_id::text = l.target_id) end as target_staff_name,
               case when l.target_type = 'form'
                    then (select f.title from public.forms f where f.id::text = l.target_id) end
                 as target_form_title,
               msg.subject as target_message_subject,
               case msg.audience ->> 'type'
                 when 'all' then 'every workspace'
                 when 'plans' then 'workspaces on ' || (
                   select string_agg(x, ', ') from jsonb_array_elements_text(msg.audience -> 'plans') x)
                 when 'workspaces' then (
                   select string_agg(coalesce(ws.name, 'a removed workspace'), ', ')
                     || case when jsonb_array_length(msg.audience -> 'ids') > 3
                             then ' and ' || (jsonb_array_length(msg.audience -> 'ids') - 3) || ' more'
                             else '' end
                   from (select x from jsonb_array_elements_text(msg.audience -> 'ids') x limit 3) ids
                   left join public.workspaces ws on ws.id::text = ids.x)
               end as target_message_audience,
               private.audit_is_view(l.action, l.outcome) as is_view
        from private.platform_audit_log l
        left join private.staff_members m on m.user_id = l.staff_id
        left join public.workspaces w on w.id = l.workspace_id
        left join auth.users su on su.id = l.staff_id
        left join auth.users au on au.id = l.actor_user_id
        left join private.messages msg
          on l.target_type = 'message' and msg.id::text = l.target_id
        where (p_before is null or l.id < p_before)
          and (p_since is null or l.at >= p_since)
          and (p_staff is null or l.staff_id = p_staff)
          and (p_workspace is null or l.workspace_id = p_workspace
               or (l.target_type = 'workspace' and l.target_id = p_workspace::text))
          and (not coalesce(p_changes_only, true) or not private.audit_is_view(l.action, l.outcome))
          and (v_q = '' or lower(coalesce(m.display_name, '')) like '%' || v_q || '%'
               or lower(coalesce(su.email, au.email, '')) like '%' || v_q || '%'
               or lower(coalesce(w.name, '')) like '%' || v_q || '%'
               or lower(coalesce(l.target_id, '')) = v_q
               or lower(coalesce(l.reason, '')) like '%' || v_q || '%'
               or lower(coalesce(msg.subject, '')) like '%' || v_q || '%'
               or (replace(replace(l.action, '.', ' '), '_', ' ')
                   || case split_part(l.action, '.', 1)
                        when 'feature' then ' switch'
                        when 'message' then ' notice'
                        when 'change' then ' approval request'
                        when 'privacy' then ' privacy request'
                        when 'ops' then ' operations'
                        when 'staff' then ' staff'
                        else '' end) like '%' || v_q || '%'
               or lower(l.details::text) like '%' || v_q || '%')
        order by l.id desc
        limit least(greatest(coalesce(p_limit, 50), 1), 200)
      ) e
    ), '[]'::jsonb),
    'hidden_views', case when coalesce(p_changes_only, true) then (
        select count(*) from private.platform_audit_log l
         where (p_since is null or l.at >= p_since)
           and (p_staff is null or l.staff_id = p_staff)
           and (p_workspace is null or l.workspace_id = p_workspace)
           and private.audit_is_view(l.action, l.outcome)) else 0 end,
    'staff', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', s.user_id, 'display_name', s.display_name)
                       order by s.display_name)
      from private.staff_members s), '[]'::jsonb));
end;
$$;
