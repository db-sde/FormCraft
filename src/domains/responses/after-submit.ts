import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";
import type { EndingOutcome } from "@/domains/quiz/outcomes";
import type { EndingGame } from "@/domains/gamification/points";
import type { EndingReward } from "@/domains/gamification/play";
import { OTHER_PREFIX } from "@/domains/logic/validate-answer";
import { yesNoLabels } from "@/domains/forms/toggles";

type Client = SupabaseClient<Database>;

/**
 * What an ending can show after a response is in (template library
 * stage 3): a poll's live results, and a quiz's answer review. Both are
 * worked out on the server from the stored form; the browser only draws
 * them.
 */
export type EndingExtras = {
  pollResults?: PollResults;
  /** The form shows its results once it closes, not yet. */
  resultsLater?: boolean;
  review?: ReviewItem[];
  /** P2 spec 6: the respondent's link to change their answers. */
  editLink?: { url: string; expiresAt: string | null };
  /** P2 spec 6: shown after an edit ("Your changes are saved"). */
  changesSaved?: boolean;
  /** Outcome quizzes (P3 spec 56): the outcome the server scored. */
  outcome?: EndingOutcome;
  /** P3 spec 29: documents from the owner's templates to download. */
  documents?: EndingDocumentLink[];
  /** P3 spec 26: the approval status page for this response. */
  approvalStatus?: string;
  /** P3 spec 28: the respondent's signing link (they sign first). */
  signing?: string;
  /** Nobody signs after them (round-four retest). */
  signingAlone?: boolean;
  /** P3 spec 58: points and badges the server worked out. */
  game?: EndingGame;
  /** P3 spec 58: the reward game's result, drawn on the server. */
  reward?: EndingReward;
};

/** A document the ending page asks after (its own 24-hour link). */
export type EndingDocumentLink = {
  id: string;
  token: string;
  buttonText: string;
  format: "pdf" | "docx";
  /** The confirmation email carries it too. */
  emailed: boolean;
};

export type PollResults = {
  questions: {
    questionId: string;
    label: string;
    /** Responses that answered it. */
    answered: number;
    choices: { id: string; label: string; count: number; percent: number }[];
  }[];
};

export type ReviewItem = {
  questionId: string;
  /** The right option ids. */
  correct: string[];
  /** Whether this response got it right (all of them, for a checkbox
   * question). */
  right: boolean;
  explanation?: string;
};

/** Question types whose totals a poll shows. Free text never is. */
export const POLL_RESULT_TYPES = new Set<QuestionV1["type"]>([
  "single_select",
  "multi_select",
  "dropdown",
  "yes_no",
]);

/** The choice a stored "Other" answer counts under. */
const OTHER = "__other";

function choicesOf(question: QuestionV1): { id: string; label: string }[] {
  if (question.type === "yes_no") {
    const words = yesNoLabels(question);
    return [
      { id: "true", label: words.yes },
      { id: "false", label: words.no },
    ];
  }
  const options =
    "options" in question.settings && Array.isArray(question.settings.options)
      ? (question.settings.options as { id: string; label: string }[])
      : [];
  return options.map((o) => ({ id: o.id, label: o.label }));
}

/** The questions a poll shows totals for, in form order. */
export function pollQuestions(schema: FormSchemaV1): QuestionV1[] {
  return [...schema.questions]
    .sort((a, b) => a.order - b.order)
    .filter((q) => POLL_RESULT_TYPES.has(q.type) && choicesOf(q).length > 0);
}

/**
 * Totals per choice from counted rows (poll_counts): a row with a null
 * choice is how many answered the question. Every option is listed, in
 * the form's order, even with no votes; "Other" answers are one line.
 */
export function buildPollResults(
  schema: FormSchemaV1,
  rows: { question_id: string; choice: string | null; votes: number }[],
): PollResults {
  return {
    questions: pollQuestions(schema).map((q) => {
      const mine = rows.filter((r) => r.question_id === q.id);
      const answered = Number(mine.find((r) => r.choice === null)?.votes ?? 0);
      const count = (id: string) =>
        mine
          .filter((r) => r.choice !== null && r.choice === id)
          .reduce((n, r) => n + Number(r.votes), 0);
      const choices = choicesOf(q).map((c) => ({ ...c, count: count(c.id) }));
      const other = count(OTHER);
      if (other > 0) choices.push({ id: OTHER, label: "Other", count: other });
      return {
        questionId: q.id,
        label: q.label,
        answered,
        choices: choices.map((c) => ({
          ...c,
          percent: answered > 0 ? Math.round((c.count / answered) * 100) : 0,
        })),
      };
    }),
  };
}

/**
 * The form's totals so far: completed responses only, without previews
 * and suspected spam (CLAUDE.md rule 10). Counted in the database
 * (poll_counts, service role only), so a big poll never loads its
 * answers here.
 */
export async function pollResults(
  admin: Client,
  formId: string,
  schema: FormSchemaV1,
): Promise<PollResults> {
  const questions = pollQuestions(schema);
  if (questions.length === 0) return { questions: [] };
  const { data, error } = await admin.rpc("poll_counts", {
    p_form_id: formId,
    p_question_ids: questions.map((q) => q.id),
  });
  if (error) throw error;
  return buildPollResults(schema, data ?? []);
}

/** A stored answer's choice ids, as poll_counts counts them. */
export function answerChoices(value: unknown): string[] {
  const list = Array.isArray(value) ? value : value === undefined ? [] : [value];
  return list
    .filter((v) => typeof v === "string" || typeof v === "boolean")
    .map((v) =>
      typeof v === "string" && v.startsWith(OTHER_PREFIX) ? OTHER : String(v),
    );
}

/**
 * The answer review: each answered question that has right answers,
 * whether this response got it, and the explanation. Unanswered
 * (skipped or hidden) questions aren't listed.
 */
export function answerReview(
  schema: FormSchemaV1,
  answers: Record<string, unknown>,
): ReviewItem[] {
  const items: ReviewItem[] = [];
  for (const q of [...schema.questions].sort((a, b) => a.order - b.order)) {
    if (answers[q.id] === undefined || answers[q.id] === null) continue;
    const options =
      "options" in q.settings && Array.isArray(q.settings.options)
        ? (q.settings.options as { id: string; correct?: boolean }[])
        : [];
    const correct = options.filter((o) => o.correct).map((o) => o.id);
    if (correct.length === 0) continue;
    const picked = new Set(answerChoices(answers[q.id]));
    const right = picked.size === correct.length && correct.every((id) => picked.has(id));
    items.push({
      questionId: q.id,
      correct,
      right,
      ...(q.explanation ? { explanation: q.explanation } : {}),
    });
  }
  return items;
}

/** What the ending gets, for a form with these settings. */
export async function endingExtras(
  admin: Client,
  formId: string,
  schema: FormSchemaV1,
  answers: Record<string, unknown>,
): Promise<EndingExtras> {
  const extras: EndingExtras = {};
  if (schema.meta.answerReview) extras.review = answerReview(schema, answers);
  if (schema.meta.liveResults === "after_submit") {
    extras.pollResults = await pollResults(admin, formId, schema);
  } else if (schema.meta.liveResults === "after_close") {
    extras.resultsLater = true;
  }
  return extras;
}
