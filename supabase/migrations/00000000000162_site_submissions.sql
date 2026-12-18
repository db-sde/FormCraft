-- The marketing website's forms (website/, served by the app from
-- 18 Dec 2026): newsletter sign-ups, contact and support messages, abuse
-- reports and feature suggestions. Posted to /api/newsletter,
-- /api/contact, /api/support, /api/report-abuse and
-- /api/feature-request; saved here and (all but newsletter) emailed to
-- the team. Service role writes; staff read and mark them handled in the
-- portal (Website inbox).

create table public.site_submissions (
  id uuid primary key default gen_random_uuid(),
  kind text not null
    check (kind in ('newsletter', 'contact', 'support', 'report_abuse', 'feature_request')),
  -- Optional on abuse reports and suggestions; lower-cased.
  email text check (email is null or (char_length(email) <= 254 and email = lower(email))),
  -- The form's other fields as posted (topic, message, form_url, ...),
  -- each trimmed and capped by the route.
  fields jsonb not null default '{}'::jsonb
    check (jsonb_typeof(fields) = 'object' and pg_column_size(fields) <= 16384),
  -- Whether the team email went out (null: not sent, or not emailed).
  emailed_at timestamptz,
  handled_at timestamptz,
  -- The staff member (private.staff_members.user_id) who handled it.
  handled_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

comment on table public.site_submissions is
  'Website forms (18 Dec 2026): newsletter, contact, support, abuse reports, suggestions. Service role writes; staff read.';

-- One newsletter row per address: signing up again changes nothing.
create unique index site_submissions_newsletter_email
  on public.site_submissions (email) where kind = 'newsletter';
create index site_submissions_kind_created
  on public.site_submissions (kind, created_at desc);

alter table public.site_submissions enable row level security;
-- No policies for members: only the service role (the API routes) and
-- the staff functions below touch it. The second-factor rule every table
-- carries (migration 37) still applies.
create policy "mfa: second factor when enrolled" on public.site_submissions as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
revoke all on public.site_submissions from anon, authenticated;

/** The portal's Website inbox: the latest submissions of one kind (or
 * all but newsletter), open ones first, and counts per kind. */
create function public.admin_site_submissions(p_kind text default null, p_open_only boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
set statement_timeout = '5s'
as $$
declare
  v_staff uuid := private.check_staff('ops.read');
begin
  if v_staff is null then return private.denial(); end if;
  return jsonb_build_object(
    'ok', true,
    'counts', coalesce((
      select jsonb_object_agg(c.kind, jsonb_build_object('all', c.total, 'open', c.open))
        from (
          select s.kind, count(*) as total,
                 count(*) filter (where s.handled_at is null) as open
            from public.site_submissions s
           group by s.kind
        ) c
    ), '{}'::jsonb),
    'items', coalesce((
      select jsonb_agg(row order by row.open desc, row.created_at desc)
        from (
          select s.id, s.kind, s.email, s.fields, s.emailed_at, s.handled_at,
                 m.display_name as handled_by_name, s.created_at,
                 (s.handled_at is null) as open
            from public.site_submissions s
            left join private.staff_members m on m.user_id = s.handled_by
           where (p_kind is null and s.kind <> 'newsletter' or s.kind = p_kind)
             and (not p_open_only or s.handled_at is null)
           order by (s.handled_at is null) desc, s.created_at desc
           limit 200
        ) row
    ), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.admin_site_submissions(text, boolean) from public, anon;
grant execute on function public.admin_site_submissions(text, boolean) to authenticated;

/** Marks a submission handled (or open again), with who did it. */
create function public.admin_handle_site_submission(p_id uuid, p_handled boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_staff uuid := private.check_staff('ops.record');
  v_kind text;
begin
  if v_staff is null then return private.denial(); end if;
  update public.site_submissions
     set handled_at = case when p_handled then now() end,
         handled_by = case when p_handled then v_staff end
   where id = p_id
  returning kind into v_kind;
  if not found then return jsonb_build_object('ok', false, 'code', 'not_found'); end if;
  perform private.log_admin_action(v_staff,
    case when p_handled then 'site.submission_handled' else 'site.submission_reopened' end,
    'succeeded', null, 'site_submission', p_id::text, null, null,
    jsonb_build_object('kind', v_kind));
  return jsonb_build_object('ok', true);
end;
$$;
revoke all on function public.admin_handle_site_submission(uuid, boolean) from public, anon;
grant execute on function public.admin_handle_site_submission(uuid, boolean) to authenticated;
