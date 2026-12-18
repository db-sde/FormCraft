-- P3 spec 51: AI chat-agent forms.
--
-- A form can be shown as a chat. The server keeps each chat's state
-- (current question, answers, follow-ups used, credits used) in
-- chat_sessions and every message in chat_messages. The model only words
-- the questions and reads the answers; the server decides what comes
-- next, checks every value and saves one normal response at the end.
--
-- Credits come from the workspace's monthly AI credits (usage_counters,
-- metric ai_credits), the same balance P2 spec 10 spends, through
-- ai_begin with the 'form_chat' AI feature. There is no separate ledger
-- table in this codebase: each model call's row in private.ai_usage
-- (feature form_chat) is the "source = chat" record, and the session's
-- credits_used is the per-chat total.

-- 1. The form's chat settings (null: a classic form).
alter table public.forms
  add column chat_agent jsonb
    check (chat_agent is null or jsonb_typeof(chat_agent) = 'object');

-- 2. Chats.
create table public.chat_sessions (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  form_id uuid not null references public.forms (id) on delete cascade,
  -- The version the chat asks from (the draft, for the settings preview).
  form_version_id uuid references public.form_versions (id) on delete set null,
  -- sha256 of the browser's chat token.
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  -- { path, current, answers, sources, followUps, offTopic, failures,
  --   inline, phase }: see src/domains/chat-forms/engine.ts.
  state jsonb not null default '{}' check (jsonb_typeof(state) = 'object'),
  replies int not null default 0 check (replies >= 0),
  credits_used int not null default 0 check (credits_used >= 0),
  status text not null default 'open'
    check (status in ('open', 'classic', 'submitted', 'ended')),
  -- Kept once true, so a response finished in the classic form still
  -- says it began as a chat (chat_switched_to_classic in exports).
  switched_to_classic boolean not null default false,
  classic_reason text check (classic_reason in (
    'asked', 'model', 'replies', 'credits', 'form_cap', 'workspace_credits',
    'off_topic', 'stopped', 'abuse')),
  -- The settings' live preview ("Test chat · uses credits"): no response,
  -- started by a member.
  is_test boolean not null default false,
  created_by uuid references auth.users (id) on delete set null,
  -- One turn at a time: a turn holds the session until this moment.
  busy_until timestamptz,
  -- The turn that holds it. A turn saves only while it still holds the
  -- session: switching to the classic form (or a new turn after this one
  -- ran out of time) takes it away, and the late turn changes nothing.
  turn_id uuid,
  -- The response the chat fills. Deleting the response deletes its
  -- transcript, so transcripts follow the response's retention and
  -- deletion rules.
  response_id uuid references public.responses (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (is_test or response_id is not null)
);
create unique index chat_sessions_response_idx on public.chat_sessions (response_id)
  where response_id is not null;
create index chat_sessions_form_created_idx on public.chat_sessions (form_id, created_at);
create index chat_sessions_workspace_idx on public.chat_sessions (workspace_id);

create table public.chat_messages (
  session_id uuid not null references public.chat_sessions (id) on delete cascade,
  seq int not null check (seq >= 1),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  role text not null check (role in ('agent', 'respondent')),
  body text not null check (char_length(body) <= 2000),
  -- Values accepted from this message: [{ field, value }].
  extracted jsonb check (extracted is null or jsonb_typeof(extracted) = 'array'),
  created_at timestamptz not null default now(),
  primary key (session_id, seq)
);
create index chat_messages_workspace_idx on public.chat_messages (workspace_id);

-- 3. Who reads them: members who may see responses (transcripts hold
-- answers), and only where they may see the response itself (its RLS
-- hides confidential forms). Written by the server only.
alter table public.chat_sessions enable row level security;
alter table public.chat_messages enable row level security;
create policy "chat_sessions: response readers" on public.chat_sessions
  for select to authenticated using (
    public.has_permission(workspace_id, 'view_responses')
    and (response_id is null
         or exists (select 1 from public.responses r where r.id = response_id)));
create policy "chat_messages: response readers" on public.chat_messages
  for select to authenticated using (
    exists (select 1 from public.chat_sessions s where s.id = session_id));
create policy "mfa: second factor when enrolled" on public.chat_sessions as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "mfa: second factor when enrolled" on public.chat_messages as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
revoke all on public.chat_sessions, public.chat_messages from anon, authenticated;
grant select on public.chat_sessions, public.chat_messages to authenticated;
grant all on public.chat_sessions, public.chat_messages to service_role;

-- 4. The AI feature, so staff can switch it off or give it its own model.
insert into private.ai_settings (feature) values ('form_chat')
  on conflict (feature) do nothing;

-- 5. One turn at a time. Takes the session for 30 seconds (the model has
-- 8) under a new turn id, or says why not: not_found, busy, closed.
create function public.chat_claim_turn(p_session_id uuid, p_token_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.chat_sessions;
begin
  update public.chat_sessions
     set busy_until = now() + interval '30 seconds',
         turn_id = gen_random_uuid()
   where id = p_session_id
     and token_hash = p_token_hash
     and status in ('open', 'classic')
     and (busy_until is null or busy_until < now())
  returning * into v_row;
  if found then
    return jsonb_build_object('ok', true, 'session', to_jsonb(v_row));
  end if;
  select * into v_row from public.chat_sessions
   where id = p_session_id and token_hash = p_token_hash;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'not_found');
  end if;
  if v_row.status not in ('open', 'classic') then
    return jsonb_build_object('ok', false, 'code', 'closed');
  end if;
  return jsonb_build_object('ok', false, 'code', 'busy');
end;
$$;

-- Saves a turn in one statement: both messages (numbered after the
-- last), the new state, what it cost, and lets the session go. Only the
-- turn that still holds the session saves (p_turn_id; null for the
-- greeting of a chat no turn has taken yet): after a switch to the
-- classic form mid-turn, or a newer turn, the late one only records the
-- credit it already spent. A submitted chat takes nothing more. Returns
-- the first new message's number (null when refused).
create function public.chat_save_turn(
  p_session_id uuid,
  p_messages jsonb,
  p_state jsonb,
  p_replies int,
  p_credits int,
  p_status text,
  p_classic_reason text default null,
  p_turn_id uuid default null
)
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row public.chat_sessions;
  v_seq int;
  v_msg jsonb;
  v_first int;
begin
  if p_status not in ('open', 'classic', 'ended') then
    raise exception 'bad chat status %', p_status using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_messages, '[]'::jsonb)) <> 'array' then
    raise exception 'messages must be an array' using errcode = '22023';
  end if;
  select * into v_row from public.chat_sessions where id = p_session_id for update;
  if not found then
    return null;
  end if;
  if v_row.status = 'submitted' or v_row.turn_id is distinct from p_turn_id then
    -- The model was paid for: the chat's own count still says so.
    update public.chat_sessions
       set replies = replies + greatest(coalesce(p_replies, 0), 0),
           credits_used = credits_used + greatest(coalesce(p_credits, 0), 0),
           updated_at = now()
     where id = p_session_id
       and (coalesce(p_replies, 0) > 0 or coalesce(p_credits, 0) > 0);
    return null;
  end if;
  select coalesce(max(seq), 0) into v_seq
    from public.chat_messages where session_id = p_session_id;
  v_first := v_seq + 1;
  for v_msg in select value from jsonb_array_elements(coalesce(p_messages, '[]'::jsonb)) loop
    v_seq := v_seq + 1;
    insert into public.chat_messages (session_id, seq, workspace_id, role, body, extracted)
    values (p_session_id, v_seq, v_row.workspace_id, v_msg ->> 'role',
            left(v_msg ->> 'body', 2000),
            case when jsonb_typeof(v_msg -> 'extracted') = 'array'
                 then v_msg -> 'extracted' end);
  end loop;
  update public.chat_sessions
     set state = coalesce(p_state, state),
         replies = replies + greatest(coalesce(p_replies, 0), 0),
         credits_used = credits_used + greatest(coalesce(p_credits, 0), 0),
         status = p_status,
         switched_to_classic = switched_to_classic or p_status = 'classic',
         classic_reason = coalesce(p_classic_reason, classic_reason),
         busy_until = null,
         turn_id = null,
         updated_at = now()
   where id = p_session_id;
  return v_first;
end;
$$;

-- Credits this form's chats used this month (live chats only), for the
-- owner's monthly cap.
create function public.chat_form_credits_this_month(p_form_id uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(credits_used), 0)::bigint
    from public.chat_sessions
   where form_id = p_form_id
     and not is_test
     and created_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc';
$$;

-- Whether a form is encrypted (P3 spec 38): its answers can't be read by
-- the server, so it can't be a chat. Spec 38 adds public.form_keys; until
-- it's there no form is encrypted. Spec 38 may replace this body.
create function public.chat_form_encrypted(p_form_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_found boolean;
begin
  if to_regclass('public.form_keys') is null then
    return false;
  end if;
  execute 'select exists (select 1 from public.form_keys where form_id = $1 and status = ''active'')'
    into v_found using p_form_id;
  return coalesce(v_found, false);
end;
$$;

-- Unfinished chats on forms that keep nothing unfinished. A form with
-- "Save partial responses" off stores nothing before the final submit
-- (migration 15), and "Don't keep transcripts" keeps only the values.
-- A chat must hold its messages and answers while it runs, so once it
-- has been idle this long and wasn't submitted: with partials off, its
-- messages and answers go and it ends (the respondent can still finish
-- in the classic form); with transcripts off, its messages go and it
-- ends. Run daily by the retention cron. Returns how many it cleared.
create function public.chat_forget_idle(p_idle interval default interval '24 hours')
returns int
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count int;
begin
  with idle as (
    select s.id, not f.save_partial_responses as forget_answers
      from public.chat_sessions s
      join public.forms f on f.id = s.form_id
     where s.status in ('open', 'classic', 'ended')
       and not s.is_test
       and s.updated_at < now() - p_idle
       and (not f.save_partial_responses
            or f.chat_agent ->> 'keepTranscripts' = 'false')
       and (exists (select 1 from public.chat_messages m where m.session_id = s.id)
            or (not f.save_partial_responses
                and coalesce(s.state -> 'answers', '{}'::jsonb) <> '{}'::jsonb))
  ),
  gone as (
    delete from public.chat_messages m using idle where m.session_id = idle.id
  ),
  cleared as (
    update public.chat_sessions s
       set state = case when idle.forget_answers
                        then s.state || jsonb_build_object('answers', '{}'::jsonb,
                                                           'sources', '{}'::jsonb)
                        else s.state end,
           status = 'ended',
           busy_until = null,
           turn_id = null,
           updated_at = now()
      from idle
     where s.id = idle.id
    returning s.id
  )
  select count(*) into v_count from cleared;
  return v_count;
end;
$$;

revoke all on function public.chat_claim_turn(uuid, text) from public, anon, authenticated;
revoke all on function public.chat_save_turn(uuid, jsonb, jsonb, int, int, text, text, uuid)
  from public, anon, authenticated;
revoke all on function public.chat_form_credits_this_month(uuid) from public, anon, authenticated;
revoke all on function public.chat_form_encrypted(uuid) from public, anon, authenticated;
revoke all on function public.chat_forget_idle(interval) from public, anon, authenticated;
grant execute on function public.chat_claim_turn(uuid, text) to service_role;
grant execute on function public.chat_save_turn(uuid, jsonb, jsonb, int, int, text, text, uuid)
  to service_role;
grant execute on function public.chat_form_credits_this_month(uuid) to service_role;
grant execute on function public.chat_form_encrypted(uuid) to service_role;
grant execute on function public.chat_forget_idle(interval) to service_role;

-- 6. Submitting the response closes its chat; with "Don't keep
-- transcripts" its messages go and only the values stay.
create function private.chat_on_response_completed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session uuid;
begin
  update public.chat_sessions
     set status = 'submitted', busy_until = null, updated_at = now()
   where response_id = new.id and status in ('open', 'classic', 'ended')
  returning id into v_session;
  if v_session is not null and exists (
    select 1 from public.forms f
     where f.id = new.form_id
       and f.chat_agent ->> 'keepTranscripts' = 'false') then
    delete from public.chat_messages where session_id = v_session;
  end if;
  return null;
end;
$$;
revoke all on function private.chat_on_response_completed() from public, anon, authenticated;

create trigger responses_chat_on_complete
  after update of status on public.responses
  for each row
  when (new.status = 'completed' and old.status is distinct from 'completed')
  execute function private.chat_on_response_completed();
