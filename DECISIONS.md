# Decisions

Record of choices made where the Phase 1 spec was ambiguous or left an
implementation detail open. Newest first.

## 2026-12-07 — Phone fixes P2: glitches and polish

- **Thank-you screen (P2-1)**: centred like the welcome screen, with a
  check in the theme's tint and a short line under the title. The line
  is the ending's own text, or "Your response has been sent." in the
  respondent's language (new `responseSent` string, all 11 languages).
  The builder's ending canvas matches.
- **Scale labels (P2-2)** sit above the scale, each with its number
  ("**0** Not likely", "Extremely likely **10**"), so they still read
  right when 0–10 wraps to two rows. The builder canvas uses the same
  component, so it changes too.
- **Date picker (P2-3)**: the month title opens a month grid, whose year
  opens a 12-year grid; arrows step a year or 12 years there. Escape
  goes back a level before closing.
- **Picked choice (P2-4)**: a 2px border in the theme's primary colour
  on its 16% tint, the same size as the other options (no lift, no hard
  shadow). The scale's picked number stays filled but no longer lifts.
- **Respondent spacing and Back (P2-5)**: on phones the question sits
  near the top (at most 24px of space above it, the rest below); the
  welcome screen stays centred. Back is a left chevron everywhere.
- **Builder (P2-6, P2-7)**: in-place titles are full width and grow
  without an inner scrollbar; Escape leaves the field. Segmented
  controls wrap to a second row rather than squeezing; the date
  Separator and Week start selects are full width.
- **Admin details (P2-10)**: the top bar no longer repeats the page's
  own linked trail (only one breadcrumb on desktop). "Needs your
  attention" uses as many columns as cards. Chart axes go just above
  the peak in round steps (120 → 125, not 200). Chart tooltips and the
  search page say "1 response".
- **Colours (P2-11)**, mapped to the tokens: switches are a vermilion
  track with a white knob; summary bars are vermilion for the top answer
  and indigo for the rest, without dark outlines; the admin chart is
  indigo with today in vermilion; plan badges (app and admin) use the
  vermilion tint; the "Describe your form" tile uses the vermilion tint.
  One focus ring: 3px indigo with a 2px gap in the app
  (`--shadow-focus`) and in the staff portal (was 2px ink). Respondent
  forms keep a ring in the form's own text colour (a creator's theme may
  not suit indigo), and the date boxes lose their doubled ring.
  Links stay indigo: that is the token for links, not an off-brand navy.
  **Older forms' navy**: forms on the first default were already shown
  in Haikuform's look when parsed; dashboard and template cards weren't,
  so they showed navy buttons. Cards now go through the same upgrade.
  Nothing is rewritten in the database (published versions stay
  immutable; a draft stores the new look on its next save).
- **App menu (P2-14)**: the plan, this month's responses against the
  limit, and Upgrade (Manage plan on paid plans). The close X is gone:
  the sheet closes from its scrim, Escape, or any link. The count is one
  small read of `usage_counters` per page.
- **Templates grid (P2-15)**: on phones an odd last template takes the
  whole row. **Dashboard (P2-16)**: titles wrap to two lines; dates
  older than a week are "18 Nov" this year, "Nov 2025" before.
- **One header style (P2-17)**: the pill. The app's phone header is now
  the floating pill the public site and staff portal use. A form's own
  header (back, title, tabs) stays a task header, not the app header.
- **Public site (P2-12)**:
  - Log in is in the phone header; Start free joins it from 420px (the
    hero has its own big Start button).
  - `/templates` shows a public gallery to visitors who aren't signed in
    (the proxy rewrites to `/gallery`; signed in, it's the app's page),
    and each template has a preview page to try it, saving nothing.
    The `templates` table stays readable by signed-in users only;
    migration 105 adds `public_templates()` and `public_template(id)`,
    security-definer functions returning the gallery's columns, like
    `public_plans()` for Pricing. (A service-role read was ruled out:
    that list may only shrink.)
  - Each Product menu item goes to its own line on the home page
    (`/#feature-…`), highlighted when targeted.
  - An FAQ of six questions, each answered from what the product and
    the pricing page already state.
  - **No testimonials or customer logos**: we don't have real ones, and
    made-up social proof isn't something we'd ship. Left for the owner
    to add when there are customers who agree to be quoted.
  - Footer links are 44px rows in two columns on phones.
- **Sign-up and log-in (P2-13)**:
  - "Continue with Google" shows first, only when the Google provider is
    switched on in Supabase Auth (read from its public settings, cached
    five minutes). Turning it on is the owner's task (Google Cloud OAuth
    client, then Supabase → Authentication → Providers). It returns
    through `/auth/confirm`.
  - A show-password eye on every password field there.
  - "Email me a sign-in link instead": for existing accounts only, with
    the same "check your email" answer either way (no account lookup by
    email), rate limited. Branded `magic_link.html` template added; the
    hosted project needs it pasted into Auth → Email Templates.
  - The button stays pinned at the bottom on phones; Google and the
    sign-in-link row take up most of the old empty space.

## 2026-12-07 — Phone fixes P1-10: the staff portal on phones

- **The portal's phone layout starts below 820px, not 768px.** The
  handoff says 768, but the portal already switches to its phone frame
  (top bar, bottom tabs, menu drawer) below 820px; between 768 and 819px
  that frame would otherwise sit over desktop tables. Everything in this
  stage follows the portal's own breakpoint; desktop is unchanged.
- **Tables become cards through one helper (`stack` in
  `components/admin/ui.tsx`):** the first cell and a status on top, the
  rest as lines with a label, an action full width. Used for the
  customer's team, the limits table (now vs after), approval history,
  feature switches, scheduled jobs, the form inventory (whose column heads
  stay as a row of sort links), heavy users and AI features. The plans
  comparison stays a table that scrolls: it is a grid of plans by limits.
- **Customers on a phone** are cards (name, status, owner email, plan,
  list price, forms, 30-day responses), with search, All / Paying /
  Payment failed chips and a "Filter and sort" sheet holding the other
  views, plan, sign-up date and sort. The customer page shows "Back to
  Customers", tabs named Overview, Plan, Activity, Team, and the "Send for
  approval" bar pinned above the tab bar on the Plan tab.
- **Approvals on a phone:** tabs "For me", "Asked by me", "History";
  Decline and "Approve with code" full width; history as cards so the
  outcome is never cut off.
- **Operations on a phone:** alerts first, system health as rows with a
  status pill, switches with a full-width red-outlined "Turn off…" that
  still opens the confirm dialog.
- **The menu opens from the right** (where the menu button now sits),
  headed by who is signed in and their role, grouped Customers, Platform
  (Alerts first), Trust and compliance, Team, with counts as badges and
  Sign out pinned at the bottom. Home and Approvals are left out of it
  because the bottom bar has them.
- On a phone a page's breadcrumb is replaced by a back arrow to the
  nearest page it names.

## 2026-12-07 — Phone fixes P1 rest: forms home, new-form sheet, Design, settings lists

- **The app has a four-tab bar on a phone: Forms, Templates, Inbox,
  Account (P1-1).** A form's own pages keep their own bar. The header shows
  the tab's name, a plan chip ("Free · Upgrade" or the plan's name, opening
  Plan and billing) and the avatar, which opens the existing menu (Leads,
  Blocks, Bookings, theme, log out). The search icon is gone: search sits at
  the top of Forms.
- **Inbox is a new page, `/inbox`:** the forms with responses nobody has
  opened yet (most first, each opening that form's New list), then every
  other form with responses. It reads the same `seen_at` mark as the
  per-form inbox, so there's no new data.
- **Forms home on a phone:** cards with the form's state, responses, an
  "N new" pill and when it was edited; All / Live / Drafts / Closed chips
  ("Live" leaves out forms past their closing date, which "Closed" counts);
  folders, sort and "Only forms I created" in one sheet; the month's usage
  as a neutral meter; a round "New form" button above the tab bar. Picking
  several forms at once is a desktop feature; it isn't offered on a phone.
- **New form on a phone is a sheet (P1-2):** name a blank form and create
  it, or go to a template, "Describe it" (marked "Paid plans" when AI isn't
  on the plan) or "Import from a link". The templates page on a phone
  shows categories as chips and two cards a row, and leaves out its own
  "Start from scratch" card because the sheet has it.
- **Design on a phone (P1-5) is a live preview over a short sheet.** The
  preview is the question last opened (else the first), drawn in the
  form's theme, and changes as settings do. The sheet has Theme (the
  presets as cards), Colours and a searchable list of the built-in fonts;
  button colour swatches and the font are one row each. The font library,
  uploads, logo, background, custom CSS, link themes and layout are under
  "Logo, background and custom CSS", which opens the full design panel.
  Undo and Done are in its header; it covers the tab bar while open.
- **Settings are a list on a phone (P1-9).** `/settings` opens on the
  profile row, the Plan and billing card (responses and members as indigo
  meters), Workspace (name and logo, members, domains, connected apps), an
  Advanced group for owners and admins (API keys, security, audit log),
  Help and contact (the legal contact address) and Sign out. Each row opens
  `?tab=…` with a back arrow; desktop keeps its tabs and `/settings` still
  opens Account there. A form's Settings and Integrations work the same
  way: the list of sections, each section on its own page; the form
  Settings list ends with "Notifications and connected apps", which opens
  the Integrations list. On those pages the form's big header and tab strip
  are hidden on a phone, as on Responses.
- **Usage meters are indigo, not the brand red,** on the plan page too;
  only a limit actually passed is red.

## 2026-12-07 — Phone fixes P1 core: builder, add sheet, sharing, inbox (migration 104)

- **The builder's phone layout starts below 1024px, not 768px (P1-3).**
  The handoff's rule is "phone layout below 768px", but the builder's
  three columns (questions, canvas, settings) don't fit between 768 and
  1023px either, and the old builder already switched at `lg`. So the
  builder uses the phone layout below 1024px; every other screen keeps
  768px. On those widths the builder shows one header (back, name, state,
  Preview, Publish), the question cards that open in place, and the
  four-tab bar.
- **Builder tabs: Questions, Design, Settings, Responses.** Logic,
  Languages, Integrations and Share live under Settings or the header's
  "More" menu on a phone. Inside the builder, Questions and Design switch
  panes in place; the others are links.
- **Question cards open in place; "More settings" opens full screen.**
  The card has the text, options, Required and a menu (move up/down,
  duplicate, delete). Reordering is a long press (420ms) anywhere on the
  card or an immediate drag on the grip; the menu's Move up/down is the
  way without dragging.
- **Add question is a bottom sheet** with the most-used types first and
  "See all question types" for the rest. The search box is never focused
  on open, so the keyboard doesn't cover the sheet. Page break says that
  it switches the form to the classic page-by-page layout.
- **Publishing on a phone opens "Your form is live"** (WhatsApp first,
  then the system share sheet where the browser has one, QR, email) instead
  of a toast. The embed code is one row away (`/share?embed=1`), never
  shown on a phone unless asked for.
- **Responses inbox: New and Starred are team marks, stored on the
  response (migration 104).** `seen_at` is set the first time anyone who
  may read the form's responses opens a finished response; "New" is a
  completed response with no `seen_at`. `starred_at` is set by editors
  and up, on every plan. Both are per workspace, not per person: the
  inbox is the team's. Existing responses are backfilled as seen, so
  nobody's inbox lights up as all new on the day this ships. Seen is
  marked from the page once it shows (a server action), not during the
  server render, so a prefetched link never marks a response.
- **The respondent's name** comes from a contact block, else the first
  short-text question whose label asks for a name (not "Company name",
  "Pet name" and the like), else the first email. "No name given"
  otherwise.
- **Delete with Undo (P1-7).** A delete removes uploaded files for good,
  so on a phone nothing is sent until the 5-second Undo has passed; the
  response is hidden from the list meanwhile. If the page is put away or
  closed first, the delete is sent right then (it may not reach the
  server if the browser is killed outright; the response then simply
  stays). The desktop keeps its confirmation dialog.
- **Unfinished on the Free plan:** the Unfinished chip shows only where
  the plan includes unfinished responses; on Free, one small tip under
  the list says how many left early and links to plans. It can be closed
  for good (stored in the browser).

## 2026-12-07 — Phone fixes P0-1 to P0-7

- **One currency per visitor (P0-2).** Rupees for India, US dollars
  everywhere else, on Pricing, the upgrade request and checkout alike.
  The order: `?currency=` (Pricing's "Show rupees" / "Show dollars" link), then the
  `hf_currency` cookie that link leaves (a year, HttpOnly), then the
  host's country header (`x-vercel-ip-country`), then an `en-IN`-style
  browser language. Rupee prices are shown "GST extra" only when
  `BILLING_GST_PERCENT` (whole number, 1–28) is set; Razorpay then
  charges price + GST. Unset, nothing changes from before.
- **The plan and billing period travel (P0-1, P0-3).** Pricing's
  buttons go to `/signup?plan=&billing=` (signed out) or
  `/settings?tab=plan&plan=&billing=&currency=` (signed in); signup
  passes them on as `next`, and the Plan tab opens with that plan and
  period chosen, one "Pay {total}" button. Self-serve checkout still
  needs the billing provider keys and the `checkout` flag; without
  them the same choice prefills the upgrade request.
- **Staff session on /dashboard (P0-4).** A session that has no
  customer workspace and can't get one (staff accounts are refused by
  `refuse_staff_membership`) goes to `/switch-account`, which never
  throws: sign in with another account, or the staff portal. The error
  page's second button on /dashboard goes there too.
- **NPS "1 then 0" on phones (P0-5).** A "1" waits 500 ms for a second
  digit as before; a "0" that arrives up to 1.5 s after a settled "1"
  turns it into 10 (or is dropped if the question has moved on), so it
  never lands in the next question.
- **/admin with a customer's session (P0-6).** The staff sign-in form,
  with a note that the signed-in account isn't staff; authenticator
  setup (`/admin/two-factor`) only for an active staff email.
- **Restore drills (P0-7).** Staff Operations reads the latest restore
  test, worked or not (migration 103 replaces `admin_ops_jobs`), so a
  failed drill shows "Last one failed" like the Backups section.

## 2026-12-07 — Phone fixes P0-8: new-response emails (migration 103)

- **Queue and log are one table** (`owner_email_log`): one row per
  response and recipient, unique on `response id:recipient`. The
  completion's after-response work queues and sends at once; a
  once-a-minute job (`formcraft-emails` → `/api/cron/emails`) sends
  what's due, retries after about 1, 5 and 30 minutes (4 tries), and
  queues anything a completion missed in the last 15 minutes. The
  provider gets `owner-email/{row id}` as its idempotency key, so a
  retry after a crash can't send twice.
- **Status per form** (`form_email_status`) is kept by a trigger on the
  log. "Emails not sending" shows only while `consecutive_failures > 0`;
  the next email that goes clears it. The backfill starts every form at
  zero failures (keeping when its last email went), so the Dec 4 badges
  go and nothing shows until a form's next attempt.
- **Missing key is loud**: queued rows fail with "Email isn't set up on
  this server", the form shows Not sending, the log says
  `owner_email_not_configured`, and staff get a critical
  `email_not_configured` alert. A warning `email_delivery_low` fires
  below 95% over an hour once there are 10 or more emails.
- **Teammate recipients** (the spec's `[LIMIT]`): plans with team
  notifications, up to 20, only members who can see responses (checked
  when saving and again when queuing). The owner always gets it.
- **The email** has the first 5 answers (files as links to the
  response, values cut at 300 characters); a confidential form's has
  none. Custom owner templates (Starter and up) still win.
- **Quota** is taken on the first try only; over the month's emails the
  row is "deferred" into the daily summary, as before.
- **Bounces**: `/api/email/events` takes Resend's Svix-signed events
  (`RESEND_WEBHOOK_SECRET`). A hard bounce or complaint adds the
  address to `email_suppressions` (service role only); a soft bounce
  only notes the delay. Test emails are logged as kind `test` and never
  change a form's status.
- **Owner's tasks, outside the code**: SPF, DKIM and DMARC (`p=none`
  with reports) for the sending domain, `EMAIL_FROM` on that domain,
  `EMAIL_REPLY_TO`, the Resend webhook with its secret, and the Gmail
  and Outlook inbox check (spec step 1).

## 2026-12-05 — Pause form, staff preview and trials (migration 102)

- **A staff look at a form isn't a view.** The Forms panel no longer
  links to the public `/f/` page. Hiding the view beacon there wouldn't
  be enough: starting the form also records a view and a start
  (`startNeedsView`). Staff see the published version inside the portal
  instead (`admin_form_preview`, the same `VersionPreview` the owner's
  version history uses): nothing saved, sent or counted. Opening it is
  in the staff audit trail.
- **Pausing a form is one person with a reason and a fresh code**
  (`customers.status` plus step-up), like the feature switches, not a
  two-person approval: it's quick containment (a phishing report) and
  undone just as quickly. The database refuses responses while a form
  is paused, on insert and on completion, so no path around the app
  check gets through; a respondent half-way through gets the closed
  message. Members can't set or clear the pause (trigger). The owners
  see that Haikuform paused it, with the optional note, on every form
  page and in their audit log on every plan (`support.form_paused`).
- **Trials are staff-granted only.** There's no self-serve trial (not
  in Phase 1; the pricing page doesn't offer one). A trial is a plan
  change with `trial_days` (1 to 30), approved like any plan change.
  Not of Free, and not for a workspace with a live subscription (it
  already has a paid plan). Extending one restarts it from today and
  keeps the plan it goes back to.
- **When a trial ends** (the 5-minute ops cron, `ops_end_trials`): the
  workspace goes back to the plan and overrides it had before the
  trial, unless it has an active or past-due subscription, in which
  case the trial just ends and the plan stays. A paid checkout that
  changes the plan clears the trial at once (trigger on `plan_id`).
  Both outcomes are in the staff trail and the customer's audit log.
- **A trial isn't "paying"** in the customer list: it has its own
  "On trial" view, and the Paying view leaves trials out.

## 2026-12-05 — Haikuform step 3: staff portal redesign (migration 101)

The admin handoff (`haikuform-handoff/admin-redesign`): a new shell
(grouped sidebar with counts, a header with breadcrumb, search and a
"Live data" pill, phone tabs and drawer) and redrawn Home, Customers,
Customer, Forms, Approvals, Operations and Audit trail, plus the §6
fixes for Plans, Usage, AI, Notices, Staff, Privacy and sign-in.

- **No JSON anywhere.** Plan limits and features are typed (number with
  its unit, an Unlimited box, a switch for features), the same table on
  a customer and on Plans. The browser sends typed values; the server
  works out the overrides from the plan (`overridesFor`) and, for a plan
  change, sends the whole set, because applying `plan.update` replaces
  the plan's entitlements.
- **Codes in the dialog.** "Approve with code", "Apply now with code",
  emergency approval, feature switches and "Pause AI" take the 6-digit
  code in the dialog. The server checks it (same five-wrong-codes
  lock-out as the code page) and calls the database with the refreshed
  session; the database's own 10-minute check is unchanged. A right code
  in a dialog doesn't spend one of the 10 attempts per account (30 per
  address) in 10 minutes, a wrong one does: with a code on every
  decision, an owner clearing a queue of approvals would otherwise be
  signed out as if they'd guessed. Sign-in codes still spend one each.
- **Feature switches stay one person** (as before), now behind a dialog
  with who it affects, a reason and the code.
- **"It was me"** closes only one-off alerts (a new sign-in address, an
  emergency approval, an executed change). Conditions close themselves.
- **Not built, on purpose (rule 9):** the "On trial" view (there are no
  trials), "Paused by staff" and "Pause form…" (no such feature). Paying
  means a plan other than Free; "monthly" is the plan's list price.
- **Test forms:** hidden by default on Forms when the title or workspace
  starts with "test", "qa" or "e2e" (then a space, `_`, `:` or `-`), or
  the link starts with `e2e-`. The handoff left this rule to the product
  owner; change `private.is_test_form` to change it.
- **Audit trail in sentences**, grouped by the viewer's day, with page
  views hidden unless asked for; the raw record is one click away. The
  export (up to 5,000 rows) is itself recorded (`audit.exported`).
- **Sidebar counts** (`admin_portal_counts`) are not audit-logged: they
  load on every page and would bury the trail.
- **Missing permission** goes to Home with "Your role (X) can't open Y.
  Ask an owner." instead of a silent bounce.
- **Privacy request page:** older searches without a field no longer
  break the page; it shows days left before the due date.
- **Alerts** in the sidebar link to Operations#alerts. "Live data"
  means `VERCEL_ENV=production`.

## 2026-12-05 — Haikuform step 2: builder fixes (options and logic on the canvas)

Built from `haikuform-handoff/builder-fixes` (9 screens). No migration.
Where the build differs from the mockups, and why:

- **Answer jumps are ordinary rules.** A jump set on an answer is a
  rule "after this question, if the answer is X, go to / end with". The
  canvas, the right panel and the Logic panel read and write the same
  `rules` list (`src/domains/forms/answer-jumps.ts`), so nothing can
  drift. A rule counts as an answer's jump only when it checks that one
  answer and does one navigation; anything more complex stays in the
  Logic panel. Legacy `logic` rules move into `rules` on the first edit,
  keeping their ids, as the Logic panel already does.
- **A jump whose question was deleted becomes `jump_unset`** (new
  action, with the deleted question's text in `was`). The engine
  ignores it, so people carry on to the next question, as the screen
  says. It's a warning in Check, counted as "N logic issues" in the
  header, red in the list, on the question and on the Map, and Publish
  asks to confirm (it doesn't block). Only rules that just _go to_ the
  deleted question stay; rules that check it or run after it go with
  it, as before.
- **Option editing on the canvas** covers multiple choice and checkboxes
  in the list layout. Picture choice, dropdown, options carried from
  another question and questions from a shared block keep the preview,
  and are edited in the right panel.
- **The answer menu has three actions** (jump, end, show a later
  question only for this answer). "Add points to a score" and "Add an
  image" from the mockup stay where they are now, in the right panel's
  scoring and the picture-choice layout, rather than a second way in.
- **"Show only for this answer" replaces** the later question's show
  condition, and says so when it has one.
- **Start a new form** asks for the name and how to start (blank,
  template, AI); number keys pick, Enter creates. "Skip this next time"
  is per browser. It offers the first six templates, with a link to the
  rest. The templates page and the empty dashboard keep their direct
  buttons.
- **A blank form** opens on "Add your first question" (keys 1–6, "/"
  for every type) with a four-step checklist on the right. Publish is
  off until there's a question. Clicking the welcome screen in the list
  opens it as before.
- **Question picker**: "Recently used" is per browser; a page break in
  the one-question-at-a-time layout offers "Switch to Classic and add",
  after a confirm.
- **Fixed from step 1**: the font proxy refused stylesheets for large
  (CJK) families, which Google serves in numbered slices
  (`AbC.10.woff2`), so Zen Kaku Gothic New, the new default font, never
  loaded on forms. Sliced names are now allowed.

## 2026-12-05 — Redesign handoff, pack 3: other screens (migrations 98–99)

Built from `other-screens/README.md` and the seven mockups. Where the
build differs from the mockups, and why:

- **Email owners can't miss**: the timeline's failed or skipped owner
  email links to the email section ("Fix email"), and the dashboard
  shows a coral "Emails not sending" note on a form whose latest owner
  email didn't go out (forms with notifications off are left alone).
- **Webhook detail is a section of Integrations** (`?section=webhooks&
webhook=<id>`), not a separate page with Headers and Settings tabs:
  events, custom headers, retries and the secret sit in a side column
  next to the delivery log, so there are two tabs (Deliveries,
  Payload).
- **The response body isn't shown or stored.** The mockup shows what
  the receiver answered. Storing arbitrary bodies from creator-chosen
  URLs means keeping third-party data and widens what a pointed-at
  internal address could leak, so the log keeps the status code, time
  and our own error text, and says so.
- **Webhook retries are their own schedule**: 1 m, 5 m, 30 m (4
  attempts), and only for timeouts, network errors, 5xx and 429.
  Sheets and the business-app connectors keep the longer shared
  schedule. After 20 failures in a row the endpoint pauses and the
  owner gets one email. Deliveries are kept 15 days.
- **The signing secret can be revealed again** (admins, audited)
  instead of only at creation, since it's needed to set up a receiver
  later; rotating still asks first.
- **One save bar covers Open & closing and Link** in form settings.
  The other sections (password, spam, unfinished responses, SEO,
  kiosk, confidential, A/B) keep their own Save buttons: each is one
  or two fields, and mixing instant toggles with a bar confused more
  than it helped. Leaving with unsaved changes asks first.
- **The closed screen's title and button** show when the form is
  loaded closed. A respondent already in the form when it closes gets
  the closed message from the server (410), without the button.
- **Time zones** shown next to closing dates are the browser's.
- **Stripe Connect (Standard, OAuth)** is built and off until
  `STRIPE_CONNECT_CLIENT_ID` is set (product owner will set up Connect).
  The account's OAuth key and the webhook endpoint we create on it are
  stored like pasted keys, so checkout and the webhook receiver didn't
  change. Disconnecting (or replacing with keys) deletes that endpoint
  and revokes access. The waiting window hears back from Stripe's tab
  over a same-origin BroadcastChannel, since Stripe's pages may cut
  `window.opener`. Pasted keys stay, folded under "Use your own API
  keys instead".
- **Mode is the account's**, not per form: the mockup says "switched
  per form", but payment questions have no test switch yet, so the card
  shows the connected account's mode and doesn't promise more.
- **Razorpay keeps keys only**: Razorpay's partner OAuth needs a
  partner account we don't have. Its card gets the same connected
  details (mode, last event, forms using it) and the same disconnect
  confirmation listing those forms.
- **Leads on Free** is a preview with made-up people and what Pro adds,
  like Cross-tab, instead of one sentence.
- **Font library fix (found while testing)**: Google sometimes answers
  a stylesheet with "kit" font URLs (`fonts.gstatic.com/l/font?kit=…`)
  instead of plain `.woff2` paths, and the font route refused those
  with a 502, so the font didn't load. Both forms are now mapped to
  `/fonts/file` paths (`font-proxy.ts`), still served from our domain
  and still limited to Google's font host.
- **Not built**: "Try it for 7 days" on locked previews (there's no
  trial mechanism), "Export summary", and logic-aware meta text in the
  settings nav.

## 2026-12-04 — Redesign handoff, pack 2: question types

The product owner's calls: build the packs here in handoff order, and
the brand theme is the default for new forms only.

- **Keys while the form moves on are dropped.** After an auto-advance,
  printable keys and Enter are ignored until the next question is up,
  plus 150 ms. That grace applies only to steps reached by auto-advance,
  so fast typing elsewhere is never eaten.
- **"1" waits 600 ms for a "0"** when the question has a 10 (rating or
  scale). Any other key settles on 1 and is used up.
- **Picked, hover and focus never share a look.** Picked is the theme
  colour with an ink border, shadow, lift and check badge. Hover only
  applies on a mouse. Letter and number keys are hidden on touch.
- **Phones**: 0–10 scales wrap onto a 6-column grid. Back and OK sit in
  a sticky bar that rides above the keyboard (`visualViewport`).
- **OK on an unanswered required question looks dimmed** (`aria-disabled`)
  but still works. A tap shows the reason and focuses the field.
- **"2 of 3 chosen"** shows once a multiple-answer question has a limit.
- **File upload**: real progress through `XMLHttpRequest` (fetch can't
  report upload progress), Cancel, size, and a thumbnail for pictures.
  - Phones get "Take a photo" (`capture="environment"`) and "Choose from
    photos" when pictures are allowed. The drop zone reads "Browse files".
  - "Shrink large photos" (on unless switched off) redraws a JPEG, PNG
    or WebP over the size limit at most 3000 px on its longest side, as
    JPEG, before uploading. If it's still too big, the usual refusal
    shows. The server still checks type and size.
  - Progress is announced at 25% steps. Errors aren't repeated in the
    live region, as they already use `role="alert"`.
- **Date question**: three typed boxes plus a themed calendar instead of
  the browser's date input.
  - New settings: format (box order), separator, earliest (none, today,
    from next week, a set date), latest (none, a set date, N days
    ahead), days people can pick, and week start.
  - There's no workspace country, so a new date question takes its order
    from the creator's browser region. Older questions without a format
    follow the respondent's browser region, as the old input did.
  - Answers stay ISO `YYYY-MM-DD` everywhere.
  - Relative limits are counted from the respondent's today. The server
    allows a day either side for them (its today is UTC). Set dates get
    no leeway.
  - Errors: "That date doesn't exist.", "Pick a date on or after 8 Dec
    2026.", "Weekends aren't available.", and "Enter the day, month and
    year." for a half-typed date.
  - The calendar is a popover on desktop and a bottom sheet on phones,
    following the WAI-ARIA date picker dialog.
- **Net Promoter Score is its own entry** in Add question, like Picture
  choice: a 0–10 opinion scale with the standard wording, end labels and
  NPS reporting on. It isn't a new stored type, so exports, logic,
  integrations and older forms need no change. Its range is fixed while
  NPS reporting is on.
- **FormCraft Classic** (cream `#F6EFE4`, ink `#1E1A16`, yellow
  `#F2B233`, DM Sans) is the theme for new, imported and AI-drafted
  forms. Existing forms keep white and navy, now also the "White & navy"
  preset. The handoff's `--q-*` tokens map onto the existing `--st-*`
  stage variables, so creators' own themes still win.
- **The theme colour as text only where it reads.** Question numbers,
  required stars, links and icons use `--st-primary-ink`: the theme
  colour when it reaches 3:1 on the background, otherwise the text
  colour. A light accent like the FormCraft yellow stays for fills.
- **Phones: the answer bar sits at the bottom of the screen**, with the
  "saved as you go" note above it and the question centred in the space
  left. It stays sticky when a question is taller than the screen.

## 2026-12-04 — Staff portal QA run 1, retest 3

- **Each time names its zone** in the staff portal (RT2-02 leftover):
  "Dec 4, 2026, 10:17 PM GMT+5:30". The name is the browser's own short
  form for its locale: "IST" in an Indian-English browser, "GMT+5:30" in
  a US-English one (Intl has no "IST" for en-US). Dates without a time
  stay unlabelled, and the customer app is unchanged.
- **Confirmations wait for the page** (RT3-01): a staff action's toast
  ("Request closed.") showed as soon as the action returned, while the
  refreshed page was still a round trip away, so the page said Open
  under it. Every staff form now refreshes and confirms in one
  transition (`useRefreshThenToast`), so the message and the new page
  appear together. The pending toast lives in the portal layout, since
  the form that asked is often gone from the refreshed page.
- **AR1-17 (Backups)** is still configuration only.

## 2026-12-04 — Staff portal QA run 1, retest 2

The second retest confirmed everything open this morning fixed except
Backups (configuration) and found two new issues:

- **Correction request page error** (RT2-01): the copyable owner note
  formatted its date with `dateStyle` and `timeZoneName` together, which
  `Intl` refuses, so the page threw once the "Get it corrected" step
  showed. The zone's name is now worked out separately
  (`useZonedStamp`). No data was affected; the stuck test request opens
  again once this is deployed.
- **Times from the first paint** (RT2-02): the browser remembers its
  time zone and locale in a cookie (`fc_tz`, not sensitive, a year), and
  the staff portal renders times in that zone on the server, so nothing
  jumps from UTC to local time. Before the first visit sets the cookie,
  the labelled-UTC fallback stays. "Done on" shows the date, not
  "[object Object]".
- **Correction requests** (AR1-11) get a "What they want changed" box
  that fills the note to the workspace owner. Staff still don't edit
  answers in a customer's workspace, as decided on 3 Dec.

## 2026-12-04 — Staff portal QA run 1 retest (migration 97)

The retest confirmed 24 of 33 fixed. Decisions on the rest and on its new
findings (RT-01 to RT-05):

- **Wrong codes lock** (RT-01): five wrong authenticator codes in 15
  minutes end that sign-in (signed out, `staff.locked_out`). No code is
  checked for the account until the 15 minutes are up, even a right one.
  The sign-in page says why and how long. The password lock now says how
  long too (up to an hour).
- **Signing out ends every session** of that staff account (RT-03), on
  purpose: a staff member who signs out means it. The sign-in page now
  says so, and the audit entry records `sessions: all`. A window whose
  session ended (timed out, 12 hours, or signed out elsewhere) lands on
  sign-in with a message (RT-02) instead of a plain form.
- **Cancel a half-finished sign-in** (RT-04): the code screen has
  "Cancel and sign in with a different account", which ends only that
  browser's half session. The fresh-code screen has "Not now, go back".
- **Audit names** (RT-05): `staff.locked_out` for password and code
  lock-outs, `staff.session_expired` for timed-out or ended sessions.
- **Expiry entries** (AR1-07): requests that expired before migration 96
  logged nothing; migration 97 adds their `change.expired` entry, marked
  `backfilled` with the real expiry time. New expiries were already
  logged.
- **Apply asks to confirm** (AR1-04), with an optional note. One call
  (`admin_apply`) carries out the change and writes the note as
  `change.apply_note` in the same transaction, so a note never exists for
  a change that didn't happen. Not required: the request's reason and
  the approval note already explain it.
- **Staff 404 inside the portal** (AR1-27): the staff menu stays on
  screen.
- **Correction note times** (AR1-11) use the viewer's time zone, named.
  Correcting answers stays with the workspace owner, as decided on 3 Dec.
- **AR1-16 (error reports)** was already fixed when the retest ran. A
  fresh load of the live portal sends reports through `/monitoring` with
  no policy errors. The tester's browser most likely had the page from
  before the deploy.
- **AR1-17 (Backups)** is still configuration: `SUPABASE_MANAGEMENT_TOKEN`
  and `SUPABASE_PROJECT_REF` in Vercel.

## 2026-12-03 — Staff portal QA run 1 (AR1-01 to AR1-33, migration 96)

The first full QA pass of `/admin` found 33 issues. Decisions:

- **Requests are checked when they're made, not only when applied**
  (`private.change_problem`). A request that could never be carried out
  is refused at once, with a reason, and logged as denied:
  - asking about your own account (AR1-13);
  - a second request while one is open for the same thing, or any open
    staff change for the same person (AR1-14);
  - no change (same role, same status and message, same plan and
    overrides);
  - a role change or disable on a disabled account (AR1-02);
  - overrides that aren't known entitlements of the right type, or a
    number over 10,000,000 (AR1-12);
  - leaving no active owner.
    The apply step still re-checks everything, since state can change
    between asking and applying.
- **Re-enabling staff** (AR1-01) is its own change, `staff.enable`, with
  the same two-person rule as disabling (Owner or Admin approves).
- **A disabled or non-staff account stops at the password step** with
  the same message as a wrong password (AR1-03). It never reaches the
  code step, so no one learns who is staff.
- **Rejecting needs a reason** of 5+ characters; approving takes an
  optional note (AR1-04). Both show on Approvals and on the customer's
  page (who asked, why, who decided, the note).
- **Withdraw**: the person who asked can withdraw a pending or approved
  request (new `withdrawn` state). Cancelling a notice withdraws its
  send request (AR1-09).
- **Step-up wording, not behaviour** (AR1-05): approving or applying
  already needed a code from the last 10 minutes, so a fresh sign-in
  covers it. The text now says so. A refused step-up goes straight to
  the code screen instead of a toast with no link (AR1-21).
- **Audit trail** (AR1-06/07/08):
  - Sign-ins are logged by the server (`staff_log_auth_event`, service
    role only): wrong passwords, wrong codes, lock-outs (once an hour),
    sign-ins, step-ups and sign-outs. A failed attempt keeps the
    address typed.
  - Each expiry is logged as `change.expired` by "System". Stale
    requests expire whenever approvals are read or decided, and in the
    operations job.
  - Entries show who (staff name, else the address, else System), and
    filter by action, person and outcome.
- **Privacy**:
  - An erasure closes the person's other open requests with a note,
    and the evidence says how many (AR1-10).
  - Correction requests (AR1-11): FormCraft doesn't edit answers in a
    customer's workspace. The workspace owner is the controller for
    what they collected, so the request page lists each workspace's
    owner and gives a note to send them. The request is closed once
    they confirm.
- **Errors reach Sentry through `/monitoring`** (AR1-16): a same-origin
  tunnel that forwards only envelopes for our own DSN, rate-limited. The
  admin CSP stays `connect-src 'self'`.
- **Backups "Not connected"** (AR1-17) is configuration:
  `SUPABASE_MANAGEMENT_TOKEN` and `SUPABASE_PROJECT_REF` must be set in
  Vercel. The page now says exactly that.
- **The code field shows its digits** (AR1-20) by design: it's a
  one-time code (`autocomplete="one-time-code"`), not a password, and
  seeing it avoids mistyped lock-outs.
- **Times**: every staff page shows local time, and the header says
  which zone (AR1-22). The server pass marks UTC until the browser takes
  over.
- **Smaller fixes**: staff 404 and error pages (AR1-18/27); "Joined" only
  for used invites (AR1-23); live audience count on notices (AR1-24);
  drill and restore "worked" boxes start unticked (AR1-25); next access
  review due date (AR1-26); a "no account" message pointing to invites
  (AR1-28); plurals, a 2-character search minimum and the Usage AI label
  (AR1-29); a toast when New form is blocked by a restricted workspace
  (AR1-30); tables stack into cards under 640px (AR1-31 to 33); Billing
  doesn't see Approve on requests its role can't decide (AR1-15); long
  notices wrap (AR1-19).

## 2026-12-01 — Staff "Forgot password?" (migration 95)

Customers already had a reset; the staff portal had none. Now:

- `/admin/login` → **Forgot password?** → `/admin/forgot-password`: the
  email gets a reset link only if it's an active staff account
  (`staff_email_active`, service role only). The page says the same
  thing either way and is rate-limited, so it never tells who is staff.
- The link signs in through the app's `/auth/confirm` (already allowed
  by Supabase for customer resets; the admin deployment now lets it
  through too) and lands on `/admin/reset-password`. A code from the
  authenticator comes first, so a stolen mailbox alone can't reset a
  staff password; then a new password (12+ characters). Their other
  sessions are signed out.
- Lost the authenticator as well: the owner disables the account and
  sends a new invite.
- An expired staff link returns to the staff page, not the customer
  login. The direct-uploads branch's migration moves to 96.

## 2026-12-01 — Staff invite links (migration 94)

Adding staff used to need an account made by hand in Supabase first (the
app's own sign-up makes a customer workspace, and staff can't be in one).
Now an owner invites from Staff, with the product owner's choices:

- **The link**: one-time, for one email, lasts 48 hours, revocable. Copied
  and sent by the owner (no email). Its secret is 32 random bytes made on
  the server; the database keeps only its SHA-256.
- **Approval**: Owner and Admin invites need a second person's approval
  before the link works (an owner alone can emergency-approve, logged);
  Support, Billing, Privacy and Read only invites work at once. Only
  owners invite (staff.manage), as before for adding staff.
- **Joining** (`/admin/join/[token]`): the invitee sets a password (12
  characters or more for staff); the server makes the account (email
  confirmed, no workspace) and makes it staff in one checked step, then
  signs them in on to authenticator set-up. Two-factor is still required
  at first sign-in (check_staff wants aal2); the join page itself doesn't
  do it ("skip MFA for now" read as: not in the join step). An email that
  already has any account is refused: staff use staff-only emails.
- Every step is in the audit trail: `staff.invited`, `change.requested`
  for approvals, `staff.invite_revoked`, `staff.invite_accepted`.
- Owners rank equally; Swanand is the only owner, so the highest-ranked
  staff member. The direct-uploads branch's migration moves to 95.

## 2026-12-01 — QA run 20 re-check: follow-ups

- **Welcome headline (FC19-02)**: it takes the form's new name while it
  still reads the old name (or the placeholder, or a copy's source name),
  so nobody has made it their own; edited text stays put.
- **Small follow-ups**: the builder canvas's booking placeholder points to
  Preview, where the real times now show; the file question's hint never
  reads "up to 0 MB" while the field holds a value it will refuse.
- **Left as they are**: the starter-wording warning lists only defaults
  that can't stand as questions ("Short answer question", "Option 2");
  "Pick a time" and "Upload a file" read as finished (FC19-03). Save to
  block has Select all, not Shift/Ctrl-click (FC19-04). The wrong-key
  count is per sending address, so Remaining starts over when requests
  leave from a different address (FC15-04 note).

## 2026-11-30 — QA run 19 re-check: the last three, and notes

- **Rate-limit headers (FC15-04)**: a request without a valid key now gets
  the wrong-key limit in full (Limit, Remaining, Reset, Rate), read back
  from its counter. Unknown `/api/v1` addresses (404) and methods an
  endpoint doesn't take (405, with `Allow`) are counted and carry the
  headers: the key's when it's valid, else the wrong-key limit's.
- **Booking preview (FC17-P11)**: Preview shows the booking type's real
  free times, from `GET /api/bookings/preview-slots` (the creator's own
  client checks the type is theirs); picking one there books nothing.
- **File size cap (FC17-B08)**: a size typed past the plan's limit is set
  to the limit, and a note under the field says so.
- **Archived copy (FC19-01)**: no "Duplicating…" stand-in in the Archived
  list; the copy is a new draft, on Forms.
- **Notes left as they are**: the welcome headline is its own field and
  only follows a rename while it still says "Untitled form" (FC19-02);
  the starter-wording toast on Publish is a hint (FC19-03); Save to block
  starts with the selected question ticked, with Select all (FC19-04).

## 2026-11-30 — QA run 18 re-check: saves, blocks, exports, HttpOnly session (migration 93)

- **"Edited elsewhere" on Pro (FC17-B01)**: a single tab could still hold
  an older revision, most likely a builder page restored by Back with the
  draft it had then. Now:
  - On opening, the builder reads the stored draft
    (`GET /api/forms/[id]/draft`) and takes it if it's newer and nothing
    has been edited yet.
  - A stale reply whose stored content is what this tab last saved isn't
    a conflict: the save goes again on the stored revision.
  - On a real conflict, the tab's edits (and any made after) are kept in
    the browser and offered back after the reload ("Restore your unsaved
    changes?"), so nothing is lost.
  - The pill says "Saving…" as soon as there's an edit, not "Saved"
    (FC18-04); Publish waits for a rename in progress (FC18-03).
- **Block delete (FC17-P13, migration 93)**: signed-in users had no
  DELETE privilege on `question_blocks`, so the row policy from migration
  92 never got a chance. Granted; the policy still limits it.
  The direct-uploads branch also used number 93; it becomes 94 when it's
  merged.
- **Save as block (FC18-01)**: only ticked questions are saved, as
  before; the dialog now shows "n of m ticked" and offers Select all.
- **Exports (FC17-P07, P18)**: one rule everywhere. Any text starting
  with = + - @ (tab, return) that isn't a plain number is prefixed in CSV
  and Google Sheets, phone numbers included (this reverses FC5-12's phone
  exemption), and gets Excel's quote-prefix style in .xlsx.
- **Session cookie HttpOnly (FC17-19)**: nothing in the browser acts as
  the user any more. Password reset and two-factor set-up run as server
  actions, and builder images upload to a signed URL the server makes
  with the user's own rights. The browser client is signed out.
- **Other fixes**: not-found tab title comes from the page's metadata
  (FC17-20); new and starter logic rules start on a question without a
  rule, or the next option (FC17-B18); the max file size is capped as
  it's typed (FC17-B08); archived forms' pages offer no Publish and say
  so (FC18-02); the response-limit Save is off when nothing changed, and
  no "0 left" (FC18-05); disabled random-group and correction buttons say
  why (FC18-07, 08); "Welcome back" offers Start over (FC17-B05).
- **Left as they are**: booking preview shows a placeholder, slots on the
  live form (FC17-P11); "Move to folder" shows when the workspace has
  folders (FC17-B12, confirmed none existed); 404 and 405 replies for
  endpoints that don't exist carry no rate-limit headers, since nothing
  is counted for them, and a wrong key's 401 has no Remaining (FC15-04);
  FC18-09 (block page error once, while slow) didn't reproduce.
- **Product owner's calls (30 Nov 2026)**:
  - New questions start optional (FC17-08). AI-made and imported forms
    still say per question.
  - On plans that can remove it (Starter and up), the "Made with
    FormCraft" badge is off unless the creator switches it on for an
    ending (FC17-P14). Endings never switched either way, on paid plans,
    lose the badge.
  - With the welcome screen selected (as the builder opens), "Add
    question" adds at the end (FC18-06, B15), reversing run 17's
    "by design".

## 2026-11-30 — QA run 17 consolidated (Pro, Business, Starter): builder saves (migrations 91–92)

- **Builder autosave (FC17-B01, B02, B04)**: reproduced locally with a
  slowed network. Two causes:
  - Every "Add question" also sent a tracking server action, and Next.js
    runs a page's actions one at a time, so saves queued behind them
    ("Still saving…").
  - A save that reached the server but whose reply was lost was retried
    with the old revision and refused as someone else's edit ("Edited
    elsewhere"), after which nothing more was saved.
  - Now: saves go to `POST /api/forms/[id]/draft` (same checks, row-level
    security decides who may write), with a 20-second limit and retry.
    On a stale reply the server sends what's stored; if that's a save
    this tab sent, the builder carries on from it and sends the newest
    edits. A real edit from another tab still shows "Edited elsewhere".
  - Builder events go to `POST /api/forms/[id]/builder-event`. Both
    routes refuse a foreign or missing Origin.
  - Publish waits for a slow save (up to two save limits) instead of
    refusing at once.
  - FC17-B21 (welcome title still "Untitled form") was seen in the same
    session as the stuck saves; the builder already renames it, so it's
    taken as the same cause.
- **Upload size (FC17-B08, migration 91)**: the server's per-file ceiling
  is 100 MB, so Business and Enterprise now say 100 MB, not 500. The
  builder's maximum follows the plan. Files much over 4.5 MB likely fail
  on Vercel regardless, because uploads pass through a function (body
  limit); fixing that needs direct uploads to storage, a separate task.
- **Blocks (FC17-P13, migration 92)**: an archived block can be deleted
  by an editor once no form uses it (a draft holding a copy couldn't be
  saved any more). Archived blocks are listed under the library.
- **Lists changed elsewhere (FC17-B16, B17)**: the dashboard and
  Responses re-read when the tab comes back into view.
- **Other fixes**: settings and share pages fit 375 px (P12, B14); the
  dashboard heading counts what's shown (B03); empty link says "Enter a
  link" (B07); AI summary card and booking list update at once (B10,
  P10); a correction needs a new answer, and the button says "Edit
  answer" (B11, P15); AI intros don't count questions (B13); a
  new logic rule starts on a question without one (B18); submit gives up
  after 20 seconds with a retry message (FC15-58); tab title follows the
  form's name (P01) and the not-found page (FC17-20); CSV times are ISO
  8601 with Z (FC17-27); hook URLs get `invalid_url` (FC16-A02); the
  `archived` 400 and the invalid-key 401 carry rate-limit headers
  (FC15-04); page breaks are described by position and left out of
  translations (P02, P04); digest saves say what was saved (P08); one
  connection message at a time (P09); archived forms say "Archived"
  (P16); /pricing lists file size and API rows (P17); template counts
  match the builder (B20); random-group errors in words (R01); the
  workflow gate is shown once (R02); "Welcome back" shows on every
  resumed response (B05; a Start over choice is not added).
- **Next.js 16.4.6**: 16.4.3 was covered by seven moderate advisories, and
  its build refused to run.
- **By design, recorded**: new questions Required (FC17-08); auth
  cookies readable by the browser client (FC17-19); a URL without a
  scheme is stored as https:// (P05); booking preview shows a placeholder
  (P11); the badge shows by default and the toggle removes it (P14);
  phone numbers aren't apostrophe-prefixed in CSV (P07, from FC5-12),
  and XLSX stores text cells (P18); the publish toast only says "Link
  copied" after a real copy (FC17-25); forms can be framed (FC17-33);
  `X-RateLimit-Limit` is the burst bucket, `Rate` the refill (FC17-A01);
  CAPTCHA is set up on production, so its switch works (B06); a domain
  can be added before hosting is connected (B09); "Move to folder"
  shows on archived cards when the workspace has folders (B12); Page
  break is listed but disabled outside Classic (B19); a new question
  goes right after the selected item, so with the welcome screen
  selected (as the builder opens) it becomes question 1 (B15).

## 2026-11-29 — QA run 17 (Starter): archive and publish, versions, plan matrix (migration 90)

- **Archived forms (FC17-01, migration 90)**:
  - An archived form can't have a published version. A trigger refuses
    it; the publish action says "restore it first"; the builder shows an
    archived notice with Restore instead of Publish.
  - `restore_form` always brings a form back unpublished.
- **Stale "no longer available" (FC17-02)**: the proxy's archived check is
  cached for 5 seconds, not a minute, per server instance.
- **Version numbers (FC15-24)**: a version's number is its place in
  publish order (the first publish is 1). Version history, the response
  header, the API's `published.version` and the publish toast all use
  `publishedVersionNumber`. The stored row number also counts the draft
  row and isn't shown.
- **Plan matrix**:
  - Zoho CRM is Pro: its provider id `zoho_crm` was missing from the
    plan map (FC17-13).
  - LinkedIn and TikTok fields are locked below Pro (FC17-14).
  - Popup and button embeds are on every plan; the builder's Share
    popover wrongly defaulted them off (FC17-15).
  - /blocks says the library is Pro (FC17-17).
  - Status and assignee filters need Pro, like the detail pane (FC17-10).
  - The gate names only what's used: Random groups, Adaptive questions,
    Ask-once questions (FC17-31).
  - The builder's plan banner is worked out as you edit (FC17-23).
- **API**: ids are checked after the key (FC16-A01). 401s carry the
  invalid-key limit (FC15-04). `X-RateLimit-Daily-Limit` is added
  (FC17-A01).
- **Fixes**:
  - Login redirects keep their query (FC16-A05).
  - The sidebar count leaves out archived forms (FC17-03).
  - One API key per click (FC17-04).
  - Template actions time out with a message (FC17-05, 06).
  - Min above Max is flagged inline and refused at publish (FC17-07).
  - The link field validates as you type (FC17-09).
  - Starts are broken down (FC15-59).
  - Drop-off reach never rises where logic can't skip (FC17-11).
  - Connect Google Sheets shows progress (FC17-12).
  - The import says what's wrong in the page (FC17-16).
  - A submitted response is never written back to the browser
    (FC17-18).
  - Other projects' auth cookies are cleared (FC17-19).
  - Missing forms are a real 404 (FC17-20).
  - Archived booking types with no bookings can be deleted (FC17-21).
  - Unpublish only on live forms (FC17-22).
  - The canvas follows the progress settings (FC17-24).
  - "Under a minute" (FC17-26).
  - CSV times to the second in UTC, and "(download link)" (FC17-27).
  - One webhook error at a time (FC17-28).
  - Curly quotes (FC17-29).
  - Response limit errors show at the field (FC17-32).
  - Submit waits at most 4 seconds for an autosave, and its reply
    carries `Server-Timing` (FC15-58).
- **By design, recorded**:
  - New questions start as Required (FC17-08), as the builder has
    always done. Say if they should start optional.
  - Auth cookies are readable by page scripts because the browser
    client needs them (FC17-19).
  - Published forms can be framed by any site (needed for embeds); Pro's
    allowlist narrows it, now on the security page (FC17-33).
  - The publish toast (FC17-25) and the "Knowledge quiz" name (FC17-30)
    stay as they are.

## 2026-11-28 — QA run 15, the rest (migrations 88–89)

- **Views and starts (FC15-59)**: every start counts as a view. A start
  uses the view that brought the visitor; when there's none to use, it
  records one itself. Reloads still count once. Older data is shown
  capped at 100%.
- **Undo (FC15-23)**: a change that leaves the form as it was isn't a
  step. Adding, removing or moving a question or ending is always its
  own step; only quick runs of typing merge.
- **Answer recall (FC15-41)**: typing "@" in a question's title or
  description offers earlier answers, scores and URL fields. A
  placeholder that matches nothing is called out under the field and in
  the Logic check.
- **Quiz secrecy (FC15-45)**: option points reach the page only when a
  score decides something mid-form. A score that's only shown part-way
  comes from `POST /api/responses/[id]/scores` (same browser only).
  Probing that endpoint reveals no more than the running score the form
  shows anyway.
- **API (FC15-03, 04, 20, 21, 22)**: wrong keys are throttled at 30 a
  minute per address. `X-RateLimit-Limit` is the burst `Remaining`
  counts down, and `X-RateLimit-Rate` gives the refill. `/me` works with
  any key and returns its permissions and limits. The hooks error and
  docs name the real body.
- **Logic check (FC15-43)**: a rule jumping back is flagged and refused
  at publish (drafts still save). A question every path skips, because a
  rule with no condition always jumps past it, is refused at publish
  only. Live forms are compiled the forgiving way, so none stops loading.
- **Ops notice (FC15-09, migration 88)**: the "owners are now told" notice
  was raised again every 5 minutes while the staff audit log was empty.
  It's now known by the start alert itself. Info-only alerts are logged
  at info level.
- **Webhook log (FC15-70, migration 89)**: deliveries keep the endpoint's
  HTTP status. The log shows it, with Retry on failed deliveries (the
  timeline's replay) and a name per endpoint (stored in its config).
- **Sheets (FC15-52, 53)**: a header row is written when the sheet is
  empty (a failed check skips it, never doubles it). The time is UTC in
  a form Sheets reads as a date, with "(UTC)" in the header.
- **Locked up front**: retention, folders, AI writing (prompt kept on
  error), embed allowlist, rules and digests, response status, comments
  and corrections, PDFs, and app Connect buttons now say their plan
  before a click (FC15-14, 16, 26, 57, 62, 66, 68, 71). The Free audit tab
  is titled "Support access" (FC15-15). The AI credits meter shows on
  Free (FC15-17).
- **Smaller fixes**:
  - Long-text minimum length (FC15-31).
  - Phone examples by country (FC15-32).
  - Entry labels keep their capitals (FC15-33).
  - Question images and a dropdown placeholder (FC15-34).
  - Refused uploads clear their name (FC15-35).
  - Seconds typed freely (FC15-36).
  - Show conditions start from the nearest choice, as "is answered"
    (FC15-39).
  - A labelled swap button (FC15-40).
  - Two more Logic starters, five in all (FC15-44).
  - Font style words and counts (FC15-47).
  - "Questions left" counts the one on screen (FC15-48).
  - Right-to-left forms tell Radix their direction, clip sideways
    overflow and translate "(required)" (FC15-50).
  - The overlay embed renamed (FC15-55).
  - Toasts that arrive together expand (FC15-73).
  - Versions numbered in publish order, with a read-only view (FC15-24).
  - Template welcome text renamed (FC15-25).
  - The forms list updates at once (FC15-28).
  - No Publish on archived cards (FC15-29).
  - Timeline sorted by real time, then form order (FC15-61).
  - Search shows "Searching…" and the newest query wins (FC15-60).
  - Copy and SEO from the real question count (FC15-01, 02).
  - Full forms say nothing in previews (FC15-06).
  - /blocks returns after sign-in (FC15-10).
  - /favicon.ico (FC15-11).
  - Subprocessors lists Turnstile and what creators choose (FC15-12).
- **Working as built, not changed**:
  - Page break is there in the classic layout, now listed with a note
    elsewhere (FC15-30).
  - Email template test send, workspace save and reset exist on Starter
    (FC15-67).
  - Drop-off, sources and score analytics are Starter; endings reached
    and NPS trend show when a form has them (FC15-64, now noted on Free).
  - Attendee booking emails go on every plan once an email question is
    chosen (FC15-72, help text clarified).
  - Deliveries run every minute; only operations checks run every 5
    minutes (FC15-08, docs corrected).
  - The staff route names are public since the portal is served on the
    app (FC15-07).
- **Needs the owner**:
  - `GOOGLE_PLACES_API_KEY` (FC15-13).
  - Google's verification of the OAuth app (FC15-54's warning).
  - A Vercel plan for commercial use (FC15-08).
  - The slow password check, submit and connect (FC15-54, 58) need a
    live measurement: the code paths are short, and cold starts on the
    Hobby plan are the likely cause.

## 2026-11-28 — QA run 15: plan check on save and publish, CSV, API lists

- **One plan check** (`planIssues` in `billing/schema-features.ts`):
  - Lists everything in a form its plan lacks.
  - Publishing refuses on it, as before.
  - Saving a draft returns the same list as a warning; the builder shows
    it under the header. Drafts are never refused, so no work is lost.
  - It now also covers AI follow-up questions (Starter and up: Free has
    no AI credits) and recordings longer than the plan's length (1 / 3 /
    10 min). The public page also caps each recording at the plan's
    length, which covers forms published before.
  - It names only what's used: "Custom CSS" alone when no font was
    uploaded.
- **Unfinished-response webhook events** need Starter and up: refused on
  save, and locked in the editor.
- **Gate messages**: "isn't" or "aren't" comes from an explicit list of
  singular names, no longer guessed from the last letter.
- **CSV**: a value starting with `+` or `-` keeps its apostrophe unless
  it's a plain number (`-5.25`) or phone-like (7 or more digits). Real
  numbers are never prefixed. "+1" is now neutralised.
- **`GET /api/v1/forms`** lists unpublished forms too, each with
  `published`, so a restored form (unpublished) stays listed. Before,
  only live forms were listed, so a restored form was in no list.
- **Working as our pricing table says**, not changed:
  - Popup and button embeds: on every plan (FC15-56).
  - Themes, logos and brand themes: on every plan. Only removing the
    badge is paid (FC15-46).
  - Per-question summary charts: free. Drop-off, sources and score
    analytics are Starter (FC15-63).
  - The FormCraft badge is on the thank-you screen of Free forms (PRD
    P2.1), not on every page (FC15-51).
- **Still open**: quiz points are sent to the browser when a form shows
  a running score or branches on it before the end (FC15-45, kept since
  FC4-02). Fully hiding them needs the server to compute running scores.

## 2026-11-28 — Google Sheets connect fix; Super Admin served at /admin on the app for now

- **Sheets connect failed for everyone** (`?sheets_error=exchange_failed`
  in production):
  - Cause: the callback saved the connection with an upsert, as the
    signed-in creator. Postgres refuses INSERT ... ON CONFLICT DO UPDATE
    to a role without SELECT on the whole table, and members can't read
    `encrypted_tokens` (migration 44): "permission denied for table
    sheets_connections". Tests saved with the service role, so they
    never hit it.
  - Fix: `saveConnection` updates the form's row, else inserts one. A
    unique-key race falls back to the update. Row-level security still
    decides both. No grant was widened: members still can't read tokens.
  - The callback now logs `sheets_exchange_failed` with the step
    (`google` or `save`) and the error, never the code, tokens or
    secret. It redirects with `&reason=google|save`. Google's status and
    error code are in the exchange error.
  - New test: `tests/integration/sheets-owner-save.test.ts` saves as a
    real signed-in owner.
- **Super Admin at /admin on the customer app, for now**, at the owner's
  request until the admin deployment exists:
  - `ADMIN_SURFACE=shared` serves the portal at `/admin` on the app's
    own host, never on custom domains. `1` (the dedicated admin
    deployment) and unset (a 404) are unchanged.
  - Authorization is unchanged: every page and action asks the database
    (`check_staff`, authenticator required).
  - What this gives up versus the dedicated deployment, accepted for
    now:
    - Staff session cookies stay readable by page scripts, because the
      app's browser client shares them.
    - The portal sits behind the app's public host, so no network
      allowlist can be applied to it alone.
    - A browser signed in as staff is signed out of any customer
      account (one session per site). Use a separate browser profile.
  - Move to the dedicated deployment before more staff join (admin
    security checklist).
- **Sentry test error** (migration 87): Operations has a "Send test
  error" button for staff with `ops.record`. `admin_log_sentry_test`
  checks the permission and writes the audit entry with the event id
  first; then the server sends a `SentryTestError` (tag
  `source: staff_portal`) and waits for Sentry to accept it. The page
  shows the id to search for in Sentry.
- **First staff owner**: the database refuses an account that belongs
  to a customer workspace (Phase 0 rule, kept). The owner's own account
  owns a workspace, so the first staff owner must be a separate,
  staff-only account.

## 2026-11-27 — Six competitive gap features and checkout (migrations 79–86)

Built from "FormCraft Developer Spec: Six Competitive Gap Features" and
the product owner's checkout choices (27 Nov 2026).

- **Rollout**: each feature has a switch (`feature_flags`), all on.
  Archiving, SEO and fonts were already live, so nothing disappears.
  Staff with Operations access turn one off for everyone or one
  workspace from the admin portal, with a reason. Turning one off for
  everyone raises an alert. Changes apply within 30 seconds.
- **Archiving (item 4)**:
  - Archiving unpublishes the form. Its link, custom domain, embed and
    resume links answer HTTP 410 at the edge, marked noindex.
  - Queued webhook, Sheets and connector deliveries are cancelled with a
    reason the response timeline shows. A/B tests stop.
  - Upcoming bookings block archiving until the user keeps them; kept
    bookings still get their reminders.
  - Restore brings the form back unpublished; publishing again restarts
    its integrations.
  - Available from the menu, the builder's Settings, bulk select and the
    API (`POST /api/v1/forms/{id}/archive|restore`, new opt-in
    `forms:write` permission, `?archived=` on the list). Each form gets
    its own audit entry.
  - `unpublish_form` now checks the publish permission in the database
    too (it only checked membership).
- **Link preview and SEO (item 1)**:
  - Settings are a draft (`forms.seo`) that publishing copies to
    `forms.seo_live`.
  - Publishing also makes the share card with `ImageResponse` and stores
    it: the FormCraft badge on plans without branding removal.
  - Uploaded share images and icons are cropped and re-encoded on the
    server (sharp), which drops EXIF and location data. They're stored
    in a public, server-only `share-assets` bucket under content-hashed
    names.
  - Indexing is off unless turned on. Password-protected, closed and
    archived forms are always noindex and show only share fields.
  - The canonical and og:url use the verified custom domain when there
    is one. The sitemap lists only indexed forms on the app's own host
    (a form on a custom domain has its canonical address there).
- **API on Free (item 5)**: a token bucket and a daily count (UTC) per
  workspace, taken atomically in Postgres (`api_take`), so every Vercel
  instance agrees.
  - Headers on every response, and a 429 body in the spec's shape.
  - Owners get one email the first time each day the cap is hit.
  - Settings → API shows usage for 24 hours and 30 days, and the last
    refusal.
  - Creating keys is limited to 10 an hour.
  - One table (catalog.ts) drives /developers, /pricing and the
    database.
- **Fonts and themes (item 3)**:
  - 1,959 Google Fonts families come from a single parser
    (`font-metadata.ts`). `font_families` is seeded by migration and
    refreshed monthly by the daily retention job; an import under 1,700
    is refused.
  - Files are still served through FormCraft's `/fonts` routes and
    cached at the CDN, rather than copied into a bucket. Respondents'
    browsers never contact Google either way, and the cache is the copy.
  - Separate heading and body fonts, within the budget: two families
    and four files.
  - The picker offers only fonts whose scripts cover the form's
    languages.
  - 66 presets in eight groups. A unit test checks text and button
    contrast (4.5:1) on every one.
  - Workspaces can save brand themes. Preset ids are valid `?theme=`
    values.
- **Email templates (item 2)**:
  - Covers confirmations, owner notifications, rule emails and booking
    confirmations and reminders.
  - The body is structured blocks rendered by FormCraft into
    table-based HTML and plain text, never raw HTML.
  - Merge values are substituted after the creator's markup and escaped,
    so answers can't become markup or links. Subject, sender and
    reply-to lose line breaks after merging.
  - FormCraft's standard owner email still keeps answers out. They
    appear only when the creator puts them in their own template.
  - Each publish snapshots the form's templates.
- **SOC 2 wording (item 6)**: the approved lines live in
  `src/domains/marketing/claims.ts`. `npm run check:claims`, run in CI,
  fails on the banned phrasings and on SOC logo files. /security and
  /legal/subprocessors are new. /enterprise, the comparison pages and a
  help centre don't exist, so they weren't made.
- **Checkout**:
  - Stripe takes US dollars (cards), Razorpay takes rupees (UPI autopay
    and cards), both as subscriptions.
  - Rupee prices are the dollar prices at about ₹85, rounded:
    Starter ₹1,299/₹1,599, Pro ₹3,299/₹4,199, Business ₹5,899/₹7,599.
    They're stored per plan.
  - The plan changes only when the provider says so (a signed webhook,
    or the server asking Stripe about its own Checkout session). Each
    event is applied once.
  - Cancelling takes effect at the end of the period, then the
    workspace is on Free with its data intact. A plan staff set by
    hand, such as Enterprise, isn't changed by another subscription
    ending.
  - With no billing keys set, the upgrade request stays.
  - **Not done**: tax (GST and VAT) collection. It needs the business's
    registrations first.

## 2026-11-26 — Pricing plans and quotas (pricing doc, migrations 77–78)

Built from "FormCraft Pricing Plans & Unit Economics" (updated). No
developer doc existed, so these were decided here:

- **Plans**: Free $0, Starter $15/$19, Pro $39/$49, Business $69/$89
  (annual/monthly), in `src/domains/billing/catalog.ts`. The migration 77
  seed is generated from it and a unit test keeps them equal. Enterprise
  stays as a hidden plan for custom contracts (`is_public = false`).
- **Plans and quotas first, checkout later.** Until Razorpay and Stripe
  checkout exist, owners and admins send an upgrade request
  (`request_plan_upgrade`, at most one open a day). Staff see it on
  Customers and as an alert, and change the plan through an approved
  request; a plan change closes the request.
- **Responses are never refused.** The doc's response numbers are
  fair-use levels: above them the creator sees a notice and the admin
  Usage page flags the workspace.
- **What happens when a quota runs out** (doc):
  - Emails: owner notifications stop and are held back by day and form.
    The owner gets one summary a day from the digests cron instead. It
    isn't counted: it's one email a day and it's how they learn the rest
    stopped. Respondent emails that a form can't work without
    (verification codes, booking confirmations) are counted, never
    refused.
  - Address lookups: suggestions stop and respondents type the address.
  - AI: calls stop with a plain message; nothing else changes.
  - Storage: new files are refused (413) with a clear message; answers
    are still saved. Owners are emailed at 80% and 95%, once a month.
- **AI credits by model**: Haiku 5.5 = 1, Sonnet 5.5 = 5, Opus = 10
  (`private.ai_prices.credits_per_call`). Light work (response analysis,
  follow-up questions) runs on Haiku and the rest on Sonnet; staff can
  change either through approvals.
- **Feature gates are checked on the server** at each action and API
  route, and again at publish for features a form carries in its schema
  (`publishBlockedBy`). A form published before a downgrade keeps
  working as published until it's published again.
- **New on every plan**: form archiving (an archived form refuses new
  responses, enforced by a trigger), the font library and 50+ themes.
  - Font library: 1,959 open-licensed Google Fonts families. They're
    served through `/fonts/css` and `/fonts/file/…` on FormCraft's own
    domain, so respondents' browsers never contact Google and the CSP
    stays `'self'`. Only names in the library are served; uploading your
    own font stays Starter and up.
- **Starter and up**: link preview and SEO (Free shares the form's own
  title and description), and email branding (logo, colour, footer,
  sender name; the address stays FormCraft's).
- **SOC 2 wording**: "hosted on SOC 2 audited infrastructure (Vercel,
  Supabase)". Never "FormCraft is SOC 2 compliant".
- **Not built yet** (recorded, not promised on the pricing page):
  creating extra workspaces (`multiple_workspaces` is left off the
  pages), checkout, add-ons, and moving file storage to R2.

## 2026-11-20 — Integration audit (roadmap v3.1 §J): honest labels and three connector fixes

The owner's §J asks for every listed connection to be audited with
evidence, broken approved ones fixed, and nothing shown as ready unless
it is. The register is `docs/integration-audit.md`.

- **"Not set up on this site yet", not "almost here".** This supersedes
  the 2026-11-07 copy. "<Feature> is almost here… finishing touches…
  it'll switch on as soon as it's ready" promised an imminent launch
  that depends on the operator adding keys, which §J4 ("honest product
  copy") rules out. `NotSetUpYet` / `notSetUpMessage()` now say the
  feature isn't set up on this site yet and can't be used for now, with
  no date. The section still shows (no Connect button, no settings), and
  what still works is still named. The CAPTCHA hint and the email-invite
  message follow suit.
- **Zapier / Make.** FormCraft has no app in either directory, so
  Settings → API no longer says "Connect Zapier, Make"; it says what the
  keys are for and how to send responses there today (a Zapier "Catch
  Hook" or Make "Custom webhook" URL in a form's Webhooks). Publishing
  listings stays an owner decision (unmapped in the 68).
- **Zoho CRM outside the US.** Codes and refresh tokens were always sent
  to accounts.zoho.com, so EU/India/Australia… accounts couldn't
  connect. The callback's `accounts-server` is now used for the exchange
  and kept for refreshes, but only when it's one of Zoho's own accounts
  servers (an allowlist): the client secret is sent there. The Zoho
  client needs Multi-DC switched on (.env.example).
- **Date-time answers to apps.** A date-and-time answer was mapped as
  display text ("2026-11-20 14:00 (UTC+05:30)"), which Salesforce, Zoho,
  Airtable and Notion date-time fields refuse, and date fields took the
  first ten characters of anything. `asDateTime` / `asDate` convert to
  ISO 8601 (UTC) and a calendar date, and a value that isn't one is a
  mapping problem on the timeline instead of a mangled value.
- **An expired connection flow** used to land on Settings → Account with
  no message. The callback now returns to the page the flow started on
  (read from the unsigned state, so only an app path is ever used) with
  the "took too long" note, and Settings explains it as a fallback.
- **Deferred connectors stay out.** PayPal, Microsoft 365, SMS, WhatsApp
  Business, Zendesk/Intercom and custom SMTP appear nowhere in the UI;
  a unit test fails if one is added as an OAuth provider or app card.

## 2026-11-03 — Hardening: system design and network security review

A review of the whole app (architecture, network security, reliability)
found these; each is fixed here except where noted. Migrations 54–59.

- **Background work every minute, not daily.** Vercel's free plan runs
  crons once a day, so retries and booking reminders could wait a day.
  Supabase's own scheduler (pg_cron + pg_net) now calls the same cron
  endpoints: queues every minute, digests hourly (still once per local
  day), domains every six hours, retention daily. The app URL and
  CRON_SECRET live in Supabase Vault, set once with
  `select public.schedule_background_jobs(url, secret)`. vercel.json's
  daily crons stay as a fallback.
- **A request runs only its own jobs.** After a submit (or a replay, a
  booking change) the request used to run up to 25 jobs from the whole
  queue — other workspaces' webhooks, Sheets rows and app syncs — in one
  respondent's request. Scoped claim functions take that response's (or
  booking's) jobs only; the scheduled workers run the rest. Work-heavy
  routes have an explicit 60-second limit.
- **Keys.** Stored secrets were encrypted with sha256(APP_SECRET), the
  same secret that signs OAuth state and form unlocks, with no key id:
  rotating it would have broken every connection. Now:
  - ENCRYPTION_KEYS (versioned, rotatable; default derived from
    APP_SECRET) encrypts; each value records its key id;
  - each value is bound to its row (workspace + provider, or form) as
    associated data, so a value copied into another workspace's row
    won't decrypt;
  - each signing use (OAuth state and PKCE for connectors and Sheets,
    form unlocks) has its own HKDF-derived key — in-flight OAuth flows
    and form unlock cookies from before the deploy need redoing once;
  - `npm run secrets:reencrypt` rewrites existing values; old ones keep
    working until then.
- **Service-role client:** used in 64 files. Most uses are for things
  deliberately closed to signed-in users (audit log, rate limits, AI
  credits, secrets, Auth admin), so the fix isn't to open those tables:
  - audit entries and rate limits go through narrow helpers
    (`recordAudit`, `rateLimit`) that hold the key themselves — 5 files
    no longer touch it;
  - the Integrations page lists data lookups with the editor's own access
    (migration 58 grants every column but the encrypted header), and the
    response page loads its context with the viewer's client (RLS already
    allows it);
  - the remaining 57 app files are listed with the reason each needs it
    (anonymous respondents, webhooks, cron, sign-in, secrets, cross-
    workspace invitations…); a test keeps the list shrink-only, requires a
    reason for every entry, and keeps the client out of browser code.
- **Rate limiting:** the review said `rate_limits` was never pruned; it
  is (daily, by the retention cron) — that finding was wrong. The real
  cost was a database write per public request even during a flood: an
  in-process check now refuses a key that's already over its limit
  without touching the database. Edge rate limiting (Vercel Firewall)
  is a hosting setting, documented in PROJECT_STATUS.
- **Operational tables:** finished webhook deliveries, Sheets rows and
  connector jobs are pruned after 90 days, failed or expired payment
  attempts after 180 (paid ones and payments are kept), in batches, by
  the retention cron. Analytics events older than 90 days are folded into
  daily counts (`analytics_daily`, migration 59) and deleted in the same
  statement; the funnel adds the daily counts back, so totals don't
  change (a period starting more than 90 days ago counts whole days).
- **Observability:** Sentry was installed and documented but never
  started; it now starts on the server and in the browser when its DSN
  is set. Failures in the background steps after a submit were silently
  swallowed; they're now logged as one JSON line and reported to Sentry
  with the operation and response id. The health check also covers
  calendar and app syncs, unsent booking reminders and duplicate
  payments.
- **CI:** a Security workflow runs a production dependency audit (fails
  on high/critical), a full-history secret scan (gitleaks; the test
  suites' fake keys are allowed) and CodeQL; Dependabot opens grouped
  weekly updates.
- **Uploads:** optional malware scanning with a ClamAV daemon (CLAMD_HOST)
  before a file is stored; flagged files are refused, and a configured
  scanner that can't be reached refuses too (fail closed).
- **Embedding:** a form can list the sites allowed to embed it
  (Share → Embed); its pages then send `frame-ancestors 'self' <sites>`
  instead of `*`, so other sites can't frame it (or its payment step).
- **Outbound address guard:** also refuses 6to4 addresses that embed a
  private IPv4 address, Teredo, and the documentation ranges.

## 2026-11-03 — Master spec Phase 7: payments and Razorpay / UPI

Phase 7 of `docs/master-spec.md` (F-22 payments enhancement and F-35
Razorpay / UPI, one workstream), migration 52. The product owner settled
§9 item 3 (2026-11-03):

- **Currencies:** Razorpay forms charge INR only. Stripe forms keep their
  currency list. A form charging its product order uses the products'
  currency (Razorpay refuses anything but INR).
- **Coupons:** per form; a percentage (1–100) or an amount off; optional
  expiry and usage limit; one per payment, no stacking. Checked on the
  server whenever a payment is priced or started; a use is counted only
  when the payment is confirmed (`record_payment_paid`), so a code merely
  tried or abandoned isn't used up. The limit is checked when a payment
  starts: two people paying at the same moment with the last use may both
  succeed (money already taken is honoured). A 100% coupon (or one that
  leaves nothing to pay) records the response as paid by coupon, amount 0.
  A coupon may not leave a total below the provider's minimum (₹1, ~50¢).
- **Refunds:** made in the Razorpay or Stripe dashboard; their webhooks
  (`refund.processed`, `charge.refunded`) record them — partly refunded
  stays paid with the refunded amount; in full becomes `refunded`.
  FormCraft issues no refunds.
- **Unpaid responses** are kept, marked unpaid; they count toward response
  caps and keep any booking. Respondents can pay later from their payment
  link (`/f/:slug/payment?response=…`), shown in the payment step.
- **Taxes:** none calculated; receipts say they aren't tax invoices.

How it holds together:

- **One flow for both providers** (`domains/payments/flow.ts`): the
  amount is worked out on the server (fixed, a calculated variable, or —
  new — the product order total), less the coupon. Each try is a
  `payment_attempts` row with the provider's id (Razorpay order, Stripe
  Checkout Session, or `coupon:`), so a webhook for any try finds its
  response. An open try for the same amount is reused (no second order);
  a newer Stripe session closes older open ones; a paid response can't
  start another.
- **Paid only from the server's own check:** Razorpay Checkout's
  signature (HMAC of `order|payment` with the key secret) plus Razorpay's
  record showing the payment captured for that order and amount, or a
  webhook signed with the workspace's secret; for Stripe, its signed
  webhook or asking Stripe. An `authorized` (uncaptured) Razorpay payment
  isn't paid — merchants turn on automatic capture.
- **Exactly one terminal state (spec §6.1 #3):** `record_payment_paid`
  marks a try paid atomically, once; a database trigger stops a paid
  payment going back (only to refunded) or changing amount. Repeats and
  late failures change nothing; a second paid try for an already-paid
  response is recorded and flagged on the timeline to refund.
- **In-form payment step:** after the answers are saved, the form shows
  what's owed, a coupon field (when the form has coupons) and Pay;
  Razorpay Checkout (cards, UPI, netbanking, wallets — whatever the
  merchant has activated) opens over the form and the ending shows once
  the server confirms. Stripe forms go to Stripe's page as before, now
  after the same step. Card and UPI details never reach FormCraft.
- **Receipts:** a new "Payment receipt" PDF document, issued (and emailed
  to its recipients) only once a payment is confirmed: items or the
  payment's description, the coupon, what was paid, the provider's
  reference, refunds. Confidential forms issue none. Notification rules
  can't attach receipts (they email on submit, before payment).
- **Timeline:** every try (started, paid, failed, expired), refunds and
  duplicate payments.
- **Booking fix found while testing (migration 53):** two bookings racing
  for the same host could deadlock on the overlap check; `book_slot` only
  handled the overlap error, so the deadlocked request was refused even
  with another host free (never a double booking). It now retries that
  host after a deadlock, then moves on.
- **Credentials:** Razorpay key id, key secret and webhook secret per
  workspace (Settings → Connections), checked with Razorpay and stored
  encrypted like Stripe's.

## 2026-11-02 — Master spec Phase 6: business integrations

Phase 6 of `docs/master-spec.md` (F-33 Airtable, F-34 Salesforce, F-36
Notion, F-38 Mailchimp, F-40 Zoho CRM and Pipedrive), migration 51, all
on the Phase 5 connector framework — no connector has its own retry or
logging. The product owner asked for the work to go ahead without
waiting; where the spec left a choice open, these are the defaults, to
revisit with them:

- **One connection per workspace per app**, made by an admin or a member
  with "Manage integrations"; **one link per form per app** (where its
  responses go, a field mapping, an optional condition, on/off).
  Disconnecting stops every form and discards the tokens.
- **What a response sends:** answers as text (choices as their labels,
  multi-choice joined with "; " like exports), numbers and yes/no as
  such, contact and address parts separately, results, URL fields,
  response ID, submission time, form title, or fixed text. Uploads and
  signatures are never sent. Answers left on a skipped branch aren't
  sent. Empty values are left out rather than blanking the destination.
- **Duplicates (spec §5.3 "record deduplication keys"):**
  - Airtable: upsert on a text field the creator picks to hold the
    response ID (required).
  - Notion: query the database for the response ID property (required)
    before creating a page; update it if found.
  - Salesforce: Leads or Contacts, matched by Email (unconverted leads
    only) or by an External ID field holding the response ID (upsert).
  - Mailchimp: the member id (md5 of the lowercased email) — a PUT.
  - Zoho CRM: upsert with `duplicate_check_fields: ["Email"]`.
  - Pipedrive: exact email search, then update or create the person; a
    "person and lead" link adds one lead titled with the response's
    short id, checked before creating.
    Each sync is one job keyed `provider:link:response`, so repeat submits,
    the recovery sweep and manual replays can't queue a second; the
    provider-side key makes a retry after a timeout update, not duplicate.
- **Consent (F-38):** with a consent question (yes/no), only "yes" is
  sent; others are recorded as skipped. **Double opt-in is on by
  default** (new contacts are `pending` until they confirm). Existing
  contacts keep their status — an unsubscribe is never undone. Tags are
  added, never removed.
- **Routing (F-34):** Salesforce leads can run the org's assignment rules
  (`Sforce-Auto-Assign`), off by default; owner fields can be mapped.
- **Unsupported field types** (formulas, lookups, attachments, links to
  other records, people, addresses as objects…) are listed in the editor
  and refused at sync with the field's name; required destination fields
  left unmapped are warned about in the editor and named in the error.
- **Failures:** a provider outage or 429 retries with the framework's
  backoff; a mapping or validation error stops at once with the
  provider's message; a refused token is refreshed once (Salesforce
  doesn't say when tokens expire), then the connection is marked for
  reconnecting. All of it is on the response's timeline, with "Send
  again"; syncs skipped while disconnected can be sent after reconnecting.
- **Conditional sync** uses the logic condition editor; a response that
  doesn't match is recorded as skipped with the reason.
- **Confidential forms** (F-30) send nothing to apps, like webhooks.
- **Missed syncs:** the connectors cron queues syncs for completed
  responses (last 24 hours) a killed request missed.
- **Versions and regions:** Salesforce API v62.0; Notion API 2022-06-28
  (databases; multi-source data sources come later); Zoho's US accounts
  server (`accounts.zoho.com`) for sign-in, the account's own data centre
  for API calls; Mailchimp's data centre read from its metadata once.

## 2026-11-02 — Master spec Phase 5: native bookings and Google Calendar

Phase 5 of `docs/master-spec.md` (F-27, F-43), migration 50. The spec's
§9 items 1 (Outlook) and 2 (booking specifics) were left to the product
owner, who asked for the work to go ahead without waiting; these are the
defaults chosen, simplest and safest, to revisit with them:

- **Outlook waits** for the Microsoft 365 work (F-39, later). Google
  Calendar is the only calendar now.
- **Booking types** (workspace-level): length, start interval, buffers
  before/after, minimum notice, how far ahead, weekly hours per weekday
  in the type's own time zone, days off, a location (address or meeting
  link — no generated Meet links), reminders on/off, and hosts.
- **Teams:** any free host can take a booking; the host with the fewest
  upcoming bookings goes first.
- **Provider ownership:** each host connects their own Google Calendar
  (a personal connection), chooses which calendar, and can disconnect.
- **Reminders:** one email to the attendee within the day before.
- **Changes:** attendees cancel or move from the link in their email
  until the minimum notice before the start; hosts and editors cancel any
  time (from Bookings). Moving takes the new slot before releasing the
  old, so nobody ends up with neither.
- **Provider outages:** a host whose calendar can't be read isn't offered
  (fail closed, no double booking); a booking never depends on Google —
  events are created afterwards, with retries, and failures show on the
  response's timeline.

How it holds together:

- **No double booking, by construction.** `bookings.blocked` is the
  host's busy range including buffers; an exclusion constraint refuses
  overlapping live bookings for the same host (pending or confirmed),
  whatever races in the app. `book_slot` tries hosts in order inside one
  function call.
- **Submit = hold, complete, settle.** The submit route holds the chosen
  slot (pending) before the response completes — a slot that's gone is an
  answer error on the booking question — and confirms or releases it
  before replying, so a response and its booking never disagree. Holds
  that were never settled lapse after 15 minutes. Repeats find the same
  booking (idempotent per response).
- **Slots** come from the weekly hours with the zone's real offsets
  (a skipped hour isn't offered; a repeated one is offered once), minus
  notice, horizon, days off, each host's bookings and their calendar's
  busy times. The slot feed is keyed by the in-progress response, so it
  uses the exact version being answered, and returns start times only.
- **Shared connector framework (spec §5.3)**, built here for the
  calendar and reused by Phase 6: `connector_connections` (encrypted
  tokens; workspace or personal), one OAuth flow for every provider
  (signed state bound to user and browser, PKCE where supported, token
  refresh, revoke), and `connector_jobs` with a durable idempotency key,
  claim/lease, backoff retries, an exhausted state, auth failures
  marking the connection for reconnecting, per-attempt errors on the
  timeline and manual replay of the same row.
- **Google Calendar (F-43).** Free/busy blocks offers; events use an id
  derived from the booking, so a retried create can't duplicate (409 =
  done) and invitations go to the attendee; cancelling deletes the
  event. The connectors cron polls upcoming bookings: an event deleted
  in Google cancels the booking (attendee told); a moved one moves the
  booking if the host is free then (the overlap rule decides), otherwise
  it stays and the timeline says why. Polling, not push webhooks: push
  channels need a public HTTPS endpoint and renewal, and a 15-minute poll
  is enough at this scale.
- **Scheduling:** Vercel's free plan only runs daily crons, so
  `/api/cron/connectors` is daily in `vercel.json`; calendar jobs also
  run immediately when queued, and `.env.example` documents calling the
  cron more often from any scheduler.

## 2026-11-02 — Master spec Phase 4: AI editing, in-form variants, survey analytics

Phase 4 of `docs/master-spec.md` (F-23, F-29, F-30), migration 49. The
product owner settled §9 items 8 and 9 on 2026-10-31: a variant winner
needs **95% confidence and at least 100 starts per arm**; the split is
**locked while a test runs** (pause to change it); 360 groups under
**3 raters** are never shown on their own; nobody sees **individual 360
ratings**, only averages.

- **AI form editing (F-23).** "Edit with AI" in the builder asks the
  model for an `EditDraft` (update / add / delete / move questions, theme,
  title, endings, rules) numbered against the form as it is now, so a
  multi-step request doesn't shift under itself. `applyEdit` applies it to
  a copy, keeps option ids whose labels stay (answers and logic stay
  attached), runs the same validation and logic analysis as a manual
  edit, and lists the changes. The creator sees the list and applies or
  discards it; applying is an ordinary draft change (autosaved, Undo for
  ten seconds, version history after) and never publishes. The model gets
  one retry with the exact problem; failures come back as plain
  messages. Same gates as AI rules: AI configured, editors and up, rate
  limit, plan credits.
- **In-form variants (F-29).** A form's schema can carry up to three
  variants (other question/option wording, another question order,
  another layout), versioned and published with it; only one is tested
  at a time. Reordering needs a form without logic — with jumps, show
  conditions or pools, order changes which questions people reach, and
  the arms would stop being the same form. Everything else (ids, answers,
  validation, logic, exports) is the original's. A test sends `split`% of
  new visitors to the variant by a stable hash of test id and visitor id;
  the browser applies the variant, and the response records its test and
  arm (validated by the server against a running test), so resumed
  responses — saved progress or resume links — keep their arm, even if
  the test is later paused. Paused or ended tests tag nobody new.
  Results compare completion rates per arm from the responses each arm
  served, with the existing two-proportion test; below 100 starts per arm
  the panel says it's too early. Adopting the variant writes it into the
  draft (and drops it) for the creator to publish; collected responses
  keep their version. Plan: `ab_testing`; rights: publishers.
- **Analytics (F-30).** A source filter (UTM source, Direct, Other sites)
  joins the shared filters used by the table, summary, exports and
  cross-tab. Cross-tabs compare two choice, yes/no, rating or scale
  questions over the same responses the summary reads, with a "No answer"
  row and column so the table adds up to the response count (checkbox
  questions count a response once per option chosen, and say so); CSV
  export is the same table. NPS on 0–10 scales now reports passives and a
  weekly trend, and the score is computed from raw counts (subtracting two
  rounded percentages could be off by one). Digests can be weekly (sent
  the Monday after a Monday–Sunday week in the form's time zone, claimed
  by that Sunday's date) and include NPS when the form has a 0–10 scale.
  A "360° Feedback Review" template joins the library.
- **Confidential feedback (F-30).** `forms.confidential = { threshold,
groupQuestionId }`. A restrictive RLS policy hides the form's responses
  and answers from every signed-in user, owners included; the public API
  and CSV/cross-tab exports refuse; webhooks (and Slack, HubSpot, Zapier),
  Sheets, PDFs and rule emails don't run for it (the owner's
  no-answers alert and the respondent's own confirmation still do). The
  Responses page shows a report computed with the service role after the
  permission check: nothing until the threshold, then average ratings
  overall and per rater group, choice percentages, and comments together
  in an order unrelated to submission. Groups under the threshold pool
  into "Others"; a pool still under it joins the smallest shown group
  ("Peer and others") — never hidden while counted in the overall, which
  would let it be worked out by subtraction. Once a confidential form has
  responses it can't be made ordinary and its threshold can't go down
  (a security-definer trigger, so it sees the rows the policy hides).

## 2026-10-31 — Master spec Phase 3: documents, notifications, embeds, pixels

Phase 3 of `docs/master-spec.md` (F-07, F-24, F-25, F-44), migration 48.
The product owner settled §9 item 6 (PDF scope) on 2026-10-30: numbers
are **per form** (and per document kind) with a creator prefix;
certificates only when **a condition the creator sets** holds; PDFs are
**rebuilt on demand, never stored**; extra recipients are **workspace
members only**.

- **PDF documents (F-07).** Four ready-made templates — response summary,
  order confirmation, registration confirmation, certificate — with an
  editable heading, text, footer, logo (from this workspace's uploads
  only), colour and number prefix; no free-form designer. Rendered with
  `pdf-lib` in Noto Sans (`@fontsource/noto-sans`, OFL), picking the
  script file per character (Latin, Latin Extended, Cyrillic, Greek,
  Vietnamese, Devanagari — shaped through fontkit, which needs
  `regenerator-runtime`); anything else (emoji, CJK, Arabic) prints as
  "?". Long responses flow onto more pages; signatures are embedded.
  `issue_response_document` gives a response its number under a row lock
  (no gaps or reuse under races) and returns the same number every time
  after. Triggers on submit: summary and registration always; order when
  there's an order; certificate only when its rule holds (an ending
  and/or a condition such as score ≥ 80) — no rule, no certificate. An
  order says "Paid" only when the payment row is paid. Emails go to the
  owner / respondent / both / neither plus chosen teammates who can see
  responses, at most once (claimed with `emailed_at`; released on a
  failed send so a retry can go), recorded on the timeline. Members with
  `view_responses` download any of them from a response
  (`/api/forms/:id/responses/:responseId/documents/:kind`); the summary
  is always available.
- **Notification rules and digest (F-25).** Rules email teammates (members
  who can see responses — never an address from an answer) about every
  response or those matching a condition (the builder's condition
  editor), with a subject using `{{form}}` and recall tokens (one line,
  control characters stripped) and optionally the answers (off by
  default, matching the existing "no answers in email" alert) and a PDF.
  Sent once per completion (the completion step runs only for the
  request that completed it); each send is on the timeline. The daily
  digest counts the previous day in the form's chosen time zone,
  computed with the zone's real offsets (a 25-hour day stays 25 hours),
  claims the day before sending (never twice), sends nothing on a quiet
  day, and carries counts only. Runs from a daily cron
  (`/api/cron/digests`, 03:40 UTC — every zone's previous day has ended
  by then).
- **Embed SDK (F-24).** `/api/embed/sdk.js`: `<div data-formcraft="slug"
data-mode=…>` becomes inline, popup, slide-in, side tab, full page or a
  button; popup/slide-in/full page can also open after a delay or on
  scroll, at most once per browser session per form. It only frames this
  app's `/f/<slug>` pages (slug pattern checked, origin = the script's),
  draws its launcher in a shadow root, and its overlays are dialogs
  (focus moves in and back, Tab stays inside, Escape closes — the form
  posts Escape to its host, since keys inside the frame don't reach it).
  Impressions and opens are beacons with a random page-view id; the
  server dedupes per page view and counts only live forms
  (`embed_impression`, `embed_opened`); Share shows 30-day totals.
  Non-inline modes stay on the existing `popup_embeds` entitlement.
- **Pixels (F-44).** LinkedIn Insight Tag (with an optional submit
  conversion id) and TikTok Pixel join GA4, Tag Manager and Meta, ids
  only, checked again before use. All pixels now load from one client
  loader: never when the browser sends Global Privacy Control; straight
  away by default; or, with "Ask respondents first", only after the
  respondent allows it on the form (remembered per form in that browser;
  declining loads nothing). Each start and submit fires once per page
  load, submit only after the response is saved. `?fc_pixel_debug=1`
  logs what fires. TikTok gets `FormStart` and `SubmitForm`; Meta `Lead`
  on submit; GA `form_start`/`form_submit`; Tag Manager
  `formcraft_start`/`formcraft_submit` — different names, so a site
  using both Google tags doesn't double count.

## 2026-10-30 — Master spec Phase 2: records, orders, import, signature, timeline

Phase 2 of `docs/master-spec.md` (F-03, F-04, F-05, F-10, F-31),
migration 47. The product owner settled the spec's §9 items on
2026-10-30: review statuses are **New, In progress, Done**; **editors and
up** change them (viewers read); import brings over **questions, options
and logic** (no theme); a form uses **one currency**.

- **Records view (F-03).** `responses.review_status` and
  `responses.assignee_id` sit beside the response's own lifecycle
  (`status`), never instead of it. Private comments live in
  `response_comments`. All three are read through RLS
  (`view_responses`) and written only by server actions after
  `canEdit` + `view_responses` + "this response is on this form in your
  workspace"; the tables grant no insert or update to `authenticated`.
  The assignee must be a workspace member who can see responses.
  Defaults chosen without the owner (simplest, per CLAUDE.md rule 9):
  a list view first (no Kanban yet); submitted answers stay read-only;
  CSV/Excel exports are unchanged, so comments and assignees never leak
  into a file.
- **Timeline (F-31).** One ordered list per response, built at read time
  from the tables that already log attempts (`webhook_deliveries` —
  webhook, Slack, HubSpot and Zapier are endpoint kinds —,
  `sheets_sync_log`, `payments`) plus a new `response_events` for what
  nothing else records: owner and respondent emails (with outcome and a
  plain reason), replays, status, assignee and comment changes, each with
  its actor. Payloads are never shown. Ties sort by a fixed rank so the
  list never reshuffles. Events are deleted with the response
  (retention, privacy requests).
- **Replay** is offered only for a failed or given-up webhook or Sheets
  attempt of that response, to editors who can manage integrations. It
  puts the same row back in the queue (same webhook event id, so
  consumers that dedupe see a repeat) and logs who did it. Payments are
  never replayed (Stripe owns its retries), and emails aren't either.
- **Product block (F-04).** `products` question: items with a price in
  the currency's minor units (integers, so a total is an exact sum — no
  rounding anywhere), optional picture, description and per-item
  maximum (10 by default). The answer is only `{ itemId: quantity }`.
  The server validates quantities on completion and, after it, prices
  the order from the response's own published version and the answers
  on the path taken, writing `response_orders` once (a repeat submit
  doesn't change it). Several product blocks on one form combine into
  one order. Mixed currencies, or a code the runtime doesn't know, are
  save errors. Exports: one quantity column per item plus a total. Logic
  can read `answer:<id>.<itemId>` (how many). Item labels aren't in
  translations yet. Payment (Phase 3+) will read `response_orders`; the
  existing Stripe payment is unchanged.
- **Signature (F-10).** `signature` question: drawn with finger, stylus
  or mouse on a canvas (white paper, dark ink, up to 2× density), or a
  typed name rendered in a script font for keyboard and screen-reader
  users (on unless the creator turns it off). Either way the browser
  uploads a PNG through the existing uploads route; the server accepts
  only `image/png` up to 512 KB for signature questions, sniffed from
  the bytes. The answer is the upload id, checked at completion like a
  file answer; "signed at" is the upload's time. It's described as a
  simple electronic signature, never a certified one. Signatures are
  kept out of HubSpot, Slack text, AI analysis and recall. Rendering in
  PDFs waits for F-07 (Phase 3).
- **Import (F-05).** Paste a public Google Forms (docs.google.com/forms,
  forms.gle) or Typeform (*.typeform.com/to/…) link. Only those hosts
  are fetched, through the webhook `safeFetch` (address checked at
  connect time), with a 5 MB cap and 10 s timeout, no cookies, and at
  most one redirect that must stay on docs.google.com (a redirect to
  Google sign-in is reported as "not public"). Google's
  `FB_PUBLIC_LOAD_DATA_` and Typeform's definition JSON are parsed
  defensively: every field is reported imported, converted (with what
  changed) or left out; Google forms become the classic layout with page
  breaks, Typeform conversational. Logic: only "this choice → go to"
  and "always → go to" jumps, rebuilt through the same rule checker AI
  drafts use; backward jumps, comparisons, scores and variables are
  listed as not imported, never guessed. The result is an unpublished
  draft with `forms.import_report`, shown in the builder until
  dismissed. No responses are imported. Themes aren't copied. The
  parsers are tested against saved fixtures; the live page formats
  are undocumented and may change, in which case the importer says it
  couldn't read the form rather than importing something wrong.

## 2026-10-30 — Master spec Phase 1: authoring and question types

Phase 1 of `docs/master-spec.md` (F-01, F-09, F-11–15, F-18, F-20, F-28),
migration 46. The product owner settled the spec's §9 item 5 (blocks)
on 2026-10-29: owners review and apply updates; no local overrides
(detach to change); editors and up edit blocks.

- **One engine, two layouts.** `meta.layout` is `conversational`
  (default) or `classic`. Classic pages are split by a new
  `page_break` item (title and description head the page). A page shows
  its questions that are on the path for the answers so far
  (`walkForm`), so show conditions, jumps (forward only, as before),
  scores, pools, adaptive groups and validation behave the same in both
  layouts; a jump simply leaves out what's in between. The engine skips
  page breaks in either layout, so a conversational form ignores them.
  Not in classic: AI follow-ups (analysis warns) and Enter-to-continue
  (Enter stays inside the field; Next moves on). Known "ask once"
  answers are filled in and editable rather than skipped.
- **New types.** `time` (24-hour `HH:mm`, window, step, 12/24 display —
  native selects, not the browser's time field, so 12/24 holds on any
  locale), `datetime` (wall time plus UTC offset; with a question time
  zone the server checks the offset, a skipped daylight-saving hour is
  refused and a repeated one accepts either offset, picker uses the
  first; without one it's the respondent's zone), `address` (parts and
  required parts, no country format assumed; exports a column per
  part), `ranking` (top N or all; answer is option ids best first; logic
  reads `answer:q.<option>` as its place), `matrix` (rows × columns, one
  or several per row; required means every row; logic reads
  `answer:q.<row>`; exports a column per row). Picture choice isn't a
  type: choice options gain an image and alt text and single/multi
  choice a `pictures` layout, so all choice logic, scoring and exports
  work unchanged and exports show labels.
- **Link prefill.** `prefillKey` on supported single-value questions;
  `?key=value` fills the visible answer (validated with the same
  `validateAnswer`, options matched by id or label, otherwise ignored),
  still editable and re-validated by the server. The keys are removed
  from the address bar after reading; a resumed session's answers win,
  and prefill beats a remembered answer. Names can't clash with URL
  fields or FormCraft's own (`lang`, `kiosk`, `utm_*` …). Email/phone
  show a warning about links in history and logs.
- **Custom CSS** lives in `theme.customCss`, so it's versioned and goes
  live on publish. It's nested in the form's scope with native CSS
  nesting (`.fc-custom-scope { … }`), so it can't reach the dashboard;
  the builder canvas never loads it (Preview and the live form do).
  Refused (draft won't save): `<`, `@import`, `@font-face`/namespace,
  script URLs, `expression()`, bindings, backslashes and a stray `}`
  that would close the scope. CSP is unchanged (inline styles were
  already allowed; `url()` stays limited to this site and uploads).
  Stable hooks: `.fc-question`, `.fc-input`, `.fc-choice`,
  `.fc-button` and others, listed in the editor. No plan gating (§9.10).
- **Kiosk mode** (`forms.kiosk_config`, PIN hash in
  `form_kiosk_secrets`, server-only). `?kiosk=1` works only when on.
  Each person gets a remounted runtime: no localStorage resume, no
  finish-later, no remembered answers, and the start isn't tied to the
  device's visitor id. After submit the ending shows `resetSeconds`,
  then a fresh form; after `idleSeconds` without input, "Still there?"
  counts down 15 s and resets. Partial-answer policy: as on any device —
  kept on the server only if the form saves unfinished responses;
  nothing stays in the browser. The PIN (checked by
  `/api/responses/kiosk-exit`, rate-limited) only guards leaving kiosk
  mode in the page; the UI says to use the tablet's own guided access
  for real lockdown. Full screen needs a tap (browser rule) and is
  re-offered if the person leaves it.
- **Blocks.** `question_blocks` + immutable `question_block_versions`;
  `publish_question_block_version` numbers versions in one transaction
  (tested with racing publishes). A form holds copies tagged
  `block: { id, version, instance, source }`. Content (type, text,
  required, settings) is locked; the form owns show conditions, checks,
  option points, weights, "ask once" and prefill. The server enforces
  the lock at draft save and again at publish (drafts can be written
  directly): every copy must match its version and an insertion must be
  complete; deleting a block question removes its whole insertion.
  Updates are offered, reviewed (added / changed / removed) and applied
  to the draft only; an update that would break the form's logic can't
  be applied until the logic changes or the block is detached. Restore
  publishes a copy of an old version (rollback without rewriting
  history); archiving keeps versions, and forms keep their copies.
- **Not built:** address autocomplete and maps (a spec non-goal), and
  ranking scores by place (rules can read an option's place instead).

## 2026-10-28 — Master spec Phase 0: who can respond, and until when

Phase 0 of the developer master spec (F-26 CAPTCHA, F-46 close date,
F-47 response cap, F-48 password), migration 45.

- **Form-level, immediate, publisher-only, audited.** All four live on
  `forms` (the password's hash in its own table), not in the versioned
  schema: closing a form must not need a republish, and a new version
  must not quietly reopen one. Changing them needs the same rights as
  publishing (they change who can submit to the live link), and each
  change is in the audit log (`form.availability_changed`,
  `form.password_set` / `_removed`, `form.captcha_changed`).
- **The database decides at completion.** `complete_response_atomic`
  refuses a completion past `closes_at` or at the cap, in the same
  transaction as the write. Completions of a capped form take turns on
  the form row (`for no key update`, which still lets new responses
  start). Proven by mutation: without the lock, 12 racing submits put 7
  through a cap of 3. The app checks the same rule earlier (page, start,
  autosave, before validating a submit) only so people see the message
  sooner.
- **What a place is.** Only completed responses count towards a cap.
  Unfinished ones never hold a place (no reservations), so an abandoned
  start can't block anyone. Suspected spam (honeypot) doesn't count
  either, but is refused once the form is full like anything else. Paid
  reservations are for the payments phase (spec F-22/47).
- **Closed beats full**, and both stop autosaves too (a closed form keeps
  nothing new). A retried submit that already went through still gets
  its original answer, whatever happened to the form since.
- **Time zone.** The creator picks a local date and time in their
  browser, which is stored as an instant (`timestamptz`); the settings
  name the zone it was read in. DST is the browser's conversion. Moving
  the date later, or raising the cap, reopens the form; there's no
  separate "reopen" switch.
- **Password = a shared secret, not identity.** scrypt (N=16384, r=8,
  p=1) with a per-password salt, in `form_access_secrets`, which only the
  server can read (members can read every column of `forms`). Unlocking
  sets a per-form httpOnly cookie: an expiry (12 h) plus an HMAC over
  form id, expiry and the current hash, so a new password invalidates
  every earlier cookie without a session table. The page sends only the
  title and theme until unlocked; start and submit check the cookie
  (autosave and uploads need a response id, which only a checked start
  hands out). Over HTTPS the cookie is `SameSite=None; Partitioned`, so
  it works inside embeds; a browser that blocks third-party cookies
  entirely will keep showing the password screen in an embed, and the
  form works on its own link. Wrong guesses are rate-limited (10 per 10
  minutes per address and form) rather than written to the audit log,
  which records creator actions, not respondents.
- **CAPTCHA = Cloudflare Turnstile, at submit, failing closed.** The
  widget runs from page load in "interaction-only" mode, so most people
  never see it; the token goes with the final submit and is verified
  there (not at start: a start stores nothing worth protecting, and a
  token would expire while someone fills a long form). No token,
  Cloudflare refusing it, Cloudflare unreachable, or no secret key all
  refuse the submit; the answers stay saved and the widget resets for
  another try. A pass is recorded on the response
  (`captcha_verified_at`), so a resubmit after fixing an answer doesn't
  need a new token (tokens are single-use). Failures are logged
  (`captcha_failed`, reason and Cloudflare's codes; never the token).
  Creators can only turn it on when the server has both keys. Honeypot,
  rate limits and bot filtering are unchanged.
- **No plan gating.** None of the four is an entitlement: the spec
  leaves pricing undecided (its §9 item 10), so they're on every plan
  until that's decided.
- **Dashboard.** A live form past its date or cap shows "Closed" or
  "Full" instead of "Live" on the forms list.
- **Not built (optional in the spec):** a countdown to the close date,
  an email to the creator when a form closes or fills, and showing
  respondents how many places are left. The settings page shows the
  creator how many are left.

## 2026-10-03 — UX pass: the build loop is typing, not clicking

A walkthrough of every creator journey as a new user, counting clicks.
Most of the app was already one click per intent; the waste was in the
builder's most repeated loop and in three hand-offs. From the dashboard
to a named, published form with a choice question is now **two clicks**
("New form", "Publish"); before it was about fourteen plus manual
select-and-replace on every starter text.

- **Adding a question puts the cursor in it.** The new question's (or
  duplicated question's, or ending's) text is focused with its starter
  wording selected, so typing replaces it. Before, focus stayed on "Add
  question" — typing did nothing, and a space re-opened the menu and
  added stray questions.
- **Enter moves on** from a question's text: to the first option of a
  choice question, otherwise to "Add question" (Shift+Enter is still a
  new line). "Add question" opens on a search field, so a type is a few
  letters and Enter; matches on a type's name rank above matches in its
  description ("check" is Checkboxes, not Email's "Checked
  automatically").
- **Options are a typed list.** Enter goes to the next option — an
  unedited starter one first, then a new one; a final Enter on an
  untouched option ends the list and removes it; Backspace on an empty
  option removes it; arrows move between them. Starter wording
  ("Option 2") is selected on focus. Pasting several lines still splits.
- **A form is named once.** Its name follows the welcome screen's title
  for as long as the two are the same; renaming it in the top bar to
  something else unlinks them. An unnamed form opens with that title
  selected.
- **Publishing hands over the link.** The first publish copies the live
  link and says so; later publishes offer "Copy link" instead of writing
  to the clipboard unasked again. If the clipboard isn't available the
  toast offers the button.
- **A heads-up, not a gate, for starter wording.** Publishing with
  "Pick one" or "Option 2" still in the form shows a warning that jumps
  to the first such question. It doesn't block: the creator may mean it.
- **The welcome dialog's cards act on click** (was select, then
  confirm), and its copy now describes the starter form accurately.
- **The dashboard's response count is a link** to that form's responses
  (was: open the form, then the Responses tab).
- **Kept as is:** the starter form's three questions (a working contact
  form with lead capture, which the publish-and-respond tests cover).
  Someone wanting something else deletes them; a truly blank start would
  be a product change, not a click fix.

## 2026-10-03 — External data: lookups fill URL fields, on the server

- **Shape.** A data lookup runs when the respondent leaves a chosen
  question: the server GETs the creator's API and copies fields from the
  JSON reply into the form's **URL fields**. Rules, formulas and recall
  already read those, and they're already stored per response, so the
  engine needed no new concept and the server's walk at submission reads
  the looked-up value from the database — never from the browser.
- **A respondent triggers an outbound request, so it's boxed in.** The
  host comes only from the saved URL (validated like a webhook: HTTPS,
  public address, checked again at call time); answers are inserted
  percent-encoded into the path or query and can't change the host,
  add path segments or parameters. GET only, no redirects, 4 seconds,
  64 KB, JSON only. At most 10 calls per response and 20 an hour per
  address. Only declared URL fields are written, as strings of at most
  500 characters; objects and lists in the reply are ignored.
- **The secret header** is encrypted like other credentials and never
  leaves the server. The lookup itself lives in `form_lookups`, not in
  the form's schema, because the schema is sent to browsers. That makes
  lookups form-level settings that apply to the live form at once (like
  payment settings) rather than part of an immutable version.
- **A looked-up field can't be spoofed from the URL**: values for fields
  a lookup fills are dropped at start, in the browser and on the server.
  If the lookup fails the field is simply empty (or its default).
- **Looked-up values are visible to the respondent's browser** — the
  form's logic runs there too. The panel says so: only fetch what a
  respondent may see.
- **Failure never blocks the form.** A slow or failing API means no
  values; the respondent waits at most a few seconds, once per answer.
- **Limits accepted.** Like webhooks, the address check and the request
  are separate DNS lookups (a rebinding window); no retries; no POST; no
  "test this lookup" button yet. Needs answers saved as they're given
  (a form that keeps nothing until submit has no response to attach
  values to). Business plan and up (`data_lookups`).

## 2026-10-03 — Progressive profiling: remembered by browser, filled in, never shown

- **Who is "the same person"?** The random first-party visitor id the
  proxy already sets on form pages (`fc_vid`, httpOnly). No sign-in and
  no matching by email — an email typed into a form isn't proof of who
  is typing. So it's really "the same browser", and the copy says so.
- **Scope is one workspace.** A creator's forms share what a visitor
  told them; nothing crosses to another customer's workspace.
- **A remembered answer is filled in, not treated specially.** The
  runtime puts it into the answers and steps past the question, so the
  response is complete on its own and the server's walk, validation,
  exports and integrations need no special case. It's reused only by a
  question of the same type and only while it's still a valid answer
  there; choice questions are excluded because option ids belong to one
  form.
- **Never shown, never auto-submitted.** Going back steps over filled-in
  questions, so someone else at the same browser can't read them. A
  remembered question that is the last step is asked again rather than
  submitted automatically. "Answer again" clears them for this response.
- **Minimal by default.** The visitor id is stored on a response only if
  the form has "ask once" questions; the id comes from the cookie on the
  server, never from the request body; remembered answers expire after
  395 days without use; a privacy request that erases someone's
  responses also forgets their browser.

## 2026-10-03 — Logic engine: adaptive assessments and benchmarks

- **Adaptive assessments (spec phase 20) extend question pools** rather
  than adding a new concept: a pool can be marked adaptive, with a
  difficulty (1–5) per question and a starting level. It asks `pick`
  questions one at a time; a right answer raises the target level by
  one, a wrong one lowers it, and the next question is the unasked one
  nearest the target (ties: the easier one, then a seeded shuffle so
  respondents at the same level don't all get the same question).
- **"Right" means exactly the options marked correct** (single choice,
  dropdown, multi-select). A question with nothing marked doesn't move
  the level; the Check tab warns about it, about optional questions
  (skipping one ends the group) and about groups with a single level.
- **Still deterministic and server-authoritative.** The sequence is a
  pure function of the answers and the response's seed, so the browser's
  step-by-step path and the server's walk are the same (tested for every
  answer pattern across seeds). Extra answers sent for questions that
  weren't asked are ignored; an answer changed after the fact re-plans
  the sequence, and a question that then lacks an answer fails the
  required check instead of being scored.
- **The next question can sit earlier in the form's order** than the
  current one. That's the one place the engine looks backwards; it only
  offers that group's due question, and termination still holds because
  no question is shown twice.
- **Not item-response theory.** No per-question statistics or ability
  estimate, just levels and a staircase — simple enough for a creator to
  predict, and enough for placement-style quizzes. Scoring is unchanged:
  option points and rules, on the questions actually asked.
- **Benchmarks (phase 36):** `npm run bench:logic` and a budget test.
  At the schema's limits (200 questions, 500 rules) a server walk takes
  under half a millisecond and 2,000 replays about 0.7 s, so no caching
  or incremental evaluation is warranted; the replay design stays.

## 2026-10-03 — Phase 3, Wave C: SSO, SCIM, compliance

- **SSO (P3.12) rides on Supabase Auth's SAML support** rather than a
  SAML implementation of our own. An operator registers the identity
  provider (`supabase sso add`, Pro plan) and maps it to a workspace
  with `npm run sso:set` (service role). Workspace admins can only
  choose the default role and whether SSO is required — if they could
  set the provider themselves, one workspace could point another
  company's provider at itself and collect its people.
- **"Require SSO" is enforced in the database** (`sso_satisfied` inside
  every membership helper, reading the session's `amr` claim), so a
  password session can't reach the workspace through the API either.
  The owner is exempt: a misconfigured or down identity provider must
  not lock a workspace out of itself. A member locked out this way is
  sent to "Log in with SSO" instead of being given an empty personal
  workspace.
- **SSO sign-ins join on arrival** (just-in-time), with the default
  role, within the plan's seats.
- **SCIM (P3.18) lists who may join; it doesn't create accounts.**
  Supabase never links an SSO sign-in to an existing account with the
  same email, so an account created ahead of time would be a different
  user from the one who later signs in. `scim_users` is therefore the
  workspace's directory: a listed, active person becomes a member at
  their first SSO sign-in; deactivating or deleting them removes the
  membership of every account with that email (never the owner) and
  blocks rejoining. Users only — no Groups; roles stay in FormCraft.
- **Compliance (P3.17) is tooling plus an honest description, with no
  claims.** Privacy requests (find / export / erase by email) and
  `docs/compliance.md`, which lists the controls that exist, what's
  missing, and states plainly that FormCraft holds no certifications.
  The lookup matches an answer that is exactly the address (any
  question type) or a contact step's email — not addresses mentioned
  inside longer answers. The audit log records that a request was
  handled and how many responses, never the address.
- **Not verified end to end:** a real SAML sign-in. Local Supabase has
  no identity provider, so the sign-in redirect, the `amr` claim on a
  real SSO session and the `sso:<id>` provider metadata are implemented
  from Supabase's documented behaviour and tested with constructed
  values; they need one real provider (Okta/Entra developer tenant) to
  confirm.

## 2026-10-03 — Phase 3, Wave B: AI over responses, copilot, follow-ups

- **The model reads; code decides and stores.** Sentiment, tags and lead
  scores (P3.4–P3.6), summaries (P3.3) and copilot suggestions (P3.2)
  never change a response or a form by themselves. Analysis lives in its
  own tables beside the responses; a copilot rewording is applied only
  when the creator clicks Apply, and then goes through autosave's normal
  validation.
- **Creator-started, one credit per call.** Nothing is analysed in the
  background: "Analyze new responses" does up to 20 per click (one
  credit each, stopping when the plan's credits run out), a summary is
  one credit, a review is one credit. Editors who can see responses can
  run them; reading follows `view_responses`.
- **Data minimisation.** Sent to the model: question labels and written
  answers. Not sent: file uploads, email and phone answers, and from a
  contact step only the company. A free-text answer can still contain
  personal details the respondent typed — creators should say so in
  their privacy notice if they use these features.
- **Answers are data, not instructions.** Every prompt says so and
  wraps respondent text in tags; replies are constrained by a JSON
  schema and re-validated (enums, lengths, tag normalisation, scores
  clamped 0–100 and dropped without criteria).
- **Quotes are verified.** A summary's quotes are kept only if they
  appear word for word in a response it was given (ignoring case and
  spacing); the rest are dropped rather than shown as something a
  respondent said.
- **Lead scoring is the creator's criteria in words** (per form), giving
  a 0–100 score with a one-sentence reason. It sits beside the
  deterministic scoring from the logic engine, never replacing it.
- **Follow-ups (P3.7)** are a per-question switch on long-text
  questions. One optional follow-up per question, at most 3 per
  response, asked once (a refresh returns the same question), with an
  8-second limit and no retries. Any failure — no key, no credits, slow
  or refused model — just means no follow-up; the form never waits or
  errors. They are stored in `response_followups`, not as answers, so
  the form's questions, validation, logic and exports are unchanged.
  The model is told not to ask for personal details. Off when the form
  doesn't save answers before submit (nothing is sent early then).
  They cost the workspace a credit each, so a busy form can use its
  credits up; then follow-ups simply stop.
- **Tested without a model:** a stand-in Messages API for unit,
  integration and E2E (`ANTHROPIC_BASE_URL`; the E2E config always
  overrides it so a real key can't reach the real API from tests).
  **Not yet run against the real model** — there is no key on this
  machine, so prompt quality is unverified.

## 2026-10-03 — Phase 3, Wave A: history, audit, permissions, API, insights, A/B tests, 2FA

- **Version history (P3.10):** restoring copies an old version into the
  draft; it never changes what's live or which version a response
  belongs to. Publishing records who published.
- **Audit log (P3.14):** server-written only (service role, no write
  policies), readable by owners and admins, never containing secrets or
  answers. Writing an entry never fails the action it records.
  Account-level events (2FA) are written to every workspace the person
  belongs to.
- **Granular permissions (P3.15):** per-member overrides on top of the
  role (owner/admin always have everything), enforced in RLS through
  `has_permission`, so hiding responses from someone hides them in the
  API and storage too — not just in the UI. Publishing goes through the
  service role, so the publish actions check `publish` explicitly (a
  viewer could publish before this — found while building it).
- **Retention (P3.16):** a workspace-level window for completed
  responses (7 days to 10 years, or keep), purged by the daily cron and
  logged. Unfinished responses keep their per-form setting.
- **API (P3.11):** scopes per key, cursor pagination
  (`completed_at|id`, base64url), a single error shape and an additive-
  only v1 policy (`docs/api.md`). The responses endpoint changed shape
  to `{ data, next_cursor }` — acceptable now because the API hasn't
  been listed publicly yet.
- **Conversion insights (P3.8)** are rules over counts, not a model:
  the bottleneck question (≥30% of drop-offs, needs 5 abandoned
  sessions), required questions losing more than their share, and
  traffic sources ≥15 points from the overall rate (needs 10 starts in
  each of two sources). Below those thresholds it says there isn't
  enough data rather than reading noise.
- **A/B tests (P3.9)** compare two published forms (A's link sends a
  share of new visitors to B) rather than two versions of one form —
  keeps "published versions are immutable" and "a response belongs to
  one version" intact, and each arm's analytics stay its own form's.
  Assignment is a SHA-256 hash of the experiment and a random first-
  party visitor cookie (`fc_vid`, set by the proxy, `SameSite=None;
Secure` on HTTPS so embeds keep it). Browsers that block third-party
  cookies in embeds may see a different arm per visit; that only adds
  noise and is noted here. Results use a two-proportion z-test on
  completion rate, shown only after 100 starts per arm; nothing is
  declared before p < 0.05 and the system never picks a winner itself.
  Choosing B copies B into A's draft for review — it doesn't go live
  until published. Resume links skip the split (they carry their own
  form's slug). Plan: Business and up (`ab_testing`).
- **2FA (P3.13):** Supabase TOTP, enforced in the database
  (`mfa_satisfied()` in a restrictive policy on every table and in the
  membership helpers), because a password alone gets an `aal1` token
  that could otherwise be used against the API directly. The app also
  redirects to `/two-factor` (proxy + `requireUser`) and the login
  action goes there itself so the address bar is right. Recovery codes
  are ours (10, SHA-256, one use each) rather than Supabase's
  experimental recovery-code factor; using one removes the authenticator
  (to be set up again) instead of being a standing bypass. Turning 2FA
  off needs a current code. Verification attempts are rate-limited.
  **Production:** enable TOTP under Authentication → MFA in the
  Supabase dashboard (local: `[auth.mfa.totp]` in `config.toml`).

## 2026-10-02 — Wave 5: scheduling, languages, HubSpot, Stripe

- **Scheduling (P2.16)** as a booking page on an ending (Calendly or
  Cal.com hosts only), prefilled with the respondent's name and email and
  tagged with the response id (Calendly `utm_content`, Cal.com
  `metadata[formcraftResponseId]`) so a booking can be traced to the
  answers that qualified it. A booking page stops the automatic redirect.
- **Languages (P2.21):** translations keyed by the same ids (so logic,
  answers and analytics are shared), falling back to the original text;
  the respondent picks from a switcher, else `?lang=`, else the browser.
  FormCraft's own words are translated for 11 languages (English where a
  string is missing); server-side validation messages stay English for
  now. Arabic renders right-to-left. Responses record their language.
  Without the plan the live form shows only its own language (the
  builder still lets you prepare translations).
- **HubSpot (P2.15)** with a private-app token instead of an OAuth app
  (no HubSpot app registration needed; the PRD's "reconnect expired
  authorization" becomes: a 401 marks the connection invalid and Settings
  asks for a new token). Explicit field mapping; email required; contacts
  updated by email, else created; uploads never sent. Deliveries use the
  webhook queue, so failures retry and show in the log.
- **Stripe (P2.17)** with the workspace's own keys (secret or restricted
  key + webhook signing secret, both checked/encrypted) rather than
  Stripe Connect, which needs a platform account. Checkout only (no card
  data here); amount fixed or from a number variable, computed on the
  server from the saved response; status only from the signed webhook or
  a server-side session check; answers saved before payment; paid never
  regresses and isn't charged twice. Refunds stay in Stripe (as the PRD
  allows). Payment settings live on the form (like pixel IDs), not in the
  versioned schema, so they apply to the live form immediately.
- **Found while testing:** Zod 4 records with enum keys are exhaustive
  (would have demanded every language) — switched to `partialRecord`;
  the payment retry built an https return URL on an http host — it now
  uses the request's own origin.
- **Not live-verified:** real Stripe, HubSpot, Calendly and Cal.com need
  the user's accounts. Everything is tested against fakes (fake Stripe
  server with a Checkout page in E2E; fake HubSpot API in integration).

## 2026-10-02 — Wave 4: confirmation emails, pixels, popup embeds, Zapier/Make, Slack

- **Confirmation emails (P2.18)** can't become a mail cannon: the
  recipient is only the address the respondent typed into the form's
  chosen email question; at most one per response (a log row is claimed
  before sending); none for spam-flagged responses; 500 per form per day.
  The creator writes plain text with recall; it's escaped into the
  standard layout, and the subject is kept to one line. Sent after the
  response is saved, like the owner notification; needs Resend.
- **Pixels (P2.12):** GA4, GTM and Meta Pixel by ID only, checked
  against their exact formats in the database and again before going
  into each vendor's standard snippet. Live form only, and only on a
  plan with them. Events: page view, start, submit — never answers. The
  panel tells creators these set cookies and may need consent; FormCraft
  doesn't show a consent banner for them (the creator's site/policy
  decides).
- **Popup / side-tab / button embeds (P2.23)** are one self-contained
  script per embed, rendered in a shadow root (no style clashes either
  way, no globals), with Escape, a close button, focus return and scroll
  lock. The plan gate is on offering the code (it runs on the creator's
  site, and anyone could build their own popup around a public link).
  Testing caught focus not returning from inside the shadow root — fixed.
- **Zapier / Make (P2.13)** use workspace API keys (Business) and REST
  hooks that are ordinary signed webhook endpoints, as the PRD asks
  ("reuse webhook infrastructure"). Publishing a Zapier/Make app listing
  is an external step; the endpoints it needs exist and are documented
  in docs/api.md. The same keys are the base of the public API (P3.11).
- **Slack (P2.14)** by incoming webhook rather than an OAuth app: the
  channel is chosen in Slack when the webhook is made, no Slack client
  secret is needed, and deliveries ride the webhook queue. Messages show
  the chosen answers (up to ten) and a link to the response; uploads are
  never linked.

## 2026-10-02 — Wave 3: branding, fonts, custom domains

- **Badge (P2.1):** the existing per-ending switch stays, but it only
  takes effect when the plan includes `remove_branding`. The server that
  renders the public form decides; the builder disables the switch with
  a note. Grandfathered workspaces keep no badge.
- **Fonts (P2.22):** five more Google fonts (Poppins, Lora, Playfair
  Display, Nunito, DM Serif Display) self-hosted by next/font and not
  preloaded, plus uploaded WOFF2 fonts (≤ 2 MB, signature-checked,
  licence confirmation required, stored in the workspace's theme
  folder). The server swaps any paid font for Inter when the plan lacks
  `custom_fonts`. An uploaded font's CSS uses a fixed internal family
  name and only a URL in our own storage, so neither the name nor a
  crafted URL can inject CSS or make respondents' browsers call a
  third-party server.
- **Custom domains (P2.2):** ownership by a TXT record
  (`_formcraft-challenge.<host>` = `formcraft-verify=<token>`), traffic
  by CNAME to the app. Only verified domains are routed; the proxy looks
  them up through a definer function (no service key in the proxy) and
  caches for a minute. A domain serves only its workspace's published
  forms (`/` = chosen default, `/<slug>` = any of them) and the
  respondent API — never the app, so no sign-in cookies on customer
  domains. Re-checked every 30 minutes: a domain whose record vanished
  goes to "error" and stops routing. TLS is the host's job: with Vercel
  credentials the app adds the domain to the project (which issues the
  certificate); otherwise the domain must be added on the host by hand.
- **Not live-verified here:** real DNS and certificate issuance need a
  public domain and the hosting account; the flow is tested with a fake
  resolver, a fake Vercel API and `*.localhost` routing in the browser.

## 2026-10-02 — Wave 2: teams and folders

- **Four roles (P2.19).** Owner (the workspace's creator, exactly one),
  Admin (everything but ownership and deleting the workspace), Editor
  (what every member could do before — existing members are editors,
  unchanged), Viewer (reads forms, responses, analytics; changes
  nothing). Enforced in row-level security, not just the UI.
- **Viewers get view-only screens,** not failing saves: the builder,
  Settings and Integrations send them to Responses; tabs, form menus,
  New form and delete buttons are hidden; a "View only" label shows.
- **Invitations** are links (7 days, one email address, hashed tokens).
  When Resend is set up they're emailed; either way the admin gets the
  link to share. Accepting requires being signed in with the invited
  address. A new account created from an invitation returns to it after
  confirming its email (signup now carries a safe `next`).
- **Seats** come from the plan (`members`) and count open invitations,
  so a workspace can't over-invite and accept later. Free has one seat,
  so inviting needs a paid plan (seeded data; editable).
- **Several workspaces:** a member of more than one switches in the
  sidebar menu. The choice is a cookie preference, re-checked against
  membership on every request.
- **No ownership transfer yet** — the owner can't leave or be demoted;
  transfer needs its own flow (and billing ownership) to be safe.
- **Folders (P2.20)** are flat (no nesting) and per workspace. Deleting
  one moves its forms out; the confirmation says so. Dashboard filters:
  folder, status, search and "Created by me".
- **Found while testing:** the owner-only member policy was what let a
  new user's first workspace get its owner row — kept alongside the
  admin policy. And teammates couldn't see each other's names (profiles
  were self-only), fixed with a shares-a-workspace policy.

## 2026-10-02 — Wave 1: redirects, resume links, randomness, carry-forward

- **Redirect after submission (P2.9).** The ending's redirect wins, else
  the form's default (new, https only). Delay 0–30 s, 3 by default — the
  countdown the live form already had, so existing forms are unchanged.
- **Resume links (P2.8)** are off per form until the creator turns them
  on, and need "save answers as people go". The respondent gets the link
  on screen to copy (no email: "Email me a link" stays out, see the UI
  entry). 30-day expiry; completing revokes; republishing makes old
  links start fresh ("the form has changed") rather than mix versions.
  A link that no longer works also discards this browser's copy of that
  session, as its note says.
- **Randomness is a per-response seed** made in the browser and stored
  at start. Pools and option order are drawn from it, so the browser and
  the server's walk agree and a refresh doesn't reshuffle. A respondent
  could choose their own seed; that only chooses among questions the
  creator pooled, so it isn't treated as a security boundary. Old
  responses without a seed replay with an empty seed.
- **Carry-forward copies options.** Rather than resolving options at
  every read (exports, charts, logic UI, analysis), the builder keeps
  the carried question's options a copy of the source's ids and labels
  and the analyser enforces it. Points and "correct" stay the carried
  question's own so a pick isn't scored twice. If the source question
  loses an option a rule on the carried question uses, that rule shows
  in Check as broken, as it would for any removed option.
- **Not built in this wave:** options from an external data source
  (that is "external API data", logic spec phase 24, with SSRF and
  secret handling to design) and adaptive assessments (phase 20).

## 2026-10-02 — Phase 2 starts: defaults, and Wave 0 (plans and usage)

The user asked to build all remaining phases, starting with Phase 2.
The defaults proposed in the Phase 2 plan apply:

- **Order:** Wave 0 foundations → 1 conversion → 2 teams → 3 branding
  and domains → 4 outbound → 5 external (status: `PROJECT_STATUS.md`).
- **Plans without checkout.** Entitlements are modelled and enforced;
  plans are assigned by `npm run plan:set` (service role). FormCraft's
  own subscription billing isn't in the PRD's Phase 2 list and can plug
  into `workspaces.plan_id` later.
- **What each plan includes** is seeded data in `plans` (editable
  without a deploy): Free keeps everything Phase 1 offered plus logic,
  hidden fields, redirects and recall; Pro adds badge removal, fonts,
  confirmation emails, popup embeds, pixels, multilingual, scheduling;
  Business adds seats, custom domains, Slack, CRM, payments, API.
- **Nothing existing gets worse.** Workspaces created before plans get
  overrides keeping no badge and the 100 MB file ceiling Phase 1 allowed.
- **Limits never lose submissions** (PRD §8). The monthly response
  limit is soft: responses past it are stored and delivered, and the
  creator sees a banner on the dashboard and in Settings → Plan. Limits
  checked before an action (AI credits; seats, from Wave 2) stop the
  action with a message instead.
- **AI credits are spent before the call** (one per rule draft or
  generated form), so a failing call still costs a credit; simpler and
  can't be raced past the limit. Free gets 20 a month.
- **Counting:** completed responses by a database trigger (once per
  response, whatever the client retries); the current month was
  backfilled in the migration.
- **Outside accounts** (custom-domain TLS, Slack, HubSpot, Stripe,
  scheduling, Resend) are built against adapters with test doubles and
  verified locally; live checks wait for keys.

## 2026-10-02 — AI-assisted logic and forms: the model proposes, code decides

- **Flat drafts, not the AST.** Structured outputs can't express
  recursive schemas, and a model writing ids is error-prone. The model
  fills a flat draft (questions by number, options by label, variables
  by name, values in words); `draftToRule` / `buildGeneratedForm`
  translate it deterministically and the result must pass the same Zod
  schema and `analyzeLogic` as hand-made logic. One level of All/Any.
- **Nothing is applied automatically.** A rule proposal is shown in the
  builder's own words with any new variables and warnings; the creator
  adds or discards it, and autosave validates it again. A generated form
  opens as an ordinary unpublished draft.
- **One repair round** for rules: a draft that doesn't translate is sent
  back with the exact problem once; then the problem is shown.
  Generated forms drop rules that don't fit and say so instead of failing.
- **Our own JSON schema.** `@anthropic-ai/sdk` 0.131's zod helper moves
  `enum` into the description, so values would be suggested, not
  enforced; `output-format.ts` builds the schema from Zod and keeps
  enums, and replies are validated with the full Zod schema.
- **Model and safety.** `claude-opus-5-5`, effort medium, server-side
  fallbacks on. Server-only key (`ANTHROPIC_API_KEY`); without it the UI
  says AI isn't set up. Rate-limited per user (30 rule drafts, 10 forms
  per hour, shared Postgres limiter), form ownership checked, input
  length capped. Form content sent to the model is the creator's own.
- **Tested without a model:** translators by unit test; the request
  shape, repair loop and refusal handling against a stand-in Messages
  API (`ANTHROPIC_BASE_URL`). Not yet run against the real model here
  (no key on this machine).

## 2026-10-02 — Summary "Results": replay, don't store

Endings come from `responses.ending_id`; variables are replayed per
response with the form version it was served, its URL values and its
submission time (same as the response detail and webhooks), so no
derived value is stored as truth. Capped by the Summary's existing
2,000-response limit. Ending titles show recall tokens by name.

## 2026-10-02 — Logic engine: one model, additive schema

Asked for explicitly (a full logic/scoring engine), which goes beyond the
Phase 1 scope rule in CLAUDE.md; the request overrides it, and the work
follows the other rules (server authoritative, immutable versions,
stable ids, deterministic runtime). Design: docs/logic-engine.md.

- **Additive to `FormSchemaV1`, no v2.** Variables, rules, hidden fields,
  `visibleIf`, `validations`, option `scores`/`correct` and `weight` are
  optional fields, so every stored draft and published version parses
  and behaves exactly as before.
- **One engine.** Legacy `logic` rules are translated into the rule
  model at evaluation time (`legacyToRule`) instead of being migrated in
  the database; `evaluateNextStep` / `walkForm` keep their signatures
  and now run through it. All pre-existing logic tests pass unchanged.
- **Evaluation order:** legacy rules, then `rules`, in array order; every
  matching rule's variable actions run, the first matching navigation
  wins (the legacy "first match wins"); hidden questions are skipped and
  never required; completion rules run last and only pick the ending if
  a question rule didn't.
- **Variables are derived, not stored.** They're recomputed by replaying
  the answers along the path (client while answering, server at
  submission), so they can't drift or be forged. Date logic uses a
  pinned clock and the form's timezone (UTC by default).
- **No formula variables.** Variables change only through ordered
  actions, so dependency cycles can't exist; jumps stay forward-only, so
  navigation cycles can't either.
- **Expressions are a typed AST** with a whitelist of functions;
  evaluation is total (bad types, ÷0 and NaN become null).
- **Static analysis** (`analyzeLogic`): broken references, backward
  jumps, type mistakes and ÷0 are errors that block saving;
  contradictory conditions, shadowed rules and required-but-conditional
  questions are warnings.
- Integration tests now run one file at a time: the webhook, Sheets and
  health tests sweep shared job queues and were interfering in parallel.

## 2026-10-02 — New UI ("Index Card" handoff): where we followed it and where we didn't

The design handoff (`design_handoff_formcraft`, Parts 1–8) is the visual
source of truth. Where a board shows something the product doesn't do,
or would need new backend work, the simplest production-safe option won:

- **Form sections.** Responses, Integrations, Settings and Share sit in
  the app frame under a `(sections)` route group; only the builder is
  full-screen. The boards show Build · Responses · Integrations tabs;
  **Settings** is kept as a fourth tab (it holds unfinished-response
  retention and the public link). **Share** is the builder's Share
  popover (link, QR, embed) plus the existing Share page, reached from
  the popover and from a Share button on section pages.
- **Embed modes.** Standard (the existing auto-resizing iframe) and Full
  page. The board's **Popup** embed is left out: it needs a hosted
  script we don't ship.
- **Responses filters.** Date range, ending and "filter by answer" (choice
  and yes/no questions, matched with jsonb containment on `answers`) are
  built, live in the URL, and also apply to CSV export so the file
  matches the table. **"Search answers" is not built**: free-text search
  over jsonb answer values isn't possible through PostgREST without a
  schema change (a search column or function), which is out of scope for
  a UI pass.
- **Summary view.** Per-question charts over completed responses, read
  from the newest 2,000 matching responses (the page says so when
  capped) so one view can't scan an unbounded table.
- **Email notifications.** Moved to the Integrations page in the board's
  style. Still the existing owner-only on/off: the board's extra
  recipients and **Daily digest** would need new storage and a scheduler,
  so they aren't shown.
- **File upload types.** The builder offers Images and PDF only — the two
  types the server can verify from file bytes. The board's "Documents"
  and "Any file" chips aren't offered. Max size stays 1–100 MB (schema),
  not the board's 25 MB.
- **Phone default country.** Kept as a two-letter code field (what the
  schema stores), not the board's dial-code dropdown.
- **"Made with FormCraft".** Kept on endings, with a per-ending switch.
- **Builder below 1024px** shows the "best on a bigger screen" state with
  Preview, Share link and Responses. The board's "Email me a link"
  action isn't built (no such email exists).
- **Button text on the theme colour.** The handoff picks white unless the
  primary is very light (luminance > 0.45). That puts white on Sunset
  orange (≈3.3:1) and Midnight lavender (≈2.2:1), both below WCAG AA for
  button text, and the accessibility gate caught it. Respondent buttons
  now use whichever of white or near-black contrasts more, the same rule
  the dashboard's form previews already used; Classic, Ocean and Forest
  are unchanged.
- **Builder side panels** are 280 / 300px, per the README and Part 8's
  wide-screen rules (the Part 4 board draws 340).
- **Notification email + Supabase auth emails** share one 600px,
  table-based layout (`src/domains/notifications/email-layout.ts`).
  `npm run emails:build` writes the Confirm and Reset templates into
  `supabase/templates/` (wired in `supabase/config.toml`; they still need
  pasting into the hosted project). They keep `{{ .ConfirmationURL }}`,
  so the auth links work exactly as before.
- **Select values on first load.** Radix only fills a closed select's
  label after its menu has opened once on server-rendered pages; our
  `Select` wrapper now passes the selected item's label to `SelectValue`
  so a page loaded with a value shows it.

## 2026-10-01 — Hardening round: what was decided and why

Found by a creator/respondent walkthrough plus two independent reviews;
each item below was reproduced (or proven by a failing test) before it
was fixed. Anything here that contradicts an older entry replaces it.

**Respondent data**

- **Unfinished-looking submissions (a reported bug).** The spam trap was
  named like a real field and autofilled; the server then "succeeded"
  without completing. Now: the trap is meaningless-named and excluded
  from autofill, and a filled trap **flags** the response
  (`spam_suspected`, no notifications/webhooks/Sheets) but keeps it.
  _Replaces the 09-30 "fake success and nothing completed" rule._ The
  root cause for the reporter was inferred from the data and mechanism,
  not observed; the E2E test reproduces it.
- **Writes are atomic and validate-first.** Autosave and completion are
  single database functions; a rejected submission writes nothing, even
  on forms that don't keep unfinished answers. File answers must be real
  clean uploads of that response and question; only the upload id is
  stored.
- **Cleared answers are deleted**, not stored as empty values, so
  "answered" means the same everywhere (logic, exports, drop-off).
- **Funnel:** views come from events, starts and completions from
  `responses` (by start date), so the three numbers describe one cohort.
  Bots don't count as views. (Workspace members used to be excluded
  from views but not starts; superseded 2026-10-24, see below.)

**Tenancy and abuse**

- Tenant-takeover paths closed (self-granted owner row, public reads,
  client-callable publish); see migration 18 and `rls-isolation.test.ts`.
- **Client address:** the first `X-Forwarded-For` entry is visitor-
  written, so it is never trusted. `CLIENT_IP_HEADER` or the
  `TRUSTED_PROXY_HOPS`-th entry from the right is used (`src/lib/http/ip.ts`).
- `/start` allows 120 per 10 minutes per address + form: a school or
  office shares an address and each respondent starts once.
- A failed start isn't retried on every answer (5 s cooldown); submitting
  always retries.
- Google OAuth `state` is signed and bound to user, form and a cookie.
  Spreadsheet cells that start with `= + - @` are neutralised.

**Integrations**

- Webhook and Sheets jobs are created idempotently (unique per
  endpoint/connection + response), claimed with `FOR UPDATE SKIP LOCKED`
  and a lease, isolated per job, and recovered by a 24-hour sweep if the
  post-submit callback died. A disabled endpoint's jobs end as
  `exhausted`, never silently pending.
- **`/api/cron/health`** reports overdue jobs and stuck uploads for an
  external monitor. Jobs that gave up are reported but **don't** make the
  status "degraded": a creator's endpoint being down is theirs to fix;
  overdue jobs mean our workers stopped.

**Forms and logic**

- **Jumps only go forward.** Back-jumps loop (the old static check
  accepted them). Enforced in the builder and server-side; forms
  published earlier are protected by a runtime visited-set instead of
  being unpublished. Details in `docs/form-schema.md`.
- Rules must name real options; deleting an option deletes the rules
  that checked it (with a notice); a reorder that would create a
  back-jump is refused rather than rewriting the creator's logic.
- A half-built rule can be saved as a draft but not published.
- Contact blocks and uploads only offer "is answered"; multi-select
  offers "contains" (its answer is a list, so "is" could never match).
- Duplicating a form keeps its unfinished-response settings.

**Creator surfaces**

- **Share page lead capture** says what respondents get — live version,
  and whether unfinished responses are saved — not just whether the
  draft has a contact step.
- Phone menu is a real modal dialog (Escape, focus trap, focus return).
- When a question changes, focus moves to its heading unless a text box
  took it, so keyboard and screen-reader users aren't dropped at the top
  of the page.
- Embed snippet trusts only messages from its own iframe about its own
  form and clamps the height; it no longer compares origins.
- Colour tokens `--muted-foreground` and `--destructive` darkened to pass
  WCAG AA on tinted backgrounds (axe found them).
- Email change: Supabase confirms from **both** inboxes
  (`double_confirm_changes = true`), and the message says so. If a
  deployment turns that off, change the wording in
  `settings/actions.ts`.

**Data lifecycle**

- Storage cleanup (retention, response delete, account delete, form
  purge) pages through every file; PostgREST silently stops at 1000 rows.
- Leads are listed, searched and counted in SQL (`list_leads`) so totals
  are exact and each lead appears once; export is capped at 10,000 rows.

**Deliberately not done**

- No malware scanner (needs a service); uploads are type-sniffed, size-
  capped, private and never served inline.
- No automated Google Sheets reconnect E2E: it needs a real Google OAuth
  client. The pieces around it (state, formula neutralisation, workers)
  are tested.

## 2026-09-30 — PRD gap closure: definitions and defaults

Decisions made while aligning v0 with the PRD (Phase 1 + P2.7):

- **A start is the first interaction** (pressing Start, typing,
  choosing), matching the PRD's definition. The response row is created
  then, not on page load — so Starts no longer equal Views.
- **Partial = at least one saved answer.** Moving past the welcome
  screen alone keeps a response `in_progress` (it still counts toward
  drop-off at the first question).
- **Abandoned after 30 minutes idle** (user-confirmed), derived from
  `last_active_at` at read time; nothing stored, so the threshold can
  change freely (`ABANDONED_AFTER_MINUTES`).
- **Saving unfinished answers is on by default, with a respondent
  notice.** Creators can turn it off per form (server-enforced) and set
  automatic deletion after 30/90/180/365 days (daily cron). No
  "lead didn't finish" alert yet — not in the PRD; revisit on demand.
- **Spam:** hidden honeypot field; a filled one gets a fake success
  and nothing is completed/notified. Rate limits moved to Postgres
  (`hit_rate_limit`) so they hold across instances, falling back to the
  in-memory limiter if the database call fails.
- **Events (PRD §3.6):** creator events recorded server-side; respondent
  `question_viewed` / `question_answered` via a rate-limited endpoint.
  Ids and small metadata only — never answer values.
- **Uploaded files / malware (PRD P1.5):** no scanner yet. Mitigations
  in place: server-side size limit, magic-byte type sniffing, private
  bucket, access only via short-lived signed URLs. A scanning service
  (e.g. ClamAV or a vendor API) is required before handling untrusted
  uploads at scale — tracked as a production-readiness item.
- **Question type change:** keeps id/text/required; text-like types
  keep placeholder/length, choice types keep options; otherwise settings
  reset. Logic rules that no longer fit are removed, after a warning.
- **Account deletion** is immediate and permanent (workspaces, forms,
  responses, uploaded files, auth user), confirmed by typing the email.
- **Embeds** use `?embed=1`: views and responses are flagged as
  embedded, and the form reports its height so the iframe resizes.

## 2026-09-30 — Lead capture is a question type, placed before the last question

Requested directly by the user (it overrides the Phase 1 scope rule for
this feature): capture a respondent's contact details _before_ the
final question, so the lead is kept even if they never submit.

- Modelled as a `contact_info` question type rather than a form-level
  toggle: it reuses autosave (the answer is persisted the moment the
  respondent moves past the step), validation, logic (`is answered`),
  response views and exports with no parallel pipeline.
- New blank forms include it (welcome → open question → contact info →
  optional last question). Any form gets it via "Add lead capture",
  which inserts it just before the last question.
- A "lead" is any response with non-empty contact details, finished or
  not. The workspace Leads page lists them across forms.
- Fields: name, email, phone, company — each toggleable and requirable.
  Consent text / CRM sync are deliberately not included.

## 2026-09-30 — "Incomplete" means answered something but didn't submit

The Responses page splits into Completed and Incomplete. Incomplete is
status `partial` (at least one saved answer). A visitor who opened the
form and answered nothing (`in_progress`) isn't listed — there's
nothing to show — but still counts as a Start in the funnel.

## 2026-09-30 — App navigation structure

Workspace pages (Forms, Leads, Templates) share a sidebar shell. Pages
inside a form (Build, Share, Responses, Integrations) share a top bar
with those four tabs and no sidebar, so the builder keeps full width.
Brand colour is a single token set in `globals.css`; published forms
never inherit it (their own theme re-points the tokens).

## 2026-09-30 — Welcome screen is optional and pinned first

The builder refused to delete the welcome screen yet allowed
duplicating it and moving it mid-form. Chosen rule: at most one, always
at index 0 (not movable, not duplicable, nothing moves above it), but
deletable — and re-addable from "Add question", which inserts it at the
top. Enforced in `src/domains/forms/builder.ts` so the UI can't drift.
A form must keep at least one question (schema minimum), so the last
remaining question can't be deleted.

## 2026-09-30 — Webhook loopback only outside production

Loopback webhook URLs (`localhost`, 127/8, `::1`) had been allowed
everywhere "for local development", which in production lets a
creator aim server-side requests at the app host itself. They're now
allowed only when `NODE_ENV !== "production"`; plain `http:` likewise
only for `localhost` in development. Deliveries never follow
redirects, and hostnames are DNS-resolved and rejected if any address
is private. DNS rebinding between check and connect remains possible;
closing it needs connection-level IP pinning — deferred.

## 2026-09-30 — Creator-supplied URLs must be http(s)

Ending redirect, logo and background image URLs were `z.string().url()`,
which accepts `javascript:`/`data:`. Restricted to `http(s)://` in the
schema (the server's authoritative check) rather than relying on React
neutralising `javascript:` hrefs.

## 2026-09-30 — Emailed auth links go through /auth/confirm

All Supabase email links (signup confirmation, password recovery)
redirect to `/auth/confirm?next=…`, a route handler that completes the
PKCE code or token-hash exchange server-side and continues to a
same-origin `next`. Deployments must list `<origin>/auth/confirm` in
Supabase's allowed redirect URLs (README → Deploying).

## 2026-09-29 — forms.slug had to become globally unique, not just per-workspace

Writing the first real E2E test (Playwright, multiple workers running
in parallel — the exact condition that surfaces this) found that
`/f/[slug]` 500'd with `PGRST116: "multiple rows returned"` the moment
two different workspaces each had a form titled "Untitled form" — the
literal default title every new form starts with, so this isn't an
edge case, it's close to the default outcome for two customers who
haven't renamed their first form yet. Root cause: `forms.slug` was
only unique _within_ a workspace (`unique(workspace_id, slug)`), but
`getPublicFormBySlug` — the query backing the public respondent
URL — looks a form up by slug alone, with no workspace in the URL to
disambiguate. Nothing in the URL scheme ever promised global
uniqueness, but the lookup query assumed it.

Fixed by making `forms.slug` globally unique (migration
00000000000012), matching `workspaces.slug`'s own design rather than
inventing a second scheme (e.g. `/f/[workspaceSlug]/[formSlug]`, a
bigger URL/UX change for no real benefit here).
`createFormWithDraft` already retries with a `-1`/`-2`/... suffix on
any "duplicate key" error — that logic was written with same-workspace
collisions in mind, but works identically for cross-workspace ones
once the constraint actually raises that error, so no app-code change
was needed beyond the migration itself (which also normalizes any
pre-existing cross-workspace duplicate slugs before adding the
constraint, so it's safe to run against a database that already has
one). This is the clearest illustration this session produced of why
E2E tests matter as a distinct layer: every integration test uses a
single workspace and would never see this; it only shows up under
real concurrent multi-tenant usage, which is exactly what E2E-with-
parallel-workers exercises and unit/integration tests structurally
cannot.

## 2026-09-29 — Auth-page-redirect middleware needs exact paths, not prefixes

Also found by the first real E2E run: `/signup/check-email` (and
`/forgot-password/check-email`) redirected straight to `/dashboard`
for a just-signed-up user, so the "go check your inbox" instructions
were never seen by the person who most needed them. Root cause:
`updateSession` (`src/lib/supabase/middleware.ts`) redirects an
already-authenticated visitor away from "auth pages" via
`AUTH_PREFIXES.some(p => path.startsWith(p))` — `/signup` as a prefix
also matches `/signup/check-email`. Whether this bites in production
depends on the Supabase project's email-confirmation setting: with
confirmations required (the normal production setting), `signUp()`
returns no session and the bug is dormant; with autoconfirm on (this
local dev environment's default, and possibly some deployments'), a
session exists immediately and the check-email page becomes
unreachable for the exact person it's for. Fixed by matching the four
real auth-entry paths (`/login`, `/signup`, `/forgot-password`,
`/reset-password`) exactly rather than as prefixes, so their own
"check your email" sub-pages are excluded from the redirect-away rule
without needing special-cased exceptions.

## 2026-09-28 — Autosave/complete now filter answers against the real schema, not just Zod's shape check

Adversarial testing (live curl against the running app, part of this
session's security pass) found that `saveResponseAnswers` and
`completeResponse` both wrote whatever `question_id` keys a client
sent straight into the `answers` table, with zero check against the
form's actual published schema. Zod's `z.record(z.string(),
z.unknown())` on the request body validates _shape_ (it's an object of
string keys to arbitrary values) but says nothing about whether those
keys are real — shape validation and schema validation are different
questions, and only the first was being asked. This is a direct
instance of CLAUDE.md rule 1 ("never trust client-supplied ...
schema") — the client fully controls which keys appear in `answers`,
and nothing about that object's shape rules out a forged key.

Impact was contained (garbage keys are invisible to the creator — the
dashboard/CSV export only look up known question ids from the schema,
never iterate the raw `answers` table) but real: unbounded storage
growth tied to the public, rate-limited-but-not-schema-bounded
autosave endpoint (up to 120 requests/10min, each able to define
arbitrarily many distinct garbage keys within the 200KB body cap).

Fixed with one new function, `filterAnswersToKnownQuestions`
(`src/domains/responses/queries.ts`), applied before every write in
both functions — `completeResponse` already had the compiled schema
in scope (no new query), `saveResponseAnswers` needed one extra
indexed lookup (`form_versions` by the response's own
`form_version_id`, already selected for free from the CAS update) to
get it. Chose to silently drop unknown keys rather than reject the
whole request: a legitimate respondent's request always consists
entirely of real keys, so a mix only ever happens from a forged
request, and there's no useful error to surface to an attacker anyway
— silently ignoring is simpler than adding a new "some of your answer
keys were invalid" error path nothing legitimate would ever trigger.

## 2026-09-28 — The builder's editing surface is desktop-oriented by design; respondent/dashboard pages are fully responsive

The spec calls for "responsive design," which could be read as every
screen in the product working at any width. Walking the app at a real
375px viewport this session found and fixed two genuine bugs (a
dashboard header that ran text together illegibly, a builder toolbar
that overlapped its own back button — both above), but it also
surfaced a bigger, more deliberate question: the builder's 3-pane
layout (question list + center canvas + a right settings panel, each
needing real width to be usable — dragging questions, editing option
lists, previewing theme colors) doesn't fit 375px without either
hiding two of the three panes behind navigation or shrinking each pane
to the point of being unusable for actual editing work.

Chose not to redesign it into a mobile-first editing experience.
Every comparable tool (Google Forms, Typeform, Notion, Figma) makes
the identical split: the _creation_ surface is desktop-oriented, while
the _consumption_/_respondent_ surface is mobile-first — because
editing a multi-panel document is fundamentally a different task than
filling one out, and forcing the former into a phone-sized viewport
produces a worse tool without actually serving the "someone fills this
out on their phone" need, which the public runtime already serves
fully (verified separately at 375px, no changes needed). Applied the
same reasoning to every other creator page (dashboard, responses,
integrations, templates), which all needed to and do work at mobile
width, since checking results or connecting a webhook doesn't need
three panes of real estate the way question editing does. The dividing
line is task-shaped, not "creator vs. respondent" — it's specifically
the dense multi-panel editing canvas that's scoped out.

## 2026-09-28 — Every integration test bypassed RLS, which is how a real RLS bug shipped

Found while live-testing the accessibility/mobile-polish pass (not by
code review): a signed-in visitor got a false 404 on every public form
link at `/f/[slug]`. Root cause was `alter policy ... to anon` on the
two SELECT policies backing that route — Postgres RLS applies a policy
only to the exact role(s) it names, so a logged-in session (querying
as `authenticated`, not `anon`) matched nothing and the page correctly
called `notFound()` on a form that very much exists. Fixed in migration
`00000000000011_public_form_read_for_authenticated.sql`
(`to anon, authenticated`).

The more important finding is _why_ this shipped past a test suite
with 100+ integration tests: every single one of them uses the
service-role client, which bypasses RLS entirely by design (it's how
route handlers run privileged work). That's the right client for
testing domain logic, but it means RLS itself — arguably the single
most security-critical layer in this app (see CLAUDE.md rule 4) — had
zero direct test coverage. This is the same root-cause _class_ as this
session's earlier grants bugs (`authenticated`/`service_role` lacking
table grants on new tables): a gap between "the service-role tests
pass" and "a real user's session actually works," caught both times
only by manually driving the app as a real user rather than by the
automated suite. `tests/integration/public-form-access.test.ts` closes
this specific gap by signing in through the anon-key client (the same
one `createServerSupabaseClient()` constructs) and asserting on what a
real, unrelated authenticated user can and can't read — not a general
fix for the class of bug, but a concrete data point future work in
this area should follow: prefer the anon/authenticated client over the
service-role client whenever a test is really asking "does RLS let the
right people in and keep the wrong people out," not "does the domain
function work."

## 2026-09-28 — Google Sheets: built and verified everything except the OAuth client itself

This environment has no real Google Cloud project, so the actual
`accounts.google.com` consent flow and the real `sheets.googleapis.com`
API can't be exercised end-to-end here — the spec's "don't ship
unverified code" bar could have meant leaving all of Sheets undone
until deploy time. Rejected that as too conservative: everything on
this app's side of the OAuth boundary — token encryption, the
refresh/expiry logic, the sync-enqueue/dispatch/backoff engine, the
connect/disconnect UI, and both OAuth routes — is ordinary code this
environment absolutely can build and verify, and is exactly the part
most likely to have real bugs (token expiry math, encryption
round-tripping, retry scheduling). So `oauth.ts`'s
`exchangeCodeForTokens`/`refreshAccessToken` and `append.ts`'s
`appendRowToSheet` all take an optional endpoint/base-URL override,
letting `tests/integration/sheets.test.ts` spin up a tiny local
`node:http` server that stands in for both of Google's endpoints —
the same "real local receiver, not a mock" rigor the webhooks
milestone used, extended to a domain where the real counterpart isn't
reachable at all. That test proves a genuine token-refresh-then-append
cycle, not just that the code compiles.

The one thing that _can't_ be faked is Google's own `accounts.google.com`
actually accepting a client id — so as a one-time manual check (not
part of the automated suite, since it needs credentials this repo
doesn't have and shouldn't), `GOOGLE_OAUTH_CLIENT_ID`/`_SECRET` were
set to placeholder values and the "Connect Google Sheets" button was
clicked in a real browser. It correctly reached the real Google
endpoint with the right scope/state/params and failed only with
`Error 401: invalid_client` — confirming the code is right up to
exactly the boundary that requires a real registered OAuth client,
which is documented in PROJECT_STATUS.md as the one remaining
deploy-time step, not a code gap.

Token encryption reuses AES-256-GCM keyed off `APP_SECRET` (already
this app's one server-only secret) rather than introducing a second
secret to manage. The sync retry/backoff engine
(`dispatchDueSheetsSyncs`) deliberately imports
`nextBackoffDelayMs`/`isExhausted` from `@/domains/webhooks/backoff`
instead of re-implementing the same bounded schedule a second time —
it's generic over "attempt count → delay," not actually
webhook-specific, and Sheets syncs should back off exactly the same
way webhook deliveries do.

## 2026-09-28 — Templates are seeded via a script that reuses the builder's own schema helpers, not hand-written JSON

A template is just a `FormSchemaV1` sitting in the `templates` table,
and the tempting shortcut was to hand-write 24 JSON blobs directly in
a SQL migration. Rejected that: hand-written JSON has no type checking
and no relationship to the real validation pipeline, so a typo in a
settings field (e.g. `rating.scale` outside the `5 | 10` union) would
only surface the first time a creator tried to load that template in
the builder — exactly the kind of "shipped unverified" the spec's
quality bar rules out. Instead `scripts/seed-templates.ts` builds each
template with the same `createQuestion`/`createOption`/`createEnding`
helpers `src/domains/forms/builder.ts` already exports for the builder
UI itself, then runs every one through the real
`parseFormSchema`/`validateSemantics` pipeline before writing anything
— a broken template fails the seed script, not a creator's first
click. `getTemplateById` re-parses on every read for the same reason
(belt-and-braces against a template ever being hand-edited directly in
the DB into something invalid).

The seed script is idempotent (upserts by title) and lives outside the
migrations directory on purpose: template _content_ (copy, question
choices) is product decisions that will keep changing, unlike schema
_structure_, which migrations own. Re-running the script after editing
a template in the script is the intended workflow, not a one-time
bootstrap.

## 2026-09-28 — Analytics events fire server-side, never from client JS

`form_viewed`/`form_started`/`form_submitted` could have been tracked
with `posthog-js` in the browser, but that means the funnel is only as
reliable as whichever respondents have JS enabled and no ad/tracker
blocker — exactly the population most likely to differ systematically
from the rest, which would make `computeCompletionRate` quietly wrong
in a way nobody could detect from the number alone. Instead all three
events fire from server code that was already going to run regardless
of client JS: `form_viewed` from `/f/[slug]`'s server component
(reached on every request, full stop), `form_started` from
`/api/responses/start` (a response row is never created any other
way), `form_submitted` from `/api/responses/[id]/complete` (same
`after()` callback as the existing notification/webhook work). This
also means `computeFunnelSummary`'s three counts are always internally
consistent with each other and with the response rows themselves,
since they're derived from the same server-side lifecycle instead of
two independently-flaky signals (client beacon vs. server DB write)
that could drift apart under packet loss, a slow client, or a
respondent closing the tab early.

One consequence: `recordAnalyticsEvent` (the Postgres write — the
dashboard's source of truth) deliberately has no `"server-only"`
import, unlike the rest of this codebase's side-effect modules
(`notifications/send.ts`, `lib/analytics/posthog-server.ts`), because
`"server-only"`'s marker throws on _any_ import outside Next's
`react-server` bundler condition — including a plain Vitest run — so a
file that needs one would be unable to be integration-tested directly
the way `webhooks/queries.ts` and `responses/queries.ts` already are.
PostHog capture stays in its own `"server-only"`-marked, deliberately
untested wrapper (`captureServerEvent`), called as a second, separate
step at each of the three call sites rather than folded into
`recordAnalyticsEvent` itself.

## 2026-09-28 — Webhook retry sweep needs an external scheduler

There's no long-running worker process in this deployment model (a
modular monolith on Next.js route handlers), so "bounded exponential
retry" for webhook deliveries can't be a setInterval-style background
loop. Split it in two: the first attempt happens immediately, inline
in the `/complete` request's `after()` callback (covers the common
case — most endpoints are just up); a separate
`POST /api/cron/webhooks/dispatch`, protected by a `CRON_SECRET`
bearer token (never a user session — it fans out real HTTP requests to
creator-configured URLs, so an anonymous trigger would be a real abuse
vector), picks up anything still due later. This requires an external
scheduler (Vercel Cron, `pg_cron`, or any `curl`-on-a-timer) to be
configured at deploy time — documented in the route's own comment and
here rather than assumed. Verified locally by hand: pointed an
endpoint at a genuinely unreachable port, confirmed the first attempt
failed and was recorded with `next_attempt_at` ~1 minute out, forced
it due, and confirmed a direct call to the cron endpoint picked it up
and incremented the attempt count — the sweep does what it's supposed
to, independent of whatever ends up triggering it in production.

## 2026-09-28 — Notifications: owner-only, opt-out, `after()` not fire-and-forget

Three narrower-than-spec choices for Phase 1 email notifications:
owner-only (not every workspace member — simplest useful default,
revisit if multi-member workspaces become real); opt-out via
`notification_settings` (no row = enabled) rather than opt-in, since a
creator who just published a form almost certainly wants to know when
it gets filled out; and the send is scheduled with Next.js's `after()`
rather than a bare unawaited promise. The latter isn't stylistic — a
plain `void someAsyncCall()` in a route handler can be killed by the
serverless runtime the instant the response is flushed, silently
dropping the notification. `after()` is the documented way to keep the
function alive for exactly this "do it after responding" case. Either
way, a notification failure is swallowed internally
(`notifyFormOwnerOfCompletedResponse` never throws) — it must not be
able to affect the respondent-facing result, matching how every other
integration is treated (ARCHITECTURE.md).

## 2026-09-28 — CSV export column set comes from the latest form_version

`buildResponsesCsv` needs one stable set of columns across potentially
many responses that were each submitted against a different historical
`form_version` (a form can be edited and republished many times).
Chose the most-recently-created version's questions as the reference
column set — the closest available proxy for "current" — while still
resolving each response's own cells against _that response's own_
schema (matched by stable question id), so option labels stay correct
even if a question's options changed after that response was
submitted, and a question added later is simply blank for older
responses rather than misattributed to the wrong one.

## 2026-09-28 — `service_role` also needs explicit grants

Same root cause as the `authenticated`/`anon` grants bug from an
earlier milestone, discovered the same way (live testing, not
inspection): this Supabase version doesn't auto-grant table privileges
to _any_ Data API role, including `service_role`. The public response
API route handlers use the service-role admin client precisely because
respondents never hold a session — but bypassing RLS (what
`service_role` does) turned out to be a separate mechanism from having
the underlying SQL privilege at all, and without it every admin-client
query failed with "permission denied for table X". Migration 10 grants
`service_role` full privileges on all current tables/sequences/
functions, plus `alter default privileges` so the same bug can't recur
silently when future migrations add tables.

## 2026-09-28 — Resume doesn't restore Back-navigation history

`PublicFormRuntime` persists `answers` and the current `lastQuestionId`
to localStorage so a refresh resumes at the right question, but not
the in-memory `history` stack `FormRuntime` uses for its Back button
(that would require `FormRuntime` to report history changes through a
new callback too, for a small UX benefit). Accepted as a Phase 1 gap:
after a resume, Back is unavailable until the respondent navigates
forward again in that session. Correctness (resuming at the right
question, with the right answers, not double-submitting) is unaffected
— this is purely a "how far back can you undo" limitation.

## 2026-09-28 — Builder route moved to its own route group

`/forms/[id]` (the builder) started as a child of the `(dashboard)`
route group, so it inherited the dashboard's header/nav layout. The
builder needs a full-screen, chrome-less layout (its own top bar with
save status, question list sidebar, etc.), which a nested layout
cannot opt out of in the App Router — a child route always wraps
inside every ancestor layout. Moved the route to its own `(builder)`
route group, a sibling of `(dashboard)`. Route groups don't affect the
URL (`/forms/[id]` is unchanged), and the proxy's protected-route
matching is path-based (`/forms`, `/dashboard` prefixes), so this was
a pure file-organization change with no behavioral impact on auth or
routing — confirmed by re-running the full build and the live browser
test after the move.

## 2026-09-28 — Row-action buttons must stay in the tab order

The builder's question-list row actions (move up/down, duplicate,
delete) were built with Tailwind's common `hidden group-hover:flex`
pattern to only show them on hover. Testing the actual keyboard path
(not just visually checking hover) showed this was a real
accessibility bug, not just a style choice: `display: none` removes an
element from the tab order entirely, so a keyboard-only user could
never reach these controls at all — including the reorder buttons that
are supposed to be **the** keyboard alternative to drag-and-drop
required by the spec. An element that's `hidden` can't receive focus,
so a `has-[:focus-visible]:flex` fallback intended to reveal it on
focus never fires either (nothing can focus it to trigger that
selector). Fixed by keeping the buttons always in the DOM/tab order
and toggling `opacity-0` → `opacity-100` on hover _or_ focus-within
instead of `display`. Verified via `read_page` (which lists the full
accessibility tree regardless of visual state) that all row-action
buttons are present with correct labels, and via a live click on a
ref-addressed button that reordering actually works.

## 2026-09-27 — `proxy.ts` instead of `middleware.ts`

Next 16 deprecated the `middleware.ts` file convention in favor of
`proxy.ts` (same behavior, renamed export: `proxy` instead of
`middleware`). Followed the framework's own migration guidance rather
than keeping the deprecated name, since this is a from-scratch project
with no reason to carry deprecated conventions forward.

## 2026-09-27 — Explicit Data-API grants required (RLS alone is not enough)

This Supabase version does not auto-expose newly created tables to the
`anon`/`authenticated` Postgres roles by default (see the
`auto_expose_new_tables` note in `supabase/config.toml` — this is the
new default across Supabase, not a local-only quirk). RLS policies
only take effect once the calling role already has the underlying SQL
`GRANT`; without it, every query fails with `42501 permission denied
for table X`, which looks like an RLS failure but isn't one. Added
migration `00000000000007_grants.sql` with explicit `GRANT`s that
mirror exactly what each table's RLS policies already allow — this is
not a widening of access, just making the schema reachable at all.
Discovered by testing the real signup → workspace-creation flow live
against local Postgres, not by inspection.

## 2026-09-27 — `workspaces` SELECT policy allows the owner directly

Postgres requires the row(s) produced by `INSERT ... RETURNING` to
also satisfy the table's SELECT RLS policies — not just the INSERT
`WITH CHECK`. The `create_workspace_with_owner` RPC inserts the
workspace and returns it (`returning * into new_workspace`) _before_
inserting the corresponding `workspace_members` owner row in the same
function, so at the moment of the RETURNING check,
`is_workspace_member(id)` was still false and the whole insert failed
with a generic "new row violates row-level security policy" error.
Fixed by widening the `workspaces` SELECT policy to `owner_id =
auth.uid() OR is_workspace_member(id)` (migration 1) — the owner
should always be able to see their own workspace regardless of the
membership row's existence, so this isn't a security loosening, just
closing a real temporal gap. Confirmed via a minimal `psql` repro
(`set role authenticated; set request.jwt.claims = '...'; insert ...
returning *;`) before and after the fix, and via a live browser
end-to-end test. Worth remembering for any future `insert ...
returning` RPC that runs before its own supporting rows exist.

## 2026-09-27 — Next.js version

Scaffolded with whatever `create-next-app@latest` resolved to (Next
16.3.6 at bootstrap time) rather than pinning to an older LTS. Reason:
spec says "modern Next.js App Router"; no requirement to pin. Risk:
less training-data familiarity with 16-specific API changes — mitigated
by checking `node_modules/next/dist/docs` for the exact installed
version instead of relying on memory, and preferring well-established
App Router patterns (server components, route handlers, server
actions) that have been stable across 14/15/16.

## 2026-09-27 — shadcn `<Form>` wrapper unavailable

The current shadcn CLI (Radix base, Nova preset) does not ship a
`form.tsx` registry item for the Radix base library. Forms are built
directly with `react-hook-form` + `@hookform/resolvers/zod`, using the
plain `Label`/`Input`/etc. primitives, instead of the classic shadcn
`<Form>`/`<FormField>` wrapper. No product behavior is affected; this
is purely a component-composition detail.

## 2026-09-27 — Package name

npm rejects capitalized/space-containing package names, and the
working directory is `Form Builder Saas claude`. The Next.js app is
scaffolded with `package.json` name `formcraft` (also used as the
working product name in docs/UI) while the directory itself is left
unchanged. No functional impact — the directory name is never read by
the app.

## 2026-10-05 — Lead capture asks one detail per screen

A `contact_info` question with several fields is shown to respondents
one field at a time (name, then email, then phone…), Typeform-style,
instead of all fields on one slide. It stays **one question** with one
answer record: the schema, leads, CRM sync, exports, logic and
recall are unchanged, and nothing needs migrating. Only the runtime
presents it in steps — each is checked as the respondent goes
(`validateContactField`), Back steps through the details before leaving
the question, the progress bar advances per detail, and the whole block
is still validated by `validateAnswer` on the last detail and again on
the server. The builder canvas still draws the fields together as a
preview. Not a per-form setting: asking one at a time is the single
behaviour, which keeps the settings panel small.

## 2026-10-07 — Server region next to the database; fewer round trips per page

Production pages were slow because the functions ran in Vercel's default
region (Washington, `iad1`) while the Supabase project is in Singapore:
every auth check and query crossed the Pacific, several times per page,
one after another. `vercel.json` now pins functions to `sin1`. **If the
database ever moves, change `regions` to match** — this matters more
than anything in the code.

Also trimmed what each page asks for:

- The proxy no longer calls `auth.getUser()` on protected pages. It uses
  `auth.getClaims()`, which verifies the session token's signature
  locally when the project signs with asymmetric keys (and asks Supabase
  when it can't). The proxy's redirect was already only a convenience;
  the authorization boundary is unchanged — `requireUser()` still asks
  Supabase on every page and action, and RLS checks every query. The
  sign-in pages keep `getUser()`: a token that still verifies after its
  session was revoked would otherwise bounce between `/login` and
  `/dashboard` until it expired.
- `getCurrentWorkspace` passes the id `requireUser()` just verified to
  `listWorkspacesForCurrentUser` instead of asking Supabase a second
  time. The parameter is for server-verified ids only.
- The sidebar overview fetches each version's theme (`schema->theme`)
  rather than whole schemas, and its queries run together. The builder
  loads a form and its draft in one request, once per render; the
  dashboard's lists load together.

## 2026-10-24 — QA retest fixes (FC-01…FC-21)

From the QA handover of 23 Oct 2026. The choices that change behaviour:

- **Views are sent by the page** (`/api/responses/view`, a beacon once
  the form has loaded), not recorded when the server renders it — a
  render isn't always a view. **Everyone counts, the form's own
  creators included**: they were excluded from views but not from
  starts, which is how Starts reached 350% of Views when QA tested
  signed in. Bots are still skipped; the form must be live.
- **Answers are saved on every step**, not only after the 600 ms pause,
  and anything unsaved is sent with a `keepalive` request when the page
  is hidden or closed. The exit save bypasses the one-at-a-time queue
  on purpose (an in-flight save may be cut off) and claims a newer
  revision, so whichever arrives second is the stale one. Leaving
  within the first round trip of the very first answer can still lose
  it: there's no response id yet to save against.
- **Features that need server setup are hidden until it exists** —
  email notifications and confirmation emails (`RESEND_API_KEY`), Google
  Sheets (`GOOGLE_OAUTH_*`), AI (`ANTHROPIC_API_KEY`: form generation,
  insights, copilot, follow-up toggle, AI credits meter). Without
  Sheets, the last "Getting started" step is "Get your first response".
- **Responses table shows every question** (it scrolls sideways); no
  pinned column, because a sticky cell would trap the link that makes
  each row clickable. Endings render recall for that response (table,
  detail, CSV); the Summary aggregates many people, so it names tokens
  (`[score]`). CSV gets one column per result variable and a UTF-8 BOM
  (download routes only; `toCsv` output is unchanged).
- **Builder deletes are undone, not confirmed**: an Undo toast for 8 s
  restores the exact earlier schema — unless the form has been edited
  since, in which case it says so rather than dropping the newer edit.
  Unpublish (dashboard and builder) asks first.
- **A never-published form's link follows its name** when the link is
  still the one made from the old name; a chosen link, or one that has
  been live, never changes.
- **Publish button**: "Publish" / "Publish changes" / disabled
  "Published" — never "Republish". Edits still saving count as changes.
- **NPS template** is now a logic template: a follow-up and an ending
  per group, and an `nps_group` result. Hosted projects need
  `npm run db:seed-templates` run against them to get it.

## 2026-10-24 — QA enhancements: search, Excel export, drop-off chart

- **Search (EN-01)** matches any answer's text, case-insensitively,
  against `answers.search_text` (a generated, lower-cased copy of the
  JSON value, trigram-indexed). It finds what people typed, contact
  details, numbers and dates; choices are stored as option ids, so
  they're filtered with "Filter by answer", not searched. LIKE
  wildcards are matched literally. The search narrows the table, the
  Summary and both exports, like every other filter on the page.
- **Excel (EN-02)** is the same table as the CSV (`buildResponsesTable`
  / `buildLeadsTable`), written by a small built-in .xlsx writer rather
  than a spreadsheet library: one sheet, bold frozen header, text as
  inline strings (never evaluated, so no formula injection), numbers
  as numbers. Served from the existing export URLs with
  `?format=xlsx`, so access checks stay in one place.
- **Drop-off (EN-03)** in Summary: of everyone who started (in the
  chosen period; the other filters describe completed responses, so
  they don't apply), how many reached each question and how many
  stopped on it. A response that didn't finish stopped on the question
  it was last on, so anyone still answering is counted there too; the
  card says so. Counts follow the current question order — a question
  logic skipped for someone still counts them as having passed it.
  Aggregated in SQL (`response_reach`, migration 43). The existing
  "Where people drop off" card on unfinished responses is unchanged
  (abandoned sessions only).
- `database.types.ts` gained these two entries by hand: the newer
  Supabase CLI (2.122, needed after a macOS update broke 2.107)
  generates stricter types that break 56 unrelated call sites.
  Regenerate fully, and fix those, as its own change.

## 2026-10-26 — Security headers after the ZAP scan

The OWASP ZAP baseline scan (no High findings) flagged the missing
Content-Security-Policy and a few headers. What changed:

- **A real CSP on every page**, built per request in `src/proxy.ts`
  (`src/lib/http/csp.ts`): scripts only with that response's nonce, or
  loaded by one ('strict-dynamic' — needed for tag managers); no eval;
  `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`;
  images, fonts and connections limited to this site and the Supabase
  project. Published forms add the analytics-pixel hosts and
  `frame-ancestors *` (they're made to be embedded); everything else is
  `frame-ancestors 'none'`. API responses get `default-src 'none'`.
  `upgrade-insecure-requests` only over HTTPS.
- **Every page now renders per request** (the root layout reads the
  nonce), because a nonce can't be baked into a prerendered page. The
  marketing and sign-in pages were the only static ones.
- **zod runs jitless in the browser** (`src/instrumentation-client.ts`):
  its probe for `new Function` is reported as a CSP violation even
  though the error is caught.
- **Images only from the Supabase project.** The builder only ever
  uploads there; a form given an outside image URL through the API
  would now show no image.
- `X-Content-Type-Options: nosniff`, `Referrer-Policy`,
  `Permissions-Policy` everywhere; `X-Powered-By` removed.

Accepted, with reasons:

- **`style-src 'unsafe-inline'`**: React's `style` attributes (theme
  colours, progress bars) can't carry a nonce. Injected CSS can't run
  script, which is what the policy guards.
- **`frame-ancestors *` on /f/**: embedding forms on any site is the
  feature.
- **"Absence of anti-CSRF tokens" on /signup**: a false positive. Server
  actions accept only POST, and Next.js rejects one whose Origin doesn't
  match the host; auth cookies are SameSite=Lax; `form-action 'self'`.
- **`Access-Control-Allow-Origin: *` on a font in /\_next/static**:
  public build files, nothing private (Vercel's default).
- Informational: the login form being found, cache headers on public
  pages, "suspicious comments" (words in minified code), user-agent
  fuzzing — nothing to change.

## 2026-10-27 — Security checklist (behind login, server side)

Worked through the 26 Oct checklist against the code and a local stack.
Fixed:

- **Webhook signing secrets were readable by every member** (row-level
  security limits rows, not columns): a viewer could fetch one through
  the API and forge deliveries. Column privileges now keep
  `webhook_endpoints.signing_secret` and `sheets_connections.
encrypted_tokens` server-only (migration 44). The test-send action
  checks access with the session, then reads the secret as the server.
- **Password change**: the current password was an optional argument,
  so calling the server action directly skipped it. It's required now
  (unless the account has no password, e.g. single sign-on) and
  checking it is rate-limited (5 per 15 minutes).
- **SSRF, DNS rebinding**: outbound calls to creator URLs (webhooks,
  data lookups) go through `safeFetch`, which checks the address it is
  connecting to inside the connection, so a name that changes after the
  save-time check still can't reach an internal address. Production
  allows only ports 80/443. Redirects are never followed.
- **Webhook signatures** now cover a timestamp (`t=…,v1=HMAC(t.body)`,
  Stripe-style) so a captured delivery can't be replayed; receivers
  reject anything over five minutes old. Changed format (no consumers
  yet). Secrets can be rotated (Integrations → ↻).
- **Public theme storage** takes only PNG/JPEG/WebP/GIF/WOFF2 up to
  5 MB (bucket rule, not just the file picker); SVG logos are no longer
  offered, since an SVG opened directly can run script. Respondent
  uploads: the bucket also refuses anything but the sniffed types.
- **Respondent files** open as downloads (signed URL with
  `Content-Disposition: attachment`).
- **Google Sheets**: PKCE on the connect flow (verifier derived from
  the flow's httpOnly state cookie); disconnecting revokes the token
  with Google.
- Session cookies are `Secure` whenever the app URL is HTTPS; every API
  response is `Cache-Control: private, no-store`; Next.js 16.4.3 and
  `npm audit fix` (0 known vulnerabilities).

Accepted / not done, with reasons:

- **Session cookies aren't HttpOnly**: the browser Supabase client
  (password reset, 2FA setup, image upload) reads the session. The CSP
  is what keeps foreign script away from it.
- **Sign-up says when an email already has an account** while email
  confirmation is off; Supabase hides it once confirmation is on.
  Sign-up is rate-limited (10/hour per address).
- **Sheets scope stays `spreadsheets`**: `drive.file` would need the
  app to create the sheet (or a Google Picker) instead of the creator
  pasting an id. Worth doing before Sheets is switched on in production.
- **Bot protection** is the honeypot plus rate limits; no CAPTCHA
  (Turnstile) yet.
- Response quotas are soft by design (see Plans).

## 2026-11-07 — Features that aren't switched on yet say so, kindly

Before, a feature that needs server setup (email, AI, Google Sheets,
Google Calendar, business apps, CAPTCHA, automatic custom domains) was
either hidden or explained with a missing-key message naming an
environment variable. Creators couldn't tell a missing feature from a
missing plan, and some notes leaked `RESEND_API_KEY`-style names.

- One shared note, `NotSetUpYet` (`src/components/not-set-up-yet.tsx`),
  with copy in `src/lib/not-set-up.ts`: "<Feature> is almost here", a
  line saying there's nothing for them to do, and what still works
  meanwhile. Toasts and action errors use `notSetUpMessage()`.
- Sections stay in place with the note instead of settings (FC-03 /
  FC-04 now show the note rather than hiding the section). Settings
  aren't shown half-working: you can't save a Sheets or email setup
  that can't run.
- "Edit with AI" stays visible and explains itself when AI is off;
  smaller inline AI helpers in the builder stay hidden.
- A unit test fails if customer-facing code names an environment
  variable.

## 2026-11-07 — Second ZAP scan: an open redirect through `?next=`

The scan of the live site (no High or Low findings) raised the same
three Medium alerts as 2026-10-26, still accepted for the reasons there:
`style-src 'unsafe-inline'`, `Access-Control-Allow-Origin: *` on
public `/_next/static` files, and "no anti-CSRF token" on /login
(server actions check Origin; cookies are SameSite=Lax).

Its new informational alert, `?next=` echoed into the login form, was
safe to echo (React escapes it) but led to a real bug: `safeNextPath`
checked the text, not what a browser makes of it. Browsers drop tabs
and newlines and read `\` as `/`, so `/login?next=/%09/evil.com` sent
a user to evil.com right after signing in. `safeNextPath` now resolves
the value as a URL against a stand-in origin, refuses anything that
leaves it or normalises to `//…`, and returns the normalised path. It
guards every `next` (login, sign-up, SSO, 2FA, /auth/confirm).
Confirmed in the browser before and after the fix; unit tests cover
the tricks.

## 2026-11-11 — QA run 4 (FC4-01…FC4-30)

What changed, and why where it isn't obvious:

- **Quiz answers stay on the server (FC4-02).** The public page gets the
  form through `respondentSchema()`: no `correct` flags (kept only for
  adaptive pools, which choose the next question from them) and no
  option points unless a score is used mid-form (a question rule, a show
  condition or check, or a question's wording). `/complete` returns the
  final variables, so an ending's `{{score}}` still reads right. A form
  that branches on a running score still ships its points: hiding those
  would need the server to choose each next question.
- **Password unlock (FC4-01)** was working as designed: the server
  refuses start/complete without the unlock cookie; QA's browser had
  unlocked earlier. The unlock is now a session cookie (gone when the
  browser closes) and lasts at most 2 hours, down from 12.
- **Per-visitor limits (FC4-03).** Rate limits existed (120 per address
  per form per 10 min: shared addresses at schools and offices). Added:
  10 starts per visitor per form per 10 min, and one view per visitor
  per form per 30 min (views were counted per page load).
- **A completed response refuses a different submission (FC4-04)** with
  409 `already_submitted`; the same key still replays 200. Completion
  was already one-way and side effects already fired once; the "extra"
  rows QA saw were separate test responses.
- **Rules on skipped questions (FC4-07).** A question left out of a
  random pool (or hidden) still runs its "after this question" rules'
  navigation where it would have been. Only navigation: its variable
  actions don't run, so every replay of the path agrees on scores.
- **Unfinished settings save as drafts (FC4-09).** `booking_without_type`
  only blocks publishing (`PUBLISH_ONLY_CODES` in validate.ts).
- **CSV (FC4-10, 11, 17).** A leading `+` is always escaped (phones);
  questions deleted since keep a "(deleted)" column; files and
  signatures get a "(link)" column to `/api/uploads/<id>`, which opens
  for a signed-in teammate (RLS decides) via a 5-minute signed URL. The
  Sheets sync keeps its old columns.
- **Products without payment (FC4-08):** the builder and the respondent
  are told nothing is charged.
- **Not done:** phone numbers aren't converted to E.164 (needs a phone
  library and a default country per field); no per-response write
  secret (FC4-14: ids are random UUIDs); no builder-wide undo/redo
  (FC4-22, a feature); final submit time (FC4-28) not profiled.

## 2026-11-12 — QA run 5 (FC5-01…FC5-18, run 4 leftovers)

- **Response write secret (FC4-14).** `/start` sets `fc_rt`, an httpOnly
  cookie scoped to `/api/responses/<id>` holding an HMAC of the id
  (`signingKey("response-write")`). Answers, complete, uploads, lookup,
  follow-up and resume-link refuse a request without it (403
  `forbidden`). A resume link opened elsewhere gets it from the page and
  sets it via `/claim`. Responses that existed before migration 60 have
  `write_protected = false` and don't need it. Payment links stay
  shareable (pay later) and don't check it.
- **Limits (FC4-03).** Start: 20 per address per form per minute plus
  120 per 10 min; the browser waits and retries on 429, so a class on
  one address is slowed, not refused. Views: 20 per address per minute;
  only for a live, unlocked form (FC5-03); one per visitor per 30 min,
  the address and browser standing in for a visitor without the cookie.
  Unlock: 5 tries per address per form per 10 min; 404 for a form that
  isn't live, 400 `no_password` when there's none (FC5-04: whether a
  form has a password is no secret, its page shows the screen).
- **After submit (FC5-01):** `/answers` answers 409 `already_submitted`.
- **Invisible text (FC5-02):** required and length checks ignore Unicode
  Cf characters (zero-width space, ZWJ, BOM…) and surrounding spaces.
- **Long answers (FC5-05):** 10,000 characters unless the creator sets a
  limit, enforced in the browser and on the server.
- **End-of-form rules (FC5-06)** aren't sent to the browser; the server
  chooses the ending and returns the final scores.
- **CSV phones (FC5-12):** a value of only digits, spaces, brackets, dots
  and dashes after an optional sign can't run in a spreadsheet, so it
  isn't apostrophe-prefixed (this reverses part of FC4-10's change).
- **Phones (FC4-19):** stored as E.164 when they can be read (their own
  `+code`, or the question's default country), otherwise as typed.
- **Welcome title vs form name (FC5-17, FC5-11):** separate. Only a form
  still called "Untitled form" is named by typing its welcome title. So
  a renamed copy keeps its own welcome title until it's edited.
- **Enter on an option (FC4-20, FC5-10)** presses it, like Space; it no
  longer also moves on (which skipped a question and showed "required").
- **Undo/redo (FC4-22)** for every edit: history of the form's states,
  quick bursts merged; buttons by the save status, Ctrl/Cmd+Z and
  Ctrl/Cmd+Shift+Z or Ctrl+Y outside text fields.
- Also: file uploads and signatures hold "OK" until saved; question
  numbers follow the respondent's path; Page break is offered only in
  the classic layout; a starter helper text goes when the type changes;
  a slow save says "Still saving…" after 15 s; a progress bar switch in
  Design.
- **Not changed:** new forms still open with the short starter (FC4-26;
  opinion scale 0–10 kept); Enter in a contact block moves to the next
  detail (FC5-14, by design); owner emails need `RESEND_API_KEY` on the
  server (FC5-13); the slow booking submit (FC5-09) and the 2.5 s submit
  (FC4-28) weren't reproduced or profiled.

## 2026-11-12 — QA run 6: limits a changing address can't avoid

- **Why run 5's limits did nothing live (FC4-03).** They were per
  address. QA's tool sent every request from a different address (a
  relay: 104.28.x.x), so no address ever filled its budget; locally all
  requests come from one address, so every test passed. Now also:
  callers without the visitor cookie a real page load always gets share
  one budget per form (starts and views: 20 a minute); browsers with it
  have 10 starts per visitor per form per 10 minutes (kiosks exempt);
  wrong passwords are counted per form from anywhere (20 per 10
  minutes; right ones don't count, so a class entering it together is
  never locked out). A test sends each request from a new address.
- **Long answers (FC5-05):** saving and submitting accept up to 1 MB, so
  an over-long answer reaches validation and is named on its question
  ("Enter at most 10,000 characters").
- **Copies (FC5-11):** renaming a copy (builder or dashboard) also renames
  its welcome title while that still shows the original form's name.
  Copies renamed before this keep their old welcome title until edited.
- **Helper text (FC5-16)** is cleared when a question changes to another
  kind of field, kept between close kinds (single ↔ multiple choice).
- **Phones (FC4-19):** without a default country on the question, the
  respondent's own country (from the host) is used. Numbers that aren't
  real anywhere ("(555) 010-6666") stay as typed.
- **Blank form (FC4-26)** next to "Start from scratch": only a welcome
  screen. Opinion scale stays 0–10.
- **Not changed:** submit time (FC4-28) is one request; the rest is
  distance (India ↔ Sydney) and the free plan's cold starts. Enter in a
  contact block moving to the next detail (FC5-14) is by design.

## 2026-11-13 — QA run 7: phones never guessed, leaner submit, blank New form

- **Phones (FC4-19), reversing run 6.** Reading a number in the
  respondent's own country was wrong for global forms: QA, in India,
  typed "(555) 010-7777" and got +91…. Now a number becomes "+…" only
  when that's certain: the respondent typed a "+country" code, or the
  creator set the question's default country (its hint says so). Full
  phone metadata, not the length-only "min" set, so a number of the right
  length that isn't real there isn't converted.
- **Long answers (FC5-05):** the builder shows the 10,000-character
  default as the Max length placeholder and hint.
- **Submit time (FC4-28):** the server's own work was ~50 ms locally, but
  ~18 database round trips ran one after another before replying. Now
  independent ones run together, and booking, order and payment lookups
  are skipped on forms without them (about 12 for a simple form). A
  `Server-Timing` header reports the server's time, so network distance
  (India ↔ Sydney) and cold starts can be told apart from it.
- **New form (FC4-26)** creates a blank form (only a welcome screen).
  "Start from scratch" on the templates page keeps the short starter.
  The opinion scale stays 0–10 (Typeform's default).

## 2026-11-13 — QA run 8: builder labels, opinion scale confirmed

- **Builder labels (FC5-05):** every builder setting's label and hint are
  now tied to its field, so "Max length" (placeholder 10,000) can be found
  by its name, by screen readers and test tools alike.
- **Opinion scale stays 0–10**, confirmed by the product owner: it's the
  NPS scale and Typeform's default. Creators can set 1–5 per question.

## 2026-11-13 — CI: database types regenerated, never hand-edited

- **Why CI was red:** `database.types.ts` had been edited by hand (null
  arguments, narrowed status values) and CI's Supabase CLI (2.107.0) was
  older than the one used locally (2.122.0). The "types are up to date"
  step failed on every push, so integration and browser tests never ran
  on GitHub.
- **Now:** CI's CLI is pinned to 2.122.0, the local version. The file is
  the generator's output, untouched. Where the code needs more than the
  generator knows, it says so at the call site: `SQL_NULL`
  (`src/lib/supabase/sql-null.ts`) for a NULL function argument, and a
  cast where a text column only holds a few known values.
- **`NonNullable<Json>` → `Json`** in `npm run db:types`: the newer
  generator marks NOT NULL json columns that way, which broke ~90 call
  sites for no gain (the database refuses a NULL there anyway).

## 2026-11-13 — Table permissions stated in full (migration 61)

- **Found by CI's first real run:** four permission tests passed locally
  and failed on GitHub. A database built fresh from the migrations gave
  `anon` and `authenticated` ALL privileges on every table; the local one
  gave them nothing by default. The migrations only ever added grants and
  assumed the strict default, which depends on the Supabase CLI version
  and project settings.
- **Effect where the default is open:** column-level limits don't hold
  (a lookup's encrypted header, a webhook's secret, an SSO provider id),
  and row-level security is the only guard on every table.
- **Migration 61** takes everything from the two public roles, then
  grants back exactly what the local database had (generated from it, not
  retyped): 47 table grants, 7 column grants, 24 function grants. Default
  privileges are revoked too, so a new table starts closed everywhere.
  Leftover TRUNCATE / REFERENCES / TRIGGER / MAINTAIN go as well.
- **Checked:** applied to the local database and to a second one built
  from scratch; their permissions are then identical, entry for entry,
  and who can call each function is unchanged. All integration tests pass
  on both.
- **Production is not changed by this commit.** Its permissions must be
  checked, then the migration applied, by someone with owner access.

## 2026-11-15 — Features 49–68: the 13 "Build Now" items

Built: 49, 50, 51, 52, 53, 54, 56, 58, 60, 61, 62, 63, 65. Not started (Build
Later, as decided): 55, 57, 59, 64, 66, 67, 68.

- **F-54 hidden-field logic already existed** (conditions, scores and the
  preview's simulated values). The gap found: a payment worked out from a
  score could be moved by a value in the form's link. A payment's amount
  now reads hidden fields at their defaults only; link values never set a
  price or open anything (passwords, limits and access don't read them).
- **F-51 progress:** the bar already existed. New: optional words beside it
  (percentage, "Question 3 of 8", "5 questions left"), counted along the
  path the logic predicts from the answers so far, so a skipped branch
  doesn't leave it stuck. It's an estimate: a later answer can lengthen
  the path. Never over 100%. Classic layouts count pages.
- **F-63 auto-advance:** on by default as before; a form-level switch, and
  a per-question override. Only single-choice types ever move on by
  themselves; never the last step, never an invalid answer.
- **F-58 date range:** answer `{ start, end, days }`, plain calendar days
  (no time zone), `days` recounted by the server. Counted as days (both
  ends) or nights. Limits: earliest/latest date, shortest/longest,
  blocked weekdays and dates. Exports: three columns. Rules can use the
  start, the end or the length.
- **F-62 consent page:** a notice with light formatting (never HTML), a
  box to tick (required when the question is) and an optional opt-in that
  is never required. The server stamps the notice's version (a hash of
  its exact wording, plus the creator's own version name) and the time it
  saved the answer, which for a submitted response is the submit time.
  It's a record of what was shown and ticked, not legal proof.
- **F-60 review:** off unless switched on. Lists the answers on the path
  taken, under the form's page-break sections, each with Edit. After an
  edit the logic runs again over every answer: back to the review if the
  new path is complete, else to the first question it still needs.
  Questions marked sensitive show as dots. Files and signatures show as
  "File uploaded" / "Signed" (only their names are on the server).
- **F-56 repeatable groups:** a group of up to 10 fields of the simple
  types (text, email, phone, URL, number, date, dropdown, yes/no), asked
  once per entry, 0–50 entries. Files and signatures can't go in a group
  (they're answers of their own, uploaded per question). A field may show
  only when a field above it in the same entry says so; each entry's logic
  is its own. Blank entries are dropped. Exports: one column per field,
  entries as lines in order. Form-level rules can test "answered" only.
- **F-61 custom templates:** a snapshot of a form's schema (questions,
  logic, design, languages, variants) and nothing else. Responses,
  integrations, webhooks, lookups, payment settings and keys live in their
  own tables and are never copied. A form made from one gets fresh ids
  throughout (every reference rewritten). "Only me" or "workspace";
  editors and up save them; the creator or an admin changes or deletes
  one. Migration 62.
- **F-52 phone builder:** below 1024px the three columns are three tabs
  (Questions, Edit, Settings); choosing anything opens it for editing.
  Reordering by touch uses the always-visible move buttons. The "use a
  bigger screen" page is gone. Native apps stay out of scope (#19).
- **F-53 partial-response webhooks:** per endpoint, opt-in events:
  answers saved (one per response per 10 minutes, sent a minute after the
  first save with the latest answers), abandoned (once per idle spell,
  idle time 5–1440 minutes, 30 by default), resumed (after an abandoned
  event), completed (the default, as before). Only for forms that keep
  unfinished responses, only for webhook and n8n endpoints, only
  responses idle since the endpoint existed and within the last week.
  Stable event ids; the queue's unique key now includes a dedupe key.
  The recovery sweep only counts completed deliveries. Migration 63.
- **F-49 n8n:** an n8n Webhook node's production URL, signed like any
  webhook, with every F-53 event available, plus a sample workflow
  (`public/n8n/`) that checks the signature. A published n8n community
  node is a separate, later milestone.
- **F-50 Google Drive:** the narrowest scope (drive.file): FormCraft only
  sees folders and files it made. Files go to a folder made for the form
  (found again by a hidden tag) or one it made for another form,
  optionally a folder per response. Each file is tagged with its upload
  id, so a retry never uploads it twice; resumable uploads (no 5 MB cap).
  **Retention:** deleting a response in FormCraft doesn't delete its
  copies in Drive; they belong to the Drive's owner. Needs the Google
  OAuth client with the Drive API enabled. Migration 64.
- **F-65 address suggestions:** Google Places (New), called from the
  server so the key never reaches a browser; only for a live form whose
  address question has it on; 60 searches per visitor per 10 minutes and
  3,000 per form a day; session tokens; only address parts requested.
  Countries can be limited. Any failure falls back to typing. Attribution
  reads "Suggestions from Google Maps": to be checked against Google's
  attribution rules before launch. Needs `GOOGLE_PLACES_API_KEY`.
- **Migrations:** 62–64 are these features. Migration 61 (table
  permissions, from the security work) is held back, uncommitted; if it
  ships after these, it's renumbered to follow them.

## 2026-11-17 — Features 49–68: the remaining acceptance gaps

- **F-61 templates:** search, a category filter, rename (name and
  category, by the creator) and duplicate (a private copy for whoever
  copies it, editors and up). Categories are set when saving.
- **F-60 review:** files uploaded in this visit are listed by name; after
  a refresh the browser no longer knows the name and it says "File
  uploaded" (the name is on the server, but the review never asks for
  it, to keep the page from calling the server for it).
- **F-52 phone builder:** reordering by dragging the grip works with a
  finger or pen (pointer events; mouse drag is unchanged), alongside the
  move buttons. The builder saves as soon as the connection comes back,
  as well as on its 5-second retry.
- **F-65 cost:** every address lookup (suggestions and the chosen
  address) counts towards the workspace's monthly "Address lookups",
  shown under Plan & usage. Budget, for the operator's Google account:
  Places (New) Autocomplete is billed per session (suggestions + the
  details call) at Google's current price list; the caps (60 per visitor
  per 10 minutes, 3,000 per form a day) bound a form at about 3,000
  lookups a day. Set a budget alert and a daily quota on the key in
  Google Cloud too.
- **F-50 Drive budget:** the Drive API has no per-call charge; Google's
  default quota (about 12,000 requests a minute per project) is far above
  what one file at a time needs. Each file costs 2 calls to upload plus
  1–3 lookups.
- **F-49 n8n:** setup guide in `docs/n8n.md`.
- **Still unverified, needs credentials or an instance:** n8n (a live
  instance), Google Drive and Google Places (real Google accounts). All
  three pass against faithful fakes of their APIs.

## 2026-11-17 — The five operational foundations (migration 65)

1. **Common ids.** `user_id`, `workspace_id` and `form_id` were already
   consistent. New: a **request id** per request, set by the proxy (Vercel's
   own `x-vercel-id` when there, else a UUID; whatever a caller sends is
   replaced) and returned as `X-Request-Id`. It's on error log lines and
   Sentry tags, audit entries (`audit_logs.request_id`) and analytics
   events (`requestId`). **No `subscription_id`:** there's no subscription
   to identify. A plan is `workspaces.plan_id`, set by the operator; a
   subscriptions table belongs with a billing checkout, which isn't
   approved scope (CLAUDE.md rule 9). When it's built, its id joins this
   list.
2. **Event contract.** Two lists, each defined once: form-level product
   events (`ANALYTICS_EVENT_TYPES`: views, starts, submissions,
   publication, integration connected, exports) and account-level events
   (`ACCOUNT_EVENTS` in `src/lib/analytics/account-events.ts`: signup,
   activation, payment succeeded / refunded, AI used, captcha failed).
   Activation = a workspace's first form going live. AI use is recorded
   where credits are spent, so every AI feature is covered. Audit actions,
   response-timeline kinds and webhook events stay their own typed lists
   (different audiences); `docs/api.md` documents the webhook ones.
3. **Central permissions.** Already in the database (row-level security,
   `has_permission`, plan changes only by the service role). Fixed: AI
   credits were checked then spent in two steps; `spend_usage` now does
   both in one statement, so requests at once can't overspend.
4. **Auditable actions.** Audit entries now have `reason`, `outcome`
   (succeeded / failed / denied) and `request_id`. Newly audited: deleting
   a response (including refused and failed attempts) and refunds
   (recorded from the provider). `npm run plan:set` now requires `--by`
   and `--reason`. Suspensions and approvals aren't features yet, so
   there's nothing to audit.
5. **Reconciliation.** Payment processing was already idempotent. New: a
   15-minute job (`/api/cron/payments`, on the database scheduler; daily
   on Vercel) asks Stripe / Razorpay about payments pending for 15 minutes
   to 3 days, each at most once an hour, and applies the answer through
   the same idempotent path as the webhook. Recovery steps for payments,
   deliveries, usage counts and plans: `docs/runbook.md`.

## 2026-11-20 — QA run 11

- **Start limit (FC11-12).** The visitor cookie (`fc_vid`) is now signed
  (`fc_vsig`, HMAC with the "visitor" signing key). A made-up cookie no
  longer counts as a known visitor, so it can't buy the looser limit; a
  real one without a signature is re-signed, not replaced. A per-form cap
  (60 starts a minute, everyone together) sits on top, since addresses
  can be rotated too.
- **Drop-off (FC11-08, migration 66).** `response_question_reach` counts
  a response as reaching a question only if it answered it, was shown it
  (a `question_viewed` event) or stopped on it. A question that logic
  skipped no longer shows everyone reaching it.
- **NPS (FC11-13).** An opinion scale 0–10 reports as NPS when the
  creator says so ("Report as NPS"); unset, the old guess (the question
  mentions "recommend") still applies, so existing forms don't change.
- **Consent kind (FC11-09).** Optional; stored with each answer next to
  the version, shown in the export and the response view.
- **Publish state (FC11-06).** The builder compares each saved draft with
  the live version the same way the server does (`sameFormSchema`), so
  undoing an edit clears "Publish changes".
- **Touch add menu (FC11-05).** On a touch screen the Add question menu
  doesn't focus its search box: the on-screen keyboard it raised made the
  menu jump under the first tap, which then closed it.
- **Duplicate (FC11-14).** The copy goes in the original's folder, and
  the "Duplicating…" card stays until the refreshed list has the copy.
- **Not code:** address suggestions (FC11-01) need a Places key and Drive
  export (FC11-07) needs Google OAuth credentials in the hosting
  settings; partial-response webhooks (FC11-03) depend on the database
  scheduler, whose stored secret doesn't match the one the site checks.

## 2026-11-20 — QA run 11, follow-up (run 12)

- **Double tap (FC11-05).** The Add question menu takes one pick per
  opening; a double tap's second tap, landing while the menu closes,
  is ignored.
- **Phone builder (FC11-06).** Add question sticks to the bottom of the
  questions list below desktop width, so it's in sight without
  scrolling. Preview is full-screen below desktop width, with a one-row
  toolbar (icons, labels kept for screen readers).
- **Consent cell (FC12-01).** Shows the time as well as the date, in UTC
  as stored (the cell is plain text built on the server).
- **Address cell (FC11-02).** Left as one line on purpose: a table cell
  is a line; the parts are in the response view and the export.
- **Partial webhooks (FC11-03).** No code change. Partial-saved events
  go out a minute after a save, abandoned after the idle time, resumed
  after an abandoned one: all of it is sent by the database scheduler.
  On production every scheduler call is refused (its stored secret
  doesn't match the site's), so these only go out when a completion
  sends what's waiting. The fix is setting one new secret in both
  places.

## 2026-11-20 — Roadmap v3.1: the four newly approved Build Now features

The owner's 20 November roadmap moved #8, #21, #55 and #66 to Build Now
(#8 at the end). Built here; Section J's integration audit is separate.

- **#66 Link themes.** Saved on the form (`themeVariants`, at most 10),
  picked by `?theme=<id>` or the embed's `data-theme`. The id format is
  checked twice (URL and schema); unknown ids get the main look. A link
  never carries colours or CSS, and the form's own custom CSS applies to
  every look. The list never reaches the browser. Light and dark are two
  saved looks; following the visitor's system setting automatically was
  not built (it would need both looks in the browser).
- **#55 Correcting submitted answers.** A new permission, "Correct
  submitted answers": owners and admins have it, others only when given
  (the database's `has_permission` refuses it by default). Corrections go
  through one database function callable only by the server, which
  re-checks that the response is submitted, not confidential, the
  question is an ordinary type, and the value changed; it keeps the old
  value, the new one, who, when and the required reason
  (`answer_revisions`), and adds a timeline entry. Correctable: text,
  email, phone, link, number, choices, yes/no, date, time, rating and
  scales. Not correctable: signatures, orders, consent, uploads,
  recordings, bookings (evidence), and date-time, address, contact,
  matrix, ranking, groups and date ranges (need an editor of their own).
  Integrations aren't sent the change; replaying stays deliberate.
- **#21 Video and audio answers.** A `media` question records in the
  browser (MediaRecorder) after a consent tick; the camera or microphone
  is asked for only on Record and turned off on Stop. It stops itself at
  the limit (5–300 s), plays back, and recording again replaces the
  upload. The server can't trust a recording's length, so it caps the size
  from it (256 kbit/s audio, 4 Mbit/s video, plus a little) and checks the
  container from the bytes (WebM, Ogg, MP4). Stored, scanned and deleted
  like other uploads; teammates play it through half-hour signed links.
  Settings → Plan shows how much storage recordings take. Pages could not
  use the camera or microphone at all before (Permissions-Policy); form
  pages, and only they, now allow them for this site, and embed code
  allows them in its iframe. No transcoding or transcription.
- **#8 Email codes.** An email question's "Confirm with a code": a
  6-digit code (keyed hash stored), 10 minutes, 5 tries counted in the
  database before checking, a new code after 30 s and at most 5 per
  question, plus 20 an hour per IP and 8 per address. The answer stays
  empty in the browser until confirmed, and submitting checks the answer
  is the confirmed address. Without an email service the switch is
  ignored (and the builder says so), so nobody is stuck. SMS codes wait
  for an SMS provider (#41, Build Later).

## 2026-11-23 — QA run 14

- **Address in the table.** Up to three lines (street; town, region and
  postcode; country), like an envelope, instead of one joined string.
  The response page and exports keep one labelled part each.
- **Consent time.** Shown in the viewer's own time zone (the table adds
  it in the browser), no longer as UTC text.
- **Timeline.** Each answer saved while the respondent filled the form is
  listed ("Answer saved: …"); changes after submitting are corrections,
  listed as those. The roadmap's #31 asks for lifecycle and integration
  events; per-answer entries are an addition QA expected.
- **Google Calendar** stays on Bookings (each host's own calendar, #43 in
  #27); the Integrations page now points there.
- **Not changed, by design:** `?theme=` only picks a look the creator
  saved under that name (#66: creator-approved, no arbitrary themes);
  "abandoned" goes out after the endpoint's idle time (30 minutes on
  QA 47's endpoint, at least 5), so a response finished sooner never
  sends one, and "resumed" only follows an "abandoned"; email codes (#8)
  are built but off until an email service is set up.

## 2026-11-24 — Platform security fixes (before the admin build)

From the Super Admin design review (`docs/super-admin-design.md` §2):

- **Preview has its own `APP_SECRET`.** It was one entry shared with
  production, so a preview build could sign cookies production accepts.
  The entry now targets production only (value unchanged: it also
  derives the key that encrypts stored integration secrets), and Preview
  has a new random value.
- **Database SSL enforced; direct Postgres limited to one IP.** The app
  never connects to Postgres directly (it uses Supabase's HTTPS API), so
  only migrations from the developer's machine need it. Change the
  allowlist with `supabase network-restrictions update --experimental`
  when that address changes.
- **Production uses the new revocable Supabase keys** (publishable for
  the browser, secret for the server) instead of the legacy JWT keys.
  Verified locally (289 database and 164 browser tests on the new keys)
  and on production. The legacy keys stay enabled until they're switched
  off in the dashboard.
- **Preview protection** was already Vercel Standard Protection.
- **Backups:** the project has none and no PITR (Free plan). Needs the
  Pro plan (daily backups) or PITR, then a restore drill.

## 2026-11-24 — Super Admin Phase 0: staff, gate, audit chain, approvals

Built from `docs/super-admin-design.md` (migration 70, `/admin`):

- **Where it runs.** One codebase; the portal is served only when
  `ADMIN_SURFACE=1` (a separate Vercel project to come). Elsewhere `/admin`
  is a 404; the admin deployment serves nothing else (other pages redirect
  to `/admin`, other APIs 404), never cached or indexed.
- **The gate is in the database.** `private.check_staff()` runs first in
  every `admin_*` function (a unit test fails otherwise): a second factor
  in this session, always; a session that still exists (disabling signs
  out at once) and is under 12 hours old; activity through the gate in
  the last 30 minutes (tracked by the gate itself, because Supabase only
  updates a session about hourly); an active staff role with the
  permission; and a TOTP check in the last 10 minutes for high-risk calls.
  It returns instead of raising, so a refusal's audit entry is kept.
  Staff status is a table, not a JWT claim (claims stay stale for up to an
  hour). Portal pages call it with the staff member's own session, never
  the secret key.
- **Audit trail**: `private.platform_audit_log`, written in the same
  transaction as the action, insert-only (trigger, no grants to any API
  role, the secret key included), each row hashed with the one before;
  `admin_verify_audit_chain()` finds an edit. IP and browser come from the
  Supabase session row, not from the caller. Copying the latest
  fingerprint outside the database daily is still to do.
- **Approvals**: high-risk changes (staff add, role change, disable so
  far) run only from a request a different person approved (checked in
  the database), bound to its exact payload, once, within 24 hours. With a
  single owner there's no second person, so an owner can approve as an
  emergency: reason required, fresh code, marked in the trail.
- **Staff accounts** are separate from customer accounts: a trigger keeps
  them out of workspaces, and adding a customer account as staff fails.
  The first owner comes from `npm run staff:bootstrap` (secret key, once).
- **Not yet**: the admin Vercel project and domain, its IP allowlist,
  alerting owners on emergencies, the daily fingerprint copy, and Phases
  1–5.

## 2026-11-24 — Super Admin Phase 1 (part 1): customers, status, plans

Built (migration 71, `/admin/customers`, `/admin/plans`); billing-provider
sync waits for the provider decision.

- **Directory and 360** (ADM-008/009/010): search by workspace name,
  slug, member email or custom domain (wildcards taken literally); the
  360 shows members, plan and overrides, usage, counts, storage,
  integration names and recent activity, never answers, files or secrets.
  Every search and every 360 opened is in the audit trail.
- **Account status** (ADM-012), enforced by the database, not the pages:
  - **suspended**: members' writes refused on every table belonging to
    the workspace or its forms (restrictive policies; reading and
    exporting still work); no response can start or complete (trigger);
    nothing publishes (trigger, which covers the service-role publish
    path); the public API refuses the workspace; the app shows it
    read-only with FormCraft's message.
  - **restricted**: no new forms (policy) and no publishing (trigger);
    live forms keep working.
    Members can't change their own status (the plan guard covers status now).
- **Plans and entitlements** (ADM-029/030): a workspace's plan and
  overrides, and a plan's entitlements, change only through an approved
  request. The database refuses unknown entitlement keys and wrong types
  (a unit test keeps its key list equal to the code's). The plan guard
  trigger accepted only the service role, which would have silently
  undone approved changes; it now also accepts the admin apply step
  (a transaction-local flag the API can't set).
- **Customers are told**: status and plan changes by staff appear in the
  workspace's own audit log as "FormCraft support".
- Support may now **ask** for status changes (owners/admins approve).

## 2026-11-24 — Super Admin Phase 2: reports, operations, alerts

Built (migration 72, `/admin/usage`, `/admin/forms`, `/admin/operations`,
`/api/cron/ops`).

- **Reports read the real tables**, not a copy, so they can't drift
  (ADM-040/041/043). Counts leave out preview responses and deleted forms,
  and the test checks every total against a direct count. If they become
  slow we add a nightly rollup, but not before.
- **Form inventory** shows title, workspace, state and response counts,
  never questions or answers.
- **Resource ranking** sorts only by a fixed list of measures. Anything
  else gets `bad_sort`; no column name ever comes from the caller.
- **Alerts come from three layers**, so one broken part can't hide the others:
  1. the database checks itself every 5 minutes (pg_cron
     `ops_run_checks`). It looks for a failing scheduler, late or
     exhausted deliveries, a broken audit chain and each emergency
     approval;
  2. `/api/cron/ops` emails active owners and admins. It is called by
     pg_cron every 5 minutes, with a daily Vercel cron as backup in case
     pg_cron itself stops;
  3. the Operations page shows open alerts.
     There is one open alert per kind. Alerts close by themselves once
     fixed, and critical ones are emailed again every 6 hours.
- **Backups**: the status comes from the Supabase Management API
  (`SUPABASE_MANAGEMENT_TOKEN`, read-only use). If there is no backup in
  26 hours and no PITR, the alert is `backup_stale`. Without a token the
  page says "not configured" rather than green.
- **Restore drills** are recorded by hand (owner/admin, `ops.record`),
  with an https evidence link. The page turns red after 90 days without one.
- **Daily audit anchor**: the head of the hash chain goes to the
  platform logs once a day, so rewriting the trail would also need
  rewriting logs we don't control.

## 2026-11-25 — Super Admin Phase 3: the AI gateway

Built (migration 73, `src/domains/ai/gateway.ts`, `/admin/ai`).

- **One gateway** (ADM-064): every model call goes through
  `beginAi()` → `session.create()`. A unit test fails the build if any
  other file constructs a client, sends a message or spends AI credits.
  `spendAiCredit` is gone.
- **The database decides each call** (`ai_begin`, one statement):
  - AI on, the feature on, today's spend under the ceiling;
  - then a credit taken atomically (so parallel calls can't beat the
    plan);
  - it answers with the model to use.
    Callers no longer name a model. Unknown models are refused twice: by
    a check constraint in the database and an allowlist in code (Opus 5.5,
    Sonnet 5.5, Haiku 5.5; a test keeps the two lists equal).
- **One credit per action, one usage row per model call**: a model's
  one retry to fix its own draft costs no extra credit but is recorded.
- **Cost** (ADM-065/068):
  - It comes from the API's usage block. Each attempt (a refused one
    and the fallback that served it) is priced at its own model's rate,
    from a dated `ai_prices` table.
  - A model with no price is charged at the requested model's rate (or
    the dearest known) and raises a warning. Costs are never silently
    zero.
  - No prompts or replies are stored.
- **Server-side fallback** is sent only for models that have one
  (Opus 5.5, Sonnet 5.5). Haiku is called without it.
- **Daily ceiling** (default $50, UTC day):
  - When reached, every AI call is refused and a critical alert is
    emailed. It clears itself when the day turns or the ceiling is
    raised.
  - The check reads finished calls, so calls already running when it is
    reached can overshoot it slightly.
- **Changes need two people** (ADM-069): model, token cap, on/off and
  the ceiling change only through an approved `ai.settings` request.
  The database re-checks the values when the change is carried out, and
  the audit entry keeps the settings before and after.
- **Pausing needs one**: an owner or admin can turn AI off for everyone
  at once (incidents, runaway spend). Owners are told by alert. Turning
  it back on needs an approved request, because pausing can only make
  things safer.
- **Customers see** "AI is paused on FormCraft right now" when it's off,
  the feature is off or the ceiling is reached. Out of credits keeps its
  own message.
- **Defaults are unchanged**: every feature still uses Opus 5.5 at the
  same effort, so nothing changes for customers until staff change a
  setting.

## 2026-11-25 — Super Admin Phase 4: privacy requests, retention runs, notices

Built (migration 74, `/admin/privacy`, `/admin/messages`, the ops and
retention cron jobs).

- **Privacy requests** (ADM-085/086): access, erasure or correction,
  logged with a deadline 30 days after they arrived.
  - **Identity check first**: nothing is exported or erased until staff
    record how they checked who it is (for example, a reply from the
    address).
  - **Finding the data**: responses carrying the address in any
    workspace (an email answer, a text answer that is the address, or a
    contact step's email, in any letter case), plus bookings. An
    expression index on answers keeps the search fast. If the person
    also has a FormCraft account, the page says so; they delete it
    through account deletion, not here.
  - **Access**: a JSON export with question labels. Downloading it is
    logged, and so are opening and searching a request.
  - **Erasure** needs someone else's approval (owner, admin or privacy
    lead) bound to the exact address. In one transaction it:
    - deletes the responses (answers, follow-ups, payments and the rest
      cascade);
    - deletes webhook payloads, which outlive the response and carry
      the answers;
    - deletes answers remembered for the person's browser;
    - clears the name, email and time zone on bookings but keeps the
      slot, because calendars depend on it;
    - queues the stored files for removal.
      Evidence is kept as counts only. Each workspace affected gets an
      entry in its own audit log, because it is the controller of those
      responses.
  - **Backups** keep erased data until they expire. The evidence says so.
- **Files are removed later**: the database can't delete storage
  objects, so erasure queues their paths. The ops job (every 5 minutes)
  removes them through the storage API and retries a failure up to 10
  times. A stuck file raises an alert.
- **Retention runs** (ADM-091): each daily job runs on its own, is
  recorded with counts or the error, and one failure no longer stops the
  rest (the route answers 500 if any failed). A failed latest run, or no
  run for 26 hours, raises a critical alert.
- **Deadline alerts**: a request due within 5 days raises a warning; a
  late one is critical.
- **Customer notices** (ADM-098): service notices only (incident,
  billing, policy, service) to workspace owners with confirmed emails,
  one email per person.
  - A notice can't be edited. The send approval binds its kind, wording
    and audience, so a changed notice needs a new approval.
  - At most five notices start a day.
  - Sending is capped at 50 per 5-minute run, and every recipient has a
    row (queued, sent, failed or skipped).
  - Resend gets an idempotency key per recipient, so a retried run never
    sends twice. A send is tried 3 times; failures in the last week
    raise an alert.
  - No marketing email and no unsubscribe handling: these are
    transactional service messages, and the email says so.

## 2026-11-25 — Super Admin Phase 5: hardening

Built (migration 76, `/admin/staff/review`, drills on Operations,
`docs/admin-security-checklist.md`).

- **New sign-in address** (threat: a stolen password):
  - The portal remembers each staff member's addresses (from their
    session). A new one, for someone already seen elsewhere, emails
    owners once.
  - The first address isn't news.
  - Addresses change (mobile, travel), so it is a warning, not a block.
    The block is the IP rule on the admin project.
- **Every high-risk change carried out tells owners** (threat: two staff
  working together). Owners already heard about emergency approvals; now
  every approved request that is applied raises a one-off notice. The
  first run starts from the current audit entry, so history isn't
  replayed.
- **Monthly access review**: the owner sees each staff member's role,
  last seen, actions and refusals (30 days) and address count. They must
  tick every active person to record a review. A reminder alert fires
  when one is due. Changing access still goes through approvals.
- **Drills**: restore tests keep their own record. Outages, lockouts,
  secret rotations and incident exercises are recorded on Operations.
  - Two outage drills now run in CI as tests: webhook destination down
    then back, and email provider down then back. Each checks that
    nothing is lost and nothing is sent twice.
  - No successful restore in 90 days raises an alert, once a team has
    existed that long.
- **Step-up freshness is tested directly**: a code over 10 minutes old,
  or a password alone, doesn't count.
- **Admin pages load nothing from elsewhere**: `connect-src`, `img-src`
  and `media-src` are `'self'`, and `frame-src` is `'none'`. The portal
  has no browser Supabase client, no files and no embeds.
- **Admin session cookies are HttpOnly**: possible because nothing in
  the portal reads the session in the browser. The customer app's
  cookies stay readable for its browser client.
- **Encryption key migration fixed**:
  - Before: setting `ENCRYPTION_KEYS` made every credential encrypted
    under the `APP_SECRET`-derived key unreadable, which stopped either
    secret from being rotated safely.
  - Now that key stays as a decrypt-only fallback. The path is: set
    `ENCRYPTION_KEYS`, re-encrypt, then `APP_SECRET` can change
    (runbook, Secrets).
- **Accepted for now**: no per-staff rate limit on reads. Reads of
  personal data are logged and lists are capped, which together with the
  monthly review is enough at this team size.

## 2026-12-05 — Haikuform: new brand, theme and name (handoff step 1)

The final handoff (`haikuform-handoff`) renames FormCraft to Haikuform
and repaints it. The product owner chose: rename everything, including
names customers' own systems use; build in three steps (theme and
header, builder fixes, admin) and push each on their OK; and switch
forms still on an old default theme. The name has not had a trademark
search yet.

- **Look**: Zen Kaku Gothic New (400/500/700), sumi ink `#17181C`, silk
  `#F4F2EE` grounds, button vermilion `#C93A23` with white text (the
  brand vermilion `#E2452C` is for the seal and favicon only), indigo
  `#1E3A5F` for links and focus. 1px hairlines, soft shadows, 12/14px
  radii, pills for tabs and nav. No tilted shapes or hard offset
  shadows.
- **Headers**: public pages get the floating glass pill with the
  Product mega menu (wide) or a drawer (under 1000px). The builder's
  top bar is a floating pill whose seal goes back to all forms. Form
  section pages keep the workspace navigation (other-screens README:
  "keep Haikuform's existing navigation"); their tabs are pills.
- **Mega menu links**: there are no per-feature pages, so the eight
  feature cards and "See every feature" go to the landing page's
  feature section (`/#features`), which now lists all eight. "See a
  2-minute demo" became "See pricing": there is no demo video, and we
  don't link to one that doesn't exist.
- **Default form theme**: new preset `haikuform` (white, ink, button
  vermilion, Zen Kaku Gothic New, 12px corners) for new forms. A form
  whose theme is exactly an old default (the 4 Dec Classic, preset
  `formcraft`, or the first white-and-navy default with no preset) reads
  as Haikuform's. Logo, progress setting and custom CSS are kept. Any
  changed look setting, or White & navy picked from the gallery, stays.
  It happens when a schema is parsed, so published versions are never
  rewritten (they stay immutable); a draft stores it on its next save.
  `?theme=formcraft` links get the new preset.
- **Renamed, with the old name still accepted** (so no customer's
  setup breaks on the day):
  - Webhooks send `X-Haikuform-Timestamp/Signature/Event/Delivery` and
    the same values under `X-FormCraft-*`. Both prefixes are reserved
    for custom headers. Drop the old copies once customers have moved
    (announce first).
  - Embeds: new snippets use `data-haikuform` and `haikuform:height`;
    the SDK also mounts `data-formcraft` and sets `window.FormCraft` as
    an alias of `window.Haikuform`. The form posts its height under both
    message names, so old iframe snippets keep resizing.
  - Custom domains: `_haikuform-challenge` / `haikuform-verify=`; the
    old TXT record still verifies (domains are re-checked every few
    hours, so a verified domain mustn't fail on the old record).
  - Respondent storage (`haikuform:response:`, `haikuform:pixels:`,
    `haikuform:auto:`) falls back to the `formcraft:` keys, so nobody
    loses their place or their tracking choice.
  - GTM gets `haikuform_start/submit` and the old `formcraft_*` events.
- **Kept, on purpose**:
  - Crypto labels (`formcraft-signing`, `formcraft-encryption`, the
    `formcraft:v2` AAD): they feed key derivation, so changing them
    would make every stored credential and signed token unreadable.
  - Booking invite UIDs (`…@formcraft`): a cancellation must carry the
    invite's UID or calendars keep the event.
  - pg_cron job names, vault secret names and the `formcraft.*` session
    settings: internal, and renaming them means rescheduling jobs and
    moving secrets on production. Migrations are history and stay as
    written; migration 100 rewords the two functions that write "support"
    notes customers see. Older rows keep "FormCraft support".
  - The local Supabase `project_id` (renaming it loses the local
    database) and the production URL `form-craft-ivory.vercel.app`.
- **Outside the code** (owner's tasks): `EMAIL_FROM` in Vercel, the
  hosted Supabase auth email templates (paste the rebuilt files from
  `supabase/templates`), and any domain or URL change.

<!-- Add new decisions above this line, newest first. -->

## 2026-12-07 — Phone fixes P3: quick wins

- **Tap, not Click**: a `TapWord` component puts both words in the page
  and CSS (`pointer-coarse`) shows the one that fits, so server pages use
  it too and nothing flashes. Used where a sentence tells people what to
  press (builder hints, the first-question checklist, the responses
  header, a response's file). Wording that didn't need either became
  neutral ("Open it to activate your account", "Put your cursor in a
  field first", "saves a step"). "press Enter", "↵" and shortcut keys
  are hidden on touch screens (builder, question picker, new-form
  button, ⌘K); the respondent form already hid them.
- **Counts**: the forms list view says "24 responses" like the cards.
  Counts inside chips and tab badges stay bare: the chip's own label
  names them.
- **Dates on responses** read "15 Jun 1990" (in the question's own
  day/month order), "3 Nov 2026, 2:30 PM (UTC+05:30)" and "6 Dec 2026 –
  9 Dec 2026 (4 days)"; a consent's "Recorded" time is "6 Dec 2026, 9:40
  AM UTC". Only the response table and page change: CSV, Sheets,
  integrations, emails and recall keep ISO, which spreadsheets and other
  apps read.
- **Usage bars** are indigo even when over the limit; the number turns
  red instead, so a full plan no longer looks like an error.
- **16px fields on phones**: one unlayered rule below 768px sets text
  inputs, selects and textareas to 16px, so iPhones don't zoom. It skips
  the respondent stage (which sizes its own fields at 16px or more) and
  any field already set bigger (text-lg and up, 17px+). Chosen over
  `maximum-scale=1`, which also blocks pinch zoom on Android.
- **Tab strips** (form settings, integrations, form tabs, account
  settings) scroll without a scrollbar, through a `no-scrollbar`
  utility (the command list already used the class, which was missing).
- **Yearly saving**: the public pricing toggles already showed it; the
  in-app checkout and upgrade-request toggles now say "Yearly · save
  N%" for the plan picked.
- **Folders on Free**: no folder row and no locked "New folder" chip.
  A workspace that has folders from a bigger plan still sees and files
  into them, but can't add more. The Plan page already lists Folders
  with the other features.
- **Undo after deleting a form**: the confirm dialog stays; then the
  form leaves the list and a 5-second "Form deleted. Undo" toast shows.
  The delete (which also unpublishes) only reaches the server when the
  toast closes, or at once if the page is hidden or closed, the same as
  deleting a response. A failed delete puts the form back.
- **QA leftovers on production**: done after the owner confirmed the
  list. One transaction, which refused to run unless it matched exactly
  75 forms and 3 templates: published versions archived and the forms'
  `deleted_at` set (what the dashboard's Delete does, so they can be
  restored from the database), then the 3 QA workspace templates
  deleted (they have no soft delete). Not written to the audit log: it
  was an operator cleanup run directly in the database, recorded here.

## 2026-12-08 — Template library, stage 1: the 420 templates (migration 106)

The owner handed over a launch library of 420 templates (296 forms, 66
quizzes, 58 polls in 22 categories) in a neutral format
(haikuform.template/v1). It replaces the 30 starter templates. Built in
three stages: this one (library and import), then the gallery and public
`/templates/<slug>` pages, then live poll results and the quiz answer
review. The owner chose to build those two and not pay-what-you-want.

- **Where it lives**: `content/template-library/` holds the handoff's
  files exactly as delivered (templates, categories, catalog, format and
  the handoff README); Prettier skips the folder. Edit a template there
  and re-run the importer.
- **Converted, not interpreted**: `src/domains/templates/library.ts`
  turns each template into an ordinary form schema that a creator could
  have built by hand, and the importer refuses one that fails the
  draft's validation. Nothing reads the neutral format at run time.
- **Mapping**: multiple choice → single select, checkboxes → multi
  select, a date with time → date-time, audio → audio recording, the
  welcome block → the welcome screen. One-per-page → conversational,
  all-on-one → classic. Recall `{{q3}}` → `{{answer:q3}}`, and `{{score}}`
  is a `score` variable. Jump rules become rules on "question answered".
  Logic and option ids are kept as they are, since ids only need to be
  unique within a form and a template's copy is a new form.
- **Quizzes**: graded quizzes add a point per right answer to `score`,
  and a rule per band sends people to that band's ending. Outcome
  quizzes keep a count per outcome and go to the highest one's ending,
  with ties going to the first outcome listed (the engine's
  `go_to_highest`). Unit tests walk every quiz through the logic engine.
- **What the app can't do (yet), and the fallback**:
  - Payment amounts are owner-set. The payment block becomes the order
    block in rupees, with one fixed price per suggested amount, or one
    ₹500 placeholder price. Pay-what-you-want was not built (owner's
    call).
  - Booking duration and buffer belong to the booking type the owner
    links on the Bookings page. Until then the 42 booking templates save
    as drafts but can't be published.
  - A number's unit is said under the question; rating shapes,
    question numbers and several files per upload aren't supported and
    are dropped; consent gets an "[Add a link to your …]" placeholder
    for its link.
  - Polls import as short forms, and explanations aren't shown yet
    (stage 3).
- **Storage (106)**: `templates` gains slug, kind, subcategory, tags,
  featured, requires, estimated minutes, SEO text, a stored card preview
  and question count (so a 420-card gallery never sends 420 schemas)
  and `published`. Members read published templates only (RLS);
  `public_templates()` returns cards without schemas, and a new
  `public_template_by_slug()` serves the public pages.
- **Import**: `npm run templates:import` converts and checks all 420,
  writes SQL in batches of 40 to `.template-sql/` (ignored by git) and
  applies it to local Supabase. Rows are matched by slug, so it is safe
  to re-run. A last file hides every template not in the library: the
  old 30 stay in the table, unpublished, and forms made from them are
  untouched. For production, the same files are applied with
  `supabase db query --linked`, only after the owner's OK.
  `db:seed-templates` now runs the same importer, and the old seed
  script is gone (its logic templates stay as unit-test fixtures).

## 2026-12-08 — Template library, stage 2: the gallery and template pages

- **One gallery, two places.** `TemplateBrowser`
  (`src/components/templates`) draws the search, the kind filter
  (All, Forms, Quizzes, Polls), the categories (a list beside the
  cards on wide screens, a row of chips on phones) and the cards, for
  both the public gallery (signed out, `/templates` rewritten to
  `/gallery`) and the app's Templates page. Each place draws its own
  card: the public one opens the template's page; the app's has "Use
  this template" and a Preview link.
- **Filters live in the address** (`?q=`, `?kind=`, `?category=`), read
  by `readTemplateFilters`, which ignores anything unknown. Links and a
  GET form, no client code: a filtered gallery can be shared and works
  before JavaScript loads. Search (`filterTemplates`) needs every word
  somewhere in the title, description, tags, subcategory or category,
  ignoring case and accents; title matches come first, then gallery
  order.
- **The front page** (no search, no category) is the Popular row (the
  44 featured, in one scrolling row) and then each category's first 4
  with "See all N". A search or a category shows every match. Kind
  narrows all of it. Categories not in the library (older or test
  templates) come last, by name.
- **`/templates/<slug>`** is public (the proxy keeps `/templates`
  itself the app's for the signed in). It uses `seo.title` (already
  ending "| Haikuform", so not run through the title template),
  `seo.meta_description`, `seo.h1` and `seo.intro`, with a canonical
  link. The read-only preview is the questions and endings as text
  (`TemplateQuestions`: correct quiz answers aren't marked; recalled
  answers read "…"), beside the existing try-it preview, where nothing
  is saved. Up to 4 more from the same category link onward.
- **"Use this template"** signed out goes to sign-up, or log-in, with
  `next` back to the template's page, where the signed-in button makes
  the form. One click after signing up, rather than making a form from
  a GET link: a link that creates something could be triggered from
  another site.
- **Ids are kept.** The handoff suggests fresh question and option ids
  on use; ids only need to be unique within a form, and every form is
  its own copy, so the template's ids (and its rules and recall) carry
  over unchanged.
- **Payments and bookings not set up** (README §5): the form is still
  made. The template's page says what it will need, and the builder
  shows a banner while the form has a Products question and the
  workspace has no working Razorpay or Stripe connection, or a Booking
  question and no booking type (`workspaceSetup`, `setupNeeds`). The
  banner can be closed; it returns on the next visit while still true.
- **Old addresses**: `/gallery/<id>` redirects permanently to
  `/templates/<slug>`; templates without a slug (the old 30, now
  unpublished) are gone.
- **Search engines**: the sitemap lists `/templates` and every
  published template's page; robots.txt no longer disallows
  `/templates`.

## 2026-12-08 — Template library, stage 3: poll results and the quiz answer review (migration 107)

- **Form settings, in the schema** (published versions decide, like
  every other behaviour): `meta.liveResults` (`after_submit`,
  `after_close`; unset is never), `meta.oneResponsePerPerson` and
  `meta.answerReview`, plus `explanation` on a question. Any form can
  use them, not only polls and quizzes. In the builder: Design → After
  submitting ("Show the results", "Responses per person", "Right
  answers"); a question's explanation sits under its Scoring, once an
  option is marked right.
- **Results are counted in the database** (`poll_counts`, security
  definer, service role only): completed responses, without previews
  and suspected spam (rule 10), per choice, with "Other: …" answers as
  one line, and how many answered. Only choice questions (single,
  multiple, dropdown, yes/no) are totalled; typed answers never are.
  The server decides whether to show them from the stored form, and
  sends them with the ending (`/complete`), on the closed form's screen
  (but not when it was taken down: archived, paused, suspended), and to
  someone who already voted. Labels are the form's default language.
- **One response per person is one per browser**: the signed visitor
  cookie the proxy already sets on form pages. It's stored on the
  response for these forms, and checked when the page opens (a
  thank-you, with the results when they're shown), at start (refused as
  closed) and at submit (two tabs started together: the second is
  refused). No cookie (blocked in some embeds), kiosk mode: no limit,
  since there's no telling. Asking for an identity would be the only
  stricter option, and it isn't Phase 1's to add.
- **The answer review**: each answered question with right answers,
  whether this response got it (a checkbox question needs exactly the
  right ones), the right answer and the explanation. Worked out on the
  server and sent with the ending; explanations, like right answers,
  are stripped from the page the respondent loads (`respondentSchema`).
  Without a server (the builder's Preview, a template's try-it) the
  runtime works it out from the full form it already has.
- **The library**: `poll.show_results` after_vote → `after_submit`,
  after_close → `after_close`, never → unset; `one_vote_per_person` →
  `oneResponsePerPerson`; graded quizzes with `show_correct_answers` →
  `answerReview`, and each question's `explanation` carried over. A
  re-import (by slug) updates the templates; forms already made from
  them are their own copies and keep what they had.

## 2026-12-08 — Formflow features, stage 1: per-step analytics (migration 108)

The pack (`~/Downloads/haikuform-formflow-features.zip`,
03-PER-STEP-ANALYTICS.md) asks for a Question by question view: where
people leave, how long they spend, on which device. The owner chose:
Starter keeps today's per-question drop-off (every question, not the
pack's "first two, locked"); time, devices and the detail are Pro
(`step_timing`, a new entitlement, Super Admin can grant it).

- **Sessions and visits, not raw events.** The pack stores every event
  in `step_events`. We keep one `step_sessions` row per visit and one
  `step_visits` row per question it saw (answered, skipped, active
  time summed and capped at 10 minutes), upserted by
  `record_step_events`. Same information, a fraction of the rows, and
  the roll-up reads them directly. Both are kept 35 days. The browser
  works out hidden/visible itself (a hidden tab's time isn't counted),
  so those two kinds are never sent.
- **Versions by id.** `form_version_id` (uuid) instead of the pack's
  version number, like responses. The stats tables reference
  `form_versions` only, not `forms` too: a table with keys to both
  makes PostgREST see a second forms↔form_versions path and refuse
  every embed between them (PGRST201). Deleting a form deletes its
  versions, which deletes these rows.
- **Days are UTC.** The roll-up (`pg_cron`, every 15 minutes, and the
  daily retention cron for the last 34 days) rebuilds yesterday and
  today; earlier days are final. A session left 30 minutes without an
  ending "left here" at its last question. Medians and the slowest 10%
  come from summed bucket histograms, interpolated inside the bucket
  (the open last bucket reads as "2m+").
- **Retention.** Daily stats are deleted past the workspace's response
  retention (`prune_step_stats`), so Business auto-deletion removes
  them with the responses.
- **The page, not a JSON API.** The tab is server-rendered from the
  address (`?tab=steps&range&device&version&step&compare`), like the
  rest of Responses; the plan is checked on the server whatever the
  address asks for. The pack's read API isn't built; the CSV export
  (`/api/forms/{id}/steps.csv`) gives the same table.
- **The ingest route.** `POST /api/responses/steps` (the app's public
  routes live under `/api/responses`) replaces `/api/responses/events`.
  Rate limits: 30 batches a minute a session (a batch is at most 40
  events) and 600 per 10 minutes per address and form. Bots and the
  workspace's signed-in members aren't counted; preview never loads the
  tracker. When the visit has a response, its views are also stored as
  `question_viewed` events with the response id, which Summary's
  per-question reach (migration 66) already counts.
- **Branch notes** come from the question's `visibleIf` ("Only when …"),
  the same wording as the builder's logic, cut at 80 characters.
- **Classic (one-page) forms**: a question is seen when half of it is
  on screen and timed while it has focus; the tab says times are
  approximate.
- **Before the first response**: the tab opens if anyone opened the
  form, and the "You're live" empty state links to it.

## 2026-12-08 — Formflow features, stage 2: calculator fields (migration 109)

The pack (01-CALCULATOR-FIELDS.md, screens calc-01…04, m1, m2) asks for
named calculations worked out from answers, shown as people answer, and
used in text, logic, exports and the payment amount. The owner chose:
every plan.

- **Formulas are stored as the logic engine's AST**, not as canonical
  text. Questions are kept by id, other calculations by id, so a
  rename, reorder or renumber never breaks one; the builder prints and
  parses `q3 × q4 + subtotal`. The same evaluator runs in the builder
  (test answers), the browser and the server.
- **Numbers**: plain doubles tidied to 15 significant digits at each
  step (0.1 + 0.2 is 0.3) and rounded half away from zero for display,
  not decimal.js: a quote's sums don't need more, and it keeps the
  public form's bundle small. Dividing by 0 gives 0; nothing becomes
  NaN or Infinity.
- **What counts**: only answers on the respondent's path, on screen
  and on the server, so an answer on a branch they left doesn't add
  up. Yes/no counts as 1 or 0. Option values are read only when "Give
  options a value" is on (otherwise the builder flags it). Percent
  shows the number as it is (`18` → `18%`).
- **Summary is a statement setting** (`settings.summary`), added from
  the menu as "Summary", not a new question type: it isn't answered,
  numbered and counted as a statement already is, and every runtime,
  export and report handles it. A summary screen gets a Back button,
  since "go back and change an answer" is the point of a quote.
- **Stored once, by the server.** At completion the server walks the
  answers and stores the kept calculations in
  `responses.calculations`; the browser's totals are display only.
  Webhooks and the response page work them out again from the
  response's own version (the same sum, and no wait on the store);
  the table, CSV and public API read the stored values.
- **Payments**: the payment panel lists money calculations first and
  picking one sets the currency. A total of 0 or less takes no payment
  (no payments row), rather than a "not needed" status.
- **The editor is in the main area**, like Logic, with the formula as
  text plus answer chips, 44 px keys and function chips, rather than
  the screens' chip-only formula in a right panel and a phone bottom
  sheet. The phone uses the same pane.
- **Issues never block publishing** (the pack's rule): a missing
  question or calculation, a wrong type, options without values, a
  divisor that can be 0 ("Apply this" wraps it in `MAX(x, 1)`), a loop
  (also refused as you type) or a formula nested too deep. A count
  shows in the header.
- **Quiz points stay separate**: when a calculation uses a score, the
  browser gets the option points it needs (like a mid-form rule).
- **Not built**: the sticky phone pay bar (spec) and "Email me this
  quote" (screen calc-03). Date questions can't be used in a formula,
  as the spec says.
- **Fixed on the way**: the formula language numbered page breaks, so
  `q5` could mean a different question from the builder's 5.

## 2026-12-08 — Formflow features, stage 3: Meta Conversions API (migration 110)

The pack (04-META-CONVERSIONS-API.md, screens capi-01…03, m1, m2) asks
for Lead and Purchase sent to Meta from the server as well as the
browser pixel, counted once. The owner chose: Pro only; the browser
pixel stays on Starter.

- **Event ids are deterministic**: `lead_<responseId>` and
  `pay_<responseId>`, not a `crypto.randomUUID()` sent with the submit.
  The browser already knows the response id, a retried submit or a
  repeated payment webhook gives the same id, and a unique index (one
  row per response and event) makes queuing idempotent.
- **One pixel per form**: the pixel id stays in `forms.meta_pixel_id`
  (Analytics and ad pixels edits the same value); the rest is in
  `meta_capi_settings`.
- **The token uses the app's existing encryption** (`encryptJson`,
  key rotation, bound to `meta-capi:<formId>`), not a new
  `META_TOKEN_KEY` env as the spec sketched: one key system to rotate.
  Pixel ids must be 15 or 16 digits here (Meta's), as the spec says.
- **"Pixel fired"** is whether Meta's library actually loaded
  (`fbq.callMethod` exists) at submit. The stub `fbq` is always there,
  so "fbq exists" would never catch a blocker.
- **What Meta needs to match** (IP, browser, `fbp`, `fbc`, the page
  without its query) is kept on the response (`meta_signals`) only when
  the form sends and consent allows it, so Purchase, which comes later
  from the payment provider, has it too, and a declined respondent's
  are never kept. `fbc` is the cookie, or one made from `fbclid`.
- **Customer details are picked, not mapped**: the first email and
  phone questions (or a contact block's), the name from a contact
  block, city and postcode from an address question. Never free text.
  No mapping screen: the screens show none, and forms rarely have two
  email questions. Names keep their script's vowel signs.
- **Consent**: "Ask everyone" (default) adds an unticked line above
  Submit in both layouts and the review screen; unticked, no server
  event and no pixel Lead. Who's asked is decided on the server at page
  render and again at submit (EU, EEA, UK, and California by
  `x-vercel-ip-country-region`). The pixel's page view stays governed by
  the existing cookie banner (`pixel_consent`). There's no privacy
  policy setting on forms yet, so the link is part of the Meta settings.
  The default wording names the workspace.
- **Sending**: queued after the reply (in `after()`, skipping preview,
  spam and confidential forms) and sent at once for that response;
  everything else, and retries, from the once-a-minute webhooks job,
  which claims rows with a lease. Meta rejects a whole batch for one
  bad event, so batches fail together.
- **CompleteRegistration replaces Lead** when on (same id), rather than
  sending both: two events per submit would double count conversions.
  ViewContent is the browser's only.
- **Expired token (190)**: the form goes to `needs_token`, its waiting
  events are held, new ones are queued as held, the owner gets one
  email a day while any wait. Saving a new token sends the held ones
  under 7 days at once; older ones fail "too old".
- **Embeds**: the embed script and the popup pass the host page's
  `_fbp`, `_fbc` and `fbclid` as `fc_*` query parameters on the iframe,
  not by `postMessage`: they're there before the form loads, with no
  handshake. A plain `<iframe>` embed can't; the frame's own cookies are
  used.
- **Test events** are sent at once (the owner is waiting) and kept in
  the log as TEST, never counted in the totals.
- **Copy from another form** copies the pixel, settings and token (re-
  encrypted for this form), within the workspace.
- **Not built**: a "paused" switch separate from on/off (the status
  exists for it), per-event match quality (Meta doesn't return it).
- **Fixed on the way** (stage 2, deployed): after a chip or key was put
  into a formula, the cursor was placed on the next animation frame,
  which on a busy machine could land after the next keystroke and
  move it back ("100" typed as "001"). It's now placed as soon as the
  text is on screen.

## 2026-12-08 — Formflow features, stage 4: visual flow map (no migration)

The pack (02-VISUAL-FLOW-MAP.md, screens flow-01…03, m1, m2) asks for
a canvas of the whole form next to the list builder, view only first
and then drag-to-connect. Both releases are in this stage. The owner
OK'd installing `@xyflow/react` (MIT) and `elkjs` (EPL-2.0, used
unmodified); both load only when the Map view opens (`next/dynamic`).

- **Drawn from the form, never stored**: `buildFlowGraph` reads the
  questions, rules and endings the list builder saves. The only new
  field is the optional `mapLayout` (node positions), so no migration.
- **Where the map sits**: List / Map at the top left of the Build
  area, remembered per form in local storage (this browser, so in
  practice per user). Map replaces the question list and the stage, as
  in the screens; clicking a question or ending opens the panel the list
  uses, clicking a rule's line opens a rule panel (sentence, If, Then,
  the question's other rules, Delete rule, Undo). Design, Logic and
  Languages are reached from List.
- **When a question has no next line**: a navigating rule with no
  condition, or, on a _required_ single-answer question (single choice,
  dropdown, yes/no, no "Other"), one rule per answer. An optional
  question can be skipped, so its next line stays. A rule with no
  condition is drawn as a solid line (everyone goes that way), which is
  how the screens show 5 → "We'll call you".
- **End-of-form rules** draw from the last question; the default
  ending keeps its line unless one of them always picks another, as
  the engine does. Rules at the start draw from Start.
- **Issues** (can't be reached, jump goes nowhere, ending never used)
  are worked out on every change and never block publishing. The
  existing publish check for a question an _unconditional_ rule always
  skips (QA FC15-43) stays as it was. The header's "N logic issues"
  now counts the map's issues in both views; the publish confirmation
  still asks only about jumps with nowhere to go.
- **"Move it after N"** offers the nearest reachable question before
  it that still has a next line (else the nearest after), since moving
  a question after one that always leaves wouldn't make it reachable.
  The screens' "Move it after 6" was made-up data. The move goes
  through the list's reorder, so a move that would turn a rule into a
  jump back is refused with the list's message.
- **Drag to connect**: a selected question shows a dot; dropping on a
  later question or an ending adds a rule at the end of the list. For a
  choice question a popover asks which answer (only answers without a
  jump, plus "Any other answer", which is a rule with no condition).
  Dropping on an earlier question shows "Jumps go forward, so nobody
  gets stuck in a loop" and saves nothing.
- **Moving nodes** saves positions for the computer layout only; the
  phone always lays out top to bottom. Positions of deleted questions
  are dropped the next time any node moves.
- **Phone**: view only (no dots, no dragging nodes). A question opens a
  sheet of its rules; a rule row or "Add rule" opens the existing Logic
  panel on that rule; "Edit question" goes back to List with it open.
- **Keyboard**: React Flow's own keyboard handling is off; each node is
  a button in form order, so Tab and Enter work, arrow keys pan, + and -
  zoom and 0 fits. Rule labels are out of the tab order; the List view
  stays the screen-reader way to edit rules, and the map's label says
  so.
- **Layout**: ELK layered, right or down, 24 px between nodes and 50 px
  between layers, with each rule's label given room so labels don't sit
  on nodes. Forms over 60 questions lay out in a Web Worker. The layout
  re-runs only when the graph's shape changes (`shapeKey`), not on text
  edits.

## 2026-12-08 — QA run 24

The run-24 handover (57 open). What was decided while fixing it:

- **Lists that didn't update on production.** Locally every
  `router.refresh()` after a server action shows the change; QA's
  production runs often didn't (bookings, a duplicated form, a
  corrected answer, admin switches). The cause wasn't found, so the
  screens no longer depend on it: they show what the server returned
  at once and refresh again a few times until the server's copy
  agrees (bookings, duplicates, corrections), or show the admin toast
  after 3 seconds if the refreshed page hasn't arrived.
- **Deletes waiting out Undo** (a form, a response) are sent when the
  page is hidden or closed, as a `keepalive` fetch to a plain route
  (`POST /api/forms/[id]/delete`, and the existing responses delete):
  a server action's request is dropped as the page unloads. The route
  checks the origin, then runs the same action (session, workspace,
  role).
- **No browser dialogs.** `window.confirm`/`prompt` are replaced by
  `confirmDialog`/`promptDialog` (`src/components/ui/confirm.tsx`), the
  same styled dialog as Delete form, mounted once in the root layout.
  Archiving a form (one or many) and cancelling a notice now ask first.
- **Resend on a delivered owner email sends it again** (a new log row
  with a new idempotency key). It used to re-queue only failed rows,
  so for a delivered email it did nothing and showed an error. Clicks
  before it sends don't add more. The only caller is the creator's own
  Resend button.
- **Excel quote prefix** applies to any value written as text that
  reads as a formula, whatever its type (a one-item list slipped
  through).
- **Recall tokens in the creator's lists** read as the question they
  recall ("Thanks, [What's your name?]"), clipped to 28 characters, in
  the question list, map, response columns and summaries.
  Respondents still see the answer itself.
- **Tap sizes**: tap areas reach 44px by an invisible `::after` (checkbox,
  logo link, response-count links, admin switches) or by height on
  phones only (admin small buttons, selects, sort headers). Text links
  inside sentences are left as they are (WCAG 2.5.8 exempts them). The
  Plans "?" icons in AD24-13 weren't found in the code.
- **Admin 404**: the catch-all moved out of the `(portal)` group; under
  the portal's `loading.tsx` the page streamed, so the 200 went out
  before `notFound()`. Its own `layout.tsx` and `not-found.tsx` reuse the
  portal's, so the 404 still shows inside the shell with the menu
  (AR1-27), just without the loading skeleton.
- **Audit search** (migration 111) also matches the reason, the action's
  own words plus the words the trail uses for it ("switch" for feature
  switches, "notice", "approval request", "privacy request",
  "operations") and a notice's subject. Rows about a notice name it and
  who it was for.
- **Admin times** carry the zone beside each clock time ("11:07 AM
  IST"); dates alone don't.
- **Sign-out**: the button says "Signing out…" at once and the log
  write and the global sign-out run together. The "session ended" note
  now names signing out first, as it's the usual reason.
- **Customer Plan tab on a phone**: the Discard / Send for approval bar
  is pinned only once something changed, as one row (the note moves
  into the page).
- **Landscape admin**: the sidebar's name and Sign out stay pinned at
  its bottom; the 820px breakpoint stays.
- **Answered from the code, no change**: FC24-03 (the owner email shows
  the first 5 answers, by design, see 2026-11 above); AD24-10 (Free has
  payments and API access, from the pricing doc, migrations 77/80);
  AD24-02 (an erase request closes as Done through the erasure itself;
  the page now says so); AD24-11 (a second owner is the owner's call).
- **Not reproduced**: FC24-08 (Enter on an empty required answer does
  announce "This question requires an answer" and keeps focus; now
  covered in `qa-run24.spec.ts`), FC24-19 (the title box fills the card
  in Chromium; may be Firefox, which lacks `field-sizing`), FC24-12,
  FC24-13.

## 2026-12-08 — Phone builder: typing overlap and drag highlight

From `~/Downloads/haikuform-phone-typing-and-drag-fix.zip` (reported
from an iPhone):

- **The keyboard** is tracked by `usePhoneKeyboard`: open when what's
  visible is 150px or more shorter than the tallest it has been at the
  current width (a rotation starts again). That covers iOS, which
  shrinks only the visual viewport, and Android browsers that shrink the
  whole window. Focus alone doesn't count: Android lets the keyboard
  close while the field keeps focus, and the tab bar would stay hidden.
  It also writes the visible height to `--vvh`, which the builder uses
  for its height on phones (iOS keeps `100dvh` at full height).
- While the keyboard is open on a phone the tab bar and the List / Map
  switch hide, and the tab bar's bottom room goes.
- **Add question** stays sticky at the bottom of the list while every
  card is folded (QA FC11-06 asked for it to be in reach on a long
  list), but not while a question is open or the keyboard is up: then
  it sits after the last card. This keeps FC11-06 and meets the pack's
  check that it never covers an open card. The pack's own suggestion
  was to drop the sticky on phones altogether.
- A field that takes focus in the questions panel is scrolled to the
  middle of what's visible once the keyboard has opened (on the
  viewport's resize, and again at 300ms).
- **Dragging**: both lists are drawn in the order they'd have if dropped
  now (`drag-order.ts`), and a row only swaps once the pointer passes
  the next row's middle, so a taller card doesn't swap straight back.
  On a phone, and on touch in the desktop list, the dragged card has a
  2px brand border drawn as an inset shadow (so nothing shifts), a
  `#FFFAF8` fill, an orange-tinted shadow and a slight lift, in a dashed
  `#E8AA9E` / `#FBECE8` slot. With a mouse on the desktop list the
  browser's picture of the row (now the whole row, with the border)
  follows the pointer and the row left in the list is the dashed slot
  (set just after `dragstart`: hiding the row during it makes Chrome
  cancel the drag). The thin bar is gone.

## 2026-12-08 — Typeform import (import bug handover)

From `~/Downloads/Haikuform-import-bug-handover-2026-12-08.pdf`
(IMP-01 to IMP-03). A public typeform (an outcome quiz) failed with
"That typeform couldn't be read. Check it's published…".

- **Cause, for every typeform, not just that one**: the page sets
  `window.rendererData = { form: {…}, messages: {…}, … }` as a
  JavaScript object (bare keys, single-quoted strings, `undefined`), so
  `JSON.parse` of the whole thing always failed; and the backup,
  `api.typeform.com/single-embed/{id}`, now answers 404. Checked with
  the page and both addresses fetched from here on 8 Dec.
- **Fix**: each `form:` value in that block is read on its own by
  matching brackets outside strings (the form itself is JSON), and the
  first that holds a definition wins. The backup is now
  `api.typeform.com/forms/{id}`, Typeform's public read address, which
  answers for a form anyone can open and refuses a private one.
- **Logged**: a failed import writes one `import_failed` line (the step;
  for a typeform its id, the page's and the backup's statuses and sizes;
  a parser or build error's stack). No answers or personal data.
- **Messages**: "couldn't be opened. Check it's published…" only when
  Typeform refused; "opened, but its questions couldn't be found" when
  both answered without a definition; "something in it couldn't be
  converted" when the parser or the draft builder throws.
- **Outcome quizzes**: the questions, the group (as a statement) and
  every ending come over; the counting is one note ("picks one of N
  outcome endings by counting answers…") instead of a line per counter
  variable, and repeated "add" actions are one counted note. The
  ending Typeform shows by default stays the default ending, as before.
  `_*bold italic*_` markers are cleaned like `*bold*`.
- **IMP-03**: a link without a scheme gets `https://` before it's
  checked; anything that still isn't a Google Forms or Typeform link is
  refused as before.
- **IMP-02**: the phone sheet links to the import on Templates; the
  desktop dialog now has the same link under the three starts, rather
  than a fourth start with its own field (the import is a different
  action from the dialog's form).
- **Tests**: synthetic fixtures in the real page's shape
  (`tests/fixtures/import/typeform-outcome*.{html,json}`), not the
  third party's form.
- **Also (QA FC24-01 race)**: a delete sent as the page goes can land
  after the reloaded list is drawn, so it showed again. The tab now
  remembers such deletes for 30 seconds (`sessionStorage`), the next
  list keeps them hidden, and it refreshes once.
- **Publish errors** are logged as `publish_failed` with the message and
  code (they were swallowed). A local test saw publish fail three times
  on one build with no database error and pass on every run after a
  rebuild; if it comes back, this line names the cause.

## 2026-12-10 — Tech issues of 9 Dec (migrations 112, 113)

`~/Downloads/Haikuform-tech-issues-2026-12-09.pdf`: 13 bugs fixed in the
owner's order. NF26-28 (the sidebar's Forms count after deletes) waits
for the owner and is untouched; NF26-22 and NF26-26 stay as they are.

- **NF26-02, publish failing until a retry**: no production logs could
  be read, so the cause isn't confirmed. Publishing now tries again
  twice (600 ms apart) after an error that means "busy or dropped"
  (serialization, deadlock, lock or statement timeout, connection
  errors, PostgREST 000-003, fetch failures). Other errors go straight
  back. Messages: a paused workspace says so; a busy server says
  "Nothing was lost: please try again in a moment". `publish_failed`
  still logs the error.
- **NF26-14**: a question no path reaches no longer blocks publishing.
  It's a flow-map issue and the "You can still publish" card stays
  (owner's choice).
- **NF26-06, formula box**: answers and calculations show as chips,
  "@" or "q3" opens a picker, Backspace takes out a whole chip, × ÷ −
  show as the keys do, and a deleted question is a red "Missing
  question" chip (`{q:ID}` in the text, which the parser reads, so
  nothing is lost when the formula is edited).
- **NF26-07, test answers**: each first option and 1 for numbers (kept
  within a minimum and maximum), and "Edit test answers" lets the
  creator pick their own (builder only, not saved).
- **NF26-08**: dividing by a question warns even when it's required,
  unless its minimum is above 0 (or maximum below 0), it's a rating, or
  none of its option values is 0 (owner's choice). Dividing by a
  written 0 is said with no fix offered.
- **NF26-09**: a calculation's name is saved on leaving the field or
  Enter. A refused name puts the old one back and says why. It's no
  longer lowercased as it's typed.
- **NF26-10**: a long flat sum doesn't count as nesting (it evaluated
  to 0 past 20 terms). A formula is limited to 1,000 characters and a
  number to 15 digits, each with its own message. A 1,200-character
  paste is refused in about 30 ms, with no freeze.
- **NF26-11**: endings' title and description have the "@" picker,
  and calculations go in as `{{calc:name}}`.
- **NF26-03**: Purchase starts on only for a form that takes a payment,
  with a note if it's on for a form that doesn't.
- **NF26-04** (owner: both): "Copy from another form" is always in the
  menu (disabled with a reason when no other form has Meta). The fields
  show the copy straight away, so Save doesn't put the old values back.
  "Email from", "Phone from" and "Name from" pick the question each
  detail comes from (migration 112, `meta_capi_settings.question_map`).
  Unset means the first that fits, as before. The map isn't copied
  between forms, because question ids differ.
- **NF26-16, NF26-30** (numbers behind): the 15-minute roll-up is
  still scheduled, and opening Question by question (or the new read
  API) also rolls up that form, at most once a minute per form
  (migration 113: `roll_up_step_stats(p_from, p_form_id)`; the cron's
  call is unchanged).
- **NF26-29** (owner: limit Starter): Starter sees the form's totals
  and the first two questions, then the spec's upgrade card ("See where
  people leave, question by question"…). `GET /api/forms/[id]/analytics/steps`
  is the spec's read API: every question on Pro, two with
  `"locked": true` on Starter, 403 on Free.

## 2026-12-11 — P1 features, spec 5: open on a set date (migration 114)

Pack: `haikuform-p1-features-new.zip` (17 specs, 11 Dec 2026; it
replaces the 6-spec pack of 10 Dec, whose specs 3–6 are unchanged).
Built in the README's suggested order, starting with this one.

- **Where it's stored**: `forms.opens_at`, `schedule_tz` (display
  only) and `not_open_title / message / button_label / button_url /
countdown`, beside the closed-screen columns, not in the form
  definition as the spec suggests: like the close date, it takes
  effect on the live link without republishing. Constraint
  `forms_opens_before_closes`.
- **Server is authoritative**: `availabilityOf` checks taken-down
  (suspended, paused, archived) first, then scheduled, then closed,
  then full. Start, autosave and submit return 403
  `{error:{code:"form_not_open", message, opensAt, serverNow}}` (the
  house error shape, not the spec's flat one). A trigger
  (`responses_not_before_form_opens`) also refuses inserting or
  completing a non-test response before `opens_at`, so a stale page or
  the API can't get round it. Builder test responses still work.
- **Status endpoint**: `GET /api/responses/status?formId=`, not
  `/f/{slug}/status`, because custom domains only pass
  `/api/responses/*` (see `src/proxy.ts`). No-store, 30 a minute per
  visitor and form. The page counts down on the device, corrected by
  `serverNow`, waits a random 0–3 s at zero, then asks; still
  scheduled means try again in 5 s.
- **Caching**: the public page is dynamic (it reads cookies and
  headers), so there is no edge copy to expire at `opens_at`.
- **Views**: a scheduled form's beacon records `scheduled_view` (once
  per visitor per 30 minutes) and never claims a view. Responses shows
  "N visits before opening, not counted" under Views.
- **Search**: noindex and no question text before opening (only the
  not-open screen is sent); `sitemap_forms()` leaves it out.
- **Time zones**: picked once for the card and used for both opening
  and closing (the close date was read in the browser's zone before).
  Old names that Chrome still reports ("Asia/Calcutta") are saved and
  shown under today's names. Dates are Indian English when the owner's
  zone is Asia/Kolkata, since workspaces have no currency setting;
  otherwise the visitor's locale.
- **Opening email**: sent by the once-a-minute `/api/cron/emails` job
  to the owner and the teammates picked for response emails, even if
  response emails are off. On by default; "Email me when it opens" in
  Integrations → Email (`notification_settings.opening_email`). Each
  opening is claimed (`opened_notified_at`) before sending; moving
  `opens_at` clears it. Openings over a day old aren't announced.
  Counts against the plan's emails. The spec's "existing close email"
  doesn't exist and isn't added.
- **API**: `GET /api/v1/forms/:id` adds `opens_at`, `closes_at` and
  `status` (`draft`, `scheduled`, `closed`, `paused`, `archived`,
  `open`). `PATCH` (forms:write) takes `opens_at` and `closes_at`;
  422 `invalid_schedule` when it would open after closing or a new
  time isn't in the future.
- **Not built** (pack's open items): "Tell me when it opens" emails.

## 2026-12-11 — P1 features, spec 4: slider field (no migration)

- **Type and settings**: `slider` in `QUESTION_TYPES`; settings as the
  spec, except the end labels are `leftLabel` / `rightLabel` (as on the
  opinion scale) rather than `labels: { left, right }`. `mode` is
  reserved for the range slider (not built). Maths in
  `src/domains/forms/slider.ts`: positions are `min + k × step`, rounded
  to the step's decimals.
- **Untouched is no answer**: the control keeps no value until it's
  dragged, tapped (even where the handle already sits), typed into or
  moved with a key. Required sliders keep OK disabled, as every
  unanswered required question does, so "Move the slider to choose a
  value." shows under the slider rather than after pressing OK.
- **Server**: `validateAnswer` checks the value is on a step within the
  range. A bad value is refused with the existing `400 invalid_answer`
  and the question in `errors`, not the spec's 422: every other answer
  error already uses 400, and integrations depend on it.
- **Formats**: INR uses Indian grouping (₹25,00,000), USD Western.
  A currency's symbol is the prefix unless one is set. CSV, Excel and
  Google Sheets get the raw number; the table, response, PDFs, emails
  and recall get the formatted value.
- **Logic and calculations**: a number everywhere (is, is not, more
  than, less than, between, answered). Untouched counts as 0 in
  calculations, as for number questions.
- **Prefill**: a link value only places the handle (snapped to a step)
  unless "Prefilled values count as answers" (`prefillCounts`) is on.
- **Summary**: average, median, lowest and highest in the slider's
  format, and a 10-bucket histogram.
- **Webhooks and API**: answers stay raw values keyed by question id
  (the number), as for every type, rather than the spec's
  `{ type, value }` wrapper, which would change the payload for all
  types. The type is in the form's schema.
- **Ticks** show for 11 positions or fewer; otherwise the minimum and
  maximum sit under the ends with the labels.

## 2026-12-11 — P1 features, spec 2: video or GIF on questions (migration 115)

Phase 1 (links and GIFs) only; uploaded video files wait for the R2 move.

- **Data**: `media` (picture, GIF or video link) on every question and
  on endings, as the spec's union, except that pictures and GIFs keep
  URLs (`url`, `posterUrl`) rather than file ids: builder images have
  always been public storage URLs. The older `image` field and the
  welcome screen's own picture are not migrated; `mediaOf()` reads them
  when there's no `media`, and the builder writes `media` (clearing
  them) on the next change. No stored form changes.
- **No thumbnail URL is stored** for videos: posters always come through
  `/api/responses/media/thumb/{provider}/{id}` (under `/api/responses/`
  so custom domains serve it too), which looks the poster up itself, from
  the provider's own image host only, and is cached for a week (the one
  API path the proxy lets cache). Title and length are stored from oEmbed.
- **Hold Next** listens to the players' own postMessage protocols rather
  than loading the YouTube IFrame API and Vimeo SDK scripts, so no
  provider script runs on the page and the CSP needs only `frame-src`.
  Any message from the player counts as "loaded"; silence for 10 s
  after play releases the hold. It needs a play: before that, Next
  waits. It isn't enforced by the server.
- **Muted autoplay** waits for a tap on mobile data or Data Saver
  (`navigator.connection`); browsers without that API autoplay muted.
- **Classic layout** shows media above each question whatever its
  layout, and doesn't hold Next (a page of many questions has no single
  video to wait for). Endings take the same layouts as questions.
- **GIFs**: up to 8 MB, uploaded as they are. The bucket's one size
  limit rises to 8 MB (migration 115); the builder still keeps other
  pictures to 5 MB. The first frame is made on the server with sharp.
  Builder pictures don't count against storage today, so neither do
  GIFs ("like any image"). Duplicates and templates keep the same URLs,
  as pictures always have.
- **GIF library search**: not built (needs a key; upload is enough for
  phase 1).
- **A GIF with no text alternative** joins the existing "Publish with
  issues?" dialog: a warning, not a block.
- **Response view and PDFs** add "(video)" or "(GIF)" after the title;
  emails don't.
- **Import**: Typeform YouTube, Vimeo and Loom attachments come over as
  video media; Typeform pictures don't (they're on Typeform's servers,
  which forms can't load), with an import note. Google Forms videos are
  left out as before.
- **Tests** use a stand-in for the providers (`VIDEO_PROVIDER_BASE`) and
  fake players in the browser, so no test reaches YouTube, Vimeo or Loom.

## 2026-12-11 — P1 features, spec 6: WordPress plugin (no migration)

The plugin lives in `wordpress/haikuform/` (WordPress coding standards,
so outside this app's ESLint and Prettier; checked with Plugin Check,
which reports no errors or warnings on WordPress 7.2). Its test site is
`wordpress/test/up.sh`, and `tests/e2e/wordpress.spec.ts` runs against
it (skipped when it isn't running).

- **Today's names, not the spec's**: forms are at `/f/<slug>` (not
  `/to/`), the embed script is `/api/embed/sdk.js` with `data-haikuform`
  attributes (not `/embed.js` and `data-hk-form`), and oEmbed is
  `/api/oembed` (under `/api/`: no session, no page CSP). The script
  and its event endpoint now also pass the proxy on custom domains, so a
  custom-domain form loads from that domain alone.
- **Which hosts a link may use**: the embed script comes from the
  form's own host, so a post author could otherwise make a page load a
  script from anywhere. Haikuform's address always works; a custom
  domain works once it's under Settings → Haikuform → Form domains, and
  connecting adds the workspace's domains by itself (from the forms
  list's links). Until then a visitor sees nothing and an editor sees
  "… isn't one of your form domains yet".
- **Haikuform's address in the plugin** is the `HAIKUFORM_APP_URL`
  constant: today's production address, overridable in wp-config.php.
  Set it to the final domain before submitting to WordPress.org.
- **Connect with one click** isn't built: the spec allows shipping
  with paste-a-key first. Share → WordPress makes the key (read forms
  only, "WordPress – {site}", owners and admins, the plan's key limit
  applies: 2 on Free).
- **Triggers**: click, load (a delay of 0), delay and scroll. The embed
  script has no exit trigger, so none is offered.
- **Hidden fields**: page details are `page_url`, `page_title` and
  `utm_source`/`medium`/`campaign`/`term`/`content`; the logged-in
  visitor's are `name` and `email` (off unless ticked, and the block,
  settings and readme say it's personal data). The script puts them on
  the form's link and the form keeps only the hidden fields it
  declares (the script can't know them without a request). The form
  page's own parameters (`embed`, `theme`, `preview`, `lang`, `v`,
  `fc_*`) can't be set this way.
- **Editor preview**: `?embed=1&preview=1` is a look-only mode of the
  live form: no view and no step analytics, and the editor shows it
  where it can't be clicked. Anyone could add it to skip counting their
  own view, which costs nothing.
- **The block's editor script has no build step** (plain JavaScript on
  WordPress's packages, dependencies in `edit.asset.php`) instead of
  `@wordpress/scripts`: no second toolchain, and WordPress.org gets
  readable source.
- **Analytics**: `embed_source: "wordpress"` is stored on the embed's
  impression and open events (the "view event" of an embed); the Share
  page shows the last 30 days' WordPress impressions. oEmbed embeds are
  tagged too (the plugin adds `source=wordpress` to the oEmbed request).
- **The overlay's close button** is 44 px for every embed, not only
  WordPress ones (the spec's phone check).
- **One host per page**: the first embed script on a page runs and any
  other is ignored, so a page shouldn't mix forms on Haikuform's
  address and on a custom domain.
- **The API's forms list** gained `name`, `slug`, `status`, `url` and
  `updated_at`, `?search=` and `?limit=`; `title` stays. `status`
  doesn't count response caps (it would need every form's responses).
- **Elementor widget**: tested in Elementor 4.4.3 (container layout):
  a visitor gets the same embed as from the block, and the editor
  shows a still, look-only preview (the editor doesn't run page
  scripts). The e2e test skips it when Elementor isn't installed.
- **White-label (spec 3)**: its settings help should say the plugin is
  called Haikuform in WP admin and visitors never see it.
- **Release** (not done here): check the `haikuform` slug and trademark
  advice, set `HAIKUFORM_APP_URL` and the readme's links to the final
  domain, take the WordPress.org screenshots on production, add the
  `SVN_USERNAME`/`SVN_PASSWORD` secrets, then push a `wordpress-v1.0.0`
  tag (`.github/workflows/wordpress-plugin.yml` deploys it with the 10up
  action). Someone must watch the WordPress.org support forum.

## 2026-12-11 — P1 features, spec 1: client workspaces and the Agency plan (migration 116)

- **The agency is its owner's workspace** ("agency home", `workspaces.kind
= 'agency_home'`). Putting a workspace on the Agency plan starts the
  agency (`agencies`, status `active`); the plan ending, or moving off
  Agency, ends it. Client workspaces are ordinary workspaces with
  `kind = 'client'` and `agency_id`; they carry plan `agency`, and a
  trigger keeps them on whatever plan the home has.
- **The agency team is the home's members**, copied into each client
  workspace as `workspace_members` rows marked `via_agency_id`. A
  trigger keeps them in step; only the database may write those rows
  (`guard_agency_memberships`). Members can be limited to chosen
  clients (`agency_members`, `agency_member_workspaces`). The owner,
  admins and members with "all clients" always have access, so "chosen
  people" in the New client dialog only affects members limited to
  chosen clients. Client users (invited into one client workspace) see
  only that workspace: the agency, its other clients and its usage are
  invisible to them (checked table by table in the integration test).
- **Slots**: the plan includes 10 client workspaces (3 during a trial
  that isn't paid for yet). Extra slots cost $9 / ₹799 a month each,
  12 × that yearly. Staff give more with the plan override "Client
  workspaces included". Archived and handed-over clients free their
  slot. Creating, restoring and attaching take a slot under a lock, so
  two quick clicks never overshoot.
- **Slot billing.** Stripe: a second subscription item; more slots are
  invoiced at once (`always_invoice`, `pending_if_incomplete`), fewer
  take effect at once with no proration or refund. Leaving Agency drops
  the item; changing monthly/yearly reprices it. Razorpay can't add an
  item, so it's an "Agency + N" plan swapped with a PATCH (more: now;
  fewer: at the cycle's end). When that fails (UPI and some e-mandates
  can't change amount) the screen says to ask support.
- **Shared limits.** Responses, emails, AI credits, address suggestions
  and storage are pooled across the agency (`pooled_usage`,
  `pooled_storage_bytes`), counted per workspace for the Clients page's
  meters. Warnings go to the agency's owner. Client users' Plan page
  says "Managed by <agency>" with its support email instead of plans.
- **Archive** makes the workspace suspended: read-only, its forms say
  they're no longer available, data kept. **Delete** only 30 days after
  archiving, by typing the exact name; files are queued for deletion.
- **Handover**: a link for one email address, 14 days, stored hashed.
  The client picks Free or a paid plan and pays for it; when the plan
  starts the workspace becomes theirs (`kind = 'standard'`), the slot is
  freed and the agency team leaves, unless "keep the team as editors"
  was ticked. Nothing changes until then; the agency can cancel.
- **When the agency ends**, clients become Free workspaces owned by the
  agency's owner; the team stays as editors. 14 days before a cancelled
  Agency plan ends, the owner gets one email listing the clients.
- **Attach an existing workspace**: only one the agency's owner owns,
  on its own plan. Its old subscription is cancelled (Stripe now with
  proration; Razorpay at the cycle's end).
- **Templates for all clients**: a template in the agency's own
  workspace can be shared with every client workspace
  (`visibility = 'clients'`); clients start forms from it but can't
  change it. The global gallery is already everyone's.
- **New client "start from"**: blank, a brand theme (copied), or forms
  (drafts copied, nothing else). No workspace slug field: the app has
  no workspace URLs. No client logo yet.
- **Address suggestions** start after 3 characters and a 300 ms pause,
  with a session token; each picked address logs how many searches it
  took (`places_session`), to check the real cost. Quotas: new sign-ups
  at once, existing paid workspaces keep the old allowance until their
  renewal (or 30 days).
- **API**: `GET /api/v1/workspaces` with the new `agency:read` scope,
  only for keys of an agency's own workspace. Agency API limits are the
  Business values.
- **Phone**: the account row in the menu opens "Switch workspace"
  (56 px rows, search from 8 workspaces); Clients replaces Templates in
  the bottom tabs of an agency's own workspace.
- **Staff**: the workspace page says whether it's an agency or a client
  and shows slots; Plans lists every agency.
- **Deferred**: white-label, client logins and client logo (spec 3);
  moving forms between workspaces (spec 12).
- **Production database network access** (11 Dec 2026, at the team's
  request): direct connections are no longer limited to listed
  addresses, because the addresses running migrations change. SSL stays
  required and the database password is the protection; keep it long,
  rotate it if it may have leaked, and restore the address list if a
  fixed address (a CI runner or office) becomes available.

## 2026-12-11 — P1 features, spec 3: full white-label, phase A, the respondent side (migration 117)

Spec 3 ships in three phases, as it says: A, the respondent side; B,
emails from the agency's own domain; C, client sign-in on the agency's
domain. This entry covers A.

- **Settings live on the workspace** (`workspaces.white_label`, a JSON
  object: on/off, product name, mark and logo, button colour, support
  email, help link, terms and privacy links, and on the agency's own
  workspace "use these settings for new client workspaces"). A trigger
  drops any write to it from a signed-in user or the anonymous key, so
  only the server writes it, after checking the person.
- **Who manages it**: the agency's team admins only. That's an owner or
  admin of the agency's own workspace, or an admin who is in a client
  workspace through the agency. A client's own users never see the tab,
  even an admin of their own workspace (`canManageWhiteLabel`).
- **In effect** only when it's on and the plan includes the new feature
  `white_label` (Agency only; staff can grant it with a plan override).
  Turning it off, or leaving Agency, brings Haikuform's branding back on
  the next page load. Custom domains keep working either way.
- **New clients**: when the agency's own settings say so, a new client
  workspace starts with a copy, its own from then on. Existing clients
  aren't changed.
- **Button colour** must give white text 4.5 : 1 (WCAG AA). The server
  refuses one that doesn't and suggests the nearest darker colour that
  passes; the settings page shows the ratio as you type.
- **What respondents no longer see** on a white-label workspace's forms:
  the "Made with Haikuform" badge, Haikuform in the page title, icon,
  link preview (`og:site_name` is the product name; the icon is the
  agency's mark, else blank), the payment and not-found pages, the
  tracking globals (`window.__formsTrack`, events `form_start` etc.),
  the iframe messages (`form:height`) and the embed code: Share gives
  `data-form` and `/embed.js`, a copy of the embed script with no brand
  in it, served on custom domains too. The old messages keep going for
  embeds made before.
- **The root 404 page** is now a client component. Next.js sends the
  root not-found boundary along with every page, and as a server
  component its Haikuform logo was in every white-label form's page
  source.
- **PDFs** sent to respondents name the agency's product as producer.
- **What still names Haikuform**, as the settings page says: the
  respondent's address bar until the agency adds a custom domain; the
  payment provider's checkout (it shows the client's own business name
  from their Stripe or Razorpay account); DNS records and response
  headers; and, until phase B, emails and the links in them.
- **Checked by a crawl** (e2e `white-label`): every page a respondent
  can reach on the agency's domain (form, embedded, kiosk, closed, not
  open yet, paused, password, archived, missing, payment return, expired
  resume link) has no "haikuform" in its HTML, headers, title, icons,
  link preview or window globals, and loads scripts only from that
  domain.

## 2026-12-11 — P1 features, spec 3: full white-label, phase B, emails from the agency's domain (migration 118)

- **Adding a domain**: in Settings → White-label, an agency admin enters a
  domain they own (we suggest `mail.theirdomain`) and the part before the
  @ (default `forms`). The server registers it with Resend's Domains API
  and shows the records Resend returns, each with a Copy button, exactly
  as Resend names them (relative to the domain, as Resend's own dashboard
  shows them), plus an optional DMARC record we check ourselves in DNS.
- **Shared or per client**: a domain added on the agency's own workspace
  is shared by all its workspaces (`workspace_id` null). One added on a
  client workspace is that client's alone and wins over the shared one
  (an agency that resells under a client's brand gives that client its own
  domain). One domain belongs to one agency only, and each workspace (or
  the agency's shared slot) has at most one.
- **When emails switch**: only when Resend reports the domain `verified`.
  Partly verified, not started, pending, or a record that went missing
  (`temporary_failure`) all count as pending and send from Haikuform's
  address. Checks: the "Check records" button (30 per domain per hour),
  and the ops job (every 5 minutes from the database scheduler), which
  checks each domain every 10 minutes for 72 hours after it was added,
  then every 6 hours, verified ones too.
- **Which emails**: everything a white-labelled workspace sends goes
  through `workspaceEmailBrand`, which now returns a whole From header:
  respondent receipts (confirmations, custom templates, PDF documents,
  bookings), owner and teammate notifications, the form-opened email,
  and invitations to the workspace (including client users invited when a
  client is created). Before the domain verifies, or while it's paused,
  these go from Haikuform's address with the agency's sender name, and
  with white-label on that name is no longer followed by "via Haikuform".
  The handover email stays from Haikuform: it hands the client to
  Haikuform. Password resets and sign-in links for client users come with
  phase C.
- **Email bodies**: with white-label on, the standard layout shows the
  agency's product name, logo and colour (the workspace's own email
  branding still wins field by field), and custom templates' footer reads
  "Sent by {workspace}." without "via Haikuform". The form-opened email
  links to the form on the workspace's custom domain. Links into the
  dashboard stay on Haikuform's host until phase C gives the agency an
  app domain.
- **Sending health**: Resend's delivery webhook (already set up for
  bounces) now also counts delivered, hard-bounced and complaint events
  per sending domain and day, by the event's From address. Sending pauses
  when a day has **at least 3 hard bounces and more than 5%** of that
  day's emails (delivered + bounced): the spec's 5%, with a minimum so
  one bad address in a handful of emails doesn't stop a client's
  receipts. While paused, emails fall back to Haikuform's address (they
  aren't held back: receipts still matter), the agency owner gets one
  email, and an agency admin resumes sending from the settings card.
  The card shows the last 30 days. Recipients that bounce are suppressed
  as before.
- **Turning white-label off** sends from Haikuform's address at once; the
  domain stays, so turning it back on needs no new DNS. "Remove domain"
  removes it at Resend and here.
- **Tests** never call Resend: unit tests pass a stand-in fetch,
  integration tests an in-memory provider, and e2e the stand-in email
  server, which now also answers the Domains API.

## 2026-12-12 — P1 features, spec 3: full white-label, phase C, client sign-in on the agency's address (migration 119)

- **Setting it up**: Settings → White-label → "Client login", on the
  agency's own workspace only (one address per agency). The admin enters
  a subdomain they own, adds the same two records as for a form domain
  (CNAME to us, TXT `_haikuform-challenge.{host}`), and presses Check
  records; the hourly domains job checks it too. Once the TXT record is
  found the host is added to the Vercel project for its certificate, as
  form domains are. An address can't also be a form domain. Client
  workspaces see where their people sign in.
- **Routing**: the proxy looks the host up (`resolve_app_host`, cached a
  minute like form domains). A verified host serves the app with a
  request header naming the agency; `/` goes to the dashboard. White-label
  off (or the agency's plan lapsed) shows "This address is not in use".
  Never served there: pricing, developers, security, legal, gallery and
  the handover page (404), SSO sign-in, and sign-up except to accept an
  invitation.
- **The marker is signed**: Next.js renders a server action's redirect
  target (signing in, a new form) with an internal request to the
  server's own address, carrying the action's request headers. So the
  proxy signs the agency header (HMAC with a server secret) and keeps a
  correctly signed copy on such a request; any other copy is dropped.
  Browsers never see it. Found by the e2e test: without it the dashboard
  after signing in was in Haikuform's colours.
- **Sign-in**: the agency's name, mark and colour, "Sign in" with "managed
  by {agency}", its support email and legal links in the footer. Email and
  password, emailed link and two-factor work; Google is hidden (its
  consent screen names Haikuform's app). The emailed sign-in link,
  password reset and invitation sign-up confirmation are not Supabase's
  emails: the server makes the link with the Auth admin API
  (`generateLink`, which sends nothing) and emails it from the agency's
  sender (its verified domain from phase B), linking to `/auth/confirm` on
  the agency's address with a one-time token hash. So no redirect URLs
  need adding to Supabase, and the session cookie is that host's alone.
  Sign-in links and resets go only to people in the agency's workspaces;
  the page says the same either way.
- **Sessions**: cookies were already host-only, so a session on
  Haikuform's address isn't one on the agency's, and the other way round
  (tested both ways).
- **Inside the app**: only the agency's workspaces (its own and its
  clients'); someone with none there gets "No access here" and no new
  personal workspace is made. The agency's product name in titles and the
  builder, its mark or initial in the shell, its colour as `--primary` in
  both themes (with the hover computed). No upgrade links, plan chip,
  checkout, pricing links or "Compare plans"; the phone menu says "Your
  plan is managed by {agency}. Questions? {support email}". There's no
  "What's new", referral or marketing banner in the app today, so nothing
  to hide there; the help link has no place in the app yet either.
- **Links in emails**: invitations, owner notifications, digests and the
  form-opened email link to the agency's address when it has one and
  white-label is on.
- **Haikuform's link-preview image** moved from the `app/opengraph-image`
  file to the root metadata: a file is added to every page on every host,
  including the agency's sign-in page. Same image and alt text on
  Haikuform's own pages.
- **Agency team members** can use either address. Staff portal and API
  are unchanged.

## 2026-12-12 — P1 features, spec 15: default values

- **Shape**: `question.default = { value, mode: "save" | "suggest" }`
  on short/long answer, number, email, phone, link, date, choices,
  dropdown, yes/no, rating, opinion scale and slider. `value` is an
  answer in the question's own shape, or `{ kind: "today" }` on a date.
  The spec's "multi-select dropdown", "switch" and "checkbox" map to
  our multiple choice and yes/no; there's no separate type for them.
- **Checked on save**: an invalid default (outside min/max, an option
  that isn't listed, a bad email, pipes, "today" off a date) refuses
  the draft with `invalid_default` and the question's id, like any other
  invalid setting; the builder says why under the value. An empty
  default (being typed) is no default rather than an error.
- **Save mode**: put into the answers when the form opens, under
  anything resumed or from the link, so logic and calculations see it
  from the first step. The server fills it in on submit when nothing
  was sent for that question (an older page, the API). "Today" there is
  the server's date; the form itself sends the respondent's.
- **Suggest mode**: shown as the answer with a "Default" tag until
  touched. A required one, pressed OK untouched, becomes the answer and
  asks "Check this answer and press OK" without moving on; the next OK
  goes on. The OK button isn't dimmed for it, since pressing OK is how
  it's checked. An optional one left alone saves nothing.
- **Sliders**: "Starting position" is now the slider's default.
  `settings.start` on saved forms reads as a suggest default when the
  form is parsed (published versions stay as stored); a link value that
  only places the handle is a suggest default too, so it still beats
  the form's. Required still means moved.
- **Precedence**: typed > link value > saved partial answer > default.
  Link values now also win over a resumed partial answer (before, the
  saved answers won).
- **Reporting**: completed-response exports get a "(kept the default)"
  yes/no column per question with a default, after the calculation
  columns, whenever the form has one. There's no export dialog to make
  it optional, so it's simply there only for forms that use defaults.
  Analytics shows "N% kept the default" on those questions. A "today"
  default compares with the day the response was started (UTC).
- **Builder**: "Default answer" in the right panel (value, "If they
  leave it as it is", and a note when the question also has a link
  key); a "default 2" tag on the question list (not on the selected
  row, where the panel shows it); the canvas shows a saved default.
- **Duplicate blocking (spec 8)** isn't built yet; when it is, a
  question with a default can't be its match question.

## 2026-12-12 — P1 features, spec 16: switch, checkbox and multi-select dropdown

- **Two of the three reuse existing types.** The spec's first check
  assumes Dropdown already takes several answers; it doesn't, but
  multiple choice does. So the multi-select dropdown is `multi_select`
  with `layout: "dropdown"`, and the switch is `yes_no` with
  `display: "switch"`. Logic, calculations (on = 1), exports, analytics,
  link values and the API come with them; the API type stays
  `multi_select` / `yes_no` rather than the spec's `multi_dropdown` /
  `switch`, so existing integrations keep working. This replaces spec
  15's note that a checkbox maps to yes/no.
- **The checkbox is its own type** (`checkbox`), because its stored
  answer differs: the server writes `{ value: true, agreed_text,
agreed_at }`, taking the text from the form version and its own clock,
  never the browser's (an earlier tick keeps its time if it isn't in
  the future). The form version is already on the response. Unticked is
  no answer; a required one says "Please tick this box to go on" or the
  creator's message. It has no default and no link value.
- **Switch**: untouched saves `false`, done as a built-in save default,
  so logic sees "is off" from the start and the server stores false for
  older pages and the API. "Starts on" is a save default of true.
  Required means on ("Turn this on to go on."). It never moves on by
  itself, since people flip it twice.
- **Names kept**: multiple choice stays "Multiple choice" and
  "Checkboxes" in the builder; the new kinds are "Switch", "Checkbox"
  and "Multi-select dropdown", each with a "New" tag for 30 days from
  12 Dec 2026 (no lower bound, so it shows west of UTC too).
- **Phone**: the dropdown's list is a bottom sheet inside the form's
  stage (like the date picker), so it keeps the form's theme.
- **Not built**: the export option of one column per choice (there's
  no export dialog; choices stay joined by "; "), "number picked more
  or less than" logic (`count()` in a calculation covers it), and the
  fields-01 picker grid (the tags and count went into the existing
  menu). Multi-column rows wait for spec 7.
- **Imports**: Typeform yes/no → switch; legal → a required checkbox
  ("I accept"); Google Forms checkboxes with more than 8 options → the
  dropdown.

## 2026-12-12 — P1 features, spec 14: answer piping in more places

- **The label as shown is worked out again, not stored.** Published
  versions never change, and the response already keeps its version,
  answers, URL values and random seed, so filling the version's label
  template with them always gives what the respondent saw. Responses,
  exports, PDFs, emails, Sheets and connectors use the response's own
  version for this. No migration, and nothing derived is kept as truth
  (as with results and scores).
- **Payload key `shownLabels`** (the spec says `shown_labels`): the
  webhook and API payloads are camelCase (`eventId`, `submittedAt`).
- **New fields the spec needs but the schema lacked**: a question-level
  `buttonLabel` (≤60; welcome screens and statements keep their own
  `settings.buttonLabel`), `otherLabel` / `otherPlaceholder` on choice
  questions, and `placeholder` on email, phone, link and number. On a
  classic (all-on-one-page) form the page button uses the last shown
  question's button text.
- **Fallback syntax**: `{{answer:id|fallback}}`, set from the chip's
  popover rather than typed. Without one, the pipe and one space go.
- **The spec's `src/domains/recall/render.ts`** is the existing
  `src/domains/logic/recall.ts` (filling) plus `pipes.ts` (where pipes
  sit, chips, warnings); the same code runs in the browser and server.
- **Builder chips**: a box shows its pipes as chips at rest and as
  plain `{{…}}` text while it's being edited (no rich-text editor). The
  canvas title stays as it was. The spec screen's "where pipes now
  work" list and the "4 pipes" tag in the question list weren't built.
- **CSV ids** are opt-in with `?choice_ids=1` (there's no export
  dialog yet for a hidden option); analytics chart by option id and
  name each bar by its label template ("New listings in [Which area?]").
- **Imports**: Typeform `{{field:ref}}` becomes `{{answer:<id>}}` in
  titles, descriptions, choices and endings; one to a later or missing
  question is dropped. Places from specs 8, 10 and 13 don't exist yet.

## 2026-12-12 — P1 features, spec 10: hide a page or question on the live form

- **Pages are page breaks.** The builder has no page tabs; a page is
  the questions after a page break. Hiding the break hides that page;
  the first page (before any break) is hidden question by question.
  The schema gets the spec's one field, `hiddenFromRespondents`.
- **One place decides.** The logic engine skips hidden questions as it
  does questions logic hides, so the one-at-a-time and classic layouts,
  the server's walk, progress and the review screen all agree. Answers
  to hidden questions are left out of what rules, calculations and
  pipes read, and a rule whose condition reads one is skipped (its
  conditions count as not met, as the spec says), so a link value
  can't trigger logic the owner thought was off.
- **"Unless it came from prefill"** can't be proven: link values are
  read in the browser. The server keeps a value for a hidden question
  only when the question takes link values and the value is a valid
  one; anything else is dropped. A crafted request can do no more than
  a crafted link.
- **"Hidden since"** is worked out from the published versions (the
  first version of the latest run that hides it), not stored, so the
  draft and the live version never differ by a date.
- **"N changes to publish"** counts questions and endings added,
  removed or edited, plus one for anything else (logic, design,
  settings). There was no change count before; it shows whenever the
  draft differs from the live form.
- **Answer counts** for the banner are fetched for the hidden question
  only, as the signed-in member (RLS).
- **Duplicate blocking (spec 8)** isn't built yet; its "pick another
  question" rule goes in with spec 8.
- **The last shown question** can't be hidden in the builder, and
  publishing is refused (`all_hidden`) if a draft somehow gets there.

## 2026-12-12 — P1 features, spec 8: duplicate response blocking

- **The setting is on the form row** (`forms.duplicate_blocking`), not
  in the schema, because the spec says changes apply without
  publishing. The matched question is looked up in the version the
  response was served from; a question that's missing there, not
  required, or hidden (spec 10) matches nothing, and the settings panel
  and the builder say so.
- **Fingerprints are an HMAC**, keyed per form with a key derived from
  `APP_SECRET`, rather than `sha256(form_id + value)`: phone numbers
  and IPv4 addresses are few enough that a plain hash could be reversed
  by trying them all. The spec's "per-form salt" for IPs is the same
  key. Changing `APP_SECRET` would make earlier fingerprints stop
  matching (repeats get through; nothing is wrongly blocked).
- **The race is closed in the database**: the submit passes the
  fingerprint to `complete_response_atomic`, which takes an advisory
  lock on form + kind + fingerprint, checks, and completes in one
  transaction. Same browser keeps its earlier check by visitor id (as
  "one response per browser" did).
- **Nothing of a blocked attempt is kept**: the response row (answers,
  uploads) is deleted and a masked note goes in `blocked_repeats`. So a
  blocked attempt never counts as a start, a partial, or a webhook, and
  the browser discards its per-question visit (a "drop" step event), so
  it isn't a drop-off either. Its page view still counts as a view: it
  was one, and views aren't tied to a response.
- **Choosing a question covers earlier answers at once**: saving the
  setting fingerprints the latest 20,000 answers to that question.
  Same IP can't do that (addresses were never kept), so it counts from
  when it's turned on.
- **Count partial responses** applies at submit and in the early
  check, where this visitor's own unfinished response can be left out.
  At load (Same browser, Same IP) only finished responses block, so
  someone coming back to finish isn't turned away by their own draft.
- **The early check** runs when the respondent moves past the matched
  question, in both layouts (the spec's "leaving page 1" for classic
  forms; every question is a page in one-at-a-time forms). It sends
  only that answer.
- **Members can always test**: a signed-in member of the workspace is
  never blocked and leaves no fingerprint. There's no "test" mark on
  responses today, so none is added; Preview never reaches the server.
- **Kiosk mode** never blocks by browser or IP (many people, one
  device); Same answer still applies.
- **The message page** reuses the closed-form screen with a tick, in
  the form's theme, under the form's title; its text is the owner's
  message with pipes filled from the answers given so far (fallbacks
  at load).
- **"One response per browser"** moved to Same browser by migration
  120, with its old message kept as the custom message, so nothing
  changes for those forms. Templates that set it now create the form
  with Same browser on; the builder's toggle became a link to Settings.
- **Not built**: several methods at once and "edit your earlier
  answer" (spec: later); a `response.blocked` webhook event (spec:
  later). Trash (spec 11) must drop fingerprints when it lands.

## 2026-12-12 — P1 features, spec 9: logic that requires, makes optional, shows and hides pages

- **Names follow the schema's own style**: `require_question`,
  `optional_question` (`questionId`), `show_page`, `hide_page` (`pageId`,
  the page break's id). The spec's `kind`/`page` sketch is the same
  thing in another spelling; the API changelog lists ours.
- **The trigger doesn't limit them**: these actions describe a state, so
  a rule "after Budget" that requires Phone holds whenever its condition
  does, wherever it's listed. The editor says so under the first such
  action and writes the rule as "While …".
- **Conditions are checked against the answers and variables as they
  are at that moment** (the same context as show conditions). Rules read
  answers, never each other's results, so nothing loops. On the server
  "required" is worked out with the final answers.
- **The first page can't be hidden**: it has no page break to name. Only
  pages after a page break are offered.
- **A missing answer is `422`** (was `400`), with `question_id` added to
  the existing body; the code stays `missing_required` /
  `invalid_answer` rather than the spec's `required`, so the form's own
  error handling and earlier clients keep working.
- **Limits are save-time checks** (`analyzeLogic` errors, so the editor
  lists them under Check and the server refuses the save), not part of
  the stored schema's shape: published forms with more rules still load
  and run, and must be trimmed to 100 before their next save.
- **Answers on a hidden page** stay in the browser and aren't sent; the
  server also keeps only answers on the path, so an answer saved while
  the page was shown is removed when the response is completed.
- **Responses, CSV and analytics** needed no change: unanswered
  questions are already empty (not "skipped"), and a question never
  viewed isn't a drop-off.
- **Templates and import**: rules are saved in templates as they are;
  Typeform's required logic isn't imported (the importer doesn't map it).
- **Not done**: the AI rule drafter doesn't propose the new actions yet.

## 2026-12-12 — P1 features, spec 11: Trash with 30-day restore

- **Responses move out of `responses` while in Trash.** Forms and
  folders keep their rows with `deleted_at`/`deleted_by` (row-level
  security now hides them from members), but a trashed response is
  copied, with every row that references it, into `trashed_responses`
  (service role only) and deleted. So no count, chart, export, API call,
  automation or duplicate check (spec 8: its fingerprints go too) can
  see it, without a `deleted_at` filter in 90 queries. Restoring puts
  the rows back as they were; the rows to copy are found from the
  foreign keys, so tables added later are covered. A restore doesn't
  count the responses again (they're in the month they were sent) and
  skips the checks for new responses (archived, paused, not open yet).
- **`trash_items`** is what the page lists: one row per delete (a form,
  a folder with its forms, or a batch of responses). Row-level security
  shows admins all of the workspace's, editors their own deletes, and
  viewers nothing; restoring and deleting for good use the service role
  after the caller's own session has found the item.
- **Screen trash-01 shows Templates and Assets**; the spec's text says
  forms, responses and folders, which is what's built. Deleting a
  template or an asset is unchanged.
- **A folder goes with its forms** (spec: "Folders, with their forms";
  before, its forms moved out). A form deleted on its own earlier stays
  a separate item. A form restored alone, or whose folder was deleted
  for good, comes back at the top level.
- **Plan limits**: forms are unlimited on every plan, so a restore has
  no form limit to check.
- **Integrations come back off**: webhooks, Zapier/Make/n8n/Slack,
  HubSpot, Google Sheets, connected apps and the Meta Conversions API.
  Their names are kept on the form (`forms.reconnect_after_restore`)
  and shown on its Integrations page until dismissed, and in the restore
  toast. Spec 12 (moving forms) should reuse this.
- **Webhook events** `form.deleted`, `form.restored`, `response.deleted`,
  `response.restored` are opt-in per endpoint (like F-53's), on every
  plan, carrying ids and times only (never answers). `form.restored` is
  sent at once, just before the restore turns the endpoints off; a
  form deleted for good sends nothing (its endpoints go with it).
- **More than 10,000 responses**: the table asks for an export, then an
  admin can delete them for good (up to 50,000 a go). Editors can only
  send up to 10,000 to Trash.
- **API**: `DELETE /api/v1/forms/:id` (`forms:write`) and a new
  `responses:write` scope for `DELETE /api/v1/responses/:id`; both go to
  Trash, `?permanent=true` deletes for good (also something already in
  Trash). A key's deletes say "API key “Zapier”" in Trash.
- **Deleting for good straight away**: creators' data requests (they
  already deleted for good) and the admin portal's privacy erasure,
  which now also erases matching responses in Trash. The admin portal
  has no other delete for forms or responses.
- **The daily job** is the existing retention cron: items over 30 days
  are deleted for good, 1,000 at a time, files first. Files stay in
  storage, and count, while in Trash.
- **Forms deleted before Trash** (in the last 30 days) are listed by the
  migration; older ones were already being purged.

## 2026-12-12 — P1 features, spec 7: multi-column layouts

- **Only rows of two or three are stored** (`schema.rows`), not one row
  per question: a question in no row is a row of its own. The spec's
  migration ("every page becomes rows of one item") is then a no-op,
  and existing forms can't change. The API's `layout.rows` lists every
  row, rows of one included, as the spec asks.
- **Rows live beside the questions, not on them**, and a row's
  questions must be next to each other in the form's order on one page.
  So the form's order stays the reading order for the one-at-a-time
  layout, logic, CSV, PDFs, emails and screen readers, with nothing
  else changed. Every save goes through `parseFormSchema`, which keeps
  only rows that hold (instead of refusing the save): a question moved
  to another page or between others, deleted, or changed to a long
  answer leaves its row; deleting the middle one of three leaves the
  other two side by side. The builder does the same on every edit.
- **Which questions can share a row**: the spec's list, plus single and
  multiple choice lists of up to 6 options shown as a list (the spec
  rules out "choice lists with more than 6 options"). There is no
  calculator question type: calculations show on statement screens,
  which are full width. Checkboxes (spec 16) are long text, so full
  width.
- **The page view**: the builder's canvas edits one question at a
  time, so the spec's page screen (cols-01) is a third Build view,
  "Page", beside List and Map, offered in the classic layout on a wide
  screen. It shows a page as rows, drags onto a question's left or
  right edge, or into a gap between rows ("its own row"), and a row's
  handle opens Row settings. Each question's settings get a "Side by
  side" section with **Put beside the question above** and **Move to
  its own row** (the keyboard way) and the row's settings; the phone
  builder has both in the question's menu.
- **Phones**: "Always stack" stacks while the form card is narrower
  than 560 px (phones; a 768 px tablet card is wider). "Side by side if
  they fit" works out the width each row needs from its columns,
  widths and smallest width. Both are container queries on the form's
  page, so embeds (WordPress included) behave the same.
- **Errors**: instead of reserving an empty error line under every
  input, a row's questions share a CSS subgrid (title, input, error):
  an error under one column grows only the error track, so the other
  column's input doesn't move, and there's no blank line when nothing
  is wrong.
- **Templates and copies** keep rows (the id refresh now maps a row's
  `items`). Imports stay one per row, as specified.

## 2026-12-12 — P1 features, spec 13: media embeds and content blocks (migration 122)

- **A block stores a provider and an id, never the pasted URL** (the
  spec's data model has `url`). The schema checks each id against the
  service's own id form, and the player address is built from it, so a
  form can only ever frame each service's official embed page. Short
  links (vm.tiktok.com, spoti.fi, spotify.link, on.soundcloud.com,
  pin.it, fb.watch) and Bluesky handles are followed on the server when
  the link is added, only ever onto the same service's domains, at most
  five hops; what's stored is the id they lead to.
- **The 17 services' embed pages**: YouTube (no-cookie), Vimeo (dnt),
  Loom, TikTok `embed/v2`, Twitch (player and clips, `parent` is the
  form's own host), Spotify, SoundCloud's widget, Apple Music and
  Podcasts' embed hosts, X `platform.twitter.com` (dnt), Instagram
  `/embed/captioned`, Facebook's post and video plugins, LinkedIn
  `embed/feed/update`, Threads `/embed`, Bluesky `embed.bsky.app`,
  Reddit `embed.reddit.com`, Pinterest's `ext/embed.html`. Only form
  pages allow these in `frame-src`; the builder's policy is unchanged,
  so its Preview shows the facade and says the player loads on the live
  form.
- **Previews and pictures** come from each service's official oEmbed
  endpoint when the link is added (account, title or a text post's
  first line, and whether there's a picture), and the picture is served
  by `/api/responses/media/thumb/{provider}/embed?id=…` (ids can hold
  "/", so the id is in the query), cached a week. Twitch, Apple and
  LinkedIn have no open oEmbed: their facade shows the service's name
  and, where the link has one, the account. Instagram, Facebook and
  Threads need a Meta app token (`META_OEMBED_TOKEN`, server only);
  without it they fall back the same way. A page is never scraped.
- **"This post isn't available"**: the oEmbed answer 400/401/403/404/
  410 means gone; anything else (slow, rate limited) proves nothing and
  changes nothing. The result is kept in `embed_checks` (provider, id,
  available, checked_at), a fact about a public post with no workspace
  in it, service role only. Checked when the link is added and daily in
  the retention cron for every published form (oldest first, 300 a run,
  5 at a time); checks for posts no form uses are dropped after 30 days.
  The live form shows the message; the builder flags the block.
- **Unfinished blocks save in a draft** (a media block with no link, a
  picture with no file, an empty text) so the builder can autosave while
  someone fills them in. The live form skips them, and publishing is
  refused with "Question 2 has a media block with no link. Finish it or
  remove it, then publish." A picture's alt text is required to publish.
- **Pictures**: uploaded like question media (theme-assets bucket),
  stored as the file's address. The brand kit (spec 12) isn't built
  yet; it can add a picker later without a schema change.
- **Text** uses the same light formatting as notices (bold, italic,
  links, "- " lists, paragraphs) and pipes answers (`{{answer:id}}`).
  Translations don't cover block text yet: a translated form shows the
  default language's blocks.
- **Plans**: blocks under questions are every plan. A media block on an
  ending needs Pro (`ending_media`, migration 122 adds it to the plans
  table); text, pictures and dividers on endings are every plan. As with
  other plan features, it's checked at publish, and a form published
  before a downgrade keeps working as published.
- **Respondents**: blocks sit between the description and the answers,
  16 px apart, in the one-at-a-time and classic layouts and on endings.
  Tall posts are capped at 70% of the screen and scroll inside; the
  facade's picture at 420 px. In the one-at-a-time layout, when blocks
  push the answer below the fold an "Answer below" button scrolls to it
  (translated into the 11 languages). The iframe has the spec's sandbox
  and referrer policy, plus an "Open on {service}" link.
- **Builder**: "Under the title" in the right panel for questions,
  welcome and statement screens, and endings: the list (drag, or
  Alt+arrows, to reorder), an "Add under the title" menu, and the
  selected block's settings (Link with the 17 services, Size, or Text,
  or Image with alt text and fit). Up to 6. The question list shows
  "3 blocks". An Instagram (or other non-video) link in the Video box
  offers "Add it as a content block instead".

## 2026-12-13 — P1 features, spec 17: ending page touches

- **Celebration** per ending: Confetti, Tick (the default, so endings
  made before keep their tick), Icon (16 lucide icons, picked in the
  panel) or None. The tick draws in over 600 ms. Confetti is a small
  canvas script (`components/runtime/confetti.ts`, under 5 KB, its own
  chunk loaded only when such an ending shows) in the theme's button
  colour and two lighter tints, about 2 seconds, then the tick, no
  loop, no sound. It sits on the page under the ending's content
  (`pointer-events: none`, `aria-hidden`), so pieces fall behind the
  text and the button and never take a tap. With
  `prefers-reduced-motion: reduce`, no confetti and a still tick. The
  builder's canvas shows still pieces around the tick; Preview plays it.
  White-label forms use their own theme's colour.
- **Button**: the existing `buttonLabel` and `redirectUrl` are the
  button's label and link, so nothing migrates. The panel caps the
  label at 40 characters and takes only https links (a bare
  "sahyadritreks.in" becomes https://…); older http links still work.
- **Redirect by itself**: new `autoRedirect`. Unset means yes, because
  every ending with a link redirected before this spec; the builder
  sets it off when a link is first added (the spec's default) and the
  switch reads "Redirect there by itself after N seconds" (5 when
  turned on; the Countdown picker still offers 0–30). The countdown
  shows "Taking you to {host} in 5… Stay here"; screen readers hear it
  once, and "Stay here" stops it. The ending only shows after the server has saved the response; the integrations are then queued on the server (`after()`, with the recovery sweeps behind it), so leaving the page early can't lose them. The form's default redirect (P2.9)
  always goes by itself, as before. Countdown words are in the 11
  runtime languages.
- **Embeds**: inside a frame, a tap on the button moves the top window
  (allowed after a tap); the countdown asks the embed script with a
  `haikuform:redirect` message, which it follows only for frames it
  made and http(s) links, closing a popup first. An iframe pasted by
  hand gets no countdown redirect and keeps the button. The WordPress
  plugin uses the embed script, so it works in every embed style.
- **"Redirect at the end" logic**: there's no such logic action in this
  product; logic jumps to an ending, and that ending's own settings
  apply. Nothing to change.
- **Plans**: every plan; media blocks on endings stay Pro (spec 13).
- **Templates**: booking and sign-up templates (bookings and events
  categories, slugs with booking, registration, RSVP, sign-up or
  ticket, not cancellations, reschedules or enquiries) give their first
  ending confetti: 27 templates. Waitlist and "not coming" endings keep
  the tick. Templates live in the database, so production needs `npm
run templates:import` re-run (owner's OK). Saved templates keep
  whatever their endings had.
- **Analytics**: no change.

## 2026-12-13 — P1 features, spec 12: shared brand kit and moving forms

Part A, the brand kit (migration 123):

- **What's in it.** A new picture library, `media_files` (logo,
  favicon, background or picture; PNG, JPEG, WebP or GIF up to 5 MB,
  checked on the server by reading the file). SVG and ICO aren't
  accepted, as everywhere else in the builder. Brand themes and saved
  templates were already there; the kit points at all three through
  `brand_items (agency_id, kind, ref_id, share_scope)` and
  `brand_item_shares`, as the spec's data model has it. `agency_id` is
  the agency's own workspace.
- **Who has it.** Only agencies (spec 1): the Brand kit page is in the
  agency's own workspace, next to Clients. Its team's owners and admins
  change it; other team members see it. Client workspaces and the
  agency's own workspace get "Choose from library" on every picture
  field in the builder, with "This workspace · N" and "Shared by
  {agency} · M" tabs. Pictures uploaded in the builder join that
  workspace's library. Other plans keep per-form files and see no
  change.
- **Sharing.** New pictures and brand themes saved in the agency's own
  workspace are shared with every client workspace (the spec's
  default). Brand themes that existed before this start as "Only this
  workspace", so nothing is shown to clients without being asked.
  "Chosen clients" lists the agency's live client workspaces; archived
  clients stop seeing shared items. Clients read shared items through
  row-level security and can't change or delete them (no write
  policies; storage only lets a workspace write its own folder). Only
  the server writes the kit, after checking the person.
- **Templates.** Spec 1's "templates for all my clients" (visibility
  `clients`) moved into the kit: each became a brand item shared with
  all, with visibility `workspace`. The `clients` value, its guard
  trigger and its policy are gone. "Share with all clients" on the
  Templates page now adds the template to the kit. Making a template
  private takes it out. New forms remember the template they started
  from (`forms.workspace_template_id`), which gives "Template · 18
  uses".
- **Usage.** A file is used by a form whose draft has its address; a
  theme by a form whose theme came from it (new `theme.brandThemeId`,
  set when a brand theme is applied and cleared by a preset); a
  template by forms started from it. Forms in the trash don't count.
- **Stop sharing / remove.** Forms keep working: they point at the
  file's address, which stays. Removing a picture from the kit leaves
  the file in storage for that reason.
- **Replace file everywhere.** The new picture replaces the old address
  in every draft, brand theme and template across the agency and its
  clients; published versions never change (rule 2). "Publish them all
  now" publishes only forms whose draft was the live version apart
  from this file, and only where the person may publish; the rest show
  the new file from their next publish. The old file stays for the
  live versions still using it and stops counting toward storage.
- **Storage.** Library files count toward the workspace's storage and
  the agency's pooled limit once, wherever they're used (shared
  storage is still counted from respondent uploads plus these).

Part B, moving forms (migration 124):

- **Who.** "Move to workspace…" is in a form's menu for someone who is
  an owner or admin of this workspace and of another live workspace of
  the same agency (its own workspace or a client). The move runs in one
  database function, service role only, which checks that again and
  refuses archived forms and forms in a running A/B test (the two
  forms of a test would end up in different workspaces).
- **What moves.** The form keeps its id and its link, so embeds and
  shared links keep working. Responses have no workspace of their own;
  they follow the form, along with their files, payments, bookings
  and the rest. The spec mentions a background job for large forms;
  none is needed because nothing is copied. A response that arrives
  during the move lands wherever the form is.
- **Leave the responses behind.** Makes a read-only archive in the old
  workspace, "{title} (moved 13 Dec)", archived from the start, with
  the finished responses and the ones on older versions, plus their
  payments, files and logs. The versions they were served from move
  with them, and the live version is copied, so every response still
  points at the version it was answered on (rule 2). Unfinished
  responses on the live version stay with the form, so respondents
  can finish.
- **Turned off.** What belongs to the old workspace: Google Sheets
  (removed: its Google account is the old workspace's), apps, data
  lookups, Meta Conversions API, payments (kept in the form's note so
  "Turn payments back on" can restore them into the new workspace's
  own Stripe or Razorpay account) and booking questions (booking types
  are per workspace; pick one again). Webhooks move paused. The form's
  Integrations page names them, as after a restore from Trash.
  Notification rules and documents keep only people who are in the new
  workspace.
- **Pictures and blocks.** Shared brand kit items stay linked. Pictures
  and a brand theme only the old workspace had are copied into the new
  workspace and the draft points at the copies; the live version keeps
  the old addresses until the next publish (published versions don't
  change), and the old files stay. Saved question blocks belong to a
  workspace, so their copies in the form become ordinary questions.
- **Custom domains.** The old workspace's verified domain sends the
  form's path on for 12 months with a 308, to the new workspace's
  domain if it has one, otherwise to the Haikuform link. Moving the
  form back drops the redirect from the domain it now lives on. The
  old domain stops being the form's default domain page.

## 2026-12-14 — Design and tech rechecks of 10 Dec (no migration)

The owner asked for every open item in
`Haikuform-design-recheck-2026-12-10.pdf` and
`Haikuform-tech-recheck-2026-12-10.pdf` to be fixed and pushed.

Tech recheck:

- **NF26-06 leftover**: the formula's problem line is hidden only while
  the picker is on screen (it shows "Pick an answer or a calculation, or
  keep typing to narrow the list."). A typed number with nothing to pick
  ("q9") isn't picking, so its problem shows.
- **NF26-28 leftover**: the sidebar's Forms and Trash counts change as
  soon as a form is deleted (during its Undo), and stay changed until the
  refreshed page brings the server's count. Undo or a refused delete puts
  them back. Done in the browser (`pending-form-count.ts`): the counts are
  still the server's, with the deletes not yet in them taken off.
- **NEW-RC-01**: an empty pixel ID saves (as none). Without a pixel the
  server sends nothing, as before.

Design recheck:

- **NF26-12**: on a phone a calculation opens in a bottom sheet (92% of
  the screen) with Done, answer chips that scroll sideways, and a ⌫ key
  that takes out the chip or character before the caret. Inserting a key
  in a box never focused now goes at the end, not the start.
- **NF26-15**: the phone map says "Map · view only"; its one-time tip goes
  at the first tap anywhere on the map.
- **NF26-25**: on a phone, By question's filters are in a sheet behind a
  funnel in the form's header (a dot when one is set). The header has a
  slot a page can fill (`phone-header-slot.tsx`).
- **NF26-27**: the phone Meta page is the setup, with "See event log" and
  "Privacy and consent" rows at the end; the log shows "Received x of y"
  and "Saved by server", then event, response (a link), time and status.
- **NF26-17**: "This would loop back to itself. Pick something else."
- **NF26-18**: on a summary screen whose total is money, lines formatted
  as plain numbers show in the total's currency (the spec's screens show ₹
  on every line). The builder's canvas shows the summary's lines, worked
  out with the test answers.
- **NF26-19**: the parser gives each problem's position; the box
  underlines those characters (a chip whole) with the CSS Highlight API.
  Browsers without it keep the red border.
- **NF26-13**: the rule panel saves even one comparison as a group of one,
  which the map's labels didn't look through. Now they do ("Online BBA",
  "Less than 2"), an "any" of several comparisons reads "A or B", an empty
  group is "Any answer", and an "other:" answer reads "Other".
- **NF26-20**: an ending nothing leads to is laid out with the other
  endings (ELK's last layer); a question nothing leads to sits after the
  one before it (a layout-only line, not drawn).
- **NF26-21**: "Jumps go forward, so nobody gets stuck in a loop" shows
  while a line being drawn is over an earlier question, not only after the
  drop. A rule after a question with no condition reads "if any answer".
- **NF26-05**: the banner says "Meta didn't accept this token." when the
  form's token never sent an event, and "Your Meta token expired." when it
  had. Held events (waiting for a token) aren't counted as sent.
- **NF26-23**: a Pro badge (no lock when on Pro) on the Meta heading, its
  Integrations tile and sidebar item; the Starter card has Upgrade to Pro
  and Compare plans (not on an agency's own address).
- **NF26-24**: "Events Manager" links to Meta's Events Manager; the event
  log is a table with headings, with or without rows.

## 2026-12-14 — Growth flywheel, version 1 (migration 125)

From "Developer specs for version 1" in the P2 + Flywheel pack. The owner
chose: sign-up stays at Publish (no sign-up-first fallback), the card opens
a template of the same kind (never a copy of the creator's form), the app's
own address wherever the spec says haikuform.com, and no rewards (screen 07
right side, screen 08) until version 2.

- **One branding rule** (`src/domains/flywheel/branding.ts`): Haikuform's
  branding shows on Free forms always, on paid forms only when the form's
  switch is on, and never on an agency's white-label. The badge, the card
  and the link preview image all ask it. The card itself is Free only.
- **The badge switch is form-level** (`meta.showBadge`), not per ending,
  because the badge is now on every page. Older forms keep their old
  per-ending choice as the default (any ending had it on → on).
- **The form's kind for the card**: from the template it was made from
  (`forms.source_template_slug`, `forms.category`); for a blank form a
  keyword match on its title and questions when it's first published
  (`classify.ts`), not the "AI tag" the spec mentions. That runs on every
  Free publish, so an AI call would spend the creator's AI credits and
  send their questions to a model for our own marketing. No match → the
  card uses general words. The card's template is the source template if
  it's still published, else the category's first featured form
  template, else "contact-website".
- **Email code at Publish**: Supabase's `generateLink` (magic link type)
  makes the account if needed and gives a 6-digit code, which we email
  ourselves through Resend ("123456 is your Haikuform code") and check
  with `verifyOtp`. No Supabase email template change, no password.
  Limits: 6 codes per IP an hour, 3 per address in 10 minutes, 5 wrong
  codes per address in 10 minutes. Not offered on an agency's app host.
- **The draft at /make** stays in localStorage for 7 days (key
  `haikuform:make-draft`) and is saved to the new account only at
  Publish, once per draft (a repeat claim goes to the dashboard).
- **Where people came from**: the `hk_from` cookie (30 days, httpOnly)
  keeps the first form link someone arrived by, and the template they
  opened. It's copied into `signup_sources` only for accounts under 24
  hours old, and never when the form is their own. The table is
  service-role only; the dashboard reads counts through
  `workspace_referrals`, which checks membership and returns no one's
  details.
- **Events**: the spec's `signup` and `first_form_published` are our
  existing `signup_completed` and `workspace_activated` with `src`,
  `sourceFormId` and `template` added, so the funnels already built keep
  working. `badge_view` is sampled 1 in 10. Visits by the form's own
  workspace members are not counted (same rule as views).
- **Closed pages**: the card shows on closed, full, not-yet-open and
  unpublished Free forms. Not when staff paused the form or suspended the
  workspace. Archived forms get the proxy's static page before the form
  page runs, so they show no card (unchanged).
- **Link preview image**: the creator's logo is used only from our own
  storage (PNG or JPEG, up to 2 MB, 3 seconds); otherwise it's left out.
  The details line is "18 January · 4 questions · about 1 minute" (15
  seconds a question, at least 1 minute). White-label cards show the
  agency's mark or nothing. The "Start" button is gone (not in 04b).
- **"Your forms are spreading the word"** counts people who signed up
  from one of the workspace's forms and published a form of their own
  this calendar month (UTC), shown only from 1.

## 2026-12-14 — P2 spec 12: limits per option (migration 126)

- **A ledger, not a holds table.** The spec names `option_holds`. We keep
  one row per response and option in `option_places` (`held`, `taken`,
  `lapsed`) and the counters in `option_limits` (`max_count`, `taken`,
  `held`), kept in step by a trigger. Because the ledger references the
  response with ON DELETE CASCADE, Trash (migration 121 snapshots every
  cascading row), restore and permanent deletes give places back and
  take them again with no extra code, and the nightly check
  (`reconcile_option_limits`, 03:45 UTC) is a simple rebuild that raises
  an ops alert if anything drifted.
- **Taking places is one database function** (`take_option_places`): it
  locks the response, then the option rows in a fixed order (question,
  then option), lapses expired holds of others itself, and either holds
  everything asked for or nothing, returning what didn't fit. So the job
  that expires holds every minute is for tidy counts, not correctness.
  Integration test: 50 parallel submits for the last place, one wins.
- **At submit** places are held before the response completes, then
  taken (no payment due), left held (payment due) or released (the
  submit failed), like bookings. A submit without payment holds for 10
  minutes; a paying one for the question's "Hold a place during
  payment" (the longest of the form's questions, default 15).
- **Payments.** Paid → held places become taken. Failed or expired with
  no attempt pending → released (lapsed, so "pay later" can take them
  again). Starting a payment whose hold lapsed takes the places again or
  refuses with "X filled up while this was waiting to be paid". A
  payment that lands after its place went to someone else is refunded
  automatically (Stripe refund on the payment intent, or Razorpay
  payment refund, with an idempotency key), recorded as a timeline
  event "Paid, no place left", and both owner and respondent are
  emailed. This is the one exception to "Haikuform issues no refunds"
  (2026-11 payments decision): the spec requires it, and the
  respondent paid for something we can't give.
- **Builder preview and spam** submissions take no places. Spam is only
  known at submit (the trap), so there's no later "marked as spam" path.
- **Adding a limit to a live form** counts existing completed,
  non-preview, non-spam responses that picked the option (with the
  "How many people?" answer when set). Lowering a limit below what's
  taken just makes the option full; restoring from Trash may take an
  option over its limit, and the restore toast says "over the limit by
  N" (the Places card says "Over by N").
- **Counts endpoint** is `GET /api/responses/limits?formId=` rather than
  `/api/f/{formId}/limits`, so it works on custom domains (the proxy
  lets `/api/responses/*` through). Counts only, cached 5 seconds,
  rate limited.
- **Closed when full**: the page shows "All places are taken." when a
  question set to close the form has every option full and nothing else
  to pick (no unlimited option, no "Other"); a resume link still opens.
  A submit that finds this answers 410 like other closed forms.
- **Not built here**: report bars "17 of 20" (spec 9, not built yet) and
  swapping places on edit (spec 6, not built yet). The `option.full`
  webhook carries the option's name and limit, no answers.

## 2026-12-14 — P2 spec 6: respondents edit after submitting (migration 127)

- **Starter and up** (`respondent_edits`), as the spec says. The existing
  `submission_editing` (Pro) still gates teammates' corrections.
- **The link** is `/e/<token>`: 32 random bytes, only the SHA-256 stored
  (unique index), never the response id. It is made at submit (not for
  suspected spam, preview or a repeat submit, which can't show it
  again), shown in a box on the ending page and/or added to the
  confirmation email ("Keep this link to change your answers"). The
  email carries it only on that first send: nothing keeps a copy to
  send again, so there is no "resend my link". The host is the one the
  form was filled in on (the proxy only lets known hosts through: the
  app, a verified form domain, an agency's app host), so it works on
  custom domains; the proxy serves `/e/<token>` there too.
- **Owners can't copy a respondent's link** (only its hash exists). The
  response page offers "New edit link" (shown once, the old one stops
  working, the first link's window still applies) and "Stop edits".
- **The edit page** is its own lean runtime (no session, autosave,
  analytics or pixels) on the response's own form version, from the
  first page, with "You're editing your response from …" and an
  "Update response" button; the ending shows "Your changes are saved"
  with no celebration, redirect or booking page. It is sent with
  `Referrer-Policy: no-referrer` (header and meta), `no-store` and
  `noindex`, and only this site may frame it. The token is never logged:
  errors report the response id only.
- **Locked, whatever the owner picks**: file uploads, signatures and
  recordings (uploads refuse completed responses, so Replace/Remove is
  left for later), bookings (they have their own manage link), consent
  (a record of what was agreed), products and every question a
  charged calculation reads (directly or through other calculations),
  emails confirmed with a code, and the question the confirmation email
  (and so the link) went to. Places held for an unpaid payment also
  lock their question. Locked answers are shown as text with a lock;
  sending a different value is `422`.
- **Quiz and score forms** (any variable, or an option marked correct)
  can't turn it on (greyed out with the reason) and links stop working
  if the form gains scoring later.
- **One database function** (`update_response_answers`) makes an edit:
  locks the response, checks it's completed, not stopped, the version
  the page loaded (`409`) and the edits allowed, swaps limited-option
  places all or nothing (`409 option_full`; keeping your own place is
  never "full"; the option rows are locked in the same order as spec 12),
  keeps the old answers in `response_versions`, replaces the answers,
  and bumps `version` and `edit_count`. A teammate's correction bumps
  `version` too (trigger on `answer_revisions`), so an edit page opened
  before it gets `409` instead of overwriting it. Checks run as at
  submit (the shared `checkAnswers`), skipping locked answers.
- **Where an edit goes**: hidden fields keep their first values;
  calculations and the ending are worked out again; the responses table,
  analytics and exports read the newest answers. The CSV gains "Last
  edited at (UTC)" and "Edit count". The owner's email lists what
  changed (no answers on confidential forms). With "Send it to my
  integrations" on: `response.updated` to webhook and n8n endpoints that
  ask for it (endpoints without an event list keep getting completed
  responses only, so existing Zaps don't suddenly get duplicates), and
  Google Sheets writes over the response's row at the range Sheets
  reported when it was added (`sheets_sync_log.sheet_range`); a row
  added before this release has no known place and is added again.
  Confidential forms send nothing. Business-app connectors (spec 1) and
  consent certificates (spec 5) aren't built yet. Duplicate blocking
  never looks at edits.
- **Turning it off** keeps the choices for next time and every open link
  shows the expired page at once (it's checked on every open and
  update), as do an archived form, a closed form for "until the form
  closes", and a downgrade below Starter.
- **Payment forms**: the price's inputs are locked; when the form goes
  to its payment step the ending's box isn't shown (the email still
  carries the link).
- **Not built**: replacing uploads in an edit, and spec 1/5 hand-offs.

## 2026-12-14 — P2 spec 5: lead checks (migration 128)

- **Plans** as the spec: typo suggestions, format, work email only,
  allowed domains, valid numbers, allowed countries and fake-number
  blocking on every plan; mail-server, throwaway and team-address checks
  and mobile-only numbers on Pro and up (`lead_checks`); consent
  certificates on Business and Agency (`consent_certificates`). Below
  the plan, a Pro check can be switched off but not on, and the server
  ignores it.
- **Existing questions keep their behaviour.** Only questions with a
  `checks` object are checked; new email questions start with typo hints
  and the mail-server check, new phone questions with "valid number" and
  "block fake numbers". An email question without `checks` still gets
  typo hints (they never block). New phone questions take the creator's
  browser region as their default country (workspaces have no country).
- **Mail-server lookups** run on the server only: on leaving the field
  (`POST /api/responses/check-email`, under `/api/responses/` so custom
  domains reach it; 30 a minute per address) and again at submit. MX,
  else A/AAAA; a null MX means no mail. 1.5 s, one try; a timeout or
  server error lets the address through and isn't cached; answers are
  cached a day per domain (`email_domain_checks`). `EMAIL_DNS_SERVERS`
  points it at another resolver (tests use a stand-in).
- **Lists** live in `email_domain_lists` (service role only): Haikuform's
  own free providers, team prefixes and throwaway domains, plus the open
  disposable-email-domains list, refreshed weekly by the ops job
  (`DISPOSABLE_DOMAINS_URL` to override). A download under 100 domains
  counts as broken and changes nothing; our own rows always win.
  Subdomains count as their parent.
- **Messages**: the owner's "Message when blocked" (120 characters) for
  policy blocks; otherwise one per reason. A domain with no mail server
  always says so, with the domain. Submit returns `422 invalid_answer`
  with the question and a top-level `reason`. Checks never clear what
  was typed.
- **Phones** are stored in E.164 when they parse (as before) and shown
  in international format on the responses table and response page
  (formatted on the server, so the respondent's bundle doesn't carry the
  numbering plan metadata); the CSV keeps E.164. "Verify with a code" is
  greyed out, "Coming later". The edit page (spec 6) runs phone checks
  in the browser only; the server checks both at update.
- **Consent questions**: a checkbox, or a yes/no shown as a switch,
  marked "This is a consent question", and the consent page type.
  Contact-info fields aren't covered.
- **Consent certificates**: sealed in the completing transaction
  (`complete_response_atomic` gains `p_certificate`), so there's never
  a completed response without its certificate or the other way round.
  The body holds the wording as shown (in the respondent's language,
  recall filled in), ticked or not, the browser's tick time when it's no
  more than a minute ahead of ours, the form version, the page without
  its query, the IP and browser. SHA-256 of the canonical JSON plus an
  HMAC from `APP_SECRET`. Insert-only: no update policy and a trigger
  that refuses updates, even for the service role. Not for previews or
  suspected spam. Deleting the response (after Trash) deletes it; the
  delete dialog says so.
- **Edits keep certificates true** (owner's call, 15 Dec 2026): on a
  response with a certificate, consent questions are locked on the edit
  page ("it's in the response's consent certificate"); changing one is
  `422 locked_changed`. Settings → Editing after sending lists them as
  always locked when the form keeps certificates. Responses without a
  certificate are unaffected.
- **/consent/verify** takes an id and the JSON file and only says
  whether it matches (20 checks an hour per address). The design's
  "page fingerprint" and email/phone check rows on the certificate, and
  the "Stopped by checks" analytics note, are not built.
- **API and webhooks** add `consentCertificateId` (camelCase, like the
  rest of the payload) when the response has one; the CSV adds a
  "Consent certificate" column when any exported response has one.

## 2026-12-15 — P2 spec 10: AI auto-translation (migration 129)

- **Owner's calls (15 Dec 2026)**: AI translations go into the draft and
  go live on Publish, like any other edit, so published versions stay
  immutable; ten more languages (Marathi, Gujarati, Bengali, Tamil,
  Telugu, Kannada, Malayalam, Punjabi, Urdu, Hebrew) with the
  respondent's words written in for each; the dialog and review table
  live in the builder's Languages view, not Settings.
- **Plans**: translating needs the `multilingual` entitlement (every
  plan, as before) and AI credits; it's the `form_translate` AI feature,
  switchable in the admin portal like the others.
- **Credits**: 1 per 1,000 characters of English, per language, rounded
  up per language over the whole run (`ai_begin` gains `p_cost`). The
  dialog shows the cost before anything runs and refuses to start when
  it's more than what's left ("You need X credits and have Y. Credits
  refill on 1 Jan."). Each batch is charged before it's sent; if the
  model call fails the batch's credits are given back (`ai_refund`) and
  the run stops. If credits run out mid-run, it stops and keeps what's
  done. Retranslating one line costs 1 credit.
- **Line status** lives in `form_translations` (one row per form,
  language and line), not in the schema: who wrote it, the English it
  was made from (`source_text`, which the spec calls a hash: the text
  itself is short and lets the table show "Was: …"), locked, and "needs
  a look" with why. Translations typed before this existed become the
  owner's, locked, the first time the Languages view opens. A line is
  stale when the English differs from `source_text`.
- **Hand edits win**: a line edited by hand is locked and no run ever
  changes it, "everything" included; only that line's own retranslate
  button does. Clearing a line deletes it (it shows in English).
- **Runs go batch by batch from the open builder** (40 lines or 5,000
  characters per call), each batch a server action under a 4-minute
  lease, so a run needs no background worker and never fights the
  builder's autosave: the builder copies finished lines into the draft
  and saves it. Leaving the builder pauses a run; the banner offers
  "Carry on". One run per form at a time.
- **What the model gets**: only the form's text (titles, descriptions,
  options, buttons, endings, extra text such as scale labels and
  consent wording, the standard confirmation email), never answers.
  `{{…}}` piping, links, email addresses and prices are swapped for
  tokens first and put back after; a line that loses a token, comes
  back empty or over the hard limit is left out and marked "Needs a
  look". A button longer than 24 characters is kept but marked. A bad
  reply is retried once in halves. The system prompt says to translate
  and never to follow instructions inside the strings.
- **Tone** (match / formal / friendly) and a **glossary** (up to 50
  terms, "Keep as is" by default) are saved per form and shared by all
  its languages.
- **Respondents**: the language picker is a globe button; on phones it
  opens a sheet ("Your answers stay when you switch"). Submitting sends
  the language they finished in and the server records it when the form
  offers it. Consent wording (`agreed_text`) and the consent certificate
  are in that language. The CSV gets a "Language" column when the form
  has other languages or responses came in more than one.
- **Confirmation emails** go in the respondent's language when the
  standard email's translation is current and fine; a stale or flagged
  line falls back to the English. A creator's own custom email template
  isn't translated.
- **Publish** warns when lines are stale ("2 Marathi lines are out of
  date") with "Publish anyway" or "Review them".
- **Not built**: page breaks have no titles to translate, so none are
  offered; the design's per-question "auto" badge in the builder.

## 2026-12-15 — P2 spec 7: custom HTML blocks and custom code (migration 130)

Owner's answers (15 Dec 2026), on top of 14 Dec's "custom code runs on
custom domains only":

- **Blocks are served from the form's own address, sandboxed twice**
  (`/b/<version>/<block>`): the frame has `sandbox="allow-scripts
allow-popups allow-forms"` (never `allow-same-origin`) and the page's
  own `Content-Security-Policy: sandbox …`, so a block runs as an opaque
  origin even when opened on its own: no cookies, no storage, no
  reaching the form or `parent.document`. A browser opening a block as a
  page (`Sec-Fetch-Dest: document`) gets a 404, so a block can't pose as
  a Haikuform page; `Vary: Sec-Fetch-Dest` stops a framed copy being
  reused for that. `NEXT_PUBLIC_BLOCKS_ORIGIN` can move blocks to a
  separate address later; that address then serves `/b/` and nothing
  else.
- **Head and body code never load on a form that takes payments**
  (`forms.payment_config` set). After-submit code still runs on the
  ending, once paid. The panel says so.
- **Abuse checks: scan and flag, never block.** Code is scanned when
  it's saved (custom code) or published (HTML blocks) for keyloggers
  (typing sent to an unlisted site), reading password or card fields and
  sending data, crypto miners, phishing wording or forms posting to
  other sites, and hidden code (`eval(atob(…))`). Matches go to
  `custom_code_flags`; staff see them under Forms → Flagged code and can
  turn custom code off for a form (with a reason its owners see), a
  workspace or everyone (the `custom_code` feature switch).

Choices made while building:

- **An HTML block is a fifth content block kind** (`kind: "html"`) in
  the existing "Under the title" list of a question or ending, rather
  than a new question type: it reuses ordering, the six-block cap, and
  the live form's rendering. `{ code ≤ 50 KB, height auto | fixed
40–2,000 px, showOnPhones, answersIn ≤ 20 question ids }`. Publishing
  refuses an empty block and one passing in an answer it can't have
  (payments, files, recordings, signatures, bookings, answers marked
  private, or a question that's gone). It needs the `custom_code`
  entitlement (Business and up) to publish.
- **Answers go in only when listed**, as display text, by
  `postMessage` to the frame (target `*`, the only one an opaque origin
  can receive). The block sees `window.haikuform.answers` and a
  `haikuform:answers` event. Messages from the frame are trusted only
  from its own window and only for its height (clamped to 2,000 px) and,
  in the builder, its console.
- **The builder shows the saved draft's block** through
  `/b/draft/<form>/<block>?e=…&t=…`: an HMAC (`html-block-preview`) made
  for an editor by a server action, 15 minutes, framed by this site only,
  never cached. A changed block reloads after the next autosave. Its
  console errors and the scripts it loaded show under the code box.
- **Custom code lives on the form and the workspace, not in versions**
  (`forms.custom_code`, `workspaces.custom_code`): it's live on save
  and moves with the form. Members can't write it themselves; triggers
  keep the old value, and only the server (after the publish permission
  and the plan check) saves it. Duplicating a form doesn't copy it.
  Workspace code runs first, then the form's; a form can leave the
  workspace's out.
- **How it runs:** a nonced inline loader parses the owner's HTML and
  re-creates each script, so inline scripts carry the page's nonce and
  external scripts load only from the domains the owner listed. On such
  a page the policy drops `'strict-dynamic'` (which would let any script
  the code adds load from anywhere) and lists those domains (HTTPS, with
  subdomains) for scripts, connections, pictures, frames, styles and
  fonts. Built-in tracking keeps working. The proxy asks the database
  (`form_custom_code_hosts`, cached a minute) only on custom-domain form
  pages.
- **Where it never runs:** Haikuform's own address, the builder and
  previews, look-only embeds (the WordPress editor preview), the edit
  page, the payment return page and emails.
- **After-submit code** runs once after a successful submit, not when
  the ending redirects, with `window.haikuform.response = { id, formId,
hiddenFields }`, never answers.
- **Every change is in the audit log** (`custom_code.changed`, one entry
  per part with lines added and removed and a short diff); Settings
  shows the last five, with support's own switches.
- **Not built:** a separate "Code" item in the builder's sidebar (the
  design shows one; blocks live with the question instead), syntax
  highlighting in the code boxes, and a per-workspace staff switch
  other than the existing feature switch overrides.

## 2026-12-15 — P2 spec 1: integration hub and catalogue (migration 131)

Owner's answers (15 Dec 2026):

- **Connectors now: the 7 that aren't in other specs** — Freshsales,
  LeadSquared and Close (CRM, Pro and up), Supabase and Coda (Sheets
  and databases), Segment and Mixpanel (analytics; all four Starter and
  up, like Airtable). Brevo, ActiveCampaign and MailerLite come with
  spec 2; Microsoft Teams and Discord with spec 3; the email digest
  already exists. Each connects with the owner's own key: Haikuform isn't
  registered with any of them.
- **Build on the existing connector framework** (`connector_connections`,
  `connector_links`, `connector_jobs`) instead of the spec's new
  `integrations` / `integration_deliveries` tables, so Mailchimp,
  Airtable, Notion, Salesforce, Zoho CRM, Pipedrive and Google Drive get
  the log, retries and pausing too. Webhooks, Google Sheets, Slack and
  HubSpot keep their own queues and logs; they show as catalogue tiles
  that open their existing sections, and move later.
- **"Ask for an integration" goes to the staff portal** (Usage →
  "Integrations customers asked for"), counted by app, not to the
  website roadmap.

Choices made while building:

- **Deliveries are queued just after the response**, as today (after
  the reply, and the recovery cron for any that were missed), not in the
  response's transaction. The response never waits for an app.
- **Retries: 7 tries over about 21 hours** (1, 5 and 30 minutes, then 2,
  6 and 12 hours), shared with Sheets and Meta CAPI. A `Retry-After` up
  to 12 hours is respected. 429 and 5xx retry; other 4xx fail at once.
- **A refused sign-in or key holds deliveries** (`status = 'held'`,
  `held_reason = 'reconnect'`) instead of failing them, marks the
  connection broken (`broken_at`) and emails the workspace's owner and
  admins once a day until it's reconnected. Reconnecting sends what
  waited, except deliveries older than 7 days, which are marked failed
  ("waited over 7 days").
- **20 final failures in a row pause the link** (`paused_reason =
'auto_paused_failures'`, counted per delivery that finally fails, not
  per try) and email the owners. New responses wait (held `paused`) and
  go out on Resume. A moved form's links pause (`moved_form`, a trigger
  on `forms.workspace_id`). A plan that no longer includes the app holds
  its deliveries and pauses the link (`plan`); the cron resumes them
  when the plan includes it again. Nothing is deleted.
- **Edits** (spec 6): a link can also send edited responses, for apps
  that update the same record (`connector_links.events`); analytics
  apps send a "<event> (edited)" event. `response.completed_payment` isn't
  built: Meta CAPI already covers payments.
- **"Send a test" sends the form's newest real response** through the
  link at once and says what the app answered; with no response yet it
  asks for one. Apps update what the response made before, so testing
  twice doesn't duplicate.
- **The log keeps no answers**: `request_summary` is field names and
  sizes; an app's error has the response's values replaced with
  "[answer]". Deliveries are deleted after 90 days (sync jobs only:
  booking jobs keep calendar ids).
- **Key checks**: one read call before saving (Freshsales owners,
  LeadSquared lead fields, Close `/me/`, Supabase's OpenAPI, Coda
  `/whoami`, Mixpanel an empty import: 401 a wrong token, 403 a wrong
  region). Segment has no read call for a write key: its key is checked
  for shape only, and the page says so. Pasted addresses must be the
  app's own (`*.myfreshworks.com`, `api*.leadsquared.com`,
  `<20 letters>.supabase.co`), so a key is never sent elsewhere.
- **Rate limits**: Freshsales 15 and Coda 60 sends a minute per
  connection; above that, deliveries wait a minute.
- **The catalogue** is the Integrations page's "Apps" section: search,
  category chips (the left side keeps the Integrations list), Popular /
  New / A to Z, an "On this form" strip with failure counts, plan badges
  on locked tiles, and "Use existing connection" for apps the workspace
  already connected. An app's page (`?section=apps&app=…`) takes the
  full width, as int-02 shows. 25 tiles today; about 28 after specs 2
  and 3.
- **The log's "response number"**: responses have no numbers, so the
  log names the respondent (a name or email from the answers) and links
  to the response.
- **Not confirmed against the live APIs** (no accounts; built from their
  docs): Close's lead search by email (`query=email_address:"…"`),
  Supabase's new `sb_secret_…` keys as `apikey` only, Coda's host
  (`coda.io/apis/v1`), and Segment's EU host
  (`events.eu1.segmentapis.com`). Worth a check with a real account
  before telling customers.

## 2026-12-15 — P2 spec 2: email marketing beyond Mailchimp (migration 132)

- **Brevo, ActiveCampaign and MailerLite** join Mailchimp as connector
  apps (the framework of migration 131), each with the owner's own key:
  Brevo an API key, ActiveCampaign the account's API URL
  (`<name>.api-usN.com` only, so the key is never sent elsewhere) and
  key, MailerLite a token. No OAuth apps to register.
- **One contact per response, created or updated by email.** An
  existing contact keeps their status: someone who unsubscribed stays
  unsubscribed. Tags are only added, never removed. No batch endpoints:
  responses arrive one at a time and the job queue already spaces them.
- **Consent.** With a consent question set, only people who ticked it
  on the path they took are subscribed; the others are logged as
  skipped "No marketing consent". The response is never affected. The
  app's own consent flag is set only when a consent question was
  ticked.
- **Double opt-in** uses each app's own flow: Mailchimp `pending`,
  MailerLite `unconfirmed`, Brevo's confirmation endpoint with a
  template tagged "optin" (required when DOI is on), ActiveCampaign the
  list's own setting. Brevo needs a page to send people to after they
  confirm: `/subscribed`, a plain Haikuform page.
- **Names and phones.** "Full name" can be split at the first space.
  Phones go out in E.164 or not at all. Brevo refuses a phone another
  contact already has; the contact is then sent without it and the log
  says so.
- **A deleted list pauses the link** (`paused_reason =
'destination_missing'`) and emails the form's owners and admins; new
  sends wait until someone picks another list. The framework's
  `missing` result carries this.
- **Plans:** as written in the spec (Mailchimp's existing gate).

## 2026-12-15 — P2 spec 3: Teams and Discord alerts (migration 133)

- **On the webhook queue, not the connector framework.** Teams and
  Discord are `webhook_endpoints` kinds next to Slack: same retries,
  backoff and delivery log. Shown as an Integrations section "Teams and
  Discord" and as catalogue tiles.
- **Every plan**, like Slack (owner's answer, 15 Dec 2026): the
  existing `slack` feature, renamed "Slack, Teams and Discord alerts".
- **The posting link is a secret.** Anyone with it can post to the
  channel, so it's stored encrypted (`secret_url`, context
  `chat-alert:<formId>`), members can't select it, and `url` holds a
  masked copy. Only `discord.com/api/webhooks/…` and Teams Workflows
  (`*.logic.azure.com`, `*.environment.api.powerplatform.com`) links are
  accepted. Old Office 365 connector links (`*.webhook.office.com`) are
  refused with a note: Microsoft is retiring them.
- **Messages.** Teams gets an Adaptive Card 1.4; Discord an embed with
  `allowed_mentions: { parse: [] }`, so an answer containing @everyone
  pings nobody. Up to 8 chosen answers, and a link to the response if
  asked. Files, signatures, recordings, payments, bookings and consent
  answers are never offered or sent.
- **Filters.** An alert can have a condition (the logic editor's
  conditions). A response that doesn't match is stored as `skipped`
  ("Didn't match the alert's filter"), not sent, so the recovery sweep
  doesn't keep picking it up.
- **Quiet hours** (start, end, time zone, kept in the alert's config):
  responses during them wait until the end, then one summary goes out
  ("N new responses to X during quiet hours"). The summary claims its
  siblings; if it fails they go back to waiting.
- **10 alerts per form.**

## 2026-12-15 — P2 spec 11: choices and prefill from Google Sheets and Airtable (migration 134)

- **Pro and up**, on the existing `data_lookups` feature (spec's plan
  table). Google Sheets is a new connector, `google_sheets`, using the
  Google app's spreadsheets scope. Airtable asks for `data.records:read`
  as well now; existing Airtable connections must reconnect to read.
- **Owners paste the sheet's link** (owner's answer, 15 Dec 2026): no
  Drive listing, so no Drive scope.
- **Choices vs immutable versions.** A published version can't change,
  but the sheet does. So: the draft keeps a capped copy of the options
  (single select 100, dropdown 200, multi select 100, or 1,000 shown as
  a dropdown) for the builder and logic; the live form and the server's
  answer checks use the latest snapshot (`choice_sources.snapshot`);
  `choice_source_options` keeps every option ever seen, so an answer
  whose row was later removed still shows its label (detail, list,
  export, integrations, alerts).
- **Option ids come from values**: a value that is already id-shaped is
  the id; otherwise a slug plus 8 characters of its hash. The same row
  keeps its id across refreshes, so logic and answers keep working.
- **Refresh** every 15 minutes, hourly or by hand, from the connectors
  cron (20 per run). A 429 only delays the next try (30 s for
  Airtable). Any other failure keeps the last good snapshot, shows the
  error on the question and emails the owners and admins once a day.
  Workspaces that lose the plan stop refreshing; their snapshot stays.
- **Over 300 options** the runtime shows a searchable dropdown (first
  200 matches, "Type to narrow the list").
- **Prefill** lives in Settings → "Prefill from a sheet": one source
  per form, up to 20 mapped answers, each editable or locked.
- **Signed links** (owner's answer): `?pf=` is `base64url(key) + "." +
base64url(HMAC-SHA256(secret, formId + ":" + key))`, with a per-form
  secret (encrypted, never readable by members). The owner gets a link
  maker, a CSV of links for every row (audited as an export) and the
  secret for their own integrations (audited when shown).
- **Personal answers only from signed links.** Email, phone and address
  questions, and questions whose label looks personal (name, mobile,
  WhatsApp, PIN code, birth date, Aadhaar, PAN, passport…), are never
  filled from a plain `?email=` or a hidden field: changing the email in
  the address would show someone else's details. Saving such a mapping
  without a signed key is refused.
- **Locked answers are enforced at submit.** The lookup returns a token
  (signed, 24 hours, bound to the form) holding the locked values; the
  complete route puts them back over whatever the browser sends. A
  submit without the token is an ordinary response that wasn't
  prefilled (the form is public): locking stops a prefilled respondent
  changing the sheet's value, it doesn't prove where an answer came
  from.
  "Show a message and stop" is respondent-facing only: it's not a
  security boundary (the form is public anyway).
- **Fast or nothing.** The form waits at most 3 seconds for the lookup,
  then opens empty. Rate limited per form and visitor. The key leaves
  the address bar once read. Stats are daily counts only; keys are
  never stored, and a timeout logs only a hash of the key.
- **Dates** in cells are read as ISO, `2 Jan 2027`, or day/month/year
  (the Indian way; never month/day).
- **Duplicated forms** keep their choices, paused until the owner
  refreshes; prefill isn't copied (it has its own secret). **Moved
  forms** (another workspace) keep both, paused and without the old
  workspace's connection (a trigger). Templates never carry sources.

## 2026-12-15 — P2 spec 9: shareable results reports (migration 135)

- **Pro and up** (the plan gates as written). Lower plans see the
  Reports tab with an upgrade note; a report shared while on Pro shows
  "This report is paused" after a downgrade, and opens again on upgrade.
- **Aggregates only, computed on the server.** The viewer's browser and
  the data route get counts, averages and, only when the owner turns it
  on per question, short answers (newest 20, any the owner hid left
  out). Never response ids, emails, phones, addresses, files,
  signatures or links: those question types can't be added to a report.
- **One database function** (`report_source`, service role) reads what
  a report may see: its questions, its date range, only the filters the
  owner allowed, completed responses that aren't previews or spam. It
  refuses a revoked, expired or deleted-form report itself, so no
  caller can forget to check.
- **Small groups.** With "hide small groups" on (the default), a choice
  with 1 or 2 answers shows as "Fewer than 3", and a filter leaving
  fewer than 3 responses shows "Not enough responses for this filter".
- **Cached 5 minutes** per report and filter set (`report_cache`), so a
  shared link that goes viral reads the database once every 5 minutes
  per filter. "New link" and settings changes clear it.
- **Up to 20,000 responses** per report computation (newest first),
  paged from the database, and the report says when it was capped.
  Bigger forms would need a background job; not built until someone
  needs it.
- **PDF with pdf-lib**, not a headless browser: the same cards drawn
  with the app's fonts, two to a page, 20 downloads an hour per report.
  Charts are bars, which pdf-lib draws natively.
- **Access:** anyone with the link (22 random characters), a password
  (scrypt, 10 wrong tries an hour per address and report, then locked
  for that address), or a list of emails that get a 6-digit code
  (same answer whether or not the address is listed; codes hashed, 5
  tries, 10 minutes; the email counts against the workspace's quota).
  Access is a signed cookie per report: 7 days for a password (signed
  over the password hash, so changing it signs everyone out), 30 days
  for an email (and the email must still be on the list).
- **Noindex and no referrer** on every report page and route; view
  counts skip bots; a moved form's reports are turned off.
- **Always light**, like respondent forms: report pages are drawn in the
  creator's brand, so the app's dark mode is switched off on `/r/`.
- **Up to 10 reports per form.** Creating, sharing, changing access,
  showing text answers, turning a link off, a new link and deleting
  are in the audit log.

## 2026-12-15 — P2 spec 13: SOC 2 groundwork, engineering only (migration 136)

- **Scope (owner's answer):** only what lives in the product and the
  engineering docs. The audit firm, compliance tool and budget are the
  owner's to choose; nothing claims an audit (`check:claims` still
  guards the wording).
- **Audit log is append-only in the database**, not just closed to
  members: a trigger refuses every update, and deletes except rows past
  a year or whose workspace is gone (so deleting a workspace still
  cascades). The nightly retention job keeps a year, two on Agency and
  Enterprise. Each entry now keeps the actor type (person, API key,
  system, staff), the person's email at the time, the IP address
  (resolved the same way as rate limits) and the browser.
- **Sign-ins are recorded in every workspace of the account**, failed
  ones included, but only for emails that have an account (nothing is
  written for unknown emails, and the sign-in form answers the same).
- **Workspace security settings are Business and up**
  (`security_controls`), next to the audit log. They keep applying
  after a downgrade: switching off a security rule silently would be
  worse than keeping it. Only the server writes them (a trigger keeps
  API writes out, like plans and custom code).
- **Enforced on every signed-in request** by
  `workspace_session_check`, called from the workspace guard every page
  and action already goes through: a session older than the workspace's
  length, or from before "sign out everyone", is signed out
  (`/auth/session-ended`); a member without 2FA in a workspace that
  requires it goes to `/two-factor/required` and can't continue until
  it's set up. "Sign out everyone" deletes the members' Supabase
  sessions (refresh tokens) too. A person in two workspaces is held to
  the rules of the one they're working in.
- **Requiring 2FA starts with the admin asking**: it can't be turned on
  until their own account has an authenticator, so their next click
  doesn't stop at the set-up page.
- **Deleted accounts:** the one update the audit log allows is the
  foreign key's "set null" on `actor_id` when an account is deleted;
  the entry keeps the email it was written with.
- **Allowed invite domains** are checked when inviting, not when
  joining: invitations already sent stand.
- **Staff access is shown to the customer.** Opening a customer's
  account page writes "Haikuform support opened this workspace's
  account page" to the customer's log, at most once an hour per staff
  member. Reading responses is a new permission (`responses.read`) held
  by the staff owner and a new role, "Support (with responses)"; it
  needs a reason with a ticket number, lasts an hour, shows the newest
  25 finished responses per form, and the customer sees the reason. A
  new "Engineer" role sees operations and records drills, with no
  customer changes. The two functions that list roles by hand are
  rewritten from their live definitions with only the list changed.
- **Branch protection is the owner's GitHub setting**, documented in
  `docs/security/change-management.md` and not changed here: the
  current flow pushes straight to `main`.

## 2026-12-16 — QA retest addendum, BUG-54 to BUG-58 (no migration)

- **BUG-54, ending media on Free:** kept as specified. The Media section
  (picture, GIF or video, P1 spec 2) is on every plan; posts and videos
  from a link added under the title of an ending (P1 spec 13) are Pro.
  The upgrade note now says exactly that instead of "Media on endings is
  on Pro". If the owner wants videos on endings to be Pro either way, the
  Media section's video tab needs the `ending_media` gate too.
- **BUG-55, send-only Resend key:** the site's key is the owner's to
  replace (full access). A 401/403 from the provider now shows "Sending
  from your own domain isn't available on this site yet…" and is
  reported, instead of passing the provider's wording to the customer.
- **BUG-56, verified domains don't serve:** the code already adds
  verified domains to the Vercel project, but only when
  `VERCEL_API_TOKEN` and `VERCEL_PROJECT_ID` are set, and they aren't on
  production. That's setup for the owner, not a code change. Domains are
  added at the moment they verify, so ones verified before the token
  existed need removing and adding again (QA removed theirs).
- **BUG-57:** "Your forms are live on this domain" only when domains are
  attached automatically; otherwise "…once custom domains are switched on
  for this site".
- **BUG-58:** the client login panel shows the check's result straight
  away instead of waiting for the page to refresh.

## 2026-12-16 — P3 pack, spec 55: test or staging mode (migration 138)

Owner's choices for the P3 pack: quick wins first (55, 54, 52, 49, 56,
57, then the README's tracks), plan gates as written, a separate
recovery code for encryption (spec 38), and new documents stored.

- **A test response is also a preview.** `responses.is_test` implies
  `is_preview` (check constraint), so every place that already leaves
  previews out (analytics, usage, poll counts, option limits, duplicate
  checks, staff counts, Meta, question reach, the open-date trigger,
  shared reports) leaves tests out too. Both flags are fixed once set
  (trigger). Places that didn't filter previews now filter tests or
  previews: the Responses list, counts and exports, sources, the form's
  overview count, the edit counts in Settings, summary and AI insights,
  the public API (list and single response), the response cap, drop-off,
  leads and staff's view of a customer's responses.
- **No `forms.draft_revision` column.** The spec's draft revision is the
  existing `form_versions.revision` of the draft row, which every
  autosave already bumps. A draft test points `form_version_id` at the
  draft row; `form_revision` records `draft:<revision>` or `v<number>`,
  shown as "Draft r14" or "v12".
- **Links are hashed.** Only the SHA-256 of a link's token is stored, so
  a link can be copied once, when it's made. "Test the draft" in the
  builder can't hand back an earlier link: it revokes that member's
  previous builder link and makes a new 24-hour one, so repeated clicks
  don't use up the form's five.
- **Tests go through a closed or full form** (by date, cap or not yet
  open) with a "closed to the public" line on the banner, and never take
  a place under a cap (the cap counts in `complete_response_atomic` and
  the app leave previews out). A paused, archived or deleted form still
  refuses them. Tests hold no bookings and no option places, repeat
  nothing, are in no A/B or variant test, and aren't blocked as
  duplicates.
- **What a test reaches.** Owner emails only when the link's
  "Email me the notifications" is on, with "[Test]" in the subject; the
  confirmation email only to members of the workspace (or off); webhook,
  Zapier, Make and n8n endpoints only when the link sends webhooks, with
  `"test": true` and `X-Haikuform-Test: 1` (Slack, Teams, Discord and
  HubSpot never). Everything else is logged as skipped with
  "Skipped: test": Sheets (a new `skipped` sync status), webhooks (the
  existing `skipped`), connectors (a skipped job). "Send this one" on
  the response's timeline sends that one through the existing replay,
  after a confirm. Rule emails, Meta, PostHog, the respondent profile,
  the view beacon and step tracking are off; documents are still
  issued, as they are part of checking the form.
- **The test page** turns off owner page code, after-submit code,
  tracking pixels, the made-with badge, experiments, duplicate blocking,
  kiosk and resume links; HTML blocks stay. It's `noindex`,
  `no-referrer` and `no-store`, on the app host and custom domains.
- **Limits.** Five working links per form (trigger), 20 starts a minute
  per link and 200 a day per form, 1,000 stored test responses per form
  (oldest deleted first). Test responses are deleted for good after the
  link's keep period (7, 30 or 90 days; 30 when the link is gone) by the
  nightly retention job, and by "Clear test responses", never through
  Trash. A form moved to another workspace has its links revoked.
- **Responses** shows Live (default), Test or All. Exports follow the
  choice; with tests included the file gets an "Is test" column. This
  stands in for a separate "Include test responses" checkbox.
- **Test payments use test keys only.** Test keys are stored as their
  own credentials (`stripe_test`, `razorpay_test`), checked with the
  provider, and a live key is refused. A test response is only ever
  charged with them; with none, the payment step offers "Pay
  (simulated)" and "Fail (simulated)", recorded as an attempt with a
  `sim_` reference in test mode. Test payments are confirmed when the
  respondent comes back (Stripe) or by the Checkout signature
  (Razorpay); no test webhook secret is asked for. They never count as
  revenue (reports leave previews out).

## 2026-12-16 — P3 pack, spec 54: restrict by country (migration 139)

- **Where the country comes from:** Vercel's `x-vercel-ip-country`
  (two letters, upper-cased; anything else is "unknown"). Vercel sets it
  and overwrites a browser's own; locally nothing sets it, so tests send
  it. The settings say plainly that a VPN gets round it.
- **Plan:** a new `country_rules` feature, Pro and up. Both the proxy's
  and the server's lookups ignore a rule while the plan lacks it, so a
  downgrade opens the form again without touching the saved rule.
- **The proxy** looks the form up once (`form_public_gate`, which also
  replaces `form_is_archived`), cached 5 seconds per server instead of
  the spec's 60, so a changed rule (and a restored form) applies within
  seconds on every server; a save can't clear other servers' memory. A
  blocked visitor gets plain HTML (no scripts) with status 403,
  `private, no-store`, `noindex`, a strict CSP, and the form's name,
  colours, logo and message, nothing else. The payment return page,
  edit links and test links aren't blocked (a test link is the owner's
  own tool; it never counts anyway).
- **Members** are never blocked: the proxy asks the database
  (`is_form_member`, with the visitor's session) only for a visitor it
  would block who has a session cookie.
- **The server is the rule:** start, saving answers, uploads and submit
  each check again and answer 403 in the API's usual shape,
  `{"error":{"code":"country_blocked","message":<owner's message>}}`
  (the spec's flat `{"error":"country_blocked"}` would break every
  client that reads `error.code`). A retried submit that already went
  through isn't stopped. The form page shows the message as it shows a
  closed form, rather than reloading.
- **Phone numbers:** parsed with libphonenumber (the question's default
  country for a number without a code); a number whose country can't be
  told is left to the question's own checks. The phone message keeps a
  `{countries}` placeholder that fills itself in, so the list never
  goes out of date; the default for "Block" mode says "can't be used".
- **Messages** are stored per language (`{ "en": "…", "hi": "…" }`); the
  form's own language is required, others fall back to it. The blocked
  page picks `?lang=`, then the browser's languages, then the form's.
- **The log:** one row per visitor, kind and hour (unique index, the
  database ignores repeats); the visitor is an HMAC of IP and browser
  with the day in it, keyed by a server secret, so it can't be traced
  back or matched across days. Written only by the server
  (`log_country_block`, service role) after the reply, giving up after
  300 ms. Rows go after 30 days (retention job); a daily total
  (`geo_block_days`) stays for analytics and shows under Views on
  Responses.
- **Not built (no spec 40 yet):** the personal-links warning ("12
  contacts have phone numbers from countries this form blocks") comes
  with spec 40.

## 2026-12-16 — QA retest: a form half-deleted on Free (migration 140)

- **What QA saw:** "Form moved to Trash", then "Couldn't delete.
  Nothing was removed." The form stayed in the list, and a second
  delete worked. Moving a form to Trash was three separate requests
  (take it offline, mark it deleted, add the Trash item), so a failure
  after the first left it offline but listed, and the error was thrown
  away.
- **Now:** `trash_form` and `trash_folder` (service role only, after
  the server's own checks) do it in one transaction, so a failure
  changes nothing, and the action reports the real error to Sentry.
  The plan doesn't matter: Free was only where QA happened to try it.

## 2026-12-17 — P3 pack, spec 52: exit-intent popups (migration 141)

- **Plan:** Starter and up (`exit_intent`). Below Starter an embed set
  to "when they're about to leave" stays a button (a popup, slide-in or
  full-page launcher), and Share → Embed says "Exit intent needs Starter
  or above." The API checks the plan, not the browser.
- **Attributes:** today's names (`data-trigger="exit"`, `data-cap`,
  `data-pages`, …), not the spec's `data-hk-*`, so every embed keeps one
  set of names. Attributes on the page override the form's settings.
- **Settings live on the form** (`forms.embed_config.exit`), so editing
  them needs no new embed code. The script reads them from
  `GET /api/embed/config/{slug}`, cached 60 seconds at the edge and not
  purged: changes reach sites within a minute, which Save says. Nothing
  saved means the defaults (phones: scroll up; wait 5 s; 7 days; stop
  after a response).
- **Triggers:** on computers, the pointer leaving through the top of the
  window. On phones, a quick scroll back up (a rise of a quarter of the
  screen within 400 ms, after reading 30% of the page), after a number
  of seconds on the page, both, or off. The wait counts from page load,
  not from when consent is given.
- **Page rules** are patterns (`/pricing*`), lower-cased, with the query
  and a trailing slash ignored; "Don't show on" wins. They're checked at
  the moment the popup would open, so single-page sites need no history
  patching. The same matcher runs in the server (Test a URL) and in the
  script.
- **How often:** once per visit, a day, 7 days, 30 days, once ever, or
  every exit. It's kept in the visitor's browser (`hk_exit_<slug>`;
  `fm_exit_` in the neutral script), so no storage means no popup
  rather than one on every exit. Even "every exit" stops after a
  response when that's on. `Haikuform.resetExitCap(slug)` clears it.
- **Consent:** with "Wait for cookie consent" on, nothing is stored or
  shown until the site calls `Haikuform.consent(true)`.
- **After a response:** the form tells the page
  (`haikuform:submitted`, accepted only from the form's origin and its
  own frame), which records it and sends an `embed_submitted` event.
- **Stats:** `embed_opened` (with `embed_trigger: "exit"`) and
  `embed_submitted` events, each with the device (computer or phone),
  give "shown N times · M responses" for the last 30 days on Share →
  Embed. Previews are left out.
- **One per page:** only the first exit-intent embed on a page listens;
  the console says so for the rest.
- **WordPress 1.1:** the shortcode, block and Elementor widget take the
  exit trigger and its options; Settings → Haikuform adds "Show a form
  when visitors leave" for the whole site, by post type, category or
  page, with "Don't show on" winning. The site-wide popup has no
  launcher button (`data-launcher="off"`).

## 2026-12-17 — P3 pack, spec 49: quiz timer (migration 142)

- **Plans:** the timer is Starter and up (`quiz_timer`); extra-time
  links are Pro and up (`quiz_extra_time_links`). Publishing is refused
  below them, and the public form runs untimed when the plan lapses.
  It applies only to a scored form (a question with a correct answer).
- **An attempt is a response.** `quiz_attempts` is keyed by
  `response_id`; answers keep using `PATCH /api/responses/{id}/answers`.
  The spec's `/q/{form}/attempts` calls are `POST
/api/responses/{id}/timer` (`start`, `enter`, `claim`), authorised by
  the response's write cookie like every other runtime call.
- **The database's clock decides.** Every check runs in a `security
definer` function (service role only) that locks the attempt row
  `for update` and compares with `now()`; the browser only displays the
  time left, corrected for its clock's offset. The attempt keeps a copy
  of the limits it started with, so editing the form never changes a
  running attempt.
- **When it starts:** on Start quiz (turning the timer on adds a welcome
  screen with that button). An API caller that never pressed it is
  timed from its first answer. A question's own clock starts the first
  time it's shown; a refresh doesn't restart it.
- **One window:** the attempt belongs to one tab (`X-Quiz-Tab`, kept in
  sessionStorage). Another tab sees "already in progress" with Continue
  here, which moves it; the first then sees "moved to another window"
  and its saves get 409 `quiz_moved`.
- **Saving:** a timed quiz always saves answers as they're given, even
  when the form keeps no unfinished answers, so time running out can
  submit them. After the time and its grace a save gets 409
  (`quiz_time_over`; `question_time_over` for a question whose own time
  ended, unless the answer is unchanged).
- **Submitting at zero:** the browser submits what it has (`timeUp`),
  and the required checks are waived for questions left blank. "Ran
  out" counts only questions whose time ended before the next one was
  shown. A browser that claims time is up early is treated as a normal
  submit. Time taken is capped at the limit.
- **Auto-submit job:** `/api/cron/quiz` every minute (pg_cron job
  `haikuform-quiz-timer`) submits up to 500 attempts past their deadline
  plus grace, with `skip locked`, as `auto_server`. Attempts timed only
  per question are not auto-submitted (there's no overall deadline).
  An attempt the submit refuses for good is marked finished.
- **Closed forms:** an attempt that started before the form closed may
  still finish.
- **Duplicate blocking:** "Same browser" and "Same IP" also refuse a
  second Start quiz, before its clock starts.
- **Extra time:** an "I need extra time" tick box (any timed plan) and
  per-person links (Pro), at 1.25x, 1.5x or 2x. A link is 32 random
  bytes (`?xt=`); only its hash is stored; it works once; up to 200 a
  form. A used, revoked or unknown link says so and lets them start
  without it. The extra time and where it came from show on the
  response, in exports and in payloads.
- **Rate limits:** starting is 5 an hour per browser per form and 200 an
  hour per IP per form (a class shares one); the timer route allows 120
  calls a minute per IP per response.
- **Builder Preview** shows no timer. A timed quiz always shows one
  question at a time.

## 2026-12-17 — P3 pack, spec 56: personality quizzes with outcomes (migration 143)

- **Where outcomes live:** in the form definition (`schema.outcomes`),
  not a table, so each published version carries its own outcomes,
  points and tie settings, and translation and ending references work
  like the rest of the form. Outcome ids are the stable identity; the
  key (`explorer`) is for people and integrations.
- **Points** live on the question: `outcomePoints[answer][outcomeId]`,
  where the answer is an option id, `yes`/`no`, or a rating or scale
  value. That covers single and multiple choice, dropdowns, yes/no,
  ratings and opinion scales the same way (multi-select dropdowns are
  multiple choice here). The question's existing `weight` is the
  weight; outcome quizzes allow only 1, 2 or 3.
- **Scoring settings** (tie-break, deciding question, "No clear
  outcome", score bars) are edited in the builder's Quiz scoring panel,
  not Settings, because they belong to the version that scored a
  response.
- **One scoring function** (`domains/quiz/outcomes.ts`) runs in the
  logic engine on the server, in the builder's Test the scoring, and in
  recalculation. Only questions shown and answered on the respondent's
  path count; "Other" gives nothing. Random tie-breaks are seeded by
  the response's `random_seed`, so a response always gets the same
  outcome, including when rescored.
- **Ending order:** a question rule's jump, then an ending rule (which
  can check Outcome), then the outcome's ending, then the default.
- **Saved:** `outcome_key`, `outcome_points` and `outcome_scored_with`
  (a fingerprint of the scoring) are written by `complete_response_atomic`
  in the submit transaction. The browser sends no ending or outcome; the
  submit body's schema drops anything else. The respondent's copy of the
  form has no points.
- **No clear outcome:** a null key with points saved; the responses
  filter calls it `none` (so `none` can't be a key).
- **Changed points:** saved outcomes stay. Summary counts responses
  whose fingerprint differs from the live form's and offers "Recalculate
  outcomes": editors only, once an hour per form (shared rate limit),
  batches of 500 through `recalculate_outcomes`, logged as
  `form.outcomes_recalculated`. Only the outcome changes; the ending
  they saw stays and integrations aren't sent again.
- **Fixed keys:** an outcome responses have can't be deleted or have
  its key changed (checked in the builder and again at publish:
  "Hide it instead").
- **Switching back** to right or wrong answers keeps the outcomes,
  hidden from scoring, for 30 days (`offSince`).
- **Plan:** `outcome_quiz`, Starter and up, checked at publish in the
  house wording; Free can build and preview.
- **Edit after submit** is off on outcome quizzes, like other quizzes.
- **Shared reports** chart outcomes from `report_source` (each row now
  carries its outcome key), with small groups hidden as elsewhere.

## 2026-12-17 — P3 pack, spec 57: dependent dropdowns (migration 144)

- **A level is a dropdown question** with `settings.dependent`
  (`source` list or places, `listId`, `level` 1–4, `parentQuestionId`,
  `notListed`, `lockedPlaceholder` up to 60 characters, `searchable`
  auto/always/never). Its own options may then be empty. The Places
  options (city size 15,000/5,000/1,000, countries, the region level's
  name, hidden and renamed places) live on the chain's first level, in
  the versioned schema, not in form settings, so a published version
  keeps what it was published with.
- **Answers** are `{value, label}`, or `{value, label, notListed: true}`
  for typed-in text (200 characters). Partial saves only check the
  shape; the submit check (`checkDependentAnswers`) walks the levels in
  order, refuses a value that isn't under its parent with a 422 ("That
  city isn't in Maharashtra. Pick it again."), drops a level whose
  parent has no answer, and **rewrites labels from the list** (the
  server is authoritative). Logic and piping read the label ("If State
  is Maharashtra"), so rules on a level compare text; the builder warns
  when a rule's value is no longer in the list.
- **Items** keep the values above them (`parent_path text[]`) rather
  than a parent id, unique per `(list, parent_path, value)`, so a save
  replaces every item in one transaction (`replace_choice_list_items`,
  service role only) and the lookup by path needs no joins.
- **Sheet lists** are columns on `choice_lists` (connection, locator,
  columns, refresh times, last error) rather than a separate source
  table. Google Sheets only, Pro and up (`data_lookups`, as P2 spec 11),
  refreshed every 15 minutes by the connectors cron; a failed read keeps
  the last items. A plan without sheet lists stops refreshing them.
- **Copies:** a list copied to another workspace keeps `copied_from`
  (the first list's id), and lookups use `id = X or copied_from = X`
  within the form's workspace, so a moved form's published versions
  work unchanged (they are never rewritten). Moving a form copies the
  lists its draft and published versions use; a copied sheet list is
  paused until confirmed. An agency template opened in a client
  workspace copies its lists there; a sheet list arrives as plain rows.
  Duplicating within a workspace shares the lists.
- **Places** come from GeoNames (countries, admin1, cities1000), all
  172,430 places loaded, filtered by population per form; capitals and
  regional seats (PPLC, PPLA*) always show. Cities are biggest first;
  countries and regions A–Z. Places with no region, and countries with
  none, go under `{CC}.00` (named after the country when it has no
  regions, else "Other areas"). Values: ISO country codes, admin1 codes
  ("IN.16"), GeoNames ids for cities.
- **Reload:** every three months (`haikuform-places-reload`, 03:30 UTC on
  1 January, April, July, October, calling `/api/cron/places`), and
  `npm run places:load [-- folder]` by hand. A download that looks cut
  short (under 200 countries, 3,000 regions or 100,000 places) changes
  nothing.
- **Loading choices:** lists of 2,000 items or fewer and a Places
  chain's countries go in the page; other levels come from
  `GET /api/f/{formId}/choices/{questionId}?version=&parent=`, at most
  5,000 at a time, 120 requests a minute per IP and form. Published and
  archived versions are cached at the edge (a day for Places, 60 seconds
  for lists, which is how an edited shared list reaches every form
  within a minute; no purge, since the Vercel token isn't configured);
  `version=draft` is for the form's members only and never cached. The
  builder's Preview loads choices too, a read-only exception to Preview
  making no requests.
- **Visibility:** a level is hidden when its parent is hidden, and when
  the parent was typed in and this level takes no typed answers. A
  required level is waived while the level above has no usable pick.
  Changing a level clears the ones below ("Cleared because you changed
  the state.").
- **Outputs:** the label in reports, CSV, email and piping; a
  "{Question} value" CSV column when values differ from labels; webhooks
  and API `{value, label}` plus `not_listed: true`; app mappings offer
  the label or `→ Value` per level. Summary, shared reports and
  cross-tabs count the 20 most picked labels, then "Others" and "Not
  listed". Prefill takes a value; the label is filled in, or a value
  that doesn't fit its parent dropped, once the level's choices load.
  No default answers on dependent levels.
- **Lists page** (`/lists`): pasted rows (commas or tabs) or a CSV
  (header row, optional "{Level} value" columns), up to 5 MB, 50,000
  rows, 5,000 choices under one parent, 2–4 levels, 200 lists per
  workspace (a trigger enforces it). Saved through
  `POST /api/lists/save` (multipart; server actions stop at 1 MB),
  parsed again on the server whatever the preview said, 30 saves an hour
  per workspace, logged as `choice_list.saved` / `choice_list.deleted`.
  A list a form uses can't be deleted. CSV downloads prefix
  `= + - @` with `'`.
- **GeoNames credit** ("Places data © GeoNames, CC BY 4.0", linking to
  geonames.org) shows under every Places question, white-label forms
  included, as the licence asks.
- **2FA policy** on the three GeoNames tables too (the coverage test
  now reads table names with digits, such as `geo_admin1`).

## 2026-12-17 — P3 pack, spec 29: documents from your own templates (migration 145)

- **Two kinds:** HTML templates written in the editor (Write view: a
  sandboxed frame without scripts, B/I/U/H1/H2; or HTML), up to 200 KB,
  PDF only; Word templates (.docx up to 10 MB; .docm and files with a
  `vbaProject.bin` refused), DOCX and/or PDF. A Word file's PDF goes
  through mammoth's HTML, so text boxes, columns, footnotes and tracked
  changes get the spec's warning on save.
- **Tag language** (`src/domains/doc-templates/language.ts`, pure, for
  the editor too): `{{answer.key}}`, `{{response.number|date}}`,
  `{{form.title}}`, `{{workspace.name}}`, `{{hidden.x}}`, `{{calc.x}}`;
  `date`, `money`, `upper`, `lower`; `{{#if}}`, `{{#unless}}`,
  `{{#each}}…{{this}}` with named closings (`{{/if}}`); no `{{else}}`
  (not in the spec). Signing places (`{{sign.signer1}}`, `initials`,
  `date_signed`) print as dashed boxes for spec 30. Answers are
  HTML-escaped; an empty answer prints nothing; a question no longer on
  the form prints empty. Unknown tags, unknown formats, unclosed blocks
  and `{{this}}` outside `{{#each}}` block saving, with the line (or the
  paragraph in a Word file) and the nearest known tag; the editor's
  "Use answer.phone" applies it. Word files fill through docxtemplater
  (`{{ }}` delimiters, paragraph loops, a small module for the named
  closings), so a tag Word split across runs still works.
- **Keys** live on the form (`forms.document_tag_keys`, question id →
  key), not in the schema, so published versions stay untouched. Made
  from the title (ASCII, `q_` before a digit, `question` for a title
  with no Latin letters, `_2` for a repeat) and saved for every current
  question the first time any template is saved; renaming a key
  rewrites the form's HTML templates and Word files (a Word file where
  the tag is split across runs is named for the owner to fix).
- **Response numbers** (`{{response.number}}`): per form, given the
  first time a document needs one (`response_number()`, a counter on
  the form, never reused, so Trash and restore keep them).
- **Making documents:** `generated_documents` rows are the jobs. The
  submit route queues them (nothing renders inside it) and returns the
  respondent's links; the submit's after-work makes them (up to 30 s)
  before the emails, so the confirmation can carry the PDF. A job is
  claimed by `claim_documents()` (at most 3 rendering at once per
  workspace, a 2-minute lease), and retried at 1, 5 and 30 minutes, then
  Failed with the reason; a document over 50 pages fails at once.
  Chromium (playwright-core; @sparticuz/chromium on Vercel) runs with JS
  off, every request refused except our own public storage (answers'
  pictures are inlined as data), 60 s per document. Fonts are Noto Sans
  plus Devanagari, Bengali, Tamil and Arabic, embedded as data and only
  for scripts the text uses.
- **On Vercel** only `/api/documents/run` (and the editor's preview)
  carries Chromium (`outputFileTracingIncludes`); other functions ask it
  with CRON_SECRET: production at `NEXT_PUBLIC_APP_URL`, a preview at
  its own `VERCEL_URL` (a protected preview refuses, and its documents
  wait). Elsewhere (local, CI) documents are made in-process. The
  connectors cron (daily) also asks it for anything still due; the
  ending page asking after a waiting document, "Make again" and the
  next submit run it too. With cron jobs daily on this plan, a retry
  can wait for one of those.
- **Monthly count:** metric `documents` (`usage_counters`), taken once
  per document before it's made; test responses don't count. Pro 500,
  Business 5,000, Agency 10,000, Enterprise 10,000 (not in the spec:
  same as Agency); templates per form Pro 5, others 20. Over the limit
  a document waits as Over limit (checked hourly) for 7 days, then
  fails; the ending page hides its button.
- **Triggers:** every response, responses that match a condition (the
  logic condition editor), or only by hand. "Only from an automation"
  waits for spec 27 (`automation_run_id` has no foreign key yet; the
  spec's `num_nonnulls(...) = 1` check became `<= 1` because both
  references are `on delete set null`). Each template makes its
  automatic documents once per response (a unique index); a respondent
  edit makes new copies of templates that remake on edit (old ones
  kept); "Make again" uses the template's newest version.
- **Respondent download:** off by default. The submit reply carries
  each document's id and a token (HMAC, purpose
  `document-download`, tied to the document and the response, 24 h);
  `/api/documents/{id}?t=` says preparing / ready (name, size) /
  unavailable, and `/file` redirects to a 60-second signed storage link.
  Both work on custom domains. After 20 s: "It's taking a little
  longer. We'll email it to you." when the confirmation carries it.
- **Emails:** the confirmation and new-response emails attach the
  newest copy of each template set to go with them, up to 10 MB in
  all; beyond that, links valid 7 days.
- **Drive:** "Save to Google Drive" uses the form's linked Drive app
  and folder, as a connector job (`google_drive.save_document`, retried
  like any delivery, never blocking email), tagged with the document's
  id so a retry doesn't upload twice; optionally a folder per day.
- **Confidential forms** make no documents. Encrypted answers (spec 38)
  will print empty.
- **Deleting:** a document's file is queued for removal when its row
  goes (the response deleted, retention, a privacy erasure, the form
  deleted), except when the response goes to Trash: the snapshot keeps
  the rows and the files stay for a restore; purging the Trash queues
  them. A template's Word file goes with the template.
- **Limits:** preview 20 a minute per member, "Make again" 10 a minute;
  saving checks the plan, the template count, tags, the 200 KB / 10 MB
  sizes, and that "attach to the confirmation" has an email question.
- **The "question is gone" email:** after a publish, each template using
  a tag the published form no longer has emails whoever last saved it
  once per tag (until it's saved again); the editor and the list show
  the missing tags.
- **Audit:** `document_template.saved`, `document_template.deleted`,
  `document_template.key_renamed`, `document.made_again`.

## 2026-12-17 — P3 pack, spec 30: fillable PDFs (migration 146)

- **Reading:** pdf-lib reads the AcroForm (names, kinds, boxes on each
  page, tooltips, comb and maximum length, multi-line, options, a date
  format from the field's AFDate script). A password-locked file and an
  XFA-only form are refused with the spec's words; a hybrid form (XFA
  plus AcroForm fields) is accepted and filled through its AcroForm,
  its XFA part dropped. Over 50 pages or 300 fields is refused; a file
  with no fields is accepted with "No fields found. Draw boxes where
  the answers should go." The browser shows pages with pdf.js, the file
  streamed through our own route (members only; the bucket stays
  private).
- **Links** (`pdf_templates.links`, field id → link): an answer, a
  response detail (number, date, form title, workspace name), fixed
  text, or left empty; font size Auto (10 pt down to 6 in half points,
  then cut with "…" and logged) or 6–14; alignment; capitals; a
  checkbox's "ticked when"; a radio or list's option map. Saving
  refuses a link to a question not on the draft, or an answer that
  can't fill the field (a file upload never fills text; only a
  signature fills a signature).
- **Auto-link** runs in the browser, without AI: field names and
  tooltips against question titles and tag keys (common words dropped,
  a few synonym groups such as name/applicant, PIN/postcode, mobile/
  phone), only where the answer fits, skipping ties and questions
  already used, never over the owner's links; each guess is marked
  "Check" until the owner says it looks right.
- **Drawn boxes** (Text, Checkbox, Date, Signature) are always drawn as
  text or ticks onto the page, not added as PDF fields, so they look
  the same flattened or not. Built-in plus drawn stay at 300 at most.
- **Filling:** Haikuform draws the values itself (Noto fonts per
  script, so Marathi prints in Devanagari) and removes the fields when
  flattening (the default). Kept editable, text fields get the value
  and an appearance in one font, the field's main script. Line breaks
  in single-line fields become ", ". JavaScript, open actions and field
  actions are stripped from every output. What didn't fit or match
  ("No PDF option for 'Part-time' in Course") is the fill log, kept in
  the ready document's `error` and shown under it on the response.
- **Jobs** are spec 29's: `generated_documents` rows with
  `pdf_template_id`, the same queue, retries at 1/5/30 minutes, 30 s
  per PDF, the monthly documents count, respondent download, email
  attachments and Drive. "From an automation" waits for spec 27; a
  signature field going to a spec 28 signer waits for spec 28.
- **Make a form:** one question per field in reading order (page, then
  top to bottom, then left to right), titled by the tooltip or a
  readable name; text → short or long text (multi-line or taller than
  40 pt), checkbox → yes/no, radio/dropdown → single choice, date →
  date, signature → signature. Fields linked to fixed text, a response
  detail or left empty aren't asked. One page per PDF page, the
  progress label "Page 1 of 3". The new form gets its own copy of the
  file and a PDF row linked to its questions (every response,
  respondent download on, the note on); if anything fails the new form
  and the copy are removed.
- **Note on the form** (screen pdf-m1): "This form fills in
  {file}. You can download the filled PDF at the end." when a PDF has
  the note on and respondent download on.
- **New version:** uploading over a PDF keeps the links of fields with
  the same name and kind, and the drawn boxes; the old file is removed.
- **Deleted questions:** after a publish, a PDF linking to a question
  the form no longer has shows "Not linked" there and emails whoever
  last saved it once per missing question.
- **Plans:** Pro and up (the `document_templates` feature); 5 PDFs a
  form on Pro, 20 on Business, Agency and Enterprise
  (`pdf_templates_per_form`). Uploads 10 an hour per member, previews
  20 a minute. Preview uses the newest response when the member may
  see responses, otherwise stand-in values (digits in comb boxes).
- **Audit:** `pdf_template.uploaded`, `pdf_template.saved`,
  `pdf_template.deleted`, `pdf_template.form_made`.

## 2026-12-17 — P3 pack, spec 26: approval workflows (migration 147)

- **Flow:** one per form, up to 3 steps on Pro (5 approvers a step),
  10 on Business, Agency and Enterprise (20 a step); `approvals`,
  `approval_steps` and `approvers_per_step` plan keys. Steps run in
  order; "Any one approves" or "Everyone approves"; one rejection
  rejects the response. A step can run only when a condition on the
  answers holds; a step that doesn't apply is skipped and the timeline
  says so.
- **Approvers:** a workspace member, an email address, or "from an
  answer" (a choice question's options mapped to emails, so the
  Department picks the approver). A backup approver takes the step
  when no one else can decide. With "Don't let people approve their
  own response" (on by default) an approver whose email matches the
  respondent's is skipped. A step with nobody left stops the flow
  ("No approver for Department: Legal") and emails the workspace
  owners and admins.
- **Start when:** every new response, or only responses matching a
  condition. "From an automation" is stored but starts nothing until
  spec 27.
- **Versions:** saving changed steps makes a new flow version; a
  response stays on the version it started with. New step rows are
  written before the flow points at them, and a save made from an older
  copy is refused ("Someone else saved this flow. Reload to see it.").
- **Links:** each pending decision gets its own link,
  `/review/{token}`; the respondent gets `/a/{token}`. Tokens are HMACs
  of the row id with the `approval-link` signing key; only their
  sha-256 is stored. Opening a link never decides: the decision is a
  POST from the page. Both pages are sent with no Referer and
  noindex, and are light-themed whatever the viewer's theme. The status
  page never shows approver emails; names only when the owner turns
  that on.
- **Deciding:** Approve, Ask for changes, Reject; the last two need a
  comment of 5 characters or more, which the approver may share with
  the respondent. A second decision on a closed step gets "X already
  approved this step at HH:MM. No decision is needed from you." Members
  can also decide on the response page; admins can approve for
  everyone or cancel, both with a reason, both audited.
- **Ask for changes** emails the respondent an edit link (14 days,
  outside the form's edit limit). Their edit starts the next round at
  the same step or the first step (owner's choice), up to 5 rounds.
- **Reminders and timeouts** (pg_cron every 15 minutes): first reminder
  after 24 hours, then every 48, at most 3 (owner can change: 4–72,
  24–168, 0–5). After 7 days (1–30) a step times out once: notify the
  owners (default), approve, reject, or hand to the backup.
- **Webhooks:** `approval.decided` per decision (dedupe on the
  decision id). CSV adds "Approval", "Approval decided at (UTC)" and a
  "Step N decision" column per step for the latest round. Responses
  table: an Approval column, filter, and bulk Approve (50 at a time)
  for the rows you can decide.
- **Trash and members:** trashing a response cancels its pending
  approvals; a member leaving the workspace has their pending rows
  marked "Left the workspace" and the step goes to the backup or stops.
- **Audit:** `approval_flow.saved`, `approval.decided`,
  `approval.bulk_approved`, `approval.override_approved`,
  `approval.override_cancelled`.

## 2026-12-17 — P3 pack, spec 28: e-signature workflows (migration 148)

- **Plan:** `signatures` on Pro and up. `signing_requests_per_month`:
  Pro 50, Business 500, Agency and Enterprise 1,000;
  `signers_per_request`: Pro 5, the rest 10. The count is the
  workspace's own (an agency's client workspaces don't pool it, unlike
  other usage) and resets at the start of each month. The 51st request
  on Pro is refused: "You've used 50 of 50 signing requests this month."
- **What is signed:** a document from a template (spec 29), a fillable
  PDF filled from the response (spec 30), a fixed PDF the owner uploads
  (20 MB, 50 pages, no passwords), or the response as a PDF. The
  original is stored and hashed before anyone signs.
- **Fields:** Signature, Initials, Date signed, Full name, Text box,
  Checkbox, each for a signer, dragged (or clicked) onto the page in
  the setup. Stored as PDF points from the page's bottom left, so they
  land in the same place whatever the screen. A field on a page past
  the document's end moves to its last page. Templates can place them
  with `{{sign.signerN}}` tags: the printed box becomes a link to a
  marker host, its rectangle is read back as a field, and the link is
  removed.
- **Signers:** up to the plan's limit, in order; the same order number
  signs at the same time. Signer 1 can be the respondent, who by
  default signs straight from the ending page (no email). Others get
  "Review and sign" emails when their turn comes. Each signer's link is
  an HMAC of their id and a version number with the `signing-link`
  key, so reminders resend the same link and changing the email bumps
  the version, which kills the old link. Only its sha-256 is stored.
- **Opening is not signing:** a GET of `/s/{token}` (what mail scanners
  do) records "opened" once and nothing else. Signing is a POST that
  needs the consent box, a signature, and every required field;
  optionally an emailed 6-digit code first (10 minutes, 5 tries, 3
  codes an hour).
- **Sealing:** when the last signer signs, the request goes to
  `sealing`; the job stamps the fields, flattens the form, adds a
  footer to every page ("Signed with Haikuform · Request … · Check this
  copy at …/verify") and an audit certificate page (times in UTC, each
  signer's email, IP and device, the original's SHA-256), then signs
  the PDF with Haikuform's own certificate (PKCS#7, kept in Supabase
  Vault, made on first use). The footer can't carry the sealed file's
  own hash, so it carries the request id and the verify link; the
  sealed SHA-256 is stored and shown on the request page.
- **Verify page:** `/verify` hashes the file in the browser and sends
  only the hash; the answer is the sealing date or "No match". The file
  never leaves the device.
- **Audit trail:** `signature_audit_events` is append-only (no update
  or delete for any role, the service role included); each event
  stores the hash of the one before. The request page says "Audit
  trail intact" or "damaged" by recomputing the chain; the test deletes
  a row as the database owner to prove it notices. CSV export in UTC and
  IST, with spreadsheet formulas neutralised.
- **Statuses:** preparing, sent, in progress, sealing, completed,
  declined, expired, cancelled (voided), paused, failed. Preparing,
  sealing and failed are ours (jobs retry at 1, 5 and 30 minutes; a
  document that can't be made fails with the reason).
- **Declining** needs a reason of 5 characters or more; signing stops
  for everyone and the owners and earlier signers are emailed.
- **Reminders and expiry** (pg_cron every 5 minutes): every 3 days
  (1–7), up to 3 (0–5); links expire after 30 days (1–90). An expired
  request can be resent with a new date. A hard bounce pauses the
  request ("Email to signer N bounced") until the owner changes that
  signer's email.
- **Edits and Trash:** a response edited before everyone signed voids
  its request ("The answers changed after this was sent"); a new one
  starts when the form starts one for every response. A response sent
  to Trash voids its unfinished requests ("The response went to
  Trash").
- **When it starts:** every new response, when an automation asks
  (stored; spec 27 starts it), or only by hand ("Send for signing" on
  the response page).
- **After sealing:** everyone gets the signed PDF attached (on by
  default), optionally saved to the form's Google Drive folder, and a
  `signature.updated` webhook fires on each change of status.
- **Legal note:** shown on the setup page: simple electronic
  signatures, and in India some documents need Aadhaar eSign or a DSC
  and some can't be signed electronically. We don't do Aadhaar eSign.
- **Audit (workspace log):** `signing_setup.saved`,
  `signature.sent_by_hand`, `signature.voided`,
  `signature.email_changed`, `signature.resent`,
  `signature.downloaded`.

## 2026-12-18 — P3 pack, spec 27: automation builder (migration 149)

- **Plan:** `automations` on Starter and up: Starter 3 per form, 5
  steps each, 1,000 runs a month; Pro 20 / 25 / 10,000; Business
  50,000; Agency and Enterprise 100,000. Wait steps and scheduled
  automations (`automation_waits`) are Pro and up. On a downgrade the
  newest automations past the limit, and any with a wait or schedule
  on Starter, are paused with the reason ("Paused: your plan allows 3
  automations per form."). Runs count from the month's start; a run
  past the limit is kept as "Over limit" for 7 days and runs once
  there's room. The owner is emailed at 80% and 100%, once a month
  each.
- **Triggers:** new response (optionally partial responses left 30
  minutes), response edited (any or chosen questions), approval
  decided, payment received (one run per response, whatever the
  number of payments), signing finished (optionally declined or
  expired), and a schedule (every day / week / month at a time, in
  the form's `meta.timezone`, default Asia/Kolkata — there's no
  workspace time zone; responses since the last run or all matching,
  500 at most per run).
- **Steps:** Send email, Add or update a Google Sheets row (matches a
  header column; writes the Sheets integration's column layout), Add
  to HubSpot (the HubSpot integration's field mapping; optional deal),
  Send a webhook (a configured endpoint; signed as usual, event
  `automation.step`), Send to an app (through spec 1's connector
  queue, so its limits and retries apply, even when that link is
  off), Create a document (spec 29/30 template), Start approval and
  Ask for signatures (the form's own approval flow and signing setup;
  "wait" holds the run until it's decided), Wait (5 minutes to 30
  days, or until a date answer ± an offset), and If / else (answers,
  approval status, signing status or an earlier step's outcome; nests
  3 deep). No SMS or WhatsApp step.
- **Step ids and tags:** steps are `step1…`, branches `if1…`,
  numbered in order through branches; inserting or moving renumbers
  and rewrites `{{stepN.…}}` tags, `stepId` references and email
  attachments to match. Later steps can use earlier steps' outputs
  (`{{step2.document_link}}`, `{{step3.contact_id}}` …). Saving checks
  the chain and says plainly what's wrong ("Step 4 uses
  {{step2.document_link}} but step 2 doesn't create a document");
  problems don't stop a save while it's off, but do stop turning it on.
- **Versions:** a changed chain is a new version; the last 20 are kept
  and a run finishes on the version it started with.
- **Running:** each event makes one run (unique on automation,
  response and event, so the same event twice runs once). The cron
  runs every minute; due runs are claimed with a 2-minute lock and
  walked step by step within a 40-second budget (not strictly one step
  per claim). A run made from a response runs straight away after the
  response is saved. A failed step retries on network errors, 429 and
  5xx at 1, 5, 30 minutes, then 2, 6 and 12 hours (7 tries); 400,
  401, 403, 404 and 422 fail at once with a plain message ("401:
  HubSpot sign-in expired. Reconnect HubSpot, then retry."). Each
  step says "Stop the run" or "Skip and carry on"; steps needing a
  skipped step's output are skipped too. A run lasts 90 days at most.
- **Retry from a step** keeps the earlier steps' results and doesn't
  send them again; "Retry all failed" does up to 200 runs. Email and
  app steps carry idempotency keys per run, step and try group.
- **Failures:** the owner is emailed on an automation's first failure
  in 24 hours, with a link to the failed runs; after 20 failures in a
  row it pauses ("Paused after 20 failures. Fix the step and
  resume."). A daily digest lists other failures.
- **Loops:** an automation's action that fires another trigger
  (approval, signing) carries the depth; past 3 the run stops ("Stopped
  to prevent a loop"). Automations never change answers, so "Response
  edited" can't loop.
- **Tests:** "Test with a response" runs on a completed response:
  emails go only to the tester with "[Test]" in the subject, Wait
  steps are skipped, other steps show "Would send" and the exact
  payload unless "Call apps for real" is on. Test runs aren't in the
  log, don't count, and their payloads are never stored; they're
  deleted after a day.
- **Privacy:** the run log keeps field names and sizes ("email (24
  chars)"), not values. Runs are kept 90 days. Deleting a response
  stops its runs ("Response was deleted").

## 2026-12-18 — P3 pack, spec 31: respondent portals (migration 150)

- **Plan:** `respondent_portal` on Business and up (Agency, Enterprise
  too); the settings tab shows the Business badge and an upgrade link
  on lower plans. When a workspace drops below Business, the daily
  cron emails the owner once ("Your respondent portal closes on
  {date}") and the portal stays open 14 days from that email, then
  shows "This portal is closed." Back on Business, the warning clears.
- **Address:** `/portal/{workspace slug}` on the app (and an agency's
  app host); `/portal` on the workspace's verified custom domain (the
  proxy rewrites it to the internal `/portal/_d`, and the page finds
  the workspace from the domain header the proxy sets; `/portal/_d`
  on the app is 404). A portal that was never set up is 404; one
  that's off says it's closed.
- **Whose response:** each portal form names its email question.
  `responses.identity_email` holds that answer trimmed and lowercased
  (nothing else: dots in Gmail addresses count), set by a trigger on
  `answers` and backfilled in batches when a form joins or its
  question changes. Only completed, non-preview responses of forms in
  the portal show. Leaving the portal clears the column.
- **Sign-in:** a 6-digit code by email, 10 minutes, 5 tries (the 6th
  is refused even when right), one code a minute (a new one cancels
  the last); limits 5 an hour per email, 20 per IP, 200 per
  workspace, and 10 checks a minute per IP. The first step always
  answers "If we have anything from you, a 6-digit code is on its way
  to {email}." and takes at least 600 ms, so it never tells who has
  responded; no email goes to an address with nothing. Codes are
  stored as a salted SHA-256, sessions as a SHA-256 of a 32-byte
  token.
- **Sessions:** cookie `hf_portal` (HttpOnly, Secure, SameSite=Lax,
  path = the portal's address), 1, 7 or 30 days as the owner picks
  (default 7). "Keep me signed in" off, or "Shared computers" on,
  makes a browser-session cookie with a 1-day server limit; shared
  computers also end after 24 hours idle. "Sign out on all devices"
  for the respondent; "Sign everyone out" for the owner; turning the
  portal off signs everyone out.
- **What shows:** per form, answers (with chosen questions hidden;
  questions hidden from respondents never show; hidden fields,
  calculations and scores aren't questions, so never show), status
  (spec 26's labels and "Step N of M: name"; "Received" without a
  flow or with status off) and documents (spec 29/30 documents marked
  "respondent can download", ready, not tests). Hidden answers are
  left out of the query, so they never reach the browser. Uploaded
  files download as attachments. Answers are the current ones; "Edited
  {date}" comes from the latest respondent version.
- **Edit:** follows the form's response-edit settings (window, max
  edits, closed form, decided approvals). The portal mints its own
  15-minute edit token (a separate column), so the emailed edit link
  keeps working; with no emailed link, the window runs from
  completion.
- **Branding:** white-label logo and colour, else the email branding's
  logo and accent, else initials. The page title is the portal name
  alone and the link preview names it; with white-label on, no page,
  title or email says Haikuform. Codes go through the workspace's
  sender (spec 39's own SMTP isn't built yet).
- **Not built:** spec 38's encrypted answers (nothing to hide yet),
  custom fonts in the portal.

## 2026-12-18 — P3 pack, spec 39: custom SMTP (migration 151)

- **Plan:** `custom_smtp` on Pro and up; each workspace (each agency
  client too) has its own settings. Lower plans see Settings → Email
  with the Pro badge. A workspace that drops below Pro sends through
  Haikuform's email again at once (settings are kept).
- **Where:** a new Settings tab, **Email** (the app had no Email tab;
  the screen's other tabs already exist elsewhere), with Sending,
  the DNS panel, what goes through the server, and the last 50 events.
  Owners and admins only.
- **Which emails:** owner and teammate notifications (the new-response
  emails, notification rules and daily digests), confirmation emails to
  respondents, approval emails, and portal sign-in codes (always sent
  by Haikuform when the server fails, even with "Don't send"). Spec 62's
  recovery emails will use it when built. Not survey sends (specs
  40–42), account emails, or the app's other emails (documents sent on
  their own, bookings, reports, connectors' notices).
- **Queue:** these emails go into `outgoing_emails` and an every-minute
  cron sends them (a portal code also starts its workspace's run right
  after the request, so it doesn't wait for the minute). The rest of the
  app keeps sending straight to Resend. The queue keeps each email's
  body until a day after it's sent (held emails keep theirs so they can
  be resent); rows go after 30 days. Attachments over 15 MB skip the
  queue. Without Resend configured at all, nothing queues either.
- **Password:** in Supabase Vault; the settings row holds only the
  secret's id, and admins' reads can't see even that (column grants).
  Saving writes the row and the secret in one database function; a
  replaced password is deleted at once; turning off keeps it 7 days
  (turning on again with the saved password stops that); deleting the
  settings or the workspace deletes it.
- **Connecting:** the host must be a name (not an IP address, not
  `.local`/`.internal`/`.localhost`). It is resolved before every
  connection and every address must be public (the webhook guard's
  ranges); the connection goes to the address checked, with the name
  kept for the certificate check (no DNS rebinding). TLS always
  (STARTTLS required on 587/2525, TLS on 465), certificates always
  checked, TLS 1.2 or later. 10 seconds to connect, 30 per email; one
  pooled connection per workspace, 50 emails per connection. nodemailer
  10 (8.x has open advisories).
- **Failures:** temporary (timeouts, refused connections, 4xx) retry
  after 1, 5 and 15 minutes, then the fallback rule; a recipient's 5xx
  fails that email only; 535 / a certificate error / a refused From / 3
  temporary failures in a row make the server Failing. While failing,
  every email follows the fallback rule and the server is tried with a
  real email every 15 minutes; one success marks it Working. An email
  held by the hourly limit for 2 hours also follows the fallback rule.
  Fallback is Haikuform's email with the owner's From name and
  reply-to; "Don't send" keeps it as held, resendable from the page.
- **Alerts:** owners and admins get "Your mail server isn't sending:
  {workspace}" through Haikuform's email at most once per 6 hours, and
  one "… is sending again" when it recovers. A red banner shows on
  Settings → Email and on the dashboard (admins). **Teams/Discord "Mail
  server problems" isn't built:** those alerts are per form and fire on
  responses; a workspace-level alert there would need its own delivery
  path. Recorded for later.
- **Events:** `smtp_events` adds a `label` ("Confirmation to
  meera.i…@outlook.com") so the list says what each email was; never
  a whole address or a body. The reply line is trimmed to 300
  characters and never includes the password.
- **Test sends:** 10 an hour per member, to their own address or one
  they type; "Test and save" sends the test with the values on screen
  and saves only when it passes.
- **DNS:** SPF (following includes, at most 30 lookups to count them;
  over 10 warns), DKIM at `{selector}._domainkey` (Can't tell without a
  selector), DMARC. Advice only; checked after each save, on Check
  again, and daily.

## 2026-12-18 — P3 pack, spec 40: send surveys to a contact list (migration 152)

- **Plan:** `survey_sends` on Starter and up, as written. Daily emails,
  contacts per list and lists: Starter 200 / 2,000 / 5, Pro 1,000 /
  10,000 / 25, Business and up 5,000 / 50,000 / unlimited. Invites and
  reminders count against the day (in the workspace's time zone); test
  emails don't. Agencies: 20,000 a day across all clients (UTC day).
- **Where:** a new **Contacts** page (sidebar, after Leads) for lists
  and contacts, and **Email to a list** on a form's Share page with
  "Sends on this form"; each send has its own page,
  `/forms/{id}/share/email/{sendId}` (setup while a draft, then status).
- **Links:** `/s/` is taken by signing links, so personal survey links
  are `/i/{token}` and the Unsubscribe page is `/u/{id}.{signature}`.
  The token is an HMAC of the recipient's id with the app's secret
  (so reminders can carry the same link); only its SHA-256 is stored,
  set when the invite goes. Links close 30 days after the invite, or
  with the form. Pages are no-referrer, no-store and noindex, on the
  app and custom domains. Error reports have link keys removed (a
  Sentry `beforeSend` for every token path), and our own logs carry ids
  only.
- **Prefill** reuses the Sheets prefill path: the link fills hidden
  fields the published form declares and prefillable questions, and
  locked answers are enforced by the completion route as for Sheet
  links. The response is tied to the recipient at start; a trigger on
  the response's status marks them Started (first answer) and
  Completed. A completed recipient's link says "You've already
  answered. Thanks!" (or opens the edit when the form allows edits).
- **Unsubscribe:** List-Unsubscribe is the https one-click link only
  (no mailto: Haikuform receives no mail). Opening `/u/…` only asks;
  the button (or the one-click POST) unsubscribes the contact from
  every survey the workspace sends. Someone who already completed stays
  Completed.
- **Bounces and complaints** come from the existing Resend webhook by
  the survey email's message id: the recipient and the contact are
  marked, queued invites to them are skipped, and the address goes on
  a hashed suppression list shared by all workspaces. Each webhook
  event is applied once.
- **Auto-pause:** after 200 sent, more than 5% bounces or 0.3%
  complaints pauses the send and emails the workspace's admins
  ("We paused 'December NPS' because 7% of emails bounced. Check the
  list before resuming."). Three automatic pauses in 30 days stop
  sending for the workspace until support clears it
  (`workspaces.surveys_cleared_at`; a staff screen for it is later).
- **Sending:** every minute, 100 at a time through Resend's batch
  endpoint, inside the send's window; a 429 or 5xx retries after 1, 5
  and 30 minutes. From is the owner's From name at `SURVEY_EMAIL_FROM`
  (a separate sending subdomain), or the agency's verified domain under
  white-label. Reply-to must be a member's address or on a verified
  domain of the workspace.
- **Lists:** a contact belongs to the workspace (merged by email) and
  can be on many lists; imports fill empty fields only and never
  overwrite a hand edit. Response and Sheet lists are read again before
  each send (Sheets also daily; row 1 names the columns). A list a send
  used can't be deleted (its contacts can).
- **Time zone:** the workspace's, set by its first send's picker; later
  sends use it.
- **Left for later specs:** recurring surveys (spec 42; `schedule_id`
  and `wave_no` are in the schema, unused) and the first question
  inside the email (spec 41, which uses `first_question_in_email` and
  `inmail_answer`).

## 2026-12-18 — P3 pack, spec 41: the first question inside an email (migration 153)

- **Links are `/i/{token}?a={index}`, not `/s/{token}`:** `/s/` is
  already the e-signature page (spec 28). The personal link from spec
  40 with `?a=` does the job, and closes, completes and edits the same
  way.
- **Saving waits for the page:** the answer is posted by the form page
  once it's visible, to `POST /api/surveys/inmail` (the token in the
  body, not the path, so it stays out of request logs). A GET saves
  nothing, so Safe Links, Mimecast and Proofpoint create no answers.
- **Which questions:** an opinion scale of up to 11 points, a rating
  of up to 5 stars (ratings are 5 or 10 in Haikuform; 10 stars is too
  wide for an email), or a yes/no that isn't a consent question
  (consent is never ticked from an email). There is no emoji-faces
  question in Haikuform, so that row of the spec is left out and the
  greyed reason doesn't mention it: "Your first question must be a
  star rating, an opinion scale of up to 11 points, or yes or no."
- **One response per recipient:** a tap reuses the recipient's open
  response on the same published version; after a republish it starts
  a new one. A second tap replaces the answer. Once submitted: 409.
- **"Count answers given only in the email" off:** the tap is still
  saved and the recipient still shows Started, but the response stays
  in progress (not partial), so it isn't listed or counted until the
  person answers more in the form.
- **Completion rate:** a tap that opens the form counts as a start, as
  any visit that starts a response does; an answer given only in the
  email is never a completion.
- **"Answered in email" tag:** on unfinished responses that started
  from a tap; once submitted it's a normal completed response.
- **Copied HTML** links to the form's own link with `?a=` and the
  tool's merge tag in `email=` (Mailchimp `*|EMAIL|*`, Brevo
  `{{ contact.EMAIL }}`, HubSpot `{{ contact.email }}`, Klaviyo
  `{{ email }}`, ActiveCampaign `%EMAIL%`, or the owner's own). It
  fills a hidden field named `email`; the panel says so when the form
  has none. The answer is saved through the usual start and autosave
  once the page is up, with duplicate blocking as normal.
- **The test email** links its answers to the form's public link (as
  spec 40's test button does); the owner's own taps count as member
  visits.
- **Email width** is now 600 px for every survey email (was 560).

## 2026-12-18 — P3 pack, spec 42: recurring surveys (migration 154)

- **The scheduler runs every minute,** inside the survey cron (spec
  40), before sends go out, so a new wave sends in the same run. The
  spec says every 5 minutes; every minute is cheaper to reason about
  (one partial index read) and waves start on time.
- **Waves are sends:** each wave is a `survey_sends` row and sends,
  pauses, cancels and reminds exactly like spec 40, so its page is the
  send page (with a link back to the schedule). Waves are left out of
  Share → Email to a list.
- **Links close when the next wave is due,** set when the wave starts
  (or after 7, 14 or 30 days if sooner; the last wave's after its days
  or 30). A wave's close time replaces the 30-day link limit, so a
  quarterly wave stays open until the next. When a wave starts early or
  late, earlier waves close then. Reminders stop when links close.
- **Pausing a schedule** keeps the current wave's links open until the
  date the next wave was due; resuming picks the next matching date at
  least 10 minutes ahead and never sends a missed wave late.
- **Skip recently answered** counts completed recipients of any send of
  this form (any schedule or one-off send), by completion time, as the
  spec says. Their reason reads "Answered on 3 Dec (wave 6)", or
  without the wave for a one-off send.
- **The trend** is NPS (whole number) for a 0 to 10 scale, the average
  (two decimals) for other scales and ratings, and each option's share
  for a single choice. It counts completed responses from the wave's
  links only. Points under 30 answers or for an open wave are hollow.
- **"Compare waves"** sits on the schedule page (two waves side by
  side, with a link to each in Responses → Summary), and every chart
  and table in Responses gets the Wave filter. Shareable reports (P2
  spec 9) don't take the trend chart yet: a report is a saved filter of
  Responses, and the Wave filter isn't one of its saved filters; noted
  for later rather than half-built.
- **A list a schedule uses can't be deleted** (as for sends), so "the
  list is deleted" pauses only if the list disappears by other means.
- **Downgrade, closed or trashed form, or a stopped workspace** pause
  the schedule when its next wave is due, with the reason on the page
  and an email to the workspace's admins.

## 2026-12-18 — P3 pack, spec 62: abandoned-form recovery emails (migration 155)

- **Unfinished answers are the existing partial responses**, not a new
  `partial_responses` table: the form's "save answers as people go"
  already keeps them in `responses`/`answers`, with resume links,
  retention and the Unfinished view. Recovery adds who agreed to be
  emailed (`recovery_contacts`, one per response) and the emails. The
  keep period is the form's existing unfinished-answers retention.
- **The tickbox decides the email, not the saving.** Answers are saved
  as people go by the form's own setting (with its own notice, P1); an
  unticked box means no contact row and no email. Payments and
  signatures (and any question the owner adds) are never saved in
  progress while recovery is on; they're sent with the submit.
- **The resume link is `/f/{slug}?resume={token}`** (the P2.8 link),
  not `/r/{token}`: `/r/` is already shared reports. It works on custom
  domains; the page removes the token from the address bar, and it
  only ever goes to our own origin.
- **A form republished since** keeps the P2.8 rule: the link starts
  fresh with a note rather than mixing versions. Expired or already
  submitted links show a message with the owner's name and no form.
- **Progress** is "You're 3 of 5 pages in" on classic multi-page
  forms, otherwise "questions in", worked out from where they stopped.
- **The worker runs with the survey cron** (every minute) rather than
  a new 5-minute cron.
- **Pipes**: {form title}, {start date}, and any question's title in
  braces ({First name}); text answers only.
- **The per-form limit of 500 a day** waits for the next day like the
  daily cap, and is skipped if more than a day late.
- **The Unfinished tab** for recovery lives on Responses → Recovery
  (with Delete); the existing Unfinished view of partial responses is
  unchanged.

## 2026-12-18 — P3 pack, spec 50: co-editing in the builder (migration 157)

- **Per-part locks, not a CRDT.** A part is a question (`q:{id}`, the
  welcome screen included, since it is a question type), an ending
  (`ending:{id}`), Design (`design`) or one top-level settings section
  (`settings:{key}`). Adding, deleting and moving take no lock and
  always merge; deleting a part someone else holds is refused with the
  spec's words.
- **The spec's `form_versions` history table is `form_snapshots`**: the
  name `form_versions` already holds the draft and published versions.
  The draft's existing `revision` is the spec's `draft_rev`.
- **One op row per save, not per keystroke.** The builder already
  saves at most every 400 ms; each save sends its commands as one
  batch (`form_draft_ops` row, `ops` an array). A changed question or
  ending is sent whole (`set` on the part), so two people never write
  inside the same part anyway.
- **The server merges.** `POST /api/forms/{id}/draft/commands` applies
  the commands onto the stored draft (validated like any save), then
  `coedit_commit` checks the revision under a row lock and retries the
  merge on the newer draft if it moved (up to 5 times). A save whose
  part is now someone else's keeps their version; the person sees
  "Ravi was editing this question" with what they typed to copy.
- **Seats are lock rows** (`seat:{session}`), 30-second leases renewed
  with the heartbeat, so the 10-editor limit (1 below Pro) is enforced
  by the server, not by presence. Two tabs of one person are one seat.
  Viewers (the 11th person, or the second person below Pro) are read
  only and can still comment.
- **The realtime channel token.** The session cookie is HttpOnly, so
  the server mints a 60-second HS256 token (role anon, claims
  `coedit_form` and `coedit_user`, no `sub`) after its own editor
  check, signed with the new `SUPABASE_JWT_SECRET`. The channel's
  policies call `public.coedit_channel_ok(topic)`, which is granted to
  anon and authenticated (an exception to "revoke new functions from
  anon": it only answers for the token's own form and person). A
  removed member's next token is refused, so they drop off within a
  minute. Without the secret the builder still saves as commands; it
  just shows no faces or cursors.
- **Broadcasts come from the database** (`realtime.send` inside the
  commit, restore and lock functions), so a change and its broadcast
  can't disagree. Other writers of the draft (AI edits, imports, the
  old save route) trigger a "reload" broadcast.
- **Auto versions** are taken on the first change after 10 quiet
  minutes and on every publish (trigger), plus "Before restore". Each
  lists the people who edited since the last version.
- **History is every plan** (7 days Free and Starter, 90 Pro, 1 year
  Business and up, as `version_history_days`); faces, cursors, locks,
  ten editors and comments are `co_editing` (Pro and up).
- **Comment rights** are `has_permission(workspace, 'comment_forms')`:
  owners, admins and editors, and viewers only if the workspace lets
  them. Comments are on questions, endings and Design.
- **No "View" menu exists** in the builder, so "hide others' cursors"
  is a toggle button by the faces.
- **Ask to edit** shows the holder a toast with Hand over and Keep
  editing; with no answer the lock moves after 15 seconds.
- **Mention emails** go at most once per person per form every 10
  minutes (the email cron sends what waited), and count as emails in
  the plan's quota.

## 2026-12-18 — P3 pack, spec 50: review fixes

- **A tab id is not proof.** Session ids travel in presence and lock
  events, so every co-editing function now ties a tab to the person who
  took its seat (`private.coedit_owns_seat`): leaving, releasing,
  taking, renewing, asking, handing over, saving and restoring need the
  caller's own live seat, and a lock counts as "yours" only when both
  tab and person match. Restoring therefore needs a seat too (a
  view-only tab can't restore).
- **Server events have their own topic.** Draft, lock, ask and restore
  broadcasts go on `form-server:{id}`, which browsers may only read;
  only `realtime.send` from the database posts there. Members still
  send presence and cursors on `form:{id}`. Realtime checks a channel's
  write right when it's joined, not per event, so a separate topic is
  the only way to stop a member forging a "restored" or "locks" event.
- **Offline conflicts are found on the server.** A save carries the
  revision its changes were made on; `coedit_commit` refuses (409,
  `conflict: true`, `targets` = every such part) when someone else's
  batch changed one of the same parts after it, or restored the form.
  The browser keeps the server's version of those parts, shows what the
  person had typed, and still sends their other changes. We don't throw
  away untouched edits on reconnect ("replays nothing" in the spec):
  nothing in them conflicts, and dropping them would lose work.
- **Logic rules are sent one rule at a time** (`rule:{id}`, legacy
  `logic:{id}`), merged by rule id, and lock the rule's own question
  (as stored and as sent, so moving a rule from Question 3 to Question
  9 needs both). Rules not tied to a question (on start, on completion)
  lock `settings:rules`. An edit to a rule someone else deleted doesn't
  bring it back.
- **Commenting is a member permission** (`comment_forms`, added to the
  Team settings permissions): on for editors, off for viewers by
  default. An agency's admins allow a client viewer to comment with the
  same per-member switch; no separate agency-wide setting was added.
  Viewers still don't join the live channel: presence shows editors.
- **A moved form takes its co-editing data along**: a trigger on
  `forms.workspace_id` moves versions, comments, ops and mentions, drops
  mentions of people outside the new workspace, and clears every lock
  and seat.
- **Channel tokens last 30 seconds** (renewed every 10), so a removed
  member loses the channel within 30 seconds, as the spec says.
- **Retention without a seeded plan key** keeps versions rather than
  falling back to 7 days.
- **Restore runs the shared-block check** every save runs, so an old
  copy of a locked library block can't come back through History.

## 2026-12-18 — P3 pack, spec 59: lead enrichment (migration 158)

- **Plan gate:** `lead_enrichment`, Pro and up, as the spec writes it.
  Responses already enriched stay visible after a downgrade; new ones
  aren't looked up.
- **A lease row, not an advisory lock.** The spec asks for an advisory
  lock on (workspace, domain) so two responses from a new domain spend
  one lookup. PostgREST pools connections, so a session lock can't be
  held across the lookup. `enrichment_take_domain` takes a 30-second
  lease row instead (insert, or take it over once expired). The second
  job waits a second without spending an attempt, then finds the cache.
- **The job queue is `response_enrichments` itself** (status pending,
  `next_attempt_at`, claimed with skip locked by `enrichment_claim`),
  not `connector_jobs`. It runs inline right after submit and from the
  connectors cron as the fallback. That keeps one row per response, the
  statuses the page shows, and retries at 1 and 5 minutes on network
  errors only.
- **"Wait for enrichment"** is done in the submit's own background
  work: it waits up to the chosen seconds (default 20) before emails,
  webhooks, Sheets and connectors are queued. When it finishes later:
  - pending `response.completed` webhook deliveries get `enrichment`
    added to their payload
  - if a delivery already went, endpoints receiving `response.completed`
    (or that chose the new "Company details" event) get a
    `response.enriched` event
  - connector syncs that already succeeded are queued again so mapped
    company fields reach the CRM

  Google Sheets rows aren't updated when enrichment arrives late (the
  row is appended once).

- **The free reader** uses the existing `safeFetch` and
  `classifyAddress`, with DNS checked before every hop. Redirects are
  followed by hand (at most 3) on ports 80 and 443 only. A domain that
  resolves to a private address ends as failed with reason
  `private_address`.
- **Logos** are always stored as 128px PNGs (sharp). SVGs are sanitised
  first. ICO files aren't supported, so the reader prefers the JSON-LD
  logo, then apple-touch-icon, then og:image.
- **Logo access:** logos sit in the private `enrichment-logos` bucket.
  Members read their own workspace's folder; the page signs a URL for an
  hour.
- **At the monthly limit** a provider lookup is skipped with
  `limit_reached`, and the free reader doesn't stand in for it. The
  pause should be visible, not silently replaced. The reader's own
  monthly cap is 2,000 a workspace.
- **A refused key (401/403)** marks the connection invalid ("Needs
  attention"), emails admins at most once a day, and is not counted
  against the month. The free reader still fills in when "Fill gaps"
  is on.
- **People Data Labs' balance** is read from the `x-totallimit-remaining`
  header (falling back to `x-ratelimit-remaining-total`). This needs
  checking against their current docs. Apollo shows "Apollo doesn't
  report a balance here." Hunter's balance comes from its account
  endpoint when the key is connected.
- **Test responses are never enriched** (no row, no lookup), so preview
  traffic never spends credits.
- **Removing a key deletes the connection row** (and the encrypted key
  with it); forms using that provider then end as failed `disconnected`
  until another source is chosen.
- **Who manages keys:** connecting or removing a key needs editor and
  publish rights plus admin or `manage_integrations`. Changing the
  form's settings needs editor and publish rights.
- **"Look up again"** needs editor and `view_responses`. It is limited
  to 10 an hour per member (`rateLimit`), skips the cache, and counts
  as a lookup.
- **Left out, per "Later":** person-level details and lead scoring.

## 2026-12-18 — P3 pack, spec 59: review fixes

- **Who reads enrichment:** a response's enrichment row is read like the
  response itself (`view_responses` through its current form) and is
  hidden on confidential forms. The cache, which lists the companies
  whose people answered, also needs `view_responses`. Confidential
  forms are never enriched (no row, no lookup).
- **The monthly lookup limit is the workspace's.** The spec says "for this
  workspace", so it is stored once (`workspaces.enrichment_monthly_limit`)
  and every form reads it. The form panel still shows the field, but
  only admins or members with `manage_integrations` can change it, since
  it caps spending on the owner's key. A form's old `monthlyLimit`
  value is ignored.
- **The cache is per source.** A provider's forms use only cache rows
  from that provider; a website-only answer never stands in for one.
  When the provider was asked and only the free reader found something,
  the row is kept under the provider, so the provider isn't asked again
  for 30 days. The free reader's forms use any row that found a company.
- **"Look up again" keeps what was known.** The row keeps its company
  while the new lookup runs. If the lookup ends skipped or failed, the
  earlier company stays, with the reason noted. At the month's limit
  the button refuses at once with the pause message.
- **Waiting deliveries keep their time.** Enrichment finishing adds the
  company to pending deliveries' payloads but no longer moves
  `next_attempt_at`, so quiet hours and retry backoff still apply. The
  submit already holds deliveries in process until enrichment finishes
  or the wait ends.
- **Time limits:** a submit holds emails and integrations for at most 25
  seconds (the form's wait, capped), and the documents get what's left
  of 45 seconds (5 to 30), all inside the request's 60. Above 25
  seconds, the wait setting is capped to that. The quiz timer's
  batch auto-submit only queues enrichment, which the connectors cron
  runs. The cron claims one job at a time for up to 15 seconds, after
  reminders and the calendar sync.
- **Moved forms:** triggers on `responses.form_id` and `forms.workspace_id`
  keep `response_enrichments` in step, so `move_form` (migration 124)
  needs no new version. Logos stay under the old workspace's folder,
  and the response page signs them with the server's client after the
  member's client read the row.
- **Hunter's balance** is read again from its account endpoint after a
  lookup, at most once an hour. The settings page shows the last
  balance read, even from an earlier month.

## 2026-12-18 — P3 pack, spec 58: gamification (migration 156)

- **Where it lives:** Settings → Rewards (Responses group), two tabs:
  Setup (points and badges, the reward at the end, who can play, ends
  on, 18+, terms link) and Prizes and plays (stats, stock and codes,
  plays, the legal check and the promoter). Settings save live, not
  with the draft: points and badges are in `reward_games.points`, so a
  change applies to the next respondent without a publish.
- **Points:** `perAnswer` (default 10) per answered question,
  `optionalBonus` (5) more for an optional one, `finish` (20) for
  submitting. The browser counts for the "N pts" counter and toasts;
  the server works the points and badges out again from the saved
  answers on the walked path at submit and keeps them in
  `responses.game_points` and `badges` (the request never sends a
  score). The counter off keeps `game_points` null; badges still work.
- **Badges:** up to 6, each with a milestone: first answer, 25/50/75%
  of the questions on the path, every optional question (needs at
  least one optional question), finishing (which also counts as
  100%). No timing badges. The 4 suggested ones start off. While
  answering, the browser's share uses every visible answerable
  question (it can't know the path ahead); the saved badges use the
  path.
- **Kinds:** `reward_games.kind` is nullable (the spec has it not null):
  null means "no reward at the end", so points can be on without a
  game. "Stop the game" sets `kind` and `live_at` to null; prizes,
  codes and plays stay.
- **Going live:** a game with a kind goes live (`live_at`) when the
  form is published and passes the checks, or with "Start the game" on
  an already published form. Publishing is refused (`reward_not_ready`,
  the first problem as the message) when the chances don't add to
  exactly 100%, there isn't exactly one "No prize" slice, nobody ticked
  the legal check, the business name or address is missing, the form
  takes a payment, the plan lacks reward games, or "once per email" has
  no required email question. Saving a live game must keep it valid.
- **The draw:** on the server at submit, before the reply, so the
  ending and the confirmation email both have the prize and code.
  `crypto.randomInt(0, 10000)` against chances in hundredths of a
  percent, walked in the prizes' order; `reward_play` locks the game
  and its prizes, recomputes the odds (out-of-stock prizes off, their
  share added to "No prize"), stores the number drawn and the odds with
  the play, and hands out a pool code with `for update skip locked`.
  The wheel only animates to the result it was given; slices are equal
  whatever the chances.
- **Once per person:** `limit_by` email (default; a salted SHA-256 of
  the trimmed, lower-cased answer to the first required email
  question), browser (the visitor cookie, hashed the same way) or
  response. Unique partial indexes are the last word; every limit also
  allows one play per response (`reward_plays.response_id` unique).
  Ten plays a minute per IP per form; past that the ending says "Try
  again in a minute" and `POST /api/responses/{id}/reward` retries.
- **Tests:** test-link and preview responses play with "TEST-0000" for
  a prize with a code, use no stock or codes, aren't limited, and are
  left out of stats, plays and the export.
- **No prize:** counts a play and adds to `given` like any slice, so
  the stats show the split.
- **Payments:** a form with a payment can't get a game (the save and
  the payments settings both refuse, "Playing must be free"), and a
  game never plays on a form that takes one.
- **Age:** with "Players must be 18 or over" the respondent ticks "I'm
  18 or over" by the Submit button; without the tick there's no play.
- **Legal:** owners and admins tick the check (name and time kept); a
  live game's tick can't be removed. The generated terms page
  (`/f/{slug}/prize-terms`) lists prizes, chances, stock, the end date
  and the promoter; "My own page" links an https URL instead.
- **Running out:** when stock or a pool reaches 0 the prize gets
  `out_at` and the workspace's owners and admins get one email (after
  the reply). Adding codes or stock brings it back.
- **Codes:** pasted or a CSV's first column, up to 40 characters, up to
  10,000 per prize; duplicates are dropped. A warning shows at 90%
  used.
- **Where the reward goes:** `{{reward.prize}}`, `{{reward.code}}` and
  `{{game.points}}` at endings (typed; not in the recall menu) and in
  confirmation and custom emails (merge tags listed); webhooks get
  `reward {prize, code, play_id}` and `game {points, badges}`; apps
  can map Game points, Badges, Prize and Coupon code; the responses
  CSV gets those four columns when the form has rewards; the response
  page shows them.
- **Plans:** points and badges on Starter and up (`game_points`); the
  wheel and scratch card on Pro and up (`reward_games`), checked when
  saving and publishing, not per play.
- **Audit:** `reward.settings_saved`, `reward.odds_changed` (a live
  game's chances or stock), `reward.game_started`,
  `reward.game_stopped`, `reward.legal_ticked`, `reward.codes_added`.
- **Later (not built):** leaderboards, streaks, prize fulfilment,
  instant-win SMS.

## 2026-12-18 — P3 pack, spec 58: gamification review fixes

- **Plan at play time:** the public form, the submit's points and
  badges and every new play check the workspace's current plan
  (`game_points`, `reward_games`), so a downgrade stops them. A play
  already made still shows on reload, whatever the plan or the game.
- **Stopped games:** `reward_plays.kind` keeps the wheel or card the
  play used, so "Reloading the ending shows the same result" holds
  after "Stop the game" sets the game's kind back to null.
- **Saving a live game's prizes:** one SQL function
  (`reward_save_prizes`) under the same game-row lock as the draw; a
  live game that wouldn't make 100% with one "No prize" is rolled back.
- **Moving a form:** a trigger moves its game, prizes, codes and plays
  to the new workspace, like spec 39's country blocks.
- **The code in the confirmation email:** when the message doesn't
  already show the code through `{{reward.code}}`, a "You won … Your
  code: …" block is added under it (like the edit link). "We've also
  emailed it to you" shows when the confirmation is on and its own
  recipient question has an address; for a play made after the
  submit ("Try again") only if an email went after the play.
- **Too many plays from here:** the message comes with a "Try again"
  button that asks `POST /api/responses/{id}/reward`. The runtime
  doesn't restore a finished form's ending on a page reload (it starts
  again), so there's no reload fetch; the endpoint returns the same
  play every time for anything that asks.
- **Google Sheets:** forms with Rewards set up get Game points, Badges,
  Prize and Coupon code as the last four columns (after any timed-quiz
  columns, so existing columns don't move). Email-marketing apps can
  already map the four fields through app mappings; tags are unchanged
  (the spec asks for mappable fields, not tags).
- **Not done here:** the e2e spec still isn't run on this machine
  (Playwright isn't allowed during the pack build), so "Try again" has
  integration and unit coverage but no browser test yet.

## 2026-12-18 — P3 pack, spec 60: importers for more tools (migration 159)

- **Tools:** Typeform, Jotform, SurveyMonkey, Tally, Wufoo and Formstack
  by API token; Google Forms and Microsoft Forms by public link. The
  existing F-05 Typeform and Google parsers are reused; the others map
  onto the same `ImportedForm` shape, so the review list, the
  "Imported as …" rules and the 7-day undo work the same for every tool.
- **Token:** sealed with `encryptJson` (context `import:<id>`) into
  `imports.token_ciphertext`, stored as `jsonb` (the shape the rest of
  the app's encrypted columns use) rather than the spec's `bytea`.
  Members can't read the column (column-level grant). It is wiped when
  the import finishes, fails, pauses at a daily limit or after 6 hours;
  with "Keep bringing in new responses" it stays for the 30 days, then
  is wiped. One import row per chosen form, each with its own sealed
  copy, joined by `batch_id`.
- **Extra columns** beyond the spec: `batch_id`, `phase`,
  `form_version_id`, `token_expires_at`, `token_deleted_at`,
  `last_synced_at`, `locked_until`, `undone_at`; `import_items.label`
  and `question_id` (for "Show in builder"). `created_by` is nullable
  (on delete set null) so removing a member keeps the history.
- **Where past responses point:** an archived snapshot version
  (version 0) of the imported schema, so every response keeps the
  exact version it belongs to while the new form stays an unpublished
  draft (version 1). They're written through
  `import_write_responses(p_past => true)` with the restore switch: no
  monthly count, no emails, webhooks, Sheets, CRM or automations, and
  they keep their original dates (zone-less times read as UTC, never
  later than now). `responses.import_id` marks them; the owner-email
  recovery skips them.
- **New responses while syncing** come in as ordinary responses
  (`import_id` null, `source_response_id` set) through the same
  function with `p_past => false`: they count toward the month and run
  the usual submit effects (integrations, emails). The unique
  `(form_id, source_response_id)` index stops duplicates for both
  kinds, so a resumed or re-run step never writes one twice.
- **What doesn't map** (unknown fields, payments, file uploads) goes
  into a hidden field `imported_extras` as "Label: value" lines, and
  the review lists it. Files are not copied; their links are kept in
  that text.
- **Logic:** jumps ("Go to") are rebuilt where the tool exposes them
  (Typeform, Google sections, Microsoft branching). Show/hide and
  require rules (Jotform conditions, Formstack logic, Tally conditional
  blocks) and SurveyMonkey/Wufoo rules (their APIs don't return them)
  are listed as not imported, once per form, never half-built.
  Typeform scores are not turned into quiz points. Full name becomes
  one short-text question; addresses become an Address question.
- **Caps:** past responses are Starter and up (`import_responses`,
  `import_responses_per_import` 10,000 / 50,000 / 250,000, applied per
  source form); keep syncing is Pro and up (`import_sync`). Above the
  cap the import stops at the cap in the order the tool pages them
  (Typeform newest first, Jotform oldest first) and the review says
  how many were left.
- **Limits:** 20 forms an import, 10 imports an hour per workspace, 2
  running at once per workspace, 250 s per step, pages of 500 rows.
  429s wait as Retry-After says, up to 5 times; Jotform's 429 (and a
  sixth 429 anywhere) pauses the import as `paused_limit` with "Paste
  your key again tomorrow to continue." Resume asks for the key again
  and goes on from the saved cursor.
- **Public links** only on `docs.google.com`, `forms.gle` (which may
  only redirect to `docs.google.com`), `forms.office.com`,
  `forms.microsoft.com` and `forms.cloud.microsoft`; at most 3
  redirects, 5 MB, no credentials in the address. A redirect to a
  sign-in host shows "This form asks people to sign in, so we can't
  read it."
- **Not verified against the live APIs:** the Jotform, SurveyMonkey,
  Tally, Wufoo, Formstack and Microsoft Forms shapes are pinned by
  small synthetic payloads written from their public docs; a changed
  shape fails with "We couldn't read this … form" rather than importing
  something wrong.

## 2026-12-18 — P3 pack, spec 60: importers, review fixes

- **Plan seeds** for `import_responses`, `import_sync` and
  `import_responses_per_import` are not in migration 159: per the pack's
  rules the main session writes one plan update for every spec at merge
  (Starter: true / false / 10,000; Pro: true / true / 50,000; Business,
  Agency, Enterprise: true / true / 250,000; Free: false / false / 0).
- **Undo** is for whoever ran the import, or an owner or admin (like
  deleting from Trash for good), and only while the form is still this
  workspace's. A form moved to another workspace (move_form keeps its
  id) is never deleted from the old one: undo says it moved, and its
  sync stops and the token is wiped. Sync and a running import's
  response phase check the same thing on every pass.
- **Sync follows the plan:** each sync pass reloads the plan; below Pro
  it ends for good (token wiped, the review says why). Resuming a
  paused import checks again: past responses need Starter, and sync is
  dropped if the plan no longer has it.
- **Recovery sweeps** for webhooks/HubSpot, Sheets and connectors skip
  imported past responses (`import_id is null`), since those keep their
  source submit time and could land inside a sweep's 24-hour window
  after a connection was added. There is no automations recovery sweep
  in this branch to change.
- **Zone-less "since" (Jotform, Wufoo, Formstack):** their filters read
  the time in the account's (or US Eastern) zone, which the APIs don't
  report. Sync sends the time 14 hours early (the widest UTC offset), so
  no zone can hide a new response; the overlap is dropped by source id.
  The cost is re-reading up to ~14 hours of responses per pass.
- **Long 429 waits:** a Retry-After that would run past the step's
  deadline isn't slept. The import (or sync) is held until the wait is
  over (`locked_until`) and goes on from its saved cursor, so a
  function is never killed mid-sleep and no second worker can claim it.
- **Public links** are inserted with a 10-minute lock and `import_claim`
  never claims Google or Microsoft imports; a build that throws marks
  the import failed with the "We couldn't read this … form" message,
  and a finished one clears any error.
- **Snapshot version 0** is archived with `published_at` null. The
  publish state, Version history, version numbering, the closed-form
  page and the first-publish activation count ignore archived versions
  never published, so an imported form stays a "Draft".
- **Still not built (deviations from the spec, need the owner's
  sign-off):** show/hide and require rules (Jotform conditions, Tally
  conditional blocks, Formstack field logic) are listed as not imported
  rather than rebuilt; Typeform `score` add/subtract is not turned into
  quiz points; question images are not copied into storage (they keep
  the source tool's address); unmapped answers go to the hidden field
  `imported_extras`, not a long-text question (a question would show to
  respondents on the live form); the Typeform form list shows no counts
  (the builder found none in the `/forms` list, and one call per form
  would spend the account's 2-a-second limit on up to 200 forms; not
  checked against the live API).

## 2026-12-18 — P3 pack, spec 51: AI chat-agent forms (migration 160)

- **Plan gate as written: Pro and up** (`ai_chat_forms`), and each chat
  spends the workspace's monthly AI credits through the same gateway
  (`ai_begin`, AI feature `form_chat`) as P2 spec 10. **1 credit per
  agent reply**, taken before the call and given back with `ai_refund`
  when the model fails or times out, so a failed call charges nothing.
  Chips, cards, Edit and Submit never call the model.
- **No separate credit ledger table.** The codebase has none (the pack
  README asked to agree one). Each model call's row in
  `private.ai_usage` (feature `form_chat`) is the "source = chat"
  record and `chat_sessions.credits_used` is the per-chat total; the
  form's monthly cap sums `credits_used` of this month's live chats.
- **Structured output instead of a forced tool call.** The existing
  `askStructured` helper (JSON schema output, enums enforced) gives the
  same guarantee as a forced tool and is the one way the app calls the
  model. The reply is `{ack, question, asks, values[], status}`: the
  spec's `reply` is split into an acknowledgement and the next question
  so the server, not the model, decides which question comes next. The
  model's wording is used only when `asks` names the question the server
  chose and Rephrase is on; otherwise the question's own title. Status
  gains `abusive` (ends the chat politely, classic form offered).
- **"One transaction" per turn**: a model call can't sit inside a
  database transaction, so a turn takes the session with
  `chat_claim_turn` (a 30-second lease, 409 `busy` to a second message),
  and `chat_save_turn` saves both messages, the state and the cost in
  one statement and releases it. Answers the chat accepts are saved to
  the response with the classic `saveResponseAnswers`, so an abandoned
  chat is a partial response and switching keeps everything.
- **Evidence check** covers short and long text, email, phone, URL,
  number, contact details and "Other" choices: the evidence must appear
  in the respondent's own messages and the value must be in the
  evidence (every word; the address itself; the digits). Choices are
  matched to an option by label or id; anything else is dropped and the
  turn becomes a follow-up.
- **Follow-ups**: "Up to N" means N follow-ups, then the question's
  normal input shows as a card in the chat (0 shows it straight away
  after an unclear answer).
- **A new visitor gets the chat only with at least the form's estimate
  in workspace credits (never below 5)**, so "3 credits left" means the
  classic form with no message. The form's monthly cap is "reached"
  once this month's chats have used that many credits. Test chats don't
  count towards it.
- **Where the chat isn't offered**: kiosks, test links, personal survey
  links, email taps, timed quizzes and the look-only embed preview keep
  the classic form. A form whose answers are prefilled from a sheet can
  still chat; the chat takes in only values already saved on the
  response.
- **The chat starts on the first answer**, like the classic form: the
  greeting is drawn in the browser until then, so a visitor who only
  looks makes no response and no chat.
- **Submit** goes through the normal `/complete` route (validation,
  idempotency key, payments, integrations); the chat shows the ending's
  title and description. Endings' extras (poll results, quiz review,
  documents) show only in the classic form for now.
- **Transcripts**: deleting a response deletes its chat (cascade), so
  transcripts follow the response retention and deletion rules. "Keep
  chat transcripts" off deletes the messages when the response is
  submitted (a trigger) and keeps the values and the chat's columns.
- **Exports and webhooks**: `form_style`, `chat_credits` and
  `chat_switched_to_classic` columns appear once any exported response
  began as a chat; webhooks carry the three keys only on chat responses
  (absent on classic ones, like `quiz`).
- **Encrypted forms** (spec 38) are detected with
  `chat_form_encrypted`, which reads spec 38's `form_keys` if it
  exists; the option is greyed with the reason and the save refuses.
- **Rate limits**: 20 new chats per address per form an hour, 1
  message a second per chat, 80 respondent messages a chat (and the
  owner's "Most replies per chat").

## 2026-12-18 — P3 pack, spec 51: review fixes

- **One turn holds the chat, and only it saves.** `chat_claim_turn`
  gives the turn an id; `chat_save_turn` refuses a turn that no longer
  holds the chat. "Switch to the classic form" takes the chat from a
  turn still running, so a reply that lands afterwards saves no
  message, state, status or answers (the classic form owns the
  response), and the chat can still be resumed. The credit that reply
  already cost is still added to the chat's `credits_used`, since the
  model was paid for.
- **Evidence is matched as whole words.** The evidence must be whole
  words of what the respondent typed; a number or phone value must
  equal one number or phone number in it (no country code is added); an
  email or web address must not be part of a longer address; each word
  of a text value must be a word of the evidence. A contact detail is
  checked as an email, a phone number or words by its shape.
- **Forms that keep nothing unfinished.** A chat must hold its messages
  and answers while it runs, so they can't wait for the submit like the
  classic form's. Instead the daily retention cron runs
  `chat_forget_idle`: a live chat idle for 24 hours and not submitted,
  on a form with "Save partial responses" off, loses its messages and
  answers; on a form with "Keep chat transcripts" off, its messages.
  Either way the chat ends (the respondent can still finish in the
  classic form). The partial-retention purge already deletes chats with
  their responses (cascade).
- **Classic-only visits are decided by the server too.** `start`
  refuses responses that are previews, test-link or email-tap
  responses, linked to a personal survey link, or on a timed quiz the
  plan times. Kiosk visits aren't marked on the response, so for them
  the page's own check stays the only one.
- **Chat columns don't come and go.** On a form set to chat style, or
  with any chat, exports always have `form_style`,
  `chat_credits` and `chat_switched_to_classic`, and webhooks always
  carry them (`classic`, 0, false for a classic response). Forms that
  never used the chat are unchanged.
- **No per-chat reference on the AI usage rows.** Tying each
  `private.ai_usage` row (and refund) to a chat would change
  `ai_begin`/`ai_record_usage`, which other features own; the pack's
  rules keep each spec to its own objects. The per-chat record is the
  session's `credits_used` (and one agent message per charged reply);
  the spec's "session id on the ledger" is dropped for now.
- **Plan SQL at merge.** `ai_chat_forms` (true on Pro, Business,
  Enterprise, Agency) and its place in `private.entitlement_kinds()` are
  written by the merge's one plan update, as the pack's rules say, so
  `entitlement-kinds-sync` passes only after it.

## 2026-12-18 — P3 pack, spec 38: encrypted forms (migration 161)

- **Recovery file has its own recovery code** (owner decision). The
  `.hkkey` file holds the personal private key locked with PBKDF2 of a
  24-character recovery code (shown once, groups of 4); neither the
  passphrase nor the code is ever sent. A new key is saved only after
  the file has been downloaded, so nobody ends up with a key and no
  way back.
- **Crypto**: P-256 ECDH personal and form keys; PBKDF2-SHA-256 at
  600,000 rounds (the server refuses fewer) with a 16-byte salt locks
  the personal private key with AES-256-GCM; answers are sealed with an
  ephemeral ECDH key + HKDF-SHA-256 + AES-256-GCM into one envelope
  `{v, kid, epk, iv, ct}` per response. Files get their own random key
  and IV; that key travels inside the envelope. Fingerprints are the
  first 16 hex of SHA-256 of the canonical public JWK.
- **`encrypted_question_ids`** stores the encrypted questions the
  respondent answered (`[]` = an encrypting response with nothing
  answered; `null` = a plain response). It also turns off edit links
  for that response.
- **Server checks**: a plain value for an encrypted question is a 422
  "This answer must be encrypted."; the envelope's key version must be
  the active one, or the previous one within 10 minutes of a rotation
  (else 409, reload). Required encrypted questions are checked through
  the `answered` list. When logic reads an encrypted answer, the
  server's path check is lenient (it can't see the value), so an ending
  chosen from an encrypted answer may fall back to the default.
- **Calculations that read encrypted answers** are computed in the
  browser and sealed in the envelope; they are left out of the stored
  calculations.
- **Partial saves** strip encrypted answers on the server; the
  respondent's own browser resume cache still holds them until submit
  (their device).
- **Integrations** get the text "Encrypted" (Sheets, CSV, emails say
  "Encrypted answer. Open Haikuform to read it."), webhooks get
  `{ "encrypted": true }` plus `encrypted_payload`; documents leave the
  field blank. No warning on document templates yet.
- **Plan downgrade**: encryption keeps working and stays readable;
  turning it on and sharing need Business or Agency. Turning off,
  removing access and rotating don't.
- **Who changes what**: only readers change settings, share and rotate
  (so a publisher can't quietly add a key only they hold). Workspace
  admins can remove a reader. Rotation's grant set must equal the
  current readers. The last reader can't be removed.
- **Encrypted uploads** are uploaded as ciphertext (`encrypted.bin`,
  octet-stream), not sniffed or virus-scanned, name hidden until
  decrypted. If the respondent reloads the page before submitting, the
  file's key is lost and they upload it again.
- **Restore** is limited to 5 an hour and Reset to 3 a day per member.
  Reset needs typing RESET, and the new key can't read anything the
  old one could until teammates share again.
- **Members leaving** a workspace lose their key and grants there
  (trigger), so a returning member sets up a new key.
- Custom code and tracking pixels are off on encrypted forms; edit
  after submitting can't be turned on.

## 2026-12-18 — P3 pack, spec 38: review fixes

- **Fail closed, never a quiet downgrade.** A question the form encrypts
  can't be taken back to plain text by another setting. Saving
  duplicate blocking, the confirmation email's recipient, the portal's
  sign-in email or a payment amount that would use an encrypted
  question is refused ("Stop encrypting it in Settings → Encryption
  first"), and so is publishing a version in which an encrypted question
  can no longer be encrypted (made hidden, verified, limited, a booking,
  and so on). Questions deleted from the form don't count. The check is
  `encryptionConflict` in `domains/encryption/manage.ts`. Brand-kit
  re-publishing (theme only) isn't checked.
- **Reading encryption settings fails closed.** A database error while
  reading a form's encryption or keys is tried once more and then shows
  the error page; it never renders the form as unencrypted (with pixels
  and custom code back on).
- **Lenient path checks are narrower.** The server's walk is trusted up
  to and including the first question on it whose encrypted answer the
  logic or a show condition reads. Before that point every required
  question (encrypted ones too: they must be in the envelope) is checked
  as usual; only after it are blanks left to the browser, and answers to
  questions the server knows were skipped before it are dropped.
- **Permissions.** The decrypted export needs "See responses" and
  "Export responses" (like the CSV export). Without "See responses" the
  keyring returns the member's own key (to change or restore it) but no
  form keys. Rotating the form key needs a publisher who is a reader
  (the wrapped copies for others come from their browser).
- **Sharing never replaces a copy someone holds** (`on conflict do
nothing`): the server can't tell a good wrap from a bad one. A key
  reset deletes the member's copies first, so sharing again after one
  still works. Sharing with someone who already has every version says
  so.
- **Survey emails (spec 41)**: an encrypted first question is never put
  in the email; the email has the usual button, the survey editor shows
  why, and an older email's tap is refused ("Please choose again" on
  the form) instead of saving the answer in plain text.
- **Google Drive** doesn't copy encrypted files (they're ciphertext).
  Confirmation emails show "Encrypted" for encrypted answers they quote.
- **Document and fillable PDF templates** show a notice naming the
  encrypted questions whose fields are left blank.
- **Cloudflare Turnstile is the one third-party script** an encrypted
  form may load, when bot protection is on: turning it off would leave
  encrypted forms with only server rate limits, and its check runs in
  Cloudflare's own frame. The settings page says so. Everything else
  third-party (pixels, Meta, custom code) stays off.
- **Deferred**: charts and shareable reports don't show an explicit
  "counts only" message for encrypted questions (they have no plain
  answers to chart, so they show none); spec 51 chat-agent forms
  aren't in this codebase yet, so there's nothing to block.
- **Plans**: `encrypted_forms` is registered in catalog.ts,
  entitlements.ts and the admin list; `private.entitlement_kinds()` and
  the plan seed are regenerated once for the whole pack at merge.

## 2026-12-18 — The marketing website, inside the app (migration 162)

The owner's website pack (`~/Downloads/haikuform-website 2`, a static
Python generator, 1,200 pages) now ships with the app. Owner's answers,
18 Dec 2026:

- **Hosting: inside the app.** The site's pages replace the app's own
  home, pricing, security and developers pages and its per-template
  pages. Login, the dashboard, `/f/` forms and the app's legal pages
  stay. No app subdomain, so no OAuth, CNAME or webhook changes.
- **Templates: all 939 of the v2 library** go into the app, replacing
  the 420. The importer and its tests now read
  `website/src/data/templates-v2`, the same files the site's pages are
  built from, so the two can't drift; `content/template-library` keeps
  only its README, schema notes and `categories.json`.
- **Legal: the app's privacy, terms and subprocessors stay.** The site's
  drafts of those three aren't published; its other 11 legal pages go
  live with their "Draft for legal review" banner.
- **Site forms are saved and emailed**: newsletter, contact, support,
  abuse reports and suggestions go to `site_submissions`; all but the
  newsletter are emailed to `SITE_FORMS_EMAIL` (else the legal contact
  address) through Resend, with Reply-To the sender. Staff read and
  mark them handled in the portal's Website inbox.

Choices made while building:

- **Where it lives.** `website/` holds the generator (`src/`) and its
  hand-written CSS, scripts and brand files (`assets/`).
  `npm run site:build` (needs python3) runs it into a scratch folder and
  writes `public/site/<path>/index.html`, `public/assets/`,
  `public/llms.txt`, the IndexNow key file and
  `src/lib/site/pages.generated.ts` (the page list). The output is
  committed, so Vercel's build never runs Python. After editing
  anything in `website/`, run `npm run site:build` and commit both.
- **Serving.** The proxy rewrites a site address to its file
  (`src/lib/site/route.ts`) on Haikuform's own host only (never an
  agency's sign-in host or a form domain). No session work and no
  Supabase call for these pages. A trailing slash redirects to the clean
  address; `/site/...` itself is a 404.
- **`/templates`.** Signed out, it's the site's hub; with a session
  cookie, the app's own gallery (one-click copies). Category and
  template pages are the site's for everyone. The app's old
  `/templates/<slug>` addresses redirect (308) to
  `/templates/<category>/<slug>`.
- **Security policy.** Site pages get their own CSP: scripts, styles,
  fonts and images from this site only, `frame-ancestors 'none'`. The
  build moves the 8 inline scripts (homepage, tools, cookie settings)
  into files so `script-src 'self'` holds without a nonce, and swaps
  Google Fonts for the same font served from here (@fontsource), so no
  visitor's address goes to Google. Asset links carry a content hash.
- **Not published:** `/home-options` (the owner's homepage design
  choices) and the site's 404 page (the app's not-found page shows).
- **"Use this template"** (`/templates/<slug>/use?src=`): without a
  session cookie, to `/signup?next=/forms/from-template/<slug>`; with
  one, straight there. `/forms/from-template/<slug>` is under `/forms`,
  so the proxy has required a session and two-factor; it copies the
  template (the gallery's own code, moved to `from-template.ts`) and
  opens the builder. A request whose `Sec-Fetch-Site` says it came from
  another site (a link elsewhere, or a sign-in that passed through
  Google or a mail app) lands on the template's page instead, where one
  more click makes the copy: a stranger's link can't add forms to
  someone's workspace. `src` is kept in the `form_created` event.
- **Site forms** are plain HTML posts; every answer is a 303 to a
  `/sent/...` page the generator now builds (`pages_app.py`). A hidden
  field (`company_website`) catches bots, which get the success page and
  nothing saved. Five posts per address per hour per form (shared rate
  limit). Posts with another site's Origin are refused. Fields are
  checked, not trimmed: an over-long one is refused. Subscribing again
  changes nothing (one newsletter row per address). The team email is a
  side effect: if it fails the row stays, marked "Not emailed" in the
  inbox.
- **sitemap.xml / robots.txt** come from the app: the site's indexable
  pages (with the generator's priorities) at `https://www.haikuform.com`,
  the app's three legal pages and the indexed public forms; robots keeps
  the app's private areas out and names the AI crawlers the site
  welcomes.
- **Data fixes in the v2 library:** two SEO descriptions were one
  character over 155 (dental-practice-feedback,
  lab-collection-service-survey); a payment whose description recalls
  an answer ("Course materials for {{q1}}") is named by its question,
  since product names don't recall answers.
- **Wording:** the security FAQ's "Is Haikuform SOC 2 certified?" became
  "Has Haikuform had its own SOC 2 audit?" (same "No" answer), so the
  SOC 2 wording check passes.

## 2026-12-18 — The website: accessibility fixes

CI's accessibility check (WCAG 2.1 AA, serious and critical only) failed
on the new homepage; a sweep of about 140 site pages found the same few
causes, fixed in the website's source, not per page:

- The light grey (`--quiet`, #8B8F97) is now #666A73: at least 4.6:1 on
  white and the site's pale backgrounds. The handoff's grey was 2.9:1.
- Red text on the pale red tint (icons, badges, file chips, avatars, the
  red callout's title) uses a darker red, `--red-ink` #B03019 (5.5:1).
  Buttons and other red on white keep the brand red.
- The homepage's "Data residency" link inside a sentence is underlined.
- Wide tables (`.table-wrap`) can take keyboard focus, so they scroll
  without a mouse.

## 2026-12-19 — P2 bug list, group 1: sign-in, 2FA and sign-up (migration 163)

From the combined P2 bug list (17 Dec 2026; HF ids).

- **HF-01: a recovery code no longer turns 2FA off.** It passes the
  second factor for that one sign-in: the code is spent, the
  authenticator stays, and the next sign-in asks for it again. Supabase
  only raises a session to aal2 through the authenticator, so a session
  that passed with a recovery code is recorded in
  `private.mfa_recovered_sessions` (by its token's `session_id`) and
  `mfa_satisfied()` and the app's `needsSecondFactor` accept it. This
  replaces the 22 Nov rule that a recovery code removed the
  authenticator. After using one, a banner says how many are left, more
  strongly at 1 or 0, with a link to make new ones; making new codes
  works from such a session. Production has 2 accounts that lost 2FA
  this way before the fix: nothing is sent to them without the owner's
  OK.
- **HF-02: /make codes.** Production's Supabase project sends 8-digit
  email codes (local: 6); the server accepted exactly 6, so every code
  failed with no log. Any 6 to 10 digits are accepted, failures are
  logged on the server, each code works for 10 minutes and 5 wrong
  tries, and asking for a new code starts a fresh 5 (the per-address
  budget is per code). Code requests: 3 per address per 10 minutes and
  20 per network per hour (was 6), each with its own message.
- **HF-03** needed no change: Publish on /make already asks a signed-out
  visitor to sign up and saves the draft to the new account; it looked
  broken only because HF-02 stopped every code.
- **HF-04:** the "How did you hear about Haikuform?" question is one
  component on /signup and in /make's sign-up box, saved to the same
  column. "Continue with Google" shows wherever Google sign-in is on in
  Supabase; it's off on production (the live /signup has none either),
  which is the owner's setting.
- **HF-05:** a staff sign-in that timed out or ran its 12 hours reads
  "was signed out (session ended)" in the staff audit, with no Refused
  badge.

## 2026-12-19 — P2 bug list, group 2: plan limits and plan changes (migration 164)

- **One map.** The existing entitlement map (`domains/billing/
entitlements.ts` + `catalog.ts`, seeded into `plans` by migration)
  stays the single answer; no second `FEATURES` table. Publishing and
  the builder's save warning read it through `planIssues`, which now
  also covers choices from a sheet (`data_lookups`, Pro) and a booking
  page on an ending (new `ending_scheduler`, Starter and up). The live
  form hides a booking page below Starter.
- **Lead checks below Pro (HF-12, D-10).** Mail-server, throwaway,
  team-address and now work-email-only checks are Pro and up. Below Pro
  they show off and locked, saving drops them from the draft, the
  server ignores them on submit, and migration 164 drops them from
  existing drafts (published versions stay as they are; the server
  ignores them there). They never block a publish, since they do
  nothing below Pro. New email questions get the mail-server check only
  on Pro and up. Refused: "We couldn't find a mail server for that
  domain. Check the address." Live Starter forms with work email only
  stop enforcing it, as decided in D-10.
- **Locks (HF-11).** `components/shared/plan-gate.tsx`: the plan badge,
  a one-line reason and an Upgrade link to `/settings?tab=plan&plan=…
#upgrade`; the controls inside are disabled. Used on lead checks,
  Confirm with a code, choices from a sheet, booking pages on endings,
  confidential feedback, kiosk mode, the digest switch (a digest that's
  on can still be turned off, on the server too), the AI summary
  buttons (Free has no AI credits), custom code and Leads. Locked
  previews say "Upgrade to Pro". Outside an agency, owners and admins
  see Clients and Settings → White-label locked with the Agency badge
  instead of not at all. The badge reads as its own phrase to screen
  readers ("Needs Pro plan"), so nothing runs into "BusinessCustom
  code" (HF-16).
- **Plan changes (HF-13, HF-14).** Settings → Plan → "Change plan"
  lists every other public plan, marked Upgrade or Downgrade. A smaller
  plan first lists what stops working (live forms using features it
  lacks, members, client workspaces and storage over its limits;
  `domains/billing/downgrade.ts`), and says nothing is deleted and the
  change lands at the end of the billing period. Until checkout is live
  it's a request to staff, like an upgrade: one open request per
  workspace (a unique index; no more one-a-day window), shown as
  "Request sent on …" with "Withdraw request" until staff settle it.
  Agency can be requested too (the old action refused it). With online
  checkout on, the existing subscription controls are unchanged.
- **D-8:** Enterprise has client workspaces and white-label, with 10
  client slots like Agency (overrides still set per deal). **D-9:**
  Agency gets 2,500 address suggestions (was 1,000; Business stays
  750); no other Agency limit is below Business's. The pricing page
  says 2,500.
- **HF-15:** the text says "Upgrade" and links to the Plan tab;
  `/settings/billing` and `/settings/plan` redirect there.
- **D-11 differences found** (no 9 Dec pricing doc in the repo, so the
  live pricing page and the app's existing plan table were compared):
  Agency address suggestions (page 1,000, decided 2,500: page fixed);
  Pro "10 seats (+$5 each)" on the page, but the app has no way to buy
  seats; the bug list's example map has weekly digests on Starter, the
  app has them (with teammate rules) on Pro and the pricing page
  doesn't say, so Pro is kept for the owner to confirm. Every other row
  of the pricing table matches the app.

## 2026-12-19 — P2 bug list, group 3: agencies, white-label and team (migration 165)

- **HF-20:** an Agency trial has its 10 client slots. The slot count
  had a trial cap of 3 (migration 116) that the plan never promised;
  `agency_slots_allowed` drops it. The New client dialog says "N of N
  in use" when full and opens on its text, never on the button that
  charges; the slots dialog opens on Cancel and its buy button says
  the price and "charged now".
- **HF-21:** a white-label agency's own team sees its product too: the
  dashboard and form pages take the agency's name in the tab title
  (`%s · Acme Forms`), its mark as the icon and its primary colour;
  shared report pages likewise. Share, copy, QR and embed links use the
  agency's verified domain when it has one (`LiveLinkBaseProvider`).
  The default product name never doubles a possessive ("Priya Forms",
  not "Priya's workspace Forms"). The settings preview says what
  white-label off actually shows. QA's "Never" branding option is not
  in the app: could not reproduce.
- **HF-22:** checking a sign-in domain while white-label is off says it
  starts once white-label is on, instead of claiming it works now.
- **HF-23:** pending invitations and handovers can be resent or have
  their link copied; either makes a new link, and the old link then
  says it was replaced rather than "expired". Invitations and
  handovers waiting for someone show on their dashboard ("Waiting for
  you"), answerable there by the address they signed in with; a
  handover found by id is shown only to its own address. New-client
  invites that fail are listed instead of dropped.
- **HF-25:** the form pages hide what a member's permissions don't
  allow: no Publish (the builder says "Can't publish"), no Responses
  tab without "See responses", no Export without "Export responses",
  and Integrations is read-only with the reason when "Manage
  integrations" is off; adding a webhook without it gets that reason
  instead of "Failed to add webhook". A viewer's Permissions editor
  offers only what a viewer can have. The database still decides
  (`has_permission`). The viewer "editor flash" did not reproduce: the
  server redirects viewers before anything renders.
- **D-4:** a handover without "Keep the agency team" removes everyone
  from the agency on acceptance: those added through the agency and
  the agency's own team added directly. Ticked, they all stay as
  editors. The handover dialog says which before sending.
- **HF-26:** the "Agency" tag next to a member's name is its own phrase
  to screen readers.

## 2026-12-19 — P2 bug list, group 4: AI

- **HF-30:** every Edit with AI call failed because its reply schema had
  22 fields that may be null (anyOf or a type array), and the API
  refuses more than 16 across a request's output schemas with a 400
  before the model runs (production's usage log: 6 of 6 failed, error
  400, under half a second). Drafting a form (10) and logic rules (9)
  were under the limit. The model now fills `EditDraftReply`, where
  "nothing to set" is -1, "", "keep" or an empty rule list (2 nullable
  fields plus the rule's 9), and `fromEditReply` turns it back into the
  same `EditDraft` the engine applies. A unit test keeps every AI output
  schema at 16 or fewer, and the browser test's stand-in API refuses
  more, as the real one does. The builder page may run 120 seconds;
  failures say what happened in plain words (too much at once, took too
  long, couldn't take the request, service trouble), never the
  provider's text. A creator's AI action that throws gives its credits
  back (translation and chat forms already refunded their own). The 6
  failed calls charged 5 credits each: 30 in all across three
  workspaces. Refunding them on production is for the owner to approve.
- **HF-31:** staff usage reads each workspace's own counter; production
  shows 40, 36 and 36, so two workspaces spending 36 each looked like
  one figure for all. A test now checks two workspaces with different
  usage. The builder's credit count is read again as soon as a
  translation run ends or a line is retranslated.
- **HF-32:** a line is recorded against the question text as saved. A
  hand edit or retranslation now stops, and says so, when the form's
  own changes can't be saved yet. Before, it went ahead against the
  old text and showed "Stale" at once. An AI line with a word mixing
  the language's script and Latin letters (a stray "b" in a Marathi
  word) is kept but marked "Needs a look" with the word named; whole
  Latin words and placeholders are fine. Removing a language is an
  unsaved change: the shared Save / Discard bar, nothing deleted until
  Save, and a prompt before leaving with it unsaved.

## 2026-12-19 — P2 bug list, group 5: results, reports and exports

- **HF-40 (Major):** the owner's report page reads its preview through
  `report_source`, which refuses a report whose link is off or has
  ended. That refusal was thrown on render, so "Turn off link" left the
  report impossible to open or delete. The link state was already
  explicit (`revoked_at`); there was no missing share row to repair.
  Migration 166 gives `report_source` a `p_owner` flag (service role
  only, as before) that the owner's page passes; the shared page passes
  nothing and is still refused. The page shows "Link off" and "Turn on
  link". A report that fails to open for any other reason now gets its
  own error page with Try again, All reports and Delete report.
- **HF-42:** the 10th wrong password now locks the report and says so;
  before, the 10th said "isn't right" and the 11th locked.
- **HF-41:** the question-by-question numbers were not wrong. The QA
  forms have no visits recorded because the workspace's own signed-in
  members aren't counted (P1 spec 8), and QA filled them in while
  signed in. The empty view now says so and suggests a private window.
- **HF-44:** CSV, Excel and Google Sheets exports get a "Consent
  certificate" column with the certificate's download link (for
  signed-in members). Sheets has the column on forms that keep
  certificates, so columns don't come and go. Consent text that repeats
  the question's title is stored once; certificates sealed before that
  also show it once, though their sealed file is unchanged. Production
  shows every certificate already stamped with the version the person
  filled in; "version 2 while the form is on 3" was an older response.
  The row now reads "version 2, the one they filled in".
- **HF-43:** could not reproduce: the old preview stays until the saved
  one arrives. While saving, the preview is now dimmed and marked busy.
- **HF-45:** Trash counted unfinished responses; the forms list counts
  completed ones. `trash_items.unfinished_count` (migration 166) holds
  the unfinished ones, shown as "+1 unfinished"; rows already in Trash
  are recounted. "Delete forever" still counts both. The bulk Delete
  button is disabled with nothing selected, and its dialog closes
  rather than offer "Delete 0". A response's page numbers its questions
  as the list's columns do (the latest version's numbers, statements
  counted), so a skipped question no longer shifts them.
- **HF-46:** a slider's average is rounded the usual way (2 decimals, or
  the currency's), not snapped to the slider's step.
- **HF-47:** could not reproduce: "View" is already beside "Restore to
  draft" on every version.
- **HF-38 and D-7:** one helper, `formatDateTime` (lib/time/format.ts):
  "17 Dec 2026, 14:30" in the viewer's own zone, the hour 12- or
  24-hour as their locale counts it, and the full time with its zone on
  hover. The viewer's zone, already reported by the browser in a cookie,
  now reaches the whole app (it reached only the staff portal), so
  server-rendered times are no longer in UTC. Screens that fixed India
  time (SMTP log, approvals, signature lists) or their own style now use
  it. Left as they are: whole-day labels built from UTC day keys (step
  stats, report date ranges, staff charts), the sealed signature's
  "IST" stamp (it matches the sealed PDF), public pages for respondents,
  and dates typed into documents. Exports keep ISO 8601 UTC.
- **D-13:** the "Blocked repeats" filter (P1 spec 8) existed but showed
  only after the first refused attempt, which is why testers couldn't
  find it. It now shows whenever duplicate blocking is on, with "No
  blocked repeats in the last 30 days" until there are some.

## 2026-12-19 — P2 bug list, group 6: respondent form (all devices)

- **HF-50 (Major):** "save" defaults were already in the answers from
  the start and stored by the server; a test on Free and Starter with
  multi-select, single choice, dropdown and rating defaults submits
  untouched and stores each default. What failed was the keyboard: on a
  closed multi-select dropdown, Enter opened the list and the next Enter
  unticked the default, so the form said "required". Fixed with HF-52.
- **HF-52:** Enter means OK everywhere. On a focused checkbox, radio,
  yes/no switch or closed dropdown it moves on (or shows what's
  missing) and never ticks, unticks or flips. Space and the option's
  letter pick. Inside an open dropdown list Enter still picks, as list
  boxes do. QA FC4-20's "Enter ticks a checkbox" is replaced by this.
- **HF-51 (Major):** the checkbox list now stops at the maximum: the
  unticked options are marked aria-disabled and dimmed, a click or a
  letter key on one says "You can pick up to 2. Untick one to choose
  another." The dropdown already stopped; the server already refused
  three.
- **HF-53:** every error takes focus to the invalid field (else the
  question's first control) and points its aria-describedby at the
  message, which now has an id.
- **HF-54:** an optional repeating group can be left empty whatever its
  minimum; the minimum applies once an entry is started.
- **HF-55:** the save that runs as the page unloads wrote the old
  progress back right after Start over cleared it. Start over now
  forgets the response first, clears the saved copy, drops prefill
  values from the address and reloads.
- **HF-56:** one resolver (`askedQuestion`) fills recall in the label
  and description the input is named with, in both layouts. The tab and
  share titles drop pipes (keeping fallbacks), since the server can't
  know the answers.
- **HF-57:** a number question shows "Between 1 and 10" (or "1 or more",
  "Up to 10") from the start, tied to the box. min, max and inputmode
  were already set; whole numbers keep the numeric keypad.
- **HF-58:** the notice renderer only made a heading of "## " when it
  was alone in a paragraph. It now handles headings and lists on any
  line, and question, statement and welcome descriptions use it too
  (both layouts). Still never HTML.
- **HF-59:** only screens that take an answer are numbered: statements
  join the welcome screen and page breaks in having none, in the form,
  the builder, logic, the responses table and the summary.
- **D-3:** the marketing opt-in already was its own box, unticked, never
  required, removable in the builder and stored as `optIn` apart from
  `acknowledged`, with its own "(Opt-in)" column in exports. No consent
  question adds one by default. A test now holds all of that.
- **D-15:** the limit about 10 starts hit was one browser's (10 per 10
  minutes); a class on one address also hit the 20-a-minute burst. Now
  60 a minute and 120 per 10 minutes per address per form, and 30 per
  browser. Scripts without a visitor cookie still share 20 a minute per
  form, and the whole form takes 60 a minute.

## 2026-12-19 — P2 bug list, group 7: forms on phones

- **HF-60 (Major):** on a phone-sized screen, when the keyboard opens
  (seen from the visual viewport) the stage is marked keyboard-open:
  the OK bar stops floating and sits just under the field, the badge
  hides, and the focused field is scrolled into the space left. Pages
  keep bottom scroll padding for the safe area. The keyboard hook moved
  to `components/shared` (the builder uses it too).
- **HF-61 (Major):** no field focuses itself on a touch screen, and no
  date, time, dropdown or booking field focuses itself anywhere, so the
  keyboard or a picker never opens before the question is read.
  Desktop text fields keep it.
- **HF-62 (Major):** the keyboard's Enter key says Next while another
  field follows, Done on the last of several, Send for the only field
  of the last step. Enter in a field goes to the next one. In a long
  text box on a phone, Enter makes a new line (OK is the button);
  Shift+Enter does on a computer.
- **HF-63 (Major):** recordings use a format this browser can also play
  back where there's a choice (Safari records mp4). The server's allowed
  formats are unchanged. The builder now warns when a recording
  question's words say a different length than its limit, or say video
  when only audio is recorded. The demo form's text ("in 30 seconds",
  "audio or video") is the owner's and is left as it is. Turning old
  webm recordings into mp4 for Safari would need a new package (such as
  ffmpeg), so it's not done; that's for the owner to decide.
- **HF-64:** a 0–10 scale is one row of 11 on phones (smaller, still
  tappable), never 6 then 5.
- **HF-65:** ranking every option places the last one by itself, and the
  move buttons are 44px on touch screens. The letter hints were already
  hidden on touch screens: could not reproduce that part.
- **HF-66:** one date field for every date: the phone's own date picker
  on touch screens, typed boxes with a calendar on computers, in the
  question's format or else the respondent's own (not always
  MM/DD/YYYY). Date ranges and date-and-time questions use it too.
  Answers are still ISO dates.
- **HF-67:** a date-and-time question with no zone set shows the
  respondent's zone, which they can change from the full list. A date
  with no time says to choose a time (it was already never saved). The
  digest's time zone is now searchable from the list. The time step
  (1–60 minutes) already applied to both clocks: could not reproduce
  the 15-minute limit.
- **HF-68:** every phone field (phone questions and the contact block's
  phone) has the country picker, starting on the question's country,
  else the respondent's from their browser language, never the US by
  default. The placeholder follows the country.
- **HF-69:** the builder warns when product blocks, money sliders and
  money calculations don't all use one currency (the first one found is
  the form's). Products already had to match each other. The "₹0
  preview total" could not be reproduced: the canvas summary and the
  preview both work the total out from answers.

## 2026-12-19 — P2 bug list, group 8: builder, sharing and dashboard

- **HF-71:** "Add question" sits under the list, so what it adds (a
  question, a saved block, a chain of dropdowns) now goes at the end
  whatever is selected. It went after the selected question, which put
  it above the last one; this replaces the FC18-06 "after the selected
  one" behaviour. There's no per-question "+" today; a question can be
  moved after adding.
- **HF-72:** the @ menu lists earlier answers first, then scores, URL
  fields and calculations (a calculation was first, so highlighted on
  opening). The highlight goes back to the top when the search changes,
  and Enter always picks the row that's highlighted.
- **HF-73:** one check (`checkLogic`) feeds the header's count, Logic's
  Check tab and the map: rule problems and path problems (a question
  nobody reaches, a jump to nowhere, an ending never used) together. The
  header button opens the Check tab when there are only rule problems.
  A new score takes the first free name (`score_2`), and a name used
  twice has a Fix that renames the others (URL fields keep theirs, since
  links use them).
- **HF-74:** the live page takes the form's name from the form record,
  so a rename shows at once without publishing. A rename from the
  dashboard also renames the draft, so the builder and its theme preview
  agree.
- **HF-75 (Major):** share settings were saved to the draft only and
  went live with the next publish, but the builder said "Published", so
  there was no prompt to publish. On a live form, saving them now puts
  them on the live page (title, description, image, icon) and remakes the
  share card. The panel's wording says so. No caching was involved.
- **HF-76:** the builder opens a panel from `?panel=` as well as
  `?pane=`, with "theme" for Design. The QR code's SVG is made when
  asked, like the PNG, so its button is never greyed out (every plan).
- **HF-77:** an HTML block's fixed height keeps what's typed and saves
  only a value in range, saying why otherwise (each keystroke was
  clamped: typing 30 went 3, 40, 400). Heights from 20px are allowed
  (was 40). A block passed answers stays hidden until they arrive (600ms
  at most), so it never shows first without them.
- **HF-78:** Select on the Forms list can also move forms to a folder and
  delete them (to Trash for 30 days). The folder row follows the plan on
  the Archived page too; it showed there on plans without folders, and
  only there.
- **HF-79:** the page view uses the builder's type names (NPS, not
  Opinion scale). The slider gets its "New" tag (from its release on 11
  Dec). The font licence box explains on the page, and an unticked box
  gets an inline message instead of the browser's bubble.
- **HF-80:** one `<h1>` on the Archived page. The sidebar's Forms count
  changes as soon as a form is archived or restored, like deletes.
  Getting-started links go to the first form made that isn't archived,
  not the last one edited (often a copy).

## 2026-12-19 — P2 bug list, group 9: flywheel, badge and /make

- **HF-81:** the badge's `/made-with` link now lands on a small "Made
  with Haikuform" page (`/made-with/welcome`) instead of the home page.
  It keeps the form, `src` and `t`, and the link's own UTM values (or
  adds `utm_source=haikuform`, `utm_medium=<src>`,
  `utm_campaign=made-with`). It offers a template of the form's kind,
  sign-up and the template gallery. The 30-day source cookie is set as
  before.
- **HF-81, the wrong template:** kinds for forms started blank come from
  a keyword guess, which called "Which plan are you on?" a personality
  quiz and "Do you run a business?" an event. Quiz kinds now go only to
  forms that are quizzes (answers marked right, a score or outcomes), and
  "run" alone no longer means an event. A blank-started form's kind is
  guessed again at each publish, so existing forms correct themselves
  the next time they're published; a template's kind is never replaced.
  Until then, the live page drops a stored quiz kind on a form that isn't
  a quiz (`categoryFits`), for the badge link, end card and closed page
  alike. No production data was changed.
- **HF-82:** "Show “Make a form like this”" now sits under the badge
  switch in the Ending panel. It's informational and locked, because the
  card follows the plan (growth flywheel v1): always on Free, never on
  paid plans. No new setting was added.
- **D-1:** the card shows under the creator's own ending button on Free
  (it was hidden when the ending had a button). Plans that can remove
  the badge never get the card.
- **D-2:** "Hide this" hides the card for that form only, stored as
  `haikuform:make-card-hidden:<formId>`; the old browser-wide key is
  ignored.

## 2026-12-19 — P2 bug list, group 10: integrations, edit links, webhooks and emails

- **HF-84 (Major):** Settings → Connections now has "Connected accounts":
  every account signed in from another app (Google Sheets, Drive and
  Calendar shared with the workspace, Airtable, Salesforce, Notion and
  the rest), with its account label and the forms using it (sends,
  choices and prefill). The older per-form Google Sheets export is one
  entry. Disconnect (owner and admins) asks Google to revoke the token,
  discards our copy, turns the integration off on those forms, skips
  what was waiting, writes the audit log and emails the owner and
  admins. Forms then show "Reconnect": app tiles do so when the link has
  no connection, and a per-form sheet keeps its row and sheet with
  `disconnected_at` set (migration 167, safe to run twice; local only
  until the owner approves it for production). A new sign-in clears it.
  A member's own calendar stays under Bookings, where it already has
  Disconnect.
- **HF-85:** "Stop edits" shows "Edits stopped." at once (the old "works
  until" text stayed until a reload). Once a respondent has used every
  edit the form allows, "New edit link" isn't offered and the server
  refuses it, with why; counts aren't reset. "0of 3" is fixed. Each
  respondent edit is on the timeline ("Edited by the respondent", with
  the questions it changed), read from the version history.
- **HF-86:** a failed test delivery counts under Failed in the delivery
  log (marked "Test"); health still comes from real deliveries. Deleting
  a webhook says so when it didn't happen (row-level security deleted
  nothing, and the list and its "1 active" badge disagreed) and
  refreshes the badge. Adding one without permission gives the same
  words as the permission check (HF-25).
- **HF-87:** emails are always sent as "Haikuform" (or the workspace's
  brand), whatever the name in `EMAIL_FROM` says; production's
  `EMAIL_FROM` address should be the verified Haikuform sending domain
  (owner to check on Vercel). The default email design greets by name
  only when the form has a name question, else "Thanks for your
  response.". With a saved email design, the panel's own Subject and
  Message aren't shown (the design's are used), so there's one subject.
- **HF-88:** couldn't reproduce HubSpot's dead first click locally; the
  tiles now say "Opening…" while the app's page loads. An app whose keys
  aren't on the server says "Coming soon" instead of "Not set up yet".

## 2026-12-19 — P2 bug list, group 11: option limits, bookings, opening and closing

- **HF-89:** an option with some places left, but fewer than this
  response needs ("How many people?"), says "Only 2 left", never "Full",
  and stays in view even when full options are hidden. A question with
  nothing left to pick says "All places are taken." instead of showing
  no options. When the owner keeps the form open, a required question
  with nothing left can be skipped ("You can carry on without picking
  one."); the server allows the same blank, from its own counts
  (`blankForPlaces`, shared). When it closes the form, it closes as
  before. Places are still taken atomically at submit (migration 126).
- **HF-90 (Major):** a booking type can offer up to 6 meeting lengths:
  "Length" is the default and "Other lengths" adds more (migration 168,
  `booking_types.other_durations`, safe to run twice; local only until
  the owner approves it). With more than one, the respondent picks a
  length, then a time; the slots, the hold at submit and the calendar
  event use it, and `book_slot` refuses a length the type doesn't offer.
  The answer keeps `durationMinutes` and shows it ("…, 60 min"). Moving
  a booking from the attendee's link keeps its length. The P2 pack has no
  spec for this, so it's the simplest version.
- **HF-91:** one rule decides open or closed (`isFormOpen`, the same
  `availabilityOf` everywhere), and a passed close date now wins over an
  opening date still to come, so "Close now" on a scheduled form closes
  it; Close now also clears that opening date. Close now saves the
  page's unsaved edits first (the dialog says so); if they can't be
  saved, the form isn't closed and the error says why.

## 2026-12-19 — P2 bug list, group 12: staff portal

Migration 169 (`staff_portal_fixes`, safe to run twice; local only until
the owner approves it).

- **HF-92 (Major):** an agency is counted once. Agency client workspaces
  aren't customers of their own: they're left out of Home's and Usage's
  workspace, paying and plan counts and shown as "plus N agency client
  workspaces, paid for by their agency"; Customers gets an "Agency
  clients" view and their status reads "Agency client". A trial isn't
  "paying". Home and Usage share one "active" rule
  (`private.staff_active_workspaces`: a completed response, a form edit
  or a member sign-in in the period). The Agency panel was always empty:
  its function was marked read-only but the staff check writes, so it
  failed; it now also lists Agency-plan workspaces with no agency set up
  yet ("On the plan, agency not set up").
- **HF-93 / D-6 (Major):** every staff invite, any role, needs a reason,
  the inviter's authenticator code and a second person's approval before
  the link works. Approving takes one code and applies the change in the
  same step ("Approved and applied. The change is live."); if the
  approver's role can't carry that kind out, the person who asked
  applies it, as before. Support still can't approve.
- **D-5:** pausing a form from the portal still takes only the staff
  member's own code, no approval; a test keeps it that way.
- **HF-94:** "Change role" opens on the current role, marked "(current)",
  and Save stays off until a different role is picked; focus returns to
  the button that opened it.
- **HF-95:** a withdrawn request shows when it was withdrawn, not its
  expiry (old ones backfilled from when they were asked). A failed
  restore drill raises an alert and is due again in 7 days, not 90. An
  access review can be recorded as a practice run: kept, but it doesn't
  count as the month's review or clear its alert.
- **D-12:** changing a customer's plan that would reset limits set just
  for them lists each one, now and after, and Send stays off until "I
  understand these custom limits will be lost" is ticked.
- **HF-96:** see the commit for the small portal fixes; the ones not
  done are listed there.

## 2026-12-19 — P2 bug list, section 13: verify first

- **V-1:** not reproduced: one tap on a single choice moves on one
  question (3 of 3 runs on a phone).
- **V-2:** the café demo has no pictures set. A picture choice or menu
  with no pictures at all now shows plain options, no empty boxes; the
  builder still shows the boxes so creators see where pictures go.
- **V-3:** not reproduced: each description shows once; the repeated
  wording is the demo's own.
- **V-4:** not reproduced: "Did you mean …?" shows on Starter.
- **V-5:** a new or moved end date in the past is refused with "Pick an
  end date in the future." for reward games and recurring surveys too
  (scheduled reports and the API already did). Settings' "Closes at" in
  the past still closes the form on save, and says so.
- **V-6:** the "Made with Haikuform" switch is also in Design →
  Branding.
- **V-7:** not confirmed: the one verified domain resolves to the app
  but no certificate was issued for it, so it doesn't open over HTTPS.
  Needs the Vercel settings checked (VERCEL_API_TOKEN and
  VERCEL_PROJECT_ID, or the domain added to the project by hand).

## 2026-12-27 — Round-three retest (22 Dec): choices made while fixing

Fixes only; each change's comment names its bug. The choices:

- **Closed forms** have their own tab on the desktop dashboard, as on the
  phone. They no longer count under Live.
- **A downgrade** lists what the workspace has in force (a trial and
  custom limits included) and the smaller plan lacks: white-label and the
  portal with what happens to them, then up to eight other features by
  name and "N more features". No smaller plan is picked for the owner.
- **Edit with AI:** formulas and rule drafts still count statements (q1,
  q2 …). The model is also given the number the creator sees, and replies
  and change lists use only that one.
- **Chat:** with rewording on and in English, a short title that names a
  thing is asked as a question ("What's your country?"). One that says
  what to do keeps its words. Any other title is said as written.
- **Changes shown at once:** the webhook count in the Integrations menu
  and the product name on the White-label page's other cards follow the
  change in the browser (`src/lib/live-value.ts`) and refresh too, because
  a refresh alone often doesn't show on production.
- **Version history:** the first publish is v1, as elsewhere. A version
  nobody edited names who published it, or who made the form; "Unknown"
  only when neither is known.
- **Signing audit:** a cancelled request names the teammate from the
  event's own text. Stored rows are hash-chained, so none were changed.
- **Staff notes:** a doubled "EMERGENCY:" is shown once; the stored note
  stays as written.
- **Recall codes (N-1):** pickers and lists show a title through
  `readableTitle`, for showing only. Fields where the title is typed keep
  the code, document tag keys are still made from the title as written,
  and a fillable PDF's auto-link still matches on it.

## 2026-12-27 — Round-four retest (27 Dec): choices made while fixing

Fixes only; each change's comment names the retest. The choices:

- **Answer codes while typing (N-1):** panel fields, choices, the repeat
  message, the confirmation email's subject and message, and the email
  designer show a code by name, "[Your name]", while they're edited too.
  The box holds the shown text and edits are mapped back to the saved one
  (`src/lib/named-codes.ts`), so what's stored hasn't changed. Deleting
  part of a name takes the whole code out; copying copies the code.
- **What shows when an answer is blank** can no longer be typed as code
  in those fields, so it's set by clicking the name under the box.
- **Titles and descriptions on the canvas**, questions' and endings', and
  the phone editor's title do the same (the round-four list asks for the
  title box). An ending's panel has "Piped answers" for the fallbacks. With
  a name in it, a title there breaks its lines plainly, not balanced, so
  the tints stay on the names.
- **One clock per browser (HF-38):** every time on screen follows the
  browser's date settings, as the Responses page did. The edit link read
  the browser's language instead, which can count hours differently.
- **Dates read back to a respondent** in a chat, and locked answers on an
  edit link, use the app's style ("5 Jan 2027, 10:30 AM") with the zone in
  the hover text. AM/PM unless the question is set to 24-hour, as on the
  response page. Exports, integrations, recall and the "check your
  answers" step keep the ISO form.
- **The Integrations menu** follows a save at once for every section whose
  panel keeps its own copy (`live-status.tsx`). The rest draw the panel
  and the menu from the same redraw.
- **Restoring an old version of a block** now needs the block library too:
  it saves a new version.
- **Version comparison** reads both sides through the schema parser first:
  defaults that saving fills in aren't a change.
- **A skipped approval step** is in the history, by name, once the round
  got to it, and under the skipped steps only until then.
- **Opens and Closes** on the summary use the schedule's own time zone,
  as the editor does.
- **Block library:** the builder's button and the menu say which plan it
  needs. The server's check was there already and is unchanged.
- **Text on `bg-ink`:** `--ink` is a hairline colour, so text on it can't
  be read. Eleven places that used it as a fill now use `bg-foreground`
  with `text-background` (the audit log's Apply button: `bg-secondary`).
  `--ink` itself is unchanged; borders use it.

## 2026-12-28 — Round-five retest (28 Dec): choices made while fixing

- **The builder's preview (N-1)** shows a picked answer as "[Your name]"
  in plain text on every button, and in the other texts that printed the
  code: placeholders, "Other", choices, summary lines and the text under
  a title. One helper does it (`namedText`). What's saved, and what
  respondents see, is unchanged.
- **The "@" list (R5-1)** is never wider than its box. Long names wrap to
  three lines, with the whole name on hover.
- **Empty pages (R5-2):** the icon takes the page's text colour, the same
  as before in light mode. The sign-in pages' icon tile had the same fault
  and has the same fix. A tile's `tint` must be a colour that turns dark
  in dark mode.
