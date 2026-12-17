import { z } from "zod";

/**
 * The end reward (P3 spec 58): a spin-the-wheel or a scratch card with
 * prizes, chances, stock and coupon codes. Pure rules, shared by the
 * editor, the server and the tests. The draw itself happens in the
 * database (reward_play) with a number from crypto.randomInt; `pickPrize`
 * mirrors it so the odds can be simulated.
 */

export const GAME_KINDS = ["wheel", "scratch"] as const;
export type GameKind = (typeof GAME_KINDS)[number];
export const GAME_KIND_LABEL: Record<GameKind, string> = {
  wheel: "Spin the wheel",
  scratch: "Scratch card",
};

export const LIMIT_BY = ["email", "browser", "response"] as const;
export type LimitBy = (typeof LIMIT_BY)[number];
export const LIMIT_BY_LABEL: Record<LimitBy, string> = {
  email: "Once per email address",
  browser: "Once per browser",
  response: "Once per response",
};

export const MIN_PRIZES = 2;
export const MAX_PRIZES = 8;
export const MAX_CODES_PER_PRIZE = 10_000;
export const MAX_CODE_LENGTH = 40;
/** Chances are kept in hundredths of a percent. */
export const FULL_BP = 10_000;
export const NO_PRIZE_LABEL = "No prize this time";
export const TEST_CODE = "TEST-0000";

export const LEGAL_NOTE =
  "A spin-the-wheel or scratch card with prizes is a prize promotion, and you are the promoter. Rules differ by country and by state. Many places only allow chance-based prizes when entry is free; some require published terms with the odds, prize values, dates and your business name and address; some limit or ban them. In India, a chance-based prize that people pay to enter can count as a lottery under state law. Haikuform doesn't give legal advice. Check the rules where your respondents are.";
export const LEGAL_TICK =
  "I've checked the rules for where my respondents are and I'm responsible for this promotion.";
export const PAYMENT_REFUSAL =
  "Reward games can't be used on a form that takes a payment. Playing must be free.";
export const ALREADY_PLAYED_EMAIL = "You've already played with this email.";
export const ALREADY_PLAYED_BROWSER = "You've already played on this device.";

const codeText = z
  .string()
  .trim()
  .min(1)
  .max(MAX_CODE_LENGTH, `Codes are up to ${MAX_CODE_LENGTH} characters.`)
  .regex(/^[^\s<>]+$/, "Codes can't have spaces.");

export const PrizeInput = z
  .object({
    /** Set for a prize that exists; new prizes have none. */
    id: z.string().uuid().optional(),
    label: z.string().trim().min(1, "Give every prize a name.").max(40),
    chanceBp: z.number().int().min(0).max(FULL_BP),
    isNoPrize: z.boolean().default(false),
    /** Null: no limit. */
    stock: z.number().int().min(0).max(1_000_000).nullable().default(null),
    codeMode: z.enum(["none", "fixed", "pool"]).default("none"),
    fixedCode: codeText.nullable().default(null),
  })
  .refine((p) => p.codeMode !== "fixed" || !!p.fixedCode, {
    message: "Type the code everyone gets.",
    path: ["fixedCode"],
  })
  .refine((p) => !p.isNoPrize || (p.stock === null && p.codeMode === "none"), {
    message: '"No prize this time" has no stock or code.',
  });
export type PrizeInput = z.infer<typeof PrizeInput>;

export const GameInput = z.object({
  kind: z.enum(GAME_KINDS).nullable(),
  limitBy: z.enum(LIMIT_BY).default("email"),
  endsAt: z.string().datetime({ offset: true }).nullable().default(null),
  ageCheck: z.boolean().default(false),
  /** Null: the generated terms page. */
  termsUrl: z
    .string()
    .trim()
    .max(2000)
    .url("Enter a full link, starting https://")
    .refine((v) => /^https:\/\//i.test(v), "The terms link must start with https://")
    .nullable()
    .default(null),
  prizes: z.array(PrizeInput).max(MAX_PRIZES, `Up to ${MAX_PRIZES} prizes.`),
});
export type GameInput = z.infer<typeof GameInput>;

/** "20", "0.5", "44.5%" → hundredths of a percent; null when it isn't a
 * percent with up to 2 decimals between 0 and 100. */
export function parseChance(text: string): number | null {
  const match = /^\s*(\d{1,3})(?:[.,](\d{1,2}))?\s*%?\s*$/.exec(text);
  if (!match) return null;
  const bp = Number(match[1]) * 100 + Number((match[2] ?? "").padEnd(2, "0"));
  return bp <= FULL_BP ? bp : null;
}

/** 2000 → "20%", 50 → "0.5%", 4450 → "44.5%". */
export function formatChance(bp: number): string {
  return `${formatPercentNumber(bp)}%`;
}

function formatPercentNumber(bp: number): string {
  const whole = Math.floor(bp / 100);
  const rest = bp % 100;
  if (!rest) return String(whole);
  return `${whole}.${String(rest).padStart(2, "0").replace(/0$/, "")}`;
}

/** The editor's total: "Total 100%" in green, or "Total 96.5%: add
 * 3.5%" / "Total 103%: take off 3%" in red. */
export function chanceTotal(prizes: readonly Pick<PrizeInput, "chanceBp">[]): {
  ok: boolean;
  text: string;
  totalBp: number;
} {
  const totalBp = prizes.reduce((sum, p) => sum + p.chanceBp, 0);
  if (totalBp === FULL_BP) return { ok: true, text: "Total 100%", totalBp };
  const diff = Math.abs(FULL_BP - totalBp);
  return {
    ok: false,
    totalBp,
    text:
      totalBp < FULL_BP
        ? `Total ${formatChance(totalBp)}: add ${formatChance(diff)}`
        : `Total ${formatChance(totalBp)}: take off ${formatChance(diff)}`,
  };
}

/** What's wrong with a game's prizes, for saving a live game and for
 * the publish check. Empty when it's fine. */
export function prizeProblems(prizes: readonly PrizeInput[]): string[] {
  const problems: string[] = [];
  if (prizes.length < MIN_PRIZES || prizes.length > MAX_PRIZES) {
    problems.push(`A game has ${MIN_PRIZES} to ${MAX_PRIZES} prizes.`);
  }
  const noPrize = prizes.filter((p) => p.isNoPrize).length;
  if (noPrize !== 1) problems.push('Keep one "No prize this time" slice.');
  const total = chanceTotal(prizes);
  if (!total.ok) problems.push(`Chances must add up to exactly 100%. ${total.text}.`);
  const names = prizes.map((p) => p.label.trim().toLowerCase());
  if (new Set(names).size !== names.length)
    problems.push("Two prizes have the same name.");
  return problems;
}

/** The prizes a new game starts with: 2 examples. */
export function examplePrizes(): PrizeInput[] {
  return [
    {
      label: "10% off your next order",
      chanceBp: 2000,
      isNoPrize: false,
      stock: null,
      codeMode: "fixed",
      fixedCode: "THANKYOU10",
    },
    {
      label: NO_PRIZE_LABEL,
      chanceBp: 8000,
      isNoPrize: true,
      stock: null,
      codeMode: "none",
      fixedCode: null,
    },
  ];
}

/**
 * Codes pasted or from a CSV: one per line (a CSV's first column),
 * trimmed, quotes dropped. Returns the unique codes and how many lines
 * were duplicates or unusable.
 */
export function parseCodes(text: string): {
  codes: string[];
  duplicates: number;
  invalid: number;
} {
  const seen = new Set<string>();
  let duplicates = 0;
  let invalid = 0;
  for (const raw of text.split(/\r?\n/)) {
    const cell =
      raw
        .split(",")[0]
        ?.trim()
        .replace(/^"(.*)"$/, "$1")
        .trim() ?? "";
    if (!cell) continue;
    if (!codeText.safeParse(cell).success) {
      invalid += 1;
      continue;
    }
    if (seen.has(cell)) {
      duplicates += 1;
      continue;
    }
    seen.add(cell);
  }
  return { codes: [...seen], duplicates, invalid };
}

export type OddsPrize = {
  id: string;
  chanceBp: number;
  isNoPrize: boolean;
  /** Out of stock (stock used up or an empty pool). */
  out: boolean;
};

/** The chances a new play gets: out-of-stock prizes off, their share on
 * "No prize". In hundredths of a percent, adding to 10,000. */
export function effectiveOdds(prizes: readonly OddsPrize[]): Map<string, number> {
  const moved = prizes
    .filter((p) => !p.isNoPrize && p.out)
    .reduce((s, p) => s + p.chanceBp, 0);
  return new Map(
    prizes.map((p) => [p.id, p.isNoPrize ? p.chanceBp + moved : p.out ? 0 : p.chanceBp]),
  );
}

/** The prize a number from 0 to 9,999 lands on, in the prizes' order
 * (the same walk as reward_play). */
export function pickPrize(prizes: readonly OddsPrize[], drawn: number): string {
  const odds = effectiveOdds(prizes);
  let cum = 0;
  for (const p of prizes) {
    const bp = odds.get(p.id) ?? 0;
    if (bp > 0 && drawn < cum + bp) return p.id;
    cum += bp;
  }
  return prizes.find((p) => p.isNoPrize)?.id ?? prizes[prizes.length - 1].id;
}

// --- the wheel ---------------------------------------------------------

/** Slice colours: the theme's main colour first, then a fixed set that
 * sits well with it; "No prize" is always a quiet grey. */
const SLICE_PALETTE = ["#F2C14E", "#1E3A5F", "#2E6B4F", "#8E4B9B", "#D9822B", "#3B82A0"];
export const NO_PRIZE_COLOR = "#E6E3DD";

export function sliceColors(
  prizes: readonly { isNoPrize: boolean }[],
  primary: string,
): string[] {
  let next = 0;
  return prizes.map((p) => {
    if (p.isNoPrize) return NO_PRIZE_COLOR;
    const color = next === 0 ? primary : SLICE_PALETTE[(next - 1) % SLICE_PALETTE.length];
    next += 1;
    return color;
  });
}

/** Dark or light text on a slice. */
export function inkOn(hex: string): string {
  const n = Number.parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.299 * r + 0.587 * g + 0.114 * b > 160 ? "#17181C" : "#FFFFFF";
}

/**
 * Equal slices for every prize (the picture never suggests better odds
 * than the real ones). Slice i spans [i, i+1) × 360/n degrees clockwise
 * from the top.
 */
export function sliceAngle(count: number): number {
  return 360 / Math.max(1, count);
}

/** How far to turn the wheel (clockwise, degrees) so the pointer at the
 * top stops in the middle of slice `index`, after `turns` full turns. */
export function stopRotation(index: number, count: number, turns = 5): number {
  const angle = sliceAngle(count);
  const middle = index * angle + angle / 2;
  return turns * 360 + ((360 - middle) % 360);
}

/** An SVG path for slice i of n on a wheel of radius r centred at c. */
export function slicePath(i: number, n: number, c: number, r: number): string {
  const a0 = ((i * sliceAngle(n) - 90) * Math.PI) / 180;
  const a1 = (((i + 1) * sliceAngle(n) - 90) * Math.PI) / 180;
  const x0 = c + r * Math.cos(a0);
  const y0 = c + r * Math.sin(a0);
  const x1 = c + r * Math.cos(a1);
  const y1 = c + r * Math.sin(a1);
  const large = sliceAngle(n) > 180 ? 1 : 0;
  const f = (v: number) => v.toFixed(1);
  return `M${f(c)} ${f(c)} L${f(x0)} ${f(y0)} A${f(r)} ${f(r)} 0 ${large} 1 ${f(x1)} ${f(y1)} Z`;
}

/** Where slice i's label sits and how it's turned. */
export function sliceLabel(
  i: number,
  n: number,
  c: number,
  r: number,
): { x: number; y: number; rotate: number } {
  const mid = i * sliceAngle(n) + sliceAngle(n) / 2;
  const rad = ((mid - 90) * Math.PI) / 180;
  return {
    x: c + r * 0.62 * Math.cos(rad),
    y: c + r * 0.62 * Math.sin(rad),
    rotate: mid,
  };
}

/** A short name for a slice: the first few words, up to 14 characters. */
export function shortLabel(label: string): string {
  if (label.length <= 14) return label;
  const words = label.split(/\s+/);
  let out = "";
  for (const w of words) {
    if ((out ? `${out} ${w}` : w).length > 14) break;
    out = out ? `${out} ${w}` : w;
  }
  return out || `${label.slice(0, 13)}…`;
}

/** The pool warning at 90% used: "Only 48 codes left for 15% off …". */
export function poolWarning(label: string, total: number, left: number): string | null {
  if (total <= 0 || left > total * 0.1) return null;
  if (left === 0)
    return `No codes left for ${label}. It's off the wheel until you add more.`;
  return `Only ${left} ${left === 1 ? "code" : "codes"} left for ${label}.`;
}
