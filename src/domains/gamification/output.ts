import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { badgeNames, readPointsConfig } from "./points";

type Client = SupabaseClient<Database>;

/**
 * A response's points, badges and reward (P3 spec 58), for everywhere
 * answers go: the responses table and exports, webhooks and apps, and
 * {{reward.prize}}, {{reward.code}} and {{game.points}} in emails.
 */
export type GameOutput = {
  points: number | null;
  /** "🏅 Halfway there", in the order they were set up. */
  badges: string[];
  /** A prize won ("No prize this time" counts as none). */
  reward: { prize: string; code: string | null; playId: string } | null;
  /** The play, prize or not. */
  played: { prize: string; noPrize: boolean; code: string | null; playId: string } | null;
};

export const EMPTY_GAME_OUTPUT: GameOutput = {
  points: null,
  badges: [],
  reward: null,
  played: null,
};

/** The four fields as integrations and the table show them. */
export function gameFields(output: GameOutput): Record<string, string | number | null> {
  return {
    "Game points": output.points,
    Badges: output.badges.join(", "),
    Prize: output.played?.prize ?? "",
    "Coupon code": output.played?.code ?? "",
  };
}

/** Responses' points, badges and plays, by response id. */
export async function gameOutputs(
  admin: Client,
  formId: string,
  responseIds: string[],
): Promise<Map<string, GameOutput>> {
  const out = new Map<string, GameOutput>();
  if (!responseIds.length) return out;
  const { data: game } = await admin
    .from("reward_games")
    .select("points")
    .eq("form_id", formId)
    .maybeSingle();
  if (!game) return out;
  const config = readPointsConfig(game.points);
  for (let i = 0; i < responseIds.length; i += 200) {
    const ids = responseIds.slice(i, i + 200);
    const [{ data: rows }, { data: plays }] = await Promise.all([
      admin.from("responses").select("id, game_points, badges").in("id", ids),
      admin
        .from("reward_plays")
        .select("id, response_id, prize_label, is_no_prize, code")
        .in("response_id", ids),
    ]);
    const byResponse = new Map((plays ?? []).map((p) => [p.response_id, p]));
    for (const row of rows ?? []) {
      const play = byResponse.get(row.id);
      if (row.game_points === null && !row.badges?.length && !play) continue;
      out.set(row.id, {
        points: row.game_points,
        badges: badgeNames(config, row.badges),
        reward:
          play && !play.is_no_prize
            ? { prize: play.prize_label, code: play.code, playId: play.id }
            : null,
        played: play
          ? {
              prize: play.prize_label,
              noPrize: play.is_no_prize,
              code: play.code,
              playId: play.id,
            }
          : null,
      });
    }
  }
  return out;
}

export async function gameOutput(
  admin: Client,
  formId: string,
  responseId: string,
): Promise<GameOutput> {
  return (
    (await gameOutputs(admin, formId, [responseId])).get(responseId) ?? EMPTY_GAME_OUTPUT
  );
}
