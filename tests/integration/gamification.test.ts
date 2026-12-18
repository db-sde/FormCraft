import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { createClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { completeResponse, startResponse } from "@/domains/responses";
import { parseFormSchema } from "@/domains/forms/schema";
import { publishForm } from "@/domains/forms/queries";
import { PLAN_ENTITLEMENTS } from "@/domains/billing/catalog";
import {
  addCodes,
  listPlays,
  playsCsv,
  prizesOverview,
  saveRewardSettings,
  savePromoter,
  setLegalTick,
  startGame,
  stopGame,
  termsView,
} from "@/domains/gamification/game";
import { playForResponse } from "@/domains/gamification/play";
import { gameOutput } from "@/domains/gamification/output";
import { loadResponseContext } from "@/domains/responses/context";
import { mergeContextFromResponse } from "@/domains/email-templates/queries";
import { mergePlain } from "@/domains/email-templates/render";
import { buildResponsesTable } from "@/domains/responses/dashboard";
import {
  ALREADY_PLAYED_EMAIL,
  NO_PRIZE_LABEL,
  PAYMENT_REFUSAL,
  TEST_CODE,
  pickPrize,
} from "@/domains/gamification/prizes";
import { SUGGESTED_BADGES } from "@/domains/gamification/points";
import { createTestLink, DEFAULT_TEST_SETTINGS } from "@/domains/testing/links";

/** Gamification (P3 spec 58) against the local database. */
const admin = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
const runId = crypto.randomUUID().slice(0, 8);

const SCHEMA = parseFormSchema({
  schemaVersion: 1,
  meta: { title: "Coffee survey" },
  theme: {},
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  questions: [
    {
      id: "q1",
      type: "short_text",
      order: 1,
      label: "Drink",
      required: true,
      settings: {},
    },
    { id: "q2", type: "long_text", order: 2, label: "Anything else?", settings: {} },
    { id: "q3", type: "email", order: 3, label: "Email", required: true, settings: {} },
  ],
  logic: [],
});

const POINTS = {
  on: true,
  perAnswer: 10,
  optionalBonus: 5,
  finish: 20,
  badges: SUGGESTED_BADGES.map((b) => ({ ...b, on: true })),
};

let userId: string;
let workspaceId: string;
const forms: Record<string, string> = {};

const pro = PLAN_ENTITLEMENTS.pro;
const ctxFor = (formId: string) => ({
  workspaceId,
  formId,
  userId,
  entitlements: { game_points: true, reward_games: pro.reward_games ?? true },
});

async function makeForm(name: string) {
  const { data: form } = await admin
    .from("forms")
    .insert({
      workspace_id: workspaceId,
      title: name,
      slug: `game-${name}-${runId}`,
      created_by: userId,
    })
    .select("id")
    .single();
  await admin.from("form_versions").insert({
    form_id: form!.id,
    status: "draft",
    version_number: 1,
    schema: SCHEMA as unknown as Json,
  });
  forms[name] = form!.id;
  return form!.id;
}

async function submit(
  formId: string,
  email: string,
  extra: Record<string, unknown> = {},
) {
  const { responseId } = await startResponse(admin, formId);
  const result = await completeResponse(
    admin,
    responseId,
    0,
    "q3",
    { q1: "Flat white", q3: email, ...extra },
    crypto.randomUUID(),
  );
  if (!result.ok) throw new Error(`submit: ${JSON.stringify(result)}`);
  return { responseId, result };
}

/** Saves a game, ticks the legal check, adds the promoter. */
async function setUp(
  formId: string,
  prizes: object[],
  game: Record<string, unknown> = {},
) {
  const saved = await saveRewardSettings(admin, ctxFor(formId), {
    points: POINTS,
    game: {
      kind: "wheel",
      limitBy: "email",
      endsAt: null,
      ageCheck: false,
      termsUrl: null,
      prizes,
      ...game,
    },
  });
  if (!saved.ok) throw new Error(saved.message);
  await setLegalTick(
    admin,
    { workspaceId, formId, userId, name: "Owner" },
    "owner",
    true,
  );
  await savePromoter(
    admin,
    { workspaceId, formId },
    {
      name: "Brew & Co Ltd",
      address: "12 High Street, Leeds",
    },
  );
  return saved;
}

const prize = (label: string, chanceBp: number, extra: object = {}) => ({
  label,
  chanceBp,
  isNoPrize: false,
  stock: null,
  codeMode: "none",
  fixedCode: null,
  ...extra,
});
const noPrize = (chanceBp: number) => ({
  label: NO_PRIZE_LABEL,
  chanceBp,
  isNoPrize: true,
  stock: null,
  codeMode: "none",
  fixedCode: null,
});

let ip = 0;
const nextIp = () => `203.0.113.${(ip += 1) % 250}`;

beforeAll(async () => {
  const { data: user } = await admin.auth.admin.createUser({
    email: `gamification-${runId}@example.com`,
    password: crypto.randomUUID(),
    email_confirm: true,
  });
  userId = user!.user!.id;
  const { data: ws } = await admin
    .from("workspaces")
    .insert({ name: "Brew", slug: `game-${runId}`, owner_id: userId, plan_id: "pro" })
    .select("id")
    .single();
  workspaceId = ws!.id;
});

afterAll(async () => {
  if (workspaceId) await admin.from("workspaces").delete().eq("id", workspaceId);
  if (userId) await admin.auth.admin.deleteUser(userId);
});

describe("points and badges", () => {
  it("saves game_points and badges at submit, worked out by the server", async () => {
    const formId = await makeForm("points");
    await saveRewardSettings(admin, ctxFor(formId), {
      points: POINTS,
      game: {
        kind: null,
        limitBy: "email",
        endsAt: null,
        ageCheck: false,
        termsUrl: null,
        prizes: [],
      },
    });
    await publishForm(admin, formId, admin);
    const { responseId, result } = await submit(formId, "pts@example.com", {
      q2: "More oat milk",
    });
    // 3 answers × 10, +5 for the optional one, +20 for finishing.
    expect(result.ok && result.game?.points).toBe(55);
    expect(result.ok && result.game?.badges.map((b) => b.id)).toEqual([
      "first",
      "half",
      "thorough",
      "done",
    ]);
    const { data } = await admin
      .from("responses")
      .select("game_points, badges")
      .eq("id", responseId)
      .single();
    expect(data).toEqual({
      game_points: 55,
      badges: ["first", "half", "thorough", "done"],
    });
    const table = await buildResponsesTable(admin, formId);
    expect(table.columns).toContain("Game points");
    expect(table.rows[0]["Game points"]).toBe(55);
  });
});

describe("publishing checks", () => {
  it("blocks publishing without the legal tick or address, then goes live", async () => {
    const formId = await makeForm("checks");
    const saved = await saveRewardSettings(admin, ctxFor(formId), {
      points: POINTS,
      game: {
        kind: "wheel",
        limitBy: "email",
        endsAt: null,
        ageCheck: false,
        termsUrl: null,
        prizes: [prize("10% off", 2000), noPrize(8000)],
      },
    });
    expect(saved.ok).toBe(true);
    await expect(publishForm(admin, formId, admin)).rejects.toMatchObject({
      code: "reward_not_ready",
      problem: { message: expect.stringMatching(/tick the prize promotion check/) },
    });
    await setLegalTick(
      admin,
      { workspaceId, formId, userId, name: "Owner" },
      "owner",
      true,
    );
    await expect(publishForm(admin, formId, admin)).rejects.toMatchObject({
      problem: { message: expect.stringMatching(/business name and address/) },
    });
    await savePromoter(
      admin,
      { workspaceId, formId },
      {
        name: "Brew & Co Ltd",
        address: "12 High Street, Leeds",
      },
    );
    await publishForm(admin, formId, admin);
    const { data } = await admin
      .from("reward_games")
      .select("live_at")
      .eq("form_id", formId)
      .single();
    expect(data!.live_at).not.toBeNull();
    expect((await termsView(admin, formId))?.promoter.name).toBe("Brew & Co Ltd");
  });

  it("refuses a live save that breaks the chances, and an editor's tick", async () => {
    const formId = await makeForm("live-save");
    await setUp(formId, [prize("10% off", 2000), noPrize(8000)]);
    await publishForm(admin, formId, admin);
    const broken = await saveRewardSettings(admin, ctxFor(formId), {
      points: POINTS,
      game: {
        kind: "wheel",
        limitBy: "email",
        endsAt: null,
        ageCheck: false,
        termsUrl: null,
        prizes: [prize("10% off", 2000), noPrize(7650)],
      },
    });
    expect(broken).toEqual({
      ok: false,
      message:
        "The game is live, so this can't be saved: Chances must add up to exactly 100%. Total 96.5%: add 3.5%.",
    });
    const editor = await setLegalTick(
      admin,
      { workspaceId, formId, userId, name: "Editor" },
      "editor",
      false,
    );
    expect(editor.ok).toBe(false);
  });

  it("keeps a reward game off a form that takes a payment", async () => {
    const formId = await makeForm("paid");
    await admin
      .from("forms")
      .update({ payment_config: { amount: 500, currency: "usd" } as unknown as Json })
      .eq("id", formId);
    const saved = await saveRewardSettings(admin, ctxFor(formId), {
      points: POINTS,
      game: {
        kind: "scratch",
        limitBy: "response",
        endsAt: null,
        ageCheck: false,
        termsUrl: null,
        prizes: [prize("Free cookie", 5000), noPrize(5000)],
      },
    });
    expect(saved).toEqual({ ok: false, message: PAYMENT_REFUSAL });
  });
});

describe("playing", () => {
  it("gives a prize with stock 5 only 5 times", async () => {
    const formId = await makeForm("stock");
    await setUp(formId, [prize("Mug", 10_000, { stock: 5 }), noPrize(0)], {
      limitBy: "response",
    });
    await publishForm(admin, formId, admin);
    const labels: string[] = [];
    for (let i = 0; i < 7; i += 1) {
      const { responseId } = await submit(formId, `stock${i}@example.com`);
      const reward = await playForResponse(admin, responseId, { ip: nextIp(), drawn: 0 });
      labels.push(reward?.status === "played" ? reward.label : "none");
    }
    expect(labels).toEqual([
      "Mug",
      "Mug",
      "Mug",
      "Mug",
      "Mug",
      NO_PRIZE_LABEL,
      NO_PRIZE_LABEL,
    ]);
    const overview = await prizesOverview(admin, formId);
    expect(overview?.prizes.find((p) => p.label === "Mug")).toMatchObject({
      given: 5,
      out: true,
    });
    // The out-of-stock chance moved to No prize, and the wheel shows it.
    expect(overview?.movedBp).toBe(10_000);
  });

  it("never gives two plays at the same moment the same pool code", async () => {
    const formId = await makeForm("pool");
    const saved = await setUp(
      formId,
      [prize("15% off", 10_000, { codeMode: "pool" }), noPrize(0)],
      { limitBy: "response" },
    );
    if (!saved.ok) throw new Error("not saved");
    const added = await addCodes(
      admin,
      formId,
      saved.prizeIds[0],
      Array.from({ length: 11 }, (_, i) => `BREW-${1000 + i}`).join("\n") + "\nBREW-1000",
    );
    expect(added).toMatchObject({ ok: true, added: 11, duplicates: 1 });
    await publishForm(admin, formId, admin);
    const responses = await Promise.all(
      Array.from({ length: 10 }, (_, i) => submit(formId, `pool${i}@example.com`)),
    );
    const plays = await Promise.all(
      responses.map(({ responseId }) =>
        admin.rpc("reward_play", {
          p_response_id: responseId,
          p_drawn: 0,
          p_email_hash: null as unknown as string,
          p_browser_hash: null as unknown as string,
        }),
      ),
    );
    const codes = plays.map((p) => (p.data as { code: string }).code);
    expect(codes.every((c) => /^BREW-\d+$/.test(c))).toBe(true);
    expect(new Set(codes).size).toBe(10);
    const overview = await prizesOverview(admin, formId);
    expect(overview?.totals.codesLeft).toBe(1);
    expect(overview?.warnings).toEqual(["Only 1 code left for 15% off."]);
  });

  it("lets an email play once, and shows the same result on reload", async () => {
    const formId = await makeForm("email");
    await setUp(formId, [
      prize("10% off", 10_000, { codeMode: "fixed", fixedCode: "THANKYOU10" }),
      noPrize(0),
    ]);
    await publishForm(admin, formId, admin);
    const first = await submit(formId, "Ana@Example.com");
    const reward = await playForResponse(admin, first.responseId, { ip: nextIp() });
    expect(reward).toMatchObject({
      status: "played",
      kind: "wheel",
      label: "10% off",
      code: "THANKYOU10",
      test: false,
    });
    const again = await playForResponse(admin, first.responseId, { ip: nextIp() });
    expect(again?.status === "played" && again.playId).toBe(
      reward?.status === "played" && reward.playId,
    );
    const second = await submit(formId, "ana@example.com ");
    expect(
      await playForResponse(admin, second.responseId, { ip: nextIp() }),
    ).toMatchObject({
      status: "already_played",
      message: ALREADY_PLAYED_EMAIL,
    });

    // The code reaches emails through {{reward.code}}, and the outputs.
    const ctx = await loadResponseContext(admin, first.responseId);
    expect(mergePlain("Your code: {{reward.code}}", mergeContextFromResponse(ctx!))).toBe(
      "Your code: THANKYOU10",
    );
    expect((await gameOutput(admin, formId, first.responseId)).played).toMatchObject({
      prize: "10% off",
      code: "THANKYOU10",
    });
    const plays = await listPlays(admin, formId, { showEmails: true });
    expect(plays).toHaveLength(1);
    expect(plays[0].email).toBe("Ana@Example.com");
    expect(playsCsv(plays, true)).toMatch(/Ana@Example\.com,10% off,THANKYOU10/);
  });

  it("plays a test response with TEST-0000 and uses no stock", async () => {
    const formId = await makeForm("test-play");
    await setUp(
      formId,
      [
        prize("Mug", 10_000, { stock: 3, codeMode: "fixed", fixedCode: "MUG" }),
        noPrize(0),
      ],
      { limitBy: "response" },
    );
    await publishForm(admin, formId, admin);
    const made = await createTestLink(admin, {
      workspaceId,
      formId,
      name: "Prize check",
      target: "live",
      expiry: "24h",
      settings: DEFAULT_TEST_SETTINGS,
      createdBy: userId,
    });
    if (!made.ok) throw new Error(made.message);
    const { responseId } = await startResponse(admin, formId, {
      test: { linkId: made.id, target: "live" },
    });
    const done = await completeResponse(
      admin,
      responseId,
      0,
      "q3",
      { q1: "Latte", q3: "test@example.com" },
      crypto.randomUUID(),
    );
    expect(done.ok).toBe(true);
    const reward = await playForResponse(admin, responseId, { ip: nextIp(), drawn: 0 });
    expect(reward).toMatchObject({ status: "played", code: TEST_CODE, test: true });
    const overview = await prizesOverview(admin, formId);
    expect(overview?.prizes.find((p) => p.label === "Mug")?.given).toBe(0);
    expect(overview?.totals.plays).toBe(0);
    expect(await listPlays(admin, formId, { showEmails: false })).toHaveLength(0);
  });

  it("asks for the age tick, and stops when the game is stopped", async () => {
    const formId = await makeForm("age");
    await setUp(formId, [prize("Mug", 5000), noPrize(5000)], {
      limitBy: "response",
      ageCheck: true,
    });
    await publishForm(admin, formId, admin);
    const first = await submit(formId, "age1@example.com");
    expect(await playForResponse(admin, first.responseId, { ip: nextIp() })).toBeNull();
    expect(
      await playForResponse(admin, first.responseId, { ip: nextIp(), ageOk: true }),
    ).toMatchObject({ status: "played" });
    await stopGame(admin, formId);
    const second = await submit(formId, "age2@example.com");
    expect(
      await playForResponse(admin, second.responseId, { ip: nextIp(), ageOk: true }),
    ).toBeNull();
    expect((await startGame(admin, formId, pro)).ok).toBe(false);
  });
});

describe("review fixes", () => {
  it("shows a stopped game's play again on reload", async () => {
    const formId = await makeForm("stopped");
    await setUp(
      formId,
      [prize("Mug", 10_000, { codeMode: "fixed", fixedCode: "MUG1" }), noPrize(0)],
      { kind: "scratch", limitBy: "response" },
    );
    await publishForm(admin, formId, admin);
    const { responseId } = await submit(formId, "stop@example.com");
    const first = await playForResponse(admin, responseId, { ip: nextIp(), drawn: 0 });
    await stopGame(admin, formId);
    const again = await playForResponse(admin, responseId, { ip: nextIp() });
    expect(again).toMatchObject({
      status: "played",
      kind: "scratch",
      label: "Mug",
      code: "MUG1",
      playId: first?.status === "played" ? first.playId : "none",
    });
  });

  it("stops new plays and points when the plan no longer has them", async () => {
    const formId = await makeForm("downgrade");
    await setUp(formId, [prize("Mug", 5000), noPrize(5000)], { limitBy: "response" });
    await publishForm(admin, formId, admin);
    const before = await submit(formId, "down1@example.com");
    const played = await playForResponse(admin, before.responseId, { ip: nextIp() });
    expect(played?.status).toBe("played");
    await admin
      .from("workspaces")
      .update({
        entitlement_overrides: { reward_games: false, game_points: false } as Json,
      })
      .eq("id", workspaceId);
    try {
      const after = await submit(formId, "down2@example.com");
      expect(after.result.ok && after.result.game).toBeFalsy();
      const { data: row } = await admin
        .from("responses")
        .select("game_points, badges")
        .eq("id", after.responseId)
        .single();
      expect(row).toEqual({ game_points: null, badges: null });
      expect(await playForResponse(admin, after.responseId, { ip: nextIp() })).toBeNull();
      // A play made before the downgrade still shows.
      expect(
        (await playForResponse(admin, before.responseId, { ip: nextIp() }))?.status,
      ).toBe("played");
    } finally {
      await admin
        .from("workspaces")
        .update({ entitlement_overrides: {} as Json })
        .eq("id", workspaceId);
    }
  });

  it("walks the chances in SQL the same way as pickPrize", async () => {
    const formId = await makeForm("sweep");
    // No prize in the middle, and a pool prize with no codes (out of
    // stock): its 20% goes to No prize.
    const saved = await setUp(
      formId,
      [
        prize("A", 1000),
        noPrize(3000),
        prize("Pool", 2000, { codeMode: "pool" }),
        prize("C", 4000),
      ],
      { limitBy: "response" },
    );
    if (!saved.ok) throw new Error("not saved");
    await publishForm(admin, formId, admin);
    const [a, none, pool, c] = saved.prizeIds;
    const odds = [
      { id: a, chanceBp: 1000, isNoPrize: false, out: false },
      { id: none, chanceBp: 3000, isNoPrize: true, out: false },
      { id: pool, chanceBp: 2000, isNoPrize: false, out: true },
      { id: c, chanceBp: 4000, isNoPrize: false, out: false },
    ];
    const { responseId } = await submit(formId, "sweep@example.com");
    const draws = [0, 999, 1000, 5999, 6000, 9999];
    for (let d = 0; d < 10_000; d += 500) draws.push(d);
    for (const drawn of draws) {
      await admin.from("reward_plays").delete().eq("response_id", responseId);
      const { data, error } = await admin.rpc("reward_play", {
        p_response_id: responseId,
        p_drawn: drawn,
        p_email_hash: null as unknown as string,
        p_browser_hash: null as unknown as string,
      });
      expect(error).toBeNull();
      expect({ drawn, prize: (data as { prize_id: string }).prize_id }).toEqual({
        drawn,
        prize: pickPrize(odds, drawn),
      });
    }
  });

  it("saves a live game's prizes all at once, or not at all", async () => {
    const formId = await makeForm("atomic");
    const saved = await setUp(
      formId,
      [prize("A", 1000), prize("C", 2000), noPrize(7000)],
      { limitBy: "response" },
    );
    if (!saved.ok) throw new Error("not saved");
    await publishForm(admin, formId, admin);
    const [a, , none] = saved.prizeIds;
    const { data: game } = await admin
      .from("reward_games")
      .select("id")
      .eq("form_id", formId)
      .single();
    // Short of 100% on a live game: refused, nothing changed.
    const bad = await admin.rpc("reward_save_prizes", {
      p_game_id: game!.id,
      p_prizes: [
        { id: a, label: "A", chance_bp: 3000, is_no_prize: false, code_mode: "none" },
        { id: none, label: NO_PRIZE_LABEL, chance_bp: 6000, is_no_prize: true },
      ] as Json,
    });
    expect(bad.error).not.toBeNull();
    const { count } = await admin
      .from("reward_prizes")
      .select("id", { count: "exact", head: true })
      .eq("game_id", game!.id);
    expect(count).toBe(3);
    // Removing C and raising A in one save.
    const good = await saveRewardSettings(admin, ctxFor(formId), {
      points: POINTS,
      game: {
        kind: "wheel",
        limitBy: "response",
        endsAt: null,
        ageCheck: false,
        termsUrl: null,
        prizes: [
          { ...prize("A", 3000), id: a },
          { ...noPrize(7000), id: none },
        ],
      },
    });
    expect(good).toMatchObject({ ok: true, oddsChanged: true, prizeIds: [a, none] });
    const { data: left } = await admin
      .from("reward_prizes")
      .select("label, chance_bp")
      .eq("game_id", game!.id)
      .order("position");
    expect(left).toEqual([
      { label: "A", chance_bp: 3000 },
      { label: NO_PRIZE_LABEL, chance_bp: 7000 },
    ]);
  });

  it("says the code was emailed only when the confirmation carries it", async () => {
    const formId = await makeForm("emailed");
    await setUp(formId, [
      prize("10% off", 10_000, { codeMode: "fixed", fixedCode: "TEN" }),
      noPrize(0),
    ]);
    await admin
      .from("confirmation_emails")
      .insert({ form_id: formId, enabled: true, recipient_question_id: "q3" });
    await publishForm(admin, formId, admin);
    const atSubmit = await submit(formId, "mail1@example.com");
    expect(
      await playForResponse(admin, atSubmit.responseId, {
        ip: nextIp(),
        atSubmit: true,
      }),
    ).toMatchObject({ status: "played", code: "TEN", emailed: true });
    // Played later (after "Try again"): the email went without it.
    const later = await submit(formId, "mail2@example.com");
    await admin
      .from("confirmation_email_log")
      .insert({ response_id: later.responseId, form_id: formId, status: "sent" });
    expect(
      await playForResponse(admin, later.responseId, { ip: nextIp() }),
    ).toMatchObject({ status: "played", emailed: false });
  });

  it("moves the game, prizes, codes and plays with the form", async () => {
    const formId = await makeForm("move");
    const saved = await setUp(
      formId,
      [prize("Code", 10_000, { codeMode: "pool" }), noPrize(0)],
      { limitBy: "response" },
    );
    if (!saved.ok) throw new Error("not saved");
    await addCodes(admin, formId, saved.prizeIds[0], "M-1\nM-2");
    await publishForm(admin, formId, admin);
    const { responseId } = await submit(formId, "move@example.com");
    await playForResponse(admin, responseId, { ip: nextIp(), drawn: 0 });
    const { data: other } = await admin
      .from("workspaces")
      .insert({ name: "Other", slug: `game-other-${runId}`, owner_id: userId })
      .select("id")
      .single();
    try {
      await admin.from("forms").update({ workspace_id: other!.id }).eq("id", formId);
      const { data: game } = await admin
        .from("reward_games")
        .select("id, workspace_id")
        .eq("form_id", formId)
        .single();
      const tables = await Promise.all([
        admin.from("reward_prizes").select("workspace_id").eq("game_id", game!.id),
        admin.from("reward_codes").select("workspace_id").in("prize_id", saved.prizeIds),
        admin.from("reward_plays").select("workspace_id").eq("form_id", formId),
      ]);
      expect(game!.workspace_id).toBe(other!.id);
      for (const { data } of tables) {
        expect(data!.length).toBeGreaterThan(0);
        expect(new Set(data!.map((r) => r.workspace_id))).toEqual(new Set([other!.id]));
      }
    } finally {
      await admin.from("forms").delete().eq("id", formId);
      await admin.from("workspaces").delete().eq("id", other!.id);
    }
  });
});
