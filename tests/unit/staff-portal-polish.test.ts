import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  customerSentence,
  fallbackWords,
  planWord,
  readableAction,
  type CustomerEvent,
} from "@/lib/admin/customer-events";
import { describe as describeEntry, sentence, type AuditEntry } from "@/lib/admin/events";
import { aiCost, moneyTick } from "@/lib/admin/format";
import { niceScale } from "@/components/admin/bar-chart";
import { noticeStatus } from "@/lib/admin/notices";
import { customersEmpty } from "@/lib/admin/empty";
import { staffAnswerText } from "@/lib/admin/answers";

/** Staff portal polish (bug list HF-96). */

const event = (over: Partial<CustomerEvent>): CustomerEvent => ({
  at: "2026-12-19T10:00:00Z",
  action: "form.published",
  outcome: "succeeded",
  actor_email: null,
  actor_role: null,
  form_title: null,
  target_email: null,
  ...over,
});

describe("customer activity in sentences", () => {
  it("names Haikuform staff, never 'Someone staff workspace viewed'", () => {
    expect(
      customerSentence(event({ action: "staff.workspace_viewed", actor_type: "staff" })),
    ).toEqual({ actor: "Haikuform staff", text: "viewed the workspace" });
  });

  it("says what a status change did", () => {
    expect(
      customerSentence(
        event({
          action: "support.status_changed",
          details: { from: "active", to: "suspended" },
        }),
      ),
    ).toEqual({ actor: "Haikuform staff", text: "suspended the workspace" });
    expect(customerSentence(event({ action: "support.status_changed" })).text).toBe(
      "changed the workspace's status",
    );
  });

  it("reads a trial as a sentence, not 'The workspace were put on a trial'", () => {
    expect(
      customerSentence(
        event({ action: "support.trial_started", details: { to: "pro", days: 14 } }),
      ),
    ).toEqual({ actor: "Haikuform staff", text: "started a 14-day Pro trial" });
    expect(
      customerSentence(event({ action: "support.trial_ended", details: { to: "free" } })),
    ).toEqual({ actor: "Haikuform", text: "ended the trial: back to Free" });
  });

  it("says why a sign-in failed, once", () => {
    const s = customerSentence(
      event({
        action: "auth.sign_in_failed",
        outcome: "failed",
        actor_email: "ana@example.com",
        actor_role: "owner",
      }),
    );
    expect(s).toEqual({
      actor: "ana@example.com (owner)",
      text: "failed to sign in: wrong password",
    });
    expect(s.text).not.toMatch(/\(failed\)/);
  });

  it("puts the form in, and the outcome in words with a space", () => {
    expect(
      customerSentence(
        event({
          action: "form.published",
          actor_email: "ana@example.com",
          actor_role: "editor",
          form_title: "Spring waitlist",
        }),
      ).text,
    ).toBe("published the form “Spring waitlist”");
    expect(
      customerSentence(event({ action: "domain.added", outcome: "denied" })).text,
    ).toBe("added a custom domain (refused)");
  });

  it("uses the customer audit log's own label when there is one", () => {
    expect(customerSentence(event({ action: "report.created" })).text).toBe(
      "created a results report",
    );
  });

  it("never shows a raw code for one it doesn't know", () => {
    const s = customerSentence(event({ action: "workspace_members.some_thing" }));
    expect(s.text).toBe("made a change (workspace members: some thing)");
    expect(s.text).not.toMatch(/[._]/);
  });
});

describe("the readable fallback", () => {
  it("turns codes into words", () => {
    expect(readableAction("form.chat_style_changed")).toBe("form: chat style changed");
    expect(readableAction("privacy")).toBe("privacy");
  });

  it("says what a refused permission was", () => {
    expect(fallbackWords("audit.read", "denied")).toBe(
      "was refused: read the audit trail",
    );
    expect(fallbackWords("thing.unknown", "denied")).toBe("was refused: thing: unknown");
  });

  it("never says 'No plan'", () => {
    expect(planWord("")).toBe("another plan");
    expect(planWord("business")).toBe("Business");
  });
});

describe("audit trail sentences", () => {
  const entry = (over: Partial<AuditEntry>): AuditEntry => ({
    id: 1,
    at: "2026-12-19T10:00:00Z",
    action: "staff.new_ip",
    outcome: "succeeded",
    reason: null,
    target_type: null,
    target_id: null,
    workspace_id: null,
    staff_name: "Swanand M.",
    actor_email: null,
    details: {},
    ...over,
  });

  it("words a refused privacy request", () => {
    expect(sentence(entry({ action: "privacy.rejected" }))).toBe(
      "Swanand M. closed a privacy request as refused",
    );
    expect(
      sentence(entry({ action: "privacy.opened", details: { type: "access" } })),
    ).toBe("Swanand M. logged a privacy request (see their data)");
  });

  it("shows only the limits a plan change changed (PN-6)", () => {
    const d = describeEntry(
      entry({
        action: "plan.update",
        target_id: "pro",
        details: { entitlements: { members: 10 }, before: { members: 5 } },
      }),
    );
    expect(d.rows).toHaveLength(1);
    expect(d.rows[0]).toMatchObject({ before: "5", after: "10" });
  });

  it("falls back to words, never the code", () => {
    const s = sentence(entry({ action: "something.brand_new" }));
    expect(s).toBe("Swanand M. made a change (something: brand new)");
    expect(sentence(entry({ action: "customers.read", outcome: "denied" }))).toBe(
      "Swanand M. was refused: look up customers and workspaces",
    );
  });
});

describe("AI costs (AI-2)", () => {
  it("shows at most 4 decimals", () => {
    expect(aiCost(0.00052)).toBe("$0.0005");
    expect(aiCost(0.0012)).toBe("$0.0012");
    expect(aiCost(0.001)).toBe("$0.001");
    expect(aiCost(0.00004)).toBe("< $0.0001");
    expect(aiCost(1.234)).toBe("$1.23");
    expect(aiCost(0)).toBe("$0.00");
  });

  it("labels dollar ticks by their step", () => {
    expect(moneyTick(0.0004, 0.0002)).toBe("$0.0004");
    expect(moneyTick(0.012, 0.002)).toBe("$0.012");
    expect(moneyTick(3, 1)).toBe("$3");
  });

  it("scales a fractional axis in round steps", () => {
    expect(niceScale(0.0006, false)).toEqual({ top: 0.0008, step: 0.0002 });
    expect(niceScale(0.012, false)).toEqual({ top: 0.015, step: 0.005 });
    // Counts keep whole steps.
    expect(niceScale(3)).toEqual({ top: 4, step: 1 });
  });
});

describe("notice delivery (NT-5)", () => {
  const n = { pending_request: null, recipients: 1, sent: 0, failed: 0 };
  it("is queued until something is sent", () => {
    expect(noticeStatus({ ...n, status: "sending" }).label).toBe("Queued");
    expect(noticeStatus({ ...n, status: "sending", recipients: 4, sent: 1 }).label).toBe(
      "Sending: 1 of 4",
    );
    expect(noticeStatus({ ...n, status: "sent", sent: 1 }).label).toBe("Sent to 1 of 1");
  });
});

describe("empty customer lists (CUS-2, CUS-3)", () => {
  const held = { view: "held", viewLabel: "Suspended or restricted" };
  it("names the view and no filters that aren't set", () => {
    expect(customersEmpty(held)).toBe(
      "No workspace is in “Suspended or restricted” right now.",
    );
    expect(customersEmpty(held)).not.toMatch(/Any plan|Any time/);
  });

  it("says where the search looked", () => {
    expect(customersEmpty({ ...held, q: "acme" })).toBe(
      "No workspace in “Suspended or restricted” matches “acme”. Try the All view.",
    );
    expect(customersEmpty({ view: "all", viewLabel: "All", q: "acme" })).toBe(
      "No workspace matches “acme”. Try an email, a workspace name or its id.",
    );
    expect(customersEmpty({ view: "all", viewLabel: "All", plan: true })).toBe(
      "No workspace fits these filters. Try Any plan.",
    );
  });
});

describe("answers in the staff response view (RS-7)", () => {
  const options = [
    { id: "opt_a", label: "Red" },
    { id: "opt_b", label: "Blue" },
  ];
  it("shows option labels, not ids", () => {
    expect(
      staffAnswerText(
        { id: "q1", type: "single_select", settings: { options } },
        "opt_b",
      ),
    ).toBe("Blue");
    expect(
      staffAnswerText({ id: "q2", type: "multi_select", settings: { options } }, [
        "opt_a",
        "opt_b",
      ]),
    ).toBe("Red; Blue");
  });

  it("still maps ids for a question it can't read", () => {
    expect(staffAnswerText({ id: "q3", type: "mystery", options }, ["opt_a"])).toBe(
      "Red",
    );
  });
});

describe("migration 170", () => {
  const sql = readFileSync(
    join(process.cwd(), "supabase/migrations/00000000000170_staff_portal_polish.sql"),
    "utf8",
  );
  it("is safe to run twice and keeps its grants", () => {
    expect(sql).not.toMatch(/^create function/im);
    expect(sql).toMatch(
      /drop function if exists public\.admin_customer_activity\(uuid, integer\);/,
    );
    expect(sql).toMatch(
      /grant execute on function public\.admin_customer_activity\(uuid, integer, integer\) to authenticated/,
    );
    expect(sql).toMatch(
      /grant execute on function public\.admin_list_change_requests\(text, integer, integer\) to authenticated/,
    );
  });

  it("leaves sign-ins out of Changes only, and logs only changed limits", () => {
    expect(sql).toMatch(/private\.audit_is_sign_in\(l\.action\)/);
    expect(sql).toMatch(/'before', coalesce\(/);
  });
});
