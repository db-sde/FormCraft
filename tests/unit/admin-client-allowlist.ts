/**
 * Files allowed to use the service-role client (createAdminClient), which
 * skips row-level security — each with why. Hardening (2026-11-03): this
 * list may only shrink. A new use must be added here in review, with its
 * reason; prefer the signed-in user's client, a narrow helper
 * (recordAudit, rateLimit) or a security-definer function.
 */
export const ADMIN_CLIENT_ALLOWED: Record<string, string> = {
  "src/app/(form)/forms/[id]/(sections)/settings/enrichment-actions.ts":
    "Lead enrichment (P3 spec 59): connecting or removing an Apollo, People Data Labs or Hunter key, or changing the workspace's monthly lookup limit, after editor, publish and admin-or-manage_integrations checks and the plan; keys are encrypted in connector_connections (server-written) and never come back",
  "src/app/(form)/forms/[id]/(sections)/responses/enrichment-actions.ts":
    'Lead enrichment (P3 spec 59): "Look up again" after the response is found with the member\'s own client, rate limited 10 an hour per member; enrichment rows, usage and the cache are server-written',
  "src/app/api/documents/run/route.ts":
    "makes documents from the owner's templates (P3 spec 29): claims due rows, takes the month's quota, prints with Chromium and stores files in the private documents bucket (CRON_SECRET)",
  "src/app/api/documents/[id]/route.ts":
    "the ending page asking after its document (P3 spec 29): anonymous respondents hold a signed link for one document of their own response (24 hours), so its status is read with the service role",
  "src/app/api/documents/[id]/file/route.ts":
    "downloading a document from the owner's template (P3 spec 29): for a respondent's signed 24-hour link, or a member who may see responses (checked first with their own client), a 60-second signed storage link is made with the service role",
  "src/app/api/documents/make/route.ts":
    '"Make again" on a response (P3 spec 29): after editor, view_responses and plan checks, queues a document (a server-written table), counts the per-member rate limit and makes it',
  "src/app/api/forms/[id]/document-templates/route.ts":
    "saving or deleting a form's document template (P3 spec 29): after an editor check, checks tags against the form, stores the Word file in the private bucket and writes the template (server-written table)",
  "src/app/api/forms/[id]/document-templates/keys/route.ts":
    "renaming a tag key for document templates (P3 spec 29): after an editor check, updates the form's keys and rewrites its templates (server-written)",
  "src/app/api/forms/[id]/document-templates/preview/route.ts":
    "a template preview (P3 spec 29): after an editor check, fills the template with a chosen response (view_responses checked) or stand-in values and prints it; nothing is stored, rate limited per member",
  "src/app/a/[token]/edit/route.ts":
    "Approvals (bug list HF-113): the status page's Edit your response, found by the hash of its token while changes are requested; issues a fresh edit link with the same expiry; rate limited per IP.",
  "src/app/a/[token]/page.tsx":
    "Approvals (P3 spec 26): the respondent's status page, found by the hash of its token; no session.",
  "src/app/review/[token]/page.tsx":
    "Approvals (P3 spec 26): an approver's page, found by the hash of its token; no session.",
  "src/app/api/approvals/decide/route.ts":
    "Approvals (P3 spec 26): an approver's decision from their emailed link; the token is the only key.",
  "src/app/api/cron/approvals/route.ts":
    "Approvals (P3 spec 26): reminders and timeouts across workspaces, behind CRON_SECRET.",
  "src/app/api/forms/[id]/approvals/route.ts":
    "Approvals (P3 spec 26): saving a flow after the editor check; steps are versioned by the server.",
  "src/app/api/forms/[id]/approvals/bulk/route.ts":
    "Approvals (P3 spec 26): bulk approve, only responses the member's own client can see and only their own pending rows.",
  "src/app/api/forms/[id]/responses/[responseId]/approval/route.ts":
    "Approvals (P3 spec 26): a member's decision or an admin's override, after the response is checked with the member's client.",
  "src/app/s/[token]/page.tsx":
    "E-signatures (P3 spec 28): a signer's page, found by the hash of their link's token; no session. Opening it only records 'opened'.",
  "src/app/api/sign/[token]/route.ts":
    "E-signatures (P3 spec 28): signing, declining or an email code from the signer's link; the token is the only key, rate limited per link and IP.",
  "src/app/api/sign/[token]/document/route.ts":
    "E-signatures (P3 spec 28): the document for the signer's link from the private signatures bucket, only while it can be signed.",
  "src/app/api/sign/verify/route.ts":
    "E-signatures (P3 spec 28): the public verify page asks by SHA-256 only and gets back the sealing date or nothing; rate limited per IP.",
  "src/app/api/cron/signatures/route.ts":
    "E-signatures (P3 spec 28): preparing, sealing, reminders and expiry across workspaces, behind CRON_SECRET.",
  "src/app/api/forms/[id]/signatures/route.ts":
    "E-signatures (P3 spec 28): saving a form's signing setup after the editor and plan check; the setup is checked against the form by the server.",
  "src/app/api/forms/[id]/signatures/upload/route.ts":
    "E-signatures (P3 spec 28): a fixed PDF to sign, after an editor and plan check, into the private signatures bucket under the form's path; rate limited per member.",
  "src/app/api/forms/[id]/signatures/sample/route.ts":
    "E-signatures (P3 spec 28): the document the setup page places fields on, after an editor check; nothing is stored, rate limited per member.",
  "src/app/api/forms/[id]/signatures/[requestId]/route.ts":
    "E-signatures (P3 spec 28): cancel, change a signer's email or resend, after the request is found with the member's own client and an editor check.",
  "src/app/api/forms/[id]/signatures/[requestId]/download/route.ts":
    "E-signatures (P3 spec 28): a 10-minute signed link to the sealed PDF, after the request is found with the member's client and view_responses is checked.",
  "src/app/api/forms/[id]/signatures/[requestId]/audit.csv/route.ts":
    "E-signatures (P3 spec 28): the audit trail as CSV, after the request is found with the member's own client.",
  "src/app/api/forms/[id]/responses/[responseId]/signatures/route.ts":
    "E-signatures (P3 spec 28): 'Send for signing' after the response is found with the member's client and an editor check; counts against the plan's monthly limit.",
  "src/app/(form)/forms/[id]/(sections)/signatures/[requestId]/page.tsx":
    "E-signatures (P3 spec 28): the request page reads signers and the audit trail (service-role only tables) after the request is found with the member's own client.",
  "src/domains/automations/access.ts":
    "Automations (P3 spec 27): the helper every automation route calls; it checks the member (editor or manage_integrations) and the plan with their own client, finds the automation in their workspace, then hands back the service role for server-written run tables.",
  "src/app/(form)/forms/[id]/(sections)/automations/[automationId]/page.tsx":
    "Automations (P3 spec 27): after the automation is found with the member's own client, reads the form's integrations (server-only tables) for the step pickers and the run log with respondent labels.",
  "src/domains/portal/manage.ts":
    "Respondent portals (P3 spec 31): the settings page's overview (counts, open sessions: server-only tables) after the page checks membership, the save after the action checks admin and the plan, and the daily cron.",
  "src/domains/portal/request.ts":
    "Respondent portals (P3 spec 31): respondents have no Haikuform account; every portal page and route finds the portal by slug or verified domain, then reads only rows whose identity email matches the session's, with the session token checked against its hash.",
  "src/app/api/cron/portal/route.ts":
    "Respondent portals (P3 spec 31): prunes old codes and sessions and sends the plan-drop warning, behind CRON_SECRET.",
  "src/app/(form)/forms/[id]/(sections)/encryption-actions.ts":
    "Encrypted forms (P3 spec 38): after checking the signed-in member belongs to the form's workspace (and may publish, where it changes the form), saves keys made in their browser through service-only functions (member keys, form keys and grants are server-written), reads their own locked key and wrapped copies, and the ciphertext for a decrypted export by a reader; never decrypts.",
  "src/app/(dashboard)/settings/plan-actions.ts":
    "Plan changes (bug list HF-13): the downgrade check counts an agency's client workspaces (agency_slots is service-role only) after the action checks owner or admin; plans and forms are read with the user's client.",
  "src/app/(dashboard)/settings/portal-actions.ts":
    "Respondent portals (P3 spec 31): saving portal settings and signing everyone out after an admin check (portal rows and sessions are server-written).",
  "src/app/(dashboard)/settings/smtp-actions.ts":
    "Custom SMTP (P3 spec 39): Test and save, turning off, the DNS check and resending held emails, after an admin check; the settings, the Vault password, the queue and events are server-written.",
  "src/app/(dashboard)/contacts/actions.ts":
    "Contacts (P3 spec 40): lists from responses or a Sheet, syncing, editing and deleting, after an editor check; contacts and lists are server-written.",
  "src/app/api/contacts/import/route.ts":
    "Contacts (P3 spec 40): a CSV import after an editor check, merged by a service-role function that keeps hand edits.",
  "src/app/api/contacts/export.csv/route.ts":
    "Contacts (P3 spec 40): an editor's export of the workspace's contacts, audited.",
  "src/app/(form)/forms/[id]/(sections)/share/email/actions.ts":
    "Survey sends (P3 spec 40): drafts, confirming, tests, pausing, resuming, cancelling and reminders after an editor check on the form; sends and recipients are server-written.",
  "src/app/(form)/forms/[id]/(sections)/share/email/[sendId]/page.tsx":
    "Survey sends (P3 spec 40): the send is first read with the member's own client; stats and recipients come from service-role functions.",
  "src/app/(form)/forms/[id]/(sections)/share/recurring/actions.ts":
    "Recurring surveys (P3 spec 42): schedules are created, saved, started, paused and ended after an editor check on the form and the schedule; they're server-written.",
  "src/app/(form)/forms/[id]/(sections)/share/recurring/[scheduleId]/page.tsx":
    "Recurring surveys (P3 spec 42): the schedule is first read with the member's own client; its waves' numbers and the list's audience come from the service role.",
  "src/app/api/forms/[id]/sends/[sendId]/recipients.csv/route.ts":
    "Survey sends (P3 spec 40): a member's export of one send's recipients, after reading the send with their own client; audited.",
  "src/app/i/[token]/page.tsx":
    "Survey links (P3 spec 40): respondents have no account; the link's token is checked against its stored hash.",
  "src/app/u/[token]/page.tsx":
    "Survey unsubscribe (P3 spec 40): no account; the link is HMAC-signed for one recipient.",
  "src/app/api/surveys/unsubscribe/route.ts":
    "Survey unsubscribe (P3 spec 40): one-click and the page's button, no account; the link is HMAC-signed for one recipient.",
  "src/app/(form)/forms/[id]/(sections)/settings/recovery-actions.ts":
    "Recovery emails (P3 spec 62): settings and deleting unfinished answers, after a publisher/editor check on the form; recovery tables are server-written.",
  "src/app/(form)/forms/[id]/(sections)/responses/recovery/page.tsx":
    "Recovery emails (P3 spec 62): after the page's view_responses check, the funnel and unfinished list are read for this form with the service role.",
  "src/app/u/f/[token]/page.tsx":
    "Recovery opt-out (P3 spec 62): no account; the link is HMAC-signed for one recovery email.",
  "src/app/api/recovery/unsubscribe/route.ts":
    "Recovery opt-out (P3 spec 62): one-click and the page's buttons, no account; the link is HMAC-signed for one recovery email.",
  "src/app/api/responses/[id]/recovery/route.ts":
    "Recovery emails (P3 spec 62): a respondent's consent, no account; only the browser holding the response's write secret may record or withdraw it.",
  "src/app/api/surveys/open/route.ts":
    "Survey emails (P3 spec 40): the open pixel, no account; the link is HMAC-signed for one recipient.",
  "src/app/api/surveys/inmail/route.ts":
    "Answers tapped in a survey email (P3 spec 41): respondents have no account; the link's token is checked against its stored hash, and the page posts it only once it's on screen.",
  "src/app/api/cron/surveys/route.ts":
    "Survey sends (P3 spec 40): sends invites and reminders across workspaces, re-reads Sheet lists and tidies up, behind CRON_SECRET.",
  "src/app/api/cron/smtp/route.ts":
    "Custom SMTP (P3 spec 39): sends the outgoing queue through workspaces' own servers, re-checks DNS and tidies up, behind CRON_SECRET.",
  "src/app/api/cron/automations/route.ts":
    "Automations (P3 spec 27): runs due steps, schedules, partial-response triggers and digests across workspaces, behind CRON_SECRET.",
  "src/app/api/forms/[id]/pdf-templates/route.ts":
    "uploading a fillable PDF (P3 spec 30): after an editor and plan check, reads its fields, stores it in the private templates bucket and writes the row (server-written table); rate limited per member",
  "src/app/api/forms/[id]/pdf-templates/[templateId]/route.ts":
    "saving or deleting a fillable PDF (P3 spec 30): after an editor check, checks each link against the form's questions and writes the row (server-written table)",
  "src/app/api/forms/[id]/pdf-templates/[templateId]/source/route.ts":
    "showing a fillable PDF in the mapper (P3 spec 30): the member's own client must read the row first (RLS), then the file is read from the private bucket with the service role",
  "src/app/api/forms/[id]/pdf-templates/[templateId]/preview/route.ts":
    "a fillable PDF preview (P3 spec 30): after an editor check, fills it with the newest response (view_responses checked) or stand-in values; nothing is stored, rate limited per member",
  "src/app/api/forms/[id]/pdf-templates/[templateId]/make-form/route.ts":
    "making a form from a fillable PDF (P3 spec 30): after editor and form-limit checks, copies the stored PDF for the new form and writes its row (server-written table)",
  "src/app/api/f/[formId]/choices/[questionId]/route.ts":
    "a dependent dropdown's choices (P3 spec 57): anonymous respondents ask for one level under the answers above, so the published version and the workspace's list (or GeoNames places) are read with the service role; it returns only that level's choices, rate limited per IP",
  "src/app/api/cron/places/route.ts":
    "the quarterly GeoNames reload (P3 spec 57): writes the shared geo_* tables, which only the service role may change (CRON_SECRET)",
  "src/app/api/lists/save/route.ts":
    "saving a workspace's list for dependent dropdowns (P3 spec 57): after an editor check, replaces its items through the service-role-only replace_choice_list_items function and counts saves for the hourly limit",
  "src/app/(dashboard)/lists/actions.ts":
    "the Lists page (P3 spec 57): after member or editor checks, reads and writes the workspace's lists, reads a Google Sheet through the workspace's connection (service-role tokens) and replaces items through the service-role-only function",
  "src/app/api/embed/config/[slug]/route.ts":
    "the embed script's public settings for a form (P3 spec 52): anonymous visitors of other sites ask, so the form's status, plan and saved exit-intent settings are read with the service role; it returns only those",
  "src/app/b/[versionId]/[blockId]/route.ts":
    "an HTML block's sandboxed page (P2 spec 7): anonymous respondents load it, so the published version, the form's plan and staff switch are read with the service role; it serves only the block's own code",
  "src/app/b/draft/[formId]/[blockId]/route.ts":
    "a draft HTML block for the builder's canvas (P2 spec 7): loaded inside a sandboxed frame with no session, so the signed query (made for an editor by htmlBlockPreviewAction) stands in for sign-in and the draft is read with the service role",
  "src/app/(auth)/actions.ts":
    "sign-up: copies where a new account came from (a form's badge or card) and its answer to how they heard of Haikuform into signup_sources (growth flywheel v1, service-role-only table)",
  "src/app/made-with/welcome/page.tsx":
    "the badge's landing (bug list HF-81): reads only which library template a form started from, to offer one like it; the same lookup the live form page makes for its card",
  "src/app/make/actions.ts":
    "/make (growth flywheel v1): asks Auth for a one-time sign-in code to email (admin generateLink, sends nothing) and records a new account's source (service-role-only table); the form itself is saved with the person's own client",
  "src/app/api/flywheel/event/route.ts":
    "a respondent's badge and card events (growth flywheel v1): a public, rate-limited beacon that only reads which workspace a form is in, to leave out its own members' test visits",
  "src/app/(form)/forms/[id]/(sections)/integrations/notification-actions.ts":
    "the test email's entry in the owner email log (server-written; members may only read it)",
  "src/app/api/cron/emails/route.ts":
    "the new-response email job: claims and sends queued owner emails (service-role-only functions; CRON_SECRET)",
  "src/app/api/email/events/route.ts":
    "the email provider's signed bounce and complaint events: updates the owner email log and the suppression list (service role only)",
  "src/lib/admin/auth-log.ts":
    "staff sign-in events written to the platform audit trail before a staff session exists, and whether an email is active staff (service-role-only functions)",
  "src/app/admin/password-actions.ts":
    "staff Forgot password: a signed-out person; only asks whether an email is active staff (service-role-only function)",
  "src/app/admin/join/[token]/page.tsx":
    "an invited person with no account yet: reads the invite by its link's secret (service-role-only function)",
  "src/app/admin/join/actions.ts":
    "an invited person with no account yet: creates the staff-only account (Auth admin API) and accepts the invite (service-role-only function)",
  "src/app/(auth)/two-factor/actions.ts":
    "MFA recovery codes and factor removal (server-only secrets, Auth admin API)",
  "src/app/(dashboard)/actions.ts":
    "AI credit accounting and its rate limit (server-only tables); moving a form or folder to Trash once the caller is checked as an editor (P1 spec 11: trashed rows are hidden from members); copying a duplicated form's choices from a sheet, paused (P2 spec 11: members may only read choice_sources)",
  "src/app/(form)/forms/[id]/(sections)/integrations/source-actions.ts":
    "choices and prefill from Google Sheets and Airtable (P2 spec 11), after manage_integrations is checked: members may only read choice_sources and prefill_sources (and never the link secret), so saving, refreshing and the decrypted connection tokens use the service role",
  "src/app/(form)/forms/[id]/asset-actions.ts":
    "media blocks (P1 spec 13): whether a public post a signed-in editor linked is still there (embed_checks, a server-only table with no tenant data)",
  "src/app/(dashboard)/brand-kit/actions.ts":
    "the shared brand kit (P1 spec 12): an agency admin's writes to its kit, reading an uploaded picture to check it, and what an agency shares with a client workspace (brand items are written by the server only)",
  "src/app/(dashboard)/move-form-actions.ts":
    "moving a form between an agency's workspaces (P1 spec 12) once the caller is checked as an admin of both: the move itself (a service-role-only function that checks again), what it turns off, and copying the form's pictures into the new workspace's folder",
  "src/app/(dashboard)/trash/actions.ts":
    "Trash (P1 spec 11): restoring and deleting for good what row-level security has just shown the caller (trashed rows are hidden from members; trashed responses are service-role only)",
  "src/app/(dashboard)/bookings/actions.ts":
    "hosts' calendar connections (encrypted tokens) and cancelling bookings (server-written)",
  "src/app/(dashboard)/bookings/page.tsx":
    "the host's calendar connection and calendar list (encrypted tokens)",
  "src/app/(dashboard)/settings/actions.ts":
    "account deletion (Auth admin API); retention set by admins (RLS lets only the owner update workspaces)",
  "src/app/(dashboard)/settings/api-key-actions.ts":
    "creating API keys (hashed, server-only table)",
  "src/app/api/integrations/stripe/callback/route.ts":
    "storing the Stripe account connected by signing in (encrypted, no client access)",
  "src/app/(dashboard)/settings/connection-actions.ts":
    "storing provider credentials (encrypted, no client access)",
  "src/app/(dashboard)/settings/domain-actions.ts":
    "custom domain registration and DNS verification (server-written)",
  "src/app/(dashboard)/settings/page.tsx":
    "counting the user's remaining MFA recovery codes (server-only) and the connected Stripe account's name and mode (decrypted on the server; no key leaves it)",
  "src/app/(dashboard)/settings/security-actions.ts":
    "SCIM tokens (hashed, server-only) and audit entries",
  "src/app/(dashboard)/settings/team-actions.ts":
    "invitations and acceptance across workspaces (Auth admin API)",
  "src/app/(form)/forms/[id]/(sections)/integrations/actions.ts":
    "data lookups' encrypted headers, webhook test deliveries, redeliveries, custom headers and the signing secret (server-only)",
  "src/app/(form)/forms/[id]/(sections)/integrations/meta-actions.ts":
    "Meta Conversions API settings, token and event log: server-only tables (no grants), after manage_integrations and the meta_capi plan check.",
  "src/app/(form)/forms/[id]/(sections)/integrations/page.tsx":
    "a webhook's custom headers, shown masked (the column isn't readable by members); the Meta Conversions API settings and event log (server-only tables); the automations list's run counts this month (P3 spec 27)",
  "src/app/(form)/forms/[id]/(sections)/integrations/connector-actions.ts":
    "app connections (encrypted tokens, no client access)",
  "src/app/(form)/forms/[id]/(sections)/responses/actions.ts":
    "removing a deleted response's stored files (private storage); resending the owner's notification email (server-only send path)",
  "src/app/(form)/forms/[id]/(sections)/responses/ai-actions.ts":
    "AI credit accounting and response analysis (server-only)",
  "src/app/(form)/forms/[id]/(sections)/responses/page.tsx":
    "confidential 360 report: averages over responses nobody may read individually",
  "src/app/(form)/forms/[id]/(sections)/responses/records-actions.ts":
    "replaying server-written deliveries and jobs; timeline entries",
  "src/app/(form)/forms/[id]/(sections)/settings/actions.ts":
    "form passwords and kiosk PINs (hashed, server-only)",
  "src/app/(form)/forms/[id]/(sections)/settings/page.tsx":
    "whether a password or kiosk PIN is set, and the accepted-response count (server-only)",
  "src/app/(form)/forms/[id]/actions.ts": "theme asset uploads (storage), AI credits",
  "src/app/api/bookings/manage/route.ts":
    "anonymous respondent: authorised by the response id or token, not a session",
  "src/app/api/bookings/preview-slots/route.ts":
    "after the creator's own client shows the booking type is theirs (RLS), reads the hosts' busy times to work out free slots",
  "src/app/api/bookings/slots/route.ts":
    "anonymous respondent: authorised by the response id or token, not a session",
  "src/app/api/connectors/oauth/callback/route.ts":
    "storing a new connection's encrypted tokens (no client access)",
  "src/app/api/cron/connectors/route.ts": "scheduled worker: no user, CRON_SECRET",
  "src/app/api/cron/digests/route.ts": "scheduled worker: no user, CRON_SECRET",
  "src/app/api/cron/domains/route.ts": "scheduled worker: no user, CRON_SECRET",
  "src/app/api/cron/payments/route.ts": "scheduled worker: no user, CRON_SECRET",
  "src/app/api/cron/ops/route.ts": "scheduled worker: no user, CRON_SECRET",
  "src/app/api/cron/quiz/route.ts": "scheduled worker: no user, CRON_SECRET",
  "src/app/api/cron/health/route.ts": "scheduled worker: no user, CRON_SECRET",
  "src/app/api/cron/retention/route.ts": "scheduled worker: no user, CRON_SECRET",
  "src/app/api/cron/sheets/dispatch/route.ts": "scheduled worker: no user, CRON_SECRET",
  "src/app/api/cron/webhooks/dispatch/route.ts": "scheduled worker: no user, CRON_SECRET",
  "src/app/api/embed/events/route.ts":
    "anonymous respondent: authorised by the response id or token, not a session",
  "src/app/(dashboard)/clients/actions.ts":
    "client workspaces (P1 spec 1): agency functions are service-only and re-check the actor is the agency's owner or admin; billing calls",
  "src/app/(dashboard)/clients/page.tsx":
    "the agency's usage, slots and team across its workspaces, after checking the viewer is in its own workspace",
  "src/app/handover/[token]/page.tsx":
    "a handover link: authorised by its token (stored hashed), shown only to the address it was sent to",
  "src/app/handover/actions.ts":
    "taking a handed-over workspace: the token and the signed-in address decide, then service-only functions and checkout",
  "src/app/handover/complete/page.tsx":
    "back from paying for a handed-over workspace: only the person who claimed it, and Stripe's own answer",
  "src/components/app-shell/workspace-shell.tsx":
    "agency names and slots for the switcher, and an agency's shared usage, for workspaces the user is in",
  "src/app/api/oembed/route.ts":
    "public oEmbed (WordPress, P1 spec 6): reads one form's title by its public link, no session",
  "src/app/api/forms/[id]/responses/delete/route.ts":
    "removing deleted responses' stored files (private storage), after the session's own delete; moving responses to Trash once the caller is checked as an editor (P1 spec 11)",
  "src/app/api/forms/[id]/responses/[responseId]/documents/[kind]/route.ts":
    "document numbering (service-only function) and signature images (private storage)",
  "src/app/api/payments/quote/route.ts":
    "anonymous respondent: authorised by the response id or token, not a session",
  "src/app/api/payments/razorpay/[workspaceId]/route.ts":
    "payment provider webhook: no user, signature-verified",
  "src/app/api/payments/razorpay/verify/route.ts":
    "anonymous respondent: authorised by the response id or token, not a session",
  "src/app/api/payments/shared.ts":
    "anonymous respondent: authorised by the response id or token, not a session",
  "src/app/api/payments/start/route.ts":
    "anonymous respondent: authorised by the response id or token, not a session",
  "src/app/api/payments/simulate/route.ts":
    "anonymous respondent: authorised by the response id or token, not a session; test responses only",
  "src/app/api/payments/stripe/[workspaceId]/route.ts":
    "payment provider webhook: no user, signature-verified",
  "src/app/api/responses/[id]/answers/route.ts":
    "anonymous respondent: authorised by the response id or token, not a session",
  "src/app/api/responses/[id]/timer/route.ts":
    "anonymous respondent (quiz timer, P3 spec 49): authorised by the response's write secret, not a session",
  "src/app/api/responses/prefill/route.ts":
    "prefill from a sheet as a public form opens (P2 spec 11): anonymous and rate-limited; reads the form's prefill source, its link secret and the connection's tokens, and returns only the mapped answers for one row",
  "src/app/api/responses/[id]/complete/route.ts":
    "anonymous respondent: authorised by the response id or token, not a session",
  "src/app/api/responses/[id]/follow-up/route.ts":
    "anonymous respondent: authorised by the response id or token, not a session",
  "src/app/api/responses/[id]/email-code/route.ts":
    "anonymous respondent: authorised by the response id or token, not a session",
  "src/app/api/responses/[id]/lookup/route.ts":
    "anonymous respondent: authorised by the response id or token, not a session",
  "src/app/api/responses/[id]/repeat/route.ts":
    "duplicate blocking's early check (P1 spec 8): an anonymous respondent; fingerprints are server-only, the response must be this browser's",
  "src/app/api/responses/[id]/scores/route.ts":
    "anonymous respondent: authorised by the response id or token, not a session",
  "src/app/api/responses/[id]/resume-link/route.ts":
    "anonymous respondent: authorised by the response id or token, not a session",
  "src/app/api/responses/[id]/uploads/[questionId]/route.ts":
    "anonymous respondent: authorised by the response id or token, not a session",
  "src/app/api/responses/steps/route.ts":
    "anonymous respondent: authorised by the response id or token, not a session",
  "src/app/api/responses/kiosk-exit/route.ts":
    "anonymous respondent: authorised by the response id or token, not a session",
  "src/app/api/responses/start/route.ts":
    "anonymous respondent: authorised by the response id or token, not a session",
  "src/app/api/responses/unlock/route.ts":
    "anonymous respondent: authorised by the response id or token, not a session",
  "src/app/api/places/route.ts":
    "anonymous respondent: reads a live form's published schema and the shared rate-limit table (F-65)",
  "src/app/api/responses/view/route.ts":
    "anonymous respondent: authorised by the response id or token, not a session",
  "src/app/api/scim/v2/shared.ts": "API key / SCIM token requests: no Supabase session",
  "src/app/api/v1/shared.ts": "API key / SCIM token requests: no Supabase session",
  "src/app/auth/confirm/route.ts": "email confirmation before a session exists",
  "src/app/booking/[token]/page.tsx":
    "anonymous respondent: authorised by the response id or token, not a session",
  "src/app/f/[slug]/form-page.tsx":
    "anonymous respondent: authorised by the response id or token, not a session",
  "src/app/(form)/forms/[id]/(sections)/share/actions.ts":
    "test links (P3 spec 55): written by the server after checking the member may edit the form; only a hash of the token is kept",
  "src/app/t/[token]/page.tsx":
    "test link (P3 spec 55): authorised by the link's token, not a session",
  "src/app/t/[token]/blocked/route.ts":
    "test link's blocked page (HF-108): authorised by the link's token, not a session",
  "src/app/f/[slug]/payment/page.tsx":
    "anonymous respondent: authorised by the response id or token, not a session",
  "src/app/invite/[token]/page.tsx":
    "reading an invitation by its token before the invitee belongs to the workspace",
  "src/domains/abuse/limit.ts": "narrow helper that holds the key itself",
  "src/app/(dashboard)/email-template-actions.ts":
    "loads a response for previews and test emails after checking view_responses; renders the workspace name and owner address",
  "src/app/(dashboard)/settings/billing-actions.ts":
    "billing: reads plan prices and the workspace's subscription after checking owner/admin; plan changes come only from the provider",
  "src/app/api/billing/razorpay/route.ts":
    "Haikuform billing webhook: signed by Razorpay, no Supabase session",
  "src/app/api/billing/stripe/route.ts":
    "Haikuform billing webhook: signed by Stripe, no Supabase session",
  "src/app/(form)/forms/[id]/(sections)/responses/steps-data.ts":
    "Question by question: rebuilds one form's step stats (roll_up_step_stats, at most once a minute) after the page or API checked the member can see its responses",
  "src/app/api/responses/edit/route.ts":
    "Respondent edits (P2 spec 6): anonymous people with an edit link; the token's hash finds the response, and one locked database function makes the change.",
  "src/app/api/responses/check-email/route.ts":
    "a respondent's email lead checks on leaving the field (P2 spec 5): reads the published form and plan, the domain lists and the mail-server cache (service-role-only tables); rate limited",
  "src/app/(form)/forms/[id]/(sections)/responses/[responseId]/page.tsx":
    "the consent certificate's share link: the workspace's own app address (white-label hosts, read by appBaseUrlFor); the certificate itself is read with the member's client. Lead enrichment (P3 spec 59): signs the company logo whose path came from the enrichment row read with the member's client (a moved form's logos stay under the old workspace's folder)",
  "src/app/consent/verify/actions.ts":
    "the public certificate check (P2 spec 5): compares an uploaded file with a certificate's stored hash and signature only; nothing else is read or shown",
  "src/app/e/[token]/page.tsx":
    "Respondent edits (P2 spec 6): the edit link opens the response it belongs to for an anonymous person, by the token's hash; only that response's own answers are sent.",
  "src/app/api/responses/limits/route.ts":
    "Public counts of places left per limited option (P2 spec 12): anonymous respondents, counts only; option_limits is members-only under RLS.",
  "src/app/api/responses/status/route.ts":
    "public: whether a published form is open yet (P1 spec 5), on the server's clock; returns no form content",
  "src/app/api/forms/[id]/seo-asset/route.ts":
    "writes re-encoded share images to the server-only share-assets bucket after checking the member, permission and plan",
  "src/app/fonts/css/route.ts":
    "public font catalogue lookup (font_families) and the feature switch; no workspace data",
  "src/app/sitemap.ts":
    "public list of forms whose creators turned indexing on (sitemap_forms), and the published templates' pages",
  "src/app/(dashboard)/settings/white-label-actions.ts":
    "white-label (P1 spec 3): writes workspaces.white_label, which members can't, after checking the user is an agency team admin and the plan includes white-label",
  "src/app/f/[slug]/white-label-here.ts":
    "public: whether the custom domain this request came in on belongs to a white-label workspace, to leave out Haikuform's name; reads no form content",
  "src/lib/white-label/app-host-auth.ts":
    "white-label phase C: sign-in, password-reset and sign-up links on an agency's own address, made with the Auth admin API (generateLink sends nothing) and emailed in the agency's name; only to people in that agency's workspaces",
  "src/app/(dashboard)/dashboard/waiting-for-you.tsx":
    "bug list HF-23: open invitations and handovers addressed to the signed-in user's own confirmed email (invitations are admin-read under RLS), with only the workspace and agency names",
  "src/lib/white-label/workspace-brand.tsx":
    "bug list HF-21: the signed-in member's own workspace's white-label settings and plan (effectiveWhiteLabel reads workspaces.white_label, which only the server reads), for the app frame and page titles; reads no form content",
  "src/lib/white-label/current-app-host.ts":
    "white-label phase C: the brand of the agency app host this request came in on (agency name, its own workspace's white-label settings), before anyone is signed in; reads no tenant content",
  "src/app/(form)/forms/[id]/translation-actions.ts":
    "AI translation (P2 spec 10): charges AI credits (ai_begin, service-role only) and keeps translation_jobs rows, which members can only read, after checking the user can edit the form; translation lines are written with the member's client",
  "src/app/r/[slug]/page.tsx":
    "Shared results reports (P2 spec 9): the public report page for someone with no login. Reads answers only through report_source (refuses revoked or ended reports, keeps to the report's questions) and sends aggregates only; counts the view.",
  "src/app/r/[slug]/actions.ts":
    "Shared results reports (P2 spec 9): a viewer's password or emailed code for a report; rate limited, reads only the report's access settings, writes report_codes (service-role only).",
  "src/app/api/r/[slug]/shared.ts":
    "Shared results reports (P2 spec 9): the public data and PDF routes load the report by its link and check the viewer's access cookie; answers are read only through report_source.",
  "src/app/(form)/forms/[id]/(sections)/responses/reports/page.tsx":
    "Shared results reports (P2 spec 9): reads the workspace's plan for the upgrade note; reports themselves are read with the member's client (RLS).",
  "src/app/(form)/forms/[id]/(sections)/responses/reports/[reportId]/page.tsx":
    "Shared results reports (P2 spec 9): the builder's live preview reads through report_source like the public page, after checking the member may see responses; and the workspace's own link address (appBaseUrlFor).",
  "src/app/(form)/forms/[id]/(sections)/responses/reports/report-actions.ts":
    "Shared results reports (P2 spec 9): writes reports (no write policies) after checking the member may see the form's responses and the plan includes reports.",
  "src/app/api/forms/[id]/coedit/context.ts":
    "Co-editing in the builder (P3 spec 50): after an editor check (can_edit_workspace, second factor), takes seats and part locks and commits draft commands through service-role-only functions (coedit_seat, coedit_lock, coedit_commit); locks and ops have no write policies",
  "src/app/api/mentions/route.ts":
    "Co-editing's mentions bell (P3 spec 50): after a session and second-factor check, lists the signed-in member's own mentions through their own client (RLS) in their current workspace; the service-role client only reads the comment authors' display names",
  "src/app/(form)/forms/[id]/coedit-actions.ts":
    "Co-editing in the builder (P3 spec 50): version history and comments (server-written tables) after the form is checked as the workspace's and edit or comment_forms rights are checked; members' names for mentions",
  "src/app/(form)/forms/[id]/comments/page.tsx":
    "Comments on a phone (P3 spec 50): reads who holds a part's lock (form_edit_locks has no read policy for names) once the form is checked as the member's",
  "src/app/(form)/forms/[id]/(sections)/settings/reward-actions.ts":
    "Rewards (P3 spec 58): after editor and publish checks, writes the form's points, reward game, prizes, legal tick and code pools (server-written tables; the code pool function is service-role only)",
  "src/app/api/responses/[id]/reward/route.ts":
    "a respondent's reward game (P3 spec 58): anonymous, held to the browser that started the response; reads the play it already had or draws once through the service-role reward_play function",
  "src/app/api/forms/[id]/reward-plays.csv/route.ts":
    "Export CSV of a reward game's plays (P3 spec 58): after the member's own client proves export_responses, reads plays and the email answers with the service role",
  "src/app/f/[slug]/prize-terms/page.tsx":
    "the public terms page of a form's reward game (P3 spec 58): anonymous visitors read the prizes, chances, stock, end date and promoter of a published form",
  "src/app/(dashboard)/imports/actions.ts":
    "Importers (P3 spec 60): imports and import_items have no member write policies; writes them (and creates the imported form in one database function) after checking the member may edit the workspace, and counts the hourly import limit.",
  "src/app/api/cron/imports/route.ts": "scheduled worker: no user, CRON_SECRET",
  "src/domains/audit/record.ts": "narrow helper that holds the key itself",
  "src/lib/analytics/track.ts": "analytics events (written by the server only)",
  "src/app/api/responses/[id]/chat/route.ts":
    "AI chat-agent forms (P3 spec 51): a respondent's chat on their own response (write secret checked); sessions and messages are server-written, found by the hash of the chat's token, rate limited per address and chat.",
  "src/app/(form)/forms/[id]/(sections)/settings/chat-actions.ts":
    "AI chat-agent forms (P3 spec 51): after the publisher check, reads whether the form is encrypted and runs the settings' test chat (server-written sessions, the member's own on this form only).",
  "src/app/api/site-form.ts":
    "the marketing website's forms (newsletter, contact, support, abuse reports, suggestions; 18 Dec 2026): anonymous visitors, so the service role saves to site_submissions (no member policies) after the honeypot and a per-address rate limit",
};
