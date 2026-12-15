# Incident response

An incident is anything that may have exposed, changed or lost customer
data, or kept the service down for customers: a leaked key, a bug that
showed one workspace another's data, a staff account used by someone
else, a failed migration, a long outage.

## Roles

- **Lead**: the first engineer to notice, until they hand over. Decides,
  keeps the timeline, and calls it over.
- **Owner**: the company owner. Told within an hour of any data
  incident; decides on customer and regulator notices.

One person can hold both in a small team; write down that they did.

## Steps

1. **Start a timeline** (a private doc): when it was noticed, by whom,
   what was seen. Add every action with its time.
2. **Contain.** Use the smallest switch that stops it:
   - a key or secret leaked → rotate it (`docs/runbook.md` → Secrets);
   - a staff account → disable it (Staff, emergency approval);
   - a customer's members → Settings → Security → Sign out everyone, or
     suspend the workspace from the staff portal;
   - a feature → its feature flag or the AI switch; a form → pause it;
   - a bad deploy → promote the previous deployment in Vercel.
3. **Assess.** Which workspaces and which data, from when to when. The
   staff Audit trail, each workspace's audit log (with IP addresses),
   Vercel and Supabase logs, Sentry.
4. **Fix** the cause, with a test that fails without the fix.
5. **Tell people.** Affected customers within 72 hours of knowing data
   was exposed, through Messages in the staff portal or email: what
   happened, what data, what we did, what they should do. The owner
   decides on any regulator notice (GDPR: 72 hours).
6. **Review** within a week: what happened, why, what changes. Add it to
   the incident log (date, severity, summary, link to the review).

## Severity

| Level | Meaning                                                   | Respond within |
| ----- | --------------------------------------------------------- | -------------- |
| 1     | Customer data exposed or lost, or everyone down           | At once        |
| 2     | One feature down for many, or a risk with no exposure yet | 4 hours        |
| 3     | Minor; workaround exists                                  | Next workday   |

## Practise

Twice a year, run a tabletop drill (the staff portal records drills
under Operations) and a restore test (see `backup-restore.md`).
