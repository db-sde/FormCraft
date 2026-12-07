-- Phone fixes P1-7 (2026-12-07): the responses inbox on a phone has
-- New and Starred filters. Both are the team's marks on a response, like
-- review_status (migration 47), kept apart from `status`, the response's
-- own lifecycle; the status, revision and plan triggers only look at
-- status, so setting these never touches them.
--
-- seen_at: when someone on the team first opened the finished response.
-- "New" is a completed response nobody has opened yet.
-- starred_at: when someone starred it; null when it isn't starred.
alter table public.responses
  add column seen_at timestamptz,
  add column starred_at timestamptz;

-- Everything already collected counts as seen, so an existing inbox
-- doesn't light up as all new the day this ships.
update public.responses
   set seen_at = coalesce(completed_at, last_active_at)
 where seen_at is null;

create index responses_unseen_idx on public.responses (form_id)
  where status = 'completed' and seen_at is null;
create index responses_starred_idx on public.responses (form_id, starred_at)
  where starred_at is not null;

-- Writes go through the server after its own permission check (the
-- admin client, like review_status); row-level security is unchanged.
