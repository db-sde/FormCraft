/**
 * Slider question (P1 pack, spec 4): a number picked on a scale. Pure
 * helpers shared by the builder, the respondent's control and the
 * server. Positions are `min + k × step` with a whole k, rounded to the
 * step's decimals, so 0.1 steps never give 0.30000000000000004.
 */

export const SLIDER_MAX_POSITIONS = 1000;
export const SLIDER_TICKS_UP_TO = 11;
export const SLIDER_PREFIX_MAX = 6;
export const SLIDER_SUFFIX_MAX = 12;
export const SLIDER_LABEL_MAX = 30;

export type SliderFormat = {
  kind: "plain" | "currency";
  currency?: "INR" | "USD";
  decimals: 0 | 1 | 2;
};

export type SliderShape = {
  min: number;
  max: number;
  step: number;
  prefix?: string;
  suffix?: string;
  format?: SliderFormat;
  topIsOrMore?: boolean;
};

/** Decimal places a number is written with (0.25 → 2, 1e-7 → 7). */
export function decimalsOf(n: number): number {
  if (!Number.isFinite(n)) return 0;
  const text = String(n);
  const exp = /e-(\d+)$/.exec(text);
  if (exp) return Number(exp[1]) + (text.split("e")[0]!.split(".")[1]?.length ?? 0);
  return text.split(".")[1]?.length ?? 0;
}

/** Rounds to the precision the slider works in. */
function tidy(value: number, shape: Pick<SliderShape, "min" | "step">): number {
  const places = Math.min(10, Math.max(decimalsOf(shape.step), decimalsOf(shape.min)));
  return Number(value.toFixed(places));
}

/** How many steps from min to max, or null when they don't divide into
 * whole steps (or the numbers make no slider). */
export function stepCount(
  shape: Pick<SliderShape, "min" | "max" | "step">,
): number | null {
  const { min, max, step } = shape;
  if (![min, max, step].every(Number.isFinite) || step <= 0 || max <= min) return null;
  const k = (max - min) / step;
  const whole = Math.round(k);
  return Math.abs(k - whole) < 1e-9 * Math.max(1, whole) ? whole : null;
}

/** "51 positions": how many values the slider can take. */
export function positions(
  shape: Pick<SliderShape, "min" | "max" | "step">,
): number | null {
  const steps = stepCount(shape);
  return steps === null ? null : steps + 1;
}

/** Why these numbers make no slider, or null. */
export function sliderProblem(
  shape: Pick<SliderShape, "min" | "max" | "step">,
): string | null {
  const { min, max, step } = shape;
  if (![min, max, step].every(Number.isFinite))
    return "Use numbers for the range and step.";
  if (max <= min) return "The maximum must be more than the minimum.";
  if (step <= 0) return "The step must be more than 0.";
  const steps = stepCount(shape);
  if (steps === null) return "The step must divide the range into whole steps.";
  if (steps + 1 > SLIDER_MAX_POSITIONS + 1)
    return `That's more than ${SLIDER_MAX_POSITIONS.toLocaleString("en-IN")} steps. Use a bigger step.`;
  return null;
}

/** The value at position k. */
export function valueAt(shape: Pick<SliderShape, "min" | "step">, k: number): number {
  return tidy(shape.min + k * shape.step, shape);
}

/** The nearest value on a step, kept within the range. */
export function snap(
  shape: Pick<SliderShape, "min" | "max" | "step">,
  value: number,
): number {
  const steps = stepCount(shape) ?? 0;
  const k = Math.min(steps, Math.max(0, Math.round((value - shape.min) / shape.step)));
  return valueAt(shape, k);
}

/** Whether a stored answer is a value the slider can take. */
export function isOnStep(
  shape: Pick<SliderShape, "min" | "max" | "step">,
  value: unknown,
): boolean {
  if (typeof value !== "number" || !Number.isFinite(value)) return false;
  if (value < shape.min - 1e-9 || value > shape.max + 1e-9) return false;
  return Math.abs(snap(shape, value) - value) < 1e-9 * Math.max(1, Math.abs(value));
}

/** Indian digit grouping for INR (₹25,00,000), Western otherwise. */
function grouped(
  value: number,
  decimals: number,
  indian: boolean,
  /** Fewest decimals shown: trailing zeros past it are dropped. */
  least: number = decimals,
): string {
  return new Intl.NumberFormat(indian ? "en-IN" : "en-US", {
    minimumFractionDigits: Math.min(least, decimals),
    maximumFractionDigits: decimals,
  }).format(value);
}

/** "₹" and " years" around a number. */
function affixes(shape: SliderShape): { prefix: string; suffix: string } {
  const format = shape.format ?? { kind: "plain", decimals: 0 };
  const currency = format.kind === "currency" ? (format.currency ?? "INR") : null;
  const prefix =
    shape.prefix ?? (currency === "INR" ? "₹" : currency === "USD" ? "$" : "");
  const suffix = shape.suffix
    ? /^[%+]/.test(shape.suffix)
      ? shape.suffix
      : ` ${shape.suffix}`
    : "";
  return { prefix, suffix };
}

/** The value as respondents and the team see it: "₹25,00,000",
 * "12 years", "₹50,00,000+" at the top of an "or more" slider. */
export function formatSliderValue(shape: SliderShape, value: number): string {
  const format = shape.format ?? { kind: "plain", decimals: 0 };
  const currency = format.kind === "currency" ? (format.currency ?? "INR") : null;
  const decimals =
    format.kind === "currency"
      ? format.decimals
      : Math.max(format.decimals, decimalsOf(shape.step));
  const number = grouped(value, decimals, currency === "INR");
  const { prefix, suffix } = affixes(shape);
  const more = shape.topIsOrMore && Math.abs(value - shape.max) < 1e-9 ? "+" : "";
  return `${prefix}${number}${more}${suffix}`;
}

/**
 * An average as the summary shows it (bug list HF-46): rounded the usual
 * way, not snapped to the slider's step, so answers of $2,500 and $3,000
 * average "$2,750". A currency keeps its own decimals; anything else
 * shows up to 2, without trailing zeros. Never "or more".
 */
export function formatSliderAverage(shape: SliderShape, value: number): string {
  const format = shape.format ?? { kind: "plain", decimals: 0 };
  if (format.kind === "currency")
    return formatSliderValue({ ...shape, topIsOrMore: false }, value);
  const least = Math.max(format.decimals, decimalsOf(shape.step));
  const { prefix, suffix } = affixes(shape);
  return `${prefix}${grouped(value, Math.max(2, least), false, least)}${suffix}`;
}

/** Page Up / Page Down: 10% of the range, at least one step. */
export function pageStep(shape: Pick<SliderShape, "min" | "max" | "step">): number {
  const steps = stepCount(shape) ?? 1;
  return Math.max(1, Math.round(steps / 10)) * shape.step;
}

/** Ten equal buckets from min to max, for the summary's histogram. */
export function histogram(
  shape: Pick<SliderShape, "min" | "max">,
  values: number[],
  buckets = 10,
): { from: number; to: number; count: number }[] {
  const width = (shape.max - shape.min) / buckets;
  const out = Array.from({ length: buckets }, (_, i) => ({
    from: shape.min + i * width,
    to: shape.min + (i + 1) * width,
    count: 0,
  }));
  for (const v of values) {
    if (!Number.isFinite(v)) continue;
    const i = Math.min(buckets - 1, Math.max(0, Math.floor((v - shape.min) / width)));
    out[i]!.count += 1;
  }
  return out;
}

/** Average, median, lowest and highest. */
export function sliderStats(values: number[]): {
  count: number;
  average: number | null;
  median: number | null;
  min: number | null;
  max: number | null;
} {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  const n = sorted.length;
  if (n === 0) return { count: 0, average: null, median: null, min: null, max: null };
  const sum = sorted.reduce((a, b) => a + b, 0);
  const median = n % 2 ? sorted[(n - 1) / 2]! : (sorted[n / 2 - 1]! + sorted[n / 2]!) / 2;
  return { count: n, average: sum / n, median, min: sorted[0]!, max: sorted[n - 1]! };
}
