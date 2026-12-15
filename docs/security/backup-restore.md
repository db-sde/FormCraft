# Backups and restores

## What is backed up

- **Database** (Supabase): daily backups kept as the plan allows, plus
  point-in-time recovery if it is turned on for the project. Check both
  in the Supabase dashboard → Database → Backups, and note the retention
  here when it changes.
- **Files** (Supabase Storage): stored with the provider's own
  redundancy; not part of database backups. Deleted files are gone.
- **Code and schema**: GitHub. `supabase/migrations` rebuilds the schema
  from nothing.
- **Secrets**: Vercel's environment settings. Keep a sealed copy of the
  ones that can't be regenerated (`APP_SECRET` or `ENCRYPTION_KEYS`, which
  decrypt stored integration credentials) with the owner.

## Restoring

Never restore over production to test. A restore of production is an
incident (`incident-response.md`).

1. In Supabase, restore the chosen backup or point in time **into a new
   project** (or a branch, where available).
2. Point a preview deployment at it (its own `NEXT_PUBLIC_SUPABASE_URL`,
   keys) and check: sign in, open a form, see its responses, submit one.
3. If it is the real recovery: put the site into maintenance (pause
   forms from the staff portal), swap the production environment
   variables to the restored project, redeploy, and check again.

## Quarterly restore test

Every quarter, do steps 1 and 2 with yesterday's backup, time it, and
record it in the staff portal (Operations → Restore tests: date, backup
used, how long, what was checked). Delete the test project afterwards.
The "restore test overdue" alert says when one is due.
