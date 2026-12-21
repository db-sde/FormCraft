import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { availabilityOf, UNAVAILABLE_MESSAGE } from "@/domains/forms/availability";
import { pausedNotice } from "@/domains/forms/staff-pause";
import { formState, trialDaysLeft, trialLeft } from "@/lib/admin/format";
import { requestDiff, requestTitle } from "@/lib/admin/requests";
import { customerSentence } from "@/lib/admin/customer-events";

const migration = readFileSync(
  join(process.cwd(), "supabase/migrations/00000000000102_pause_form_and_trials.sql"),
  "utf8",
);

describe("a form paused by Haikuform staff", () => {
  const open = {
    closesAt: null,
    closedMessage: null,
    responseCap: null,
    fullMessage: null,
  };

  it("takes no responses, and says only that it isn't available", () => {
    expect(availabilityOf({ ...open, pausedByStaff: true }, 0, new Date())).toEqual({
      open: false,
      reason: "closed",
      message: UNAVAILABLE_MESSAGE,
      // Nothing about it shows, a poll's results included.
      unavailable: true,
      // No Haikuform card on a page staff took down (growth flywheel v1).
      takenDownBy: "staff",
    });
    expect(availabilityOf({ ...open, pausedByStaff: false }, 0, new Date()).open).toBe(
      true,
    );
  });

  it("tells the owners who paused it, with the note when there is one", () => {
    expect(pausedNotice(null)).toMatch(/^Haikuform has paused this form/);
    expect(pausedNotice("  Reported for phishing.  ")).toContain(
      "available. Reported for phishing. Contact",
    );
    expect(pausedNotice("   ")).not.toContain("  ");
  });

  it("is a state of its own in the portal", () => {
    expect(formState("paused")).toEqual({ label: "Paused by staff", tone: "bad" });
  });

  it("is refused by the database, not just the app", () => {
    expect(migration).toMatch(/create trigger responses_not_while_form_paused/);
    expect(migration).toMatch(/raise exception 'form_paused'/);
  });
});

describe("trials", () => {
  const now = Date.parse("2026-12-05T12:00:00Z");

  it("counts calendar days left, never below zero", () => {
    expect(trialDaysLeft("2026-12-19T12:00:00Z", now)).toBe(14);
    // Later today: it ends today, not "1 day left" (round-two retest).
    expect(trialDaysLeft("2026-12-05T13:00:00Z", now)).toBe(0);
    expect(trialDaysLeft("2026-12-06T01:00:00Z", now)).toBe(1);
    // In India it's already the 6th at 01:00 UTC + 5:30.
    expect(trialDaysLeft("2026-12-05T20:00:00Z", now, "Asia/Kolkata")).toBe(1);
    expect(trialDaysLeft("2026-12-01T00:00:00Z", now)).toBe(0);
    expect(trialDaysLeft("not a date", now)).toBe(0);
  });

  it("says how long is left", () => {
    expect(trialLeft(12)).toBe("Trial, 12 days left");
    expect(trialLeft(1)).toBe("Trial, 1 day left");
    expect(trialLeft(0)).toBe("Trial ends today");
  });

  it("titles a trial request and shows that it ends", () => {
    const r = {
      action: "workspace.plan",
      target_type: "workspace",
      target_id: "w1",
      payload: { plan_id: "pro", trial_days: 14 },
      context: {
        target_name: "Northwind",
        before: { plan_id: "free" },
        after: { plan_name: "Pro" },
      },
    };
    expect(requestTitle(r)).toBe("Start a 14-day Pro trial for Northwind");
    expect(
      requestTitle({ ...r, context: { ...r.context, before: { plan_id: "pro" } } }),
    ).toBe("Extend a 14-day Pro trial for Northwind");
    expect(requestDiff(r).find((row) => row.label === "Trial")?.after).toMatch(
      /^14 days, then back/,
    );
  });

  it("tells staff what happened in the customer's history", () => {
    const e = {
      at: "2026-12-05T12:00:00Z",
      outcome: "succeeded",
      actor_email: null,
      actor_role: null,
      form_title: null,
      target_email: null,
    };
    // Haikuform is who did it, in plain words (bug list HF-96).
    expect(customerSentence({ ...e, action: "support.trial_ended" })).toEqual({
      actor: "Haikuform",
      text: "ended the trial",
    });
  });

  it("is staff-granted only: 1 to 30 days, never of Free, never for payers", () => {
    expect(migration).toMatch(/not between 1 and 30/);
    expect(migration).toMatch(/return 'trial_of_free'/);
    expect(migration).toMatch(/return 'already_paying'/);
    // The ending job is for the service role alone.
    expect(migration).toMatch(
      /revoke all on function public\.ops_end_trials\(\) from public, anon, authenticated/,
    );
  });
});
