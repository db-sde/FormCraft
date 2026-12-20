-- A limit of 0 (retest HF-89): an option closed for now, full from the
-- start, without deleting it or its places. Was refused at 1.
--
-- Safe to run twice: the check is swapped by name, the function replaced.

alter table public.option_limits
  drop constraint if exists option_limits_max_count_check;
alter table public.option_limits
  add constraint option_limits_max_count_check check (max_count between 0 and 1000000);

-- As in migration 126, with 0 allowed for max.
CREATE OR REPLACE FUNCTION public.sync_option_limits(p_form uuid, p_limits jsonb)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_item record;
begin
  delete from public.option_limits l
   where l.form_id = p_form
     and not exists (
       select 1 from jsonb_to_recordset(coalesce(p_limits, '[]'::jsonb)) as x (q text, o text)
        where x.q = l.question_id and x.o = l.option_id);

  for v_item in
    select x.q, x.o, greatest(0, least(1000000, x.max)) as max_count, x.count_from
      from jsonb_to_recordset(coalesce(p_limits, '[]'::jsonb))
           as x (q text, o text, max integer, count_from text)
     where x.q is not null and x.o is not null and x.max is not null
     order by x.q, x.o
  loop
    if exists (select 1 from public.option_limits l
                where l.form_id = p_form and l.question_id = v_item.q and l.option_id = v_item.o) then
      -- Raised or lowered: below what's taken just makes it full.
      update public.option_limits l
         set max_count = v_item.max_count,
             filled_at = case when l.taken >= v_item.max_count
                              then coalesce(l.filled_at, now()) end
       where l.form_id = p_form and l.question_id = v_item.q and l.option_id = v_item.o;
      continue;
    end if;

    insert into public.option_limits (form_id, question_id, option_id, max_count, taken, held)
    select p_form, v_item.q, v_item.o, v_item.max_count,
           coalesce(sum(p.qty) filter (where p.state = 'taken'), 0),
           coalesce(sum(p.qty) filter (where p.state = 'held'), 0)
      from public.option_places p
     where p.form_id = p_form and p.question_id = v_item.q and p.option_id = v_item.o;

    insert into public.option_places (response_id, form_id, question_id, option_id, qty, state)
    select r.id, p_form, v_item.q, v_item.o,
           coalesce((
             select greatest(1, least(1000000, floor((n.value #>> '{}')::numeric)))::integer
               from public.answers n
              where n.response_id = r.id and n.question_id = v_item.count_from
                and jsonb_typeof(n.value) = 'number'
           ), 1),
           'taken'
      from public.responses r
      join public.answers a on a.response_id = r.id and a.question_id = v_item.q
     where r.form_id = p_form and r.status = 'completed'
       and not r.is_preview and not r.spam_suspected
       and (a.value = to_jsonb(v_item.o)
            or (jsonb_typeof(a.value) = 'array' and a.value ? v_item.o))
    on conflict (response_id, question_id, option_id) do nothing;

    update public.option_limits l
       set filled_at = case when l.taken >= l.max_count then now() end
     where l.form_id = p_form and l.question_id = v_item.q and l.option_id = v_item.o;
  end loop;
end;
$$;

revoke all on function public.sync_option_limits(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.sync_option_limits(uuid, jsonb) to service_role;
