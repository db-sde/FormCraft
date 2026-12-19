-- P2 bug list, group 10 (HF-84): a Google account connected for a
-- form's Sheets export can be disconnected from Settings → Connections.
-- The form keeps its row (and its sheet) so it can say "Reconnect"; the
-- tokens are discarded and this says when. Safe to run twice.
alter table public.sheets_connections
  add column if not exists disconnected_at timestamptz;

comment on column public.sheets_connections.disconnected_at is
  'Set when the Google account was disconnected (tokens discarded); a new sign-in clears it.';

-- Members read the connection's safe columns only (migration 44); this
-- one is safe to read, so the form's page can say "Reconnect". Granting
-- twice is harmless.
grant select (disconnected_at) on public.sheets_connections to authenticated;
