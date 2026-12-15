# Change management

How code and database changes reach production, and what an auditor
will want to see.

## How it works now

1. Work happens on a branch (`claude/hardening`). Each change is one
   commit per feature, with a message that says what and why.
2. Before every commit, the pre-commit hook runs `npm run check` (lint,
   types, formatting, the SOC 2 wording check, unit tests). Integration
   and end-to-end tests run for every feature before it ships.
3. Database changes are migration files in `supabase/migrations`, never
   edits by hand. Each goes to production only with the owner's OK: a
   dry run first (`supabase db push --linked --dry-run`), then the push.
   Code that needs a migration is pushed only after it is applied.
4. The branch is pushed to `main`; Vercel builds and deploys production
   from `main`. Every deploy is kept and can be promoted back.
5. GitHub Actions (`.github/workflows/ci.yml`, `security.yml`) run the
   checks and dependency scanning on every push; Dependabot opens
   update pull requests.

## For the audit: turn on before the observation period

These are GitHub settings for the owner, not code:

- **Branch protection on `main`**: require a pull request with one
  approval, require the CI checks to pass, no force pushes, no deletion.
  This replaces the current direct push to `main`, so once it is on,
  ship through pull requests.
- **Required reviews**: a second person approves every pull request
  (with one engineer, the owner reviews).
- **Signed commits** (optional): require them on `main`.

Until then, the commit history, CI runs and Vercel deployment list are
the record of each change.

## Emergency changes

A fix for a severity 1 incident may skip review; open the pull request
anyway, merge it, and have it reviewed within two working days. Note it
in the incident review.
