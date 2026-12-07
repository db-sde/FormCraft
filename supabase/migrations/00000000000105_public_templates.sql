-- Phone fixes P2-12: the template gallery for visitors who aren't signed
-- in. Templates are Haikuform's own gallery, not anyone's data, but the
-- table stays readable by signed-in users only; these two functions hand
-- out just the gallery's columns, like public_plans() does for Pricing.

create function public.public_templates()
returns table (id uuid, title text, category text, description text, schema jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id, t.title, t.category, t.description, t.schema
    from public.templates t
   order by t.sort_order, t.title;
$$;
revoke all on function public.public_templates() from public;
grant execute on function public.public_templates() to anon, authenticated, service_role;

create function public.public_template(p_id uuid)
returns table (id uuid, title text, category text, description text, schema jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id, t.title, t.category, t.description, t.schema
    from public.templates t
   where t.id = p_id;
$$;
revoke all on function public.public_template(uuid) from public;
grant execute on function public.public_template(uuid) to anon, authenticated, service_role;
