import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  STEP_FINISH_EDGES_MS,
  STEP_TIME_EDGES_MS,
  bucketOf,
  buildStepReport,
  formatDropOff,
  formatStepDuration,
  histogramQuantile,
  stepCallout,
  stepDevice,
  stepHint,
  type StepFormRow,
  type StepQuestionInfo,
  type StepQuestionRow,
} from "@/domains/analytics/steps";
import { StepBatch, placeStepEvents } from "@/domains/analytics/steps-ingest";

const migration = readFileSync(
  join(process.cwd(), "supabase/migrations/00000000000108_step_analytics.sql"),
  "utf8",
);

function edgesIn(fn: string): number[] {
  const m = migration.match(
    new RegExp(`${fn}\\(\\)[\\s\\S]*?'\\{([\\d,]+)\\}'::integer\\[\\]`),
  );
  return m![1]!.split(",").map(Number);
}

describe("per-step analytics: buckets", () => {
  it("uses the same bucket edges as the database", () => {
    expect(edgesIn("step_time_edges")).toEqual([...STEP_TIME_EDGES_MS]);
    expect(edgesIn("step_finish_edges")).toEqual([...STEP_FINISH_EDGES_MS]);
  });

  it("puts a value in its bucket as step_bucket does", () => {
    expect(bucketOf(0, STEP_TIME_EDGES_MS)).toBe(0);
    expect(bucketOf(4999, STEP_TIME_EDGES_MS)).toBe(0);
    expect(bucketOf(5000, STEP_TIME_EDGES_MS)).toBe(1);
    expect(bucketOf(999_999, STEP_TIME_EDGES_MS)).toBe(11);
  });

  it("reads the median from a histogram, interpolating inside the bucket", () => {
    // 10 in 0–5s, 10 in 5–10s: the median is at the 5s edge.
    expect(histogramQuantile([10, 10, 0], [5000, 10000], 0.5)).toBe(5000);
    // All 4 in 40–50s: the median is half way, 45s.
    const buckets = new Array(12).fill(0);
    buckets[6] = 4;
    expect(histogramQuantile(buckets, STEP_TIME_EDGES_MS, 0.5)).toBe(45000);
    // The open last bucket reads as its lower edge (2m+).
    const slow = new Array(12).fill(0);
    slow[11] = 3;
    expect(histogramQuantile(slow, STEP_TIME_EDGES_MS, 0.5)).toBe(120000);
    expect(histogramQuantile(new Array(12).fill(0), STEP_TIME_EDGES_MS, 0.5)).toBeNull();
  });

  it("formats times and drop-off", () => {
    expect(formatStepDuration(6000)).toBe("6s");
    expect(formatStepDuration(41000)).toBe("41s");
    expect(formatStepDuration(112000)).toBe("1m 52s");
    expect(formatStepDuration(120000, undefined, true)).toBe("2m+");
    expect(formatStepDuration(null)).toBe("—");
    expect(formatDropOff(172 / 611)).toBe("28.2%");
    expect(formatDropOff(null)).toBe("—");
  });

  it("tells phones, tablets and computers apart by width and touch", () => {
    expect(stepDevice(390, true)).toBe("phone");
    expect(stepDevice(820, true)).toBe("tablet");
    expect(stepDevice(820, false)).toBe("computer");
    expect(stepDevice(1440, true)).toBe("computer");
  });
});

/** The screens' "Course enquiry" numbers (steps-01). */
function courseEnquiry() {
  const info = (
    id: string,
    number: number,
    label: string,
    type: string,
    branchNote?: string,
  ): StepQuestionInfo => ({
    id,
    number,
    label,
    type,
    required: true,
    ...(branchNote ? { branchNote } : {}),
  });
  const questions = [
    info("q1", 1, "Your name", "short_text"),
    info("q2", 2, "Email", "email"),
    info("q3", 3, "What are you looking for?", "single_select"),
    info("q4", 4, "Years of work experience?", "single_select", "Online MBA only"),
    info("q5", 5, "Preferred start date", "date", "Online MBA only"),
    info("q6", 6, "Which topic?", "single_select", "Certificate only"),
  ];
  const time = (bucket: number, n: number) => {
    const b = new Array(12).fill(0);
    b[bucket] = n;
    return b;
  };
  const row = (
    questionId: string,
    saw: number,
    leftHere: number,
    bucket: number,
  ): StepQuestionRow => ({
    questionId,
    device: "phone",
    saw,
    answered: saw - leftHere,
    skipped: 0,
    leftHere,
    timeBuckets: time(bucket, saw),
  });
  const questionRows = [
    row("q1", 1240, 46, 1),
    row("q2", 1194, 87, 1),
    row("q3", 1107, 21, 1),
    row("q4", 640, 29, 1),
    row("q5", 611, 172, 6),
    row("q6", 310, 12, 2),
  ];
  const formRows: StepFormRow[] = [
    { device: "phone", views: 2000, starts: 1240, completions: 873, finishBuckets: [] },
  ];
  return { questions, questionRows, formRows };
}

describe("per-step analytics: the report", () => {
  it("shows question 5 with 611 saw, 172 left and 28.2% drop-off, called out", () => {
    const report = buildStepReport({ ...courseEnquiry(), device: null });
    const q5 = report.questions.find((q) => q.id === "q5")!;
    expect(q5.saw).toBe(611);
    expect(q5.leftHere).toBe(172);
    expect(formatDropOff(q5.dropOff)).toBe("28.2%");
    expect(report.callout).toMatchObject({ questionId: "q5", reason: "drop_and_time" });
    expect(report.callout!.hint).toBe(stepHint("date"));
    expect(report.starts).toBe(1240);
    expect(report.completions).toBe(873);
  });

  it("counts a question on a branch only for the people sent there", () => {
    const report = buildStepReport({ ...courseEnquiry(), device: null });
    expect(report.questions.find((q) => q.id === "q4")!.saw).toBe(640);
    expect(report.questions.find((q) => q.id === "q6")!.saw).toBe(310);
    expect(report.questions.find((q) => q.id === "q4")!.branchNote).toBe(
      "Online MBA only",
    );
  });

  it("keeps one device's rows, but By device always has them all", () => {
    const data = courseEnquiry();
    const report = buildStepReport({
      ...data,
      questionRows: [
        ...data.questionRows,
        { ...data.questionRows[4]!, device: "computer", saw: 209, leftHere: 37 },
      ],
      device: "computer",
    });
    const q5 = report.questions.find((q) => q.id === "q5")!;
    expect(q5.saw).toBe(209);
    expect(q5.byDevice.phone).toEqual({ saw: 611, leftHere: 172 });
    expect(q5.byDevice.computer).toEqual({ saw: 209, leftHere: 37 });
    expect(report.views).toBe(0);
  });

  it("calls nothing out under 30 people, or when drop-off is even", () => {
    const small = buildStepReport({
      ...courseEnquiry(),
      questionRows: courseEnquiry().questionRows.map((r) =>
        r.questionId === "q5" ? { ...r, saw: 20, leftHere: 10 } : r,
      ),
      device: null,
    });
    expect(small.callout).toBeNull();
    const even = buildStepReport({
      ...courseEnquiry(),
      questionRows: courseEnquiry().questionRows.map((r) => ({
        ...r,
        leftHere: Math.round(r.saw * 0.05),
      })),
      device: null,
    });
    expect(even.callout).toBeNull();
  });

  it("calls out drop-off alone when the time is ordinary", () => {
    const report = buildStepReport({
      ...courseEnquiry(),
      questionRows: courseEnquiry().questionRows.map((r) =>
        r.questionId === "q5"
          ? { ...r, timeBuckets: courseEnquiry().questionRows[0]!.timeBuckets }
          : r,
      ),
      device: null,
    });
    expect(stepCallout(report.questions)).toMatchObject({
      questionId: "q5",
      reason: "drop",
      timeFactor: null,
    });
  });
});

describe("per-step analytics: what the server stores", () => {
  const batch = StepBatch.parse({
    formId: "11111111-1111-4111-8111-111111111111",
    versionId: "22222222-2222-4222-8222-222222222222",
    sessionId: "33333333-3333-4333-8333-333333333333",
    device: "phone",
    elapsed: 60_000,
    events: [
      { k: "open", at: 0 },
      { k: "view", q: "q1", at: 1000 },
      { k: "answer", q: "q1", at: 8000, ms: 7000 },
      { k: "view", q: "made-up", at: 9000 },
      { k: "view", q: "q2", at: 999_999 },
      { k: "end", q: "q2", at: 50_000 },
    ],
  });

  it("drops questions the version doesn't have and places times on the server's clock", () => {
    const now = Date.parse("2026-12-08T10:00:00Z");
    const placed = placeStepEvents(batch, new Set(["q1", "q2"]), now);
    expect(placed.startedAt).toBe("2026-12-08T09:59:00.000Z");
    expect(placed.events.map((e) => [e.kind, e.q])).toEqual([
      ["open", undefined],
      ["view", "q1"],
      ["answer", "q1"],
      ["view", "q2"],
      ["end", undefined],
    ]);
    expect(placed.events[2]).toMatchObject({ at: "2026-12-08T09:59:08.000Z", ms: 7000 });
    // Never after the batch was sent.
    expect(placed.events[3]!.at).toBe("2026-12-08T10:00:00.000Z");
  });

  it("refuses answers, oversized batches and unknown devices", () => {
    const base = {
      formId: "11111111-1111-4111-8111-111111111111",
      versionId: "22222222-2222-4222-8222-222222222222",
      sessionId: "33333333-3333-4333-8333-333333333333",
      device: "phone",
      elapsed: 1000,
    };
    expect(
      StepBatch.safeParse({ ...base, events: [{ k: "view", q: "a b", at: 0 }] }).success,
    ).toBe(false);
    expect(
      StepBatch.safeParse({ ...base, device: "watch", events: [{ k: "open", at: 0 }] })
        .success,
    ).toBe(false);
    expect(
      StepBatch.safeParse({
        ...base,
        events: Array.from({ length: 41 }, () => ({ k: "open", at: 0 })),
      }).success,
    ).toBe(false);
    // An answer's value has nowhere to go: extra keys are dropped.
    const parsed = StepBatch.parse({
      ...base,
      events: [{ k: "answer", q: "q1", at: 0, value: "secret" }],
    });
    expect(JSON.stringify(parsed)).not.toContain("secret");
  });
});
