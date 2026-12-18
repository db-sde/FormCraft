# API

Two audiences: the authenticated creator app (mostly server actions
called from the dashboard/builder) and the public respondent runtime
(route handlers under `src/app/api/*`, no auth). This doc covers the
public/route-handler surface, since that's what has a real HTTP
contract; server actions are internal and typed end-to-end already.

All responses use a consistent error shape:

```json
{ "error": { "code": "string_machine_code", "message": "human readable" } }
```

## Public runtime

`GET /f/:slug` — page. Server-resolves the published `form_versions`
row for the workspace's form with that slug; 404 (rendered, not raw)
if no published version exists or the form was unpublished. A
password-protected form renders only its title, theme and a password
field until unlocked; a closed or full form renders the creator's
message instead of the form.
`?resume=<token>` (P2.8) opens that unfinished response — same row,
answers, position and seed — when the link is valid; otherwise the
page starts fresh with a note (expired, already submitted, form
changed, turned off). The browser removes the token from the address
bar straight away.

`POST /api/responses/start`

- body: `{ formId, referrer?, utmSource?, utmMedium?, utmCampaign?,
utmTerm?, utmContent?, embedded?, hidden?, seed? }` — `hidden`: the
  form's URL fields (undeclared names dropped); `seed`
  (`^[A-Za-z0-9_-]{8,64}$`, ignored otherwise): the browser's random
  seed, stored on the response so the server asks the same pool
  questions the respondent saw.
- creates a `responses` row (`status=in_progress`) for the form's live
  version and returns `{ responseId, formVersionId }`. The browser calls
  it on the respondent's first interaction, not on page load.
- `403 locked` when the form has a password and the request carries no
  valid unlock cookie (see `POST /api/responses/unlock`).
- `410 form_closed` with `{ error: { reason: "closed" | "full", message } }`
  once the form is past its close date or response cap; `message` is
  the creator's text (or the default).
- rate-limited to 120 per 10 minutes per address + form (generous on
  purpose: a school or office shares one address). The address is not
  taken from the visitor-controlled start of `X-Forwarded-For` — see
  "Client address" below.

`PATCH /api/responses/:id/answers`

- body: `{ clientRevision: number, lastQuestionId: string,
answers: Record<questionId, value> }`
- one database call (`save_response_progress`) writes the answers and the
  revision together or not at all. Answers for questions the form
  doesn't have are dropped; empty answers (`""`, `[]`, `{}`, `null`)
  delete the stored one instead of saving a blank. Advances `status`
  to `partial` on the first saved answer; updates `last_active_at`.
- `409 conflict` with `{ error: { currentRevision } }` when
  `clientRevision <= responses.client_revision` — a stale tab or a
  delayed retry. The client resyncs to `currentRevision`.
- `409 already_submitted` once the response is completed.
- `410 form_closed` (as for start) once the form closed or filled up:
  nothing more is saved.
- a form with "save unfinished answers" off stores nothing here.

`POST /api/responses/:id/repeat` (P1 spec 8)

- body: `{ value }`, the answer to the question duplicate blocking
  matches on, sent once the respondent moves past it. `200 {
duplicate: false }`, or `409 duplicate_response` with the message:
  the attempt is then ended (deleted, and noted masked). Only the
  browser that started the response may ask; 20 a response every 10
  minutes. The submit checks again and is the one that counts.
- `POST /api/responses/start` refuses with `410 form_closed` and the
  message when "Same browser" or "Same IP address" finds an earlier
  finished response (the form page shows the message instead of the
  form for those too).

`POST /api/responses/:id/complete`

- body: `{ clientRevision, lastQuestionId, answers, idempotencyKey (uuid),
trap?, captchaToken?, meta?, language? }`
- `language` (P2 spec 10): the two-letter language the respondent
  finished in. Recorded on the response when the form offers it;
  anything else is ignored. Consent wording and the confirmation email
  follow it.
- `meta` (Formflow features, stage 3, only from a form sending to Meta's
  Conversions API): `{ consent?, fbp?, fbc?, pixelFired?, url? }`. The
  consent line's tick; Meta's browser and click ids (dropped unless
  they have Meta's `fb.1.…` shape); whether the pixel library loaded;
  the page (kept without its query). After the reply the server records
  the consent on the response and, when it's allowed, queues the Lead
  (`lead_<responseId>`, the id the browser pixel used) and sends it.
  Nothing is sent to Meta inside the request. A malformed `meta` is
  ignored, never a `400`.
- `422 missing_required` / `422 invalid_answer` (was `400` before P1
  spec 9) when answers don't pass: `{ error: { code, message,
missingQuestionIds, errors }, question_id }`, `question_id` being the
  first question to fix. The server works out the path, the pages logic
  hides and which questions rules make required from the submitted
  answers itself; only questions on the path are checked or kept.
- `409 duplicate_response` with the form's message when duplicate
  blocking (P1 spec 8) finds an earlier response from the same person:
  the same answer to the matched question (normalised; decided inside
  the completing transaction), the same browser or the same IP address.
  Nothing of the attempt is kept, and nothing is sent on (no email,
  webhook or Sheets row). Signed-in members of the workspace are never
  blocked, and their tests block nobody.
- before anything else, for a response that isn't completed yet:
  `403 locked` if the form has a password and the unlock cookie is
  missing, expired or from an earlier password; and, on a form that
  requires a CAPTCHA, the Turnstile token is verified with Cloudflare —
  once per response: a pass is stored (`responses.captcha_verified_at`),
  so resubmitting after fixing an answer needs no new token. It fails
  closed:
  `400 captcha_failed` (no token, or Cloudflare refused it) or
  `503 captcha_unavailable` (no secret key configured, or Cloudflare
  unreachable). Failures are logged as `captcha_failed` with the reason,
  never the token or answers.
- `410 form_closed` with `{ error: { reason, message } }` past the close
  date or response cap. The database decides this inside
  `complete_response_atomic`, in the same transaction as the write, so
  it holds for a page opened before the deadline and for submits racing
  for the last place. A retry of a submit that already succeeded still
  returns its original result.
- validates first, writes second: required-and-reachable questions are
  checked server-side with the same logic engine as preview, and file
  answers must be real, clean uploads of this response and question. A
  rejected submission leaves nothing behind. On success the answers,
  the ending (computed server-side, never trusted from the client) and
  `status=completed` are written in one call (`complete_response_atomic`).
- idempotent: a retried submit returns the original result
  (`alreadyCompleted: true`) rather than erroring or completing twice.
- `trap` is the hidden spam-trap field. A filled trap **flags** the
  response (`spam_suspected`) and suppresses notifications, webhooks
  and Sheets rows for it; the response itself is kept, because browser
  autofill sometimes fills hidden fields and a real person must never
  lose a submission to that.
- after the response is sent, independent steps run (analytics,
  notification, webhook enqueue + dispatch, Sheets enqueue + dispatch);
  one failing never affects another or the respondent's 200.

`POST /api/responses/unlock` (master spec F-48)

- body: `{ formId, password }`. Checks the password against the form's
  scrypt hash and sets `fc_unlock_<formId>`: httpOnly, 12 hours, path
  `/`, `SameSite=None; Secure; Partitioned` over HTTPS (so it works in
  embeds), `Lax` over plain HTTP. Its value is an expiry plus an HMAC
  (`APP_SECRET`) over the form id, the expiry and the current hash, so
  changing or removing the password invalidates every earlier cookie.
- `401 wrong_password`; `200` also when the form has no password (the
  answer doesn't reveal which forms have one).
- rate-limited to 10 per 10 minutes per address + form.

`POST /api/responses/kiosk-exit` (master spec F-15)

- body: `{ formId, pin }`. `200` when the PIN matches the form's kiosk
  PIN (or none is set), `401 wrong_pin` otherwise. Rate-limited to 10
  per 10 minutes per address + form. Leaving kiosk mode happens in the
  browser; this only checks the PIN.
- `POST /api/responses/start` also takes `kiosk: true`: the response
  isn't tied to the device's visitor id.

`POST /api/responses/:id/resume-link` (P2.8)

- no body. Returns `{ path, expiresAt }` — `/f/:slug?resume=<token>`,
  valid 30 days. `409 unavailable` when the form has resume links off,
  the response is submitted, or it doesn't exist. The token is 256
  random bits; only its SHA-256 is stored. Completing the response
  revokes its links. 20 per hour per address.

`POST /api/responses/edit` (P2 spec 6)

- body: `{ token, version, answers }`. A respondent's change from their
  edit link (`/e/<token>`; the token is 256 random bits, only its
  SHA-256 is stored, and the response id is never in the link). The
  submit reply carries the link as `editLink: { url, expiresAt }` when
  the form offers it on the ending page; the confirmation email can
  carry it too. Starter and up; never on quiz and score forms.
- the same checks as a submission, from the response's own form
  version. Locked answers (owner's picks, uploads, signatures,
  recordings, bookings, consent, products and anything that sets a
  payment's price, a code-verified email, the address the link was
  emailed to) must be unchanged: `422 locked_changed` otherwise.
  Missing or invalid answers: `422 missing_required` / `invalid_answer`.
- `version` is the one the page loaded: `409 conflict` when another
  window (or a teammate's correction) changed it first. `409
option_full` when a newly picked limited option has no place left
  (`filled` lists them); changing away from one frees its place.
- `410 expired` past the form's window, after "Stop edits", with the
  setting off, the form closed ("until the form closes") or archived;
  `410 used_up` after the edits allowed. 10 updates an hour per link
  and per address.
- `200 { endingId, version, changed, changesSaved: true, … }`. The old
  answers are kept in `response_versions`; hidden fields keep their
  first values; calculations are worked out again. Then, after the
  reply: the owner's "what changed" email when asked for, and with
  "Send it to my integrations" on, `response.updated` and the Sheets
  row written over in place.

`POST /api/responses/:id/follow-up` (P3.7)

- `{ questionId, answer }` → `{ question }`: one AI-written follow-up
  about a long-text answer, or `null`. Only for questions with
  `aiFollowUp` in the version the response was served; at most 3 per
  response; asking again returns the same question. Never an error to
  the respondent: no key, no credits, a slow or refused model and rate
  limits (10 an hour per address and response) all mean `null`.
- `PUT` `{ questionId, reply }` → `204`. Saves the reply to a follow-up
  that was asked (`404` otherwise). Editable until the response is
  submitted.

`POST /api/responses/:id/email-code` (roadmap #8)

- `{ questionId, email }` → `{ sent: true }`: emails a 6-digit code for
  an email question with `verify` on, in the version the response was
  served. A new code after 30 s (`429` with `retryAfterSeconds` before),
  at most 5 per question of a response; 20 an hour per IP and 8 per
  address. `503 not_configured` without an email service.
- `PUT` `{ questionId, code }` → `{ verified: true, email }`. A code lasts
  10 minutes and allows 5 tries; `400 wrong_code` says how many are left.
  Submitting checks the answer is the verified address.
- Only the browser that started the response may call either.

`POST /api/responses/:id/uploads/:questionId` also takes recordings for
`media` questions (#21): WebM, Ogg or MP4, checked from the bytes, up to
a size worked out from the question's time limit.

`POST /api/responses/:id/lookup` (logic phase 24)

- `{ questionId, answers }` → `{ values }`: runs the form's data lookups
  triggered by that question and returns the URL fields they filled
  (also stored on the response, which is what the server's walk reads at
  submission). Empty when there are none, the API failed, the response
  is submitted or doesn't exist, the plan doesn't include lookups, or a
  limit was hit (20 an hour per address and response; 10 calls per
  response) — never an error the form has to handle.
- The request the server makes is fixed by the creator's saved lookup:
  GET, HTTPS to a public address, no redirects, 4 seconds, 64 KB of
  JSON. Answers are inserted percent-encoded into the path or query and
  cannot change the host.

`POST /api/responses/:id/uploads/:questionId`

- multipart. Rejected with `411` without a `Content-Length`, `413` when
  the declared size is over the question's limit (before the body is
  read), `409 already_submitted` after completion. The content type is
  sniffed from the bytes, not trusted from the browser. Stored in a
  private bucket; a new upload for the same question replaces the old
  one. Returns `{ uploadId }` — the answer value, never a public URL.

`POST /api/responses/steps` (per-step analytics; replaced
`/api/responses/events`)

- body: `{ formId, versionId, sessionId, device: "phone" | "tablet" |
"computer", classic?, elapsed, events: [{ k: "open" | "view" | "answer"
| "skip" | "end", q?, at, ms? }] }` (1–40 events) — question ids and
  times only, never answer values; extra keys are dropped. `at` and
  `elapsed` are milliseconds since the session began, placed on the
  server's clock. Accepted only for a published (or archived) version of
  the form; unknown question ids are dropped. Bots and the workspace's
  own signed-in members are not counted. `204`, recorded after the
  response is sent. Rate-limited per session (30 a minute) and per
  address + form (600 per 10 minutes).

**Media on questions** (P1 spec 2, 11 Dec 2026, an addition). In `GET
/api/v1/forms/:id`, a question or ending may have `media`: a picture,
an animated GIF, or a video link as `{ "kind": "video_link", "provider":
"youtube", "videoId": "dQw4w9WgXcQ", "startSeconds": 42, … }` (see
docs/form-schema.md). Answers are unchanged.

`GET /api/responses/media/thumb/:provider/:id` — a video's poster, for
the form's play button (public, cached for a week). Only real YouTube,
Vimeo and Loom ids; 404 otherwise.

**Answer values by type.** Answers are keyed by question id and hold
the raw value. A `slider` question (P1 spec 4, 11 Dec 2026, new type)
sends its number, such as `2500000`; the form's schema (`GET
/api/v1/forms/:id`) has `"type": "slider"` and its format, for showing it
as "₹25,00,000". An untouched slider has no answer. A submit with a
value off the slider's step or range is refused with `422
invalid_answer` and the question in `errors`.

**Changelog, 12 Dec 2026 (P1 spec 9).** Logic in `GET /api/v1/forms/:id`
(`rules[].then[]`) can hold four more action types:
`{ "type": "require_question", "questionId" }`,
`{ "type": "optional_question", "questionId" }`,
`{ "type": "show_page", "pageId" }` and `{ "type": "hide_page", "pageId" }`
(`pageId` is the page break's question id). They hold while the rule's
conditions are true; see docs/form-schema.md. The public form's submit
now answers `422` (was `400`) for answers that don't pass the form's
checks.

**Changelog, 12 Dec 2026 (P1 spec 7).** `GET /api/v1/forms/:id`'s
`published` adds `layout: { rows: [{ id, items, widths, phone,
minColumnPx }] }`: every page's rows in reading order, rows of one
included, so `layout.rows` lists every question once. The schema
carries only rows of two or three, as `schema.rows`. Clients that
ignore both still get every question in `schema.questions`.

**Changelog, 12 Dec 2026 (P1 spec 11).** `DELETE /api/v1/forms/:id` and
`DELETE /api/v1/responses/:id` (new scope `responses:write`) go to
Trash, `?permanent=true` deletes for good. Webhook events
`form.deleted`, `form.restored`, `response.deleted`,
`response.restored`. The table's bulk delete
(`POST /api/forms/:id/responses/delete`) sends up to 10,000 to Trash
(`422 too_many_for_trash` above that) and takes `permanent: true` from
an admin.

**Changelog, 13 Dec 2026 (P1 spec 12).** A form's theme in
`GET /api/v1/forms/:id` may carry `brandThemeId` (see
docs/form-schema.md). Nothing else in the API changes for the brand
kit. A form moved to another workspace keeps its id and link; API keys
of the old workspace no longer see it, and its webhooks are paused
until someone in the new workspace turns them back on.

**Changelog, 13 Dec 2026 (P1 spec 17).** Endings in
`GET /api/v1/forms/:id` may carry `celebration` and `autoRedirect` (see
docs/form-schema.md). The embed script (`/api/embed/sdk.js` and
`/embed.js`) now acts on a `haikuform:redirect` (`form:redirect`)
message from a frame it made, with an http(s) `url`: a popup closes and
the page goes there.

**Changelog, 12 Dec 2026 (P1 spec 13).** Questions and endings in
`GET /api/v1/forms/:id` may carry `blocks` (text, image, embed, divider;
see docs/form-schema.md). An embed is a `provider` and an `embedId`,
not a URL. `GET /api/responses/media/thumb/:provider/embed?id=…` serves
a linked post's preview picture (public, cached a week; 404 for an id
the service can't have). Blocks are not answers and don't appear in
responses or exports.

## Webhooks (creator-configured, outbound)

Endpoints have a `kind`: `webhook` (signed JSON, below), `slack` (a
Slack incoming-webhook URL — only `https://hooks.slack.com/…`; the body
is a Slack message with the form title, the chosen answers and a link to
the response; file answers are never linked), `zapier` / `make` (made
through the API), `n8n` (an n8n Webhook node's URL, signed like
`webhook`; setup in `docs/n8n.md`). All share the delivery queue and
retry schedule.

**Events (F-53).** `webhook` and `n8n` endpoints choose their events in
`config.events`; without a list they get `response.completed` only:

| Event                    | When                                                                                    |
| ------------------------ | --------------------------------------------------------------------------------------- |
| `response.completed`     | A response is submitted.                                                                |
| `response.partial_saved` | Answers saved before submitting; one per response per 10 minutes, sent a minute later.  |
| `response.abandoned`     | No activity for `config.abandonAfterMinutes` (5–1440, default 30); once per idle spell. |
| `response.resumed`       | Activity again after an abandoned event.                                                |
| `response.deleted`       | A response went to Trash (P1 spec 11).                                                  |
| `response.restored`      | A response came back from Trash.                                                        |
| `form.deleted`           | The form went to Trash.                                                                 |
| `form.restored`          | The form came back from Trash (sent just before its integrations are turned off).       |
| `option.full`            | An option with a limit has no places left (P2 spec 12): its name and limit, no answers. |
| `response.updated`       | The respondent changed their answers from their edit link (P2 spec 6).                  |

Unfinished-response events are only sent for forms that keep unfinished
responses. Their payload has `submittedAt: null`, plus `occurredAt`,
`status` and `lastQuestionId`. `eventId` is stable across retries.
Trash events carry only `{ eventId, eventType, formId, responseId,
occurredAt }` (`responseId` is `null` for form events), never answers.
`response.updated` has the completed payload with all the new answers,
plus `version` (2 after the first edit), `editedAt` and `changed` (the
question ids whose answers changed); one per version. Confidential forms
send none.

`POST /api/webhooks/test` — send a synthetic test payload to a
configured endpoint (auth required, workspace-scoped).

Delivery payload:

```json
{
  "eventId": "uuid",
  "eventType": "response.completed",
  "formId": "...",
  "responseId": "...",
  "submittedAt": "ISO-8601",
  "endingId": "...",
  "answers": { "questionId": "value" },
  "variables": { "score": 72, "segment": "enterprise" },
  "hidden": { "source": "linkedin" },
  "calculations": { "subtotal": 21000, "total": 24780 }
}
```

`calculations` (Formflow features, stage 2) holds the form's kept
calculations (those with "Store with each response" on) by name, as
plain numbers: worked out again on the server from the response's own
version, the same sum that was stored and charged. The public API's
response objects carry the stored values under the same key.

`variables` are the form's computed results (scores, totals, segments)
by variable name, recomputed by the logic engine from the response's own
form version with the clock pinned to `submittedAt`. `hidden` holds the
values of the form's declared hidden fields from the respondent's link —
respondent-controlled, so don't trust them for anything sensitive.

Signed with the endpoint's own secret (shown once when the endpoint is
added; Integrations → ↻ makes a new one, and the old one stops working):

    X-Haikuform-Timestamp: 1793031457
    X-Haikuform-Signature: t=1793031457,v1=<hex HMAC-SHA256 of "1793031457.<raw body>">

Receivers should recompute the HMAC over the timestamp, a dot and the
exact body bytes, compare in constant time, and reject a timestamp more
than five minutes away from their clock (replays). Reference:
`verifySignature` in `src/domains/webhooks/signing.ts`. Each request
also carries `X-Haikuform-Delivery: <delivery id>`, plus any custom
headers the creator added (up to 10; they can't override ours).

Deliveries also carry the same headers under their pre-rename names
(`X-FormCraft-*`), so receivers written before 5 Dec 2026 keep working.
Read the `X-Haikuform-*` names in new code; the old copies will be
dropped after notice.

Retries (webhooks only): a timeout, a network error, a 5xx or a 429 is
tried again after 1 minute, 5 minutes and 30 minutes (4 attempts in
all); any other 4xx, a blocked address or a redirect is not retried.
After 20 failed attempts in a row the endpoint is paused and the owner
is emailed; turning it back on clears the count. Deliveries (including
tests, marked) are kept 15 days and can be redelivered from the log.
Duplicate deliveries are possible by design — consumers must dedupe on
`eventId`. This is documented for creators in-product, not just here.

## Integrations (inbound, OAuth)

`GET /api/integrations/google/authorize?formId=` — begins OAuth (auth
required, form must be the caller's). Sets a short-lived `httpOnly`
cookie and sends a signed `state` bound to the user, the form and that
cookie, so a link crafted by someone else can't attach their Google
account to your form.
`GET /api/integrations/google/callback` — verifies `state` (`400
invalid_state` otherwise), exchanges the code, stores tokens, never
returns them to the client. Disconnecting is a server action in the
form's Integrations tab.

`GET /api/integrations/stripe/authorize` — "Connect with Stripe"
(Stripe Connect, Standard accounts). Owner or admin, on a plan with
payments, and only when `STRIPE_CONNECT_CLIENT_ID` is set. Sets an
`httpOnly` nonce cookie and sends a signed `state` (its own signing
key) bound to the user, the workspace and that cookie.
`GET /api/integrations/stripe/callback` — verifies all of that again,
exchanges the code with the platform key, creates the webhook endpoint
on the connected account (`/api/payments/stripe/:workspaceId`,
`checkout.session.*` and `charge.refunded`) and stores the account's
key and the endpoint's signing secret encrypted. Always redirects to
Settings → Connections with `stripe_connect=<result>`. Disconnecting
deletes that endpoint and revokes Haikuform's access in Stripe.

## Payments (Stripe, P2.17)

- `POST /api/responses/:id/complete` returns `payment: { quote, payLater }`
  when the response owes a payment (master spec F-22): what's owed,
  worked out on the server. The runtime shows its payment step; answers
  are already saved. (Before Phase 7 it returned `paymentUrl`.)
- `GET /f/:slug/payment?session_id=…` — the return page. It asks Stripe
  (server-side) and shows paid / processing / "try again".
- `POST /api/payments/stripe/:workspaceId` — the workspace's Stripe
  webhook endpoint. Accepted only with a valid `Stripe-Signature` for
  that workspace's signing secret (five-minute tolerance). Handles
  `checkout.session.completed` / `async_payment_succeeded` / `_failed` /
  `expired`; a paid payment never goes back.

## Lead checks (P2 spec 5)

- `POST /api/responses/check-email` `{ formId, questionId, email, probe? }`:
  the browser's check when a respondent leaves an email field. Public,
  30 a minute per address, `cache-control: no-store`. `200 { ok: true,
hasMail: true | false | null }` (null: unknown, the lookup timed out)
  or `200 { ok: false, reason, message }` with `reason` one of `format`,
  `not_allowed`, `free`, `disposable`, `role`, `no_mail`. `404` when the
  form isn't live or the question isn't an email question.
- Submit (`POST /api/responses/:id/complete`) runs the same checks and
  phone checks: `422 { error: { code: "invalid_answer", … },
question_id, reason }`, `reason` from the list above or `invalid`,
  `country`, `landline`, `fake` for phones. The body may carry `consent:
{ pageUrl, ticks: { questionId: ISO time } }` for the certificate.
- `GET /api/forms/:id/responses/:responseId/consent-certificate?format=json|pdf`:
  members who may see responses; the canonical JSON file or a PDF.
- `/consent/verify?id=HKC-…` (page): upload the JSON file; says whether
  it matches the sealed hash and signature, nothing else.
- Webhooks and the public API add `consentCertificateId` when the
  response has a certificate.

## Public API v1 (Zapier / Make)

`Authorization: Bearer fc_live_…` — a workspace API key (Settings → API,
Business plan; shown once, stored as SHA-256). 120 requests a minute per
key. Every call re-checks the plan; revoking a key removes its hooks.

**Scopes (P3.11).** Each key has one or more of `forms:read`,
`responses:read`, `hooks:write` (and `forms:write`, `responses:write`,
`agency:read`),
chosen when it's created. Keys made
before scopes existed have all three. A call outside the key's scopes
gets `403 forbidden`.

- `GET /api/v1/me` → `{ workspace: { id, name }, permissions: [scope…],
limits: { per_minute, burst, per_day } }` (connection test; any scope).
- Rate-limit headers on every response to a valid key: `X-RateLimit-Limit`
  (the burst, which `Remaining` counts down), `X-RateLimit-Remaining`,
  `X-RateLimit-Reset`, `X-RateLimit-Rate` (per-minute refill) and
  `X-RateLimit-Daily-Remaining`, plus `X-RateLimit-Daily-Limit`. A missing or
  invalid key gets 401 with the wrong-key limit's own `X-RateLimit-Limit`
  (30 a minute per address), `-Remaining`, `-Reset` and `-Rate`; beyond
  that, 429 with `Retry-After: 60`. An id that isn't a valid id is checked
  after the key. An unknown `/api/v1` address (404) and a method an
  endpoint doesn't take (405, with `Allow`) are counted and carry the same
  headers: the key's when it's valid, the wrong-key limit's when not.
- `POST /api/v1/hooks` (`hooks:write`) body: `formId`, `url` (https),
  optional `source` (`zapier`, the default, or `make`).
- `GET /api/v1/forms` (`forms:read`) →
  `{ forms: [{ id, title, name, slug, archived, published, status, url, updated_at }] }`,
  most recently changed first: the workspace's forms, live or not
  (`published` says which). `?archived=true` lists archived forms
  instead, `all` both; the default is `false`. Added 11 Dec 2026 for
  pickers such as the WordPress plugin (P1 spec 6): `name` (the same as
  `title`), `slug`, `status` (`draft`, `live`, `closed`, `scheduled`,
  `unpublished` or `archived`; a full response cap still says `live`),
  `url` (on the workspace's first verified custom domain when it has
  one) and `updated_at`; `?search=` (up to 100 characters, part of the
  name) and `?limit=` (1–200, default 200). A bad `search` or `limit`
  is 400 `invalid_request`.
- `GET /api/v1/forms/:id` (`forms:read`) → the form with its live
  version's schema (`published.schema`), or `published: null`, plus
  `opens_at`, `closes_at` and `status`: `draft`, `scheduled` (published,
  not open yet), `closed` (past the close date or full), `paused`,
  `archived` or `open`. Added 12 Dec 2026 (P1 spec 15): a question
  may have `default: { value, mode }`, where `value` is an answer in
  the question's own shape or `{ "kind": "today" }` (dates), and `mode`
  is `save` (kept as the answer when left untouched; a completed
  response stores it) or `suggest` (shown only; nothing stored unless
  the respondent sends it). A slider's old `settings.start` reads as a
  `suggest` default. Added 12 Dec 2026 (P1 spec 16): a `checkbox`
  question (`settings.text`, `settings.requiredMessage`); a `yes_no`
  with `settings.display: "switch"` and `switchLabel`; a `multi_select`
  with `settings.layout: "dropdown"` (up to 1,000 options), `search`,
  `sort` and `placeholder`. In responses and webhooks a checkbox answer
  is `{ "value": true, "agreed_text": "…", "agreed_at": "…" }` (the
  text as shown and when it was ticked); a switch is `true`/`false`, a
  multi-select dropdown an array of option ids, as for yes/no and
  multiple choice. Added 12 Dec 2026 (P1 spec 14): pipes
  (`{{answer:<id>}}`, `{{<url field>}}`, `{{calc:<name>}}`, each with an
  optional fallback, `{{answer:<id>|your area}}`) may sit in choice
  labels, `settings.otherLabel` / `otherPlaceholder`, `settings.placeholder`
  (short and long text, email, phone, link, number, dropdowns) and a
  question's `buttonLabel` (≤60, the OK/Submit text), as well as titles,
  descriptions and endings. Added 12 Dec 2026 (P1 spec 10): a question
  (or a `page_break`, for its whole page) may have
  `hiddenFromRespondents: true`: it's off the live form but keeps its
  id and answers. Earlier answers still come in responses; new
  responses leave it empty unless a link value filled it.
- `PATCH /api/v1/forms/:id` (`forms:write`) `{ opens_at?, closes_at? }`,
  each an ISO 8601 time with its offset, or `null` to clear it; a field
  left out stays as it is. `422 invalid_schedule` when it would open
  after it closes, or a new opening or closing time isn't in the future.
  → `{ id, opens_at, closes_at, status }`.
- `DELETE /api/v1/forms/:id` (`forms:write`, P1 spec 11) moves the form
  to Trash for 30 days → `{ id, deleted: true, permanent: false,
in_trash_until }`. `?permanent=true` deletes it for good, also one
  already in Trash → `{ id, deleted: true, permanent: true }`. Forms in
  Trash are `404` everywhere else.
- `GET /api/v1/forms/:id/responses` (`responses:read`) →
  `{ data, next_cursor }`: completed (non-spam) responses, newest first,
  in the webhook payload shape. `?limit=1..100` (default 25);
  `?cursor=` is the previous page's `next_cursor`, which is `null` on the
  last page. Zapier's sample uses `?limit=3`.
- `GET /api/v1/responses/:id` (`responses:read`) → one completed
  response in the same shape; `404` for another workspace's.
- `DELETE /api/v1/responses/:id` (`responses:write`, P1 spec 11): to
  Trash, or for good with `?permanent=true` (also one in Trash); same
  body as deleting a form. Responses in Trash are never returned.
- Both, and webhooks, carry `shownLabels` (added 12 Dec 2026, P1 spec
  14): `{ "<question id>": ["New listings in Baner", …] }`, each picked
  choice's label as the respondent saw it, pipes filled, in answer
  order ("Other" as typed). `answers` keeps the fixed option ids.
- `POST /api/v1/hooks` `{ formId, url, source: "zapier" | "make" }` →
  `201 { id }`. Subscribes to "new completed response": an ordinary
  signed webhook endpoint (same queue, retries, HTTPS + public-address
  checks). `404` for another workspace's form, `400` for a private or
  non-HTTPS URL.
- `DELETE /api/v1/hooks/:id` → `204`; only the key's workspace's hooks.
  Both hook calls need `hooks:write`.
- `GET /api/v1/workspaces` (`agency:read`, P1 spec 1) → `{ agency: { id,
name }, data: [{ id, name, kind, archived, handover_pending,
custom_domain, last_activity, usage: { forms, responses, emails,
ai_credits, address_suggestions, storage_bytes } }] }`: the agency's
  own workspace (`kind: "agency"`) and its client workspaces, with this
  month's usage. Only a key of an agency's own workspace on the Agency
  plan can have the scope; otherwise `403 forbidden`. A client
  workspace's own keys still see only that workspace.

**Errors.** Every error is `{ "error": { "code", "message" } }` with the
matching status: `unauthorized` 401, `forbidden` 403 (missing scope),
`not_found` 404 (including another workspace's ids — existence isn't
revealed), `invalid_body` / `invalid_query` / `invalid_url` 400,
`rate_limited` 429, `unknown` 500. `message` is for people; branch on
`code`.

**Versioning.** The version is in the path (`/api/v1`). Within v1,
changes are additive only: new endpoints, new optional parameters, new
fields in responses (clients must ignore fields they don't know) and new
error codes for new situations. Removing or renaming a field, changing
a type or a default, or tightening validation means `/api/v2`, with v1
kept running for at least 12 months after v2 ships. The one break so far
happened before any public listing: `GET /forms/:id/responses` went from
a bare array to `{ data, next_cursor }` when pagination was added.

## SCIM 2.0 (P3.18)

Base URL `/api/scim/v2`, `Authorization: Bearer scim_…` (one token per
workspace, made in Settings → Security, Enterprise plan; shown once,
stored as SHA-256). 300 requests a minute. Bodies and replies are
`application/scim+json`; errors use the SCIM error schema
(`{ schemas, status, detail, scimType? }`).

- `GET /ServiceProviderConfig`, `/ResourceTypes`, `/Schemas` — discovery.
  Patch and filter are supported; bulk, sort, ETags and password change
  are not. Only the User resource exists.
- `GET /Users` — `?filter=userName eq "a@b.co"` (the only filter),
  `startIndex` (1-based), `count` (max 100).
- `POST /Users` → `201`. `userName` must be an email (else the primary
  entry of `emails`); `displayName` / `name`, `externalId`, `active` are
  kept, other attributes ignored. `409 uniqueness` if already listed.
- `GET` / `PUT` / `PATCH` / `DELETE /Users/:id`. PATCH takes `add` and
  `replace` by path or as a value object (what Okta and Entra send).

A listed user is someone who _may_ join: Supabase never links an SSO
sign-in to an existing account, so accounts aren't created here.
They become a member, with the workspace's default SSO role, the first
time they sign in through SSO. Setting `active: false` or deleting them
removes their membership immediately (never the owner's) and stops them
rejoining. While a token exists, only listed, active people can join
through SSO.

## A/B tests (P3.9)

No endpoint of their own. When a form's link has a running test, the
public page picks the arm from the `fc_vid` visitor cookie (set by the
proxy) and passes `experimentId` to `POST /api/responses/start`, which
only records it if the test is running and the form is one of its arms.

## Scheduled jobs

All guarded by `Authorization: Bearer $CRON_SECRET` (`401` without it,
`503` if the secret isn't configured). GET (Vercel Cron) or POST.

- `/api/cron/webhooks/dispatch`, `/api/cron/sheets/dispatch` — every 5
  minutes: first create any job a failed post-submit callback missed
  (last 24 hours), then claim due jobs (`FOR UPDATE SKIP LOCKED` with a
  lease, so overlapping runs never send twice) and send them.
- `/api/cron/webhooks/dispatch` also sends Meta Conversions API events
  (stage 3): queued ones, retries whose wait is over (1, 5, 30 minutes,
  2 and 12 hours) and, once a day, the owner's email while a form's
  token is expired and events wait. Rows are claimed with a lease first
  (a conditional update), so two runs never send one twice.
- `/api/cron/retention` — daily: deletes unfinished responses past
  their form's retention, completed responses past their workspace's
  retention (P3.16, logged in the audit log), purges forms deleted over
  30 days ago (including their files), prunes rate-limit rows.
- `/api/cron/health` — read-only report for an uptime monitor: retries
  overdue by more than 15 minutes (the sweeps stopped), jobs that gave
  up in the last day, uploads stuck pending. `200` when healthy, `503`
  with `problems` when not. Not scheduled in `vercel.json` — point an
  external monitor at it.

## Client address

Per-IP limits need the visitor's address, and the first
`X-Forwarded-For` entry is whatever the visitor wrote. `src/lib/http/ip.ts`
uses, in order: the header named by `CLIENT_IP_HEADER` (one your host
sets itself, e.g. `x-vercel-forwarded-for`, `cf-connecting-ip`); else the
`X-Forwarded-For` entry `TRUSTED_PROXY_HOPS` from the right (default 1);
else `X-Real-IP`; else `"unknown"`. Values that aren't an IP address are
treated as `"unknown"`.

## Exports

`GET /api/forms/:id/export.csv` — auth + workspace check. Bounded
(documented row limit in `docs/testing.md`/product copy); returns a
clear `400` with guidance if the response count exceeds the safe
synchronous bound, rather than silently truncating. Takes the
responses page's filters (`view`, `period`, `ending`, `q` + `a`,
`search`), so it holds exactly what the table shows.

`GET /api/leads/export.csv` — the workspace's leads (`?form=` for one
form's).

Completed responses: each kept calculation is a `calc:<name>` column
with the raw number (`calc:total` → `24780`), after the variables.

Choices show the label as the respondent saw it, with pipes filled
("New listings in Baner"). `?choice_ids=1` adds a "(choice ids)" column
after each choice question with the fixed option ids, joined by "; "
(P1 spec 14).

Both accept `?format=xlsx` for the same table as an Excel workbook
(`application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`).
CSV downloads start with a UTF-8 byte-order mark so Excel reads
non-ASCII text correctly.

## Builder autosave (session-authenticated routes)

Plain requests, not server actions: Next.js runs a page's actions one at
a time, so a save could wait behind other calls, and a stuck one couldn't
be timed out and retried (QA FC17-B01, B02). Both refuse a missing or
foreign `Origin` (403) and a signed-out caller (401).

- `POST /api/forms/:id/draft` `{ draftVersionId, revision, schema }` →
  200 with `{ ok: true, revision, planWarning }`, or `{ ok: false, code:
"stale" | "invalid" | "unknown", message }`. A stale reply carries
  `current: { revision, schema }`, so the builder can recognise its own
  earlier save whose reply was lost. Row-level security decides who may
  write the draft (editors and up). The builder gives up after 20 s and
  retries.
- `POST /api/forms/:id/builder-event` `{ eventType: "question_added" |
"form_previewed", questionType? }` → 204. Analytics only.

## Records view and import (server actions)

No new HTTP routes. Server actions, each authenticating and checking the
workspace role and permission first:

- `setReviewStatusAction`, `setAssigneeAction`, `addCommentAction` —
  editors and up with `view_responses`, for a response of that form in
  their workspace.
- `replayAttemptAction` — also needs `manage_integrations`; failed or
  given-up webhook and Sheets attempts only.
- `importFormAction` — editors and up; 20 imports an hour per person.
- `dismissImportReportAction` — editors and up.

The uploads route (`POST /api/responses/:id/uploads/:questionId`) also
takes signature questions: `image/png` only, 512 KB at most.

## Documents and embeds (Phase 3)

- `GET /api/forms/:id/responses/:responseId/documents/:kind` — the PDF
  (`summary`, `order`, `registration`, `certificate`), for members with
  `view_responses`; 404 when the response doesn't qualify.
- `GET /embed.js` — the same SDK with no brand in it (P1 spec 3,
  white-label): elements are `data-form`, the global is `window.__forms`,
  messages are `form:*`. Served on the app and on verified custom
  domains; Share gives it for white-label workspaces.
- `GET /api/embed/sdk.js` — the embed SDK (public, cached an hour).
  Also served on verified custom domains (P1 spec 6), so a form there
  is embedded from that domain alone. Element attributes: `data-mode`,
  `data-trigger`, `data-label`, `data-color`, `data-theme`, and (P1
  spec 6) `data-source`, `data-height` (an inline form's fixed height
  in pixels), `data-hidden` (a JSON object of hidden-field values) and
  `data-page-details="1"` (this page's `page_url`, `page_title` and
  `utm_*` values). Hidden values go on the form's link; the form keeps
  the hidden fields it declares.
- `POST /api/embed/events` — `{ slug, event: "impression" | "open" |
"submit", mode, trigger, pageview, source?, device? }` as a text body;
  always 204; deduped per page view. `source` (e.g. `wordpress`) is
  stored as `metadata.embed_source`, `device` (`computer`, `phone`) as
  `metadata.device`, and an exit trigger as `metadata.embed_trigger`.
  "submit" is stored as `embed_submitted`. Also served on custom
  domains.
- `GET /api/embed/config/{slug}` (P3 spec 52) — `{ status: "live" |
"closed" | "scheduled" | "missing", exit }`: the form's exit-intent
  settings merged over the defaults, or `exit: null` when the plan is
  below Starter. Public, CORS `*`, cached 60 s at the edge
  (`stale-while-revalidate=600`). Also served on custom domains.
- Exit intent in the script: `data-trigger="exit"` with optional
  `data-exit-mobile`, `data-exit-time`, `data-min-time`,
  `data-min-scroll`, `data-cap`, `data-consent`, `data-pages`,
  `data-exclude` (comma-separated patterns) and `data-launcher="off"`.
  `window.Haikuform.consent(true)` and `.resetExitCap(slug)`. An
  embedded form posts `haikuform:submitted` (and `form:submitted`) to
  its page after a response.
- `GET /api/oembed?url=…&maxwidth=…&maxheight=…&source=…` (P1 spec 6) —
  oEmbed for a form link (`https://<app>/f/<slug>`, or
  `https://<verified custom domain>/<slug>`): `{ version: "1.0", type:
"rich", title, width, height, html, provider_name, provider_url,
cache_age }`, where `html` is the inline embed snippet from the link's
  own host. Closed, scheduled and archived forms still embed; a form
  that doesn't exist or was never published is 404; `format` other than
  `json` is 501. 120 a client address per 10 minutes.
- `/f/<slug>?embed=1&preview=1` — a look-only preview (the WordPress
  block editor): counts no view and sends no step analytics.
- `GET|POST /api/cron/digests` — daily digests (CRON_SECRET).

## Phase 4

- `GET /api/forms/:id/crosstab.csv?x=&y=` — the cross-tab of two
  questions, with the responses page's filters (`period`, `ending`,
  `q` + `a`, `search`, `source`); needs `export_responses`.
- `source` is accepted by `export.csv` too.
- Confidential forms: `export.csv`, `crosstab.csv` and the public API's
  response endpoints answer 403 (`confidential`).
- Server action `proposeFormEditAction` (Edit with AI) and the variant /
  confidential settings actions in Settings.

## Phase 5

- `GET /api/bookings/slots?response=&question=&from=&days=` — free start
  times for a booking question of an unfinished response (public, rate
  limited).
- `POST /api/bookings/manage` — `{ token, action: "slots" | "cancel" |
"reschedule", from?, start? }` from the attendee's link.
- `GET /api/connectors/:provider/authorize?returnTo=` → provider;
  `GET /api/connectors/oauth/callback` ← provider.
- `GET|POST /api/cron/connectors` — connector jobs, reminders, calendar
  sync (CRON_SECRET).
- Page `/booking/:token` — the attendee's booking.

## P2 spec 1: integration hub

- No new route handlers. `GET|POST /api/cron/connectors` also resumes
  links whose plan came back, emails owners and admins about broken
  connections once a day, and deletes deliveries over 90 days old.
- Server actions (form → Integrations → Apps; editors with "Manage
  integrations"): `connectWithKeyAction` (checks the pasted key with
  the app, then saves it encrypted; 10 tries in 10 minutes),
  `sendTestAction` (the newest response, now; 20 in 10 minutes),
  `retryDeliveriesAction` (one, or every failed one of a link),
  `resumeLinkAction`, `setLinkEnabledAction`, and
  `requestIntegrationAction` (any member; 5 an hour).
  `saveConnectorLinkAction` takes `sendEdits`.

## P2 specs 2, 3 and 11: email marketing, chat alerts, sheets

- **Email marketing (spec 2):** no new routes. Brevo, ActiveCampaign
  and MailerLite connect with `connectWithKeyAction`; links save through
  `saveConnectorLinkAction`. `/subscribed` is the page Brevo's double
  opt-in sends people to after confirming.
- **Teams and Discord (spec 3):** `saveChatAlertAction(formId,
endpointId | null, input)` (editors with "Manage integrations"):
  checks the link's host, the chosen questions and the 10-per-form cap,
  then stores the link encrypted. Test sends, pausing and removing use
  the webhook actions Slack uses. Deliveries go through the webhook
  cron.
- **Choices from a sheet (spec 11):** server actions in
  `integrations/source-actions.ts` (Pro and up, "Manage integrations"):
  pickers (`sourceConnectionsAction`, `sheetTabsAction` from a pasted
  link, `airtablePickAction`, `sourceColumnsAction`), and
  `saveChoiceSourceAction` (saves and reads the sheet at once),
  `refreshChoiceSourceAction`, `removeChoiceSourceAction`. The
  connectors cron refreshes due sources and returns `choices`.
- **Prefill from a sheet (spec 11):** `getPrefillAction`,
  `savePrefillAction` (refuses personal answers without a signed key),
  `removePrefillAction`, `testPrefillAction`, `signedLinkAction`,
  `signedLinksCsvAction` (audited as an export) and
  `revealPrefillSecretAction` (audited).

`POST /api/responses/prefill` — public; also served on custom domains.

- Body: `{ formId, pf?, params?, hidden? }`. Answers
  `{ status: "filled" | "no_match" | "unavailable" | "off", answers,
locked, token?, stop? }`. Never an error: anything wrong (no source,
  no plan, a bad signature, a slow sheet, over the limit) is `off` or
  `unavailable` with no answers.
- 30 a minute per form and address, 600 a minute per form. The lookup
  gives up after 3 seconds.
- **Signed links.** `pf` is `base64url(key) + "." +
base64url(HMAC-SHA256(secret, formId + ":" + key))`, the key trimmed,
  the secret the form's link secret (Settings → Prefill from a sheet →
  "Link secret for integrations"). Only signed keys fill personal
  answers.
- `token` holds the locked answers (signed, 24 hours, this form only).
  `POST /api/responses/:id/complete` takes it as `prefillToken` and
  puts those answers back over the ones sent.

## Phase 6

- No new route handlers. `GET /api/connectors/:provider/authorize` also
  takes `airtable`, `salesforce`, `notion`, `mailchimp`, `zoho_crm` and
  `pipedrive` (workspace connections: admins, or members with "Manage
  integrations").
- Server actions on Integrations (`connector-actions.ts`):
  `connectorChoicesAction` (bases, tables, databases, audiences),
  `connectorFieldsAction` (destination fields, with unsupported ones),
  `saveConnectorLinkAction`, `deleteConnectorLinkAction`,
  `disconnectAppAction`.
- `GET|POST /api/cron/connectors` also queues syncs a killed request
  missed (`recovered` in its reply).

## Phase 7 (payments and Razorpay)

Public, with the respondent's response id; rate limited:

- `POST /api/payments/quote` — `{ responseId, coupon? }` → `{ quote,
status, couponError? }`: subtotal, discount, total, currency, lines.
  Checking a coupon doesn't use it.
- `POST /api/payments/start` — `{ responseId, coupon? }` → `{ kind:
"razorpay", keyId, orderId, amount, … }` (open Checkout), `{ kind:
"redirect", url }` (Stripe), or `{ kind: "paid" }`. 422 with a message
  for a bad coupon or nothing payable; 404 for an unknown response.
- `POST /api/payments/razorpay/verify` — `{ responseId, orderId,
paymentId, signature }` from Checkout → `{ status: "paid" | "pending" |
"failed" }`; 400 when the signature or the payment doesn't check out.

Webhooks:

- `POST /api/payments/razorpay/:workspaceId` — Razorpay events, accepted
  only with a valid `X-Razorpay-Signature` (the workspace's webhook
  secret): `payment.captured`, `order.paid`, `payment.failed`,
  `refund.processed`.
- `POST /api/payments/stripe/:workspaceId` also records `charge.refunded`.

Server actions: `saveCouponAction`, `deleteCouponAction` (Integrations),
`connectRazorpayAction` (Settings → Connections).

## Meta Conversions API (Formflow features, stage 3)

Server actions on the Integrations page's Meta card
(`integrations/meta-actions.ts`), each after `manage_integrations` and
the `meta_capi` plan check: save settings (pixel id and the Setup and
Privacy tabs), save or remove the token, send a test event, retry a
failed event, copy another form's settings. No new routes.

What goes to Meta, from the server:

```
POST {META_GRAPH_BASE}/{META_GRAPH_VERSION}/{pixel_id}/events
{ "data": [ { "event_name": "Lead", "event_time": <submit, unix s>,
    "event_id": "lead_<responseId>", "action_source": "website",
    "event_source_url": "https://…/f/<slug>",
    "user_data": { "em": [sha256], "ph": [sha256], "client_ip_address",
      "client_user_agent", "fbp", "fbc" },
    "custom_data": { "value", "currency" } } ],   // Purchase only
  "test_event_code": "…",                           // test button only
  "access_token": "<decrypted token>" }
```

Up to 100 events a request, per pixel. Meta's answer: 2xx → sent (its
`fbtrace_id` kept); error 190 → the form's token is marked expired and
every waiting event is held until a new one is saved (then those under
7 days go, older ones fail "too old"); 429 or 5xx or no answer in 10
seconds → tried again; any other 4xx → failed with Meta's message, not
tried again. Purchase (`pay_<responseId>`) is queued when the payment
provider confirms the payment (`confirmAttemptPaid`), never from the
browser. The token is never logged, returned or stored in the log.

## Custom code and HTML blocks (P2 spec 7)

- `GET /b/<versionId>/<blockId>`: a published HTML block's page, on the
  app and on the workspace's custom domains (and only there, when the
  request came in on one). 404 unless the version went live, the form
  isn't deleted, paused or switched off by staff, and the workspace has
  the `custom_code` entitlement and switch; also 404 when the browser
  opens it as a page of its own (`Sec-Fetch-Dest: document`). Headers:
  `Content-Security-Policy: sandbox allow-scripts allow-popups
allow-forms; …; frame-ancestors 'self' <embed sites>` (any site when
  the form has none), `Referrer-Policy: no-referrer`, `Cache-Control:
public, max-age=60`, `Vary: Sec-Fetch-Dest`.
- `GET /b/draft/<formId>/<blockId>?e=<expiry>&t=<signature>`: the
  builder's view of the saved draft's block, with the query from the
  `htmlBlockPreviewAction` server action (editors; 15 minutes). Framed
  by this site only; never cached.
- Messages between a block and the form (`postMessage`):
  `{ type: "hk:height", value }` and, in the builder, `{ type: "hk:log",
level, text }` from the block; `{ type: "hk:answers", values }` to it
  (only the answers it lists, as text).
- Server actions: `saveFormCustomCodeAction` (Form Settings → Custom
  code; publish permission), `saveWorkspaceCustomCodeAction` (Settings →
  Custom code; owners and admins); staff `setFormCustomCodeAction`
  (step-up code) and `reviewCodeFlagAction`.

## Shareable results reports (P2 spec 9)

- `GET /r/<slug>`: the report page. Notices for a link turned off,
  ended or paused (plan); the password or email-code gate when locked.
  `X-Robots-Tag: noindex`, `Referrer-Policy: no-referrer`, no-store.
- `GET /api/r/<slug>/data?f_<questionId>=<value>`: the aggregates as
  JSON (cards, totals, stats, when computed), only filters the owner
  allowed. Needs the access cookie for locked reports. 120 a minute per
  address. Never response ids or personal answers.
- `GET /api/r/<slug>/pdf`: the report as a PDF attachment, when the
  owner allowed downloads; 20 an hour per report.
- Server actions: `unlockReportAction`, `sendReportCodeAction`,
  `checkReportCodeAction` (viewers); `createReportAction`,
  `saveReportAction`, `shareReportAction`, `setReportLinkAction`,
  `newReportLinkAction`, `deleteReportAction` (members who may see
  responses, Pro and up except turning a link off and deleting).

## Audit log and workspace security (P2 spec 13)

- `GET /settings/audit/export.csv?person=&action=&from=&to=&q=`: the
  audit entries the filters select, newest first, up to 10,000, as CSV
  (owners and admins, plans with the audit log). Recorded as
  `audit.exported`.
- `GET /auth/session-ended`: signs this browser out and goes to the
  login page with a notice; where the workspace guard sends a session
  its workspace has ended.
- Server actions (owners and admins, Business and up):
  `setRequireMfaAction`, `setSessionDaysAction`, `endAllSessionsAction`,
  `setInviteDomainsAction`. Staff: `openResponsesAction`.

## Test or staging mode (P3 spec 55)

- Restrict by country (P3 spec 54): a form page for a visitor the form
  keeps out is a 403 HTML page (no form content, `no-store`). `POST
/api/responses/start`, `PATCH /api/responses/{id}/answers`, uploads
  and `POST /api/responses/{id}/complete` answer 403
  `{"error":{"code":"country_blocked","message":…}}`. With "Also check
  phone numbers", submit answers 422 with `reason: "country"` and the
  phone message on the question.
- `GET /api/forms/{id}/country-blocks.csv` (signed in): the form's
  blocked visits of the last 30 days.
- `GET /t/<token>`: the form through a test link (app host and custom
  domains). An expired, revoked or unknown token shows "This test link
  has expired". `noindex`, `no-referrer`, no-store.
- `POST /api/responses/start` takes `testToken`: a working link's token
  makes the response a test (the server decides; `is_test` in a body is
  ignored). A bad token: 410 `test_link_expired`. 20 starts a minute per
  link and 200 a day per form: 429.
- Webhooks for a test response (only when the link sends them, and only
  to webhook, Zapier, Make and n8n endpoints) carry `"test": true` and
  the header `X-Haikuform-Test: 1`.
- The public API (`/api/v1/forms/{id}/responses`,
  `/api/v1/responses/{id}`) never returns test responses.
- `POST /api/payments/start` may answer `{ "kind": "simulated", amount,
currency }` for a test response when the workspace has no test keys;
  `POST /api/payments/simulate { responseId, coupon?, outcome:
"paid" | "failed" }` then records it (test responses only).
- The Responses export takes `kind=test|all`; with tests included it
  adds an "Is test" column.
- Server actions: `createTestLinkAction`, `revokeTestLinkAction`,
  `testDraftAction` (owners and editors), `clearTestResponsesAction`
  (editors), `connectTestKeysAction` (owners and admins).

## Quiz timer (P3 spec 49)

- `POST /api/responses/{id}/timer` (the response's write cookie), body
  one of:
  - `{ "action": "start", "tab", "extra"?: boolean, "link"?: token }`:
    starts the attempt (or returns the running one). Answers the
    attempt: `{ outcome: "started" | "running" | "elsewhere" |
"submitted", server_now, started_at, deadline, question, factor,
extra, timed_out, grace_ms }` (times in epoch ms), or
    `{ outcome: "untimed" }` when the form isn't timed. A used,
    revoked or unknown extra-time link: 409 `link_used`. A second
    attempt that duplicate blocking refuses: 409 `duplicate_response`.
    Starting is limited to 5 an hour per browser and 200 an hour per IP
    for each form (429).
  - `{ "action": "enter", "tab", "questionId", "timedOut"?: boolean }`:
    a question was shown (starts its own clock).
  - `{ "action": "claim", "tab" }`: Continue here.
- `PATCH /api/responses/{id}/answers` on a timed quiz takes the
  `X-Quiz-Tab` header. 409 `quiz_time_over` after the time and grace,
  409 `question_time_over` (with `question_id`) after a question's own
  time, 409 `quiz_moved` from a window that no longer holds the attempt.
- `POST /api/responses/{id}/complete` takes `timeUp: true` when the
  browser submits at zero; required answers left blank are then allowed.
- `GET|POST /api/cron/quiz` (cron secret): submits attempts past their
  deadline and grace. Answers `{ due, submitted, failed }`.
- Webhook, Zapier, Make and n8n payloads of a timed response carry
  `quiz: { time_taken_seconds, timed_out, timed_out_questions,
extra_time }`. The CSV adds the same columns when any response was
  timed.
- Server actions: `createExtraTimeLinkAction` (returns the token once),
  `revokeExtraTimeLinkAction` (editors).

### Outcome quizzes (P3 spec 56)

- `POST /api/responses/{id}/complete` on an outcome quiz answers
  `outcome: { key, label, points, tie, alsoKeys }` next to `endingId`.
  The server scores the answers; the request can't choose the outcome
  or the ending (unknown fields are dropped). `key` is null for "No
  clear outcome".
- Webhook, Zapier, Make and n8n payloads carry
  `outcome: { key, label, points, tie }` (points by outcome key).
- `GET /api/forms/{id}/export.csv?outcome=<key|none>` filters completed
  responses by outcome; the CSV adds Outcome, Outcome key and one
  "Points: name" column per outcome. The responses page takes the same
  `?outcome=`.
- App mapping sources: `meta:outcome`, `meta:outcome_key`,
  `meta:outcome_points:<key>`. Email-marketing apps take
  `tagWithOutcome` (the key becomes a tag).
- Email merge tags: `{{outcome}}`, `{{outcome.description}}`,
  `{{outcome.points.<key>}}`.
- Server action: `recalculateOutcomesAction(formId)` (editors, once an
  hour per form; `rate limited` message otherwise).

## Conventions

- Every mutating endpoint requires auth _except_ the public runtime
  trio (`start`/`answers`/`complete`) and `uploads`, which are instead
  protected by rate limiting + response-id possession (the id itself
  is an unguessable UUID, never enumerable) + form publication-state
  checks.
- Pagination: cursor-based (`?cursor=...&limit=...`), default/max
  limits enforced server-side, never a client-suppliable unbounded
  limit.
- IDs in URLs are opaque UUIDs; nothing sequential/enumerable is
  exposed for tenant-scoped resources.

## Dependent dropdowns (P3 spec 57)

- `GET /api/f/{formId}/choices/{questionId}?version={versionId|draft}&parent={value}…`
  — one level's choices under the values above it, in order:
  `{ choices: [{value, label}], truncated }` (at most 5,000). A version
  id must be a published or archived version (edge-cached: a day for
  Places, 60 seconds for lists); `draft` is for the form's members
  (not cached). 400 for a bad query, 404 for an unknown form, version,
  question or wrong number of parents, 429 past 120 calls a minute per
  IP and form.
- `POST /api/lists/save` (signed in, editors) — multipart: `id?`,
  `name`, `levels` (JSON array), `format` (`paste` or `csv`), and `text`
  or `file` (5 MB). Parsed on the server; returns
  `{ ok, id, items, problems, skipped }` or `{ ok: false, message }`
  (400, 403, 413, 429 after 30 saves an hour).
- `/api/cron/places` (GET or POST, cron secret) — reloads GeoNames.
- Submitting: a level not under its parent gets 422 with
  `errors: [{ questionId, message: "That city isn't in Maharashtra. Pick it again." }]`.
- Webhooks and the API send a level's answer as `{value, label}`, plus
  `not_listed: true` for typed text.

## Documents from templates (P3 spec 29)

- `POST /api/forms/{id}/document-templates` (multipart: `id?`, `name`,
  `kind`, `html`, `page`, `settings` as JSON, `file` for a Word file):
  editors; 400 with `problems` for unknown tags. `DELETE …?template=`.
- `POST /api/forms/{id}/document-templates/keys` `{questionId, key}`:
  renames a tag key and updates the form's templates.
- `POST /api/forms/{id}/document-templates/preview` `{templateId?, html?,
page?, settings?, responseId?, format}`: the PDF (or DOCX), nothing
  stored; 20 a minute per member; `x-document-pages`.
- `POST /api/documents/make` `{formId, responseId, templateId}`: "Make
  again"; 10 a minute per member.
- `GET /api/documents/{id}?t=`: for the ending page; `{status:
"preparing" | "ready" | "unavailable", fileName?, size?, url?}`.
- `GET /api/documents/{id}/file[?t=]`: 303 to a 60-second signed link,
  for the ending page's token (24 h) or a member who may see responses.
- `POST /api/documents/run` (CRON_SECRET) `{responseId?, documentId?}`:
  makes due documents; the function that carries Chromium on Vercel.
- The submit reply adds `documents: [{id, token, buttonText, format,
emailed}]` for templates the respondent may download.

## Fillable PDFs (P3 spec 30)

- `POST /api/forms/{id}/pdf-templates` (multipart: `file`, `id?` for a
  new version): editors, Pro and up, 10 an hour per member; reads the
  fields and returns `{id, version, fields, noFields, added, removed}`
  or the refusal (locked, XFA, too many pages or fields).
- `PATCH /api/forms/{id}/pdf-templates/{pdf}` `{name, drawn, links,
settings}` saves; `DELETE` deletes it (documents already made stay).
- `GET /api/forms/{id}/pdf-templates/{pdf}/source`: the original file,
  for the mapper; members only.
- `POST /api/forms/{id}/pdf-templates/{pdf}/preview` `{drawn?, links?,
responseId?}`: the filled PDF, nothing stored; 20 a minute per
  member; `x-preview-with` and `x-fill-log` (URI-encoded).
- `POST /api/forms/{id}/pdf-templates/{pdf}/make-form`: makes a form
  from the PDF; `{formId}`.
- Documents from fillable PDFs use spec 29's routes (`/api/documents/…`);
  "Make again" takes a PDF's id as `templateId`.

## Approvals (P3 spec 26)

- `PUT /api/forms/{id}/approvals` `{flow, version}`: editors, Pro and
  up; saves the flow; `{ok, version, newVersion}` or 409 when someone
  else saved first.
- `POST /api/approvals/decide` `{token, decision, comment?, share?}`:
  from the approver's link, no login; 30 a minute per link and per IP.
  `decision` is `approved`, `changes_requested` or `rejected`; the
  last two need a comment of 5 characters or more.
- `POST /api/forms/{id}/responses/{responseId}/approval`
  `{action: "decide" | "approve_all" | "cancel", decision?, comment?,
reason?}`: a member deciding their own step, or an admin overriding
  (reason of 5 characters or more).
- `POST /api/forms/{id}/approvals/bulk` `{ids}` (up to 50): approves
  the caller's pending step on each; `{ok, approved, skipped}`.
- `POST /api/cron/approvals`: pg_cron only.
- Pages: `/review/{token}` (approver) and `/a/{token}` (respondent).
- `POST /api/responses/{id}/complete` returns `approvalStatus` (the
  status page link) when the response went for approval.
- Webhook event `approval.decided`: the response payload plus
  `approval: {decisionId, step, stepName, round, status,
responseStatus, approver, comment, decidedAt}` (`status` is this
  decision, `responseStatus` the response's approval after it).

## E-signatures (P3 spec 28)

- `PUT /api/forms/{id}/signatures` `{setup}`: editors, Pro and up.
  Switched on, the setup must be complete (each problem named).
- `POST /api/forms/{id}/signatures/upload` (multipart `file`): a fixed
  PDF to sign; 20 MB, 50 pages; `{ok, ref, name, pages}`.
- `GET /api/forms/{id}/signatures/sample?kind=&ref=`: the document the
  setup places fields on (template tag fields in `x-tag-fields`).
- `POST /api/forms/{id}/responses/{responseId}/signatures`: "Send for
  signing"; `{ok, requestId}` or 429 at the month's limit.
- `POST /api/forms/{id}/signatures/{requestId}` `{action: "void",
reason} | {action: "change_email", signerId, email} | {action:
"resend", days}`: editors.
- `GET /api/forms/{id}/signatures/{requestId}/download`: a 10-minute
  link to the sealed PDF. `…/audit.csv`: the trail as CSV.
- `POST /api/sign/{token}` `{action: "sign", consent, kind, signature,
initials?, values} | {action: "decline", reason} | {action:
"send_code"} | {action: "check_code", code}`: the signer's link, no
  login; 30 a minute per link, 60 per IP.
- `GET /api/sign/{token}/document`: the PDF being signed, while it can
  be signed.
- `POST /api/sign/verify` `{sha256}`: `{found, sealedAt}`.
- `POST /api/cron/signatures`: pg_cron only.
- Pages: `/s/{token}` (signer) and `/verify`.
- `POST /api/responses/{id}/complete` returns `signing` (the signing
  link) when the respondent signs on the ending page.
- Webhook event `signature.updated`: the response payload plus
  `signature: {requestId, title, status, sealedSha256, completedAt,
signers[{position, name, status, signedAt}]}`.

## Automations (P3 spec 27)

Editors of the form only, on Starter and up; otherwise 403 with a
plain message.

- `POST /api/forms/{id}/automations`: a new automation, off and empty
  ("Automation N"). 400 past the plan's per-form limit.
- `PUT /api/forms/{id}/automations/{automation}`
  `{name?, trigger?, definition?, enabled?}`: saves. Returns
  `{ok, version, enabled, problems}`; turning on with problems is 400
  `{ok: false, message: "Fix these before turning it on.", problems}`.
- `PATCH /api/forms/{id}/automations/{automation}` `{action: "on" |
"off" | "resume"}`.
- `DELETE /api/forms/{id}/automations/{automation}`.
- `POST /api/forms/{id}/automations/{automation}/test`
  `{responseId, callApps}`: a test run; returns `{ok, status, error,
steps, payloads}`. 10 a minute per member.
- `POST /api/forms/{id}/automations/{automation}/retry`
  `{runId, stepId}` or `{all: true}`: returns `{retried}`. 5 a minute.
- `POST /api/cron/automations` (CRON_SECRET): schedules, over-limit
  release, missed runs, partial responses, due steps, digests.

## Respondent portals (P3 spec 31)

Under the portal's own address so its cookie covers them
(`/portal/{slug}/…`, or `/portal/…` on a custom domain). POSTs need
an Origin of the same host (else 403). No Haikuform account; the
portal session cookie `hf_portal`.

- `POST …/code` `{email}`: always `{ok: true, message: "If we have
anything from you, a 6-digit code is on its way to {email}."}`
  unless rate limited (429 "Too many codes asked for. Try again in 15
  minutes.").
- `POST …/verify` `{email, code, keep}`: `{ok: true}` and the cookie,
  or 400 with "That code isn't right. N tries left." / "Too many wrong
  codes. Ask for a new one." / "That code has expired. We can send you
  a new one." 10 a minute per IP.
- `POST …/sign-out` `{everywhere?}`: ends this session or all of the
  email's sessions, and clears the cookie.
- `POST …/edit/{responseId}`: 303 to `/e/{token}` (a 15-minute edit
  link), back to the response when edits are closed; 404 when it
  isn't the session's response.
- `GET …/documents/{documentId}`, `GET …/files/{responseId}/{uploadId}`:
  the session's own document or uploaded file as an attachment; 404
  otherwise.
- `POST /api/cron/portal` (CRON_SECRET): prunes codes and sessions,
  sends and clears the plan-drop warning.

## Custom SMTP (P3 spec 39)

Settings → Email uses server actions (owners and admins, Pro and up):
Test and save, Send a test email (10 an hour per member), turn off,
Check again (DNS) and resend held emails. The password is never
returned.

- `POST /api/cron/smtp` (CRON_SECRET): sends queued emails through
  workspaces' own servers (retries, fallback, alerts), re-checks DNS
  daily, and tidies up hourly.

## Survey sends (P3 spec 40)

The Contacts page and Share → Email to a list use server actions
(editors, Starter and up). Respondent routes need no account.

- `POST /api/contacts/import` (multipart: `file` up to 10 MB and 50,000
  rows, `mapping` JSON, `permission=yes`, `name` or `listId`): parsed
  on the server; returns the report. 20 imports an hour per workspace.
- `GET /api/contacts/export.csv[?list=]` and
  `GET /api/forms/{id}/sends/{sendId}/recipients.csv`: CSVs, audited.
- `GET /i/{token}`: the respondent's form, filled in;
  `POST /api/responses/start` takes `inviteToken` and ties the
  response to the recipient (`410 form_closed` when answered or closed).
- `POST /api/surveys/unsubscribe?t=`: one-click (RFC 8058) and the
  `/u/{token}` page's button. `GET /api/surveys/open?t=`: the open
  pixel.
- `POST /api/cron/surveys` (CRON_SECRET): every minute. It first
  starts recurring survey waves that are due (P3 spec 42); the response
  adds `schedules: { waves, missed, paused }`. Recovery emails (P3
  spec 62) are queued and sent in the same run: `recovery: { queued,
sent, skipped, failed }`.
- `POST /api/responses/{id}/recovery` `{ email, kind: "notice" |
"tickbox" }` and `DELETE` (write-secret cookie, 30 a minute per
  response, 120 per IP): records or withdraws a respondent's consent to
  a recovery email. The server works out what they were shown from the
  form's settings and `x-vercel-ip-country`; a kind that doesn't match
  is refused (400).
- `POST /api/recovery/unsubscribe?t={signed}`: one-click opt-out
  (`List-Unsubscribe=One-Click`) for that form, or `scope=all` from
  the `/u/f/{token}` page for every form of the workspace.
- Webhook and integration payloads carry `recovered: true` for a
  response a recovery email brought back.
- `/api/email/events` also applies `email.opened`, and bounces and
  complaints of survey emails, to their recipients.

## The first question inside an email (P3 spec 41)

- `GET /i/{token}?a={index}` and `GET /f/{slug}?a={index}`: the form
  with that answer chosen and question 2 on screen. Opening the link
  saves nothing (link scanners open every link).
- `POST /api/surveys/inmail` `{ token, value, seed? }`: sent by the
  page once it's visible. Saves the answer on the recipient's one
  response (made if needed, with the write-secret cookie), marks the
  recipient Started with `inmail_answer`, and returns `responseId`,
  `formVersionId`, `revision`, `answers` and `nextQuestionId`. `409
already_complete` once they've submitted, `410 form_closed` (closed,
  unknown link, or the send doesn't put the question in the email),
  `422 choose_again` (no such option now). 20 a minute per link, 60
  per address. Allowed on custom domains.
- A copied-HTML tap (no token) starts a normal response through
  `POST /api/responses/start` and saves the answer like any other.

## Co-editing in the builder (P3 spec 50)

- `POST /api/forms/{id}/coedit` (same origin, editors). `{ action:
"join", sessionId }` returns `mode` (edit or view), `message`,
  `coEditing`, `me`, `locks` and a 60-second channel `token` (null
  without `SUPABASE_JWT_SECRET`). `heartbeat` renews the seat and
  returns a fresh token; `leave`; `lock` with `target` and `op` take,
  renew, release, ask, handover or keep.
- `POST /api/forms/{id}/draft/commands` `{ draftVersionId,
baseRevision, sessionId, commands }` (up to 600): merged onto the
  stored draft. `200 { revision, schema? }` (`schema` when others'
  changes were merged in); `409 { code: "held", target, holder,
deleting, revision, schema }` when someone else holds a part. Other
  refusals are `200 { ok: false, code }` with `no_seat`, `invalid`,
  `rate_limited` (over 10 a second), `forbidden` or `not_found`.
- Server actions (`coedit-actions.ts`): history list, read, name,
  delete and restore (audited as `form_history.restored` /
  `form_history.deleted`); comments list, add, resolve, delete; the
  mentions bell.
- `/forms/{id}/comments?target=&mention=`: one part's comments on a
  phone, where mention emails link.
- Review fixes: the channel token now lasts 30 seconds. The 409 from
  `draft/commands` also carries `targets` (every part to keep the
  server's version of; `*` after a restore) and `conflict` (true when
  someone else changed those parts after `baseRevision`). A `set`
  command may carry `after` (where a new or moved logic rule goes);
  rules are sent as `rule:{id}` / `logic:{id}`. Join the listen-only
  `form-server:{id}` channel for draft, lock, ask and restore events.

## Lead enrichment (P3 spec 59)

- Server actions:
  - `saveEnrichmentSettingsAction(formId, settings)`: editor plus
    publish. Turning it on needs the `lead_enrichment` plan feature, an
    email question, and a connected key when a provider is chosen.
    Audited as `enrichment.settings_changed`.
  - `connectEnrichmentKeyAction(formId, provider, key)`: editor plus
    publish, and admin or `manage_integrations`. Tries one lookup of
    haikuform.com and stores the key encrypted; only the last four
    characters come back. 10 tries per 10 minutes. Audited as
    `enrichment.key_connected`.
  - `removeEnrichmentKeyAction(formId, provider)`: audited as
    `enrichment.key_removed`.
  - `lookUpAgainAction(formId, responseId)`: editor plus
    `view_responses`, 10 an hour per member. Skips the cache and counts
    as a lookup. Audited as `enrichment.looked_up_again`.
- Webhooks:
  - `response.completed` payloads carry
    `enrichment: { status, domain, source, company: { name, size,
industry, location, linkedin, website } | null }` once enrichment
    has finished.
  - New event `response.enriched` ("Company details"): sent when the
    company arrives after the response was already delivered. It goes
    to endpoints that receive `response.completed` or chose it, with the
    same payload plus `enrichment`.
- Mappings: integrations and HubSpot accept the sources `company:name`,
  `company:size`, `company:industry`, `company:location`,
  `company:linkedin` and `company:website`.
- `GET /api/forms/{id}/export.csv`:
  - adds `company_name`, `company_size`, `company_industry`,
    `company_location`, `company_linkedin`, `company_website` and
    `enrichment_source` once any response has been enriched
  - `?size=` and `?industry=` filter by the company
- `POST /api/cron/connectors` also runs enrichment jobs left pending
  (25 at a time) and the daily "needs attention" email for refused
  keys. The response adds `enrichment` and `enrichmentAlerts`.

## Gamification (P3 spec 58)

- `POST /api/responses/{id}/complete` also takes `rewardAgeOk`
  (boolean, when the game asks for 18+) and returns `game {points,
badges}` when the form has points or badges, and `reward` when it
  has a live game: `{status: "played", playId, kind, slices, index,
label, noPrize, code, test, emailed, termsHref}`, `{status:
"already_played", message}` or `{status: "try_later", message,
retry: {responseId, ageOk}}` (the ending's "Try again" sends `retry`
  to `/reward`). Points and games only while the workspace's plan
  has them; a play already made always comes back.
- `POST /api/responses/{id}/reward` `{ageOk?}`: the response's play
  (the same one on every call), or a play now after "try later". Only
  the browser that started the response.
- `GET /api/forms/{id}/reward-plays.csv?prize=`: the plays (When,
  Email for members who may see responses, Prize, Code), tests left
  out; members who may export responses.
- `/f/{slug}/prize-terms`: the generated terms page.
- Webhooks add `reward {prize, code, play_id}` and `game {points,
badges}` when the response has them.

## Importers (P3 spec 60)

- Server actions in `src/app/(dashboard)/imports/actions.ts` (editors
  only): `listSourceFormsAction` (token → up to 200 forms; 30 an hour
  per member), `startImportAction` (up to 20 forms, past responses on
  Starter and up, keep syncing on Pro and up; 10 imports an hour per
  workspace; audit `import.started`), `importLinkAction` (Google or
  Microsoft public link), `resumeImportAction` (a new token for a
  paused or failed import; `import.resumed`), `undoImportAction`
  (within 7 days; `import.undone`), `stopSyncAction`
  (`import.sync_stopped`).
- `GET|POST /api/cron/imports` (CRON_SECRET): runs queued imports and
  due syncs for up to 250 s and wipes expired tokens;
  `{steps, synced, wiped}`.
- `GET /api/imports/{id}/review.csv`: the review list as CSV (members
  of the import's workspace).

## AI chat-agent forms (P3 spec 51)

- `POST /api/responses/{id}/chat`, with the response's write-secret
  cookie. Body by `action`:
  - `start`: makes the chat for this response (answers it already has
    are kept). `{ sessionId, token, view }`; `409 unavailable` when the
    form, plan or credits don't allow a chat (the page then shows the
    classic form), `409 exists` when it already has one. 20 an hour per
    address per form.
  - `message` `{ sessionId, token, text }` (1 to 1,000 characters): one
    agent reply, 1 credit. `409 busy` while a turn runs (one a second
    per chat), `409 classic` once it moved to the classic form.
  - `answer` `{ sessionId, token, questionId, value }`: a tapped chip, a
    card's answer or an Edit from the review card. No credit.
  - `classic`, `resume` `{ answers }`, `read`.
    Every success returns `{ view }`: messages, phase, the current
    question with its chips, the review summary, progress, answers, path
    and the response's revision after the chat saved its answers.
- Submitting uses `POST /api/responses/{id}/complete` as before.
- Exports add `form_style`, `chat_credits` and
  `chat_switched_to_classic`; `response.completed` webhooks add the
  same keys on responses that began as a chat.
- Review fixes: `start` also answers `409 unavailable` for a preview,
  test-link, email-tap, personal survey link or timed-quiz response
  (decided on the server, whatever the page did). A `message` whose
  chat was switched to the classic form while the agent replied answers
  `409 classic` and saves nothing. On a form set to chat style (or with
  any chat), exports always have the three columns and every webhook
  carries `form_style` (`chat` or `classic`), `chat_credits` (0 for
  classic) and `chat_switched_to_classic`.

## Encrypted forms (P3 spec 38)

- `POST /api/responses/{id}/complete` takes `encryption: { envelope,
answered }`. A plain value for an encrypted question is `422`
  `{ error: "This answer must be encrypted.", question_id }`; an old
  key version is `409` (reload the form).
- `PATCH /api/responses/{id}/answers` drops answers to encrypted
  questions.
- Uploads for encrypted questions are ciphertext up to 25 MB, stored
  as `application/octet-stream` and not scanned.
- Webhooks: encrypted answers are `{ "encrypted": true }` and the
  payload carries `encrypted_payload` (the envelope).
- Server actions in `forms/[id]/(sections)/encryption-actions.ts`: key
  set up, change passphrase or restore, reset, turn on, settings,
  share, remove, rotate, keyring, decrypted-export rows (10,000 max)
  and asking a teammate to set up a key. Each is audited.
- Review fixes: the decrypted export needs "See responses" and "Export
  responses"; the keyring returns no form keys without "See
  responses"; rotating needs a publisher. Saving duplicate blocking, a
  confirmation recipient, a portal sign-in email or a payment amount,
  and publishing, are refused when they would stop encrypting a
  question the form encrypts.

## Marketing website

The website's pages are static files (`public/site`, built by
`npm run site:build`); the proxy serves them at clean addresses.

- `POST /api/newsletter`, `/api/contact`, `/api/support`,
  `/api/report-abuse`, `/api/feature-request`: the website's forms.
  Ordinary form posts (`application/x-www-form-urlencoded`), answered
  with a 303 to `/sent/newsletter|message|report|idea`, `/sent/error`
  (a missing or bad field, another site's Origin) or `/sent/busy` (more
  than 5 posts an hour from one address to one form). A filled-in
  `company_website` field is a bot: success page, nothing saved.
- `GET /templates/<slug>/use?src=hero|endcard|sticky|cta`: "Use this
  template". No session: 303 to `/signup?next=/forms/from-template/<slug>`.
  Session: 303 there.
- `GET /forms/from-template/<slug>?src=…` (signed in; session and
  two-factor checked by the proxy): copies the template into the current
  workspace and opens the builder. From another site (`Sec-Fetch-Site:
cross-site` or `same-site`): 303 to the template's page instead.
