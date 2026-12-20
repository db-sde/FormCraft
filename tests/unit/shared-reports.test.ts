import { describe, expect, it, vi } from "vitest";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  cleanConfig,
  defaultConfig,
  defaultTitle,
  newReportSlug,
  parseEmailList,
  reportKind,
  SLUG_PATTERN,
  type ReportConfig,
} from "@/domains/reports/config";
import {
  buildReport,
  durationText,
  type SourceRow,
  type SourceStats,
} from "@/domains/reports/aggregate";

vi.mock("server-only", () => ({}));

/**
 * Shareable results reports (P2 spec 9), the pure parts: which questions
 * may be in a report, small groups, removed options, open text, and the
 * access cookies.
 */

const schema = {
  schemaVersion: 1,
  meta: { title: "Patient feedback" },
  theme: {
    primaryColor: "#2f6f62",
    backgroundColor: "#ffffff",
    fontFamily: "inter",
    buttonStyle: "rounded",
  },
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  logic: [],
  questions: [
    {
      id: "q_branch",
      type: "single_select",
      order: 0,
      label: "Which branch did you visit?",
      settings: {
        options: [
          { id: "kothrud", label: "Kothrud" },
          { id: "baner", label: "Baner" },
          { id: "aundh", label: "Aundh" },
        ],
      },
    },
    {
      id: "q_treat",
      type: "multi_select",
      order: 1,
      label: "What treatment did you have?",
      settings: {
        options: [
          { id: "clean", label: "Cleaning" },
          { id: "fill", label: "Fillings" },
          { id: "implant", label: "Implants" },
        ],
      },
    },
    {
      id: "q_nps",
      type: "opinion_scale",
      order: 2,
      label: "How likely are you to recommend us?",
      settings: { min: 0, max: 10, nps: true },
    },
    {
      id: "q_rate",
      type: "rating",
      order: 3,
      label: "How was your visit overall?",
      settings: { scale: 5 },
    },
    {
      id: "q_better",
      type: "long_text",
      order: 4,
      label: "What could we do better?",
      settings: {},
    },
    { id: "q_email", type: "email", order: 5, label: "Email", settings: {} },
    { id: "q_phone", type: "phone", order: 6, label: "Phone number", settings: {} },
    {
      id: "q_wait",
      type: "number",
      order: 7,
      label: "How long did you wait?",
      settings: {},
    },
  ],
} as unknown as FormSchemaV1;

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function row(n: number, answers: Record<string, unknown>): SourceRow {
  return {
    id: id(n),
    at: `2026-12-${String((n % 28) + 1).padStart(2, "0")}T10:00:00Z`,
    answers,
  };
}

function stats(completed: number, started = completed): SourceStats {
  return {
    completed,
    started,
    avgSeconds: 112,
    firstAt: null,
    lastAt: null,
    payments: { inr: 150000 },
  };
}

const config = (over: Partial<ReportConfig> = {}): ReportConfig => ({
  ...defaultConfig(schema),
  ...over,
});

describe("which questions can be in a report", () => {
  it("never email, phone or the other personal types", () => {
    for (const type of [
      "email",
      "phone",
      "contact_info",
      "address",
      "file_upload",
      "signature",
    ])
      expect(reportKind({ type } as never)).toBe("never");
    expect(reportKind({ type: "short_text" } as never)).toBe("text");
    expect(reportKind({ type: "single_select" } as never)).toBe("chart");
  });

  it("a new report has every chart-friendly question and no text", () => {
    expect(defaultConfig(schema).questions.map((q) => q.questionId)).toEqual([
      "q_branch",
      "q_treat",
      "q_nps",
      "q_rate",
      "q_wait",
    ]);
  });

  it("saving drops personal questions, duplicates and bad filters", () => {
    const cleaned = cleanConfig(
      config({
        questions: [
          { questionId: "q_email" },
          { questionId: "q_phone" },
          { questionId: "q_branch" },
          { questionId: "q_branch" },
          { questionId: "q_better", showText: true },
        ],
        viewerFilters: ["q_branch", "q_treat", "q_email"],
      }),
      schema,
    );
    expect(cleaned.questions).toEqual([
      { questionId: "q_branch" },
      { questionId: "q_better", showText: true },
    ]);
    // Only single-choice questions filter.
    expect(cleaned.viewerFilters).toEqual(["q_branch"]);
  });

  it("titles, links and email lists", () => {
    expect(defaultTitle("Patient feedback")).toBe("Results: Patient feedback");
    expect(defaultTitle("x".repeat(100)).length).toBeLessThanOrEqual(80);
    const slugs = new Set(Array.from({ length: 200 }, () => newReportSlug()));
    expect(slugs.size).toBe(200);
    for (const slug of slugs) expect(slug).toMatch(SLUG_PATTERN);
    expect(parseEmailList("A@Example.com, b@example.com\nnot-an-email")).toEqual({
      emails: ["a@example.com", "b@example.com"],
      invalid: ["not-an-email"],
    });
  });
});

describe("the report's numbers", () => {
  const rows = [
    ...Array.from({ length: 6 }, (_, i) =>
      row(i, {
        q_branch: "kothrud",
        q_treat: ["clean"],
        q_nps: 10,
        q_rate: 5,
        q_wait: 10,
      }),
    ),
    row(10, {
      q_branch: "baner",
      q_treat: ["clean", "implant"],
      q_nps: 3,
      q_rate: 2,
      q_wait: 30,
    }),
    row(11, { q_branch: "baner", q_treat: ["fill"], q_nps: 8, q_rate: 4 }),
    // An option the owner later removed.
    row(12, { q_branch: "old-branch", q_better: "Parking near Kothrud is hard" }),
  ];

  it("an option with a limit says how many places are taken", () => {
    const data = buildReport({
      schema,
      config: config(),
      rows,
      stats: stats(rows.length),
      filtered: false,
      capped: false,
      limits: new Map([["q_branch", new Map([["kothrud", { taken: 17, max: 20 }]])]]),
    });
    const branch = data.cards.find((c) => c.questionId === "q_branch");
    if (branch?.kind !== "bars") throw new Error("bars");
    expect(branch.bars.find((b) => b.label === "Kothrud")?.places).toEqual({
      taken: 17,
      max: 20,
    });
    expect(branch.bars.find((b) => b.label === "Baner")?.places).toBeUndefined();
  });

  it("a bar with 2 answers shows as fewer than 3, with no percentage", () => {
    const data = buildReport({
      schema,
      config: config(),
      rows,
      stats: stats(rows.length),
      filtered: false,
      capped: false,
    });
    const branch = data.cards.find((c) => c.questionId === "q_branch");
    expect(branch?.kind).toBe("bars");
    if (branch?.kind !== "bars") return;
    expect(branch.bars[0]).toMatchObject({ label: "Kothrud", count: 6, small: false });
    expect(branch.bars.find((b) => b.label === "Baner")).toEqual({
      label: "Baner",
      count: null,
      percent: null,
      small: true,
    });
    // Removed options with answers are named, not dropped.
    expect(branch.bars.some((b) => b.label === "(removed option)")).toBe(true);
    // Skipped counts everyone who didn't answer.
    expect(branch.answered + branch.skipped).toBe(rows.length);
  });

  it("with small groups shown, the real counts", () => {
    const data = buildReport({
      schema,
      config: config({ hideSmallGroups: false }),
      rows,
      stats: stats(rows.length),
      filtered: false,
      capped: false,
    });
    const branch = data.cards.find((c) => c.questionId === "q_branch");
    if (branch?.kind !== "bars") throw new Error("bars");
    expect(branch.bars.find((b) => b.label === "Baner")).toMatchObject({
      count: 2,
      small: false,
    });
  });

  it("multiple choice says people could pick more than one", () => {
    const data = buildReport({
      schema,
      config: config(),
      rows,
      stats: stats(rows.length),
      filtered: false,
      capped: false,
    });
    const treat = data.cards.find((c) => c.questionId === "q_treat");
    expect(treat).toMatchObject({ kind: "bars", multi: true });
  });

  it("NPS shows the score and its groups", () => {
    const data = buildReport({
      schema,
      config: config({ hideSmallGroups: false }),
      rows,
      stats: stats(rows.length),
      filtered: false,
      capped: false,
    });
    const nps = data.cards.find((c) => c.questionId === "q_nps");
    if (nps?.kind !== "scale" || !nps.nps) throw new Error("nps");
    // 6 promoters, 1 passive, 1 detractor of 8.
    expect(nps.nps.score).toBe(63);
    expect(nps.nps.promoters.count).toBe(6);
  });

  it("a filter that leaves 2 responses shows nothing but the notice", () => {
    const two = rows.slice(6, 8);
    const data = buildReport({
      schema,
      config: config(),
      rows: two,
      stats: stats(2),
      filtered: true,
      capped: false,
    });
    expect(data.notEnough).toBe(true);
    expect(data.cards).toEqual([]);
    expect(data.avgSeconds).toBeNull();
  });

  it("open text: off by default, the owner can hide one answer, ids never reach a viewer", () => {
    const off = buildReport({
      schema,
      config: config({ questions: [{ questionId: "q_better" }] }),
      rows,
      stats: stats(rows.length),
      filtered: false,
      capped: false,
    });
    // On in the report without its answers: a card with counts only,
    // never skipped (retest N-5), and no answer text.
    expect(off.cards).toHaveLength(1);
    expect(off.cards[0]).toMatchObject({ kind: "text", answers: [], countOnly: true });
    expect(JSON.stringify(off)).not.toContain("Parking near Kothrud is hard");
    const on = config({
      questions: [{ questionId: "q_better", showText: true, hiddenAnswerIds: [id(12)] }],
    });
    const viewer = buildReport({
      schema,
      config: on,
      rows,
      stats: stats(rows.length),
      filtered: false,
      capped: false,
    });
    expect(viewer.cards[0]).toMatchObject({ kind: "text", answers: [] });
    const owner = buildReport({
      schema,
      config: on,
      rows,
      stats: stats(rows.length),
      filtered: false,
      capped: false,
      forOwner: true,
    });
    expect(owner.cards[0]).toMatchObject({
      kind: "text",
      answers: [{ id: id(12), text: "Parking near Kothrud is hard", hidden: true }],
    });
    const shown = buildReport({
      schema,
      config: config({ questions: [{ questionId: "q_better", showText: true }] }),
      rows,
      stats: stats(rows.length),
      filtered: false,
      capped: false,
    });
    const json = JSON.stringify(shown);
    expect(json).toContain("Parking near Kothrud is hard");
    expect(json).not.toContain(id(12));
  });

  it("never carries a personal question's answers, even if one is in the config", () => {
    const data = buildReport({
      schema,
      config: config({
        questions: [{ questionId: "q_email" }, { questionId: "q_branch" }],
      }),
      rows: [row(1, { q_email: "priya@example.com", q_branch: "kothrud" })],
      stats: stats(1),
      filtered: false,
      capped: false,
    });
    expect(JSON.stringify(data)).not.toContain("priya@example.com");
    expect(data.cards.map((c) => c.questionId)).toEqual(["q_branch"]);
  });

  it("payment totals only when turned on; key numbers", () => {
    const off = buildReport({
      schema,
      config: config(),
      rows,
      stats: stats(9, 12),
      filtered: false,
      capped: false,
    });
    expect(off.payments).toBeNull();
    expect(off.completionRate).toBe(75);
    const on = buildReport({
      schema,
      config: config({ showPaymentTotal: true }),
      rows,
      stats: stats(9),
      filtered: false,
      capped: false,
    });
    expect(on.payments).toEqual([{ currency: "inr", amount: 150000 }]);
    expect(durationText(112)).toBe("1m 52s");
  });

  it("a question hidden on the form loses its card", () => {
    const data = buildReport({
      schema,
      config: config(),
      rows,
      stats: stats(rows.length),
      hidden: new Set(["q_rate"]),
      filtered: false,
      capped: false,
    });
    expect(data.cards.some((c) => c.questionId === "q_rate")).toBe(false);
  });
});

describe("access cookies", async () => {
  const { hasAccess, passwordCookie, emailCookie } =
    await import("@/domains/reports/access");
  const SECRET = "report-access-secret-for-tests";
  const base = {
    id: id(1),
    access: "password" as const,
    password_hash: "scrypt$a",
    allowed_emails: null,
  };

  it("a password cookie works until the password changes or it expires", () => {
    const now = Date.parse("2026-12-15T10:00:00Z");
    const cookie = passwordCookie(base, now, SECRET).value;
    expect(hasAccess(base, cookie, now, SECRET)).toBe(true);
    expect(hasAccess({ ...base, password_hash: "scrypt$b" }, cookie, now, SECRET)).toBe(
      false,
    );
    expect(hasAccess(base, cookie, now + 8 * 86_400_000, SECRET)).toBe(false);
    expect(hasAccess({ ...base, id: id(2) }, cookie, now, SECRET)).toBe(false);
    expect(hasAccess(base, undefined, now, SECRET)).toBe(false);
  });

  it("an email cookie stops when the address leaves the list", () => {
    const now = Date.now();
    const report = {
      ...base,
      access: "emails" as const,
      allowed_emails: ["sponsor@example.com"],
    };
    const cookie = emailCookie(report, "sponsor@example.com", now, SECRET).value;
    expect(hasAccess(report, cookie, now, SECRET)).toBe(true);
    expect(
      hasAccess(
        { ...report, allowed_emails: ["other@example.com"] },
        cookie,
        now,
        SECRET,
      ),
    ).toBe(false);
    // A password cookie doesn't open an emails report.
    expect(hasAccess(report, passwordCookie(base, now, SECRET).value, now, SECRET)).toBe(
      false,
    );
  });

  it("a link report needs nothing", () => {
    expect(hasAccess({ ...base, access: "link" }, undefined)).toBe(true);
  });
});
