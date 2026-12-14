-- Growth flywheel, version 1 (P2 + Flywheel pack, 14 Dec 2026).
--
-- 1. What kind of form each form is, so the "Make one like this" card
--    on a Free form's thank-you and closed pages can open a template of
--    the same kind (never a copy of the form itself).
-- 2. Where a new account came from: the form, the creator, the link
--    (badge, thank-you card, closed page, embed, share) and the template,
--    so a creator can see how many people their forms brought.

-- ---------------------------------------------------------------------
-- 1. The form's kind
-- ---------------------------------------------------------------------
-- category: a template library category id (content/template-library/
-- categories.json). Set from the template a form started with, or
-- tagged on publish for a form started blank.
-- source_template_slug: the library template it started from, if any.
alter table public.forms
  add column category text
    check (category is null or category ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(category) <= 60),
  add column source_template_slug text
    check (
      source_template_slug is null
      or source_template_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(source_template_slug) <= 60
    );

-- ---------------------------------------------------------------------
-- 2. Where an account came from
-- ---------------------------------------------------------------------
create table public.signup_sources (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  signup_source_form_id uuid references public.forms (id) on delete set null,
  signup_source_owner_id uuid references public.profiles (id) on delete set null,
  signup_src text
    check (signup_src is null or signup_src in ('badge', 'endcard', 'closed', 'embed', 'share')),
  signup_template_slug text
    check (
      signup_template_slug is null
      or signup_template_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(signup_template_slug) <= 60
    ),
  signup_referrer_domain text
    check (signup_referrer_domain is null or signup_referrer_domain ~ '^[a-z0-9.-]{1,253}$'),
  -- "How did you hear about Haikuform?" on the sign-up page.
  heard_from text
    check (heard_from is null or heard_from in ('form', 'search', 'social', 'friend', 'ai', 'other')),
  -- Their first form went live: only then do they count for the creator.
  first_published_at timestamptz,
  created_at timestamptz not null default now()
);
create index signup_sources_form_idx
  on public.signup_sources (signup_source_form_id, first_published_at)
  where signup_source_form_id is not null;

alter table public.signup_sources enable row level security;
-- Written and read by the server only (sign-up, publish and the
-- dashboard's count, which shows numbers, never who); no member policies.
create policy "mfa: second factor when enrolled" on public.signup_sources as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
revoke all on public.signup_sources from anon, authenticated;
grant all on public.signup_sources to service_role;

-- ---------------------------------------------------------------------
-- 3. "Your forms are spreading the word" (screen 07)
-- ---------------------------------------------------------------------
-- How many people signed up from each of a workspace's forms and have
-- published a form of their own since a time. Counts only, never who.
-- For members of the workspace (the signed-in user's own client).
create function public.workspace_referrals(p_workspace_id uuid, p_since timestamptz)
returns table (form_id uuid, title text, people bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select f.id, f.title, count(*)
  from public.signup_sources s
  join public.forms f on f.id = s.signup_source_form_id
  where public.is_workspace_member(p_workspace_id)
    and f.workspace_id = p_workspace_id
    and s.first_published_at >= p_since
  group by f.id, f.title
  order by count(*) desc, f.title
  limit 50;
$$;
revoke all on function public.workspace_referrals(uuid, timestamptz) from public, anon;
grant execute on function public.workspace_referrals(uuid, timestamptz) to authenticated;
