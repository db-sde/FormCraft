# Canonical Form Schema

Source: `src/domains/forms/schema/*`. This is the single typed
definition of what a form _is_, versioned so old published forms
remain interpretable forever.

## Why JSONB with a strict schema, not one row per question

A form's question list, options, logic, theme, and endings are edited
together, reordered together, and published together as one atomic
unit. Modeling every question/option/rule as its own relational row
would require multi-table transactions for every builder keystroke and
would make "this response belongs to exactly this historical
definition" harder to guarantee. Instead:

- `form_versions.schema` (JSONB) holds the _entire_ versioned
  definition, validated end-to-end by a Zod schema before it is ever
  written.
- The Zod schema is the real contract — JSONB is just the storage
  representation of something strongly typed, not a blob of arbitrary
  shape.
- Question/option/logic-rule ids are stable strings generated at
  creation and never reused, so this is not a naked "give up on
  relational integrity" move — integrity is enforced at the
  validation layer instead of via foreign keys, because the parent
  (`form_versions`) is itself immutable once published.

## Shape (v1)

```ts
FormSchemaV1 = {
  schemaVersion: 1,
  meta: { title: string, description?: string },
  theme: ThemeV1,
  endings: EndingV1[],          // at least 1, default ending required
  questions: QuestionV1[],       // stable id, type, order index
  logic: LogicRuleV1[],          // legacy single-question rules, still evaluated
  // Logic engine additions (2026-10-02), all optional, still schemaVersion 1:
  variables?: VariableV1[],      // { id, name, type: number|string|boolean|date|list, initial? }
  rules?: RuleV1[],              // { id, name?, on, when?: Condition, then: ActionV1[], disabled? }
  hiddenFields?: HiddenFieldV1[],// { name, default? } — URL values, never trusted for auth
}

QuestionV1 = {
  id: string,                    // stable, nanoid, never reused
  type: QuestionType,            // enum, see below
  order: number,
  label: string,
  description?: string,
  required: boolean,
  settings: <type-specific, discriminated on `type`>,
}

LogicRuleV1 = {
  id: string,
  questionId: string,            // must resolve to an existing question
  operator: "equals" | "not_equals" | "contains" | "gt" | "lt"
          | "is_answered" | "is_not_answered",
  value?: JSONValue,
  action: { type: "jump_to_question", questionId: string }
        | { type: "jump_to_ending", endingId: string },
}
```

`QuestionType` (Phase 1, exhaustive):
`welcome_screen`, `short_text`, `long_text`, `email`, `phone`, `url`,
`contact_info`, `number`, `single_select`, `multi_select`, `dropdown`,
`yes_no`, `date`, `rating`, `opinion_scale`, `file_upload`, `statement`.

`contact_info` is lead capture: one question holding several contact
details, which respondents are asked one per screen (name, then email,
then phone…) while the answer stays a single record. Settings: `fields` (subset of `name`, `email`, `phone`,
`company`, at least one) and `requiredFields` (must be a subset of
`fields`). Its answer is an object `{ name?, email?, phone?, company? }`
holding only the configured fields; required-ness and email/phone
formats are validated per field. Exports (CSV, Sheets) give each field
its own column. Added to v1 additively — older schemas never contain
it, so no migration of stored data is needed.
(`ending` is modeled separately via `endings[]`, not as a question
type, since a form can have multiple endings reachable by logic.)

Each type's `settings` is a discriminated-union member validated
independently (e.g. `short_text` settings: `placeholder?`, `minLength?`,
`maxLength?`; `number` settings: `min?`, `max?`, `decimals?`).
`long_text` also has `aiFollowUp?` (P3.7): ask one optional AI-written
follow-up about the answer. It adds no question to the schema — the
follow-up and its reply are stored beside the response.

### Logic engine fields

Full model and evaluation order: `docs/logic-engine.md`. In short:

- **Questions** gain `visibleIf?: Condition` (hidden = skipped and never
  required), `validations?: { id, when?, check: Condition, message }[]`
  and `weight?` (multiplies option points). **Options** gain
  `scores?: { variableId, points }[]` and `correct?`. **`meta`** gains
  `timezone?` (date conditions; UTC by default).
- **Conditions** are `all` / `any` / `not` / `compare`; both sides of a
  comparison are expressions (literal, answer[.field], variable, hidden
  field, `+ - * / %`, whitelisted functions), so cross-field checks work.
  Nothing is ever evaluated as code.
- **Actions**: `jump_to_question` (forward only), `jump_to_ending`,
  `set_variable` (set/add/subtract/multiply/divide/append/remove),
  `go_to_highest` (outcome quizzes), and (P1 spec 9) `require_question`
  / `optional_question` (`questionId`) and `show_page` / `hide_page`
  (`pageId`: a page break's id; the first page has none, so it's always
  shown). These four describe a state, not a step: whatever the
  trigger, they hold while the rule's conditions are true, worked out
  again from every enabled rule, top to bottom, whenever an answer
  changes; the later rule wins. A page some rule shows starts hidden
  unless a rule can also hide it. A hidden page's questions are skipped
  (never required, never stored); a jump into it goes on to the next
  shown question. Up to 100 rules per form, 20 conditions (comparisons,
  however grouped) and 20 actions per rule, checked when the form is
  saved.
- **Triggers**: `question_answered`, `form_started`, `form_completed`.
- Variables are derived, never stored: replayed from answers on the
  server at completion, for webhooks, the response detail and the
  Summary view's Results, with the clock pinned to submission time.
- `analyzeLogic` errors block saving (`validateSemantics`); warnings are
  shown in the builder's Check tab.

### Phase 2 additions (all optional, still schemaVersion 1)

- `meta.defaultRedirect?: { url (https only), delaySeconds 0–30 = 3 }` —
  where endings without their own redirect send people (P2.9); endings
  gain `redirectDelaySeconds?` (0–30, 3 when unset). Resolved by
  `endingRedirect()` in `src/domains/forms/redirect.ts`.
- Choice settings gain `randomizeOptions?` (shuffled per response by
  its seed — presentation only, answers are option ids) and
  `optionsFrom?: { questionId, include: "selected" | "not_selected" }`
  (carry-forward, logic spec phase 8). A carried question's `options`
  are a builder-maintained copy of the source's ids and labels (never
  its points); `analyzeLogic` rejects a copy that's out of sync, a
  source that comes later or isn't a choice question. The respondent is
  offered only the filtered options; with none left the question is
  skipped; the server rejects an option they weren't offered.
- `pools?: { id, name?, questionIds (2–50), pick }[]` — ask `pick` of a
  group, chosen per response from `responses.random_seed`
  (`src/domains/logic/random.ts`); unpicked questions are skipped like
  hidden ones. A question can be in one pool; `pick` must be below the
  group's size; deleting a question shrinks or removes its pool.
  With `adaptive?: { start (1–5), levels: { [questionId]: 1–5 } }` the
  group is an adaptive assessment instead of a random draw: `pick`
  questions asked one at a time, a level up after a right answer and
  down after a wrong one (`src/domains/logic/adaptive.ts`). A question
  with no level counts as 3.

- `questions[].profileKey?` — "ask once per person" (phase 23): a
  lowercase name (`company`, `team_size`) shared by questions across the
  workspace's forms. Honoured on text, email, phone, URL, number, date,
  yes/no and contact questions; ignored on others.

### Master spec Phase 1 additions (still schemaVersion 1)

- `meta.layout?: "conversational" | "classic"` — classic pages are split
  by `page_break` items (never answered; skipped by the engine in both
  layouts).
- New types: `time` (`HH:mm`; `minTime`, `maxTime`, `stepMinutes`,
  `hourCycle`), `datetime` (`YYYY-MM-DDTHH:mm±HH:MM`; dates, time window,
  `timeZone?`), `address` (`fields`, `requiredFields`; answer object of
  parts), `ranking` (`options`, `rankCount?`; answer = option ids best
  first), `matrix` (`rows`, `columns`, `multiple`; answer = row id →
  column id or ids).
- Options gain `imageUrl?`/`imageAlt?`; single/multi choice gain
  `layout?: "list" | "pictures"` (picture choice).
- `questions[].prefillKey?` — fill from `?key=` on the link.
- `questions[].default?` (P1 spec 15) — `{ value, mode: "save" |
"suggest" }`. `value` is a valid answer in the question's shape (no
  `{{…}}` pipes), or `{ kind: "today" }` on a date (the respondent's
  date; the server's when it fills one in). Only on short/long answer,
  number, email, phone, link, date, single/multiple choice, dropdown,
  yes/no, rating, opinion scale and slider; an invalid one is refused
  on save (`invalid_default`, with `questionId`). `save`: an answer
  from the start (logic and calculations see it) and stored on submit
  when nothing is sent. `suggest`: shown with a "Default" tag; a
  required one asks to be checked once, an optional one saves nothing.
  Precedence: typed > link value > saved partial answer > default.
- `questions[].block?` — `{ id, version, instance, source }` for a copy
  of a shared question block (content locked; see DECISIONS 2026-10-30).
- `theme.customCss?` — the creator's CSS, scoped when rendered; unsafe
  input is a schema error.
- `theme.brandThemeId?` (uuid) — the brand theme this look came from, for
  the brand kit's usage counts (P1 spec 12). Picking a preset clears it;
  it never changes how the form looks.
- Logic can read parts: `answer:<id>.<field>` for contact and address
  parts, matrix rows (the chosen column(s)) and ranking options (the
  option's place, 1 = first).

### Master spec Phase 2 additions (still schemaVersion 1)

- `signature` — `allowTyped?` (default on), `consentText?`. The answer is
  the id of a PNG upload of this response for this question (checked at
  completion, like `file_upload`).
- `products` — `currency` (ISO 4217, one per form), `items[]`
  (`id`, `label`, `description?`, `imageUrl?`, `imageAlt?`, `price` in
  minor units, `maxQuantity?` default 10). The answer is
  `{ itemId: quantity }` (whole numbers ≥ 1; items not ordered are left
  out). Logic reads `answer:<id>.<itemId>` (how many). The server prices
  the order; see `response_orders`.

### Master spec Phase 4 additions (still schemaVersion 1)

- `variants?: { id, name, questions?: { [questionId]: { label?,
description?, options?: { [optionId]: label } } }, order?: string[],
layout? }[]` (at most 3) — in-form A/B variants. `order` lists every
  question once, welcome screen first, and is only allowed on forms
  without logic. Answers, ids and logic are always the original's.

### Master spec Phase 5 additions (still schemaVersion 1)

- `booking` — `bookingTypeId` (required to save), `nameQuestionId?`,
  `emailQuestionId?`. The answer is `{ start, timeZone? }`; the server
  holds the slot before completing and confirms it after. One per form.

### Roadmap v3.1 additions (2026-11-20, still schemaVersion 1)

- `themeVariants?: { id, name, theme }[]` (at most 10, ids unique and
  `^[a-z0-9][a-z0-9-]{0,39}$`) — link themes (#66). `?theme=<id>` on the
  form's link (or `data-theme` on an SDK embed) shows that look; anything
  else shows `theme`. A variant's theme is a full theme without
  `customCss` (the form's own custom CSS always applies). Stripped from
  what the respondent's browser receives.
- `media` question (#21) — settings `{ kind: "audio" | "video",
maxSeconds: 5–300 (60), consentText? }`. The answer is the id of the
  recording the browser uploaded (like `file_upload`); the server checks
  it's an upload of that response and question.
- `email` question `settings.verify?: boolean` (#8) — the address must be
  confirmed with an emailed code before the form can be submitted.
  Ignored while the site has no email service.
- `date` question settings (question types §6, 2026-12-04) gain
  `format?: "DMY" | "MDY" | "YMD"` (box order; unset follows the
  respondent's region), `separator?: "/" | "." | "-"`,
  `minRelative?: "today" | "next_week"` (wins over `minDate`),
  `maxInDays?: 1–3650` (wins over `maxDate`), `allowedDays?: 0–6[]`
  (0 = Sunday; unset is every day) and `weekStart?: "mon" | "sun"`. The
  answer is still ISO `YYYY-MM-DD`.
- `file_upload` settings `shrinkLargePhotos?: boolean` (on unless
  `false`): pictures over `maxSizeMb` are redrawn in the browser before
  uploading. The server's checks are unchanged.

### P1 features (2026-12-11, still schemaVersion 1)

- `slider` question (P1 spec 4) — settings `{ min (0), max (100), step
(1), prefix? (≤6), suffix? (≤12), format: { kind: "plain" | "currency",
currency?: "INR" | "USD", decimals: 0 | 1 | 2 }, leftLabel? (≤30),
rightLabel? (≤30), showValue (true), start?: number | null, typeable
(false), topIsOrMore (false), prefillCounts?: boolean, mode?: "single" }`.
  `max > min`, and `step` divides the range into whole steps, at most
  1,000. `start` (older forms) is read as a `suggest` default (below)
  and dropped when the form is parsed. The answer is a number
  `min + k × step`; the server refuses anything else. An untouched slider
  has no answer, even with a suggested default (required means moved). A link
  value (`prefillKey`) only places the handle unless `prefillCounts`.
  `mode` is kept for a two-handle range slider later.
- `media` on a question (any type, welcome screen and statement included)
  and on an ending (P1 spec 2) — one of:
  - `{ kind: "image", url, alt?, layout }`
  - `{ kind: "gif", url, posterUrl?, alt?, layout }` (`posterUrl` is the
    first frame as a PNG, shown when the device asks for reduced motion)
  - `{ kind: "video_link", provider: "youtube" | "vimeo" | "loom",
videoId, hash? (Vimeo unlisted), startSeconds?, aspect: "16:9" | "9:16"
| "4:3", title?, durationSeconds?, play: "tap" | "autoplay_muted",
holdUntilEnded (YouTube and Vimeo only), transcript?, layout }`

  `layout` is `above` (default), `left`, `right` (two columns from 768px,
  stacked above on phones) or `background` (pictures and GIFs only). A
  video is stored as its provider and id, never the pasted link; each
  provider's id format is checked on every save. When `media` is set it
  replaces the older `image` (questions) and `settings.imageUrl`
  (welcome screens and statements), which still show when it isn't.

- Switch, checkbox and multi-select dropdown (P1 spec 16, 2026-12-12):
  - **Switch** is a `yes_no` with `settings.display: "switch"` and
    `switchLabel?` (≤80; unset shows the question's title). The answer is
    `true`/`false`; one left untouched saves `false` (its built-in default),
    and "Starts on" is `default: { value: true, mode: "save" }`. Required
    means it has to be on. Calculations read on = 1, off = 0.
  - **`checkbox`** is a new type: `settings { text? (≤500, **bold**,
*italic* and [links]), requiredMessage? (≤120) }`, required by
    default. The browser sends `true`; the server stores
    `{ value: true, agreed_text, agreed_at }` with the text as the form
    showed it and the server's time (an earlier tick keeps its time).
    Unticked is no answer. No default, no link value (`?agree=true` is
    ignored). Logic: `is_true` ("is ticked") and `is_empty`.
  - **Multi-select dropdown** is a `multi_select` with
    `settings.layout: "dropdown"`, which allows up to 1,000 options (a
    list stays at 100), plus `search?` (unset: on above 8 options),
    `sort?: "az"` and `placeholder?`. The answer, logic, exports and
    link values are multiple choice's.

- Answer piping in more places (P1 spec 14, 2026-12-12):
  - A pipe is `{{answer:<id>}}`, `{{<url field or variable>}}` or
    `{{calc:<name>}}`, optionally with a fallback after a bar:
    `{{answer:q5|your chosen area}}` (≤60 characters, no `{`, `}` or
    `|`). Pipes now work in choice labels, `otherLabel?` (≤100) and
    `otherPlaceholder?` (≤200) on single and multiple choice,
    `placeholder?` (≤200, new on email, phone, link and number), and
    `buttonLabel?` (≤60) on any question (the OK/Submit text; on a
    classic page, the last question's). Only earlier questions can be
    piped; a later one is flagged and shows as empty.
  - Filling is plain text, in the browser and on the server alike.
    Several picks read "Baner, Wakad and Aundh"; money, numbers and
    dates use the question's format (₹85,00,000). In a choice or button
    a value over 60 characters is cut with "…". An empty pipe uses its
    fallback; without one it goes and the spaces close up.
  - Option ids never change with the label. Nothing new is stored:
    the label as shown is worked out again from the response's own
    (immutable) version, its answers and URL values.

- `meta.oneResponsePerPerson` is no longer read (P1 spec 8,
  2026-12-12): one response per person is the form's duplicate
  blocking setting (`forms.duplicate_blocking`, see database.md), which
  applies without publishing. A template that sets it creates the form
  with "Same browser" on.

- Hide on the live form (P1 spec 10, 2026-12-12): any question may have
  `hiddenFromRespondents?: boolean`. A hidden page break hides every
  question up to the next page break. Hidden questions keep their id,
  settings and answers, and are part of the published version. The
  engine treats one like a question logic hides: never shown or
  required, its answer read as empty by show conditions, checks,
  calculations (0) and pipes (fallback), and any rule whose condition
  reads it is skipped. A jump to it lands on the next question shown.
  The server drops anything sent for a hidden question, except a valid
  link value (the question has a `prefillKey`). Publishing is refused
  (`all_hidden`) when no question is left to see.

- Rows (P1 spec 7, 2026-12-12): `rows?: { id, items, widths, phone,
minColumnPx }[]`, the classic layout's questions side by side.
  `items` is 2 or 3 question ids (the schema accepts 1 to 3; a row of
  one is dropped), `widths` `equal | wide-left | wide-right` (2:1, 1:2;
  three are always equal), `phone` `fit | stack`, `minColumnPx` 100 to
  240 (default 140). Only rows of two or three are stored; every other
  question is a row of its own, so forms made before rows need no
  migration. A row's questions sit next to each other in the form's
  order on one page, so the order is the reading order (left to right,
  then down) for the one-at-a-time layout, logic, exports and screen
  readers. Only short answers can share a row: short text, email,
  phone, number, date, time, dropdown, slider, the switch, the
  multi-select dropdown, and choice lists of up to 6 (not pictures).
  `parseFormSchema` keeps only rows that hold (domains/forms/rows.ts):
  a question deleted, moved off its row's page or between other
  questions, or changed to a long answer, leaves its row. The respondent
  page is a container (`fc-page`); a row goes side by side when the
  card fits every column at its smallest width (and, for `stack`, is
  wider than 560 px), with its titles, inputs and errors on a subgrid so
  the inputs line up and an error doesn't move the next column.

- Ending touches (P1 spec 17, 2026-12-13): endings gain
  `celebration?: { kind: "confetti" | "tick" | "icon" | "none", icon? }`
  (unset is the tick; `icon` is one of 16 names in
  domains/forms/celebration.ts, and an icon celebration with none
  picked shows the tick) and `autoRedirect?: boolean`, whether the
  ending's `redirectUrl` opens by itself after `redirectDelaySeconds`.
  Unset means yes, as endings always did; the builder sets `false` on a
  new link. `buttonLabel` is the button's text (the builder allows 40
  characters). The form's default redirect still always goes by itself.

- Content blocks (P1 spec 13, 2026-12-12): questions and endings gain
  `blocks?: ContentBlock[]` (at most 6, ids unique), shown in order
  between the title (and description) and the answers:
  `{ id, kind: "text", text }` (up to 2,000 characters, light
  formatting, pipes), `{ id, kind: "image", url, alt, fit: "width" |
"original" }`, `{ id, kind: "embed", provider, embedId, size: "width"
| "small", preview: { title?, author?, thumb? } }` and `{ id, kind:
"divider" }`. `provider` is one of 17 services and `embedId` must have
  that service's id form (domains/forms/embeds.ts), for example
  `instagram` `p/C9xT2kLq8Zr`, `spotify` `track:<22 chars>`, `x`
  `user/<status id>`; the URL is never stored. A draft may hold an
  unfinished block (empty `embedId`, `url` or `text`); the live form
  skips it and publishing is refused (`unfinished_block`), as it is for
  a picture without alt text. Blocks are never answers: responses,
  exports, PDFs and emails don't include them. A media block on an
  ending needs the `ending_media` entitlement (Pro and up) to publish.
- HTML blocks (P2 spec 7, 2026-12-15): `{ id, kind: "html", code,
height: { mode: "auto" } | { mode: "fixed", px: 40–2000 }, showOnPhones,
answersIn: questionId[] }`. `code` is up to 50 KB of the owner's HTML,
  CSS and JavaScript, run in a sandboxed frame from
  `/b/<versionId>/<blockId>`. `answersIn` (at most 20) lists the answers
  sent in; payments, files, recordings, signatures, bookings and
  questions marked `sensitive` can't be listed. Publishing refuses an
  empty block or one listing an answer it can't have
  (`unfinished_block`) and needs the `custom_code` entitlement
  (Business and up). Block code is never translated.

### Calculations (Formflow features, stage 2, still schemaVersion 1)

- `calculations?: { id, name, expr?, format, store }[]` (at most 50, ids
  unique). `name` matches `^[a-z][a-z0-9_]{0,31}$` and is unique among
  calculations, variables and URL fields. `expr` is the logic engine's
  expression AST (questions by id, other calculations as
  `{ type: "calc", calcId }`), never text or code; the builder prints
  and parses it as `q3 * q4 + subtotal`, numbering questions as the
  builder does (welcome screen and page breaks have no number).
  `format: { kind: "number" | "currency" | "percent", currency?,
decimals: 0 | 1 | 2 }`. `store` (default true) keeps it with each
  response.
- Expressions gain the comparisons `= != < <= > >=` and `IF(cond, a,
b)`; they work in variable formulas and logic too.
- Choice options gain `value?: number` (±1e9, 2 decimals), read only
  when the question's `optionValues` is on. `multi_select` gains
  `multiValue?: "sum" | "max" | "avg"` (unset adds them up). Yes/no
  counts as 1/0; number, rating and opinion scale as answered; anything
  else, or no answer, as 0. Dividing by 0 gives 0; each step is tidied
  to 15 significant digits.
- `statement` settings gain `summary?: { lines: { id, label, calcId
}[] (≤ 20), total?: { id, label, calcId } }`: the "Summary" screen.
- Recall: `{{name}}` or `{{calc:name}}` shows a calculation formatted.
- A calculation's problems (a deleted question, a loop, a divisor that
  can be 0) are shown in the builder and never block publishing.

### Flow map positions (Formflow features, stage 4, still schemaVersion 1)

- `mapLayout?: { positions: Record<id, { x, y }>, updatedAt }`: where the
  owner dragged nodes on the Build tab's Map view, by question or
  ending id (at most 400 entries, each coordinate within ±100000).
  Builder only: it never changes the question order, `respondentSchema`
  leaves it out, and a node without a saved spot is laid out
  automatically. "Tidy up" removes the field. The map itself is drawn
  from `questions`, `rules`/`logic` and `endings`; nothing else is
  stored for it.

### Limits per option (P2 spec 12, still schemaVersion 1)

`single_select`, `multi_select` and `dropdown` settings may carry
`limits` (optional):

```ts
limits?: {
  enabled: boolean,
  max: Record<OptionId, number>,      // 1..1,000,000; absent = no limit
  countFrom?: QuestionId,             // a number question; skipped = 1
  showLeft?: "few" | "always" | "never",   // default "few" (10 or fewer)
  whenFull?: "grey" | "hide",         // default "grey"
  allFull?: "close" | "open",         // default "close"
  holdMinutes?: number,               // 5..30, default 15 (paid forms)
  notifyFull?: boolean,
}
```

Limits follow the option id, never its label. Publishing copies them to
`option_limits` (migration 126); places taken live in `option_places`.
"Other" never has a limit. Options carried forward from another
question can't have limits.

### Outcome quizzes (P3 spec 56)

```ts
outcomes?: {
  on: boolean,                     // "Outcomes" scoring
  offSince?: string,               // switched back: kept 30 days
  list: {                          // 2..12 to publish
    id: StableId,
    key: string,                   // ^[a-z0-9_]{1,40}$, not "none"
    label: string,                 // 60
    description?: string,          // 300
    emoji?: string,
    imageUrl?: string,
    endingId?: EndingId,           // two outcomes may share one
    hidden?: boolean,              // out of scoring, kept for old responses
  }[],
  tie: "deciding" | "first" | "all" | "random",   // default "deciding"
  decidingQuestionId?: QuestionId, // a single-choice question
  minimum?: { total: number, endingId: EndingId }, // "No clear outcome"
  showScores?: boolean,            // bars on the ending
}
```

Questions of type `single_select`, `multi_select`, `dropdown`, `yes_no`,
`rating` and `opinion_scale` may carry
`outcomePoints: Record<answer, Record<OutcomeId, -5..10>>`, where the
answer is an option id, `yes`/`no`, or the rating or scale value as
text. `weight` (1, 2 or 3 on an outcome quiz) multiplies them. Points
never reach the respondent's browser. Translations carry
`outcomes[id].label` and `.description`. Logic conditions in ending
rules may read `{ type: "outcome" }` (the winning outcome's id).

### Dependent dropdowns (P3 spec 57, still schemaVersion 1)

A `dropdown` question may have `settings.dependent`:

```jsonc
{
  "source": "places", // or "list" (with "listId")
  "level": 2, // 1–4 (Places: 1–3)
  "parentQuestionId": "q_country", // required above level 1
  "notListed": true, // "My state isn't listed" (typed text)
  "lockedPlaceholder": "Choose a country first", // ≤ 60
  "searchable": "auto", // auto (16+ choices), always, never
  "places": {
    // level 1 of a Places chain only
    "cities": 15000, // 15000 | 5000 | 1000
    "countries": ["IN", "US"],
    "regionLabel": "State",
    "hidden": ["IN.38"],
    "renamed": { "IN.16": "Maharashtra State" },
  },
  "inline": [{ "p": ["IN"], "v": "IN.16", "l": "Maharashtra" }], // set by the server when serving
}
```

`options` may then be empty. The answer is `{ "value", "label" }`, or
with `"notListed": true` for typed text. The analyzer requires the
parent to be the level above in the same list or Places chain, earlier
in the form, and each list level to be used once.

## Validation pipeline (matches `ARCHITECTURE.md`)

1. **Transport decode** — `JSON.parse` with a size cap and NUL/invalid-
   Unicode rejection before anything else runs.
2. **Structural** (`FormSchemaV1Zod.parse`) — types correct, no
   duplicate `question.id`/`ending.id`/`logic.id`.
3. **Semantic** (`validateSemantics`, run on every draft save and on
   publish) — every `logic[].questionId` and jump target resolves to a
   real question/ending; **a `jump_to_question` rule may only target a
   question later in the form** (`backward_jump` — see below);
   option-scoped operators only against option-bearing question types;
   rules that compare to an option must name an option the question
   really has (`dangling_logic_option`); no two options share an id.
   Errors carry a creator-facing message ("Logic rule 2: jumps back to
   an earlier question…"); `message` itself is for logs.
   `validateForPublish` adds one check that only matters live: a rule
   still waiting for its comparison value is refused
   (`incomplete_logic_rule`), though it may be saved as a draft.
4. **Publication compile** — additionally requires: every question is
   reachable from the start under at least one logic path (or no logic
   touches it, meaning default linear order applies), no cycles in the
   jump graph (graph walk with a visited-set, reject on revisit before
   reaching an ending), all endings have at least a title. Produces
   the exact immutable object written to `form_versions.schema` for
   the new published row.
5. **Persistence** — the compiled object, written once, read many
   times, never mutated in place.
6. **Runtime** — builder, preview, and the public runtime all read
   through the same `parseFormSchema()`/`compileFormSchema()`
   functions; there is no second parallel schema reader.

## Backward compatibility

`schemaVersion` is part of the stored object. A future v2 adds a
migration function `upgradeV1ToV2()`; old published `form_versions`
rows are read through a version-dispatching loader so historical
responses stay interpretable without rewriting old rows.

## Logic loop / dangling-reference handling

- **Jumps only go forward.** A rule that jumped back (e.g. "Q3 is
  answered → go to Q2") matched again on the way past Q3 and sent the
  respondent round forever; the static cycle check could not see it
  because Q3 still had a default way out. With forward-only jumps the
  question graph is acyclic by construction. The builder offers only
  later questions as targets, refuses a reorder that would turn a jump
  into a jump back, and validation rejects it server-side.
- **Forms published before that rule keep working.** The compiler does
  not re-validate what it serves, and `evaluateNextStep` takes the set
  of questions already shown: a jump to one of them is ignored and the
  default step skips them, so any walk ends in at most one step per
  question. The browser and `walkForm` (server) use the same function
  and agree on the path — see `tests/unit/logic-properties.test.ts`.
- Deleting a question that a rule references removes those rules after
  a confirmation. Deleting an option removes the rules that checked it
  (with a notice). Moving a question is refused if it would create a
  backward jump.
- The publication compiler still runs reachability and
  strongly-connected-component checks over `{questions, logic, endings}`
  as a second line of defence.
