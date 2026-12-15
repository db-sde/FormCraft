-- P2 spec 3: new-response alerts to Microsoft Teams (Workflows) and Discord,
-- on the webhook queue Slack already uses (retries, backoff, the log).

alter table public.webhook_endpoints drop constraint webhook_endpoints_kind_check;
alter table public.webhook_endpoints add constraint webhook_endpoints_kind_check
  check (kind in ('webhook', 'slack', 'zapier', 'make', 'hubspot', 'n8n',
                  'teams', 'discord'));

-- Anyone holding a Teams or Discord link can post to the channel, so the
-- link is kept encrypted here (members can't select this column: they have
-- column grants only) and `url` holds a masked copy for the screen.
alter table public.webhook_endpoints
  add column secret_url jsonb
    check (secret_url is null or jsonb_typeof(secret_url) = 'object');
alter table public.webhook_endpoints add constraint webhook_endpoints_chat_secret
  check (kind not in ('teams', 'discord') or secret_url is not null);

comment on column public.webhook_endpoints.secret_url is
  'Teams and Discord (P2 spec 3): the posting link, encrypted by the server. url holds a masked copy (its last 6 characters).';

-- An alert a response didn't match (its filter) is recorded, not sent, so
-- the recovery sweep doesn't keep looking for it.
alter type public.webhook_delivery_status add value if not exists 'skipped';
