-- Template library, stage 3: a poll's live results.
--
-- Totals per choice for some of a form's questions, counted here so a
-- big poll never loads its answers into the app. Completed responses
-- only, without previews and suspected spam (CLAUDE.md rule 10). A row
-- with a null choice is how many responses answered the question.
-- "Other: …" answers count as one choice, '__other'. Called by the
-- server (service role) only, after it has checked that the form shows
-- its results.
create function public.poll_counts(p_form_id uuid, p_question_ids text[])
returns table (question_id text, choice text, votes integer)
language sql
stable
security definer
set search_path = ''
as $$
  with picked as (
    select a.response_id, a.question_id,
           case when c.choice like 'other:%' then '__other' else c.choice end as choice
      from public.responses r
      join public.answers a on a.response_id = r.id
      cross join lateral jsonb_array_elements_text(
        case jsonb_typeof(a.value)
          when 'array' then a.value
          when 'string' then jsonb_build_array(a.value)
          when 'boolean' then jsonb_build_array(a.value)
          else '[]'::jsonb
        end
      ) as c(choice)
     where r.form_id = p_form_id
       and r.status = 'completed'
       and not r.is_preview
       and not r.spam_suspected
       and a.question_id = any(p_question_ids)
  )
  select p.question_id, p.choice, count(distinct p.response_id)::integer
    from picked p
   group by p.question_id, p.choice
  union all
  select p.question_id, null, count(distinct p.response_id)::integer
    from picked p
   group by p.question_id;
$$;

revoke all on function public.poll_counts(uuid, text[]) from public, anon, authenticated;
grant execute on function public.poll_counts(uuid, text[]) to service_role;
