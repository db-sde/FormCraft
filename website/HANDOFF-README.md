# Haikuform website (static HTML)

Built by `python3 build.py` into `out/` (production, clean URLs) and `preview/` (same pages with relative links, opens from files).

## Deploy
- Upload `out/` to any static host. `vercel.json` sets clean URLs, no trailing slash and long caching for `/assets/`.
- `/signup` and `/login` are links your developer should point at the app (for example redirect to the live app's sign-up and sign-in pages).
- The newsletter box posts to `/api/newsletter`: wire it to your email tool or remove it.
- IndexNow: the key file `6f1c2a9e4b7d4e0f8a3c5b2d1e9f7a6c.txt` is in the root. Ping IndexNow with this key after each deploy.

## How the "videos" work
Every product scene is HTML and CSS copied from the real Haikuform screens (builder, phone form, responses, AI draft, logic map). They load no video or image files, play only while on screen and show a still final frame for people who turn motion off.

## Before publishing
- Search the pages for "[" to find placeholders (customer quotes, discounts, rupee prices).
- Features marked "New" are the P1, P2 and P3 items. Remove the badge, or the feature, if it hasn't shipped by launch.
- No page claims Haikuform's own SOC 2, HIPAA, ISO or PCI.

## Files
- `lib.py`: layout, header, footer, schema, UI scenes.
- `pages_core.py`: home, form builder, AI form builder, features, pricing.
- `pages_templates.py`: templates hub, 22 categories, one page per template (reads the template JSON files).
- `out/assets/site.css`, `out/assets/site.js`: one stylesheet and one small script for every page.

## Batch 3: legal, help centre, support (Dec 11)
- `pages_legal.py` builds `/legal` (hub), 13 legal pages and `/report-abuse` from `src/srcdocs/legal.md` and `src/srcdocs/phase23.md` (the lawyer-review drafts). Edit the `.md` files and rebuild.
- Every legal page shows "Draft for legal review. Not yet in force." Remove the `DRAFT` banner in `pages_legal.py` only after a lawyer signs off. Highlighted `[...]` text still needs a fact or a decision (registered address, company number, dates, retention periods, cookie names).
- `/legal/cookies#settings` saves the visitor's choice in localStorage (`hf_consent`). Your analytics script must read it before loading.
- `/report-abuse` posts to `/api/report-abuse`, `/support` posts to `/api/support`: wire both to your inbox or helpdesk.
- `pages_help.py` builds `/help` (searchable) and 16 articles. Check the menu names in the steps (Build, Publish, Responses, Integrations, Settings > Members / Billing / Security) against the live app before launch.

## Batch 4: compare, developers, guides, glossary, tools (Dec 11)
- `pages_phase2.py` builds `/compare` + 5 comparison pages, `/developers` + `/developers/webhooks`, `/guides` + 6 guides, `/glossary` + 8 terms, `/tools` + 4 free tools.
- Competitor prices were checked on each company's own pricing page on 11 Dec 2026 and the pages say so. Recheck them every quarter and edit `COMP` in `pages_phase2.py`.
- Developer pages still have highlighted gaps: the API base URL, error codes, webhook events and payload, signature header name and retry schedule.
- The four tools run in the browser with no server: form generator (question lists + matching template), NPS calculator, sample size calculator, survey question generator.
- Zapier, Make, the MCP connector and recurring payments now say "After launch" / "Coming after launch" instead of claiming they're live.

## Batch 5 (12 Dec 2026): integrations and roadmap, 561 pages

- New pages: /integrations/google-sheets, /slack, /hubspot, /notion, /payments, /stripe, /razorpay, /zapier, /make, /n8n, /mailchimp, /airtable, /google-drive, /google-calendar, /salesforce, /zoho-crm, /pipedrive and /roadmap (code in src/pages_integ.py).
- Zapier and Make pages say their apps come after launch and show how to connect today with a webhook. n8n works now through webhooks.
- Tiles on /integrations now link to these pages.
- Roadmap: Now (public launch, fixes), Next after launch (Zapier app, Make app, MCP connector, recurring payments, phone verification), Exploring (more integrations, your idea). It has a suggestion form that posts to /api/feature-request, which your developer needs to build, like /api/support.
- The "How to connect" steps follow the plan doc and the help articles. Check them against the real app screens before launch.
- Fixed: three lines that showed recurring payments as live now say after launch; the header links to /features#bookings and #share now point to #payments and #sharing.
- Checked in code only (links, JSON-LD, one H1 per page); not checked in a browser.

## Batch 6 (15 Dec 2026): template library v2, new cards, live previews, 1,080 pages
What changed:
- **939 templates** (was 420). The generator now reads the v2 library in `src/data/templates-v2/` (catalog.json plus one JSON file per template). It has the 519 new templates and the revised order where contact details come last. 30 templates still ask for contact details first on purpose (`contact_first`), and their page says why.
- **New card pictures.** Template cards on the hub, category pages and "Similar templates" use `src/data/card-map.json` (21 card styles, one per template) and `out/assets/cards.css`. The stylesheet loads only on pages that show cards.
- **Live preview on every template page.** `out/assets/try.js` (about 7 KB gzipped, no libraries) runs the template's own questions, logic, scoring and endings in the page, from JSON inlined in `<script type="application/json" id="tp-data">`. Nothing is saved or sent: no network calls, no storage, uploads stay on the device, payments say "preview, no charge", booking shows sample times, polls show sample results. It loads only on template pages.
- Counts changed from "420+" to "900+" across the site (the October changelog entry is left as it was).

For the developer:
- **New app route:** every "Use this template" button links to `/templates/<slug>/use?src=hero|endcard|sticky|cta`. Logged-out visitors should go to sign up or log in, keep the template, and then land in the builder with a copy of it. Logged-in visitors go straight to the builder. `src` is only for analytics.
- Template page URLs stay `/templates/<category>/<slug>` (the try-it spec suggested flat URLs; changing that would break the sitemap and links).
- The question list stays under the preview, so search engines and visitors without JavaScript still see every question.
- Checked in code only: link check (only `/signup`, `/login` and the `/use` route point outside the site), one H1 per page, JSON-LD parses, and every one of the 939 previews was clicked through from welcome screen to ending in a test browser engine (jsdom). Not checked in a real browser, so look at a few pages on phone and desktop before launch.

## Batch 7 (16 Dec 2026): SEO pages merged and linked

- The 120 SEO pages from the five page sets (pillar guides, sets 2 to 5) are now part of the site build: **1,200 pages** in all. Their generators live in `src/seo/<set>/src`, and `seo/run.py` runs each set into `out/` in its own process. `python3 build.py` builds everything; nothing else to run.
- URLs: the SEO pages keep their own paths (mostly `/guides/...`, plus `/compare/{forms-app,heyflow,microsoft-forms,surveymonkey,wpforms}`, four `/glossary/` terms, four `/industries/` pages, two `/tools/` calculators and nine top-level form pages). None clashes with an existing page. They use the same header, footer and `site.css`, plus `/assets/pillar.css`.
- Linking (`seo_links.py`, runs after every page is written and before the preview copy):
  - Hubs list the new pages: `/guides` (compare-tools section, an A to Z list of alternatives guides at `/guides#alternatives`, how-to guides, use-case pages), `/compare`, `/glossary` (and every term's "More terms"), `/industries`, `/tools`, `/use-cases` and `/templates`.
  - 57 site pages (product, solution, compare, integration, industry, glossary, help and tool pages) get a "Related guides" block, mapped by hand in `SITE2SEO`.
  - Every template category page and all 939 template pages get guides for that kind of form (`CAT2SEO`).
  - Every SEO page gets a "Related on Haikuform" block of 4 to 6 site pages picked by topic (`KEYS`).
  - The footer's Compare column has a new "Alternatives guides" link. The homepage keeps its own footer.
- Still open on the SEO pages, carried from their own batches: the Webropol page's data-region line needs confirming; the student counselling page's helpline wording needs a check; some pages describe features marked New that aren't built yet. Competitor prices were checked in December 2026 and will drift.
- Checked in code only, not in a real browser: every internal link resolves except `/signup` and `/login` (app routes), one H1 per page, valid JSON-LD.
