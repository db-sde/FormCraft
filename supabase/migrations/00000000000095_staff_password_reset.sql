-- Staff "Forgot password?" (decided 1 Dec 2026): the reset email goes only
-- to an active staff account, so the portal never mails customers. The
-- page always says the same thing, so this answer never reaches the
-- person asking. Server only (service role).
create function public.staff_email_active(p_email text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users u
    join private.staff_members s on s.user_id = u.id
    where lower(u.email) = lower(btrim(coalesce(p_email, '')))
      and s.status = 'active'
  );
$$;
revoke all on function public.staff_email_active(text) from public, anon, authenticated;
grant execute on function public.staff_email_active(text) to service_role;
