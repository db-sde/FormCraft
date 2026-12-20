import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  ENTITLEMENTS,
  ENTITLEMENT_KEYS,
  changedKeys,
  normal,
  overridesFor,
  parseLimit,
  show,
} from "@/lib/admin/entitlements";
import { cronInWords, jobName } from "@/lib/admin/cron";
import { requestDiff, requestTitle, outcome } from "@/lib/admin/requests";
import { describe as describeEntry, sentence, type AuditEntry } from "@/lib/admin/events";
import { expiresIn, plural, relative, workspaceStatus } from "@/lib/admin/format";
import { csvCell, toCsv } from "@/lib/admin/csv";
import { isOneOff } from "@/lib/admin/health";

/** The latest private.entitlement_kinds() in the migrations. */
function sqlEntitlements(): Map<string, string> {
  const dir = join(process.cwd(), "supabase/migrations");
  let body = "";
  for (const f of readdirSync(dir)
    .filter((x) => x.endsWith(".sql"))
    .sort()) {
    const text = readFileSync(join(dir, f), "utf8");
    const m = /function private\.entitlement_kinds\(\)[\s\S]*?\$\$([\s\S]*?)\$\$;/.exec(
      text,
    );
    if (m) body = m[1]!;
  }
  return new Map(
    [...body.matchAll(/\('(\w+)',\s*'(limit|feature)'\)/g)].map((m) => [m[1]!, m[2]!]),
  );
}

describe("entitlements", () => {
  it("matches the database's list, kind for kind", () => {
    const sql = sqlEntitlements();
    expect(sql.size).toBeGreaterThan(40);
    expect([...ENTITLEMENT_KEYS].sort()).toEqual([...sql.keys()].sort());
    for (const key of ENTITLEMENT_KEYS)
      expect(ENTITLEMENTS[key]!.kind).toBe(sql.get(key));
  });

  it("shows values in words", () => {
    expect(show("responses_per_month", 10000)).toBe("10,000 a month");
    expect(show("storage_mb", 20000)).toBe("20 GB");
    expect(show("upload_mb", 50)).toBe("50 MB");
    expect(show("members", null)).toBe("Unlimited");
    expect(show("sso", true)).toBe("On");
    expect(show("recording_seconds", 300)).toBe("5 min");
  });

  it("reads typed limits, storage in GB", () => {
    expect(parseLimit("storage_mb", "2.5")).toEqual({ ok: true, value: 2500 });
    expect(parseLimit("members", "1,000")).toEqual({ ok: true, value: 1000 });
    expect(parseLimit("members", "")).toMatchObject({ ok: false });
    expect(parseLimit("members", "-1")).toMatchObject({ ok: false });
    expect(parseLimit("members", "1.5")).toMatchObject({ ok: false });
    expect(parseLimit("members", "20000000")).toMatchObject({ ok: false });
  });

  it("treats a missing value as off or unlimited", () => {
    expect(normal("sso", undefined)).toBe(false);
    expect(normal("members", undefined)).toBe(null);
    expect(changedKeys({}, { sso: false, members: null })).toEqual([]);
    expect(changedKeys({ members: 3 }, { members: 5 })).toEqual(["members"]);
  });

  it("keeps only what differs from the plan as overrides", () => {
    expect(overridesFor({ members: 3, sso: false }, { members: 3, sso: true })).toEqual({
      sso: true,
    });
    expect(overridesFor({ members: 3 }, { members: null })).toEqual({ members: null });
  });
});

describe("cron in words", () => {
  it("says common schedules plainly", () => {
    expect(cronInWords("* * * * *")).toBe("Every minute");
    expect(cronInWords("*/5 * * * *")).toBe("Every 5 minutes");
    expect(cronInWords("5 * * * *")).toBe("Every hour at :05");
    expect(cronInWords("0 */6 * * *")).toBe("Every 6 hours");
    expect(cronInWords("0 9 * * *", "UTC")).toBe("Every day at 9:00 AM");
  });

  it("converts from UTC to the viewer's zone, day included", () => {
    expect(cronInWords("30 3 * * *", "Asia/Kolkata")).toBe("Every day at 9:00 AM");
    expect(cronInWords("30 20 * * 1", "Asia/Kolkata")).toBe("Tuesdays at 2:00 AM");
  });

  it("leaves what it can't read as it is", () => {
    expect(cronInWords("0 0 1 * *")).toBe("0 0 1 * *");
    expect(cronInWords("nonsense")).toBe("nonsense");
  });

  it("names jobs without the prefix", () => {
    expect(jobName("formcraft-webhooks")).toBe("Deliver webhooks");
    expect(jobName("haikuform-new-thing")).toBe("New thing");
  });
});

describe("requests in words", () => {
  const base = { target_type: "workspace", target_id: "w1", payload: {} };
  it("titles a plan change and a role change", () => {
    expect(
      requestTitle({
        ...base,
        action: "workspace.plan",
        payload: { plan_id: "business" },
        context: {
          target_name: "Northwind",
          before: { plan_id: "pro" },
          after: { plan_name: "Business" },
        },
      }),
    ).toBe("Change Northwind to Business");
    expect(
      requestTitle({
        action: "staff.set_role",
        target_type: "staff",
        target_id: "u1",
        payload: { role: "admin" },
        context: { target_name: "Priya" },
      }),
    ).toBe("Change Priya's role to Admin");
  });

  it("shows a plan change as before and after", () => {
    const rows = requestDiff({
      ...base,
      action: "plan.update",
      payload: { entitlements: { members: 10, sso: false } },
      context: { before: { effective: { members: 3, sso: false } } },
    });
    expect(rows).toEqual([{ label: "Team members", before: "3", after: "10" }]);
  });

  it("says the outcome", () => {
    expect(outcome({ status: "rejected", decided_by_name: "Dev" })).toMatchObject({
      label: "Declined by Dev",
    });
    expect(outcome({ status: "expired" })).toMatchObject({
      label: "Expired, nobody approved",
    });
  });
});

describe("audit entries in words", () => {
  const entry = (over: Partial<AuditEntry>): AuditEntry => ({
    id: 1,
    at: "2026-12-04T10:00:00Z",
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

  it("makes a sentence", () => {
    expect(sentence(entry({}))).toBe("Swanand M. signed in from a new address");
  });

  it("links the workspace", () => {
    const d = describeEntry(
      entry({
        action: "customer.viewed",
        workspace_id: "w1",
        workspace_name: "Northwind",
      }),
    );
    expect(d.parts).toContainEqual({ text: "Northwind", href: "/admin/customers/w1" });
  });

  it("picks a or an", () => {
    expect(
      sentence(
        entry({
          action: "ops.drill_recorded",
          details: { kind: "email_outage", succeeded: true },
        }),
      ),
    ).toBe("Swanand M. recorded an email outage drill (passed)");
  });

  it("calls a timed-out sign-in a sign-out, not a refusal (HF-05)", () => {
    const idle = entry({
      action: "staff.session_expired",
      outcome: "denied",
      details: { why: "session_idle", permission: "ops.read" },
    });
    expect(sentence(idle)).toBe(
      "Swanand M. was signed out (session ended: idle for 30 minutes)",
    );
    expect(describeEntry(idle).type).toBe(
      describeEntry(entry({ action: "staff.sign_out" })).type,
    );
    expect(
      sentence(
        entry({ action: "staff.session_expired", details: { why: "session_expired" } }),
      ),
    ).toBe("Swanand M. was signed out (session ended)");
  });

  it("falls back to the code in words", () => {
    expect(sentence(entry({ action: "something.brand_new" }))).toMatch(/^Swanand M\. /);
  });
});

describe("format", () => {
  const now = Date.parse("2026-12-04T12:00:00Z");
  it("relative times", () => {
    expect(relative("2026-12-04T11:48:00Z", now)).toBe("12 min ago");
    expect(relative("2026-12-04T09:00:00Z", now)).toBe("3 h ago");
    expect(relative("2026-12-03T06:00:00Z", now, "UTC")).toBe("Yesterday");
  });
  it("expiry", () => {
    expect(expiresIn("2026-12-04T12:08:00Z", now)).toBe("Expires in 8 min");
    expect(expiresIn("2026-12-04T11:00:00Z", now)).toBe("Expired");
  });
  it("plural and status", () => {
    expect(plural(1, "form")).toBe("1 form");
    expect(plural(1200, "form")).toBe("1,200 forms");
    expect(workspaceStatus("active", "past_due").label).toBe("Payment failed");
  });
  it("one-off alerts", () => {
    expect(isOneOff("staff_new_ip:abc")).toBe(true);
    expect(isOneOff("webhooks_failing")).toBe(false);
  });
});

describe("csv", () => {
  it("quotes and defuses formulas", () => {
    expect(csvCell("=SUM(A1)")).toBe("'=SUM(A1)");
    expect(csvCell('say "hi", ok')).toBe('"say ""hi"", ok"');
    expect(csvCell(null)).toBe("");
    expect(toCsv<{ a: number }>([["A", (r) => r.a]], [{ a: 1 }, { a: 2 }])).toBe(
      "A\n1\n2",
    );
  });
});
