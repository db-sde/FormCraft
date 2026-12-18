-- P3 spec 38: encrypted forms.
--
-- Answers to chosen questions (or the whole form) are encrypted in the
-- respondent's browser with the form's public key and only decrypted in
-- the browser of a member who holds a wrapped copy of the form's private
-- key. The server stores public keys, passphrase-encrypted private keys,
-- wrapped form keys and ciphertext; it never decrypts and has no code
-- path that could.
--
-- Every write that changes who can read goes through one function here,
-- so it happens in one transaction. All functions are service-role only.

-- 1. The form's encryption settings (null: never set up).
--    { enabled, scope: chosen|whole, questionIds: [], relockMinutes,
--      acknowledged, changedAt }
alter table public.forms
  add column encryption jsonb
    check (encryption is null or jsonb_typeof(encryption) = 'object');

-- 2. Each member's personal key, per workspace. The private key is
--    AES-GCM encrypted with a key derived from their passphrase
--    (PBKDF2-SHA-256); the passphrase never reaches the server.
create table public.member_keys (
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  member_id uuid not null references public.profiles(id) on delete cascade,
  public_key jsonb not null check (jsonb_typeof(public_key) = 'object'),
  encrypted_private_key bytea not null check (octet_length(encrypted_private_key) between 32 and 4096),
  kdf_salt bytea not null check (octet_length(kdf_salt) = 16),
  kdf_iterations int not null default 600000 check (kdf_iterations >= 600000),
  iv bytea not null check (octet_length(iv) = 12),
  fingerprint text not null check (fingerprint ~ '^[0-9A-F]{4}( [0-9A-F]{4}){3}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (workspace_id, member_id)
);

-- 3. The form's key pairs, one active at a time. Old versions stay
--    (retired) so earlier responses can still be read.
create table public.form_keys (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  form_id uuid not null references public.forms(id) on delete cascade,
  version int not null check (version >= 1),
  public_key jsonb not null check (jsonb_typeof(public_key) = 'object'),
  fingerprint text not null check (fingerprint ~ '^[0-9A-F]{4}( [0-9A-F]{4}){3}$'),
  status text not null default 'active' check (status in ('active', 'retired')),
  retired_at timestamptz,
  created_by uuid not null,
  created_at timestamptz not null default now(),
  unique (form_id, version)
);
create unique index form_keys_one_active on public.form_keys (form_id) where status = 'active';

-- 4. The form's private key, wrapped for each member who may read.
create table public.form_key_grants (
  form_key_id uuid not null references public.form_keys(id) on delete cascade,
  workspace_id uuid not null references public.workspaces(id) on delete cascade,
  member_id uuid not null references public.profiles(id) on delete cascade,
  wrapped_private_key bytea not null check (octet_length(wrapped_private_key) between 32 and 4096),
  wrap_epk jsonb not null check (jsonb_typeof(wrap_epk) = 'object'),
  wrap_iv bytea not null check (octet_length(wrap_iv) = 12),
  granted_by uuid not null,
  created_at timestamptz not null default now(),
  primary key (form_key_id, member_id)
);
create index form_key_grants_member on public.form_key_grants (workspace_id, member_id);

-- 5. The ciphertext envelope and which questions it holds.
--    Question ids are text in this codebase (not uuids).
alter table public.responses
  add column encrypted_payload jsonb
    check (encrypted_payload is null or jsonb_typeof(encrypted_payload) = 'object'),
  add column encrypted_question_ids text[];

-- A completed response's ciphertext never changes.
create or replace function private.encrypted_payload_frozen()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.status = 'completed'
     and (new.encrypted_payload is distinct from old.encrypted_payload
          or new.encrypted_question_ids is distinct from old.encrypted_question_ids) then
    raise exception 'encrypted_payload_frozen' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger responses_encrypted_payload_frozen
  before update of encrypted_payload, encrypted_question_ids on public.responses
  for each row execute function private.encrypted_payload_frozen();

-- 6. Leaving the workspace ends encryption access there.
create or replace function private.encryption_member_left()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.form_key_grants
   where workspace_id = old.workspace_id and member_id = old.user_id;
  delete from public.member_keys
   where workspace_id = old.workspace_id and member_id = old.user_id;
  return old;
end;
$$;
create trigger encryption_member_left
  after delete on public.workspace_members
  for each row execute function private.encryption_member_left();
revoke all on function private.encryption_member_left() from public, anon, authenticated;
revoke all on function private.encrypted_payload_frozen() from public, anon, authenticated;

-- 7. Writes. Keys arrive as base64 inside jsonb.

-- A member's personal key: 'setup' (first time), 'rewrap' (new
-- passphrase or a recovery-file restore: the same key pair) or 'reset'
-- (a new key pair: every grant made to the old one is gone).
create or replace function public.encryption_save_member_key(
  p_workspace_id uuid,
  p_member_id uuid,
  p_key jsonb,
  p_mode text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_removed int := 0;
  v_existing jsonb;
begin
  if not exists (
    select 1 from public.workspace_members
     where workspace_id = p_workspace_id and user_id = p_member_id
  ) then
    raise exception 'not_a_member';
  end if;
  select public_key into v_existing from public.member_keys
   where workspace_id = p_workspace_id and member_id = p_member_id
   for update;
  if p_mode = 'setup' then
    if v_existing is not null then
      raise exception 'key_exists';
    end if;
    insert into public.member_keys (workspace_id, member_id, public_key,
        encrypted_private_key, kdf_salt, kdf_iterations, iv, fingerprint)
    values (p_workspace_id, p_member_id, p_key->'publicKey',
        decode(p_key->>'encryptedPrivateKey', 'base64'), decode(p_key->>'salt', 'base64'),
        (p_key->>'iterations')::int, decode(p_key->>'iv', 'base64'), p_key->>'fingerprint');
  elsif p_mode = 'rewrap' then
    if v_existing is null then
      raise exception 'no_key';
    end if;
    if v_existing <> p_key->'publicKey' then
      raise exception 'different_key';
    end if;
    update public.member_keys
       set encrypted_private_key = decode(p_key->>'encryptedPrivateKey', 'base64'),
           kdf_salt = decode(p_key->>'salt', 'base64'),
           kdf_iterations = (p_key->>'iterations')::int,
           iv = decode(p_key->>'iv', 'base64'),
           updated_at = now()
     where workspace_id = p_workspace_id and member_id = p_member_id;
  elsif p_mode = 'reset' then
    delete from public.form_key_grants
     where workspace_id = p_workspace_id and member_id = p_member_id;
    get diagnostics v_removed = row_count;
    delete from public.member_keys
     where workspace_id = p_workspace_id and member_id = p_member_id;
    insert into public.member_keys (workspace_id, member_id, public_key,
        encrypted_private_key, kdf_salt, kdf_iterations, iv, fingerprint)
    values (p_workspace_id, p_member_id, p_key->'publicKey',
        decode(p_key->>'encryptedPrivateKey', 'base64'), decode(p_key->>'salt', 'base64'),
        (p_key->>'iterations')::int, decode(p_key->>'iv', 'base64'), p_key->>'fingerprint');
  else
    raise exception 'bad_mode';
  end if;
  return jsonb_build_object('removedGrants', v_removed);
end;
$$;

-- A new form key pair (turning encryption on, or "Rotate the form
-- key"): the active one is retired, the new one shared with each member
-- in p_grants, and the settings saved, all at once.
create or replace function public.encryption_new_form_key(
  p_form_id uuid,
  p_actor uuid,
  p_key jsonb,
  p_grants jsonb,
  p_settings jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws uuid;
  v_version int;
  v_id uuid;
  v_grant jsonb;
begin
  select workspace_id into v_ws from public.forms where id = p_form_id for update;
  if v_ws is null then
    raise exception 'form_not_found';
  end if;
  if jsonb_typeof(p_grants) <> 'array' or jsonb_array_length(p_grants) = 0 then
    raise exception 'no_readers';
  end if;
  update public.form_keys set status = 'retired', retired_at = now()
   where form_id = p_form_id and status = 'active';
  select coalesce(max(version), 0) + 1 into v_version
    from public.form_keys where form_id = p_form_id;
  insert into public.form_keys (workspace_id, form_id, version, public_key, fingerprint, created_by)
  values (v_ws, p_form_id, v_version, p_key->'publicKey', p_key->>'fingerprint', p_actor)
  returning id into v_id;
  for v_grant in select * from jsonb_array_elements(p_grants) loop
    if not exists (
      select 1 from public.member_keys
       where workspace_id = v_ws and member_id = (v_grant->>'memberId')::uuid
    ) then
      raise exception 'member_without_key';
    end if;
    insert into public.form_key_grants (form_key_id, workspace_id, member_id,
        wrapped_private_key, wrap_epk, wrap_iv, granted_by)
    values (v_id, v_ws, (v_grant->>'memberId')::uuid,
        decode(v_grant->>'wrapped', 'base64'), v_grant->'epk',
        decode(v_grant->>'iv', 'base64'), p_actor);
  end loop;
  if p_settings is not null then
    update public.forms set encryption = p_settings where id = p_form_id;
  end if;
  return jsonb_build_object('id', v_id, 'version', v_version);
end;
$$;

-- Sharing the form's keys (every version the sharer holds) with more
-- members.
create or replace function public.encryption_add_grants(
  p_form_id uuid,
  p_actor uuid,
  p_grants jsonb
)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws uuid;
  v_grant jsonb;
  v_count int := 0;
  v_added int;
begin
  select workspace_id into v_ws from public.forms where id = p_form_id;
  if v_ws is null then
    raise exception 'form_not_found';
  end if;
  for v_grant in select * from jsonb_array_elements(p_grants) loop
    if not exists (
      select 1 from public.form_keys
       where id = (v_grant->>'formKeyId')::uuid and form_id = p_form_id
    ) then
      raise exception 'wrong_form_key';
    end if;
    if not exists (
      select 1 from public.member_keys
       where workspace_id = v_ws and member_id = (v_grant->>'memberId')::uuid
    ) then
      raise exception 'member_without_key';
    end if;
    insert into public.form_key_grants (form_key_id, workspace_id, member_id,
        wrapped_private_key, wrap_epk, wrap_iv, granted_by)
    values ((v_grant->>'formKeyId')::uuid, v_ws, (v_grant->>'memberId')::uuid,
        decode(v_grant->>'wrapped', 'base64'), v_grant->'epk',
        decode(v_grant->>'iv', 'base64'), p_actor)
    -- A copy the member already holds is never replaced: the server
    -- can't tell a good wrap from a bad one. (A key reset deletes the
    -- member's copies first, so sharing again after one still works.)
    on conflict (form_key_id, member_id) do nothing;
    get diagnostics v_added = row_count;
    v_count := v_count + v_added;
  end loop;
  return v_count;
end;
$$;

-- Removing a member's access: every wrapped copy for this form goes.
-- The last reader of the active key can't be removed.
create or replace function public.encryption_remove_access(
  p_form_id uuid,
  p_member_id uuid
)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_active uuid;
  v_others int;
  v_removed int;
begin
  perform 1 from public.forms where id = p_form_id for update;
  select id into v_active from public.form_keys
   where form_id = p_form_id and status = 'active';
  if v_active is not null then
    select count(*) into v_others from public.form_key_grants
     where form_key_id = v_active and member_id <> p_member_id;
    if v_others = 0 then
      raise exception 'last_reader';
    end if;
  end if;
  delete from public.form_key_grants g
   using public.form_keys k
   where g.form_key_id = k.id and k.form_id = p_form_id and g.member_id = p_member_id;
  get diagnostics v_removed = row_count;
  return v_removed;
end;
$$;

-- 8. Reads with bytes as base64: a member's own key and their grants
--    for one form (or none).
create or replace function public.encryption_keyring(
  p_workspace_id uuid,
  p_member_id uuid,
  p_form_id uuid default null
)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'memberKey', (
      select jsonb_build_object(
        'publicKey', m.public_key,
        'encryptedPrivateKey', encode(m.encrypted_private_key, 'base64'),
        'salt', encode(m.kdf_salt, 'base64'),
        'iterations', m.kdf_iterations,
        'iv', encode(m.iv, 'base64'),
        'fingerprint', m.fingerprint,
        'createdAt', m.created_at)
        from public.member_keys m
       where m.workspace_id = p_workspace_id and m.member_id = p_member_id),
    'grants', coalesce((
      select jsonb_agg(jsonb_build_object(
          'formKeyId', k.id,
          'version', k.version,
          'status', k.status,
          'wrapped', encode(g.wrapped_private_key, 'base64'),
          'epk', g.wrap_epk,
          'iv', encode(g.wrap_iv, 'base64')) order by k.version)
        from public.form_key_grants g
        join public.form_keys k on k.id = g.form_key_id
       where p_form_id is not null and k.form_id = p_form_id
         and k.workspace_id = p_workspace_id and g.member_id = p_member_id), '[]'::jsonb)
  );
$$;

revoke all on function public.encryption_save_member_key(uuid, uuid, jsonb, text)
  from public, anon, authenticated;
revoke all on function public.encryption_new_form_key(uuid, uuid, jsonb, jsonb, jsonb)
  from public, anon, authenticated;
revoke all on function public.encryption_add_grants(uuid, uuid, jsonb)
  from public, anon, authenticated;
revoke all on function public.encryption_remove_access(uuid, uuid)
  from public, anon, authenticated;
revoke all on function public.encryption_keyring(uuid, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.encryption_save_member_key(uuid, uuid, jsonb, text) to service_role;
grant execute on function public.encryption_new_form_key(uuid, uuid, jsonb, jsonb, jsonb) to service_role;
grant execute on function public.encryption_add_grants(uuid, uuid, jsonb) to service_role;
grant execute on function public.encryption_remove_access(uuid, uuid) to service_role;
grant execute on function public.encryption_keyring(uuid, uuid, uuid) to service_role;

-- 9. RLS. Members see every member's public key and fingerprint (never
--    another's encrypted private key: those columns aren't granted), the
--    form keys, and only their own grants. The server writes.
alter table public.member_keys enable row level security;
alter table public.form_keys enable row level security;
alter table public.form_key_grants enable row level security;
create policy "member_keys: members read" on public.member_keys
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "form_keys: members read" on public.form_keys
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "form_key_grants: own read" on public.form_key_grants
  for select to authenticated
  using (member_id = (select auth.uid()) and public.is_workspace_member(workspace_id));
create policy "mfa: second factor when enrolled" on public.member_keys as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.form_keys as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.form_key_grants as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
revoke all on public.member_keys, public.form_keys, public.form_key_grants from anon, authenticated;
grant select (workspace_id, member_id, public_key, fingerprint, created_at)
  on public.member_keys to authenticated;
grant select on public.form_keys, public.form_key_grants to authenticated;
grant all on public.member_keys, public.form_keys, public.form_key_grants to service_role;
