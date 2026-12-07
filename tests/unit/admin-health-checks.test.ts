import { describe, expect, it } from "vitest";
import { healthChecks, type OpsJobs } from "@/lib/admin/health";

const now = Date.parse("2026-12-07T10:00:00Z");
const jobs = (drills: OpsJobs["drills"], email = { sent: 0, failed: 0 }): OpsJobs =>
  ({ jobs: [], email_60m: email, drills }) as unknown as OpsJobs;
const check = (j: OpsJobs, key: string) =>
  healthChecks(null, j, [], now).find((c) => c.key === key)!;

describe("staff health checks", () => {
  it("shows a failed restore drill as failed, the same as the Backups section (P0-7)", () => {
    const failed = check(
      jobs({
        last_restore: "2026-12-02T09:00:00Z",
        last_restore_ok: false,
        last_drill: null,
      }),
      "backups",
    );
    expect(failed.state).toBe("Last one failed");
    expect(failed.degraded).toBe(true);
    const done = check(
      jobs({
        last_restore: "2026-12-02T09:00:00Z",
        last_restore_ok: true,
        last_drill: null,
      }),
      "backups",
    );
    expect(done.state).toBe("Done");
    expect(check(jobs({ last_restore: null, last_drill: null }), "backups").state).toBe(
      "None yet",
    );
  });

  it("reads new-response email delivery and failing forms (P0-8)", () => {
    const quiet = check(
      jobs({ last_restore: null, last_drill: null }, { sent: 0, failed: 0 }),
      "email",
    );
    expect(quiet.state).toBe("Quiet");
    const failing = check(
      jobs({ last_restore: null, last_drill: null }, {
        sent: 90,
        failed: 10,
        failing_forms: 2,
      } as OpsJobs["email_60m"]),
      "email",
    );
    expect(failing.state).toBe("90.0%, failing");
    expect(failing.detail).toContain("2 forms failing now");
    expect(failing.degraded).toBe(true);
  });
});
