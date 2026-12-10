-- Open on a set date (P1 features pack, spec 5): a published form can
-- open for answers at a set time. Form-level, like the close date: it
-- takes effect at once, without republishing.

alter table public.forms
  add column opens_at timestamptz,
  -- The IANA zone the owner picked the time in (display only; the time
  -- itself is stored in UTC like closes_at).
  add column schedule_tz text
    check (schedule_tz is null
           or (char_length(schedule_tz) between 1 and 64
               and schedule_tz ~ '^[A-Za-z][A-Za-z0-9_+-]*(/[A-Za-z0-9_+-]+)*$')),
  -- The "not open yet" screen, beside the closed screen's columns.
  add column not_open_title text
    check (not_open_title is null or char_length(not_open_title) <= 120),
  add column not_open_message text
    check (not_open_message is null or char_length(not_open_message) <= 500),
  add column not_open_button_label text
    check (not_open_button_label is null or char_length(not_open_button_label) <= 40),
  add column not_open_button_url text
    check (not_open_button_url is null or char_length(not_open_button_url) <= 2000),
  add column not_open_countdown boolean not null default true,
  -- When the "your form is now open" email went out for this opening.
  add column opened_notified_at timestamptz,
  add constraint forms_opens_before_closes
    check (opens_at is null or closes_at is null or opens_at < closes_at);

comment on column public.forms.opens_at is
  'When a published form starts taking responses (UTC). Before it, visitors see the not-open screen and the database refuses responses.';

-- A new or moved opening time sends its own "now open" email.
create function private.reset_opened_notice()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.opens_at is distinct from old.opens_at then
    new.opened_notified_at := null;
  end if;
  return new;
end;
$$;
create trigger forms_reset_opened_notice
  before update of opens_at on public.forms
  for each row execute function private.reset_opened_notice();
revoke all on function private.reset_opened_notice() from public, anon, authenticated;

-- Before it opens, a form takes no responses: not a new one, and not a
-- finished one. Decided on the database's clock, never the browser's.
-- The builder's previews (is_preview) still work.
create function private.refuse_unopened_form_responses()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not new.is_preview
     and (tg_op = 'INSERT' or (new.status = 'completed' and old.status <> 'completed'))
     and exists (select 1 from public.forms f
                  where f.id = new.form_id and f.opens_at is not null and f.opens_at > now()) then
    raise exception 'form_not_open' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
create trigger responses_not_before_form_opens
  before insert or update of status on public.responses
  for each row execute function private.refuse_unopened_form_responses();
revoke all on function private.refuse_unopened_form_responses() from public, anon, authenticated, service_role;

-- The owner's "your form is now open" email can be turned off with the
-- form's other emails (Integrations → Email).
alter table public.notification_settings
  add column opening_email boolean not null default true;

-- A form that hasn't opened yet isn't listed in sitemap.xml (same as
-- migration 81 otherwise).
create or replace function public.sitemap_forms()
returns table (slug text, hostname text, is_default boolean, updated_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select f.slug,
         d.hostname,
         coalesce(d.default_form_id = f.id, false),
         f.updated_at
    from public.forms f
    join public.workspaces w on w.id = f.workspace_id
    join public.plans p on p.id = w.plan_id
    left join lateral (
      select cd.hostname, cd.default_form_id
        from public.custom_domains cd
       where cd.workspace_id = f.workspace_id and cd.status = 'verified'
       order by (cd.default_form_id = f.id) desc nulls last, cd.created_at
       limit 1) d on true
   where f.deleted_at is null
     and f.archived_at is null
     and w.status <> 'suspended'
     and (f.seo_live ->> 'indexing') = 'true'
     and coalesce((w.entitlement_overrides ->> 'custom_seo')::boolean,
                  (p.entitlements ->> 'custom_seo')::boolean, false)
     and exists (select 1 from public.form_versions v
                  where v.form_id = f.id and v.status = 'published')
     and not exists (select 1 from public.form_access_secrets s where s.form_id = f.id)
     and (f.closes_at is null or f.closes_at > now())
     and (f.opens_at is null or f.opens_at <= now())
   order by f.updated_at desc
   limit 5000;
$$;
revoke all on function public.sitemap_forms() from public;
grant execute on function public.sitemap_forms() to anon, authenticated, service_role;

-- Forms whose opening has passed and whose owners haven't been told:
-- the once-a-minute email job reads this. Only openings in the last day
-- (an opening set further back never emails).
create index forms_opening_unnotified
  on public.forms (opens_at)
  where opens_at is not null and opened_notified_at is null;
