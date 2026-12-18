import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  analyzeLogic,
  compileFormSchema,
  parseFormSchema,
  validateSemantics,
} from "@/domains/forms/schema";
import { walkForm } from "@/domains/logic";
import { convertLibraryTemplate } from "@/domains/templates/library";
import { TEMPLATE_CATEGORIES, categoryName } from "@/domains/templates/categories";
import { templateCardFields } from "@/domains/templates/queries";

/**
 * The template library (website/src/data/templates-v2): every one of
 * the 939 (the v2 library, 18 Dec 2026) converts into a form that passes the same validation as a
 * saved draft, and every quiz scores the way its endings say.
 */
type Raw = {
  slug: string;
  kind: "form" | "quiz" | "poll";
  category: string;
  featured?: boolean;
  questions: {
    id: string;
    type: string;
    options?: { id: string; correct?: boolean; outcome?: string }[];
  }[];
  scoring?:
    { mode: "graded" } | { mode: "outcome"; outcomes: { id: string; name: string }[] };
  endings: { id: string; score_range?: [number, number]; outcome?: string }[];
  logic?: { from: string; when: { op: string; value?: unknown }; go_to: string }[];
};

const ROOT = join(
  __dirname,
  "..",
  "..",
  "website",
  "src",
  "data",
  "templates-v2",
  "templates",
);
const library: Raw[] = readdirSync(ROOT).flatMap((dir) =>
  readdirSync(join(ROOT, dir)).map(
    (file) => JSON.parse(readFileSync(join(ROOT, dir, file), "utf8")) as Raw,
  ),
);

function compiled(raw: Raw) {
  const schema = parseFormSchema(convertLibraryTemplate(raw).schema);
  validateSemantics(schema);
  return compileFormSchema(schema);
}

/** Something acceptable for a question that isn't scored. */
function filler(type: string): unknown {
  if (type === "email") return "someone@example.com";
  if (type === "phone") return "+919876543210";
  if (type === "consent") return { acknowledged: true };
  return "An answer";
}

describe("template library", () => {
  it("has the 939 templates of the v2 library, in its 22 categories", () => {
    expect(library).toHaveLength(939);
    const count = (kind: Raw["kind"]) => library.filter((t) => t.kind === kind).length;
    expect([count("form"), count("quiz"), count("poll")]).toEqual([751, 129, 59]);
    expect(new Set(library.map((t) => t.slug)).size).toBe(939);
    const ids = new Set(TEMPLATE_CATEGORIES.map((c) => c.id));
    expect(TEMPLATE_CATEGORIES).toHaveLength(22);
    expect(library.every((t) => ids.has(t.category))).toBe(true);
    expect(library.filter((t) => t.featured)).toHaveLength(44);
    expect(categoryName("sales-quotes")).toBe("Sales & quotes");
    expect(categoryName("Quizzes & logic")).toBe("Quizzes & logic");
  });

  it("every template is a valid form; only booking types are left to the owner", () => {
    const issues = new Map<string, number>();
    for (const raw of library) {
      for (const issue of analyzeLogic(compiled(raw).schema))
        issues.set(issue.code, (issues.get(issue.code) ?? 0) + 1);
    }
    expect(Object.fromEntries(issues)).toEqual({ booking_without_type: 51 });
  });

  it("graded quizzes: all right is the top band, all wrong the bottom", () => {
    const graded = library.filter((t) => t.scoring?.mode === "graded");
    expect(graded).toHaveLength(50);
    for (const raw of graded) {
      const quiz = compiled(raw);
      const right: Record<string, unknown> = {};
      const wrong: Record<string, unknown> = {};
      let max = 0;
      for (const q of raw.questions) {
        if (!q.options) {
          right[q.id] = wrong[q.id] = filler(q.type);
          continue;
        }
        const correct = q.options.filter((o) => o.correct);
        max += correct.length;
        right[q.id] = correct[0]!.id;
        wrong[q.id] = q.options.find((o) => !o.correct)!.id;
      }
      const band = (score: number) =>
        raw.endings.find((e) => e.score_range![0] <= score && score <= e.score_range![1])!
          .id;
      expect(walkForm(quiz, right).endingId, raw.slug).toBe(band(max));
      expect(walkForm(quiz, wrong).endingId, raw.slug).toBe(band(0));
    }
  });

  it("outcome quizzes: answering for one outcome shows its ending", () => {
    const outcome = library.filter((t) => t.scoring?.mode === "outcome");
    expect(outcome).toHaveLength(79);
    for (const raw of outcome) {
      const quiz = compiled(raw);
      const scoring = raw.scoring as { outcomes: { id: string }[] };
      for (const o of scoring.outcomes) {
        const answers: Record<string, unknown> = {};
        const tally: Record<string, number> = {};
        for (const q of raw.questions) {
          // No option for this outcome: one that doesn't jump straight to
          // another ending (the deodorant quiz sends very sensitive skin
          // to its fragrance-free result from the first question; the lawn
          // quiz sends every new lawn but one to its starter feed).
          const rules = (raw.logic ?? []).filter((l) => l.from === q.id);
          const jumps = new Set(
            (q.options ?? [])
              .filter((x) =>
                rules.some((l) =>
                  l.when.op === "is_not" ? x.id !== l.when.value : x.id === l.when.value,
                ),
              )
              .map((x) => x.id),
          );
          // Spread across the other outcomes, so none ties with this one.
          const spare = (q.options ?? [])
            .filter((x) => !jumps.has(x.id))
            .sort(
              (a, b) => (tally[a.outcome ?? ""] ?? 0) - (tally[b.outcome ?? ""] ?? 0),
            );
          const pick =
            q.options?.find((x) => x.outcome === o.id) ?? spare[0] ?? q.options?.[0];
          if (pick?.outcome) tally[pick.outcome] = (tally[pick.outcome] ?? 0) + 1;
          answers[q.id] = pick ? pick.id : filler(q.type);
        }
        expect(walkForm(quiz, answers).endingId, `${raw.slug} ${o.id}`).toBe(
          raw.endings.find((e) => e.outcome === o.id)!.id,
        );
      }
    }
  });

  it("maps the format onto Haikuform's blocks", () => {
    const find = (slug: string) => {
      const raw = library.find((t) => t.slug === slug)!;
      return convertLibraryTemplate(raw).schema;
    };
    const quiz = find("world-capitals-quiz");
    expect(quiz.questions[0]).toMatchObject({ type: "welcome_screen", order: 0 });
    expect(quiz.variables).toEqual([{ id: "v_score", name: "score", type: "number" }]);
    expect(quiz.endings[0]).toMatchObject({ title: "You scored {{score}} out of 8" });

    // Answers recalled as {{q1}} become the builder's {{answer:q1}}.
    const recalled = library
      .map((t) => JSON.stringify(convertLibraryTemplate(t).schema))
      .join("\n");
    expect(recalled).not.toMatch(/\{\{q\d+\}\}/);
    expect(recalled).toContain("{{answer:q");

    // Payment becomes the order block, in rupees; audio, a recording.
    const payments = library.flatMap((t) =>
      convertLibraryTemplate(t).schema.questions.filter((q) => q.type === "products"),
    );
    expect(payments).toHaveLength(55);
    expect(
      payments.every((q) => q.type === "products" && q.settings.currency === "INR"),
    ).toBe(true);
    const media = library.flatMap((t) =>
      convertLibraryTemplate(t).schema.questions.filter((q) => q.type === "media"),
    );
    expect(media).toHaveLength(3);
  });

  it("stores what a gallery card draws", () => {
    const raw = library.find((t) => t.slug === "world-capitals-quiz")!;
    const card = templateCardFields(convertLibraryTemplate(raw).schema);
    expect(card.questionCount).toBe(8);
    expect(card.preview.question).toBe("What is the capital of Australia?");
    expect(card.preview.chips.slice(0, 2)).toEqual(["Sydney", "Canberra"]);
  });
});
