import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { parseFormSchema } from "@/domains/forms/schema";
import {
  DEFAULT_POINTS,
  SUGGESTED_BADGES,
  badgeNames,
  badgeToast,
  endingGame,
  newBadges,
  pointsActive,
  readPointsConfig,
  scoreGame,
  type PointsConfig,
} from "@/domains/gamification/points";
import {
  GameInput,
  NO_PRIZE_COLOR,
  PAYMENT_REFUSAL,
  chanceTotal,
  effectiveOdds,
  examplePrizes,
  formatChance,
  inkOn,
  parseChance,
  parseCodes,
  pickPrize,
  poolWarning,
  prizeProblems,
  shortLabel,
  sliceColors,
  stopRotation,
  type OddsPrize,
} from "@/domains/gamification/prizes";
import { emailQuestion, readyProblems } from "@/domains/gamification/game";
import { drawNumber, emailHash } from "@/domains/gamification/play";
import { gameFields } from "@/domains/gamification/output";
import { renderRecall, unknownRecallTokens } from "@/domains/logic/recall";
import { mergePlain } from "@/domains/email-templates/render";
import { MERGE_TAG } from "@/domains/email-templates/schema";
import { resolveSource, sourceOptions } from "@/domains/connectors/mapping";
import { buildWebhookPayload } from "@/domains/webhooks/payload";
import type { ResponseContext } from "@/domains/responses/context";

/** P3 spec 58: points, badges, and spin-the-wheel or scratch-card rewards. */

function survey() {
  return parseFormSchema({
    schemaVersion: 1,
    meta: { title: "Coffee survey" },
    theme: {},
    endings: [{ id: "end", title: "Thanks", isDefault: true }],
    questions: [
      {
        id: "q1",
        type: "short_text",
        order: 1,
        label: "Name",
        settings: {},
        required: true,
      },
      {
        id: "q2",
        type: "short_text",
        order: 2,
        label: "Drink",
        settings: {},
        required: true,
      },
      {
        id: "q3",
        type: "short_text",
        order: 3,
        label: "Shop",
        settings: {},
        required: true,
      },
      { id: "q4", type: "long_text", order: 4, label: "Anything else?", settings: {} },
      { id: "q5", type: "email", order: 5, label: "Email", settings: {}, required: true },
    ],
    logic: [],
  });
}

const ON: PointsConfig = {
  ...DEFAULT_POINTS,
  on: true,
  perAnswer: 10,
  optionalBonus: 5,
  finish: 20,
  badges: SUGGESTED_BADGES.map((b) => ({ ...b, on: true })),
};

describe("points and badges", () => {
  it("3 answers are 30 points, an optional one adds 15, finishing adds 20", () => {
    const schema = survey();
    const three = { q1: "Ana", q2: "Flat white", q3: "Brew & Co" };
    expect(scoreGame(schema, ON, three, { finished: false }).points).toBe(30);
    const optional = { ...three, q4: "More oat milk" };
    expect(scoreGame(schema, ON, optional, { finished: false }).points).toBe(45);
    expect(
      scoreGame(schema, ON, { ...optional, q5: "ana@example.com" }, { finished: true })
        .points,
    ).toBe(5 * 10 + 5 + 20);
  });

  it("gives no points with the counter off, but badges still count", () => {
    const schema = survey();
    const off = { ...ON, on: false };
    const score = scoreGame(
      schema,
      off,
      { q1: "a", q2: "b", q3: "c" },
      { finished: false },
    );
    expect(score.points).toBe(0);
    expect(score.badges).toContain("first");
    expect(endingGame(off, score).points).toBeNull();
  });

  it("earns percentage badges by how far along the path, and 100% on finishing", () => {
    const schema = survey();
    const ids = (answers: Record<string, unknown>, finished = false) =>
      scoreGame(schema, ON, answers, { finished }).badges;
    expect(ids({})).toEqual([]);
    expect(ids({ q1: "a" })).toEqual(["first"]);
    expect(ids({ q1: "a", q2: "b", q3: "c" })).toEqual(["first", "half"]);
    expect(ids({ q4: "x" })).toEqual(["first", "thorough"]);
    expect(ids({ q1: "a" }, true)).toEqual(["first", "half", "done"]);
    // On a shorter path, the share is of the questions shown.
    expect(
      scoreGame(schema, ON, { q1: "a" }, { finished: false, path: ["q1", "q2"] }).badges,
    ).toContain("half");
  });

  it("toasts only new badges, and names them for exports", () => {
    const schema = survey();
    const before = scoreGame(schema, ON, { q1: "a" }, { finished: false });
    const after = scoreGame(
      schema,
      ON,
      { q1: "a", q2: "b", q3: "c" },
      { finished: false },
    );
    expect(newBadges(before, after)).toEqual(["half"]);
    expect(badgeToast({ name: "Halfway there", emoji: "🏅" })).toBe("Halfway there · 🏅");
    expect(badgeNames(ON, ["half"])).toEqual(["🏅 Halfway there"]);
  });

  it("reads a stored config safely", () => {
    expect(readPointsConfig(null)).toEqual(DEFAULT_POINTS);
    expect(readPointsConfig({ on: true, perAnswer: 5000 })).toEqual(DEFAULT_POINTS);
    expect(pointsActive(DEFAULT_POINTS)).toBe(false);
    expect(pointsActive(ON)).toBe(true);
  });
});

describe("chances", () => {
  it("parses and formats percents in hundredths", () => {
    expect(parseChance("20")).toBe(2000);
    expect(parseChance("0.5")).toBe(50);
    expect(parseChance("44,5 %")).toBe(4450);
    expect(parseChance("101")).toBeNull();
    expect(parseChance("abc")).toBeNull();
    expect(formatChance(50)).toBe("0.5%");
    expect(formatChance(4450)).toBe("44.5%");
  });

  it("shows a red total until the chances make 100%", () => {
    expect(chanceTotal([{ chanceBp: 2000 }, { chanceBp: 7650 }])).toEqual({
      ok: false,
      totalBp: 9650,
      text: "Total 96.5%: add 3.5%",
    });
    expect(chanceTotal([{ chanceBp: 10300 }]).text).toBe("Total 103%: take off 3%");
    expect(chanceTotal(examplePrizes()).ok).toBe(true);
  });

  it("blocks 96.5% from publishing", () => {
    const prizes = examplePrizes();
    prizes[1].chanceBp = 7650;
    expect(prizeProblems(prizes)).toEqual([
      "Chances must add up to exactly 100%. Total 96.5%: add 3.5%.",
    ]);
    expect(prizeProblems(examplePrizes())).toEqual([]);
  });

  it("needs one no-prize slice and unique names", () => {
    const [win] = examplePrizes();
    expect(
      prizeProblems([
        { ...win, chanceBp: 5000 },
        { ...win, chanceBp: 5000 },
      ]),
    ).toEqual(['Keep one "No prize this time" slice.', "Two prizes have the same name."]);
  });

  it("validates a game's input", () => {
    const game = {
      kind: "wheel",
      limitBy: "email",
      endsAt: null,
      ageCheck: false,
      termsUrl: "http://not-secure.example",
      prizes: examplePrizes(),
    };
    expect(GameInput.safeParse(game).success).toBe(false);
    expect(GameInput.safeParse({ ...game, termsUrl: null }).success).toBe(true);
  });
});

describe("the draw", () => {
  const prizes: OddsPrize[] = [
    { id: "a", chanceBp: 1000, isNoPrize: false, out: false },
    { id: "b", chanceBp: 2500, isNoPrize: false, out: false },
    { id: "c", chanceBp: 50, isNoPrize: false, out: false },
    { id: "none", chanceBp: 6450, isNoPrize: true, out: false },
  ];

  // 100,000 plays of the real draw: 1 point is about 6 standard
  // deviations even for the 25% prize, so chance alone never fails it
  // (at 10,000 it was 2, and it did).
  it("lands each prize within 1 percentage point over 100,000 plays", () => {
    const counts = new Map<string, number>();
    for (let i = 0; i < 100_000; i += 1) {
      const id = pickPrize(prizes, drawNumber());
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    for (const p of prizes) {
      const share = ((counts.get(p.id) ?? 0) / 100_000) * 100;
      expect(Math.abs(share - p.chanceBp / 100)).toBeLessThan(1);
    }
  });

  it("covers 0..9999 exactly, in order", () => {
    expect(pickPrize(prizes, 0)).toBe("a");
    expect(pickPrize(prizes, 999)).toBe("a");
    expect(pickPrize(prizes, 1000)).toBe("b");
    expect(pickPrize(prizes, 3549)).toBe("c");
    expect(pickPrize(prizes, 3550)).toBe("none");
    expect(pickPrize(prizes, 9999)).toBe("none");
  });

  it("moves an out-of-stock prize's chance to No prize", () => {
    const out = prizes.map((p) => (p.id === "b" ? { ...p, out: true } : p));
    const odds = effectiveOdds(out);
    expect(odds.get("b")).toBe(0);
    expect(odds.get("none")).toBe(6450 + 2500);
    expect([...odds.values()].reduce((s, v) => s + v, 0)).toBe(10_000);
    for (let d = 0; d < 10_000; d += 7) expect(pickPrize(out, d)).not.toBe("b");
  });
});

describe("the wheel", () => {
  it("stops the pointer in the middle of the winning slice", () => {
    // 4 slices of 90°: slice 1 spans 90–180, its middle is 135.
    const r = stopRotation(1, 4);
    expect(r).toBe(5 * 360 + 225);
    // The slice now under the pointer (top), going clockwise.
    const under = (360 - (r % 360)) % 360;
    expect(under).toBe(135);
    expect(stopRotation(0, 2, 3)).toBe(3 * 360 + 270);
  });

  it("colours slices from the theme, with No prize grey", () => {
    const colors = sliceColors(examplePrizes(), "#C93A23");
    expect(colors).toEqual(["#C93A23", NO_PRIZE_COLOR]);
    expect(inkOn("#C93A23")).toBe("#FFFFFF");
    expect(inkOn(NO_PRIZE_COLOR)).toBe("#17181C");
    expect(shortLabel("10% off your next order")).toBe("10% off your");
  });
});

describe("coupon codes", () => {
  it("reads pasted codes or a CSV's first column, dropping duplicates", () => {
    expect(
      parseCodes('BREW-1\nBREW-2\r\n"BREW-3",used\nBREW-1\n\n' + "x".repeat(41)),
    ).toEqual({
      codes: ["BREW-1", "BREW-2", "BREW-3"],
      duplicates: 1,
      invalid: 1,
    });
  });

  it("warns at 90% used", () => {
    expect(poolWarning("15% off", 500, 51)).toBeNull();
    expect(poolWarning("15% off", 500, 48)).toBe("Only 48 codes left for 15% off.");
    expect(poolWarning("15% off", 500, 0)).toMatch(/No codes left/);
  });
});

describe("publishing checks", () => {
  const ready = {
    game: {
      kind: "wheel",
      limit_by: "email",
      legal_ack_at: "2026-12-18T10:00:00Z",
      promoter_name: "Brew & Co Ltd",
      promoter_address: "12 High Street, Leeds",
    },
    prizes: examplePrizes(),
    takesPayment: false,
    schema: survey(),
    entitlements: { reward_games: true },
  };

  it("passes a ready game", () => {
    expect(readyProblems(ready)).toEqual([]);
    expect(emailQuestion(survey())?.id).toBe("q5");
  });

  it("blocks without the legal tick or business address", () => {
    const problems = readyProblems({
      ...ready,
      game: { ...ready.game, legal_ack_at: null, promoter_address: " " },
    });
    expect(problems).toHaveLength(2);
    expect(problems[0]).toMatch(/tick the prize promotion check/);
    expect(problems[1]).toMatch(/business name and address/);
  });

  it("refuses a form that takes a payment, and the plan without games", () => {
    expect(readyProblems({ ...ready, takesPayment: true })).toEqual([PAYMENT_REFUSAL]);
    expect(PAYMENT_REFUSAL).toMatch(/Playing must be free/);
    expect(readyProblems({ ...ready, entitlements: { reward_games: false } })[0]).toMatch(
      /Pro/,
    );
  });

  it("needs a required email question for once per email", () => {
    const noEmail = parseFormSchema({
      ...survey(),
      questions: survey().questions.filter((q) => q.type !== "email"),
    });
    expect(readyProblems({ ...ready, schema: noEmail })).toEqual([
      '"Once per email address" needs a required email question.',
    ]);
    expect(
      readyProblems({
        ...ready,
        schema: noEmail,
        game: { ...ready.game, limit_by: "browser" },
      }),
    ).toEqual([]);
  });

  it("has nothing to check without a game", () => {
    expect(readyProblems({ ...ready, game: { ...ready.game, kind: null } })).toEqual([]);
  });
});

describe("where the reward goes", () => {
  it("hashes emails with the game's salt, ignoring case and spaces", () => {
    expect(emailHash("salt", " Ana@Example.com ")).toBe(
      emailHash("salt", "ana@example.com"),
    );
    expect(emailHash("salt", "ana@example.com")).not.toBe(
      emailHash("other", "ana@example.com"),
    );
  });

  it("recalls the prize and code at an ending", () => {
    const schema = survey();
    const text = "You won {{reward.prize}}: {{reward.code}} ({{game.points}} pts)";
    expect(
      renderRecall(text, {
        schema,
        answers: {},
        variables: {},
        hidden: {},
        reward: { prize: "15% off", code: "BREW-4471" },
        gamePoints: 180,
      }),
    ).toBe("You won 15% off: BREW-4471 (180 pts)");
    // At an ending, not inside a question.
    expect(unknownRecallTokens(text, schema)).toEqual([]);
    expect(unknownRecallTokens(text, schema, "q2")).toHaveLength(3);
  });

  it("puts the code in emails with {{reward.code}}", () => {
    const text =
      "Your code: {{reward.code}}, prize {{reward.prize}}, {{game.points}} points";
    expect(text.match(MERGE_TAG)).toHaveLength(3);
    expect(
      mergePlain(text, {
        formTitle: "Coffee survey",
        answers: {},
        hidden: {},
        answerLines: [],
        reward: { prize: "15% off", code: "BREW-4471" },
        gamePoints: 180,
      }),
    ).toBe("Your code: BREW-4471, prize 15% off, 180 points");
  });

  it("sends the play to webhooks and apps", () => {
    const payload = buildWebhookPayload({
      eventId: "e1",
      formId: "f1",
      responseId: "r1",
      submittedAt: "2026-12-18T10:00:00Z",
      endingId: null,
      answers: {},
      reward: { prize: "15% off", code: "BREW-4471", play_id: "p1" },
      game: { points: 180, badges: ["🏅 Halfway there"] },
    });
    expect(payload.reward).toEqual({
      prize: "15% off",
      code: "BREW-4471",
      play_id: "p1",
    });
    expect(payload.game?.points).toBe(180);

    const output = {
      points: 180,
      badges: ["🏅 Halfway there"],
      reward: { prize: "15% off", code: "BREW-4471", playId: "p1" },
      played: { prize: "15% off", noPrize: false, code: "BREW-4471", playId: "p1" },
    };
    expect(gameFields(output)).toEqual({
      "Game points": 180,
      Badges: "🏅 Halfway there",
      Prize: "15% off",
      "Coupon code": "BREW-4471",
    });
    const schema = survey();
    expect(sourceOptions(schema).map((o) => o.value)).not.toContain("meta:prize");
    expect(sourceOptions(schema, { rewards: true }).map((o) => o.value)).toContain(
      "meta:coupon_code",
    );
    const ctx = {
      id: "r1",
      completedAt: null,
      form: { id: "f1", title: "Coffee survey", workspaceId: "w1" },
      schema,
      answers: {},
      hidden: {},
      variables: {},
      game: output,
    } as unknown as ResponseContext;
    expect(resolveSource(ctx, "meta:coupon_code")).toBe("BREW-4471");
    expect(resolveSource(ctx, "meta:game_points")).toBe(180);
  });
});

describe("review fixes", () => {
  it("adds the prize and code to a confirmation email that doesn't show it", async () => {
    const { withReward } = await import("@/domains/notifications/confirmation");
    const email = {
      subject: "Thanks",
      html: "<html><body>Thanks</body></html>",
      text: "Thanks",
    };
    const out = withReward(email, { prize: "15% off <now>", code: "BREW15" });
    expect(out.text).toBe("Thanks\n\nYou won 15% off <now>. Your code: BREW15");
    expect(out.html).toContain("BREW15");
    expect(out.html).toContain("15% off &#60;now&#62;");
    expect(out.html.indexOf("BREW15")).toBeLessThan(out.html.indexOf("</body>"));
    // Already there through {{reward.code}}: not twice.
    const shown = { ...email, text: "Your code: BREW15" };
    expect(withReward(shown, { prize: "15% off", code: "BREW15" })).toBe(shown);
    expect(withReward(email, { prize: "Hug", code: null })).toBe(email);
  });

  it("turns points and games off on the public form when the plan drops", async () => {
    const { publicRewards } = await import("@/domains/gamification/game");
    const row = {
      kind: "wheel",
      live_at: "2026-12-01T00:00:00Z",
      ends_at: null,
      age_check: true,
      points: { ...DEFAULT_POINTS, on: true },
    };
    const admin = {
      from: () => ({
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row }) }) }),
      }),
    } as never;
    const pro = await publicRewards(admin, "f", {
      game_points: true,
      reward_games: true,
    });
    expect(pro.game).toEqual({ kind: "wheel", ageCheck: true });
    expect(pro.points).not.toBeNull();
    const starter = await publicRewards(admin, "f", {
      game_points: true,
      reward_games: false,
    });
    expect(starter.game).toBeNull();
    expect(starter.points).not.toBeNull();
    const free = await publicRewards(admin, "f", {
      game_points: false,
      reward_games: false,
    });
    expect(free).toEqual({ points: null, game: null });
  });

  it("draws whole numbers from 0 to 9,999", async () => {
    const { drawNumber } = await import("@/domains/gamification/play");
    for (let i = 0; i < 2000; i += 1) {
      const n = drawNumber();
      expect(Number.isInteger(n) && n >= 0 && n <= 9999).toBe(true);
    }
  });
});
