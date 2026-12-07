# Haikuform launch template library

420 ready-to-import templates (296 forms, 66 quizzes, 58 polls) in 22 categories. They replace all 30 current templates.

## What's in this folder

| Path | What it is |
|---|---|
| `templates/<category>/<slug>.json` | One file per template. This is the source of truth. |
| `categories.json` | The 22 categories in display order, with their planned counts |
| `catalog.json`, `catalog.csv` | One row per template (title, kind, category, question count, features it needs, file path). Use for the gallery index and for review in a spreadsheet |
| `SCHEMA.md` | The exact JSON format, every field and question type |
| `examples/` | Three short reference templates (form, graded quiz, poll) |
| `tools/validate.py` | Checks any template file against the format. Run in CI |
| `tools/build.py` | Rebuilds `templates/`, the catalog files and the preview from `src/` |
| `tools/seed-example.ts` | Importer outline to adapt to Haikuform's database |
| `preview/index.html` + `library.json` | Browsable gallery of every template (serve the folder, e.g. `npx serve preview`) |
| `src/` | The authoring files the library was built from (arrays per category). Not needed for import |

## How to put the templates on the platform

1. **Read `SCHEMA.md`.** Each question `type` maps to a Haikuform block. Most are one-to-one with the question picker. Notes:
   - `opinion_scale` with `"nps": true` is the opinion scale with "Report as NPS" switched on.
   - `payment` is the payment block (45 templates). Amounts use the workspace currency (`workspace_default`); suggested amounts are pitched for rupees.
   - `booking` is the booking block linked to the Bookings page (42 templates).
   - `address` is the address block with autocomplete (49 templates); `audio` is record audio (1 template); `date_range` (9 templates).
   - No template uses a signature block.
2. **Store templates.** A `templates` table with: `slug` (unique), `title`, `kind`, `category`, `subcategory`, `description`, `tags`, `featured`, `requires`, `estimated_minutes`, `seo` (JSON), `definition` (JSON), `sort_order`, `published`. See `tools/seed-example.ts`.
3. **Import.** Run `python3 tools/validate.py templates/*/*.json` (must say 0 problems), then adapt and run the importer. It upserts by slug, so re-running is safe.
4. **Remove the old 30.** The importer unpublishes every template not in the new set. Forms people already made from old templates are their own copies and stay untouched. Hard-delete the old rows once nothing links to them.
5. **"Use this template".** Copy the template's `definition` into a new form in the user's workspace:
   - Give question, option and ending ids fresh ids, and update `logic` rules and recall to match.
   - Recall: `{{q3}}` means the answer to question `q3`; `{{score}}` means the quiz score. Convert to the builder's recall tokens.
   - Keep `[Square bracket]` placeholders as they are. They show the owner what to edit (e.g. `[Your company]`, `[Event name]`).
   - Ending buttons with `"url": null` are for the owner to fill in.
   - If `requires` has `payments` or `bookings` and the workspace hasn't connected them, still create the form and show a banner asking the owner to connect.
6. **Quizzes.** `scoring.mode = "graded"`: one point per correct option; pick the ending whose `score_range` contains the score. `"outcome"`: count picks per `outcome`; show that outcome's ending (ties go to the first outcome listed). 40 graded, 26 outcome quizzes.
7. **Polls.** `poll.show_results` is `after_vote`, `after_close` or `never`; `one_vote_per_person` limits repeat votes.
8. **Gallery.**
   - Category list from `categories.json`, kind filter (Forms, Quizzes, Polls), search over title, description, tags and subcategory, and a "Popular" row from `featured` (44 templates, two per category).
   - Order cards by `sort_order` (from `catalog.json`).
   - The preview in `preview/index.html` shows the intended behaviour.
9. **Public template pages.**
   - Each template gets `/templates/<slug>`, open without log-in, using `seo.title`, `seo.meta_description`, `seo.h1` and `seo.intro`.
   - Show a read-only preview of the questions, and a "Use this template" button that goes through sign-up or log-in.
   - Add all 420 URLs to the sitemap.

## Checks before launch
- Validator reports 0 problems.
- Open one template of each feature: a payment form, a booking form, a graded quiz, an outcome quiz, a poll, a form with logic.
- Confirm a form made from a template keeps its logic jumps and recall working.
- Test on a phone at 375px.

## Editing later
Edit files in `templates/` directly and re-run the validator and importer. To edit in bulk, change `src/`, run `python3 tools/build.py`, then validate.
