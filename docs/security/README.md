# Security groundwork (P2 spec 13)

The engineering side of preparing Haikuform for a SOC 2 audit. Choosing
the audit firm, the compliance tool and the budget is the owner's call;
nothing here says Haikuform has been audited (see `docs/compliance.md`
and the approved wording in `src/domains/marketing/claims.ts`).

| Document                                     | What it covers                                                    |
| -------------------------------------------- | ----------------------------------------------------------------- |
| [vendors.md](vendors.md)                     | Every service that holds or processes data, and what to collect   |
| [incident-response.md](incident-response.md) | Who does what when something goes wrong, with times               |
| [backup-restore.md](backup-restore.md)       | What is backed up, how to restore, and the quarterly restore test |
| [change-management.md](change-management.md) | How code and schema reach production, and what to turn on         |

## What the product now does (migration 136)

- **Audit log.** Every entry says who (a person and their email at the
  time, an API key, Haikuform itself, or Haikuform support), from which
  IP address and browser, and the request id. It is append-only: no
  member can write, change or delete entries, and the database refuses
  updates even from the server; entries are deleted only by the nightly
  retention job (a year; two on Agency and Enterprise) or with their
  workspace. Sign-ins, failed sign-ins and sign-outs are recorded in
  every workspace of the account. Settings → Audit log filters by
  person, kind of action, dates and text, and exports CSV (the export is
  itself recorded).
- **Workspace security (Business and up).** Settings → Security: require
  two-factor authentication for every member (enforced at their next
  request), sign people out after 1, 7, 14 or 30 days, sign out everyone
  now, allow invites only to listed email domains, and the last ten
  security events.
- **Staff access.** Opening a customer's account page in the staff
  portal is shown in the customer's audit log (once an hour per staff
  member). Reading a customer's responses needs the "Support (with
  responses)" role and a reason with a ticket number; it opens them for
  an hour and the customer sees the reason. A separate "Engineer" role
  sees operations without customer changes.
