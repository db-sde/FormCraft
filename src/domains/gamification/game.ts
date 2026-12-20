import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";
import { notOnPlanMessage, type Entitlements } from "@/domains/billing/entitlements";
import { DEFAULT_POINTS, PointsConfig, pointsActive, readPointsConfig } from "./points";
import {
  GameInput,
  PAYMENT_REFUSAL,
  PrizeInput,
  chanceTotal,
  examplePrizes,
  formatChance,
  parseCodes,
  poolWarning,
  prizeProblems,
  type GameKind,
  type LimitBy,
} from "./prizes";

type Client = SupabaseClient<Database>;

/**
 * Rewards on a form (P3 spec 58): its points and badges, and the end
 * reward game with its prizes, legal check, promoter, code pools, plays
 * and terms. The service role writes after the caller checked the
 * member may edit the form; members read through RLS.
 */

export type GameRow = Database["public"]["Tables"]["reward_games"]["Row"];
export type PrizeRow = Database["public"]["Tables"]["reward_prizes"]["Row"];
export type Failed = { ok: false; message: string };

export type RewardSettings = {
  points: PointsConfig;
  game: {
    kind: GameKind | null;
    limitBy: LimitBy;
    endsAt: string | null;
    ageCheck: boolean;
    termsUrl: string | null;
    prizes: (PrizeInput & { id?: string })[];
  };
  live: boolean;
  legal: { by: string | null; at: string | null } | null;
  promoter: { name: string; address: string };
};

const prizeInput = (p: PrizeRow): PrizeInput & { id: string } => ({
  id: p.id,
  label: p.label,
  chanceBp: p.chance_bp,
  isNoPrize: p.is_no_prize,
  stock: p.stock,
  codeMode: p.code_mode as PrizeInput["codeMode"],
  fixedCode: p.fixed_code,
});

export async function loadGame(
  client: Client,
  formId: string,
): Promise<{ game: GameRow | null; prizes: PrizeRow[] }> {
  const { data: game } = await client
    .from("reward_games")
    .select("*")
    .eq("form_id", formId)
    .maybeSingle();
  if (!game) return { game: null, prizes: [] };
  const { data: prizes } = await client
    .from("reward_prizes")
    .select("*")
    .eq("game_id", game.id)
    .order("position");
  return { game, prizes: prizes ?? [] };
}

/** The Rewards tab's settings: what's saved, or the defaults. */
export async function readRewardSettings(
  client: Client,
  formId: string,
): Promise<RewardSettings> {
  const { game, prizes } = await loadGame(client, formId);
  return {
    points: game ? readPointsConfig(game.points) : DEFAULT_POINTS,
    game: {
      kind: (game?.kind as GameKind | null) ?? null,
      limitBy: (game?.limit_by as LimitBy | undefined) ?? "email",
      endsAt: game?.ends_at ?? null,
      ageCheck: game?.age_check ?? false,
      termsUrl: game?.terms_url ?? null,
      prizes: prizes.length ? prizes.map(prizeInput) : examplePrizes(),
    },
    live: !!game?.kind && !!game.live_at,
    legal: game?.legal_ack_at ? { by: game.legal_ack_name, at: game.legal_ack_at } : null,
    promoter: {
      name: game?.promoter_name ?? "",
      address: game?.promoter_address ?? "",
    },
  };
}

/** The email question "once per email" counts by: the first required
 * one. */
export function emailQuestion(
  schema: Pick<FormSchemaV1, "questions">,
): QuestionV1 | null {
  const emails = [...schema.questions]
    .filter((q) => q.type === "email")
    .sort((a, b) => a.order - b.order);
  return emails.find((q) => (q as { required?: boolean }).required) ?? null;
}

export type ReadyInput = {
  game: Pick<
    GameRow,
    "kind" | "limit_by" | "legal_ack_at" | "promoter_name" | "promoter_address"
  >;
  prizes: PrizeInput[];
  takesPayment: boolean;
  schema: Pick<FormSchemaV1, "questions"> | null;
  entitlements: Pick<Entitlements, "reward_games">;
};

/**
 * What stops a game from going live (spec 58, "Publishing checks"):
 * chances that don't add up to 100%, no legal tick, no business name or
 * address, a payment step, or "once per email" without a required email
 * question. Empty when it can go live.
 */
export function readyProblems(input: ReadyInput): string[] {
  if (!input.game.kind) return [];
  const problems: string[] = [];
  if (!input.entitlements.reward_games) problems.push(notOnPlanMessage("reward_games"));
  if (input.takesPayment) problems.push(PAYMENT_REFUSAL);
  problems.push(...prizeProblems(input.prizes));
  if (!input.game.legal_ack_at) {
    problems.push(
      "An owner or admin must tick the prize promotion check (Rewards → Prizes and plays).",
    );
  }
  if (!input.game.promoter_name?.trim() || !input.game.promoter_address?.trim()) {
    problems.push(
      "Add your business name and address for the terms page (Rewards → Prizes and plays).",
    );
  }
  if (input.game.limit_by === "email" && input.schema && !emailQuestion(input.schema)) {
    problems.push('"Once per email address" needs a required email question.');
  }
  return problems;
}

async function formFacts(admin: Client, formId: string) {
  const [{ data: form }, { data: version }] = await Promise.all([
    admin
      .from("forms")
      .select("payment_config, workspace_id")
      .eq("id", formId)
      .maybeSingle(),
    admin
      .from("form_versions")
      .select("schema, status")
      .eq("form_id", formId)
      .in("status", ["published", "draft"]),
  ]);
  const pick = (status: string) =>
    (version ?? []).find((v) => v.status === status)?.schema as
      Pick<FormSchemaV1, "questions"> | undefined;
  return {
    takesPayment: form?.payment_config != null,
    published: pick("published") ?? null,
    draft: pick("draft") ?? null,
  };
}

/** The problems for a form's saved game against a schema (the one about
 * to be published, or the live one). */
export async function gameProblems(
  admin: Client,
  formId: string,
  entitlements: Pick<Entitlements, "reward_games">,
  schema?: Pick<FormSchemaV1, "questions"> | null,
): Promise<string[]> {
  const { game, prizes } = await loadGame(admin, formId);
  if (!game?.kind) return [];
  const facts = await formFacts(admin, formId);
  return readyProblems({
    game,
    prizes: prizes.map(prizeInput),
    takesPayment: facts.takesPayment,
    schema: schema ?? facts.published ?? facts.draft,
    entitlements,
  });
}

/** After a publish that passed the checks: a game set up goes live. */
export async function markGameLive(admin: Client, formId: string): Promise<void> {
  await admin
    .from("reward_games")
    .update({ live_at: new Date().toISOString() })
    .eq("form_id", formId)
    .not("kind", "is", null)
    .is("live_at", null);
}

export type Ctx = {
  workspaceId: string;
  formId: string;
  userId: string;
  entitlements: Pick<Entitlements, "game_points" | "reward_games">;
};

const SaveInput = PointsConfig.transform((p) => p);

export type SaveResult =
  { ok: true; live: boolean; oddsChanged: boolean; prizeIds: string[] } | Failed;

/** Whether a game's end date can't be saved: it's new or moved, and not
 * ahead of now. */
export function endDateProblem(
  endsAt: string,
  stored: string | null,
  now = Date.now(),
): boolean {
  const ends = Date.parse(endsAt);
  if (stored !== null && Date.parse(stored) === ends) return false;
  return ends <= now;
}

/**
 * Saves the Setup tab: points and badges, and the game with its prizes.
 * A live game stays valid: a change that breaks its checks is refused.
 * Changing chances or stock while live applies to new plays only and is
 * returned as `oddsChanged` for the audit log.
 */
export async function saveRewardSettings(
  admin: Client,
  ctx: Ctx,
  input: { points: unknown; game: unknown },
): Promise<SaveResult> {
  const points = SaveInput.safeParse(input.points);
  if (!points.success) {
    return { ok: false, message: points.error.issues[0]?.message ?? "Check the points." };
  }
  const game = GameInput.safeParse(input.game);
  if (!game.success) {
    return { ok: false, message: game.error.issues[0]?.message ?? "Check the prizes." };
  }
  if (pointsActive(points.data) && !ctx.entitlements.game_points) {
    return { ok: false, message: notOnPlanMessage("game_points") };
  }
  const g = game.data;
  if (g.kind && !ctx.entitlements.reward_games) {
    return { ok: false, message: notOnPlanMessage("reward_games") };
  }
  const facts = await formFacts(admin, ctx.formId);
  if (g.kind && facts.takesPayment) return { ok: false, message: PAYMENT_REFUSAL };
  if (g.kind && g.prizes.length < 2) {
    return { ok: false, message: prizeProblems(g.prizes)[0] };
  }

  const { game: current, prizes: currentPrizes } = await loadGame(admin, ctx.formId);
  // A new or moved end date must be ahead: a past one was saved and the
  // game quietly never showed (V-5). One already saved may stay.
  if (g.endsAt && endDateProblem(g.endsAt, current?.ends_at ?? null)) {
    return { ok: false, message: "Pick an end date in the future." };
  }
  const live = !!current?.live_at && !!g.kind;
  if (live) {
    const problems = readyProblems({
      game: { ...current!, kind: g.kind, limit_by: g.limitBy },
      prizes: g.prizes,
      takesPayment: facts.takesPayment,
      schema: facts.published ?? facts.draft,
      entitlements: ctx.entitlements,
    });
    if (problems.length) {
      return {
        ok: false,
        message: `The game is live, so this can't be saved: ${problems[0]}`,
      };
    }
  }
  // Only this form's own prizes can be updated.
  const known = new Set(currentPrizes.map((p) => p.id));
  if (g.prizes.some((p) => p.id && !known.has(p.id))) {
    return { ok: false, message: "That prize isn't on this form. Reload and try again." };
  }

  const now = new Date().toISOString();
  const { data: row, error } = await admin
    .from("reward_games")
    .upsert(
      {
        workspace_id: ctx.workspaceId,
        form_id: ctx.formId,
        kind: g.kind,
        points: points.data as unknown as Json,
        limit_by: g.limitBy,
        ends_at: g.endsAt,
        age_check: g.ageCheck,
        terms_url: g.termsUrl,
        // No game: nothing is live.
        ...(g.kind ? {} : { live_at: null }),
        updated_at: now,
        updated_by: ctx.userId,
      },
      { onConflict: "form_id" },
    )
    .select("id, live_at")
    .single();
  if (error || !row) return { ok: false, message: "Couldn't save. Please try again." };

  // Prizes are only kept when a game is set up; with "None" the last
  // set stays for when it's switched back on. They're replaced in one
  // transaction under the game's lock (reward_save_prizes), so a play
  // never sees half a change and a failure leaves the old set.
  let oddsChanged = false;
  let prizeIds: string[] = [];
  if (g.kind) {
    const before = new Map(currentPrizes.map((p) => [p.id, p]));
    const keep = new Set(g.prizes.filter((p) => p.id).map((p) => p.id!));
    if (currentPrizes.some((p) => !keep.has(p.id))) oddsChanged = true;
    for (const p of g.prizes) {
      const old = p.id ? before.get(p.id) : undefined;
      if (!old || old.chance_bp !== p.chanceBp || old.stock !== p.stock) {
        oddsChanged = true;
      }
    }
    const { data: ids, error: prizeError } = await admin.rpc("reward_save_prizes", {
      p_game_id: row.id,
      p_prizes: g.prizes.map((p) => ({
        id: p.id ?? null,
        label: p.label,
        chance_bp: p.chanceBp,
        is_no_prize: p.isNoPrize,
        stock: p.stock,
        code_mode: p.codeMode,
        fixed_code: p.codeMode === "fixed" ? p.fixedCode : null,
      })) as unknown as Json,
    });
    if (prizeError || !ids) return { ok: false, message: "Couldn't save the prizes." };
    prizeIds = ids;
  }
  return {
    ok: true,
    live: !!row.live_at && !!g.kind,
    oddsChanged: live && oddsChanged,
    prizeIds,
  };
}

/** "Start the game" on a live form: the publish checks, then live. */
export async function startGame(
  admin: Client,
  formId: string,
  entitlements: Pick<Entitlements, "reward_games">,
): Promise<{ ok: true } | Failed> {
  const { game } = await loadGame(admin, formId);
  if (!game?.kind) return { ok: false, message: "Choose a wheel or scratch card first." };
  const facts = await formFacts(admin, formId);
  if (!facts.published) {
    return { ok: false, message: "Publish the form: the game starts with it." };
  }
  const problems = await gameProblems(admin, formId, entitlements, facts.published);
  if (problems.length) return { ok: false, message: problems[0] };
  await admin
    .from("reward_games")
    .update({ live_at: new Date().toISOString() })
    .eq("form_id", formId);
  return { ok: true };
}

/** "Stop the game": no reward at the end any more (the prizes, plays and
 * codes stay, for when it's switched back on). */
export async function stopGame(admin: Client, formId: string): Promise<void> {
  await admin
    .from("reward_games")
    .update({ live_at: null, kind: null })
    .eq("form_id", formId);
}

/** Owners and admins tick the prize promotion check; the tick, the name
 * and the time are kept. */
export async function setLegalTick(
  admin: Client,
  ctx: { workspaceId: string; formId: string; userId: string; name: string },
  role: string,
  ticked: boolean,
): Promise<{ ok: true } | Failed> {
  if (role !== "owner" && role !== "admin") {
    return { ok: false, message: "Only an owner or admin can tick the legal check." };
  }
  const { game } = await loadGame(admin, ctx.formId);
  if (!ticked && game?.live_at && game.kind) {
    return { ok: false, message: "Stop the game before taking the tick away." };
  }
  const { error } = await admin.from("reward_games").upsert(
    {
      workspace_id: ctx.workspaceId,
      form_id: ctx.formId,
      legal_ack_by: ticked ? ctx.userId : null,
      legal_ack_name: ticked ? ctx.name.slice(0, 200) : null,
      legal_ack_at: ticked ? new Date().toISOString() : null,
    },
    { onConflict: "form_id" },
  );
  return error
    ? { ok: false, message: "Couldn't save. Please try again." }
    : { ok: true };
}

export async function savePromoter(
  admin: Client,
  ctx: { workspaceId: string; formId: string },
  input: { name: string; address: string },
): Promise<{ ok: true } | Failed> {
  const name = input.name.trim();
  const address = input.address.trim();
  if (name.length > 120)
    return { ok: false, message: "Keep the name to 120 characters." };
  if (address.length > 300) {
    return { ok: false, message: "Keep the address to 300 characters." };
  }
  const { game } = await loadGame(admin, ctx.formId);
  if (game?.live_at && game.kind && (!name || !address)) {
    return {
      ok: false,
      message: "A live game needs your business name and address on its terms.",
    };
  }
  const { error } = await admin.from("reward_games").upsert(
    {
      workspace_id: ctx.workspaceId,
      form_id: ctx.formId,
      promoter_name: name || null,
      promoter_address: address || null,
    },
    { onConflict: "form_id" },
  );
  return error
    ? { ok: false, message: "Couldn't save. Please try again." }
    : { ok: true };
}

export type AddCodesResult =
  | { ok: true; added: number; duplicates: number; invalid: number; total: number }
  | Failed;

/** Codes pasted or from a CSV, into a prize's pool. */
export async function addCodes(
  admin: Client,
  formId: string,
  prizeId: string,
  text: string,
): Promise<AddCodesResult> {
  const { data: prize } = await admin
    .from("reward_prizes")
    .select("id, code_mode, reward_games!inner(form_id)")
    .eq("id", prizeId)
    .eq("reward_games.form_id", formId)
    .maybeSingle();
  if (!prize) return { ok: false, message: "That prize isn't on this form." };
  if (prize.code_mode !== "pool") {
    return { ok: false, message: "Set this prize's coupon code to a pool first." };
  }
  const parsed = parseCodes(text);
  if (!parsed.codes.length) {
    return {
      ok: false,
      message: parsed.invalid
        ? "None of those are codes: up to 40 characters, no spaces."
        : "Paste or upload some codes, one per line.",
    };
  }
  const { data, error } = await admin.rpc("reward_add_codes", {
    p_prize_id: prizeId,
    p_codes: parsed.codes,
  });
  if (error) return { ok: false, message: "Couldn't add the codes. Please try again." };
  const result = data as {
    added: number;
    duplicates: number;
    too_many: boolean;
    have: number;
  };
  if (result.too_many) {
    return {
      ok: false,
      message: `A prize holds up to 10,000 codes; this one has ${result.have.toLocaleString("en-US")}.`,
    };
  }
  return {
    ok: true,
    added: result.added,
    duplicates: result.duplicates + parsed.duplicates,
    invalid: parsed.invalid,
    total: result.have,
  };
}

// --- Prizes and plays (screen game-02) -------------------------------

export type PrizeStat = {
  id: string;
  label: string;
  chanceBp: number;
  isNoPrize: boolean;
  given: number;
  stock: number | null;
  stockLeft: number | null;
  codeMode: "none" | "fixed" | "pool";
  fixedCode: string | null;
  codesTotal: number;
  codesLeft: number;
  out: boolean;
  outAt: string | null;
};

export type PrizesOverview = {
  prizes: PrizeStat[];
  totals: { plays: number; prizesGiven: number; noPrize: number; codesLeft: number };
  warnings: string[];
  /** The share out-of-stock prizes moved to "No prize". */
  movedBp: number;
};

export async function prizesOverview(
  admin: Client,
  formId: string,
): Promise<PrizesOverview | null> {
  const { game, prizes } = await loadGame(admin, formId);
  if (!game) return null;
  const [{ data: stats }, { count: plays }, { count: noPrize }] = await Promise.all([
    admin.rpc("reward_prize_stats", { p_game_id: game.id }),
    admin
      .from("reward_plays")
      .select("id", { count: "exact", head: true })
      .eq("game_id", game.id)
      .eq("is_test", false),
    admin
      .from("reward_plays")
      .select("id", { count: "exact", head: true })
      .eq("game_id", game.id)
      .eq("is_test", false)
      .eq("is_no_prize", true),
  ]);
  const byPrize = new Map((stats ?? []).map((s) => [s.prize_id, s]));
  const list: PrizeStat[] = prizes.map((p) => {
    const s = byPrize.get(p.id);
    const codesTotal = s?.codes_total ?? 0;
    const codesLeft = s?.codes_left ?? 0;
    const out =
      !p.is_no_prize &&
      ((p.stock !== null && p.given >= p.stock) ||
        (p.code_mode === "pool" && codesLeft === 0));
    return {
      id: p.id,
      label: p.label,
      chanceBp: p.chance_bp,
      isNoPrize: p.is_no_prize,
      given: p.given,
      stock: p.stock,
      stockLeft: p.stock === null ? null : Math.max(0, p.stock - p.given),
      codeMode: p.code_mode as PrizeStat["codeMode"],
      fixedCode: p.fixed_code,
      codesTotal,
      codesLeft,
      out,
      outAt: p.out_at,
    };
  });
  const warnings = list
    .filter((p) => p.codeMode === "pool")
    .map((p) => poolWarning(p.label, p.codesTotal, p.codesLeft))
    .filter((w): w is string => !!w);
  return {
    prizes: list,
    totals: {
      plays: plays ?? 0,
      prizesGiven: (plays ?? 0) - (noPrize ?? 0),
      noPrize: noPrize ?? 0,
      codesLeft: list.reduce((s, p) => s + (p.codeMode === "pool" ? p.codesLeft : 0), 0),
    },
    warnings,
    movedBp: list
      .filter((p) => !p.isNoPrize && p.out)
      .reduce((s, p) => s + p.chanceBp, 0),
  };
}

export type PlayRow = {
  id: string;
  at: string;
  /** Only for members who can see responses. */
  email: string | null;
  prize: string;
  noPrize: boolean;
  code: string | null;
  responseId: string;
};

/** The latest plays (test plays left out), newest first. */
export async function listPlays(
  admin: Client,
  formId: string,
  options: { prizeId?: string | null; showEmails: boolean; limit?: number },
): Promise<PlayRow[]> {
  const limit = options.limit ?? 50;
  const rows: {
    id: string;
    created_at: string;
    prize_label: string;
    is_no_prize: boolean;
    code: string | null;
    response_id: string;
  }[] = [];
  // A page at a time: the API returns at most 1,000 rows a request.
  for (let from = 0; from < limit; from += 1000) {
    let query = admin
      .from("reward_plays")
      .select("id, created_at, prize_label, is_no_prize, code, response_id")
      .eq("form_id", formId)
      .eq("is_test", false)
      .order("created_at", { ascending: false })
      .order("id")
      .range(from, Math.min(limit, from + 1000) - 1);
    if (options.prizeId) query = query.eq("prize_id", options.prizeId);
    const { data } = await query;
    rows.push(...(data ?? []));
    if ((data?.length ?? 0) < Math.min(1000, limit - from)) break;
  }
  const emails = options.showEmails
    ? await emailsFor(
        admin,
        formId,
        rows.map((p) => p.response_id),
      )
    : new Map<string, string>();
  return rows.map((p) => ({
    id: p.id,
    at: p.created_at,
    email: emails.get(p.response_id) ?? null,
    prize: p.prize_label,
    noPrize: p.is_no_prize,
    code: p.code,
    responseId: p.response_id,
  }));
}

async function emailsFor(
  admin: Client,
  formId: string,
  responseIds: string[],
): Promise<Map<string, string>> {
  if (!responseIds.length) return new Map();
  const { data: version } = await admin
    .from("form_versions")
    .select("schema")
    .eq("form_id", formId)
    .eq("status", "published")
    .maybeSingle();
  const question = version
    ? emailQuestion(version.schema as Pick<FormSchemaV1, "questions">)
    : null;
  if (!question) return new Map();
  const found = new Map<string, string>();
  for (let i = 0; i < responseIds.length; i += 200) {
    const { data } = await admin
      .from("answers")
      .select("response_id, value")
      .eq("question_id", question.id)
      .in("response_id", responseIds.slice(i, i + 200));
    for (const a of data ?? []) {
      const email = emailOf(a.value);
      if (email) found.set(a.response_id, email);
    }
  }
  return found;
}

/** An email answer, or a contact block's email. */
export function emailOf(value: unknown): string | null {
  const raw =
    typeof value === "string"
      ? value
      : value && typeof value === "object"
        ? (value as { email?: unknown }).email
        : null;
  return typeof raw === "string" && raw.includes("@") ? raw.trim() : null;
}

/** "When,Email,Prize,Code" rows for Export CSV. */
export function playsCsv(rows: PlayRow[], showEmails: boolean): string {
  const cell = (v: string) => {
    // Spreadsheet formulas never run from an export.
    const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const header = ["When", ...(showEmails ? ["Email"] : []), "Prize", "Code"];
  const lines = rows.map((r) =>
    [r.at, ...(showEmails ? [r.email ?? ""] : []), r.prize, r.code ?? ""]
      .map(cell)
      .join(","),
  );
  return [header.join(","), ...lines].join("\n");
}

// --- the terms page --------------------------------------------------

export type TermsView = {
  formTitle: string;
  kind: GameKind;
  prizes: { label: string; chance: string; stock: string; isNoPrize: boolean }[];
  endsAt: string | null;
  promoter: { name: string; address: string };
  limitBy: LimitBy;
  ageCheck: boolean;
};

/** The generated terms page: each prize, its chance, its stock and the
 * end date, with the promoter. Null when the form has no game. */
export async function termsView(
  admin: Client,
  formId: string,
): Promise<TermsView | null> {
  const [{ game, prizes }, { data: form }] = await Promise.all([
    loadGame(admin, formId),
    admin.from("forms").select("title").eq("id", formId).maybeSingle(),
  ]);
  if (!game?.kind || !form) return null;
  // Not public until the chances add up to 100% (HF-120).
  if (!chanceTotal(prizes.map((p) => ({ chanceBp: p.chance_bp }))).ok) return null;
  return {
    formTitle: form.title,
    kind: game.kind as GameKind,
    prizes: prizes.map((p) => ({
      label: p.label,
      chance: formatChance(p.chance_bp),
      stock: p.is_no_prize
        ? "n/a"
        : p.stock === null
          ? "No limit"
          : `${p.stock} (${Math.max(0, p.stock - p.given)} left)`,
      isNoPrize: p.is_no_prize,
    })),
    endsAt: game.ends_at,
    promoter: { name: game.promoter_name ?? "", address: game.promoter_address ?? "" },
    limitBy: game.limit_by as LimitBy,
    ageCheck: game.age_check,
  };
}

/** What the public form needs before submit: whether a game waits at
 * the end (for the age tick) and the points settings. Each only while
 * the workspace's plan has it (a downgrade turns them off). */
export async function publicRewards(
  admin: Client,
  formId: string,
  entitlements: Pick<Entitlements, "game_points" | "reward_games">,
): Promise<{
  points: PointsConfig | null;
  game: { kind: GameKind; ageCheck: boolean } | null;
}> {
  const { data } = await admin
    .from("reward_games")
    .select("kind, live_at, ends_at, age_check, points")
    .eq("form_id", formId)
    .maybeSingle();
  if (!data) return { points: null, game: null };
  const points = readPointsConfig(data.points);
  const gameOn =
    entitlements.reward_games &&
    !!data.kind &&
    !!data.live_at &&
    (!data.ends_at || Date.parse(data.ends_at) > Date.now());
  return {
    points: entitlements.game_points && pointsActive(points) ? points : null,
    game: gameOn ? { kind: data.kind as GameKind, ageCheck: data.age_check } : null,
  };
}
