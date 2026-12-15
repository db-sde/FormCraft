-- P2 spec 2: email-marketing apps beyond Mailchimp (Brevo, ActiveCampaign,
-- MailerLite), on the connector framework of migration 131.

alter table public.connector_links drop constraint connector_links_provider_check;
alter table public.connector_links add constraint connector_links_provider_check
  check (provider in ('airtable', 'salesforce', 'notion', 'mailchimp', 'zoho_crm',
                      'pipedrive', 'google_drive', 'freshsales', 'leadsquared',
                      'close', 'supabase', 'coda', 'segment', 'mixpanel',
                      'brevo', 'activecampaign', 'mailerlite'));

-- A list (audience, group) deleted on the other side pauses the link until
-- the owner picks another one.
alter table public.connector_links drop constraint connector_links_paused_reason_check;
alter table public.connector_links add constraint connector_links_paused_reason_check
  check (paused_reason is null
         or paused_reason in ('auto_paused_failures', 'moved_form', 'plan',
                              'destination_missing'));

comment on column public.connector_links.paused_reason is
  'auto_paused_failures: 20 failures in a row; moved_form: the form moved here from another workspace; plan: the plan no longer includes the app; destination_missing: the list or table it sends to was deleted there. New sends wait (held) until it is resumed.';
