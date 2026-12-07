# Haikuform template format (haikuform.template/v1)

One template = one JSON object. Every field below is plain data; the developer maps it onto Haikuform's own form model at import time (see README.md).

## Top level

| Field | Type | Required | Notes |
|---|---|---|---|
| schema | string | yes | Always `"haikuform.template/v1"` |
| slug | string | yes | Unique, kebab-case, a-z 0-9 and `-`, max 60 chars. Becomes the public URL `/templates/<slug>` |
| title | string | yes | Gallery card title, max 60 chars, sentence case, e.g. "Event registration form" |
| kind | `"form"` \| `"quiz"` \| `"poll"` | yes | quiz = scored or outcome quiz; poll = 1-3 questions with live results |
| category | string | yes | An `id` from categories.json |
| subcategory | string | no | Free text for grouping inside a category, e.g. "Quote requests" |
| description | string | yes | 1-2 sentences for the card and template page, max 200 chars |
| tags | string[] | yes | 3-8 lowercase search tags |
| estimated_minutes | number | yes | Time to complete, 1-15 |
| featured | boolean | no | Show in "Popular" row. Max ~2 per category |
| requires | string[] | no | Features the template needs: `payments`, `bookings`, `file_upload`, `address`, `audio`, `logic`, `scoring`, `recall`, `hidden_fields` |
| seo | object | yes | `{ "title": max 60 chars, "meta_description": max 155 chars, "h1": string, "intro": 2-4 sentence paragraph for the public template page }` |
| settings | object | yes | `{ "layout": "one_per_page" \| "all_on_one", "progress_bar": bool, "question_numbers": bool, "auto_advance": bool }` |
| hidden_fields | string[] | no | URL params captured silently, e.g. `["utm_source","ref"]` |
| welcome | object | yes | `{ "title", "description", "button" }` (button label, e.g. "Start") |
| questions | Question[] | yes | forms 5-14, quizzes 6-12 (graded) or 5-10 (outcome), polls 1-3 |
| logic | Rule[] | no | Jump rules, see below |
| scoring | object | quiz only | See Quizzes |
| poll | object | poll only | `{ "show_results": "after_vote" \| "after_close" \| "never", "one_vote_per_person": bool }` |
| endings | Ending[] | yes | At least one. Quizzes: one per score band or outcome |

## Question

Common fields: `id` (q1, q2 ... unique in template), `type`, `title` (the question, may use recall like `{{q1}}`), `description` (optional helper text), `required` (bool).

| type | Extra fields |
|---|---|
| statement | `button` (label). Info screen, no answer |
| short_text | `placeholder`, `max_length` |
| long_text | `placeholder`, `max_length` |
| email | `placeholder` |
| phone | `default_country` (ISO code, e.g. "IN") |
| number | `min`, `max`, `unit` (e.g. "people", "sq ft") |
| multiple_choice | `options`, `allow_other`, `randomize`, `display` ("list" \| "buttons") |
| checkboxes | `options`, `allow_other`, `randomize`, `min_selected`, `max_selected` |
| dropdown | `options` (use for 8+ options) |
| yes_no | none |
| rating | `scale` (5 or 10), `shape` ("star" \| "heart" \| "thumb") |
| opinion_scale | `min` (0 or 1), `max` (5, 7 or 10), `labels` `{ "min", "max" }`, `nps` (true marks a 0-10 NPS question) |
| date | `include_time` (bool) |
| date_range | none |
| file_upload | `accept` (e.g. ["image/*","application/pdf"]), `max_files`, `max_mb` |
| address | `fields` (["line1","line2","city","state","postcode","country"]) |
| consent | `text` (the statement the person agrees to), `link_label` (optional, e.g. "Privacy policy") |
| payment | `amount` (number or null when the form owner sets it), `currency` ("workspace_default"), `description`, `allow_custom_amount` (bool), `suggested_amounts` (number[]) |
| booking | `duration_minutes`, `buffer_minutes`, `availability` ("workspace_calendar") |
| audio | `max_seconds` |

`options` is a list of `{ "id": "a", "label": "..." }`. Quiz options add `"correct": true` (graded) or `"outcome": "<outcome id>"` (outcome quiz), optionally `"points"`.

## Logic rules

```json
{ "from": "q3", "when": { "op": "is", "value": "b" }, "go_to": "q6" }
```
- `op`: `is`, `is_not`, `contains` (checkboxes), `gt`, `lt`, `gte`, `lte` (number/rating/scale), `answered`
- `value`: an option id for choice questions, a number for numeric ones, `true`/`false` for yes_no
- `go_to`: a question id later in the list, or an ending id (ends the form there)
- Rules are checked in order; if none match, the form continues to the next question.

## Quizzes

Graded:
```json
"scoring": { "mode": "graded", "points_per_correct": 1, "show_correct_answers": true }
```
Each graded question has exactly one option with `"correct": true` (or several for checkboxes) and may carry `"explanation"` (shown after answering). Endings carry `"score_range": [min, max]` that together cover 0 to the maximum score with no gaps or overlaps.

Outcome (personality / recommendation):
```json
"scoring": { "mode": "outcome", "outcomes": [ { "id": "minimalist", "name": "The Minimalist" } ] }
```
Every option of a scored question carries `"outcome"`. There is one ending per outcome with `"outcome": "<id>"`; the ending with the most picks is shown (ties: first in list).

## Ending

`{ "id": "end", "title", "description", "button": { "label", "url": null } }`. `url: null` means the form owner fills it in after using the template. Graded quiz endings add `score_range`; outcome endings add `outcome`.

## Writing rules used for every template
- Sentence case, warm and short. Use "you". No exclamation marks except at most one on an ending.
- No real brands, people, companies, prices from real businesses, or links. Placeholders in square brackets: "[Your company]", "[Event name]".
- India-friendly but global: phone default "IN", currency `workspace_default`, dates neutral.
- No signature fields (consent + typed name only). Health templates collect information for the clinic but never score or diagnose.
