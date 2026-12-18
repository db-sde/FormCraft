# Project Status

Last updated: 2026-12-18

## Current milestone

**Marketing website inside the app** (owner's pack, 18 Dec 2026;
DECISIONS.md "The marketing website, inside the app"). Built on
`claude/hardening`, not deployed: migration 162 and the 939-template
import aren't on production yet.

- `website/` (the generator) → `npm run site:build` → `public/site`
  (1,203 pages), `public/assets`, `src/lib/site/pages.generated.ts`.
  The proxy serves them at clean addresses with their own CSP; the
  app's home, pricing, security, developers and template pages are
  gone. `/templates` is the site's hub signed out, the app's gallery
  signed in.
- "Use this template": `/templates/<slug>/use` → sign-up or
  `/forms/from-template/<slug>` → a copy in the builder.
- Site forms → `site_submissions` (migration 162) + email to
  `SITE_FORMS_EMAIL`; portal → Website inbox.
- Template library: the v2 library's 939 templates (importer reads
  `website/src/data/templates-v2`); imported locally.
- Next, with the owner's OK: apply migration 162 and the template
  import (`npm run templates:import -- --out <dir>`, then each file
  with `npx supabase db query --linked -f`) to production, set
  `SITE_FORMS_EMAIL` on Vercel, deploy. Before launch the site still has
  the handoff's `[...]` placeholders (customer quotes, rupee prices,
  discounts, security address, legal facts) for the owner to fill.

**P3 pack** (`haikuform-p3-features.zip`, 16 Dec 2026, 23 specs).
Owner's order: quick wins first (55, 54, 52, 49, 56, 57), then tracks
A (29, 30, 26, 28, 27, 31), B (39, 40, 41, 42, 62), C (58, 50) and
D (59, 60, 51, 38). See DECISIONS.md (2026-12-16).

- **Tracks C and D (specs 58, 50, 59, 60, 51, 38): built, on
  `claude/hardening`, not deployed** (migrations 156 to 161 not applied
  to production yet). Built two at a time on their own branches, each
  reviewed independently and fixed, then merged here. Every migration
  from 1 to 161 applies cleanly to an empty database. Next: browser
  tests for the whole pack, then all P3 migrations (147 to 161) go to
  production together, with the owner's OK.
  - **58, points, badges and reward games** (migration 156): points
    while answering and badges; a wheel or scratch card at the end,
    drawn on the server at submit (stock, coupon pools, one play per
    person, 18+ tick, terms page). Settings → Rewards.
  - **50, co-editing in the builder** (migration 157): faces, live
    cursors, part locks, merged edits, version history with restore,
    comments with mentions and a bell. Needs `SUPABASE_JWT_SECRET` on
    the host for the live channel.
  - **59, lead enrichment** (migration 158): the company from a work
    email's domain (Apollo, People Data Labs, Hunter with the owner's
    key, or a website reader), in the responses table, exports, Sheets,
    webhooks (`response.enriched`) and app mappings.
  - **60, importers** (migration 159): forms and past responses from
    more tools, resumable, with undo for 7 days and sync on Pro.
  - **51, AI chat-agent forms** (migration 160): a form can open as a
    chat that fills its questions, with a switch to the classic form,
    transcripts in Responses and AI credits per chat. Not on encrypted
    forms, and encryption can't be turned on for a chat-style form.
  - **38, encrypted forms** (migration 161): chosen answers encrypted
    in the browser; each reader's own key with a passphrase and a
    separate recovery code; unlock to read; the server never decrypts.
- **Spec 62, abandoned-form recovery emails: built, on
  `claude/hardening`, not deployed** (migration 155 not applied to
  production yet). Next: tracks C and D (58, 50, 59, 60, 51, 38, built
  two at a time on their own branches and merged here); all migrations
  go to production together at the end, with the owner's OK.
  - Settings → Recovery emails (Pro and up): the email question, send
    after 30 minutes to 24 hours, an optional second reminder 24 or 48
    hours later, resume link 3, 7 or 14 days, keep unfinished answers
    7, 30 or 90 days (the form's own retention), how we ask (Automatic:
    a tickbox in the EU, EEA, UK or with no country, a notice
    elsewhere; or one for everyone), answers not saved (payments and
    signatures always, plus any the owner adds), subject and message
    with pipes, a preview, and Send me a test. Turning it on turns on
    saving answers as people go.
  - The public form shows the notice or an unticked box under the email
    question once it holds an address. Moving on (notice) or ticking
    records consent on the server with the exact text and country.
  - The survey cron emails quiet responses a fresh resume link (the
    P2.8 tokens, hashed), rechecking every stop rule first (submitted,
    also from another device with the same address; opted out;
    suppressed; already emailed in 7 days; form closed; test; daily cap
    waits; turned off). Workspace SMTP sends it when on, and then it
    doesn't count towards the cap. List-Unsubscribe one-click and an
    opt-out page (this form, or everything from the workspace).
  - Submitting marks it submitted or recovered (within 7 days of an
    email) in the same transaction. Recovered responses get a
    Recovered tag, a `recovered_by_email` CSV column and `recovered:
true` in webhooks. Responses → Recovery: the funnel, skips by
    reason, a daily chart, recovered people and the unfinished list
    with Delete.
- **Spec 42, recurring surveys: built, on `claude/hardening`, not
  deployed** (migration 154 not applied to production yet).
  - Share → Recurring surveys (Pro and up): weekly, monthly (day 1 to
    28, or the first to fourth or last weekday) or quarterly, at a time
    in the workspace's zone, from a start date, ending never, on a date
    or after 2 to 52 waves. "Waves go out on Tue 5 Jan, Tue 2 Feb and
    Tue 2 Mar 2027 at 10:00 AM." before turning on. The same email step
    as a one-off send (now shared, `email-step.tsx`), with the first
    question in the email.
  - Each wave is a spec 40 send (`schedule_id`, `wave_no`) started by
    the survey cron in one transaction: the list re-read, people who
    completed this form in the last N days skipped as "Answered on 3 Dec
    (wave 6)", earlier waves' links and reminders closed. Links close
    when the next wave is due, or after 7, 14 or 30 days if sooner. A
    date missed by more than a day is skipped and noted, never sent
    late.
  - The schedule page: settings, next wave with Pause, Resume and End
    now, the trend by wave (NPS, an average, or each option's share;
    hollow points while open or under 30 answers), the waves table,
    Compare waves, Export CSV, and the cap warning when a wave can't
    finish before the next.
  - Pauses itself (and emails the owner) on a downgrade below Pro, a
    closed, archived or trashed form, or a stopped workspace.
  - Responses: a Wave filter (table, summary, cross-tab, exports) and
    Wave and Wave date columns in the CSV and Excel export.
- **Spec 41, the first question inside an email: built, on
  `claude/hardening`, not deployed** (migration 153 not applied to
  production yet).
  - A send's "Put the first question in the email" (Starter and up):
    text above and under, the question's description, "Count answers
    given only in the email", a Desktop/Phone preview of the real block
    and the test email. Greyed with the reason when the first question
    (after any welcome screen) isn't an opinion scale of up to 11
    points, a rating of up to 5 stars or a yes/no (not a consent one).
  - The email: tables and inline styles, 600 px, 44 px boxes, the 0 to
    10 scale in two rows on a phone, each answer a link
    `/i/{token}?a={index}`, "Or open the survey", each answer as a link
    in the text part.
  - A tap opens the form on question 2 with "Thanks, Ananya. We saved
    your answer: 9"; the page saves it with
    `POST /api/surveys/inmail` once it's on screen, so link scanners
    save nothing. One response per recipient; a second tap replaces the
    answer; the recipient becomes Started. Unfinished ones are tagged
    "Answered in email" in Responses.
  - Copy HTML for Mailchimp, Brevo, HubSpot, Klaviyo, ActiveCampaign or
    another tool, with its merge tag for the email: links to the form's
    own link `/f/{slug}?a={index}&email=…`, saved the same way.
- **Spec 40, send surveys to a contact list: built, on
  `claude/hardening`, not deployed** (migration 152 not applied to
  production yet).
  - Contacts page (Starter and up): lists from a CSV (mapped columns,
    up to 20 custom fields, the permission tick, a report naming bad
    rows), past responses (an email question, optional name and
    consent) or a Google Sheet (read again before each send and
    daily). Contacts merge by email; hand edits are kept.
  - Share → Email to a list: the setup screen (list, from, reply-to,
    subject, message with `{{field|fallback}}`, button, postal address,
    what each field fills in, now or scheduled, a sending window in the
    workspace's time zone, up to 2 reminders, preview, a test to
    yourself) and the confirm dialog with who's skipped and how it
    spreads over days; then the status screen (sent, opened, started,
    completed, response rate, filters, search, CSV, pause, resume,
    cancel the rest, a reminder now, per-day sends and bounce rate).
  - Daily caps: Starter 200, Pro 1,000, Business+ 5,000 (invites and
    reminders; tests don't count); agencies 20,000 a day across clients.
  - Personal links `/i/{token}` fill in the contact's details and
    tie the response to them (Started, Completed); closed after 30
    days or with the form. One-click unsubscribe (List-Unsubscribe),
    the `/u/` page, hard bounces and complaints from the webhook, a
    hashed suppression list, and auto-pause above 5% bounces or 0.3%
    complaints after 200 (three in 30 days stops sending).
  - Owner config: `SURVEY_EMAIL_FROM` (a verified sending subdomain)
    and `email.opened` on the Resend webhook.
- **Spec 39, custom SMTP: built, on `claude/hardening`, not deployed**
  (migration 151 not applied to production yet).
  - Settings → Email (Pro and up): Haikuform's email or your own SMTP
    server, Test and save, Send a test email, the DNS panel (SPF, DKIM,
    DMARC), recent events, resend held emails; the failing banner here
    and on the dashboard.
  - Notifications, confirmations, approval emails and portal codes go
    through the owner's server via a queue (`/api/cron/smtp`, every
    minute) with retries, fallback and alerts.
  - New package: nodemailer 10 (and `smtp-server` for tests only).
  - Real keys needed: none (each owner enters their own server).
- **Spec 31, respondent portals: built, on `claude/hardening`, not
  deployed** (migration 150 not applied to production yet).
  - Settings → Respondent portal (Business and up): on/off, address
    with Copy / Open, name, sign-in session, help contact, welcome,
    shared computers, forms with their email question, what each
    shows and answers to hide, signed-in count and "Sign everyone
    out".
  - The portal at `/portal/{slug}` (or `/portal` on a custom domain):
    code sign-in, "Needs your attention" and everything else, status
    filters and search, a response's answers, edit window and Edit,
    "Where it stands", documents and files to download, "Sign out on
    all devices", the closed page, phone layout.
  - Daily cron `/api/cron/portal`: prunes codes and sessions, warns
    owners whose plan dropped.
  - Real keys needed: none new (codes go through Resend).
- **Spec 27, automation builder: built, on `claude/hardening`, not
  deployed** (migration 149 not applied to production yet).
  - Integrations → Workflows → Automations: the list (on/off, runs this
    month, failed link, paused reason) and "New automation".
  - The builder at `/forms/{id}/automations/{automation}`: trigger,
    "Only continue if", steps with "+" between them, If / else
    branches side by side, the step panel with tags from the form and
    from earlier steps, "If this step fails", save checks, versions,
    "Test with a response".
  - Run log tab: counts, status and date filters, runs with response,
    status, steps and time, a run's steps with tries and what was
    sent, "Retry from this step", "Retry all failed".
  - Approvals, e-signatures and documents now start from automations;
    their "waits for spec 27" notes are done.
  - Real keys needed: none new (HubSpot, Google Sheets, Resend and
    app connections use the existing integrations).
- **Spec 28, e-signature workflows: built, on `claude/hardening`, not
  deployed** (migration 148 not applied to production yet).
  - Integrations → E-signatures: the document (template, fillable PDF,
    uploaded PDF or the response), fields dragged onto its pages per
    signer, signers in order, start when, expiry, reminders, email
    code, copies, Drive, and the legal note.
  - Signers sign at `/s/{token}` (Draw or Type, consent, Decline); the
    respondent from the ending page. Sealed PDF with an audit
    certificate and a hash-chained trail; `/verify` checks a copy.
  - Request page `/forms/{id}/signatures/{request}`: signers, hashes,
    "Audit trail intact", audit table and CSV, cancel, change email,
    resend. Response page: Signatures panel and "Send for signing".
  - "When an automation asks": done with spec 27.
- **Spec 26, approval workflows: built, on `claude/hardening`, not
  deployed** (migration 147 not applied to production yet). Next: spec
  27, then the rest of tracks A–D; all migrations go to production
  together at the end, with the owner's OK.
  - Integrations → Approvals: steps (any one / everyone), approvers
    (member, email, from an answer), backup, conditions, start when,
    reminders, timeout, self-approval block, respondent emails.
  - Approvers decide at `/review/{token}` or on the response page;
    respondents follow `/a/{token}`, linked from the ending page.
  - Responses table: Approval column, filter, bulk Approve; CSV
    columns; `approval.decided` webhook; Trash cancels.
  - "From an automation": done with spec 27.
- **Spec 30, fillable PDFs: deployed** (migration 146, 687699f, 17
  Dec; CI green). Next: spec 26.
  - Not yet seen on production: a PDF filled on Vercel.
  - Integrations → PDF documents → "Fill in your own PDF": upload (20
    MB, 50 pages, 300 fields; locked and XFA-only refused, a flat PDF
    gets "No fields found"); each PDF listed with "N of M fields
    linked".
  - The mapper at `/forms/{id}/integrations/pdfs/{pdf}` (screen
    pdf-01): fields by page, the page drawn with pdf.js and its boxes,
    the field panel (fill with an answer, a response detail, fixed text
    or empty; font size, alignment, capitals, "ticked when", option
    map), Auto-link with "Check" guesses, Draw a field, settings (spec
    29's, plus Flatten), upload a new version, "Preview with a
    response", "Make a form from this PDF".
  - Filled after each response like spec 29's documents (same queue,
    count, download, emails, Drive); the fill log shows under the
    document on the response. A form made from a PDF says so at the
    top (screen pdf-m1).
  - Waiting on other specs: signer fields (spec 28) and "From an
    automation" (spec 27).
- **Spec 29, documents from your own templates: deployed** (migration
  145, b6af059, 17 Dec; CI installs Chromium before the integration
  tests, 86f2aa4).
  - Not yet seen on production: a document made by Vercel's Chromium.
  - Integrations → PDF documents → "From your own templates": New
    template (HTML) or Use a Word file; the editor at
    `/forms/{id}/integrations/documents/{template}` has the tags panel
    (search, groups, click to insert, rename a key), Write / HTML with
    B I U H1 H2, page setup (A4/Letter, margins, page numbers, header,
    footer), the unknown-tag banner with its fix, settings (trigger,
    output, file name, respondent download, email attachments, Drive,
    remake on edit) and a preview with a response picker and "Download
    preview".
  - Respondents: "Preparing your document…" then "Download your
    document (PDF, 84 KB)" on the ending, a 24-hour link.
  - Responses: a Documents panel with each file, its template version,
    Download and Make again.
  - Server: queued jobs, Chromium with the network blocked, retries,
    the monthly count (Pro 500, Business 5,000, Agency/Enterprise
    10,000), attachments or 7-day links in emails, Drive copies, files
    removed with their responses (kept in Trash).
- **Spec 57, dependent dropdowns: deployed** (migration 144, 318aa33,
  17 Dec 2026; GeoNames loaded on production: 252 countries, 3,933
  regions, 172,430 places).
  - Add question → Dependent dropdowns: Places (Country, State, City, or
    Country and State), my own list, or a Google Sheet (Pro and up);
    one linked dropdown per level, tagged "level N". A dropdown's right
    panel → Choices depend on: source, level (next free by default),
    depends on, placeholder, search box, "isn't listed", and on a Places
    country question city size, countries, the region level's name,
    hide and rename.
  - Workspace → Lists: paste or CSV with a live preview ("3 products ·
    21 models", rows skipped and why), Google Sheet lists, Used by N
    forms, CSV download, delete when unused, "Refresh now".
  - Respondents: locked levels with "Choose a state first", search from
    the start of any word ignoring accents, a single choice picked for
    them, clearing below a changed level with the reason, typed-in
    answers, the GeoNames credit (white-label too).
  - Server: labels rewritten from the data on submit, 422 for a value
    outside its parent, small lists inline, `/api/f/{form}/choices/…`
    (edge-cached), quarterly GeoNames reload, lists copied with moved
    forms and agency templates.
  - Outputs: label + "value" CSV columns, `{value,label,not_listed}` in
    webhooks, app mappings per level, top 20 + Others in reports and
    cross-tabs, logic on labels with a warning for removed values,
    prefill by value.
- **Spec 56, personality quizzes with outcomes: deployed** (migration
  143, 346e88a and 01a79c9, 17 Dec 2026).
  - Build → Quiz scoring (left column): "How this quiz scores" (Right or
    wrong answers / Outcomes; outcomes kept 30 days after switching
    back), 2 to 12 outcomes (name, emoji, description, key, ending page,
    hide, reorder), when outcomes tie (deciding question, listed first,
    show all, random), "No clear outcome" with a fallback ending, "Show
    how you scored", highest possible totals, the rare-outcome warning,
    and Test the scoring. Each outcome gets its own ending ("You're
    {{outcome}}").
  - A question's right panel → Points: answer × outcome grid (−5 to 10),
    weight 1/2/3, "Give each option to one outcome"; "pts" in the list.
  - The server scores on submit (one function with the browser and the
    builder), saves the outcome in the same transaction and opens its
    ending; the browser can't pick another. The ending shows the
    outcome's picture, name, description and bars; `{{outcome}}`,
    `{{outcome.description}}`, `{{outcome.points.key}}` in endings and
    emails.
  - Responses: Outcome column and filter, hidden Points columns, CSV,
    detail; webhooks `outcome`; apps "Outcome", "Outcome key", "Points:
    name"; Sheets; email-marketing "Tag with the outcome"; ending rules
    can check Outcome; Summary and shared reports chart outcomes;
    "Scoring changed on … Recalculate outcomes" (once an hour, logged).
  - Starter and up to publish; Free can build and preview.
- **Spec 49, quiz timer: deployed** (migration 142, d798e48, 17 Dec
  2026).
  - Build → a question → Quiz timer (Starter and up): whole quiz, each
    question (with a question's own time), or both; next question or
    submit when a question's time ends; countdown always or in the last
    2 minutes; grace; extra time by tick box and, on Pro, per-person
    links (Share → Extra-time links).
  - Respondent: Start quiz, a countdown pill (bar on phones) and a ring
    for a question's time, warnings at 5 and 1 minute, "Read time left"
    (T), Back hidden on timed questions, refresh keeps the time, one
    window at a time, submitted at zero.
  - The server refuses late answers (409) and a job submits abandoned
    attempts every minute. Responses, CSV, webhooks, apps and Sheets
    carry time taken, timed out and extra time; Summary shows time per
    question.
- **Spec 52, exit-intent popups: deployed** (migration 141, 7e9013c,
  redeployed by 01a83eb, 17 Dec 2026).
  - Share → Embed → "Opens: when they're about to leave" (Starter and
    up): phones (scroll up, time, both, off), wait, scroll depth, how
    often, stop after a response, wait for cookie consent, pages to show
    on and not, "Test a URL", and 30-day stats by device.
  - The embed script opens it as the pointer leaves the top of the
    window, or on a quick scroll up on phones; below Starter it stays a
    button.
  - WordPress plugin 1.1: the exit trigger in the shortcode, block and
    Elementor widget, and a site-wide popup by post type, category or
    page (Settings → Haikuform). Releasing 1.1 (zip, WordPress.org) is
    the owner's step.
- **Spec 54, restrict by country: deployed** (migrations 139 and 140,
  02692c5 and fe1dbf6, 17 Dec 2026).
  - Settings → Restrict by country (Pro and up): Off, only allow, or
    block a list of countries; what to do when the country is unknown;
    the message (in each of the form's languages); "We think you're in
    Brazil."; optionally phone numbers by country code.
  - The proxy shows a blocked visitor a 403 page in the form's colours
    (never cached or indexed) before any form page; start, save, upload
    and submit check again (403 `country_blocked`); phone answers from
    other countries get 422 with the phone message. Signed-in members
    and test links are never blocked. `?country_preview=1` shows the page.
  - The log beside the settings: 30 days by country, the 20 latest,
    CSV; one row per visitor an hour, no IP addresses. "Blocked by
    country" under Views on Responses.
- **Spec 55, test or staging mode: deployed** (migration 138, e964557;
  CI fixed in 76cc698).
  - Share → Test links (five per form): live version or draft, expiry,
    owner emails with "[Test]", confirmation only to members, webhooks
    marked as tests, keep 7/30/90 days. Copy once; revoke.
  - `/t/<token>` runs the form with a fixed "Test mode" banner (and
    "Draft r14"), through a closed or full form, without counting.
  - Builder → Preview → "Test the draft" opens a 24-hour draft link.
  - Responses: Live / Test / All, a Test tag with the revision and link,
    "Clear test responses", exports with "Is test".
  - Integrations log "Skipped: test" with "Send this one".
  - Settings → Connections → Payments in test mode: Stripe and Razorpay
    test keys; without them, simulated payments.

**P2 + Flywheel pack** (previous).

**P2 + Flywheel pack** (`P2 + Flywheel features.zip`, 14 Dec 2026).
Owner's order: growth flywheel version 1 first, then the P2 specs with
their plan gates as written. See DECISIONS.md (2026-12-14).

- **Track C, P2 specs 9 and 13: deployed.** Migrations 135 (shared
  reports) and 136 (SOC 2 groundwork) applied to production on 15 Dec
  2026 with the owner's OK; commit 8aeecca. Next for the owner: turn on
  branch protection for `main` when ready
  (`docs/security/change-management.md`).
  - **Spec 9, shareable results reports:** Responses → Reports (Pro and
    up, 10 per form): pick and order questions, short answers only when
    turned on (newest 20, any hidden), hide small groups, date range,
    up to 3 viewer filters, payment total, PDF. Share by link, password
    or email code, with an end date, turn off, new link. `/r/<slug>`
    shows charts on desktop and phone, branded (white-label aware),
    noindex; aggregates only, cached 5 minutes; PDF by pdf-lib.
  - **Spec 13, engineering only:** an append-only audit log with actor
    type, email, IP and browser, sign-ins and failed sign-ins, filters,
    CSV export (audited) and a year's retention (two on Agency);
    Settings → Security (Business and up): require 2FA, session length,
    sign out everyone, allowed invite domains, recent events; staff
    access shown to the customer, responses only with a reason and the
    new "Support (with responses)" role; `docs/security/` (vendors,
    incident response, backups, change management, with branch
    protection for the owner to turn on).
- **Track A, P2 specs 2, 3 and 11: deployed.** Migrations 132 (email
  marketing), 133 (Teams and Discord) and 134 (sheet sources) applied
  to production on 15 Dec 2026; commits 1c3ede6, 3e067a8 and 6f71968.
  - **Spec 2, email marketing:** Brevo, ActiveCampaign and MailerLite
    with the owner's key, next to Mailchimp: lists, mapped fields,
    names split, phones in E.164, tags, consent, each app's double
    opt-in (Brevo lands on `/subscribed`), a deleted list pauses the
    link and emails the owners.
  - **Spec 3, Teams and Discord:** an Integrations section and
    catalogue tiles; up to 10 alerts per form, the link stored
    encrypted, chosen answers, a filter (others stored as skipped),
    quiet hours with one summary, Send a test. Every plan, like Slack.
  - **Spec 11, sheets:** "From a sheet" choices in the builder (Google
    Sheets by pasted link, or Airtable; columns, filter, sort, limit,
    refresh), a snapshot served to the live form and checked at
    submit, labels kept for old answers, refresh failures email once a
    day; Settings → Prefill from a sheet with signed links (link maker,
    CSV, the secret), plain-link personal-answer rule, locked answers
    enforced at submit, a 3-second limit, 7-day counts. Pro and up.
- Checked: unit (all, including `email-marketing`, `chat-alerts`,
  `sheet-sources`), the whole integration suite (88 files, with
  `email-marketing` 11, `chat-alerts` 5, `sheet-sources` 10), e2e
  `sheet-sources` (3) and `integration-hub` (2) on a local production
  build, and the new screens by hand. The integration suites
  `payments-crm`, `payments-razorpay` and `history-audit-retention` had
  been failing since spec 12 (they didn't mock `server-only`); fixed.
- **P2 spec 1, integration hub and catalogue: deployed.** Migration 131
  applied to production on 15 Dec 2026. Built on the existing connector
  framework: 7 apps connected with a pasted key (Freshsales, LeadSquared,
  Close, Supabase, Coda, Segment, Mixpanel); the catalogue (search,
  categories, sorting, "On this form", plan badges, "Ask for an
  integration"); each app's page with Setup, Send a test, the delivery
  log (filters, details, Retry, Retry all failed) and 7-day numbers;
  waiting on reconnect (7 days), pausing after 20 failures, on a moved
  form and off-plan, with emails; edits sent where the app updates;
  90-day clean-up; staff Usage lists the requests.
- Checked: unit `integration-hub` (13) and the updated catalogue tests,
  integration `integration-hub` (17) plus connectors, Notion/Zoho,
  Drive, bookings, move-form, sheets, webhooks, response edits and
  timeline suites; e2e `integration-hub` (2) and `phase6` plus 11 specs
  that open Integrations, on a local production build.
- **P2 spec 7, custom HTML blocks and custom code: deployed.** Migration 130 (`forms.custom_code`, the staff switch
  columns, `workspaces.custom_code`, `custom_code_flags`, the staff
  functions, `form_custom_code_hosts`, the `custom_code` entitlement and
  feature switch) applied to production on 15 Dec 2026. Built: the HTML block (a fifth
  "Under the title" block: code box with size, console, height, phones,
  answers it can read) in a double sandbox from `/b/…`; Form Settings →
  Custom code and Settings → Custom code (head, after-submit, body end,
  allowed domains, workspace code, where it runs, recent changes);
  custom-domain-only running with a page policy built from the allowed
  domains; no head or body code on payment forms; the scan and the staff
  Forms → Flagged code view with the per-form switch. Next: track A
  (specs 1, 2, 3, 11).
- Checked: `npm run check`, unit `custom-code` (22), integration
  `custom-code` (9), e2e `custom-code` (4) plus `custom-domain`,
  `media-embeds`, `security-headers`, `form-settings`, `form-access`,
  `creator-setup`, `phase4` on a local production build, and the staff
  portal's flagged-code and form inventory tests on the staff build.
- **P2 spec 10, AI auto-translation: deployed.** Migration
  129 (`form_translations`, `translation_jobs`,
  `forms.translation_options`, the `form_translate` AI feature,
  `ai_begin` with `p_cost`, `ai_refund`) applied to production on 15 Dec 2026. Built:
  ten more languages (Indian and RTL), Translate with AI (cost per
  language, what to fill, tone, glossary), batch-by-batch runs with
  progress, pause and stop, the review table (filters, search, edit by
  hand, retranslate), stale warnings on Publish, the respondent's globe
  picker and phone sheet, the language recorded at submit, the CSV
  Language column and translated confirmation emails.
- Checked: `npm run check` (1316 unit tests), integration
  `ai-translation` (13, with a stand-in Messages API) and 16 related
  suites (145), e2e `ai-translation` (2) and `multilingual` (3) on a
  local production build.
- **P2 spec 5, lead checks: deployed.** Migration 128 (`email_domain_lists`,
  `email_domain_checks`, `forms.keep_consent_certificates`, insert-only
  `consent_certificates`, `complete_response_atomic` sealing the
  certificate, the `lead_checks` and `consent_certificates`
  entitlements) applied to production on 15 Dec 2026. Built: email checks (typo suggestion, mail server,
  throwaway, free, team, allowed domains, the owner's message), phone
  checks (valid, countries, mobile only, fake numbers, E.164), the
  builder's Checks sections and "This is a consent question", Settings →
  Consent certificates, the response page's certificate card with PDF
  and JSON, `/consent/verify`, the table's shield, the CSV column,
  `consentCertificateId` in the API and webhooks, and the weekly
  throwaway-list refresh.
- Checked: `npm run check` (1301 unit tests), integration `lead-checks`
  (8, with a stand-in DNS server, Trash and restore) and 12 related
  suites, e2e `lead-checks` (4) plus 23 related specs (75) on a local
  production build. `meta-capi.spec.ts` can't load since spec 12 (it
  imports server-only limits code); its fix is a separate task.
- **P2 spec 6, respondents edit after submitting: deployed.**
  Migration 127 (`forms.response_edits`, the response's edit link hash,
  window, count, version; `response_versions`; `update_response_answers`;
  Sheets row ranges; the `respondent_edits` entitlement, Starter and up)
  applied to production on 14 Dec 2026. Built: Settings → Editing after sending, the
  `/e/<token>` page on the app and custom domains, the ending box and
  confirmation email link, locked questions, 409/422 handling, "Edited N
  times" and version history, "New edit link" and "Stop edits", the
  "Edited" tag, CSV columns, the owner's email, `response.updated` and
  Sheets row updates. Next on track B: spec 5.
- Checked: `npm run check` (1271 unit tests), integration
  `response-edits` (13, with a three-window race and the Sheets row
  update) and 69 related, e2e `response-edits` plus 18 related specs on a
  local production build.
- **P2 spec 12, limits per option: deployed.** Migration 126
  (`option_limits`, `option_places`, the place-taking functions, a
  hold-expiry job every minute and a nightly check) applied to production
  on 14 Dec 2026.
  Built: "Limit each option" on single choice, multiple choice and
  dropdown questions with live "N of M taken", counting from a number
  question, "N left" / "Full" / hidden options on the form, "All places
  are taken" when every option is full, places held during payment and
  released when it fails, an automatic refund when a late payment finds
  no place, places given back on Trash and delete and taken again on
  restore ("over the limit by N"), the Places card on Responses, the
  `option.full` webhook and the owner's "option is full" email. Next on
  track B: spec 6.
- Checked: `npm run check` (1262 unit tests), integration
  `option-limits` (50 parallel submits for the last place: one wins), e2e
  `option-limits` and related specs on a local production build.
- **Growth flywheel v1: deployed.** Migration 125
  (`forms.category`, `forms.source_template_slug`, `signup_sources`,
  `workspace_referrals`) applied to production on 14 Dec 2026. Built: the "Made with Haikuform" badge on every
  respondent page of Free forms (and paid forms that switch it on), "Make
  one like this" on the thank-you, closed and not-open pages, the link
  preview image (screen 04b), `/made-with`, the no-account builder at
  `/make/[slug]` with sign-up at Publish (email code or Google) and the
  "Your form is live" page, sign-up source tracking and "How did you hear
  about Haikuform?", and "Your forms are spreading the word" on the
  dashboard. Not built (version 2, per the pack): rewards (screen 07
  right side) and screen 08.
- Checked: `npm run check` (1248 unit tests), e2e `growth-flywheel`,
  `smoke` and 16 related specs (branding, white-label, auth, form-access,
  open-on-a-date, trash, …) on a local production build, plus desktop
  and phone screenshots of each screen.

## Previous milestone (P1 features)

**P1 features** (`~/Downloads/haikuform-p1-features-new.zip`, 17 specs,
11 Dec 2026), built in the README's order. See DECISIONS.md (2026-12-11).
All 17 specs are built and deployed (spec 12 last, 13 Dec 2026).

- **Spec 5, open on a set date: deployed.** Migration 114 (schedule
  columns, refusal trigger, sitemap, opening email switch) applied to
  production on 11 Dec 2026.
- Checked: `npm run check` (1028 unit tests), integration
  `open-on-a-date` and `form-availability`, e2e `open-on-a-date`,
  `form-access`, `form-settings` and `public-api` on a local production
  build.
- **Spec 4, slider field: deployed** (no migration). Checked:
  unit tests, e2e `slider` and `builder-every-type`.
- **Spec 2, video or GIF on questions (phase 1): deployed.**
  Migration 115 (8 MB GIFs in the builder's image bucket) applied to
  production 11 Dec 2026. Checked: unit `video-media`, e2e `video-media`.
- **Spec 6, WordPress plugin: done locally** (no migration). The plugin
  is in `wordpress/haikuform/`; Haikuform's side adds Share →
  WordPress, `/api/oembed`, more in the API's forms list, the embed
  script on custom domains and a look-only preview. Checked: unit
  `wordpress-embed`, e2e `wordpress` (on the test WordPress), Plugin
  Check, the Elementor widget in Elementor 4.4.3. Pushed 11 Dec 2026; not yet submitted to WordPress.org (see DECISIONS.md).
- **Spec 1, client workspaces and the Agency plan: deployed.**
  Migration 116 (agencies, team sync, pooled limits, slots, archive,
  delete, handover, templates for all clients, staff views) applied to
  production on 11 Dec 2026. The Clients page, New client, handover page, workspace
  switcher (desktop and phone), managed Plan page, extra slot billing
  (Stripe item, Razorpay plan swap), `/api/v1/workspaces`. Checked:
  `npm run check`, integration `client-workspaces` (11) and the full
  integration suite, e2e `client-workspaces`, smoke and regression
  specs on a local production build.
- **Spec 3, full white-label: phase A (respondent side) deployed.**
  Migration 117 (`workspaces.white_label`, server-only writes; the
  `white_label` plan feature on Agency) applied to production on
  11 Dec 2026. Settings → White-label for the agency's team admins;
  no Haikuform on any respondent page on the agency's domain; `/embed.js`
  with no brand; PDFs name the agency. Checked: `npm run check`, unit and
  integration `white-label`, e2e `white-label` (the crawl and the
  settings tab) with `custom-domain`, `embed`, `phase3`,
  `client-workspaces` and `payments` on a local production build.
- **Spec 3 phase B (emails from the agency's domain): deployed.**
  Migration 118 (`email_domains`, `email_domain_days`,
  `email_domain_event`) applied to production on 11 Dec 2026. White-label → "Send emails
  from your own domain": Resend's Domains API, DNS records with Copy,
  Check records, scheduled checks in the ops job, sending health and a
  pause at 3+ bounces over 5% a day. Every email of a white-labelled
  workspace goes from `{name} <forms@agency-domain>` once verified.
  Checked: `npm run check`, unit `white-label-email`, integration
  `white-label-email`, e2e `white-label` on a local production build.
- **Spec 3 phase C (client sign-in on the agency's address): deployed.**
  Migration 119 (`app_hosts`, `resolve_app_host`) applied to production
  on 12 Dec 2026. White-label → "Client login";
  the proxy serves a verified address in the agency's brand, with only
  its workspaces, no pricing or upgrade, sign-in emails from the agency
  linking back there, and "This address is not in use" while
  white-label is off. Checked: `npm run check`, unit and integration
  `white-label-app-host`, the full integration suite, e2e `white-label`,
  `auth`, `password-reset`, `team`, `client-workspaces`, `phone-home` on
  a local production build.
- **Spec 15 (default values): deployed** (12 Dec 2026). No migration.
  "Default answer" on most single-answer questions: save (kept as the
  answer, stored by the server when nothing's sent) or suggest (shown
  with a "Default" tag; a required one asks to be checked). Link values
  win over saved answers and defaults; slider starting positions are
  suggest defaults. Export column "(kept the default)", analytics
  "N% kept the default", `default` in the API. Checked: `npm run check`,
  unit and integration `default-values`, e2e `default-values` and
  `slider` on a local production build.
- **Spec 16 (switch, checkbox, multi-select dropdown): done and
  deployed** (c1cc837). No migration. Three new kinds in Add question (tagged "New"
  for 30 days; search says how many types there are). The switch is a
  yes/no shown as one switch (untouched saves false); the checkbox is a
  new type whose response keeps the text as shown and the time; the
  multi-select dropdown is multiple choice shown as chips and a
  searchable list (a bottom sheet on phones), up to 1,000 choices.
  Imports: Typeform yes/no → switch, legal → checkbox; Google Forms
  checkboxes over 8 options → dropdown. Checked: `npm run check`, unit
  and integration `toggle-fields`, e2e `toggle-fields` on a local
  production build.
- **Spec 14 (answer piping in more places): done and deployed**
  (fdaaecf).
  No migration. Pipes, each with an optional fallback
  (`{{answer:id|fallback}}`), work in choice labels, "Other" text and
  box, placeholders and a new per-question "Button text", besides
  titles. Builder: "@" in each of those boxes (and in the options on
  the canvas), pipes shown as indigo chips, a "Piped answers" section
  with draggable earlier answers and a chip per pipe whose popover sets
  the fallback; warnings for no fallback and choices that may read the
  same. Responses, CSV/Excel, PDFs, emails, Sheets, HubSpot and Slack
  show the label as shown; the API and webhooks add `shownLabels`;
  `?choice_ids=1` adds the ids to the CSV; analytics show the label
  template. Typeform recall comes in as pipes. Checked: `npm run check`,
  unit and integration `answer-piping`, e2e `answer-piping` on a local
  production build.
- **Spec 10 (hide a page or question on the live form): done and
  deployed** (cbd0d91). No migration. An eye button on each question row (and
  "Hide on the live form" in the phone menu) sets
  `hiddenFromRespondents`; it applies on the next publish. Hidden
  questions are greyed and struck through, with a banner ("Its N
  answers stay in Responses and CSV", Show again) and a "Show on the
  live form" switch listing the rules, show conditions, calculations,
  pipes, link value and Required it affects. A "N changes to publish"
  chip sits by the save status. Engine: never shown or required,
  answer read as empty, rules reading it skipped; the server keeps only
  a valid link value for it; the last shown question can't be hidden.
  Responses table eye icon, "Hidden since" on analytics cards, no
  drop-off for it, and "Hid / Showed again" in version history.
  Checked: `npm run check`, unit and integration `hide-on-live-form`,
  e2e `hide-on-live-form` on a local production build.
- **Spec 8 (duplicate response blocking): done and deployed**
  (c645cc8). Migration 120 applied to production first, on 12 Dec 2026,
  with the owner's OK: `forms.duplicate_blocking`,
  `response_fingerprints`, `blocked_repeats`, `repeat_exists`, and the
  check inside `complete_response_atomic`. Settings → Duplicate
  responses: Same answer (required Email, Phone, Short answer, Link or
  Number question; normalised, E.164 for phones), Same browser or Same
  IP address; look-back; message with pipes; count partial responses;
  blocked count and the latest, masked. Checked at load (browser, IP),
  as they move past the matched question, and at submit inside the
  transaction (409 `duplicate_response`, nothing kept). Members can
  always test. Responses filter "Blocked repeats (last 30 days)";
  retention deletes them after 30 days. "One response per browser"
  moved to Same browser (migration and template forms). Checked:
  `npm run check`, unit and integration `duplicate-blocking`, e2e
  `duplicate-blocking` and `poll-and-quiz` on a local production build.
- **Spec 9 (logic: require, optional, show and hide pages): done and
  deployed** (8e8636f). No migration. Four rule actions (`require_question`,
  `optional_question`, `show_page`, `hide_page`) that hold while their
  conditions are true, worked out again on every answer, the later rule
  winning; a page a rule shows starts hidden; jumps into a hidden page go
  on to the next shown one; hidden-page answers aren't sent or kept.
  Server checks the same rules on submit (422 with `question_id`).
  Limits 100 rules, 20 conditions, 20 actions, checked on save. Editor:
  grouped action menu with "New" tags (phone: bottom sheet), counts,
  a Pages / "Required by rules" summary; flow map marks rule-controlled
  pages. Checked: `npm run check`, unit and integration
  `logic-require-and-pages`, e2e `logic-require-and-pages` on a local
  production build.
- **Spec 11 (Trash with 30-day restore): done and deployed**
  (c314740, fe35658). Migration 121 applied to production first, on
  12 Dec 2026, with the owner's OK: `trash_items`, `trashed_responses`,
  `deleted_by` on forms and folders, RLS hiding trashed forms and
  folders, restore and move functions, `reconnect_after_restore`,
  `responses:write`, privacy erasure reaching Trash. Deleting a form, a
  folder (with its forms) or responses (up to 10,000) sends them to
  Trash; Trash (sidebar, with a count) lists them with days left,
  Restore and Delete forever, Empty Trash; a phone list opens a sheet.
  Restored forms are drafts with integrations off and a note. API
  `DELETE` with `?permanent=true`, four webhook events, audit entries,
  the daily purge. Checked: `npm run check`, integration `trash` and the
  full integration suite, e2e `trash` with folders, responses-table,
  phone-responses, public-api, qa-run24 and others on a local
  production build.
- **Spec 7 (multi-column layouts): done and deployed** (c6735c8). No migration
  (`schema.rows`, only rows of two or three). Classic pages show up to
  three questions side by side, titles aligned to their inputs, errors
  that don't move a neighbour, stacking on phones by container width
  ("fit" or "Always stack", smallest width 100–240 px); one at a time
  ignores rows. Builder: a Page view (drag onto an edge or into a gap,
  Row settings from the row's handle), "row 2" tags in the list, and
  Put beside the question above / Move to its own row in the settings
  and the phone menu. `layout.rows` in the API. Checked: `npm run
check`, unit `multi-column`, e2e `multi-column` on a local production
  build.
- **Spec 13 (media embeds and content blocks): done and deployed**
  (804a133). Migration 122 (`embed_checks`, `ending_media` on Pro and
  up) applied to production first, on 12 Dec 2026, with the owner's OK.
  `META_OEMBED_TOKEN` isn't set in production yet: Instagram, Facebook
  and Threads facades show the service's name until it is. Up to 6 blocks (text, picture, media
  from a link to one of 17 services, divider) under a question's or an
  ending's title; facades that load nothing from the service until a
  tap, pictures from our own host, "This post isn't available" from the
  add-time and daily checks, "Answer below", Pro for media on endings.
  Checked: `npm run check`, unit `media-embeds`, e2e `media-embeds` and
  the builder/runtime regression set on a local production build.
- **Spec 17 (ending page touches): done and deployed** (e15991e), 13
  Dec 2026. No migration; the template library was re-imported into
  production with the owner's OK (420 published, 27 with confetti). Each ending has a Celebration (Confetti, Tick, Icon or
  None; the tick by default), up to 6 blocks from spec 13, a Button
  (40 characters, https link) and "Redirect there by itself after N
  seconds" with "Stay here". Confetti is a small canvas loaded only on
  the ending, behind the text, gone after about 2 seconds; reduced
  motion shows a still tick. Embedded forms ask the embed script to
  move the page. Booking and sign-up templates' first endings use
  confetti (27 templates). Checked: `npm run check`, unit
  `ending-touches`, e2e `ending-touches` on a local production build.
- **Spec 12 (shared brand kit and moving forms): done and deployed**
  (c96551e, 1727115), 13 Dec 2026. Migrations 123 and 124 applied to
  production with the owner's OK.
  Part A, the brand kit (migration 123): the Brand kit page
  in an agency's own workspace (upload, Share with, usage, Replace file
  everywhere with "Publish them all now"), "Choose from library" in the
  builder for agencies and their clients, shared brand themes and
  templates with a Shared badge, library files counted toward storage
  once. Spec 1's templates for all clients moved into the kit. Checked:
  integration `brand-kit` and `client-workspaces`, unit `brand-kit`,
  e2e `brand-kit` on a local production build. Part B, moving forms
  (migration 124): "Move to workspace…" in the form menu
  for an admin of both workspaces; responses move with the form or stay
  in a read-only archive; the old workspace's integrations are turned
  off and named on the Integrations page ("Turn payments back on");
  pictures only in the old workspace are copied; the old custom
  domain's path redirects (308) for 12 months. Checked: integration and
  unit `move-form`, e2e `move-form` on a local production build.

## Design and tech rechecks of 10 Dec

**Done and deployed 14 Dec 2026** (no migration): every open item of
`Haikuform-design-recheck-2026-12-10.pdf` and
`Haikuform-tech-recheck-2026-12-10.pdf` (NF26-05, 06, 12, 13, 15, 17–21,
23–25, 27, 28 and NEW-RC-01). See DECISIONS.md (2026-12-14).

- Checked: `npm run check` (1226 unit tests), e2e `calculations` (with a
  phone pass for the calculation sheet), `flow-map`, `meta-capi`,
  `step-analytics`, `trash`, `phone-responses` and `phone-builder` on a
  local production build, and phone screenshots of the Meta setup and
  log, By question's filter sheet and the map.

## Previous milestone (tech issues of 9 Dec)

**Tech issues of 9 Dec** (`~/Downloads/Haikuform-tech-issues-2026-12-09.pdf`):
**done and deployed**. 13 bugs fixed in the owner's order; see DECISIONS.md (2026-12-10).
NF26-28 (Forms count after deletes) was fixed with the 10 Dec rechecks.

- **Migrations 112** (`meta_capi_settings.question_map`) **and 113**
  (`roll_up_step_stats(p_from, p_form_id)`): **applied to production**
  10 Dec 2026 with the owner's OK, before the code went to main
  (saving Meta settings and refreshing step stats depend on them).
- Formula box with chips and an "@" picker, editable test answers,
  divide-by-zero for required questions, name saving, length limits,
  "@" in endings; Purchase off without a payment, question mapping,
  copy; Question by question refreshed on opening, Starter limited to
  two questions, read API; publish retries on busy errors and doesn't
  stop for unreachable questions.
- NF26-02's cause isn't confirmed (no production logs here).
- Checked: `npm run check` (1014 unit tests), the full e2e suite on a
  local production build (243 passed, 17 skipped; four timed out while
  unit tests ran beside them and passed on their own), and a
  1,200-character paste in the formula box (refused in about 30 ms).

## Previous milestone (QA run 24)

**QA run 24** (`~/Downloads/Haikuform-QA-handover-2026-12-08.pdf`, 7-8
Dec 2026; 57 open: 1 Major, 34 Minor, 22 Cosmetic). Fixed in one pass,
**done and deployed** (b19588c, with the phone typing pack and the
import fix); see DECISIONS.md (2026-12-08, QA run 24).

- **Migration 111** (`audit_search_words`): audit search also looks in
  reasons, the action's words and a notice's subject; notice rows carry
  their subject and audience. **Applied to production** 8 Dec 2026,
  with the owner's OK. The production database has a network allow
  list: a push from a network not on it is refused
  (`EADDRNOTALLOWED`) until its address is added in Supabase.
- Lists that didn't change after a save on production (bookings,
  duplicates, corrections, admin switches) now update from what was
  saved and refresh again; deletes waiting out Undo go out on leaving
  the page (`POST /api/forms/[id]/delete`, keepalive); the browser's
  own confirm/prompt replaced by the app's dialog everywhere;
  Resend on a delivered owner email sends it again.
- Phone: Leads sample table, filter chips, URLs wrapping, tab strips,
  template chips, the New form button's room, tap areas; admin: real
  404, inline notice/privacy errors, sign-out feedback, IST on times,
  sticky bars, landscape Sign out.
- Checked: `npm run check` (999 unit tests), owner-emails integration,
  56 affected e2e tests on desktop and phone, the new `qa-run24.spec.ts`
  and the admin specs against the admin build.
- **Phone builder typing and drag** (`haikuform-phone-typing-and-drag-fix.zip`,
  same pass, deployed): the open card stays in sight while
  typing (tab bar hides, Add question stops being sticky, the field
  scrolls into view, the builder fits above the keyboard); the dragged
  question gets a full brand border in a dashed slot where it will
  land. See DECISIONS.md (2026-12-08, Phone builder: typing overlap and
  drag highlight). Needs a check on a real iPhone and Android phone.
- **Import bug** (`Haikuform-import-bug-handover-2026-12-08.pdf`, same
  pass, deployed): every Typeform import was failing. Today's
  typeform page sets its data as a JavaScript object, not JSON, and the
  backup address (`single-embed`) answers 404; the form is now read out
  of that object, with `api.typeform.com/forms/{id}` as the backup.
  Failures log `import_failed` with the step and statuses, and the
  message says what happened. Outcome quizzes import their questions and
  endings with one note for the scoring. A link without `https://` is
  completed; the desktop New form dialog links to the import. See
  DECISIONS.md (2026-12-08, Typeform import).
- **Only the owner can do**: AR1-17 (set `SUPABASE_PROJECT_REF` and
  `SUPABASE_MANAGEMENT_TOKEN` on Vercel, redeploy, run a restore
  drill), FC24-26 (rename the apps in the Airtable and Mailchimp
  developer consoles), AD24-11 (add a second owner).

## Previous milestone

**Formflow features** (`~/Downloads/haikuform-formflow-features.zip`):
four features in the pack's order, one stage each, pushed on the
owner's OK. The owner chose: calculator fields on every plan; Starter
keeps today's per-question drop-off, with time, devices and the detail
on Pro; Meta Conversions API on Pro. The builder's two-line question
title was fixed first (4e52202).

- **Stage 1, per-step analytics** (migration 108): the step tracker in
  the public form, `POST /api/responses/steps`, sessions and visits
  rolled up every 15 minutes into daily stats, the Question by
  question tab on Responses (Starter: every question's drop-off; Pro:
  time, devices, the question detail, the version compare) and its
  CSV. See DECISIONS.md (2026-12-08, Formflow features, stage 1).
  **Done and deployed** (3228a6d); 108 pushed to production first,
  with the owner's OK. Not run for it: the admin e2e specs (only the
  plan's feature label changed there).
- **Stage 2, calculator fields** (migration 109): named calculations
  in the builder (list, editor with test answers, issues and fixes,
  option values, Summary screens, logic on a calculation), shown live
  to respondents in both layouts, worked out again by the server at
  submission, stored with the response (`responses.calculations`),
  shown in Responses, the response page, CSV (`calc:name`), webhooks
  and the public API, and usable as the payment amount. See
  DECISIONS.md (2026-12-08, Formflow features, stage 2). **Done and deployed** (d530727); 109 applied to production first, with the owner's OK.
- **Stage 3, Meta Conversions API** (migration 110, Pro): Lead (or
  CompleteRegistration) on submit and Purchase when the payment
  provider confirms, sent from the server as well as the browser pixel
  with the same event id; hashed customer details; the consent line
  (ask everyone, only the EU/UK/California, or don't ask); retries, an
  expired token holding events until a new one, the owner emailed once
  a day; the Meta card on Integrations (Setup, Event log, Privacy, the
  phone layout); the consent on the response page; embeds pass Meta's
  ids. See DECISIONS.md (2026-12-08, Formflow features, stage 3).
  **Done and deployed** (bd2134d); 110 applied to production first,
  with the owner's OK. Also fixed the formula editor's cursor jumping
  under load (stage 2).
- **Stage 4, visual flow map** (no migration; every plan): List / Map
  on the Build tab, remembered per form; the map drawn from the form
  with React Flow and ELK (both loaded only on the map), zoom, fit,
  minimap, legend, Tidy up; clicking a question or ending opens its
  panel, clicking a rule's line opens the rule panel; drag from a
  question's dot to add a jump (which answer, for a choice question;
  jumps back refused); nodes can be moved (`mapLayout`); issues (can't
  be reached, jump goes nowhere, ending never used) on the map, in a
  panel with fixes and in the header count, never blocking publishing;
  on a phone, view only top to bottom with a sheet of each question's
  rules. See DECISIONS.md (2026-12-08, Formflow features, stage 4).
  **Done and deployed** (08fe19a); no migration. All four Formflow
  features are now live.

## Earlier milestone

**Template library** (`~/Downloads/haikuform-templates.zip`, in
`content/template-library/`): 420 templates replace the 30 starters, in
three stages, each pushed on the owner's OK. The owner chose to build
live poll results and the quiz answer review, and not pay-what-you-want.

- **Stage 1, the library** (migration 106): converter, metadata
  columns, `npm run templates:import`, unit tests over all 420. See
  DECISIONS.md (2026-12-08, Template library, stage 1). **Done and
  deployed** (3e8c6ad); the 420 imported into production with the
  owner's OK, the old 30 unpublished.
- **Stage 2, the gallery and template pages** (no migration): search,
  Forms/Quizzes/Polls, the 22 categories and a Popular row on
  `/templates` (public and in the app); `/templates/<slug>` open to
  everyone with the SEO title, heading, intro, the questions as text, a
  try-it preview and "Use this template" through sign-up or log-in;
  `/gallery/<id>` redirects there; all 420 in the sitemap and
  `/templates` no longer disallowed in robots.txt; banners on the
  template page and in the builder when a form needs payments or
  bookings the workspace hasn't set up. See DECISIONS.md (2026-12-08,
  Template library, stage 2). **Done and deployed** (6339683).
- **Stage 3, poll results and the quiz answer review** (migration
  107): `meta.liveResults` (after sending / once closed),
  `meta.oneResponsePerPerson` (per browser) and `meta.answerReview`
  with per-question `explanation`; results counted by `poll_counts`
  (service role, no previews or spam); explanations kept off the page
  until submit; Design → After submitting in the builder; the converter
  maps the library's poll and quiz settings. See DECISIONS.md
  (2026-12-08, Template library, stage 3). **Done and deployed**
  (02294cc); 107 pushed to production first, then the templates
  re-imported with the owner's OK, so the 58 polls and 40 graded
  quizzes have the new settings.

The template library is complete. Not run for it: the admin e2e specs
(admin code untouched).

## Earlier milestone

**Phone fixes** (`~/Downloads/haikuform-phone-fixes`, FIXES.md), one
stage at a time, each pushed on the owner's OK:

- **Done and deployed:** P0 (migration 103), P1 core (104), P1 rest,
  P1-10 (the staff portal on phones), P2 (105: glitches and polish, the
  public template gallery, Google, show-password and email sign-in).
  **Owner's tasks from P2:** turn on Google in Supabase Auth if wanted;
  paste `supabase/templates/magic_link.html` into Auth → Email
  Templates; testimonials and logos once there are real customers.
- **P3, quick wins** (no migration): "Tap" on touch screens and no
  keyboard hints there; labelled counts; readable dates on responses;
  neutral usage bars; 16px fields on phones; no scrollbars on tab
  strips; the yearly saving on the in-app plan toggles; no locked "New
  folder" on Free; Undo after deleting a form. See DECISIONS.md
  (2026-12-07, Phone fixes P3).
- **QA leftovers removed on production** (2026-12-07, owner's OK): 75
  "QA …"/"AUTO-…" forms in the owner's workspace unpublished and soft
  deleted, as the dashboard's Delete does, and the 3 QA workspace
  templates deleted. Kept: "Knowledge quiz", "Ritqwick" and five empty
  "Untitled form" drafts. The phone fixes handoff is complete.
- **Next:** the owner's tasks above.

## Earlier milestone

**Pause form, staff preview and trials** (2026-12-05, migration 102):
the three admin-handoff pieces the owner asked for ("build it", and a
staff look at a form must not count as a view). See DECISIONS.md
(2026-12-05, pause form, staff preview and trials).

- **Staff preview:** "Preview public form" in the Forms panel opens
  `/admin/forms/[id]/preview`, the published version inside the portal
  (`admin_form_preview`, logged as `form.previewed`). Nothing is saved,
  sent or counted: no view, no start, no response.
- **Pause form:** "Pause form…" / "Resume form…" in the Forms panel,
  with what it does, an optional note for the owners, a reason and the
  authenticator code (`admin_pause_form`, `customers.status` + step-up).
  The database refuses responses while paused (`form_paused`); visitors
  see "This form isn't available right now."; the owners see a notice
  with the note, a "Paused by Haikuform" chip and their audit log entry.
  "Paused by staff" is a state and a tab in the Forms list.
- **Trials:** "Make it a trial for N days (1 to 30)" on Change plan, a
  `workspace.plan` request with `trial_days` (second-person approval as
  usual). Not for Free, not for paying customers. "Pro trial" pill,
  "Trial, N days left" on the customer and in the list, an "On trial"
  view. The 5-minute ops cron runs `ops_end_trials`: due trials go back
  to the plan (and overrides) from before; a customer who started paying
  keeps the plan. The customer's Settings → Plan says until when.
- **Also fixed:** the new trial column made the `plans(...)` embed in
  `getWorkspacePlan` ambiguous (now `plans!workspaces_plan_id_fkey`);
  long staff dialogs scroll inside the screen (a plan change listing
  every limit pushed the buttons off a 720px screen).
- **To deploy:** `npx supabase db push --linked` (100, 101 and 102), deploy.
- **Tested:** `npm run check` (872 unit tests), all 64 integration files
  (398 tests, including the new `pause-and-trials.test.ts`), and
  `admin.spec.ts` (13 passed) against `shared-admin-3011` with
  `prod-3007`. Screenshots in `docs/screenshots/pause-and-trials`
  (not committed).
- **Next:** nothing open from the admin handoff.

**Haikuform, step 3 of 3** (2026-12-05, migration 101): the staff portal
redesign. New shell and screens, typed plan limits instead of JSON,
codes in the approval dialogs, the audit trail in sentences, operations
with switches behind dialogs, and the §6 fixes. See DECISIONS.md
(2026-12-05, step 3).

- **To deploy:** `npx supabase db push --linked` (100 and 101), deploy.
- **Tested:** unit tests, and `admin.spec.ts` against the
  `shared-admin-3011` build with `E2E_SENTRY_INGEST=http://127.0.0.1:4606`.
  Restart that server between back-to-back runs: its in-process sign-in
  limits outlive the database reset in global setup.
- **Next:** pause form, staff preview and trials (done above).

**Haikuform, step 2 of 3** (2026-12-05, no migration): builder fixes.
Answer options edited on the question, jumps added from an answer (read
back as a sentence, forward only), logic marks in the question list, a
clickable Map, "Start a new form", a blank-form start with a checklist,
a "Recently used" picker, and jumps to a deleted question kept as logic
issues to fix. Also fixes the default font (Zen Kaku Gothic New) not
loading on forms. See DECISIONS.md (2026-12-05, step 2).

- **To deploy:** deploy. Nothing else.
- **Next:** step 3 (done above).

**Haikuform, step 1 of 3** (2026-12-05, migration 100): FormCraft is
now Haikuform. New font, colours, logo, favicon, pill headers, landing
page, default form theme, and the rename (old technical names still
accepted). See DECISIONS.md (2026-12-05).

- **To deploy:** `npx supabase db push --linked` (100), deploy, set
  `EMAIL_FROM` to say Haikuform in Vercel, and paste the rebuilt
  `supabase/templates/*.html` into the hosted project's auth email
  templates.
- **Next:** step 2 (done above); step 3, admin redesign (8 screens).

## Previous milestone

**Six gap features and checkout** (2026-11-27, migrations 79–86):
archiving to spec, link preview and SEO (share cards, re-encoded images,
noindex by default, sitemap), the API on Free with a per-workspace token
bucket, the font library catalogue with heading fonts and 66 themes,
custom email templates, the SOC 2 wording check, checkout (Stripe in
USD, Razorpay in INR) and feature switches. See DECISIONS.md
(2026-11-27).

- **To deploy:** `npx supabase db push --linked` (79–86), deploy, then
  set the billing variables in `.env.example` (Stripe and/or Razorpay)
  and add their webhooks. Until they're set, Settings → Plan keeps the
  upgrade request.
- **Next:** tax collection for checkout; moving files to R2.

**Pricing plans and quotas** (2026-11-26, migrations 77–78, branch
`claude/hardening`): Free / Starter / Pro / Business from the pricing
doc, with a public `/pricing` page, per-plan quotas (emails, address
lookups, AI credits by model, storage, API limits, seats, domains),
feature gates on the server, upgrade requests to staff, form archiving,
link preview and SEO, email branding, a 1,959-family font library and
53 themes. See DECISIONS.md (2026-11-26).

- **To deploy:** `npx supabase db push --linked` (migrations 77–78),
  then deploy. No new environment variables are needed.
- **Next:** checkout (Razorpay and Stripe) and add-ons; moving file
  storage to R2.

Earlier, Super Admin Phases 2–5 (migrations 70–76) went live on
2026-11-25: reports, operations, the AI gateway, privacy requests,
retention, access reviews and drills.

### Hardening

**Hardening** (2026-11-03, migrations 54–59, branch `claude/hardening`):
background work every minute via Supabase's scheduler, requests running
only their own jobs, rotatable and row-bound encryption keys,
per-purpose signing keys, Sentry actually wired, health checks for every
queue, pruning of finished work, CI security scanning, optional upload
malware scanning, per-form embed allowlist. See DECISIONS.md.

**To deploy the hardening:**

1. `npm run db:migrate` (migrations 54–59).
2. In the Supabase SQL editor, once:
   `select public.schedule_background_jobs('https://<your app>', '<CRON_SECRET>');`
3. Set `ENCRYPTION_KEYS` (see `.env.example`), deploy, then run
   `npm run secrets:reencrypt` against production.
4. Set `NEXT_PUBLIC_SENTRY_DSN` to receive errors.
5. Recommended at the edge (Vercel Firewall → rate limiting rules):
   limit `/api/responses/*`, `/api/payments/*` and `/f/*` per IP.
6. Optional: `CLAMD_HOST` for upload scanning.
7. Point an uptime monitor at `/api/cron/health` (Bearer CRON_SECRET).

**Still open:** confirm the Supabase project is in Singapore, like the
Vercel functions (`sin1`). The 57 app files that keep the service-role
client each have a recorded reason (`tests/unit/admin-client-allowlist.ts`);
moving the anonymous respondent routes onto narrow database functions is
the next step if that list should shrink further.

### Phase 7

**MASTER SPEC — Phase 7 (final): payments and Razorpay / UPI** (2026-11-03,
migration 52) — every master-spec phase is now built:

| Item | What                                                                                                       |
| ---- | ---------------------------------------------------------------------------------------------------------- |
| F-22 | In-form payment step, order-total amounts, coupons, payment attempts, paid-only receipts, refunds recorded |
| F-35 | Razorpay (INR: cards, UPI…): orders, verified Checkout signatures, signed webhooks, one paid state         |

Decisions: `DECISIONS.md` (2026-11-03 — the product owner's money rules).
Tests: `phase7` (unit), `payments-razorpay` (integration), `phase7.spec.ts`
(E2E, against a stand-in Razorpay); `payments.spec.ts` updated for the
payment step.

**To deploy:** `npm run db:migrate` (migrations 52–53; 53 fixes booking under load). Each workspace that
takes Razorpay payments connects it in Settings → Connections and adds
the shown webhook URL in Razorpay (events `payment.captured`,
`payment.failed`, `order.paid`, `refund.processed`) with automatic capture
on. Stripe workspaces add `charge.refunded` to their webhook to record
refunds.

### Phase 6

**MASTER SPEC — Phase 6: business integrations** (2026-11-02, migration
51), on the Phase 5 connector framework:

| Item | What                                                                                            |
| ---- | ----------------------------------------------------------------------------------------------- |
| F-33 | Airtable: base/table picker, field mapping, upsert on the response ID field                     |
| F-34 | Salesforce: leads or contacts, email or External ID matching, assignment rules, refresh         |
| F-36 | Notion: database picker, property mapping, page found by response ID before creating            |
| F-38 | Mailchimp: audience, merge fields, tags, consent question, double opt-in by default             |
| F-40 | Zoho CRM (upsert on Email) and Pipedrive (person by email, optional lead)                       |
| §5.3 | Per-form links with conditions; skipped/failed syncs on the timeline; replay; missed-sync sweep |

Decisions: `DECISIONS.md` (2026-11-02, Phase 6 — includes the defaults
to confirm with the product owner). Tests: `phase6` (unit), `connectors`
(integration), `phase6.spec.ts` (E2E, against a fake Airtable).

**To deploy:** `npm run db:migrate` (migration 51); register an OAuth
app with each provider you want to offer, with the connectors callback
as its redirect URI, and set its client id and secret (see
`.env.example`). Apps without credentials aren't shown.

### Phase 5

**MASTER SPEC — Phase 5: native bookings and calendars** (2026-11-02,
migration 50):

| Item | What                                                                                                   |
| ---- | ------------------------------------------------------------------------------------------------------ |
| F-27 | Booking types (hours, buffers, notice, teams), Booking question, atomic holds, manage links, reminders |
| F-43 | Google Calendar per host: busy times, idempotent events with invitations, sync of deletes and moves    |
| §5.3 | Shared connector framework: OAuth for any provider, encrypted connections, idempotent retried jobs     |

Decisions: `DECISIONS.md` (2026-11-02, Phase 5 — includes the booking
defaults to confirm with the product owner). Tests: `phase5` (unit),
`bookings` (integration), `phase5.spec.ts` (E2E).

**To deploy:** `npm run db:migrate` (migration 50); add the connectors
callback as a redirect URI on the Google OAuth client and enable the
Calendar API (see `.env.example`).

### Phase 4

**MASTER SPEC — Phase 4: intelligence and analytics** (2026-11-02,
migration 49):

| Item | What                                                                                       |
| ---- | ------------------------------------------------------------------------------------------ |
| F-23 | Edit with AI: reviewable change list, same checks as manual edits, Undo                    |
| F-29 | In-form variants (wording, order, layout); locked split; per-arm results; adopt into draft |
| F-30 | Cross-tabs + CSV, source filter, NPS passives and weekly trend, weekly digests             |
| F-30 | Confidential 360 feedback: report only, threshold groups, no individual access             |

Decisions: `DECISIONS.md` (2026-11-02). Tests: `phase4` (unit),
`variants-analytics` (integration), `phase4.spec.ts` (E2E).

**To deploy:** `npm run db:migrate` (migration 49), then
`npm run db:seed-templates` for the 360 template.

### Phase 3

**MASTER SPEC — Phase 3: distribution, communication and documents**
(2026-10-31, migration 48):

| Item | What                                                                                              |
| ---- | ------------------------------------------------------------------------------------------------- |
| F-07 | PDF documents: summary, order, registration, certificate; per-form numbers; emailed once          |
| F-25 | Notification rules (conditions, merge subjects, answers, PDF) and a daily digest                  |
| F-24 | Embed SDK: inline, popup, slide-in, side tab, full page, button; delay/scroll triggers; analytics |
| F-44 | LinkedIn Insight Tag and TikTok Pixel; consent prompt; Global Privacy Control; dedupe             |

Decisions: `DECISIONS.md` (2026-10-31). Tests: `phase3` (unit),
`documents-notifications` (integration), `phase3.spec.ts` (E2E).

**To deploy:** `npm run db:migrate` (migration 48); the digest cron is
in `vercel.json`.

### Phase 2

**MASTER SPEC — Phase 2: records, data models and portability**
(2026-10-30, migration 47):

| Item | What                                                                                 |
| ---- | ------------------------------------------------------------------------------------ |
| F-03 | Records view: review status, assignee, private comments; list filters by both        |
| F-31 | Per-response timeline (emails, webhooks, Sheets, payment, team actions); safe replay |
| F-04 | Product block: items, prices in minor units, quantities; server-priced saved order   |
| F-10 | Signature: draw or type, PNG upload, signed time; not a certified signature          |
| F-05 | Import from a public Google Forms or Typeform link, with a field-level report        |

Decisions: `DECISIONS.md` (2026-10-30, Phase 2). Tests: `phase2`,
`form-import` (unit, importer fixtures in `tests/fixtures/import`),
`records-timeline-orders` (integration), `phase2.spec.ts` (E2E).

**To deploy:** `npm run db:migrate` (migration 47).

### Phase 1

**MASTER SPEC — Phase 1: authoring and question types** (2026-10-30,
migration 46; spec in `docs/master-spec.md`):

| Item | What                                                                                 |
| ---- | ------------------------------------------------------------------------------------ |
| F-01 | Classic layout: pages split by page breaks, same engine (Design → Layout)            |
| F-11 | Matrix (single or several per row)                                                   |
| F-12 | Picture choice (images on choice options)                                            |
| F-13 | Address with configurable and required parts                                         |
| F-18 | Ranking (all or top N; tap, drag or arrow buttons)                                   |
| F-20 | Time and date-time (windows, steps, 12/24 h, time zones, daylight saving)            |
| F-28 | Link prefill of visible answers                                                      |
| F-14 | Custom CSS, scoped to the form, versioned with the draft                             |
| F-15 | Kiosk mode (Settings → Kiosk mode, `?kiosk=1`)                                       |
| F-09 | Shared question blocks: library, versions, locked copies, reviewed updates, rollback |

Decisions: `DECISIONS.md` (2026-10-30). Tests: `phase1-types`, `blocks`
(unit), `question-blocks` (integration), `phase1.spec.ts` (E2E).

**To deploy:** `npm run db:migrate` (migration 46).

### Phase 0

**MASTER SPEC — Phase 0: who can respond** (2026-10-28, migration 45).
The developer master spec (48 decisions, phases P0–P7) is the roadmap
now; Phase 0 is built:

| Item | What                                                                                     |
| ---- | ---------------------------------------------------------------------------------------- |
| F-46 | Close date + closed message; enforced in `complete_response_atomic`                      |
| F-47 | Response cap + full message; exact under racing submits (form-row lock, mutation-proven) |
| F-48 | Shared form password: scrypt hash in a server-only table, per-form signed unlock cookie  |
| F-26 | Cloudflare Turnstile per form, verified at submit, fails closed                          |

Settings → Closing / Password / Spam protection; "Closed" / "Full" on
the forms list. Decisions: `DECISIONS.md` (2026-10-28). Tests:
`form-availability` + `form-access` + `turnstile` (unit),
`form-availability` (integration), `form-access.spec.ts` (E2E).

**To deploy:** `npm run db:migrate` (migration 45). For CAPTCHA, create
a Turnstile widget (add every form host, including custom domains) and
set `NEXT_PUBLIC_TURNSTILE_SITE_KEY` + `TURNSTILE_SECRET_KEY`.

### Phase 3

**PHASE 3 — Wave A** (2026-10-03, migrations 33–37):

| Item  | What                                                                               |
| ----- | ---------------------------------------------------------------------------------- |
| P3.8  | Conversion insights on Summary (bottleneck question, required drop-off, sources)   |
| P3.9  | A/B tests between two published forms; stable split, per-arm stats, z-test, winner |
| P3.10 | Version history: who published, responses per version, restore into draft          |
| P3.11 | API: scopes, `/forms/:id`, `/responses/:id`, cursor pagination, errors, versioning |
| P3.13 | 2FA: TOTP + recovery codes, enforced in the database                               |
| P3.14 | Audit log (Settings → Audit log)                                                   |
| P3.15 | Granular permissions per member, enforced in RLS                                   |
| P3.16 | Workspace retention for completed responses                                        |

**PHASE 3 — Wave B** (2026-10-03, migration 38): AI, gated on
`ANTHROPIC_API_KEY` and plan credits — copilot review with one-click
rewordings (P3.2), response summaries with verified quotes (P3.3), tags
(P3.4), sentiment (P3.5), AI lead score from the creator's criteria
(P3.6), optional follow-up questions for respondents (P3.7). Tested
against a stand-in model only; not yet run against the real one.

**PHASE 3 — Wave C** (2026-10-03, migrations 39–40): SAML SSO through
Supabase Auth with a "require SSO" switch enforced in the database
(P3.12), SCIM 2.0 user provisioning (P3.18), privacy requests and an
honest controls document with no certification claims (P3.17,
`docs/compliance.md`). A real SAML sign-in has not been exercised — it
needs an identity provider.

**To deploy:** `npm run db:migrate` (33–40); enable TOTP in Supabase
(Authentication → MFA); set `ANTHROPIC_API_KEY` for the AI features;
for SSO, `supabase sso add` then `npm run sso:set`.

**Phase 3 is complete.**

**LOGIC SPEC — remaining phases** (2026-10-03, migrations 41–42):
adaptive assessments (20), progressive profiling (23), external data
lookups (24) and performance benchmarks (36) — see
`docs/logic-engine.md` §4 and four `DECISIONS.md` entries.

**Nothing from the phase lists is left unbuilt.** What still needs real
accounts or keys to verify end to end: the AI features against the real
model (`ANTHROPIC_API_KEY`), a real SAML identity provider, and the
Phase 2 providers (Stripe, HubSpot, Resend, Vercel domains, Google
OAuth, Zapier/Make listings). Still deliberately not built: dynamic
options from data (spec phase 8) and automations beyond
webhooks/Sheets/email (25).

### Phase 2

**PHASE 2 — CONVERT & INTEGRATE** (2026-10-02) — all 23 PRD items built,
in six waves, each with migrations, unit + integration + E2E tests and a
DECISIONS.md entry:

| Wave          | Items                                                                                                                 |
| ------------- | --------------------------------------------------------------------------------------------------------------------- |
| 0 Foundations | Plans, entitlements (data, not code), usage metering — migration 25                                                   |
| 1 Conversion  | P2.9 redirects + delay, P2.8 resume links, question pools + shuffled options, carry-forward options — 26–27           |
| 2 Teams       | P2.19 owner/admin/editor/viewer in RLS, invitations, workspace switcher; P2.20 folders; P2.1 badge by plan — 28       |
| 3 Branding    | P2.22 paid + uploaded fonts, P2.2 custom domains (DNS TXT, proxy routing, re-check) — 29                              |
| 4 Outbound    | P2.18 confirmation emails, P2.12 pixels, P2.23 popup embeds, P2.13 Zapier/Make (API keys + /api/v1), P2.14 Slack — 30 |
| 5 External    | P2.16 scheduling, P2.21 multilingual, P2.15 HubSpot, P2.17 Stripe — 31–32                                             |

Already there before: P2.3–P2.7, P2.10, P2.11 (logic engine, partial
responses, drop-off, UTM).

**Needs the user's accounts to go live** (everything is tested against
fakes): Stripe keys + webhook, HubSpot token, Resend (emails/invites),
Vercel token (custom-domain TLS), Calendly/Cal.com links, Zapier/Make app
listings, Google OAuth client (Sheets), `ANTHROPIC_API_KEY` (AI).

**To deploy:** `npm run db:migrate` (migrations 24–32), set the new
optional env vars in `.env.example`, add the `/api/cron/domains` cron
(in vercel.json), assign plans with `npm run plan:set`.

**LOGIC, SCORING & INTELLIGENCE ENGINE** (2026-10-02) — one deterministic
event → condition → action engine shared by the builder Preview, the
live form and the server's authoritative walk; legacy rules keep
working (translated at evaluation). Details, status per spec phase and
what's not built: `docs/logic-engine.md` §4. Decisions: `DECISIONS.md`
(2026-10-02, three entries).

- Engine: conditions, expressions/formulas, typed variables, rules,
  visibility, cross-field validation, scoring, outcomes, recall, URL
  fields (migration 24), static analysis.
- Builder: Logic view (Rules, Variables, Map, Check), per-question show
  condition / checks / scoring, Preview simulator with a "why" trace,
  five logic templates.
- AI: "Describe a rule" and "Describe your form" — proposals validated
  like hand-made logic, gated on `ANTHROPIC_API_KEY`.
- Results: variables and URL values on the response detail and in
  webhooks; Summary "Results" (endings reached, variable stats).

Not yet: running the AI features against the real model (no key here).
Spec phases 19, 20, 23, 24 and 36 were added on 2026-10-03 (above).

**To deploy:** `npm run db:migrate` (migration 24), optional
`ANTHROPIC_API_KEY`, `npm run db:seed-templates` for the logic templates.

### Earlier milestone

**NEW UI — "Index Card" design handoff** (2026-10-01 → 10-02) — every
page restyled to the handoff (`design_handoff_formcraft`, Parts 1–8),
light and dark. Where a board shows something the product doesn't do,
the simplest safe option won; each case is in `DECISIONS.md`
(2026-10-02).

- Part 1: design tokens (light/dark), components, status chips, icons.
- Parts 2–3: landing, auth, app shell, dashboard, templates, settings,
  first-run welcome dialog, getting-started checklist.
- Part 4: builder — tile question list with drag reorder, Add question
  menu, in-place canvas on the respondent stage, settings / Design /
  ending panels, Logic rules + map, save-state pill, Share popover (link,
  QR, embed), Preview dialog, small-screen state.
- Part 5: form sections in the app frame — Responses (filters in the URL,
  also applied to CSV export; Summary charts), response detail,
  Integrations (webhooks, Sheets, email notifications), Settings, Share.
- Part 6: one respondent renderer (stage) for the public form, Preview
  and the builder canvas.
- Parts 7–8: system pages, shared email layout (notification + Supabase
  Confirm/Reset templates), tab titles, wide-screen rules.
- Not built from the boards (see DECISIONS): answer search, Popup embed,
  extra notification recipients / daily digest, "Email me a link".

**HARDENING + REGRESSION GUARD RAILS** (2026-10-01) — a creator/
respondent walkthrough, two independent reviews and a reported bug
(forms that looked "incomplete" after a long idle) turned into verified,
committed batches. Every fix has a test that fails without it; the
riskiest ones were proven by mutation (remove the fix, watch the test
fail). Full list and reasoning: `DECISIONS.md` (2026-10-01).

- **Respondent data:** atomic validate-first autosave/complete; the
  spam trap flags instead of discarding (the reported bug); path-only
  file answers; idempotent completion; cleared answers deleted.
- **Tenancy:** self-granted owner rows, public reads of drafts and
  client-callable publish closed (migration 18, `rls-isolation.test.ts`).
- **Integrations:** idempotent, leased, recoverable webhook and Sheets
  jobs; signed OAuth state; formula neutralisation; `/api/cron/health`.
- **Logic:** forward-only jumps, real-option rules, runtime loop guard
  for forms published earlier, property tests.
- **Data lifecycle:** storage cleanup past 1000 rows, exact leads in SQL,
  one funnel definition, bot/creator views excluded.
- **Creator surfaces:** trustworthy Share-page lead status, phone menu
  as a real dialog, safer embed, focus moves with the question, contrast
  and labelling fixes found by axe.
- **Abuse:** client address no longer trusts visitor-written
  `X-Forwarded-For`; `/start` limit sized for shared networks.

Checks: 245 unit + 100 integration tests, plus the Playwright suite on
desktop and phone (see `docs/testing.md` for what each covers); CI also
lints database functions and pins the Supabase CLI.

**To deploy** (also in README): `npm run db:migrate` for migrations
14–23, `CLIENT_IP_HEADER` if not on Vercel, an uptime monitor on
`/api/cron/health`.

Remaining before production: file malware scanning service, Resend and
Google OAuth credentials (the Sheets reconnect journey can't be
automated without a real client), Supabase redirect URLs (see README).

### Earlier milestone

**PRD GAP CLOSURE — v0 = Phase 1 + P2.7** (2026-09-30), three batches:

1. Unfinished-response data: starts on first interaction, In progress
   vs Abandoned (30 min), referrer/UTM capture, per-question drop-off,
   time spent.
2. Privacy: per-form "save unfinished answers" (server-enforced),
   respondent notice, retention auto-delete (daily cron).
3. Phase 1 must-haves: account settings + deletion, notification
   toggle, editable link, honeypot + shared (Postgres) rate limits,
   unsaved-edit guard, dashboard Unpublished/Preview/Rename/Publish,
   analytics periods, product events, embed auto-height + attribution,
   question type change, screen images with alt text, lead search,
   `vercel.json` crons.

Remaining before production: file malware scanning service, Resend and
Google OAuth credentials, Supabase redirect URLs (see README).

### Earlier milestone

**LEAD CAPTURE + REDESIGN** (2026-09-30):

- Fixed published forms restarting from question one mid-fill (an
  autosave revision race; regression test `autosave-race.spec.ts`).
- Lead capture: `contact_info` question type, in every new form before
  the last question, "Add lead capture" anywhere; workspace **Leads**
  page with CSV export. Details are kept even when people don't finish.
- Responses split into **Completed / Incomplete** (who stopped where,
  progress, their answers so far); CSV export per view.
- App redesign: sidebar shell (Forms, Leads, Templates, account menu,
  mobile drawer), shared form header with Build · Share · Responses ·
  Integrations, new Share page (link, social, embed code), dashboard
  with stats and a getting-started checklist, WYSIWYG themed builder
  canvas, first-publish dialog, new landing and auth pages.
- Security: the signed-in app can't be framed (clickjacking); only
  published forms allow embedding.

### Previous milestone

**FULL-APP AUDIT** (2026-09-30) — a walkthrough of every area (builder,
runtime, dashboard, responses, integrations, auth) as a creator and a
respondent, fixing what it found in verified, committed batches. The
larger finds:

- **Password reset never worked** — the emailed link's redirect wasn't
  allowed, `/reset-password` bounced signed-in users, and the browser
  Supabase client couldn't read its env (also breaking image upload).
  New `/auth/confirm` route + E2E test through the real email link.
- **Exports and funnel stats silently capped at 1000 rows** (PostgREST
  `max_rows`): CSV export now pages; funnel counts in the database.
- **Webhook SSRF gaps**: redirects followed, loopback allowed in
  production, bracketed IPv6 / IPv4-mapped addresses unchecked, no DNS
  check. All closed.
- `javascript:`/`data:` URLs accepted for ending redirects/theme images.
- Invalid drafts showed "retrying" forever; a thrown save killed
  autosave for the session. Now explained inline and retried properly.
- Respondent runtime: server-side answer validation, Other option,
  auto-advance, keyboard handling, Strict-Mode blank first load.
- Dashboard: real response counts, "Edited" time never updated on
  autosave (migration 13), rename/duplicate/delete, nav + breadcrumbs,
  timestamps in the viewer's timezone, double-click created two forms.
- Unique-slug exhaustion, welcome screen rules, error/404/loading
  pages, README rewritten from the create-next-app boilerplate.

## Completed

- [x] Foundation through email notifications — auth, workspaces,
      dashboard, full builder UI, preview, publishing, the public
      runtime, partial responses, file uploads, response dashboard +
      CSV export, email notifications on completion. See earlier
      milestones in git history and `ARCHITECTURE.md`/`DECISIONS.md`.
- [x] **Webhooks** (`src/domains/webhooks`):
  - `signing.ts` — HMAC-SHA256 over the exact serialized payload
    string (signing must happen on the same bytes that are sent, never
    a re-serialization), plus a constant-time `verifySignature` for
    completeness. Unit-tested including a tamper-detection case (any
    mutation to the payload invalidates the signature).
  - `backoff.ts` — a genuinely bounded exponential schedule (1min →
    5min → 30min → 2hr → 12hr, then `exhausted`, never retried
    forever). Unit-tested for monotonic increase and exhaustion.
  - `payload.ts` — the one function that builds the
    `response.completed` event shape from docs/api.md, shared by the
    real dispatch path and the test-delivery path so they can never
    drift apart.
  - `queries.ts`:
    - `enqueueWebhookDeliveries` — inserts one `pending` row per
      _enabled_ endpoint on the form; enqueueing is deliberately
      separate from sending, so a slow/unreachable consumer can never
      affect the respondent-facing response.
    - `dispatchDueDeliveries` — the actual HTTP attempt (10s timeout,
      signed, bounded batch of 20), updating status/attempt_count/
      `next_attempt_at` per the backoff schedule, or `exhausted` once
      the schedule runs out.
    - `sendTestDelivery` — an immediate synthetic-payload send for the
      creator's "Test" button, intentionally **not** written to the
      delivery log (it's a connectivity check, not a real event).
  - **First attempt is immediate** (scheduled via `after()` right in
    `/api/responses/:id/complete`, same mechanism as email
    notifications); a separate `POST /api/cron/webhooks/dispatch`,
    gated by a `CRON_SECRET` bearer token (never a user session — see
    DECISIONS.md), covers retries later. This app has no long-running
    worker process, so that route needs an external scheduler (Vercel
    Cron / `pg_cron` / anything `curl`-on-a-timer) wired up at deploy
    time — documented in the route file and DECISIONS.md, not just
    assumed.
  - UI at `/forms/[id]/integrations`: add/enable-disable/delete
    endpoints, a signing secret shown once at creation (with a copy
    button), a "Test" button, and a per-endpoint delivery log (status
    badges, attempt count, timestamps). Linked from the builder's top
    bar next to "Responses".
  - **Found and fixed a real bug before it shipped**: the "show the
    signing secret once" UI called `window.location.reload()`
    immediately after creating the endpoint, which would have thrown
    away the secret before ever displaying it. Fixed by having the
    create action return the full endpoint + secret and updating
    client state directly instead of reloading.
- [x] **Verified live end-to-end**, no mocks: started a local HTTP
      receiver, added it as a real endpoint through the actual UI, hit
      "Test" and confirmed the receiver got a correctly-shaped payload
      with the right headers; **independently recomputed the HMAC
      signature in Python from the secret shown in the UI and confirmed
      it matched byte-for-byte** — the signing/verification contract is
      real, not just internally self-consistent; completed two real
      responses through the actual API and confirmed both were
      delivered automatically and logged `succeeded` in the UI;
      pointed the endpoint at a genuinely unreachable port, completed a
      response, and confirmed the delivery was recorded `failed` with
      `next_attempt_at` scheduled ~1 minute out (real backoff, not a
      guess); confirmed `POST /api/cron/webhooks/dispatch` returns 401
      with no/wrong bearer token and 200 with the right one; forced the
      retry due and confirmed the cron endpoint picked it up and
      incremented `attempt_count` to 2, still bounded, not exhausted.
- [x] 103/103 unit tests + 5/5 integration tests, lint, typecheck, and
      `next build` all green.
- [x] **Analytics** (`src/domains/analytics`, `src/lib/analytics`):
  - `events.ts` — `recordAnalyticsEvent`/`listAnalyticsEventsForForm`,
    a thin query-layer pair (no `"server-only"`, unlike most of this
    domain's siblings) so integration tests can call it directly with
    a service-role client, same as the response-engine tests do.
  - `posthog-server.ts` — a `"server-only"` best-effort wrapper around
    `posthog-node` (`flushAt: 1`/`flushInterval: 0` so a single event
    actually sends before the serverless function exits); a missing
    `POSTHOG_SERVER_API_KEY` makes it a silent no-op rather than an
    error, same pattern as Resend's `no_api_key` branch in
    `notifications/send.ts`.
  - Three call sites, chosen so the funnel counts respondent-server
    truth, never client JS that could be blocked or never run:
    `form_viewed` fires from `/f/[slug]`'s server component on every
    render (including a resumed session's refresh — a view is a view);
    `form_started` fires from `/api/responses/start`, which only ever
    runs once per response row (a resumed session skips `/start`
    entirely — see `PublicFormRuntime` — so this is exactly the "valid
    start" `computeCompletionRate` expects, never inflated by
    refreshes); `form_submitted` fires from
    `/api/responses/[id]/complete` alongside the existing notification/
    webhook `after()` work. The Postgres write (source of truth for
    the dashboard) and the PostHog capture (best-effort, for open-
    ended exploration) are separate calls at each site, and a failure
    in the Postgres write is caught locally so it can never block the
    notification/webhook side effects that run after it in the same
    `after()` callback.
  - Dashboard: `/forms/[id]/responses` now computes
    `computeFunnelSummary` server-side from `listAnalyticsEventsForForm`
    and renders a 4-card Views/Starts/Completions/Completion-rate row
    above the response table.
- [x] **Verified live**: seeded a real published form directly in
      local Postgres, hit the actual `GET /f/[slug]`,
      `POST /api/responses/start`, and `POST /api/responses/:id/
complete` endpoints, and confirmed all three `analytics_events`
      rows landed with the right `event_type`/`session_id`/`metadata`;
      confirmed the isPreview-tag-and-exclude behavior already proven
      in unit tests also holds through a real DB round-trip (integration
      test); logged into the actual dashboard in a real browser and
      confirmed the funnel card rendered Views 1 / Starts 1 /
      Completions 1 / Completion rate 100% — matching the seeded events
      exactly, not a hardcoded or stale number.
- [x] 103/103 unit tests + 11/11 integration tests, lint, typecheck,
      and `next build` all green.
- [x] **Templates** (`src/domains/templates`, `scripts/seed-templates.ts`):
  - `queries.ts` — `listTemplates` (id/title/category/description for
    the gallery) and `getTemplateById` (includes the schema, re-parsed
    through `parseFormSchema` on read so a hand-edited DB row can never
    hand the builder something invalid).
  - `scripts/seed-templates.ts` (`npm run db:seed-templates`) builds 24
    templates across 8 categories (Feedback, Surveys, Lead Generation,
    HR & Recruiting, Events, Education, E-commerce, Marketing) using
    the same `createQuestion`/`createOption`/`createEnding` helpers the
    builder UI itself uses, then runs every one through the real
    `parseFormSchema`/`validateSemantics` pipeline before writing —
    a template that failed validation would fail here, not silently
    ship. Idempotent (upserts by title), so it's safe to re-run after
    editing a template.
  - `createFormWithDraft` (`src/domains/forms/queries.ts`) now takes an
    optional `initialSchema`, so a template-created form reuses the
    exact same slug-allocation/insert logic as a blank one — a
    template is just a form whose first draft didn't start blank.
  - UI: `/templates` — a gallery grouped by category, "Use this
    template" per card (a bound server action, `createFormFromTemplateAction`),
    plus "Start from scratch" at the top. Linked from the dashboard's
    header and its empty state (which already said "pick a template"
    with nothing behind it before this).
- [x] **Verified live**: ran the seed script against local Postgres —
      all 24 schemas passed real validation and were inserted; loaded
      `/templates` in a real logged-in browser session and saw all 24
      cards grouped into their 8 categories; clicked "Use this
      template" on the CSAT template and confirmed it redirected into
      the actual builder at `/forms/[id]` with the form titled
      "Customer Satisfaction Survey (CSAT)" and all 4 of its questions
      (welcome + 3) plus its ending present — not the blank 2-question
      starter a normal "New form" produces.
- [x] 119/119 unit tests + 16/16 integration tests, lint, typecheck,
      and `next build` all green.
- [x] **Google Sheets** (`src/domains/sheets`):
  - `crypto.ts` — AES-256-GCM encrypt/decrypt for tokens at rest
    (`sheets_connections.encrypted_tokens`), key derived from
    `APP_SECRET`, fresh random IV + auth tag per encryption so
    tampering with a stored row is detected on decrypt.
  - `oauth.ts` — `buildAuthorizeUrl`/`exchangeCodeForTokens`/
    `refreshAccessToken` against Google's real endpoints (both take an
    optional endpoint override, specifically so they can be exercised
    against a fake local server — see "Verified live" below).
    `isGoogleOAuthConfigured()` lets routes/UI degrade to a clear
    "not configured" state instead of a broken redirect when
    `GOOGLE_OAUTH_CLIENT_ID`/`_SECRET`/`_REDIRECT_URI` aren't set.
  - `row.ts`/`append.ts` — builds one Sheets row per completed
    response using the _same_ `formatAnswerValue`/`questionColumnLabel`
    CSV export already uses (a form's Sheet and its CSV export can
    never disagree about columns), then POSTs it via
    `values.append` (`apiBase` overridable, same reason as above).
  - `queries.ts` — connection CRUD (`saveConnection` upserts by
    `form_id`, which is unique on the table, so reconnecting replaces
    rather than duplicates) and `enqueueSheetsSync`/
    `dispatchDueSheetsSyncs`, which deliberately reuse
    `@/domains/webhooks/backoff`'s bounded schedule rather than
    duplicating it — same shape as the webhooks retry sweep, down to
    the `pending`/`failed`/`exhausted` status lifecycle.
  - Routes: `/api/integrations/google/authorize` and `/callback`
    (session-authenticated, re-verify workspace ownership of the form
    id carried in OAuth `state` since `state` is attacker-visible —
    see the route's own comment) and `POST /api/cron/sheets/dispatch`
    (`CRON_SECRET`-gated, same pattern as the webhooks cron route).
    The first sync attempt is immediate via `after()` in
    `/api/responses/[id]/complete`, wrapped in its own try/catch so a
    Sheets failure can never affect the notification/webhook work
    that already succeeded before it.
  - UI: the Sheets section on `/forms/[id]/integrations` — a "not
    configured" alert when the server has no OAuth client, "Connect
    Google Sheets" otherwise, then a spreadsheet-id field, an
    enable/disable toggle, disconnect, and a sync log.
- [x] **Verified live, to the actual limit of what's possible without
      a real Google Cloud project**: a tiny local HTTP server stood in
      for Google's token + Sheets API endpoints (`dispatchDueSheetsSyncs`
      takes their base URLs as options for exactly this); ran a genuine
      end-to-end cycle — an expired stored access token triggered a
      real refresh call, the refreshed token was persisted back
      encrypted, and the response's actual answer ("Ada Lovelace")
      arrived in the fake server's received row; also verified a
      failure is recorded `failed` with `next_attempt_at` scheduled
      forward (bounded backoff, not exhausted on one miss) and that
      stored tokens never contain the raw secret in plaintext.
      Separately, with placeholder `GOOGLE_OAUTH_CLIENT_ID`/`_SECRET`
      set, clicked "Connect Google Sheets" in a real browser and
      confirmed it reached the **real** `accounts.google.com` consent
      endpoint with the correct scope/state/`access_type=offline`/
      `prompt=consent` params — Google itself returned
      `Error 401: invalid_client`, which is exactly the expected
      boundary (no real client is registered) and confirms the entire
      flow is correct right up to that boundary.
- [x] **Fixed a real bug found via live testing**: signed-in visitors
      got a false 404 on every public form link — the RLS policies
      backing `/f/[slug]` were scoped `to anon` only, so a logged-in
      session (running as the `authenticated` Postgres role) matched no
      SELECT policy at all. Migration
      `00000000000011_public_form_read_for_authenticated.sql` fixes it;
      `tests/integration/public-form-access.test.ts` is a new
      RLS-respecting test (signs in as a real user via the anon-key
      client, not the service-role client every other integration test
      uses) that closes the coverage gap that let this ship — see
      DECISIONS.md.
- [x] **Rate limiting extended to auth** (`src/app/(auth)/actions.ts`):
      login (10/10min, keyed IP+email so one shared IP can't lock out
      every account behind it), signup (10/hour/IP), forgot-password
      (5/hour/IP, silently no-ops into the same "check your email"
      redirect when limited — a different response shape here would
      leak account-enumeration signal). `src/lib/http/client-ip.ts`
      adds the Server Action equivalent of the route handlers'
      `getClientIp`. Verified live: scripted 12 submissions against a
      running production build through the real login form and
      `document.body.innerText` correctly ~flipped from "Incorrect
      email or password" to "Too many attempts..." exactly once the
      10-attempt threshold was crossed.
- [x] **Runtime accessibility fixes** (`src/components/runtime/form-runtime.tsx`):
      found and fixed a real bug where `RuntimeQuestionInput` had no
      `key={question.id}`, so React reused the same DOM `<input>` across
      two consecutive same-type questions (e.g. "First name" →
      "Last name") — `autoFocus` never refired and focus never moved,
      a real WCAG 2.4.3 (Focus Order) failure, not just a nice-to-have.
      Also added `role="alert"` on the validation error message (was
      silent to screen readers) and `role="progressbar"` +
      `aria-valuenow`/`min`/`max`/label on the progress bar (was a
      purely decorative div). Verified live: seeded a form with two
      consecutive `short_text` questions, advanced past the first via
      Enter, and confirmed `document.activeElement` was the fresh
      `<input>` for "Last name", not the previous one.
- [x] 119/119 unit tests + 19/19 integration tests, lint, typecheck,
      and `next build` all green.
- [x] **Responsive/mobile pass**: walked the dashboard, builder,
      responses, integrations, and templates pages at a real 375px
      mobile viewport in a browser (not just resized devtools — actual
      layout, actual clicks). Found and fixed two real bugs. First,
      `src/app/(dashboard)/layout.tsx`'s header ran the workspace name
      and user email together into unreadable, wrapped text at narrow
      widths (`min-w-0`/`shrink-0` weren't set, so neither the text nor
      the flex row could resolve how to lay out); fixed by hiding the
      workspace name below `sm` and the email below `md` (secondary
      chrome, not essential at a glance) while keeping the logo and
      "Log out" always present. Second,
      `src/components/builder/form-builder.tsx`'s top toolbar
      (Integrations/Responses/View live/Unpublish/Preview/Publish) had
      no overflow handling and visually overlapped the back button at
      mobile widths; fixed with `overflow-x-auto` + `[&>*]:shrink-0` on
      that group so it scrolls within its own bounds instead of
      breaking the header layout. The responses funnel/table,
      integrations panels, and templates gallery all already reflowed
      correctly with zero changes.
- [x] Confirmed both fixes live in the browser at 375px width, not
      just by reading the CSS.
- [x] **Security/adversarial review pass**, run live against the
      actual running app (curl + a real browser), following the spec's
      quality_gate checklist. All of the following held up under live
      testing: forged/cross-form ids (unknown response id, unknown form
      id, a SQL-injection-flavored `formId` string, an upload request
      against a question id that doesn't belong to that form) correctly
      404/400 with no leak; an oversized 300KB payload correctly 400s
      before ever reaching Zod (`MAX_BODY_BYTES`); malformed answer
      shapes (array/string instead of object, missing fields, invalid
      JSON) correctly 400 with no 500s; an XSS payload submitted as a
      free-text answer renders as inert text on the response detail
      page (confirmed live — no raw script tag reaches the DOM, no
      alert fires; React's default escaping holds, nothing in this
      codebase bypasses it with `dangerouslySetInnerHTML` for
      respondent-supplied text); CSV formula injection was already
      mitigated by `neutralizeFormulaInjection` (confirmed live via the
      real export endpoint); the cron routes correctly 401 with
      no/wrong bearer token; the rate limiter doesn't false-positive on
      a normal few-request burst.
- [x] **Found and fixed a real gap**: `saveResponseAnswers` and
      `completeResponse` (`src/domains/responses/queries.ts`) accepted
      and persisted any `question_id` key a client sent, never checking
      it against the form's actual schema — a forged key got written
      straight into the `answers` table tied to a real `response_id`.
      Not a cross-tenant leak (the dashboard/CSV export only ever look
      up known question ids, so garbage keys were invisible, just dead
      weight) but a real violation of CLAUDE.md rule 1 and an unbounded
      storage-abuse vector (up to 120 requests/10min times arbitrary
      distinct keys per request). Fixed with
      `filterAnswersToKnownQuestions`, applied before every write in
      both functions; verified live against the real running API,
      confirming via a direct Postgres query that only the legitimate
      answer landed. New regression test in
      `tests/integration/responses.test.ts` covers both call sites.
- [x] 119/119 unit tests + 20/20 integration tests, lint, typecheck,
      and `next build` all green.
- [x] **E2E tests** (`tests/e2e`, Playwright):
  - `helpers.ts` — creates real, already-confirmed users via the
    GoTrue admin API (never a hand-crafted `auth.users` row — a real
    bug hit earlier this session, see DECISIONS.md), and cleans up
    every workspace a test creates before deleting the user
    (`workspaces.owner_id` is `on delete restrict`, deliberately, so
    cleanup order matters).
  - `auth.spec.ts` — signup reaches the check-email step; login with
    valid/invalid credentials; logout.
  - `form-builder.spec.ts` — dashboard empty state creates a form;
    add/edit/delete a question with autosave confirmed via reload.
  - `publish-and-respond.spec.ts` — publish, then complete the form in
    a genuinely separate browser context (no shared cookies) acting as
    an anonymous respondent, then confirm it shows in the creator's
    response dashboard.
  - `partial-response-resume.spec.ts` — a mid-form reload resumes from
    the same in-progress answer.
  - `duplicate-submit.spec.ts` — retries the real `/complete` HTTP call
    with the same idempotency key and asserts no duplicate.
  - `templates.spec.ts` — using a template twice proves the template
    itself is a read-only reference (editing the first copy never
    shows up in the second).
  - 6 of the 14 documented journeys (`docs/testing.md`) have coverage;
    the rest (question validation/logic/endings config, theming,
    response-dashboard-as-its-own-spec, CSV export, notification
    email, webhook delivery, analytics) are an explicitly tracked gap,
    not a silent one.
  - **Found two more real bugs**, both on the very first run of a
    genuinely new kind of test this codebase didn't have before:
    - `forms.slug` was only unique per-workspace
      (`unique(workspace_id, slug)`), but the public runtime looks a
      form up by slug alone — two different workspaces each leaving a
      form titled "Untitled form" (the literal default every new form
      starts with) broke the public URL for both with a
      `PGRST116: "multiple rows returned"` 500. Fixed in migration
      `00000000000012_forms_slug_globally_unique.sql` (global
      uniqueness, normalizing pre-existing duplicates first) —
      `createFormWithDraft`'s existing duplicate-key retry logic
      handles the rest with no app-code change needed.
    - `updateSession` (`src/lib/supabase/middleware.ts`) redirected an
      authenticated visitor away from "auth pages" using
      `path.startsWith(prefix)`, so `/signup` as a prefix also matched
      `/signup/check-email` — a just-signed-up, already-session'd user
      (this local dev environment auto-confirms) got bounced straight
      to `/dashboard` and never saw the "check your email"
      instructions meant for them. Fixed by matching the four real
      auth-entry paths exactly instead of as prefixes.
  - New integration regression test for the slug fix
    (`tests/integration/public-form-access.test.ts`, cross-workspace
    collision + auto-suffix + no-PGRST116 assertions).
  - CI: `.github/workflows/ci.yml` gained a second job
    (`integration-and-e2e`) that installs the Supabase CLI, runs
    `supabase start` (applying every migration), maps its connection
    details into this app's actual env var names, then runs
    integration tests and the full E2E suite. Verified every piece of
    this locally (the CLI commands, the env-var mapping, the test
    runs themselves); the workflow file itself hasn't been observed
    running inside an actual GitHub Actions runner, since this
    environment has no way to trigger one.
  - Also fixed `npm run format:check` (Prettier), which every prior
    milestone this session had been silently failing — it's listed in
    CI's first job but nothing local had been running it. Reformatted
    the whole repo once; should stay clean going forward since it's
    now actually gating something.
- [x] 119/119 unit tests + 21/21 integration tests + 9/9 E2E tests
      (chromium), lint, typecheck, format check, and `next build` all
      green.

## Deliberately deferred (not started)

- **Registering a real Google Cloud OAuth client** — everything on the
  code side of Google Sheets is implemented and verified (see above):
  encrypted token storage/refresh, the sync/backoff/retry engine, the
  connect/disconnect UI, and both OAuth routes, verified against a
  real local fake-Google server plus one live hit against Google's
  actual consent endpoint. The one remaining piece is registering an
  actual OAuth client in a Google Cloud project (client id/secret,
  configuring the consent screen, requesting the `spreadsheets` scope,
  and — for a client used by real users rather than just this
  workspace's owner — Google's app verification review), which is an
  external, non-code action outside this environment. At deploy time:
  create the OAuth client, set `GOOGLE_OAUTH_CLIENT_ID`/
  `GOOGLE_OAUTH_CLIENT_SECRET`/`GOOGLE_OAUTH_REDIRECT_URI` (see
  `.env.example`), and the feature is live with no code changes.
- **The builder's 3-pane editing UI is not mobile-optimized** —
  question list + center canvas + right settings panel is a genuinely
  desktop-oriented layout (same scope decision comparable tools like
  Google Forms' and Typeform's own builders make; only their
  _respondent-facing_ forms are mobile-first). It doesn't break or
  overlap at mobile width, it scrolls horizontally like a dense
  editing surface — a deliberate, documented scope line, not an
  oversight (see DECISIONS.md). Every page a mobile visitor actually
  needs — the public respondent runtime, and the dashboard/responses/
  integrations/templates pages a creator might check on a phone — is
  fully responsive and verified.
- **Webhook SSRF DNS-rebinding protection** — fixed since this was
  written: `safeFetch` checks the connected address inside the
  connection (a1cdba0, 2026-10-27).

- **Remaining 8 of 14 documented E2E journeys** — question validation/
  logic/multiple-endings configuration, theming + preview, a dedicated
  response-dashboard spec (table/detail/delete), CSV export,
  notification email (local Supabase's Inbucket/Mailpit could back
  this), webhook delivery (against a local test receiver, same
  approach the webhooks milestone verified with manually), analytics
  numbers. Explicitly tracked in `docs/testing.md`'s per-journey
  status table, not silently dropped.
- **CI's `integration-and-e2e` job** now runs on every push to main.
  It failed from 2026-12-07 on one stale phone check in
  `lead-capture.spec.ts` (the count heading is hidden on phones since
  the phone fixes; the test now checks the "Unfinished" chip there).

## In progress / next actions (in order)

1. The remaining E2E journeys listed above, as time allows — not
   blocking, since the highest-risk flows (auth, builder CRUD,
   publish→respond, partial-response resume, duplicate-submit,
   templates) already have coverage.
2. Keep an eye on the E2E tests that sometimes fail once in CI and pass
   on retry (calculations, keyboard-journeys, phase4,
   views-and-exit-save).

## Known bugs

None currently open. The 2026-09-30 audit's fixes are summarized under
"Current milestone" above (details in each commit message).
Not bugs, but known limits: WebKit/mobile-safari E2E needs
`npx playwright install webkit` locally. Several were caught and fixed before/while
shipping this session (the webhook-secret-reload bug, the
signed-in-visitor-gets-404 RLS bug, the dashboard/builder mobile
header overflow bugs, the forged-question-id storage-abuse gap, the
cross-workspace forms.slug collision, and the auth-redirect middleware
prefix-match bug, all above).

## How to resume

1. Read `CLAUDE.md` → `ARCHITECTURE.md` → `DECISIONS.md`.
2. Check `git log --oneline -20`.
3. Start local Supabase if not running: `supabase start` (from the
   project root; requires Docker). `.env.local` already has the local
   keys — regenerate with `supabase status -o env` if it's ever
   restarted with a different project ref.
4. Run `npm run lint && npm run typecheck && npm run format:check &&
npm run test && npm run test:integration`. If the `templates` table
   looks empty locally, run `npm run db:seed-templates` (idempotent —
   safe to re-run). For E2E: `npx playwright install chromium` once,
   then `npm run e2e`.
5. Continue with the next unchecked action above — the remaining E2E
   journeys, then confirm the new CI job on a real PR.
