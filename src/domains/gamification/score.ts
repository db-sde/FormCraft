import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import type { Entitlements } from "@/domains/billing/entitlements";
import {
  endingGame,
  pointsActive,
  readPointsConfig,
  scoreGame,
  type EndingGame,
  type PointsConfig,
} from "./points";

type Client = SupabaseClient<Database>;

/** A form's points and badges settings, or null when nothing is on. */
export async function formPointsConfig(
  admin: Client,
  formId: string,
): Promise<PointsConfig | null> {
  const { data } = await admin
    .from("reward_games")
    .select("points")
    .eq("form_id", formId)
    .maybeSingle();
  if (!data) return null;
  const config = readPointsConfig(data.points);
  return pointsActive(config) ? config : null;
}

/**
 * At submit (P3 spec 58): points and badges from the saved answers on
 * the path taken, kept on the response. The browser's counter is only
 * for show. Null when the form doesn't use points or badges, or the
 * workspace's plan no longer has them (Starter and up).
 */
export async function saveGameScore(
  admin: Client,
  responseId: string,
  formId: string,
  schema: Pick<FormSchemaV1, "questions">,
  input: { answers: Record<string, unknown>; path: readonly string[] },
  entitlements: Pick<Entitlements, "game_points">,
): Promise<EndingGame | null> {
  if (!entitlements.game_points) return null;
  const config = await formPointsConfig(admin, formId);
  if (!config) return null;
  const score = scoreGame(schema, config, input.answers, {
    finished: true,
    path: input.path,
  });
  const { error } = await admin
    .from("responses")
    .update({
      game_points: config.on ? score.points : null,
      badges: score.badges,
    })
    .eq("id", responseId);
  if (error) throw error;
  return endingGame(config, score);
}
