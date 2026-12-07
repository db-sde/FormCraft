-- The launch template library (7 Dec 2026): 420 templates in 22
-- categories replace the 30 starter templates. Each row gains what the
-- gallery and its public pages need (slug, kind, tags, SEO text...), and
-- a card's preview and question count are stored at import, so a gallery
-- of 420 never has to send 420 full schemas.
--
-- `published = false` hides a template from every gallery (the old 30,
-- once the library is imported). Forms already made from a template are
-- their own copies and are never touched.

alter table public.templates
  add column slug text unique
    check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) <= 60),
  add column kind text not null default 'form' check (kind in ('form', 'quiz', 'poll')),
  add column subcategory text check (subcategory is null or length(subcategory) <= 80),
  add column tags text[] not null default '{}',
  add column featured boolean not null default false,
  add column requires text[] not null default '{}',
  add column estimated_minutes integer check (estimated_minutes between 1 and 60),
  add column seo jsonb check (seo is null or jsonb_typeof(seo) = 'object'),
  add column question_count integer not null default 0 check (question_count >= 0),
  add column preview jsonb check (preview is null or jsonb_typeof(preview) = 'object'),
  add column published boolean not null default true;

create index templates_gallery_idx on public.templates (published, sort_order);

-- Signed-in members read published templates only.
drop policy "templates: anyone authenticated can read" on public.templates;
create policy "templates: anyone authenticated can read published" on public.templates
  for select to authenticated using (published);

-- The public gallery: card columns only, no schemas.
drop function public.public_templates();
create function public.public_templates()
returns table (
  id uuid,
  slug text,
  title text,
  kind text,
  category text,
  subcategory text,
  description text,
  tags text[],
  featured boolean,
  requires text[],
  estimated_minutes integer,
  question_count integer,
  preview jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id, t.slug, t.title, t.kind, t.category, t.subcategory, t.description,
         t.tags, t.featured, t.requires, t.estimated_minutes, t.question_count, t.preview
    from public.templates t
   where t.published
   order by t.sort_order, t.title;
$$;
revoke all on function public.public_templates() from public;
grant execute on function public.public_templates() to anon, authenticated, service_role;

-- One template by id (older links), published only.
drop function public.public_template(uuid);
create function public.public_template(p_id uuid)
returns table (id uuid, slug text, title text, category text, description text, schema jsonb)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id, t.slug, t.title, t.category, t.description, t.schema
    from public.templates t
   where t.id = p_id and t.published;
$$;
revoke all on function public.public_template(uuid) from public;
grant execute on function public.public_template(uuid) to anon, authenticated, service_role;

-- One template by its slug, for /templates/<slug>.
create function public.public_template_by_slug(p_slug text)
returns table (
  id uuid,
  slug text,
  title text,
  kind text,
  category text,
  subcategory text,
  description text,
  tags text[],
  requires text[],
  estimated_minutes integer,
  question_count integer,
  seo jsonb,
  schema jsonb
)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id, t.slug, t.title, t.kind, t.category, t.subcategory, t.description,
         t.tags, t.requires, t.estimated_minutes, t.question_count, t.seo, t.schema
    from public.templates t
   where t.slug = p_slug and t.published;
$$;
revoke all on function public.public_template_by_slug(text) from public;
grant execute on function public.public_template_by_slug(text) to anon, authenticated, service_role;
