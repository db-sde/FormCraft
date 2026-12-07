/**
 * Per-step analytics (Formflow features, stage 1): where people leave
 * and how long each question takes, question by question, by device.
 * Pure and client-safe: the tracker on the public form, the server that
 * stores its events and the Responses page all use it.
 *
 * Definitions (shown to owners in the help popover):
 * - Session: one visit, a random id kept in sessionStorage.
 * - Saw: on screen for at least a second (or answered).
 * - Left here: the last question a session saw, with no ending and
 *   nothing for 30 minutes.
 * - Drop-off: left here ÷ saw.
 * - Time: active time (tab visible) until the answer, capped at 10
 *   minutes; the table shows the median.
 */

export const STEP_DEVICES = ["phone", "tablet", "computer"] as const;
export type StepDevice = (typeof STEP_DEVICES)[number];

export const STEP_DEVICE_LABEL: Record<StepDevice, string> = {
  phone: "Phone",
  tablet: "Tablet",
  computer: "Computer",
};

/** The time buckets' upper edges (ms): the same as the database's
 * step_time_edges() (migration 108). 12 buckets; the last is 2m+. */
export const STEP_TIME_EDGES_MS = [
  5000, 10000, 15000, 20000, 30000, 40000, 50000, 60000, 75000, 90000, 120000,
] as const;

/** Time to finish, first answer to ending: step_finish_edges(). */
export const STEP_FINISH_EDGES_MS = [
  15000, 30000, 45000, 60000, 90000, 120000, 150000, 180000, 240000, 300000, 420000,
  600000, 900000, 1200000, 1800000, 2700000, 3600000, 5400000, 7200000,
] as const;

/** Labels under the time histogram, one per bucket. */
export const STEP_TIME_LABELS = [
  "5s",
  "10s",
  "15s",
  "20s",
  "30s",
  "40s",
  "50s",
  "1m",
  "1m15",
  "1m30",
  "2m",
  "2m+",
];

/** A question is called out when its drop-off is at least this many
 * times the form's median, and at least this many people saw it. */
export const CALLOUT_FACTOR = 1.5;
export const CALLOUT_MIN_SAW = 30;
/** Its time is called out too past this many times the others'. */
export const CALLOUT_TIME_FACTOR = 3;

/** Phone under 768px; tablet up to 1024px with touch; else computer. */
export function stepDevice(width: number, touch: boolean): StepDevice {
  if (width < 768) return "phone";
  if (width <= 1024 && touch) return "tablet";
  return "computer";
}

/**
 * A quantile (0.5 = median) read from bucket counts, interpolating
 * linearly inside the bucket that holds it. Null with no data. The open
 * last bucket reads as its lower edge ("2m+").
 */
export function histogramQuantile(
  counts: readonly number[],
  edges: readonly number[],
  q: number,
): number | null {
  const total = counts.reduce((a, b) => a + b, 0);
  if (total === 0) return null;
  const target = q * total;
  let below = 0;
  for (let i = 0; i < counts.length; i += 1) {
    const n = counts[i] ?? 0;
    if (n > 0 && below + n >= target) {
      const lower = i === 0 ? 0 : (edges[i - 1] ?? 0);
      const upper = edges[i];
      if (upper === undefined) return lower;
      return Math.round(lower + ((target - below) / n) * (upper - lower));
    }
    below += n;
  }
  return edges[edges.length - 1] ?? null;
}

/** The bucket a value falls in (0-based), as the database counts it. */
export function bucketOf(value: number, edges: readonly number[]): number {
  const i = edges.findIndex((edge) => value < edge);
  return i === -1 ? edges.length : i;
}

/** "6s", "41s", "1m 52s", "2m+" (at the open end of the buckets). */
export function formatStepDuration(
  ms: number | null,
  openFrom: number = STEP_TIME_EDGES_MS[STEP_TIME_EDGES_MS.length - 1],
  open = false,
): string {
  if (ms === null) return "—";
  if (open && ms >= openFrom) {
    const m = Math.round(openFrom / 60000);
    return `${m}m+`;
  }
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rest = s % 60;
  if (m >= 60) {
    const h = Math.floor(m / 60);
    return `${h}h ${m % 60}m`;
  }
  return rest ? `${m}m ${rest}s` : `${m}m`;
}

export function addBuckets(a: readonly number[], b: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = 0; i < Math.max(a.length, b.length); i += 1)
    out.push((a[i] ?? 0) + (b[i] ?? 0));
  return out;
}

/** One question's summed daily rows for one device (step_question_totals). */
export type StepQuestionRow = {
  questionId: string;
  device: StepDevice;
  saw: number;
  answered: number;
  skipped: number;
  leftHere: number;
  timeBuckets: number[];
};

/** The form's summed daily rows for one device (step_form_totals). */
export type StepFormRow = {
  device: StepDevice;
  views: number;
  starts: number;
  completions: number;
  finishBuckets: number[];
};

/** A question as the report lists it. */
export type StepQuestionInfo = {
  id: string;
  /** Its number in the form ("5 · Preferred start date"). */
  number: number;
  label: string;
  type: string;
  required: boolean;
  /** "Only when …": it isn't shown to everyone. */
  branchNote?: string;
};

export type StepQuestionStat = StepQuestionInfo & {
  saw: number;
  answered: number;
  skipped: number;
  leftHere: number;
  /** Left here ÷ saw, 0–1; null when nobody saw it. */
  dropOff: number | null;
  medianMs: number | null;
  p90Ms: number | null;
  timeBuckets: number[];
  byDevice: Record<StepDevice, { saw: number; leftHere: number }>;
};

export type StepCallout = {
  questionId: string;
  reason: "drop" | "drop_and_time";
  /** How many times longer than the other questions' median, rounded. */
  timeFactor: number | null;
  hint: string;
};

export type StepReport = {
  views: number;
  starts: number;
  completions: number;
  medianFinishMs: number | null;
  /** Views per device, for "tablet if more than 5% of views". */
  viewsByDevice: Record<StepDevice, number>;
  questions: StepQuestionStat[];
  callout: StepCallout | null;
};

const emptyDevices = () =>
  Object.fromEntries(STEP_DEVICES.map((d) => [d, { saw: 0, leftHere: 0 }])) as Record<
    StepDevice,
    { saw: number; leftHere: number }
  >;

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** The hint for the question that loses the most people. */
export function stepHint(type: string): string {
  switch (type) {
    case "date":
    case "datetime":
    case "date_range":
      return "A date picker is slow on phones. A short choice like “This month / Next month / Later” may help.";
    case "long_text":
      return "Make it optional, or ask for a sentence instead of a paragraph.";
    case "phone":
    case "email":
    case "contact_info":
      return "People hesitate to share contact details early. Try moving it later in the form.";
    case "file_upload":
      return "Check the size limit and say which formats work.";
    case "matrix":
    case "ranking":
      return "Split it into smaller questions.";
    default:
      return "Try rewording it or making it optional.";
  }
}

/**
 * The question to call out: the worst drop-off, when it's at least 1.5
 * times the form's median drop-off and at least 30 people saw it. Its
 * time is mentioned too when it's over 3 times the other questions'.
 */
export function stepCallout(questions: StepQuestionStat[]): StepCallout | null {
  const seen = questions.filter((q) => q.saw > 0 && q.dropOff !== null);
  if (seen.length < 2) return null;
  const worst = seen.reduce((a, b) => (b.dropOff! > a.dropOff! ? b : a));
  const typical = median(seen.map((q) => q.dropOff!)) ?? 0;
  if (worst.saw < CALLOUT_MIN_SAW || worst.dropOff! <= 0) return null;
  if (worst.dropOff! < CALLOUT_FACTOR * typical) return null;
  const others = median(
    seen.filter((q) => q !== worst && q.medianMs !== null).map((q) => q.medianMs!),
  );
  const slow =
    worst.medianMs !== null &&
    others !== null &&
    others > 0 &&
    worst.medianMs > CALLOUT_TIME_FACTOR * others;
  return {
    questionId: worst.id,
    reason: slow ? "drop_and_time" : "drop",
    timeFactor: slow ? Math.round(worst.medianMs! / others!) : null,
    hint: stepHint(worst.type),
  };
}

/**
 * The report for some filters, from the summed rows. `device` keeps one
 * device's rows (null: all); the questions come in the form's order and
 * only those someone saw, or that are still on the form, are listed.
 */
export function buildStepReport(input: {
  questions: StepQuestionInfo[];
  questionRows: StepQuestionRow[];
  formRows: StepFormRow[];
  device: StepDevice | null;
}): StepReport {
  const keep = <T extends { device: StepDevice }>(rows: T[]) =>
    input.device ? rows.filter((r) => r.device === input.device) : rows;
  const formRows = keep(input.formRows);
  const finish = formRows.reduce<number[]>((a, r) => addBuckets(a, r.finishBuckets), []);
  const viewsByDevice = Object.fromEntries(
    STEP_DEVICES.map((d) => [
      d,
      input.formRows.filter((r) => r.device === d).reduce((n, r) => n + r.views, 0),
    ]),
  ) as Record<StepDevice, number>;

  const questions: StepQuestionStat[] = input.questions.map((info) => {
    const all = input.questionRows.filter((r) => r.questionId === info.id);
    const rows = keep(all);
    const saw = rows.reduce((n, r) => n + r.saw, 0);
    const leftHere = rows.reduce((n, r) => n + r.leftHere, 0);
    const timeBuckets = rows.reduce<number[]>(
      (a, r) => addBuckets(a, r.timeBuckets),
      new Array(STEP_TIME_EDGES_MS.length + 1).fill(0),
    );
    const byDevice = emptyDevices();
    for (const r of all) {
      byDevice[r.device].saw += r.saw;
      byDevice[r.device].leftHere += r.leftHere;
    }
    return {
      ...info,
      saw,
      answered: rows.reduce((n, r) => n + r.answered, 0),
      skipped: rows.reduce((n, r) => n + r.skipped, 0),
      leftHere,
      dropOff: saw > 0 ? leftHere / saw : null,
      medianMs: histogramQuantile(timeBuckets, STEP_TIME_EDGES_MS, 0.5),
      p90Ms: histogramQuantile(timeBuckets, STEP_TIME_EDGES_MS, 0.9),
      timeBuckets,
      byDevice,
    };
  });

  return {
    views: formRows.reduce((n, r) => n + r.views, 0),
    starts: formRows.reduce((n, r) => n + r.starts, 0),
    completions: formRows.reduce((n, r) => n + r.completions, 0),
    medianFinishMs: histogramQuantile(finish, STEP_FINISH_EDGES_MS, 0.5),
    viewsByDevice,
    questions,
    callout: stepCallout(questions),
  };
}

/** "28.2%" */
export function formatDropOff(value: number | null): string {
  if (value === null) return "—";
  return `${(Math.round(value * 1000) / 10).toFixed(1)}%`;
}
