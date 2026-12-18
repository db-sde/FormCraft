-- Signing in with a recovery code no longer turns two-factor off
-- (bug list HF-01). Supabase Auth only raises a session to aal2 through
-- an authenticator code, so a session that passed with one of our
-- recovery codes is recorded here instead, and mfa_satisfied() accepts
-- it. The authenticator stays; the code is spent; nothing else changes.
-- Safe to run twice.

create table if not exists private.mfa_recovered_sessions (
  -- The `session_id` claim of the access token: it stays the same for
  -- the life of a sign-in, across token refreshes.
  session_id uuid primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);

create index if not exists mfa_recovered_sessions_user_idx
  on private.mfa_recovered_sessions (user_id);

alter table private.mfa_recovered_sessions enable row level security;
revoke all on private.mfa_recovered_sessions from anon, authenticated;

-- This session passed the second factor with a recovery code. Read by
-- mfa_satisfied() and by the app's sign-in checks (needsSecondFactor).
create or replace function public.mfa_session_recovered()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from private.mfa_recovered_sessions r
    where r.session_id = nullif(auth.jwt() ->> 'session_id', '')::uuid
      and r.user_id = auth.uid()
  );
$$;
revoke all on function public.mfa_session_recovered() from public, anon;
grant execute on function public.mfa_session_recovered() to authenticated;

-- As in migration 37, plus a session that passed with a recovery code.
create or replace function public.mfa_satisfied()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
    or not exists (
      select 1 from auth.mfa_factors f
      where f.user_id = auth.uid() and f.status = 'verified'
    )
    or public.mfa_session_recovered();
$$;
grant execute on function public.mfa_satisfied() to authenticated;

-- Spends one recovery code and records the session, in one step: true
-- when the code was valid and unused. Never touches the authenticator.
-- Old rows for the person (sessions long gone) are cleared on the way.
create or replace function public.redeem_recovery_code(
  p_user_id uuid,
  p_code_hash text,
  p_session_id uuid
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_spent bigint;
  v_left integer;
begin
  update public.mfa_recovery_codes
     set used_at = now()
   where user_id = p_user_id
     and code_hash = p_code_hash
     and used_at is null
  returning id into v_spent;
  if v_spent is null then
    return -1;
  end if;
  delete from private.mfa_recovered_sessions
   where user_id = p_user_id and created_at < now() - interval '60 days';
  insert into private.mfa_recovered_sessions (session_id, user_id)
  values (p_session_id, p_user_id)
  on conflict (session_id) do nothing;
  select count(*) into v_left
    from public.mfa_recovery_codes
   where user_id = p_user_id and used_at is null;
  return v_left;
end;
$$;
-- The server calls this with the service role after checking who is
-- signed in; no browser session may call it.
revoke all on function public.redeem_recovery_code(uuid, text, uuid)
  from public, anon, authenticated;
grant execute on function public.redeem_recovery_code(uuid, text, uuid) to service_role;
