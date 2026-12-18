-- P3 spec 58: gamification.
--
-- 1. reward_games: one row per form with its Rewards settings: points
--    and badges while answering (Starter and up) and, when `kind` is
--    set, the end reward game (spin the wheel or scratch card, Pro and
--    up) with who can play, the end date, the age check, the terms and
--    the promoter's legal tick. A game is only played once `live_at` is
--    set, which the publish checks do.
-- 2. reward_prizes: 2 to 8 slices, one of them "No prize this time".
--    Chances in hundredths of a percent; optional stock; a coupon code
--    for everyone or a pool of unique codes.
-- 3. reward_codes: the pools. A code belongs to the play that won it.
-- 4. reward_plays: one per response, with the number drawn and a
--    snapshot of the chances and stock at that moment.
-- 5. responses.game_points and badges: recomputed by the server from the
--    saved answers at submit.
-- 6. reward_play(): the draw, in one transaction, after the response is
--    completed. reward_add_codes(): pools, duplicates dropped.
--
-- Plans: `game_points` (Starter and up) and `reward_games` (Pro and up)
-- are added by the merged plan update (scripts/plan-sql.ts).

-- ---------------------------------------------------------------------
-- 1. Games.
-- ---------------------------------------------------------------------
create table public.reward_games (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  form_id uuid not null unique references public.forms (id) on delete cascade,
  -- Null: no reward at the end (points and badges may still be on).
  kind text check (kind in ('wheel', 'scratch')),
  -- Points and badges (src/domains/gamification/points.ts validates it).
  points jsonb not null default '{}'::jsonb,
  limit_by text not null default 'email' check (limit_by in ('email', 'browser', 'response')),
  ends_at timestamptz,
  age_check boolean not null default false,
  terms_url text check (char_length(terms_url) <= 2000),
  promoter_name text check (char_length(promoter_name) <= 120),
  promoter_address text check (char_length(promoter_address) <= 300),
  legal_ack_by uuid references auth.users (id) on delete set null,
  legal_ack_name text check (char_length(legal_ack_name) <= 200),
  legal_ack_at timestamptz,
  -- Per-form salt for email and browser hashes.
  salt text not null default replace(gen_random_uuid()::text, '-', ''),
  -- Set when the publish checks passed; new plays only while set.
  live_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users (id) on delete set null
);
create index reward_games_workspace on public.reward_games (workspace_id);

-- ---------------------------------------------------------------------
-- 2. Prizes.
-- ---------------------------------------------------------------------
create table public.reward_prizes (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  game_id uuid not null references public.reward_games (id) on delete cascade,
  label text not null check (char_length(label) between 1 and 40),
  -- Hundredths of a percent: 10000 is 100%.
  chance_bp int not null check (chance_bp between 0 and 10000),
  is_no_prize boolean not null default false,
  stock int check (stock is null or stock >= 0),
  given int not null default 0 check (given >= 0),
  code_mode text not null default 'none' check (code_mode in ('none', 'fixed', 'pool')),
  fixed_code text check (char_length(fixed_code) between 1 and 40),
  position int not null check (position between 0 and 7),
  -- When it ran out (stock or pool), and when the owners were told.
  out_at timestamptz,
  out_notified_at timestamptz,
  check (not is_no_prize or (stock is null and code_mode = 'none')),
  check (code_mode <> 'fixed' or fixed_code is not null)
);
create index reward_prizes_game on public.reward_prizes (game_id, position);
create unique index reward_prizes_one_no_prize on public.reward_prizes (game_id)
  where is_no_prize;

-- ---------------------------------------------------------------------
-- 3. Code pools.
-- ---------------------------------------------------------------------
create table public.reward_codes (
  id bigint generated always as identity primary key,
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  prize_id uuid not null references public.reward_prizes (id) on delete cascade,
  code text not null check (char_length(code) between 1 and 40),
  play_id uuid,
  used_at timestamptz,
  unique (prize_id, code)
);
create index reward_codes_free on public.reward_codes (prize_id, id) where play_id is null;

-- ---------------------------------------------------------------------
-- 4. Plays.
-- ---------------------------------------------------------------------
create table public.reward_plays (
  id uuid primary key default gen_random_uuid(),
  workspace_id uuid not null references public.workspaces (id) on delete cascade,
  form_id uuid not null references public.forms (id) on delete cascade,
  game_id uuid not null references public.reward_games (id) on delete cascade,
  response_id uuid not null unique references public.responses (id) on delete cascade,
  -- The game as it was played: a reload shows the same wheel or card
  -- even after the game is stopped (its kind goes back to null).
  kind text not null check (kind in ('wheel', 'scratch')),
  prize_id uuid references public.reward_prizes (id) on delete set null,
  -- The prize's name when it was won (prizes can be renamed later).
  prize_label text not null,
  is_no_prize boolean not null default false,
  code text,
  email_hash text,
  browser_hash text,
  drawn int not null check (drawn between 0 and 9999),
  odds jsonb not null,
  is_test boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index reward_plays_email on public.reward_plays (form_id, email_hash)
  where email_hash is not null and not is_test;
create unique index reward_plays_browser on public.reward_plays (form_id, browser_hash)
  where browser_hash is not null and not is_test;
create index reward_plays_form on public.reward_plays (form_id, created_at desc);
create index reward_plays_prize on public.reward_plays (prize_id);
create index reward_plays_game on public.reward_plays (game_id);

-- ---------------------------------------------------------------------
-- RLS: members read; every write goes through the server after a
-- permission check (service role).
-- ---------------------------------------------------------------------
alter table public.reward_games enable row level security;
alter table public.reward_prizes enable row level security;
alter table public.reward_codes enable row level security;
alter table public.reward_plays enable row level security;

create policy "reward_games: members read" on public.reward_games
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "mfa: second factor when enrolled" on public.reward_games as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "reward_prizes: members read" on public.reward_prizes
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "mfa: second factor when enrolled" on public.reward_prizes as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "reward_codes: members read" on public.reward_codes
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "mfa: second factor when enrolled" on public.reward_codes as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));
create policy "reward_plays: members read" on public.reward_plays
  for select to authenticated using (public.is_workspace_member(workspace_id));
create policy "mfa: second factor when enrolled" on public.reward_plays as restrictive
  for all to authenticated using ((select public.mfa_satisfied())) with check ((select public.mfa_satisfied()));

revoke all on public.reward_games, public.reward_prizes, public.reward_codes, public.reward_plays
  from anon, authenticated;
grant select on public.reward_games, public.reward_prizes, public.reward_codes, public.reward_plays
  to authenticated;

-- ---------------------------------------------------------------------
-- 5. Points and badges on the response.
-- ---------------------------------------------------------------------
alter table public.responses
  add column game_points int check (game_points is null or game_points >= 0),
  add column badges text[];

-- ---------------------------------------------------------------------
-- 6. The draw.
--
-- Called by the server after the response is completed, with a number
-- from crypto.randomInt(0, 10000). One play per response: calling it
-- again returns the same play. Out-of-stock prizes (stock used up, or an
-- empty pool) give their share to "No prize". A test response shows a
-- real result, hands out TEST-0000 and uses no stock.
-- ---------------------------------------------------------------------
create function public.reward_play(
  p_response_id uuid,
  p_drawn int,
  p_email_hash text,
  p_browser_hash text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_play public.reward_plays;
  r record;
  g public.reward_games;
  p record;
  v_test boolean;
  v_odds jsonb := '[]'::jsonb;
  v_moved int := 0;
  v_cum int := 0;
  v_bp int;
  v_chosen uuid;
  v_label text;
  v_no_prize boolean;
  v_code text;
  v_mode text;
  v_fixed text;
  v_code_id bigint;
  v_ran_out boolean := false;
  v_left int;
begin
  if p_drawn is null or p_drawn < 0 or p_drawn > 9999 then
    raise exception 'drawn out of range';
  end if;
  -- A play is tied to its response and can't be repeated.
  select * into v_play from public.reward_plays where response_id = p_response_id;
  if found then
    return jsonb_build_object('status', 'played', 'repeat', true, 'play_id', v_play.id,
      'kind', v_play.kind,
      'prize_id', v_play.prize_id, 'label', v_play.prize_label,
      'no_prize', v_play.is_no_prize, 'code', v_play.code,
      'test', v_play.is_test, 'ran_out', false);
  end if;

  select resp.form_id, resp.status, resp.is_test, resp.is_preview, resp.spam_suspected,
         f.workspace_id, f.payment_config
    into r
    from public.responses resp
    join public.forms f on f.id = resp.form_id
   where resp.id = p_response_id;
  if not found or r.status <> 'completed' or r.spam_suspected then
    return jsonb_build_object('status', 'not_completed');
  end if;
  -- Playing must be free.
  if r.payment_config is not null then
    return jsonb_build_object('status', 'no_game');
  end if;
  v_test := r.is_test or r.is_preview;

  -- One play at a time per game: the game row, then its prizes.
  select * into g from public.reward_games
   where form_id = r.form_id and kind is not null and live_at is not null
   for update;
  if not found or (g.ends_at is not null and g.ends_at <= now()) then
    return jsonb_build_object('status', 'no_game');
  end if;

  if not v_test then
    if p_email_hash is not null and exists (
      select 1 from public.reward_plays
       where form_id = r.form_id and email_hash = p_email_hash and not is_test) then
      return jsonb_build_object('status', 'already_played', 'by', 'email');
    end if;
    if p_browser_hash is not null and exists (
      select 1 from public.reward_plays
       where form_id = r.form_id and browser_hash = p_browser_hash and not is_test) then
      return jsonb_build_object('status', 'already_played', 'by', 'browser');
    end if;
  end if;

  perform 1 from public.reward_prizes where game_id = g.id for update;

  -- Out of stock: its share goes to "No prize".
  select coalesce(sum(pr.chance_bp), 0) into v_moved
    from public.reward_prizes pr
   where pr.game_id = g.id and not pr.is_no_prize
     and ((pr.stock is not null and pr.given >= pr.stock)
       or (pr.code_mode = 'pool' and not exists (
             select 1 from public.reward_codes c where c.prize_id = pr.id and c.play_id is null)));

  for p in
    select pr.*,
      case when pr.code_mode = 'pool' then
        (select count(*) from public.reward_codes c where c.prize_id = pr.id and c.play_id is null)::int
      end as codes_left,
      (pr.is_no_prize or not ((pr.stock is not null and pr.given >= pr.stock)
        or (pr.code_mode = 'pool' and not exists (
              select 1 from public.reward_codes c where c.prize_id = pr.id and c.play_id is null))))
        as available
      from public.reward_prizes pr
     where pr.game_id = g.id
     order by pr.position, pr.id
  loop
    v_bp := case
      when p.is_no_prize then p.chance_bp + v_moved
      when p.available then p.chance_bp
      else 0 end;
    v_odds := v_odds || jsonb_build_object('prize_id', p.id, 'label', p.label,
      'base_bp', p.chance_bp, 'bp', v_bp, 'stock', p.stock, 'given', p.given,
      'codes_left', p.codes_left, 'available', p.available, 'no_prize', p.is_no_prize);
    if v_chosen is null and v_bp > 0 and p_drawn < v_cum + v_bp then
      v_chosen := p.id;
      v_label := p.label;
      v_no_prize := p.is_no_prize;
      v_mode := p.code_mode;
      v_fixed := p.fixed_code;
    end if;
    v_cum := v_cum + v_bp;
  end loop;

  -- Chances short of 100% (the publish checks don't allow it): the rest
  -- is "No prize".
  if v_chosen is null then
    select id, label into v_chosen, v_label
      from public.reward_prizes where game_id = g.id and is_no_prize;
    if not found then
      return jsonb_build_object('status', 'no_game');
    end if;
    v_no_prize := true;
    v_mode := 'none';
  end if;

  if v_test then
    v_code := case when v_mode in ('fixed', 'pool') then 'TEST-0000' end;
  else
    update public.reward_prizes set given = given + 1 where id = v_chosen;
    if not v_no_prize then
      if v_mode = 'fixed' then
        v_code := v_fixed;
      elsif v_mode = 'pool' then
        select c.id, c.code into v_code_id, v_code
          from public.reward_codes c
         where c.prize_id = v_chosen and c.play_id is null
         order by c.id
         limit 1
         for update skip locked;
      end if;
    end if;
  end if;

  -- The unique indexes are the last word on "once per email" and "once
  -- per browser": a clash raises 23505 and nothing of this play is kept.
  insert into public.reward_plays (workspace_id, form_id, game_id, response_id, kind, prize_id,
      prize_label, is_no_prize, code, email_hash, browser_hash, drawn, odds, is_test)
  values (r.workspace_id, r.form_id, g.id, p_response_id, g.kind, v_chosen, v_label, v_no_prize,
      v_code, case when v_test then null else p_email_hash end,
      case when v_test then null else p_browser_hash end, p_drawn, v_odds, v_test)
  returning * into v_play;

  if v_code_id is not null then
    update public.reward_codes set play_id = v_play.id, used_at = now() where id = v_code_id;
  end if;

  if not v_test and not v_no_prize then
    select case
        when pr.stock is not null and pr.given >= pr.stock then 0
        when pr.code_mode = 'pool' then
          (select count(*) from public.reward_codes c where c.prize_id = pr.id and c.play_id is null)::int
        else null end
      into v_left
      from public.reward_prizes pr where pr.id = v_chosen;
    if v_left = 0 then
      update public.reward_prizes set out_at = now() where id = v_chosen and out_at is null;
      v_ran_out := found;
    end if;
  end if;

  return jsonb_build_object('status', 'played', 'repeat', false, 'play_id', v_play.id,
    'kind', g.kind, 'prize_id', v_chosen, 'label', v_label, 'no_prize', v_no_prize, 'code', v_code,
    'test', v_test, 'ran_out', v_ran_out);
end;
$$;
revoke all on function public.reward_play(uuid, int, text, text) from public, anon, authenticated;
grant execute on function public.reward_play(uuid, int, text, text) to service_role;

-- Codes into a prize's pool: blanks and codes over 40 characters are
-- skipped, duplicates (in the list or already there) dropped, at most
-- 10,000 per prize. New codes put a prize that ran out back on the wheel.
create function public.reward_add_codes(p_prize_id uuid, p_codes text[])
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ws uuid;
  v_mode text;
  v_have int;
  v_unique text[];
  v_new int;
  v_added int;
begin
  select workspace_id, code_mode into v_ws, v_mode
    from public.reward_prizes where id = p_prize_id for update;
  if not found then
    raise exception 'prize not found';
  end if;
  if v_mode <> 'pool' then
    raise exception 'prize has no code pool';
  end if;
  select coalesce(array_agg(distinct c), '{}') into v_unique
    from unnest(p_codes) c where char_length(c) between 1 and 40;
  select count(*) into v_have from public.reward_codes where prize_id = p_prize_id;
  select count(*) into v_new from unnest(v_unique) c
   where not exists (select 1 from public.reward_codes rc
                      where rc.prize_id = p_prize_id and rc.code = c);
  if v_have + v_new > 10000 then
    return jsonb_build_object('added', 0, 'duplicates', 0, 'too_many', true, 'have', v_have);
  end if;
  with ins as (
    insert into public.reward_codes (workspace_id, prize_id, code)
    select v_ws, p_prize_id, c from unnest(v_unique) c
    on conflict (prize_id, code) do nothing
    returning 1
  )
  select count(*) into v_added from ins;
  if v_added > 0 then
    update public.reward_prizes set out_at = null, out_notified_at = null
     where id = p_prize_id and out_at is not null
       and (stock is null or given < stock);
  end if;
  return jsonb_build_object('added', v_added,
    'duplicates', coalesce(array_length(p_codes, 1), 0) - v_added, 'too_many', false,
    'have', v_have + v_added);
end;
$$;
revoke all on function public.reward_add_codes(uuid, text[]) from public, anon, authenticated;
grant execute on function public.reward_add_codes(uuid, text[]) to service_role;

-- Each prize's pool: codes in it and codes left.
create function public.reward_prize_stats(p_game_id uuid)
returns table (prize_id uuid, codes_total int, codes_left int)
language sql
stable
security definer
set search_path = ''
as $$
  select pr.id,
    (select count(*) from public.reward_codes c where c.prize_id = pr.id)::int,
    (select count(*) from public.reward_codes c where c.prize_id = pr.id and c.play_id is null)::int
  from public.reward_prizes pr
  where pr.game_id = p_game_id;
$$;
revoke all on function public.reward_prize_stats(uuid) from public, anon, authenticated;
grant execute on function public.reward_prize_stats(uuid) to service_role;

-- ---------------------------------------------------------------------
-- 7. Saving a game's prizes, in one transaction.
--
-- The Setup tab's prizes replace the game's: removed ones deleted, kept
-- ones updated, new ones added, under the same game-row lock reward_play
-- takes, so no play sees half the change. A live game must still add up
-- to exactly 100% with one "No prize": otherwise nothing is kept.
-- p_prizes: [{id?, label, chance_bp, is_no_prize, stock, code_mode,
-- fixed_code}] in wheel order. Returns the prize ids in that order.
-- ---------------------------------------------------------------------
create function public.reward_save_prizes(p_game_id uuid, p_prizes jsonb)
returns uuid[]
language plpgsql
security definer
set search_path = ''
as $$
declare
  g public.reward_games;
  v_item jsonb;
  v_pos int := 0;
  v_id uuid;
  v_ids uuid[] := '{}';
  v_keep uuid[];
  v_total int;
  v_no_prize int;
begin
  if jsonb_typeof(p_prizes) <> 'array' or jsonb_array_length(p_prizes) > 8 then
    raise exception 'prizes must be an array of at most 8';
  end if;
  select * into g from public.reward_games where id = p_game_id for update;
  if not found then
    raise exception 'game not found';
  end if;
  perform 1 from public.reward_prizes where game_id = g.id for update;

  select coalesce(array_agg((e ->> 'id')::uuid), '{}') into v_keep
    from jsonb_array_elements(p_prizes) e
   where nullif(e ->> 'id', '') is not null;
  if exists (
    select 1 from unnest(v_keep) k
     where not exists (select 1 from public.reward_prizes pr
                        where pr.id = k and pr.game_id = g.id)) then
    raise exception 'prize not on this game';
  end if;
  delete from public.reward_prizes where game_id = g.id and not (id = any (v_keep));
  -- "No prize" may move to another row: clear it first (unique index).
  update public.reward_prizes set is_no_prize = false
   where game_id = g.id and is_no_prize;

  for v_item in select * from jsonb_array_elements(p_prizes)
  loop
    v_id := nullif(v_item ->> 'id', '')::uuid;
    if v_id is not null then
      update public.reward_prizes pr set
        label = v_item ->> 'label',
        chance_bp = (v_item ->> 'chance_bp')::int,
        is_no_prize = coalesce((v_item ->> 'is_no_prize')::boolean, false),
        stock = (v_item ->> 'stock')::int,
        code_mode = coalesce(v_item ->> 'code_mode', 'none'),
        fixed_code = case when v_item ->> 'code_mode' = 'fixed'
                          then v_item ->> 'fixed_code' end,
        position = v_pos,
        -- More stock puts a prize that ran out back on the wheel.
        out_at = case when (v_item ->> 'stock') is null
                        or (v_item ->> 'stock')::int > pr.given
                      then null else pr.out_at end,
        out_notified_at = case when (v_item ->> 'stock') is null
                                 or (v_item ->> 'stock')::int > pr.given
                               then null else pr.out_notified_at end
       where pr.id = v_id;
    else
      insert into public.reward_prizes (workspace_id, game_id, label, chance_bp,
          is_no_prize, stock, code_mode, fixed_code, position)
      values (g.workspace_id, g.id, v_item ->> 'label', (v_item ->> 'chance_bp')::int,
          coalesce((v_item ->> 'is_no_prize')::boolean, false), (v_item ->> 'stock')::int,
          coalesce(v_item ->> 'code_mode', 'none'),
          case when v_item ->> 'code_mode' = 'fixed' then v_item ->> 'fixed_code' end,
          v_pos)
      returning id into v_id;
    end if;
    v_ids := v_ids || v_id;
    v_pos := v_pos + 1;
  end loop;

  if g.kind is not null and g.live_at is not null then
    select coalesce(sum(chance_bp), 0), count(*) filter (where is_no_prize)
      into v_total, v_no_prize
      from public.reward_prizes where game_id = g.id;
    if v_total <> 10000 or v_no_prize <> 1 then
      raise exception 'a live game must add up to 100%% with one No prize';
    end if;
  end if;
  return v_ids;
end;
$$;
revoke all on function public.reward_save_prizes(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.reward_save_prizes(uuid, jsonb) to service_role;

-- ---------------------------------------------------------------------
-- 8. A form moved to another workspace takes its game, prizes, codes
--    and plays with it (RLS reads go by workspace_id).
-- ---------------------------------------------------------------------
create function public.reward_rows_follow_form()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.reward_games set workspace_id = new.workspace_id where form_id = new.id;
  update public.reward_prizes pr set workspace_id = new.workspace_id
    from public.reward_games g
   where g.form_id = new.id and pr.game_id = g.id;
  update public.reward_codes c set workspace_id = new.workspace_id
    from public.reward_prizes pr
    join public.reward_games g on g.id = pr.game_id
   where g.form_id = new.id and c.prize_id = pr.id;
  update public.reward_plays set workspace_id = new.workspace_id where form_id = new.id;
  return new;
end;
$$;
revoke all on function public.reward_rows_follow_form() from public, anon, authenticated;
create trigger reward_rows_follow_form
  after update of workspace_id on public.forms
  for each row when (old.workspace_id is distinct from new.workspace_id)
  execute function public.reward_rows_follow_form();
