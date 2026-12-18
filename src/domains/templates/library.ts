import { z } from "zod";
import type {
  Condition,
  Expr,
  RuleV1,
  VariableV1,
} from "@/domains/forms/schema/logic-model";
import type { AddressField } from "@/domains/forms/schema/question-types";
import type {
  EndingV1,
  FormSchemaV1,
  OptionV1,
  QuestionV1,
} from "@/domains/forms/schema/v1";
import { HAIKUFORM_DEFAULT } from "@/domains/themes/presets";

/**
 * The launch template library (haikuform.template/v1, 7 Dec 2026): 420
 * templates written in a neutral format, kept in content/template-library
 * and converted here into ordinary Haikuform forms. The format is in
 * content/template-library/SCHEMA.md; scripts/import-template-library.ts
 * writes the result to the `templates` table.
 *
 * Nothing here is special-cased at run time: a converted template is the
 * same schema a creator could build by hand (variables and rules for
 * quizzes, rules for jumps), and it passes the same validation as a
 * saved draft (tests/unit/template-library.test.ts runs every one).
 */

// --- the template format --------------------------------------------------

const Option = z.object({
  id: z.string(),
  label: z.string(),
  correct: z.boolean().optional(),
  outcome: z.string().optional(),
  points: z.number().optional(),
});

const Question = z
  .object({
    id: z.string(),
    type: z.enum([
      "statement",
      "short_text",
      "long_text",
      "email",
      "phone",
      "number",
      "multiple_choice",
      "checkboxes",
      "dropdown",
      "yes_no",
      "rating",
      "opinion_scale",
      "date",
      "date_range",
      "file_upload",
      "address",
      "consent",
      "payment",
      "booking",
      "audio",
    ]),
    title: z.string(),
    description: z.string().optional(),
    required: z.boolean().optional(),
    explanation: z.string().optional(),
    button: z.string().optional(),
    placeholder: z.string().optional(),
    max_length: z.number().optional(),
    default_country: z.string().optional(),
    min: z.number().optional(),
    max: z.number().optional(),
    unit: z.string().optional(),
    options: z.array(Option).optional(),
    allow_other: z.boolean().optional(),
    randomize: z.boolean().optional(),
    min_selected: z.number().optional(),
    max_selected: z.number().optional(),
    scale: z.number().optional(),
    labels: z
      .object({ min: z.string().optional(), max: z.string().optional() })
      .optional(),
    nps: z.boolean().optional(),
    include_time: z.boolean().optional(),
    accept: z.array(z.string()).optional(),
    max_mb: z.number().optional(),
    fields: z.array(z.string()).optional(),
    text: z.string().optional(),
    link_label: z.string().optional(),
    suggested_amounts: z.array(z.number()).optional(),
    max_seconds: z.number().optional(),
  })
  .loose();

const Ending = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string().optional(),
  button: z.object({ label: z.string(), url: z.string().nullable() }).optional(),
  score_range: z.tuple([z.number(), z.number()]).optional(),
  outcome: z.string().optional(),
});

/** Booking and event templates that end in a yes (P1 spec 17): a
 * booking, registration, RSVP, sign-up or ticket, not a cancellation,
 * reschedule or enquiry. */
function celebrates(t: { category: string; slug: string }): boolean {
  return (
    (t.category === "bookings" || t.category === "events") &&
    /booking|registration|rsvp|signup|ticket/.test(t.slug) &&
    !/cancel|reschedul|inquiry/.test(t.slug)
  );
}

export const LIBRARY_KINDS = ["form", "quiz", "poll"] as const;
export type LibraryKind = (typeof LIBRARY_KINDS)[number];

export const LibraryTemplate = z.object({
  schema: z.literal("haikuform.template/v1"),
  slug: z
    .string()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
    .max(60),
  title: z.string().min(1).max(60),
  kind: z.enum(LIBRARY_KINDS),
  category: z.string(),
  subcategory: z.string().optional(),
  description: z.string().max(200),
  tags: z.array(z.string()),
  estimated_minutes: z.number().int().min(1).max(15),
  featured: z.boolean().optional(),
  requires: z.array(z.string()).optional(),
  seo: z.object({
    title: z.string().max(60),
    meta_description: z.string().max(155),
    h1: z.string(),
    intro: z.string(),
  }),
  settings: z.object({
    layout: z.enum(["one_per_page", "all_on_one"]),
    progress_bar: z.boolean(),
    question_numbers: z.boolean(),
    auto_advance: z.boolean(),
  }),
  hidden_fields: z.array(z.string()).optional(),
  welcome: z.object({ title: z.string(), description: z.string(), button: z.string() }),
  questions: z.array(Question).min(1),
  logic: z
    .array(
      z.object({
        from: z.string(),
        when: z.object({
          op: z.enum(["is", "is_not", "contains", "gt", "lt", "gte", "lte", "answered"]),
          value: z.unknown().optional(),
        }),
        go_to: z.string(),
      }),
    )
    .optional(),
  scoring: z
    .union([
      z.object({
        mode: z.literal("graded"),
        points_per_correct: z.number().optional(),
        show_correct_answers: z.boolean().optional(),
      }),
      z.object({
        mode: z.literal("outcome"),
        outcomes: z.array(z.object({ id: z.string(), name: z.string() })).min(1),
      }),
    ])
    .optional(),
  poll: z
    .object({
      show_results: z.enum(["after_vote", "after_close", "never"]),
      one_vote_per_person: z.boolean(),
    })
    .optional(),
  endings: z.array(Ending).min(1),
});
export type LibraryTemplate = z.infer<typeof LibraryTemplate>;
type LibraryQuestion = LibraryTemplate["questions"][number];

/** What a gallery row stores beside the form itself. */
export type LibraryRow = {
  slug: string;
  title: string;
  kind: LibraryKind;
  category: string;
  subcategory: string | null;
  description: string;
  tags: string[];
  featured: boolean;
  requires: string[];
  estimatedMinutes: number;
  seo: LibraryTemplate["seo"];
  schema: FormSchemaV1;
};

// --- conversion --------------------------------------------------------------

const lit = (value: string | number | boolean): Expr => ({ type: "literal", value });
const answer = (questionId: string): Expr => ({ type: "answer", questionId });
const variable = (variableId: string): Expr => ({ type: "variable", variableId });

/** The score variable graded quizzes add to; recalled as {{score}}. */
const SCORE = "v_score";

/** `{{q3}}` (an answer) becomes the builder's `{{answer:q3}}`; `{{score}}`
 * stays, as it names the score variable. */
function recall(text: string): string {
  return text.replace(/\{\{(q\d+)\}\}/g, "{{answer:$1}}");
}
function recallOpt(text: string | undefined): string | undefined {
  return text === undefined || text.trim() === "" ? undefined : recall(text);
}

const ADDRESS_PART: Record<string, AddressField> = {
  line1: "line1",
  line2: "line2",
  city: "city",
  state: "state",
  postcode: "postalCode",
  country: "country",
};

/** Amounts are pitched for rupees (README); stored in paise. */
const PAYMENT_CURRENCY = "INR";
/** The price an owner replaces when no amount is suggested. */
const PLACEHOLDER_AMOUNT = 500;

function rupees(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}

function options(
  q: LibraryQuestion,
  t: LibraryTemplate,
  outcomeVariable: Map<string, string>,
): OptionV1[] {
  const graded = t.scoring?.mode === "graded";
  const perCorrect = (t.scoring?.mode === "graded" && t.scoring.points_per_correct) || 1;
  return (q.options ?? []).map((o): OptionV1 => {
    const option: OptionV1 = { id: o.id, label: o.label };
    if (graded && o.correct) {
      option.correct = true;
      option.scores = [{ variableId: SCORE, points: o.points ?? perCorrect }];
    }
    if (t.scoring?.mode === "outcome" && o.outcome) {
      const variableId = outcomeVariable.get(o.outcome);
      if (variableId) option.scores = [{ variableId, points: o.points ?? 1 }];
    }
    return option;
  });
}

/** A number's unit ("sq ft") said under the question when its wording
 * doesn't already: the number block has no unit of its own. */
function withUnit(q: LibraryQuestion): string | undefined {
  const description = recallOpt(q.description);
  if (!q.unit || q.title.toLowerCase().includes(q.unit.toLowerCase())) return description;
  const note = `Answer in ${q.unit}.`;
  return description ? `${description} ${note}` : note;
}

function convertQuestion(
  q: LibraryQuestion,
  order: number,
  t: LibraryTemplate,
  outcomeVariable: Map<string, string>,
  contact: { name?: string; email?: string },
): QuestionV1 {
  const base = {
    id: q.id,
    order,
    label: recall(q.title),
    description: recallOpt(q.description),
    required: q.required ?? false,
    // Shown with the answer review at the end (stage 3).
    ...(q.explanation ? { explanation: q.explanation.slice(0, 1000) } : {}),
  };
  switch (q.type) {
    case "statement":
      return {
        ...base,
        type: "statement",
        required: false,
        settings: { buttonLabel: q.button ?? "Continue" },
      };
    case "short_text":
    case "long_text":
      return {
        ...base,
        type: q.type,
        settings: {
          ...(q.placeholder ? { placeholder: q.placeholder } : {}),
          ...(q.max_length ? { maxLength: q.max_length } : {}),
        },
      };
    case "email":
      return { ...base, type: "email", settings: {} };
    case "phone":
      return {
        ...base,
        type: "phone",
        settings: { defaultCountry: (q.default_country ?? "IN").toUpperCase() },
      };
    case "number":
      return {
        ...base,
        description: withUnit(q),
        type: "number",
        settings: {
          ...(q.min !== undefined ? { min: q.min } : {}),
          ...(q.max !== undefined ? { max: q.max } : {}),
        },
      };
    case "multiple_choice":
      return {
        ...base,
        type: "single_select",
        settings: {
          options: options(q, t, outcomeVariable),
          allowOther: q.allow_other ?? false,
          ...(q.randomize ? { randomizeOptions: true } : {}),
        },
      };
    case "checkboxes":
      return {
        ...base,
        type: "multi_select",
        settings: {
          options: options(q, t, outcomeVariable),
          allowOther: q.allow_other ?? false,
          ...(q.randomize ? { randomizeOptions: true } : {}),
          ...(q.min_selected ? { minSelections: q.min_selected } : {}),
          ...(q.max_selected ? { maxSelections: q.max_selected } : {}),
        },
      };
    case "dropdown":
      return {
        ...base,
        type: "dropdown",
        settings: { options: options(q, t, outcomeVariable) },
      };
    case "yes_no":
      return { ...base, type: "yes_no", settings: {} };
    case "rating":
      return {
        ...base,
        type: "rating",
        settings: { scale: q.scale === 10 ? 10 : 5 },
      };
    case "opinion_scale":
      return {
        ...base,
        type: "opinion_scale",
        settings: {
          min: q.min ?? 0,
          max: q.max ?? 10,
          ...(q.labels?.min ? { leftLabel: q.labels.min } : {}),
          ...(q.labels?.max ? { rightLabel: q.labels.max } : {}),
          ...(q.nps ? { nps: true } : {}),
        },
      };
    case "date":
      return q.include_time
        ? { ...base, type: "datetime", settings: { hourCycle: "12" } }
        : { ...base, type: "date", settings: {} };
    case "date_range":
      return { ...base, type: "date_range", settings: { count: "days" } };
    case "file_upload":
      return {
        ...base,
        type: "file_upload",
        settings: {
          acceptedMimeTypes: q.accept?.length ? q.accept : ["image/*", "application/pdf"],
          maxSizeMb: Math.min(100, Math.max(1, Math.round(q.max_mb ?? 10))),
        },
      };
    case "address": {
      const fields = (
        q.fields ?? ["line1", "line2", "city", "state", "postcode", "country"]
      )
        .map((f) => ADDRESS_PART[f])
        .filter((f): f is AddressField => !!f);
      return {
        ...base,
        type: "address",
        settings: {
          fields,
          // Everything but the second line, when the question is required.
          requiredFields: q.required ? fields.filter((f) => f !== "line2") : [],
          autocomplete: {},
        },
      };
    }
    case "consent": {
      const link = q.link_label
        ? `\n\n${q.link_label}: [Add a link to your ${q.link_label.toLowerCase()}]`
        : "";
      return {
        ...base,
        type: "consent",
        settings: {
          kind: /privacy/i.test(q.link_label ?? "")
            ? "privacy"
            : /terms|rules|policy|guidelines|handbook|conduct/i.test(q.link_label ?? "")
              ? "terms"
              : "other",
          content: `${q.text ?? q.title}${link}`,
          acknowledgeLabel: "I agree",
        },
      };
    }
    case "payment": {
      // A fixed price per option (pay-what-you-want isn't offered): the
      // suggested amounts, or one placeholder price the owner sets.
      const amounts = q.suggested_amounts?.length
        ? q.suggested_amounts
        : [PLACEHOLDER_AMOUNT];
      // A product's name is plain text (no recall): a description that
      // recalls an answer ("Course materials for {{q1}}") names the
      // product by the question instead.
      const label =
        q.description && !/\{\{q\d+\}\}/.test(q.description) ? q.description : q.title;
      return {
        ...base,
        description: undefined,
        type: "products",
        settings: {
          currency: PAYMENT_CURRENCY,
          items: amounts.map((amount, i) => ({
            id: `item_${i + 1}`,
            label: amounts.length > 1 ? `${label}: ${rupees(amount)}` : label,
            price: amount * 100,
            maxQuantity: 1,
          })),
        },
      };
    }
    case "booking":
      // The owner links a booking type from the Bookings page; the
      // template's duration and buffer belong to that type.
      return {
        ...base,
        type: "booking",
        settings: {
          ...(contact.name ? { nameQuestionId: contact.name } : {}),
          ...(contact.email ? { emailQuestionId: contact.email } : {}),
        },
      };
    case "audio":
      return {
        ...base,
        type: "media",
        settings: {
          kind: "audio",
          maxSeconds: Math.min(300, Math.max(5, q.max_seconds ?? 60)),
        },
      };
  }
}

/** The jump rules: "when q3 is b, go to q6 (or an ending)". */
function jumpRules(t: LibraryTemplate, endingIds: Set<string>): RuleV1[] {
  const OP = {
    is: "eq",
    is_not: "neq",
    contains: "contains",
    gt: "gt",
    lt: "lt",
    gte: "gte",
    lte: "lte",
    answered: "is_not_empty",
  } as const;
  return (t.logic ?? []).map((rule, i): RuleV1 => {
    const op = OP[rule.when.op];
    const value = rule.when.value;
    const when: Condition =
      op === "is_not_empty"
        ? { type: "compare", left: answer(rule.from), op }
        : {
            type: "compare",
            left: answer(rule.from),
            op,
            right: lit(value as string | number | boolean),
          };
    return {
      id: `r_jump_${i + 1}`,
      on: { event: "question_answered", questionId: rule.from },
      when,
      then: [
        endingIds.has(rule.go_to)
          ? { type: "jump_to_ending", endingId: rule.go_to }
          : { type: "jump_to_question", questionId: rule.go_to },
      ],
    };
  });
}

/** Quizzes: a score with an ending per band (graded), or a count per
 * outcome with the highest one's ending (outcome; ties go to the first
 * outcome listed). */
function scoring(
  t: LibraryTemplate,
  outcomeVariable: Map<string, string>,
): { variables: VariableV1[]; rules: RuleV1[] } {
  if (t.scoring?.mode === "graded") {
    return {
      variables: [{ id: SCORE, name: "score", type: "number" }],
      rules: t.endings
        .filter((e) => e.score_range)
        .map((e): RuleV1 => ({
          id: `r_band_${e.id}`,
          name: `Score ${e.score_range![0]} to ${e.score_range![1]}`,
          on: { event: "form_completed" },
          when: {
            type: "compare",
            left: variable(SCORE),
            op: "between",
            right: lit(e.score_range![0]),
            right2: lit(e.score_range![1]),
          },
          then: [{ type: "jump_to_ending", endingId: e.id }],
        })),
    };
  }
  if (t.scoring?.mode === "outcome") {
    const variables = t.scoring.outcomes.map((o): VariableV1 => ({
      id: outcomeVariable.get(o.id)!,
      name: variableNameFor(o.id),
      type: "number",
      description: o.name,
    }));
    const candidates = t.scoring.outcomes.flatMap((o) => {
      const ending = t.endings.find((e) => e.outcome === o.id);
      return ending
        ? [{ variableId: outcomeVariable.get(o.id)!, endingId: ending.id }]
        : [];
    });
    return {
      variables,
      rules: [
        {
          id: "r_outcome",
          name: "Show the top outcome",
          on: { event: "form_completed" },
          then: [{ type: "go_to_highest", candidates }],
        },
      ],
    };
  }
  return { variables: [], rules: [] };
}

/** A variable name from an outcome id ("deep-focus" → "deep_focus"). */
function variableNameFor(outcomeId: string): string {
  const name = outcomeId
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return /^[a-z]/.test(name) ? name.slice(0, 40) : `o_${name}`.slice(0, 40);
}

/** The first question that asks for a name, and the first email: a
 * booking's contact details. */
function contactQuestions(t: LibraryTemplate): { name?: string; email?: string } {
  return {
    name: t.questions.find((q) => q.type === "short_text" && /\bname\b/i.test(q.title))
      ?.id,
    email: t.questions.find((q) => q.type === "email")?.id,
  };
}

/** A hidden field's name as the form model allows it. */
function hiddenName(name: string): string | null {
  const clean = name.toLowerCase().replace(/[^a-z0-9_]/g, "_");
  return /^[a-z][a-z0-9_]{0,39}$/.test(clean) ? clean : null;
}

export function convertLibraryTemplate(raw: unknown): LibraryRow {
  const t = LibraryTemplate.parse(raw);
  const outcomeVariable = new Map(
    t.scoring?.mode === "outcome"
      ? t.scoring.outcomes.map((o) => [o.id, `v_${variableNameFor(o.id)}`] as const)
      : [],
  );
  const contact = contactQuestions(t);
  const endingIds = new Set(t.endings.map((e) => e.id));

  const welcome: QuestionV1 = {
    id: "q_welcome",
    type: "welcome_screen",
    order: 0,
    label: t.welcome.title,
    description: t.welcome.description || undefined,
    required: false,
    settings: { buttonLabel: t.welcome.button },
  };
  const questions = [
    welcome,
    ...t.questions.map((q, i) => convertQuestion(q, i + 1, t, outcomeVariable, contact)),
  ];

  // The first ending is the default: a graded quiz's lowest band, an
  // outcome quiz's first outcome, a form's only ending.
  const endings: EndingV1[] = t.endings.map((e, i) => ({
    id: e.id,
    title: recall(e.title),
    description: recallOpt(e.description),
    ...(e.button?.label && e.button.url ? { buttonLabel: e.button.label } : {}),
    isDefault: i === 0,
    // A booking's or sign-up's first ending celebrates with confetti (P1
    // spec 17); waitlists, "not coming" and the rest keep the tick.
    ...(i === 0 && celebrates(t) ? { celebration: { kind: "confetti" as const } } : {}),
  }));

  const quiz = scoring(t, outcomeVariable);
  const hiddenFields = (t.hidden_fields ?? [])
    .map(hiddenName)
    .filter((n): n is string => !!n)
    .map((name) => ({ name }));
  const rules = [...jumpRules(t, endingIds), ...quiz.rules];

  const schema: FormSchemaV1 = {
    schemaVersion: 1,
    meta: {
      title: t.title,
      description: t.description,
      layout: t.settings.layout === "all_on_one" ? "classic" : "conversational",
      autoAdvance: t.settings.auto_advance,
      // Polls (stage 3): results after voting or once closed; one vote
      // per person is per browser.
      ...(t.poll?.show_results === "after_vote"
        ? { liveResults: "after_submit" as const }
        : t.poll?.show_results === "after_close"
          ? { liveResults: "after_close" as const }
          : {}),
      ...(t.poll?.one_vote_per_person ? { oneResponsePerPerson: true } : {}),
      // Graded quizzes: the right answers and explanations at the end.
      ...(t.scoring?.mode === "graded" && t.scoring.show_correct_answers
        ? { answerReview: true }
        : {}),
    },
    theme: {
      ...HAIKUFORM_DEFAULT,
      preset: "haikuform",
      showProgress: t.settings.progress_bar,
    },
    endings,
    questions,
    logic: [],
    ...(quiz.variables.length ? { variables: quiz.variables } : {}),
    ...(rules.length ? { rules } : {}),
    ...(hiddenFields.length ? { hiddenFields } : {}),
  };

  return {
    slug: t.slug,
    title: t.title,
    kind: t.kind,
    category: t.category,
    subcategory: t.subcategory ?? null,
    description: t.description,
    tags: t.tags,
    featured: t.featured ?? false,
    requires: t.requires ?? [],
    estimatedMinutes: t.estimated_minutes,
    seo: t.seo,
    schema,
  };
}
