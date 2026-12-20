import {
  formatSliderAverage,
  formatSliderValue,
  histogram,
  sliderStats,
} from "@/domains/forms/slider";
import { topPicks } from "@/domains/choice-lists/model";
import { summarizeOutcomeCounts, type OutcomeChart } from "@/domains/quiz/outcomes";
import {
  summarizeQuizTimes,
  type AttemptTimesRow,
  type QuizTimesSummary,
} from "@/domains/quiz/analytics";
import { keptDefault } from "@/domains/forms/defaults";
import { questionNumbers } from "@/domains/forms/question-numbers";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { compileFormSchema, parseFormSchema } from "@/domains/forms/schema";
import type { CompiledFormV1 } from "@/domains/forms/schema/compile";
import type { Value } from "@/domains/forms/schema/logic-model";
import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";
import { isNpsQuestion } from "./nps";
import { hasAnswer } from "@/domains/logic/validate-answer";
import { walkForm } from "@/domains/logic/walk";
import { formatValue, RECALL_PATTERN } from "@/domains/logic/recall";
import { questionColumnLabel } from "./format";
import {
  SEARCH_JOIN,
  WAVE_JOIN,
  searchPattern,
  type AnswerFilter,
  type ResponseFilters,
  withOutcome,
  withSource,
} from "./dashboard";
import { yesNoLabels } from "@/domains/forms/toggles";
import { hasRecall, readableRecall } from "@/domains/logic/recall-pattern";
import { hiddenSince } from "@/domains/forms/hidden";

type Client = SupabaseClient<Database>;

/** The summary reads at most this many of the newest matching responses,
 * so a very large form can't turn one page view into an unbounded scan. */
export const SUMMARY_RESPONSE_LIMIT = 2000;
const FETCH_PAGE = 1000;
const ID_BATCH = 100;
const QUOTE_COUNT = 3;

type Base = {
  questionId: string;
  number: number;
  label: string;
  answered: number;
  /** Questions with a default (P1 spec 15): the share of answers that
   * are the default, 0–100. */
  keptDefault?: number;
  /** Hidden on the live form since this time (P1 spec 10). */
  hiddenSince?: string;
  /** Encrypted forms (P3 spec 38, HF-107): answers only the team's key
   * can read, which the counts above leave out. */
  encrypted?: number;
};

export type QuestionSummary =
  | (Base & { kind: "choice"; bars: { label: string; count: number; percent: number }[] })
  | (Base & {
      kind: "rating";
      scale: number;
      average: number | null;
      median: number | null;
      /** How many gave each value, 1 to `scale`. */
      counts: { value: number; count: number }[];
      /** Share (0–100) who gave one of the top two values. */
      topShare: number;
    })
  | (Base & {
      kind: "scale";
      min: number;
      max: number;
      counts: { value: number; count: number }[];
      average: number | null;
      /** Only for 0–10 scales: promoters (9–10) minus detractors (0–6). */
      nps: NpsResult | null;
    })
  | (Base & {
      kind: "number";
      average: number | null;
      min: number | null;
      max: number | null;
    })
  | (Base & {
      kind: "text";
      /** The newest answers, with when they were sent. */
      latest: { text: string; at: string | null }[];
      /** Email questions: how many different domains answered. */
      domains?: number;
    })
  | (Base & {
      kind: "matrix";
      columns: string[];
      /** Per row: how many chose each column (same order as `columns`). */
      rows: { label: string; answered: number; counts: number[] }[];
    })
  | (Base & {
      kind: "ranking";
      /** Best first: the average place each option got (1 = top). */
      items: {
        label: string;
        averageRank: number | null;
        first: number;
        ranked: number;
      }[];
    })
  | (Base & {
      kind: "slider";
      /** Formatted as the slider shows them ("₹25,00,000"). */
      average: string | null;
      median: string | null;
      min: string | null;
      max: string | null;
      /** Ten equal buckets from the slider's minimum to its maximum. */
      buckets: { label: string; count: number }[];
    })
  | (Base & { kind: "count" });

export type VariableSummary =
  | {
      variableId: string;
      name: string;
      kind: "number";
      count: number;
      average: number | null;
      min: number | null;
      max: number | null;
    }
  | {
      variableId: string;
      name: string;
      kind: "values";
      count: number;
      /** Most common values first (segments, grades, yes/no…). */
      bars: { label: string; count: number; percent: number }[];
    };

/** Logic results across responses (Phase 37): where people ended up and
 * what the form worked out for them. */
export type OutcomeSummary = {
  endings: { endingId: string; title: string; count: number; percent: number }[];
  variables: VariableSummary[];
};

export type ResponseSummary = {
  /** Completed responses the charts are based on. */
  total: number;
  /** True when more responses matched than SUMMARY_RESPONSE_LIMIT. */
  capped: boolean;
  questions: QuestionSummary[];
  outcomes: OutcomeSummary;
  /** A timed quiz (P3 spec 49): time per question, and how often each
   * ran out. */
  quizTimes?: QuizTimesSummary | null;
  /** An outcome quiz (P3 spec 56): how many got each outcome. Tests
   * aren't counted. */
  outcomeChart?: OutcomeChart | null;
};

/** Net Promoter Score (F-30): promoters answer 9–10, passives 7–8,
 * detractors 0–6; the score is the promoters' share minus the
 * detractors', from the raw counts (−100…100). Percentages are rounded
 * for display only. */
export type NpsResult = {
  score: number;
  promoters: number;
  passives: number;
  detractors: number;
  responses: number;
  /** Week by week (weeks starting Monday, UTC), oldest first. */
  trend?: { week: string; score: number; responses: number }[];
};

export function npsOf(numbers: number[]): NpsResult | null {
  const n = numbers.length;
  if (n === 0) return null;
  const promoters = numbers.filter((x) => x >= 9).length;
  const detractors = numbers.filter((x) => x <= 6).length;
  const passives = n - promoters - detractors;
  return {
    score: Math.round(((promoters - detractors) / n) * 100),
    promoters: Math.round((promoters / n) * 100),
    passives: Math.round((passives / n) * 100),
    detractors: Math.round((detractors / n) * 100),
    responses: n,
  };
}

/** Monday (UTC) of an instant's week, as YYYY-MM-DD. */
export function weekOf(iso: string): string {
  const d = new Date(iso);
  const day = (d.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day))
    .toISOString()
    .slice(0, 10);
}

/** NPS per week for the last `weeks` weeks that have answers. */
export function npsTrend(
  entries: { value: number; completedAt: string | null }[],
  weeks = 8,
): NonNullable<NpsResult["trend"]> {
  const byWeek = new Map<string, number[]>();
  for (const e of entries) {
    if (!e.completedAt) continue;
    const week = weekOf(e.completedAt);
    byWeek.set(week, [...(byWeek.get(week) ?? []), e.value]);
  }
  return [...byWeek.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-weeks)
    .map(([week, values]) => ({
      week,
      score: npsOf(values)!.score,
      responses: values.length,
    }));
}

const percent = (part: number, whole: number) =>
  whole === 0 ? 0 : Math.round((part / whole) * 100);

const mean = (values: number[]) =>
  values.length === 0 ? null : values.reduce((a, b) => a + b, 0) / values.length;

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

/**
 * Per-question summaries for a set of completed responses (Part 5,
 * Summary view). Questions come from the latest schema and are matched
 * to answers by their stable id, so answers given to an earlier version
 * of the same question still count. `answers` is newest response first,
 * which is the order text quotes are picked in.
 */
export function summarizeAnswers(
  schema: FormSchemaV1,
  answers: Map<string, unknown>[],
  /** When each response was submitted (same order), for trends. */
  completedAt: (string | null)[] = [],
  /** Questions hidden on the live form, and since when (P1 spec 10). */
  hiddenSinceById: ReadonlyMap<string, string> = new Map(),
): QuestionSummary[] {
  const summaries: QuestionSummary[] = [];
  const numbers = questionNumbers(schema.questions);

  for (const question of schema.questions) {
    const number = numbers.get(question.id);
    if (number === undefined || question.type === "statement") continue;

    const answered = answers.flatMap((a, i) => {
      const v = a.get(question.id);
      return hasAnswer(question, v) ? [{ value: v, at: completedAt[i] ?? null }] : [];
    });
    const values = answered.map((a) => a.value);
    const base: Base = {
      questionId: question.id,
      number,
      label: questionColumnLabel(question, schema.questions),
      answered: values.length,
      ...(hiddenSinceById.has(question.id)
        ? { hiddenSince: hiddenSinceById.get(question.id) }
        : {}),
    };
    if (question.default && answered.length > 0) {
      const kept = answered.filter(
        (a) => keptDefault(question, a.value, a.at?.slice(0, 10)) === true,
      ).length;
      base.keptDefault = Math.round((kept / answered.length) * 100);
    }
    // A checkbox (P1 spec 16): how many ticked it, of every response.
    const summary: QuestionSummary =
      question.type === "checkbox"
        ? {
            ...base,
            kind: "choice",
            bars: [
              {
                label: "Ticked",
                count: values.length,
                percent: percent(values.length, answers.length),
              },
            ],
          }
        : summarizeQuestion(asTemplate(question, schema), values, base, answered);
    if (summary.kind === "scale" && summary.nps) {
      summary.nps.trend = npsTrend(
        answers.flatMap((a, i) => {
          const v = a.get(question.id);
          return typeof v === "number"
            ? [{ value: v, completedAt: completedAt[i] ?? null }]
            : [];
        }),
      );
    }
    summaries.push(summary);
  }
  return summaries;
}

function summarizeQuestion(
  question: QuestionV1,
  values: unknown[],
  base: Base,
  /** The same answers with when each was sent, newest first. */
  timed: { value: unknown; at: string | null }[] = values.map((value) => ({
    value,
    at: null,
  })),
): QuestionSummary {
  switch (question.type) {
    case "single_select":
    case "multi_select":
    case "dropdown": {
      // Dependent dropdowns (P3 spec 57): by label, top 20 and Others.
      if (question.type === "dropdown" && question.settings.dependent) {
        const bars = topPicks(values).map((b) => ({
          ...b,
          percent: percent(b.count, values.length),
        }));
        return { ...base, kind: "choice", bars };
      }
      const counts = new Map<string, number>();
      let other = 0;
      for (const value of values) {
        for (const v of Array.isArray(value) ? value : [value]) {
          if (typeof v === "string" && v.startsWith("other:")) other += 1;
          else if (typeof v === "string") counts.set(v, (counts.get(v) ?? 0) + 1);
        }
      }
      const bars = question.settings.options.map((o) => ({
        label: o.label,
        count: counts.get(o.id) ?? 0,
        percent: percent(counts.get(o.id) ?? 0, values.length),
      }));
      if (other > 0) {
        bars.push({
          label: "Other",
          count: other,
          percent: percent(other, values.length),
        });
      }
      bars.sort((a, b) => b.count - a.count);
      return { ...base, kind: "choice", bars };
    }

    case "yes_no": {
      const yes = values.filter((v) => v === true).length;
      const no = values.filter((v) => v === false).length;
      // A switch reads "On" and "Off" (P1 spec 16).
      const words = yesNoLabels(question);
      return {
        ...base,
        kind: "choice",
        bars: [
          {
            label: words.yes,
            count: yes,
            percent: percent(yes, values.length),
          },
          {
            label: words.no,
            count: no,
            percent: percent(no, values.length),
          },
        ],
      };
    }

    case "rating": {
      const scale = question.settings.scale;
      const given = values.filter((v): v is number => typeof v === "number");
      const counts = Array.from({ length: scale }, (_, i) => ({
        value: i + 1,
        count: given.filter((v) => v === i + 1).length,
      }));
      const top = given.filter((v) => v >= scale - 1).length;
      return {
        ...base,
        kind: "rating",
        scale,
        average: mean(given),
        median: median(given),
        counts,
        topShare: percent(top, given.length),
      };
    }

    case "opinion_scale": {
      const { min, max } = question.settings;
      const numbers = values.filter((v): v is number => typeof v === "number");
      const counts = [];
      for (let value = min; value <= max; value += 1) {
        counts.push({ value, count: numbers.filter((n) => n === value).length });
      }
      // NPS only for a 0–10 scale that is one: the creator said so, or it
      // asks the NPS question (QA FC11-13).
      const isNps = isNpsQuestion(question);
      return {
        ...base,
        kind: "scale",
        min,
        max,
        counts,
        average: mean(numbers),
        nps: isNps ? npsOf(numbers) : null,
      };
    }

    case "slider": {
      // Average, median, lowest, highest and a 10-bucket histogram (P1
      // spec 4), in the slider's own format.
      const numbers = values.filter((v): v is number => typeof v === "number");
      const stats = sliderStats(numbers);
      const show = (n: number | null) =>
        n === null ? null : formatSliderValue(question.settings, n);
      return {
        ...base,
        kind: "slider",
        average:
          stats.average === null
            ? null
            : formatSliderAverage(question.settings, stats.average),
        median: show(stats.median),
        min: show(stats.min),
        max: show(stats.max),
        buckets: histogram(question.settings, numbers).map((b) => ({
          label: `${formatSliderValue({ ...question.settings, topIsOrMore: false }, b.from)}–${formatSliderValue(question.settings, b.to)}`,
          count: b.count,
        })),
      };
    }

    case "number": {
      const numbers = values.filter((v): v is number => typeof v === "number");
      return {
        ...base,
        kind: "number",
        average: mean(numbers),
        min: numbers.length ? Math.min(...numbers) : null,
        max: numbers.length ? Math.max(...numbers) : null,
      };
    }

    case "short_text":
    case "long_text":
    case "email":
    case "phone":
    case "url": {
      const texts = timed.filter(
        (a): a is { value: string; at: string | null } => typeof a.value === "string",
      );
      return {
        ...base,
        kind: "text",
        latest: texts.slice(0, QUOTE_COUNT).map((a) => ({ text: a.value, at: a.at })),
        domains:
          question.type === "email"
            ? new Set(
                texts
                  .map((a) => a.value.split("@")[1]?.trim().toLowerCase())
                  .filter(Boolean),
              ).size
            : undefined,
      };
    }

    case "matrix": {
      const { rows, columns } = question.settings;
      return {
        ...base,
        kind: "matrix",
        columns: columns.map((c) => c.label),
        rows: rows.map((row) => {
          const counts = columns.map(() => 0);
          let answered = 0;
          for (const value of values) {
            const cell = (value as Record<string, unknown>)[row.id];
            const chosen = Array.isArray(cell) ? cell : cell === undefined ? [] : [cell];
            if (chosen.length > 0) answered += 1;
            for (const id of chosen) {
              const at = columns.findIndex((c) => c.id === id);
              if (at !== -1) counts[at] += 1;
            }
          }
          return { label: row.label, answered, counts };
        }),
      };
    }

    case "ranking": {
      const items = question.settings.options.map((option) => {
        const places = values
          .map((v) => (Array.isArray(v) ? v.indexOf(option.id) : -1))
          .filter((at) => at !== -1);
        return {
          label: option.label,
          averageRank: places.length ? mean(places.map((at) => at + 1)) : null,
          first: places.filter((at) => at === 0).length,
          ranked: places.length,
        };
      });
      items.sort((a, b) => (a.averageRank ?? Infinity) - (b.averageRank ?? Infinity));
      return { ...base, kind: "ranking", items };
    }

    // Products (F-04): how many respondents ordered each item.
    case "products": {
      const bars = question.settings.items.map((item) => {
        const count = values.filter((v) => {
          const q =
            v && typeof v === "object" ? (v as Record<string, unknown>)[item.id] : 0;
          return typeof q === "number" && q > 0;
        }).length;
        return { label: item.label, count, percent: percent(count, values.length) };
      });
      bars.sort((a, b) => b.count - a.count);
      return { ...base, kind: "choice", bars };
    }

    default:
      return { ...base, kind: "count" };
  }
}

const VALUE_BARS = 8;

/** An ending's title with recall tokens named rather than filled in
 * ("Let's talk, [What's your name?]") — it's many people's ending. */
function readableTitle(schema: FormSchemaV1, endingId: string): string {
  const title = schema.endings.find((e) => e.id === endingId)?.title.trim();
  if (!title) return "A removed ending";
  return title.replace(RECALL_PATTERN, (_m, token: string) => {
    if (!token.startsWith("answer:")) return `[${token}]`;
    const label = schema.questions.find((q) => q.id === token.slice(7))?.label.trim();
    return `[${label || "an answer"}]`;
  });
}

/**
 * Endings reached and variable results, for responses already walked
 * (each with its own version, URL values and submission time). Endings
 * and variables are named from the latest schema by stable id; an ending
 * or variable since deleted is still counted, under a placeholder name.
 */
export function summarizeOutcomes(
  schema: FormSchemaV1,
  rows: { endingId: string | null; variables: Record<string, Value> }[],
): OutcomeSummary {
  const endingCounts = new Map<string, number>();
  for (const row of rows) {
    if (row.endingId)
      endingCounts.set(row.endingId, (endingCounts.get(row.endingId) ?? 0) + 1);
  }
  const reached = rows.filter((r) => r.endingId).length;
  const endingOrder = (id: string) => {
    const index = schema.endings.findIndex((e) => e.id === id);
    return index === -1 ? schema.endings.length : index;
  };
  const endings = [...endingCounts]
    .map(([endingId, count]) => ({
      endingId,
      title: readableTitle(schema, endingId),
      count,
      percent: percent(count, reached),
    }))
    // Most reached first; ties in the form's own ending order.
    .sort(
      (a, b) => b.count - a.count || endingOrder(a.endingId) - endingOrder(b.endingId),
    );

  const variables: VariableSummary[] = (schema.variables ?? []).map((v) => {
    const values = rows
      .map((r) => r.variables[v.id])
      .filter((x) => x !== null && x !== undefined && x !== "");
    if (v.type === "number") {
      const numbers = values.filter(
        (x): x is number => typeof x === "number" && Number.isFinite(x),
      );
      return {
        variableId: v.id,
        name: v.name,
        kind: "number",
        count: numbers.length,
        average: mean(numbers),
        min: numbers.length ? Math.min(...numbers) : null,
        max: numbers.length ? Math.max(...numbers) : null,
      };
    }
    const counts = new Map<string, number>();
    for (const value of values) {
      for (const item of v.type === "list" && Array.isArray(value) ? value : [value]) {
        const label = formatValue(item as Value);
        if (label) counts.set(label, (counts.get(label) ?? 0) + 1);
      }
    }
    return {
      variableId: v.id,
      name: v.name,
      kind: "values",
      count: values.length,
      bars: [...counts]
        .map(([label, count]) => ({
          label,
          count,
          percent: percent(count, values.length),
        }))
        .sort((a, b) => b.count - a.count)
        .slice(0, VALUE_BARS),
    };
  });
  return { endings, variables };
}

type CompletedRow = {
  id: string;
  ending_id: string | null;
  form_version_id: string;
  hidden_fields: unknown;
  completed_at: string | null;
  random_seed: string | null;
  outcome_key: string | null;
  outcome_points: unknown;
  encrypted_question_ids: string[] | null;
};

function storedHidden(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).filter(
      (e): e is [string, string] => typeof e[1] === "string",
    ),
  );
}

/** Since when each question hidden on the live form has been hidden
 * (P1 spec 10), from the published versions. */
async function loadHiddenSince(
  supabase: Client,
  formId: string,
): Promise<Map<string, string>> {
  const { data, error } = await supabase
    .from("form_versions")
    .select("published_at, questions:schema->questions")
    .eq("form_id", formId)
    .in("status", ["published", "archived"])
    .not("published_at", "is", null)
    .order("published_at", { ascending: false })
    .limit(50);
  if (error) throw error;
  const versions = (data ?? []).flatMap((v) =>
    Array.isArray(v.questions)
      ? [
          {
            publishedAt: v.published_at,
            questions: v.questions as unknown as Parameters<
              typeof hiddenSince
            >[0][number]["questions"],
          },
        ]
      : [],
  );
  return hiddenSince(versions);
}

/** Summary of a form's completed responses, with the table's filters. */
export async function getResponseSummary(
  supabase: Client,
  formId: string,
  filters: ResponseFilters,
): Promise<ResponseSummary> {
  const { data: latest, error: schemaError } = await supabase
    .from("form_versions")
    .select("schema")
    .eq("form_id", formId)
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (schemaError) throw schemaError;
  if (!latest) {
    return {
      total: 0,
      capped: false,
      questions: [],
      outcomes: { endings: [], variables: [] },
    };
  }
  const schema = parseFormSchema(latest.schema);
  const [{ total, rows, ids, byResponse }, hidden] = await Promise.all([
    loadCompletedAnswers(supabase, formId, filters),
    loadHiddenSince(supabase, formId),
  ]);

  return {
    total,
    capped: total > ids.length,
    questions: withEncryptedCounts(
      summarizeAnswers(
        schema,
        ids.map((id) => byResponse.get(id) ?? new Map()),
        rows.map((r) => r.completed_at),
        hidden,
      ),
      rows,
    ),
    outcomes: summarizeOutcomes(
      schema,
      await walkResponses(supabase, schema, rows, byResponse),
    ),
    quizTimes: schema.meta.quizTimer ? await loadQuizTimes(supabase, schema, ids) : null,
    outcomeChart: summarizeOutcomeCounts(schema, rows),
  };
}

/** Each question's count of encrypted answers (HF-107): stored only as
 * ciphertext, so the server can count them but never read them. */
export function withEncryptedCounts(
  questions: QuestionSummary[],
  rows: { encrypted_question_ids: string[] | null }[],
): QuestionSummary[] {
  const counts = new Map<string, number>();
  for (const row of rows)
    for (const id of row.encrypted_question_ids ?? [])
      counts.set(id, (counts.get(id) ?? 0) + 1);
  if (counts.size === 0) return questions;
  return questions.map((q) =>
    counts.has(q.questionId) ? { ...q, encrypted: counts.get(q.questionId) } : q,
  );
}

/** The attempts of these responses, read as the caller (P3 spec 49). */
async function loadQuizTimes(
  supabase: Client,
  schema: FormSchemaV1,
  ids: string[],
): Promise<QuizTimesSummary | null> {
  const attempts: AttemptTimesRow[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await supabase
      .from("quiz_attempts")
      .select("question_started, timed_out_questions, finished_at")
      .in("response_id", ids.slice(i, i + 200));
    if (error) throw error;
    attempts.push(...(data ?? []));
  }
  return attempts.length > 0 ? summarizeQuizTimes(schema, attempts) : null;
}

/**
 * The newest matching completed responses (up to SUMMARY_RESPONSE_LIMIT)
 * and their answers, read as the caller — shared by the summary and the
 * cross-tab so both count the same responses.
 */
export async function loadCompletedAnswers(
  supabase: Client,
  formId: string,
  filters: ResponseFilters,
): Promise<{
  total: number;
  rows: CompletedRow[];
  ids: string[];
  byResponse: Map<string, Map<string, unknown>>;
}> {
  // Newest matching completed responses, up to the limit.
  const rows: CompletedRow[] = [];
  let total = 0;
  for (let from = 0; from < SUMMARY_RESPONSE_LIMIT; from += FETCH_PAGE) {
    const { data, error, count } = await completedQuery(supabase, formId, filters)
      .order("completed_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, Math.min(from + FETCH_PAGE, SUMMARY_RESPONSE_LIMIT) - 1);
    if (error) throw error;
    total = count ?? total;
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < FETCH_PAGE) break;
  }

  const ids = rows.map((r) => r.id);
  const byResponse = new Map<string, Map<string, unknown>>(
    ids.map((id) => [id, new Map()]),
  );
  for (let i = 0; i < ids.length; i += ID_BATCH) {
    const batch = ids.slice(i, i + ID_BATCH);
    for (let from = 0; ; from += FETCH_PAGE) {
      const { data, error } = await supabase
        .from("answers")
        .select("response_id, question_id, value")
        .in("response_id", batch)
        .order("response_id")
        .order("question_id")
        .range(from, from + FETCH_PAGE - 1);
      if (error) throw error;
      for (const a of data ?? [])
        byResponse.get(a.response_id)?.set(a.question_id, a.value);
      if ((data?.length ?? 0) < FETCH_PAGE) break;
    }
  }

  return { total, rows, ids, byResponse };
}

/** Each response's variables, replayed with the version it was served
 * (schemas fetched once per version) — skipped when no version of the
 * form has variables. */
async function walkResponses(
  supabase: Client,
  latest: FormSchemaV1,
  rows: CompletedRow[],
  answers: Map<string, Map<string, unknown>>,
): Promise<{ endingId: string | null; variables: Record<string, Value> }[]> {
  if (!latest.variables?.length) {
    return rows.map((r) => ({ endingId: r.ending_id, variables: {} }));
  }
  const versionIds = [...new Set(rows.map((r) => r.form_version_id))];
  const compiled = new Map<string, CompiledFormV1 | null>();
  for (let i = 0; i < versionIds.length; i += ID_BATCH) {
    const { data, error } = await supabase
      .from("form_versions")
      .select("id, schema")
      .in("id", versionIds.slice(i, i + ID_BATCH));
    if (error) throw error;
    for (const v of data ?? []) {
      try {
        const parsed = parseFormSchema(v.schema);
        compiled.set(v.id, parsed.variables?.length ? compileFormSchema(parsed) : null);
      } catch {
        compiled.set(v.id, null);
      }
    }
  }
  return rows.map((r) => {
    const form = compiled.get(r.form_version_id);
    if (!form) return { endingId: r.ending_id, variables: {} };
    const walk = walkForm(form, Object.fromEntries(answers.get(r.id) ?? new Map()), {
      hidden: storedHidden(r.hidden_fields),
      now: r.completed_at ? new Date(r.completed_at) : undefined,
      seed: r.random_seed ?? undefined,
    });
    return { endingId: r.ending_id, variables: walk.variables };
  });
}

const COMPLETED_COLUMNS =
  "id, ending_id, form_version_id, hidden_fields, completed_at, random_seed, outcome_key, outcome_points, encrypted_question_ids";

function completedQuery(supabase: Client, formId: string, filters: ResponseFilters) {
  const answer: AnswerFilter | undefined = filters.answer;
  let select = answer
    ? `${COMPLETED_COLUMNS}, answer_match:answers!inner(question_id)`
    : COMPLETED_COLUMNS;
  if (filters.search) select = `${select}, ${SEARCH_JOIN}`;
  if (filters.wave) select = `${select}, ${WAVE_JOIN}`;
  let query = supabase
    .from("responses")
    .select(select, { count: "exact" })
    .eq("form_id", formId)
    .eq("status", "completed")
    .eq("is_test", false);
  if (filters.since) query = query.gte("completed_at", filters.since.toISOString());
  if (filters.endingId) query = query.eq("ending_id", filters.endingId);
  if (filters.outcome) query = withOutcome(query, filters.outcome);
  if (answer) {
    query = query
      .eq("answer_match.question_id", answer.questionId)
      .contains("answer_match.value", JSON.stringify(answer.value));
  }
  if (filters.search) {
    query = query.ilike("search_match.search_text", searchPattern(filters.search));
  }
  query = withSource(query, filters.source);
  if (filters.wave) query = query.eq("wave_match.send_id", filters.wave);
  return query.returns<CompletedRow[]>();
}

/** A choice question with piped labels named rather than filled in
 * (P1 spec 14): analytics counts by choice id, so a bar reads "New
 * listings in [Which area?]" — it stands for everyone's answer. */
function asTemplate(question: QuestionV1, schema: FormSchemaV1): QuestionV1 {
  if (
    (question.type !== "single_select" &&
      question.type !== "multi_select" &&
      question.type !== "dropdown") ||
    !question.settings.options.some((o) => hasRecall(o.label))
  )
    return question;
  return {
    ...question,
    settings: {
      ...question.settings,
      options: question.settings.options.map((o) => ({
        ...o,
        label: readableRecall(o.label, schema.questions),
      })),
    },
  } as QuestionV1;
}
