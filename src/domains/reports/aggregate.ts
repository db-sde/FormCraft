import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";
import { topPicks } from "@/domains/choice-lists/model";
import { summarizeOutcomeCounts } from "@/domains/quiz/outcomes";
import {
  formatSliderAverage,
  formatSliderValue,
  histogram,
  sliderStats,
} from "@/domains/forms/slider";
import { yesNoLabels } from "@/domains/forms/toggles";
import { hasAnswer } from "@/domains/logic/validate-answer";
import { questionColumnLabel } from "@/domains/responses/format";
import { isNpsQuestion } from "@/domains/responses/nps";
import { weekOf } from "@/domains/responses/summary";
import { reportKind, SMALL_GROUP, TEXT_ANSWERS, type ReportConfig } from "./config";

/**
 * Shareable results reports (P2 spec 9): from the answers the server read
 * (report_source) to the cards a viewer sees. Pure. What leaves here is
 * aggregates only: counts, percentages, averages and, where the owner
 * turned them on, open-text answers. With "hide small groups" every count
 * of 1 or 2 becomes "Fewer than 3" and loses its percentage, so a filter
 * can't single out one person's answer.
 */

export type SourceRow = {
  id: string;
  at: string;
  answers: Record<string, unknown>;
  /** An outcome quiz (P3 spec 56): once scored, its outcome's key (null:
   * no clear outcome). */
  outcome?: { key: string | null } | null;
};
export type SourceStats = {
  completed: number;
  started: number;
  avgSeconds: number | null;
  firstAt: string | null;
  lastAt: string | null;
  payments: Record<string, number>;
};

/** A count as shown: null with `small` when hidden as "Fewer than 3". */
export type Shown = { count: number | null; percent: number | null; small: boolean };
export type Bar = Shown & {
  label: string;
  /** Places taken of the option's limit (P2 spec 12), across the whole
   * form: "17 of 20 places taken". */
  places?: { taken: number; max: number };
};

/** Option limits by question, then option id. */
export type OptionLimits = ReadonlyMap<
  string,
  ReadonlyMap<string, { taken: number; max: number }>
>;

type CardBase = {
  questionId: string;
  title: string;
  answered: number;
  skipped: number;
};

export type ReportCard =
  | (CardBase & { kind: "bars"; multi: boolean; bars: Bar[] })
  | (CardBase & { kind: "rating"; average: number | null; bars: Bar[] })
  | (CardBase & {
      kind: "scale";
      average: number | null;
      bars: Bar[];
      nps: {
        score: number;
        promoters: Shown;
        passives: Shown;
        detractors: Shown;
      } | null;
    })
  | (CardBase & {
      kind: "stats";
      average: string | null;
      median: string | null;
      min: string | null;
      max: string | null;
      buckets: Bar[];
    })
  | (CardBase & { kind: "dates"; per: "day" | "week"; bars: Bar[] })
  | (CardBase & {
      kind: "ranking";
      items: { label: string; averageRank: number | null }[];
    })
  | (CardBase & {
      kind: "matrix";
      columns: string[];
      rows: { label: string; answered: number; cells: Shown[] }[];
    })
  | (CardBase & {
      kind: "text";
      /** `id` (the response's) only in the owner's copy, to hide one. */
      answers: { id?: string; text: string; hidden?: boolean }[];
      /** On in the report, with "Show the latest answers" off: the card
       * gives its counts only (retest N-5). */
      countOnly?: boolean;
    });

export type ReportData = {
  /** Completed responses the report is based on. */
  total: number;
  /** More matched than the report reads (MAX_REPORT_RESPONSES). */
  capped: boolean;
  /** Share (0–100) of people who started and finished. */
  completionRate: number | null;
  avgSeconds: number | null;
  /** Paid totals by currency (minor units), when the owner shows them. */
  payments: { currency: string; amount: number }[] | null;
  /** A viewer filter left fewer than 3 responses: nothing else shown. */
  notEnough: boolean;
  firstAt: string | null;
  lastAt: string | null;
  cards: ReportCard[];
  /** An outcome quiz (P3 spec 56): how many got each outcome. */
  outcomes?: Bar[] | null;
};

const REMOVED = "(removed option)";

function percent(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}

function shown(count: number, whole: number, hideSmall: boolean): Shown {
  if (hideSmall && count > 0 && count < SMALL_GROUP)
    return { count: null, percent: null, small: true };
  return { count, percent: percent(count, whole), small: false };
}

function mean(values: number[]): number | null {
  if (!values.length) return null;
  return Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10;
}

function numberText(n: number | null): string | null {
  if (n === null) return null;
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 1 }).format(n);
}

function choiceBars(
  question: QuestionV1 & { type: "single_select" | "multi_select" | "dropdown" },
  values: unknown[],
  hideSmall: boolean,
  limits?: ReadonlyMap<string, { taken: number; max: number }>,
): Bar[] {
  // Dependent dropdowns (P3 spec 57): by label, top 20 and Others.
  if (question.type === "dropdown" && question.settings.dependent) {
    return topPicks(values).map((b) => ({
      label: b.label,
      ...shown(b.count, values.length, hideSmall),
    }));
  }
  const labels = new Map(question.settings.options.map((o) => [o.id, o.label]));
  const counts = new Map<string, number>();
  let other = 0;
  let removed = 0;
  for (const value of values) {
    const picked = Array.isArray(value) ? value : [value];
    let sawRemoved = false;
    for (const v of picked) {
      if (typeof v !== "string") continue;
      if (v.startsWith("other:")) other += 1;
      else if (labels.has(v)) counts.set(v, (counts.get(v) ?? 0) + 1);
      else if (!sawRemoved) {
        removed += 1;
        sawRemoved = true;
      }
    }
  }
  const raw: { label: string; count: number; places?: { taken: number; max: number } }[] =
    question.settings.options.map((o) => ({
      label: o.label,
      count: counts.get(o.id) ?? 0,
      places: limits?.get(o.id),
    }));
  raw.sort((a, b) => b.count - a.count);
  if (other > 0) raw.push({ label: "Other", count: other });
  if (removed > 0) raw.push({ label: REMOVED, count: removed });
  return raw.map((b) => ({
    label: b.label,
    ...shown(b.count, values.length, hideSmall),
    ...(b.places ? { places: b.places } : {}),
  }));
}

function numberBuckets(numbers: number[], hideSmall: boolean): Bar[] {
  if (!numbers.length) return [];
  const min = Math.min(...numbers);
  const max = Math.max(...numbers);
  if (min === max)
    return [
      { label: numberText(min)!, ...shown(numbers.length, numbers.length, hideSmall) },
    ];
  const buckets = histogram({ min, max }, numbers, Math.min(10, numbers.length));
  return buckets.map((b) => ({
    label: `${numberText(b.from)}–${numberText(b.to)}`,
    ...shown(b.count, numbers.length, hideSmall),
  }));
}

function median(values: number[]): number | null {
  return sliderStats(values).median;
}

function dateBars(
  values: unknown[],
  hideSmall: boolean,
): { per: "day" | "week"; bars: Bar[] } {
  const days = values
    .filter((v): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}/.test(v))
    .map((v) => v.slice(0, 10))
    .sort();
  if (!days.length) return { per: "day", bars: [] };
  const span = (Date.parse(days[days.length - 1]!) - Date.parse(days[0]!)) / 86_400_000;
  const per = span > 31 ? "week" : "day";
  const counts = new Map<string, number>();
  for (const day of days) {
    const key = per === "week" ? weekOf(`${day}T00:00:00Z`) : day;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const fmt = new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  return {
    per,
    bars: [...counts.entries()].map(([key, count]) => ({
      label:
        per === "week"
          ? `Week of ${fmt.format(new Date(`${key}T00:00:00Z`))}`
          : fmt.format(new Date(`${key}T00:00:00Z`)),
      ...shown(count, days.length, hideSmall),
    })),
  };
}

function card(
  question: QuestionV1,
  schema: FormSchemaV1,
  rows: SourceRow[],
  config: ReportConfig,
  forOwner: boolean,
  limits?: OptionLimits,
): ReportCard | null {
  const hideSmall = config.hideSmallGroups;
  const answered = rows.filter((r) => hasAnswer(question, r.answers[question.id]));
  const values = answered.map((r) => r.answers[question.id]);
  const base: CardBase = {
    questionId: question.id,
    title: questionColumnLabel(question, schema.questions),
    answered: values.length,
    skipped: rows.length - values.length,
  };

  switch (question.type) {
    case "single_select":
    case "dropdown":
    case "multi_select":
      return {
        ...base,
        kind: "bars",
        multi: question.type === "multi_select",
        bars: choiceBars(question, values, hideSmall, limits?.get(question.id)),
      };
    case "yes_no": {
      const words = yesNoLabels(question);
      const yes = values.filter((v) => v === true).length;
      const no = values.filter((v) => v === false).length;
      return {
        ...base,
        kind: "bars",
        multi: false,
        bars: [
          { label: words.yes, ...shown(yes, values.length, hideSmall) },
          { label: words.no, ...shown(no, values.length, hideSmall) },
        ],
      };
    }
    case "rating": {
      const scale = question.settings.scale;
      const given = values.filter((v): v is number => typeof v === "number");
      const bars: Bar[] = [];
      for (let v: number = scale; v >= 1; v -= 1) {
        bars.push({
          label: `${v} ${v === 1 ? "star" : "stars"}`,
          ...shown(given.filter((g) => g === v).length, given.length, hideSmall),
        });
      }
      return { ...base, kind: "rating", average: mean(given), bars };
    }
    case "opinion_scale": {
      const { min, max } = question.settings;
      const numbers = values.filter((v): v is number => typeof v === "number");
      const bars: Bar[] = [];
      for (let v = min; v <= max; v += 1) {
        bars.push({
          label: String(v),
          ...shown(numbers.filter((n) => n === v).length, numbers.length, hideSmall),
        });
      }
      let nps = null;
      if (isNpsQuestion(question) && numbers.length) {
        const promoters = numbers.filter((n) => n >= 9).length;
        const detractors = numbers.filter((n) => n <= 6).length;
        const passives = numbers.length - promoters - detractors;
        nps = {
          score: Math.round(((promoters - detractors) / numbers.length) * 100),
          promoters: shown(promoters, numbers.length, hideSmall),
          passives: shown(passives, numbers.length, hideSmall),
          detractors: shown(detractors, numbers.length, hideSmall),
        };
      }
      return { ...base, kind: "scale", average: mean(numbers), bars, nps };
    }
    case "slider": {
      const numbers = values.filter((v): v is number => typeof v === "number");
      const stats = sliderStats(numbers);
      const show = (n: number | null) =>
        n === null ? null : formatSliderValue(question.settings, n);
      return {
        ...base,
        kind: "stats",
        average:
          stats.average === null
            ? null
            : formatSliderAverage(question.settings, stats.average),
        median: show(stats.median),
        min: show(stats.min),
        max: show(stats.max),
        buckets: numbers.length
          ? histogram(question.settings, numbers).map((b) => ({
              label: `${formatSliderValue({ ...question.settings, topIsOrMore: false }, b.from)}–${formatSliderValue(question.settings, b.to)}`,
              ...shown(b.count, numbers.length, hideSmall),
            }))
          : [],
      };
    }
    case "number": {
      const numbers = values.filter((v): v is number => typeof v === "number");
      return {
        ...base,
        kind: "stats",
        average: numberText(mean(numbers)),
        median: numberText(median(numbers)),
        min: numbers.length ? numberText(Math.min(...numbers)) : null,
        max: numbers.length ? numberText(Math.max(...numbers)) : null,
        buckets: numberBuckets(numbers, hideSmall),
      };
    }
    case "date":
      return { ...base, kind: "dates", ...dateBars(values, hideSmall) };
    case "ranking": {
      const items = question.settings.options.map((option) => {
        const places = values
          .map((v) => (Array.isArray(v) ? v.indexOf(option.id) : -1))
          .filter((at) => at !== -1)
          .map((at) => at + 1);
        return { label: option.label, averageRank: mean(places) };
      });
      items.sort((a, b) => (a.averageRank ?? Infinity) - (b.averageRank ?? Infinity));
      return { ...base, kind: "ranking", items };
    }
    case "matrix": {
      const { rows: matrixRows, columns } = question.settings;
      return {
        ...base,
        kind: "matrix",
        columns: columns.map((c) => c.label),
        rows: matrixRows.map((row) => {
          const counts = columns.map(() => 0);
          let rowAnswered = 0;
          for (const value of values) {
            const cell = (value as Record<string, unknown>)[row.id];
            const chosen = Array.isArray(cell) ? cell : cell === undefined ? [] : [cell];
            if (chosen.length > 0) rowAnswered += 1;
            for (const id of chosen) {
              const at = columns.findIndex((c) => c.id === id);
              if (at !== -1) counts[at]! += 1;
            }
          }
          return {
            label: row.label,
            answered: rowAnswered,
            cells: counts.map((c) => shown(c, rowAnswered, hideSmall)),
          };
        }),
      };
    }
    case "short_text":
    case "long_text": {
      const entry = config.questions.find((q) => q.questionId === question.id);
      if (!entry) return null;
      // Turned on without its answers: still a card, with its counts
      // (retest N-5: the card used to be skipped).
      if (!entry.showText) return { ...base, kind: "text", answers: [], countOnly: true };
      const hidden = new Set(entry.hiddenAnswerIds ?? []);
      const texts = answered
        .map((r) => ({ id: r.id, text: String(r.answers[question.id] ?? "").trim() }))
        .filter((a) => a.text);
      // The owner sees every newest answer to pick from; a viewer only the
      // ones left shown.
      const answers = forOwner
        ? texts
            .slice(0, TEXT_ANSWERS * 2)
            .map((a) => ({ ...a, hidden: hidden.has(a.id) }))
        : texts
            .filter((a) => !hidden.has(a.id))
            .slice(0, TEXT_ANSWERS)
            .map((a) => ({ text: a.text }));
      return { ...base, kind: "text", answers };
    }
    default:
      return null;
  }
}

/**
 * The report from the rows and totals report_source returned. Cards
 * follow the report's order; a question deleted or hidden on the form
 * (or one that may never be shown) has none.
 */
export function buildReport(input: {
  schema: FormSchemaV1;
  config: ReportConfig;
  rows: SourceRow[];
  stats: SourceStats;
  /** Question ids hidden on the live form (P1 spec 10). */
  hidden?: ReadonlySet<string>;
  filtered: boolean;
  capped: boolean;
  forOwner?: boolean;
  limits?: OptionLimits;
}): ReportData {
  const { schema, config, rows, stats } = input;
  const total = stats.completed;
  const notEnough = input.filtered && config.hideSmallGroups && total < SMALL_GROUP;
  const byId = new Map(schema.questions.map((q) => [q.id, q]));
  const cards: ReportCard[] = [];
  if (!notEnough) {
    for (const entry of config.questions) {
      const question = byId.get(entry.questionId);
      if (!question || input.hidden?.has(question.id)) continue;
      const kind = reportKind(question);
      if (kind !== "chart" && kind !== "text") continue;
      const made = card(
        question,
        schema,
        rows,
        config,
        input.forOwner ?? false,
        input.limits,
      );
      if (made) cards.push(made);
    }
  }
  return {
    total,
    capped: input.capped,
    completionRate: stats.started > 0 ? percent(stats.completed, stats.started) : null,
    avgSeconds: notEnough ? null : stats.avgSeconds,
    payments:
      config.showPaymentTotal && !notEnough
        ? Object.entries(stats.payments).map(([currency, amount]) => ({
            currency,
            amount,
          }))
        : null,
    notEnough,
    firstAt: stats.firstAt,
    lastAt: stats.lastAt,
    cards,
    outcomes: notEnough ? null : outcomeBars(schema, rows, config.hideSmallGroups),
  };
}

/** The outcome chart (P3 spec 56): every shown outcome, most first;
 * small groups hidden like the question cards. */
function outcomeBars(
  schema: FormSchemaV1,
  rows: readonly SourceRow[],
  hideSmall: boolean,
): Bar[] | null {
  const chart = summarizeOutcomeCounts(
    schema,
    rows.map((r) => ({
      outcome_key: r.outcome?.key ?? null,
      outcome_points: r.outcome ? {} : null,
    })),
  );
  if (!chart || chart.total === 0) return null;
  return chart.bars.map((bar) => ({
    label: bar.emoji ? `${bar.emoji} ${bar.label}` : bar.label,
    ...shown(bar.count, chart.total, hideSmall),
  }));
}

/** "1m 52s", "48s", "2h 5m". */
export function durationText(seconds: number | null): string | null {
  if (seconds === null || !Number.isFinite(seconds)) return null;
  const s = Math.round(seconds);
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60}s`;
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
}

/** "updated 3 minutes ago". */
export function updatedAgo(iso: string, now = Date.now()): string {
  const minutes = Math.max(0, Math.round((now - Date.parse(iso)) / 60000));
  if (minutes < 1) return "updated just now";
  if (minutes === 1) return "updated 1 minute ago";
  if (minutes < 60) return `updated ${minutes} minutes ago`;
  const hours = Math.round(minutes / 60);
  return `updated ${hours} ${hours === 1 ? "hour" : "hours"} ago`;
}
