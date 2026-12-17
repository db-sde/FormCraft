import { describe, expect, it } from "vitest";
import {
  approverCount,
  COMMENT_MESSAGE,
  commentProblem,
  DEFAULT_FLOW,
  flowProblems,
  FlowInput,
  limitProblem,
  nextReminderAt,
  resolveApprovers,
  timeoutAt,
} from "@/domains/approvals/flow";
import {
  decisionToken,
  hashToken,
  looksLikeToken,
  statusToken,
} from "@/domains/approvals/tokens";

process.env.APP_SECRET ??= "unit-test-app-secret-for-approvals-0123456789";

/** Approvals (P3 spec 26): the flow's rules, without a database. */
const flow = (steps: unknown[]) => FlowInput.parse({ enabled: true, steps });

describe("approval flow rules", () => {
  it("keeps Pro to 3 steps and 5 approvers per step", () => {
    const four = flow(
      [1, 2, 3, 4].map((n) => ({
        name: `S${n}`,
        approvers: [{ kind: "email", email: "a@x.io" }],
      })),
    );
    expect(limitProblem(four, { steps: 3, approvers: 5 })).toBe(
      "Pro allows 3 steps. Business allows 10.",
    );
    expect(limitProblem(four, { steps: 10, approvers: 20 })).toBeNull();
    const wide = flow([
      {
        name: "Team",
        approvers: [1, 2, 3, 4, 5, 6].map((n) => ({
          kind: "email",
          email: `p${n}@x.io`,
        })),
      },
    ]);
    expect(limitProblem(wide, { steps: 3, approvers: 5 })).toBe(
      "Pro allows 5 approvers per step. Business allows 20.",
    );
  });

  it("counts each mapped email once", () => {
    expect(
      approverCount({
        approvers: [
          {
            kind: "from_answer",
            questionId: "q",
            map: { A: "a@x.io", B: "a@x.io", C: "c@x.io" },
          },
          { kind: "email", email: "d@x.io" },
        ],
      }),
    ).toBe(3);
  });

  it("finds empty steps and answers no longer on the form", () => {
    const input = flow([
      { name: "Empty", approvers: [] },
      { name: "Dept", approvers: [{ kind: "from_answer", questionId: "gone", map: {} }] },
    ]);
    expect(flowProblems(input, new Set(["q1"]))).toEqual([
      "Step 1 (Empty) needs at least one approver.",
      "Step 2 (Dept) uses an answer that's no longer on the form.",
    ]);
    expect(DEFAULT_FLOW.steps).toHaveLength(1);
  });

  it("resolves approvers from an answer, the backup, and skips the respondent", () => {
    const ctx = {
      members: [{ userId: "u1", email: "kabir@acme.in", name: "Kabir Malhotra" }],
      choiceAnswer: () => ["Legal"],
      questionTitle: () => "Department",
      respondentEmails: [] as string[],
      blockSelfApproval: true,
    };
    const step = {
      approvers: [
        {
          kind: "from_answer" as const,
          questionId: "q",
          map: { Sales: "kabir@acme.in" },
        },
      ],
      backupEmail: null,
    };
    expect(resolveApprovers(step, ctx)).toMatchObject({
      approvers: [],
      stopReason: "No approver for Department: Legal",
    });
    expect(
      resolveApprovers({ ...step, backupEmail: "daniel@acme.in" }, ctx).approvers,
    ).toEqual([{ email: "daniel@acme.in", name: null, userId: null }]);
    const self = resolveApprovers(
      { approvers: [{ kind: "member", userId: "u1" }], backupEmail: null },
      { ...ctx, respondentEmails: ["Kabir@acme.in"] },
    );
    expect(self.selfSkipped).toEqual(["kabir@acme.in"]);
    expect(self.approvers).toEqual([]);
  });

  it("reminds at 24, 72 and 120 hours, then stops; times out after the days set", () => {
    const t0 = new Date("2026-12-15T09:48:00Z");
    const s = { reminderFirstHours: 24, reminderRepeatHours: 48, reminderMax: 3 };
    const hours = [0, 1, 2].map(
      (n) => (nextReminderAt(t0, n, s)!.getTime() - t0.getTime()) / 3_600_000,
    );
    expect(hours).toEqual([24, 72, 120]);
    expect(nextReminderAt(t0, 3, s)).toBeNull();
    expect(timeoutAt(t0, 7).toISOString()).toBe("2026-12-22T09:48:00.000Z");
  });

  it("needs a comment to reject or ask for changes, not to approve", () => {
    expect(commentProblem("approved", "")).toBeNull();
    expect(commentProblem("rejected", "no")).toBe(COMMENT_MESSAGE);
    expect(commentProblem("changes_requested", "  Attach the quote ")).toBeNull();
  });

  it("makes 43-character tokens and stores only their hash", () => {
    const token = decisionToken("8c3f0b4e-0000-4000-8000-000000000001");
    expect(looksLikeToken(token)).toBe(true);
    expect(token).not.toBe(statusToken("8c3f0b4e-0000-4000-8000-000000000001"));
    expect(hashToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(token)).not.toContain(token);
  });
});
