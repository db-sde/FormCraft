import { createHash, randomInt } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { hitRateLimit } from "@/domains/abuse";
import { renderEmailHtml } from "@/domains/notifications/email-layout";
import { defaultSender, type Send } from "@/domains/notifications/mailer";
import { adminEmails } from "@/domains/connectors/upkeep";
import {
  getConfirmationSettings,
  recipientFrom,
} from "@/domains/notifications/confirmation";
import { resolveEntitlements } from "@/domains/billing/entitlements";
import { emailOf, emailQuestion } from "./game";
import {
  ALREADY_PLAYED_BROWSER,
  ALREADY_PLAYED_EMAIL,
  inkOn,
  sliceColors,
  type GameKind,
} from "./prizes";

type Client = SupabaseClient<Database>;

/**
 * The draw (P3 spec 58, "Fair play"). It happens on the server when the
 * response is saved, before any animation: the browser only animates to
 * the result it's given. The number comes from crypto.randomInt, never
 * Math.random; the database (reward_play) does the rest in one
 * transaction and keeps the number and the odds with the play.
 */

export type RewardSlice = { label: string; color: string; ink: string };

/** What the ending shows. Unused codes never reach the browser: only
 * the code this play won. */
export type EndingReward =
  | {
      status: "played";
      playId: string;
      kind: GameKind;
      /** The wheel as it was for this play (out-of-stock prizes off). */
      slices: RewardSlice[];
      /** Which slice won. */
      index: number;
      label: string;
      noPrize: boolean;
      code: string | null;
      test: boolean;
      /** The confirmation email carries the code too. */
      emailed: boolean;
      termsHref: string;
    }
  | { status: "already_played"; kind: GameKind; message: string; termsHref: string }
  | {
      status: "try_later";
      kind: GameKind;
      message: string;
      termsHref: string;
      /** "Try again" asks POST /api/responses/{id}/reward with these. */
      retry: { responseId: string; ageOk: boolean };
    };

/** SHA-256 of the lower-cased, trimmed email with the form's salt. */
export function emailHash(salt: string, email: string): string {
  return createHash("sha256")
    .update(`${salt}:${email.trim().toLowerCase()}`)
    .digest("hex");
}

export function browserHash(salt: string, visitorId: string): string {
  return createHash("sha256").update(`${salt}:browser:${visitorId}`).digest("hex");
}

/** A number from 0 to 9,999 (hundredths of a percent). */
export function drawNumber(): number {
  return randomInt(0, 10_000);
}

type PlayResult = {
  status: "played" | "already_played" | "not_completed" | "no_game";
  repeat?: boolean;
  kind?: GameKind;
  play_id?: string;
  prize_id?: string;
  label?: string;
  no_prize?: boolean;
  code?: string | null;
  test?: boolean;
  ran_out?: boolean;
  by?: "email" | "browser";
};

export function termsHref(slug: string, termsUrl: string | null): string {
  return termsUrl ?? `/f/${slug}/prize-terms`;
}

/**
 * Plays the form's game for a completed response, or returns the play it
 * already had (whatever the game's state now: stopped, ended or off the
 * plan). Null when there's no game to play: none set up or live, ended,
 * not on the workspace's plan, a payment form, the age tick not given,
 * or no email to limit by.
 */
export async function playForResponse(
  admin: Client,
  responseId: string,
  options: {
    ip: string;
    /** "I'm 18 or over" was ticked (only asked when the game wants it). */
    ageOk?: boolean;
    /** Tests pass a number; otherwise crypto.randomInt. */
    drawn?: number;
    /** At submit, before the confirmation email goes: a code won now is
     * in that email. Later (POST /reward) only if the email went after
     * the play. */
    atSubmit?: boolean;
    send?: Send | null;
    /** Where the owners' "ran out" email is sent from (after the reply). */
    later?: (task: () => Promise<unknown>) => void;
  },
): Promise<EndingReward | null> {
  const { data: response } = await admin
    .from("responses")
    .select(
      "id, form_id, form_version_id, status, visitor_id, spam_suspected, forms!inner(slug, workspace_id, payment_config, workspaces!inner(entitlement_overrides, plans!workspaces_plan_id_fkey(entitlements)))",
    )
    .eq("id", responseId)
    .maybeSingle();
  if (!response || response.status !== "completed" || response.spam_suspected) {
    return null;
  }
  const form = response.forms as unknown as {
    slug: string;
    workspace_id: string;
    payment_config: unknown;
    workspaces: {
      entitlement_overrides: unknown;
      plans: { entitlements: unknown } | null;
    };
  };
  const [{ data: game }, { data: existing }] = await Promise.all([
    admin
      .from("reward_games")
      .select("id, kind, live_at, ends_at, age_check, limit_by, salt, terms_url")
      .eq("form_id", response.form_id)
      .maybeSingle(),
    // A play it already had: the same result on every reload.
    admin
      .from("reward_plays")
      .select("id, kind, created_at")
      .eq("response_id", responseId)
      .maybeSingle(),
  ]);
  if (!existing) {
    if (!game?.kind || !game.live_at || form.payment_config != null) return null;
    if (game.ends_at && Date.parse(game.ends_at) <= Date.now()) return null;
    if (game.age_check && !options.ageOk) return null;
    // Pro and up, on the plan the workspace has now.
    const entitlements = resolveEntitlements(
      form.workspaces.plans?.entitlements,
      form.workspaces.entitlement_overrides as never,
    );
    if (!entitlements.reward_games) return null;
  }
  const kind = (existing?.kind ?? game!.kind) as GameKind;
  const terms = termsHref(form.slug, game?.terms_url ?? null);

  // Who's playing: the email (hashed with the form's salt) or the browser.
  let email: string | null = null;
  let emailKey: string | null = null;
  let browserKey: string | null = null;
  const { data: version } = await admin
    .from("form_versions")
    .select("schema")
    .eq("id", response.form_version_id)
    .maybeSingle();
  const schema = version?.schema as Pick<FormSchemaV1, "questions" | "theme"> | undefined;
  const question = schema ? emailQuestion(schema) : null;
  if (question && !existing) {
    const { data: answer } = await admin
      .from("answers")
      .select("value")
      .eq("response_id", responseId)
      .eq("question_id", question.id)
      .maybeSingle();
    email = emailOf(answer?.value);
  }
  if (!existing && game) {
    if (game.limit_by === "email") {
      if (!email) return null;
      emailKey = emailHash(game.salt, email);
    } else if (game.limit_by === "browser" && response.visitor_id) {
      browserKey = browserHash(game.salt, response.visitor_id);
    }
    // 10 plays a minute per address per form.
    const limit = await hitRateLimit(
      admin,
      `reward:${options.ip}:${response.form_id}`,
      10,
      60_000,
    );
    if (!limit.allowed) {
      return {
        status: "try_later",
        kind,
        termsHref: terms,
        message: "Too many plays from here. Try again in a minute.",
        retry: { responseId, ageOk: !!options.ageOk },
      };
    }
  }

  const { data, error } = await admin.rpc("reward_play", {
    p_response_id: responseId,
    p_drawn: options.drawn ?? drawNumber(),
    // Nullable in SQL; the generated types don't say so.
    p_email_hash: emailKey as string,
    p_browser_hash: browserKey as string,
  });
  // The unique index caught a second play at the same moment.
  if (error?.code === "23505") {
    return {
      status: "already_played",
      kind,
      termsHref: terms,
      message:
        game?.limit_by === "browser" ? ALREADY_PLAYED_BROWSER : ALREADY_PLAYED_EMAIL,
    };
  }
  if (error) throw error;
  const result = data as unknown as PlayResult;
  if (result.status === "already_played") {
    return {
      status: "already_played",
      kind,
      termsHref: terms,
      message: result.by === "browser" ? ALREADY_PLAYED_BROWSER : ALREADY_PLAYED_EMAIL,
    };
  }
  if (result.status !== "played" || !result.play_id) return null;

  const [{ data: play }, emailed] = await Promise.all([
    admin.from("reward_plays").select("odds").eq("id", result.play_id).single(),
    result.code
      ? codeEmailed(admin, response.form_id, responseId, schema, {
          atSubmit: !!options.atSubmit && !result.repeat,
          // A play made just now: any email already sent came before it.
          playedAt: existing?.created_at ?? new Date().toISOString(),
        }).catch(() => false)
      : false,
  ]);
  const primary =
    (schema as { theme?: { primaryColor?: string } } | undefined)?.theme?.primaryColor ??
    "#C93A23";
  const odds = (play?.odds ?? []) as {
    prize_id: string;
    label: string;
    bp: number;
    no_prize: boolean;
  }[];
  // The wheel for this play: the prizes it could land on.
  const shown = odds.filter((o) => o.bp > 0 || o.prize_id === result.prize_id);
  const colors = sliceColors(
    shown.map((o) => ({ isNoPrize: o.no_prize })),
    primary,
  );
  const index = Math.max(
    0,
    shown.findIndex((o) => o.prize_id === result.prize_id),
  );

  if (result.ran_out && !result.test) {
    const task = () =>
      notifyRanOut(admin, result.prize_id!, options.send ?? defaultSender());
    if (options.later) options.later(task);
    else await task().catch(() => null);
  }

  return {
    status: "played",
    playId: result.play_id,
    kind,
    slices: shown.map((o, i) => ({
      label: o.label,
      color: colors[i],
      ink: inkOn(colors[i]),
    })),
    index,
    label: result.label ?? "",
    noPrize: !!result.no_prize,
    code: result.code ?? null,
    test: !!result.test,
    emailed,
    termsHref: terms,
  };
}

/**
 * Whether the confirmation email carries this play's code ("We've also
 * emailed it to you"). The code goes to the confirmation's own recipient
 * question. At submit the email is still to come, so it will; later
 * (a reload, or a play after "Try again") only if an email was sent
 * after the play.
 */
async function codeEmailed(
  admin: Client,
  formId: string,
  responseId: string,
  schema: Pick<FormSchemaV1, "questions"> | undefined,
  when: { atSubmit: boolean; playedAt: string },
): Promise<boolean> {
  const confirmation = await getConfirmationSettings(admin, formId);
  if (!confirmation.enabled || !confirmation.recipientQuestionId || !schema) {
    return false;
  }
  const question = schema.questions.find(
    (q) => q.id === confirmation.recipientQuestionId,
  );
  const { data: answer } = await admin
    .from("answers")
    .select("value")
    .eq("response_id", responseId)
    .eq("question_id", confirmation.recipientQuestionId)
    .maybeSingle();
  if (!recipientFrom(question, answer?.value)) return false;
  if (when.atSubmit) return true;
  const { data: log } = await admin
    .from("confirmation_email_log")
    .select("status, created_at")
    .eq("response_id", responseId)
    .maybeSingle();
  return (
    !!log &&
    log.status !== "failed" &&
    Date.parse(log.created_at) >= Date.parse(when.playedAt)
  );
}

/** Owners and admins are emailed once when a pool or stock runs out. */
export async function notifyRanOut(
  admin: Client,
  prizeId: string,
  send: Send | null,
): Promise<boolean> {
  if (!send) return false;
  // Claimed first: one email, even if two plays race.
  const { data: prize } = await admin
    .from("reward_prizes")
    .update({ out_notified_at: new Date().toISOString() })
    .eq("id", prizeId)
    .not("out_at", "is", null)
    .is("out_notified_at", null)
    .select(
      "label, code_mode, workspace_id, reward_games!inner(form_id, forms!inner(title))",
    )
    .maybeSingle();
  if (!prize) return false;
  const game = prize.reward_games as { form_id: string; forms: { title: string } };
  const to = await adminEmails(admin, prize.workspace_id);
  if (!to.length) return false;
  const what =
    prize.code_mode === "pool" ? "ran out of coupon codes" : "ran out of stock";
  const text = `“${prize.label}” on “${game.forms.title}” ${what}. It's off the wheel for new plays, and its chance goes to "No prize this time" until you add more.`;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
  const result = await send({
    to,
    subject: `A prize ${what}: ${prize.label}`.slice(0, 200),
    html: renderEmailHtml({
      tag: "Rewards",
      tagColor: "#fdecc8",
      title: `A prize ${what}`,
      body: text,
      button: {
        label: "Open Prizes and plays",
        href: `${appUrl}/forms/${game.form_id}/settings?section=rewards&tab=prizes`,
      },
      fine: "You get this once each time a prize runs out.",
    }),
    text,
    idempotencyKey: `reward-out:${prizeId}:${Date.now().toString(36)}`,
  });
  return result.ok;
}
