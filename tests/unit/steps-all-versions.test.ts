import { describe, expect, it } from "vitest";
import { getStepDays, getStepReport } from "@/domains/analytics/steps-queries";

/** Round-two retest HF-41: after a second version, Question by question
 * showed the new version only (1, 1, 0) beside the overview's 2, 2, 1.
 * "All versions" adds each version's rows up. */
const ROWS: Record<string, { q: object[]; f: object[]; d: object[] }> = {
  v1: {
    q: [
      {
        question_id: "q1",
        device: "computer",
        saw: 1,
        answered: 1,
        skipped: 0,
        left_here: 0,
        time_buckets: [],
      },
    ],
    f: [{ device: "computer", views: 1, starts: 1, completions: 1, finish_buckets: [] }],
    d: [{ day: "2026-12-20", saw: 1, left_here: 0 }],
  },
  v2: {
    q: [
      {
        question_id: "q1",
        device: "phone",
        saw: 1,
        answered: 0,
        skipped: 0,
        left_here: 1,
        time_buckets: [],
      },
    ],
    f: [{ device: "phone", views: 1, starts: 1, completions: 0, finish_buckets: [] }],
    d: [
      { day: "2026-12-20", saw: 1, left_here: 1 },
      { day: "2026-12-21", saw: 2, left_here: 0 },
    ],
  },
};
const client = {
  rpc: async (name: string, args: { p_version_id: string }) => {
    const rows = ROWS[args.p_version_id]!;
    const data =
      name === "step_question_totals"
        ? rows.q
        : name === "step_form_totals"
          ? rows.f
          : rows.d;
    return { data, error: null };
  },
} as never;
const questions = [
  { id: "q1", number: 1, label: "Country", type: "short_text", required: true },
];
const params = {
  formId: "f",
  from: "2026-12-01",
  to: "2026-12-31",
  device: null,
  questions,
};

describe("Question by question across versions", () => {
  it("adds every version's numbers up", async () => {
    const all = await getStepReport(client, { ...params, versionId: ["v1", "v2"] });
    expect([all.views, all.starts, all.completions]).toEqual([2, 2, 1]);
    expect(all.questions[0]).toMatchObject({ saw: 2, answered: 1, leftHere: 1 });
  });

  it("still reads one version on its own", async () => {
    const one = await getStepReport(client, { ...params, versionId: "v2" });
    expect([one.views, one.starts, one.completions]).toEqual([1, 1, 0]);
  });

  it("adds the detail line's days up by day", async () => {
    const days = await getStepDays(client, {
      formId: "f",
      versionId: ["v1", "v2"],
      questionId: "q1",
      from: "2026-12-01",
      to: "2026-12-31",
      device: null,
    });
    expect(days).toEqual([
      { day: "2026-12-20", saw: 2, leftHere: 1 },
      { day: "2026-12-21", saw: 2, leftHere: 0 },
    ]);
  });
});
