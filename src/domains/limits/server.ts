import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { compileFormSchema, parseFormSchema } from "@/domains/forms/schema";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { walkForm } from "@/domains/logic/walk";
import {
  ALL_FULL_MESSAGE,
  DEFAULT_HOLD_MINUTES,
  activeLimits,
  closedByLimits,
  filledMessage,
  limitRows,
  limitedQuestions,
  placesWanted,
  type LimitCounts,
} from "@/domains/forms/option-limits";

type Client = SupabaseClient<Database>;

/**
 * Limits per option (P2 spec 12), on the server: places are taken in the
 * database (migration 126), which is the only place that decides.
 */

/** Places left per limited option of a form: counts only, never who. */
export async function limitCounts(admin: Client, formId: string): Promise<LimitCounts> {
  const { data, error } = await admin
    .from("option_limits")
    .select("question_id, option_id, max_count, taken, held")
    .eq("form_id", formId);
  if (error) throw error;
  const counts: LimitCounts = {};
  for (const row of data ?? []) {
    (counts[row.question_id] ??= {})[row.option_id] = Math.max(
      0,
      row.max_count - row.taken - row.held,
    );
  }
  return counts;
}

/** At publish: the limits rows follow the version now live. */
export async function syncOptionLimits(
  admin: Client,
  formId: string,
  schema: Pick<FormSchemaV1, "questions">,
): Promise<void> {
  const { error } = await admin.rpc("sync_option_limits", {
    p_form: formId,
    p_limits: limitRows(schema) as unknown as Json,
  });
  if (error) throw error;
}

export type PlacesHold =
  | { ok: true; taken: boolean; schema: FormSchemaV1 | null }
  | {
      ok: false;
      errors: { questionId: string; message: string }[];
      filled: { questionId: string; optionId: string; left: number }[];
      /** Every option of a question set to close the form is full. */
      closed: boolean;
    };

/**
 * Before the response completes: hold the places it asks for. All or
 * nothing; an option without room is an answer error on its question.
 * Builder previews and spam-trapped submits take no places.
 */
export async function holdOptionPlaces(
  admin: Client,
  responseId: string,
  answers: Record<string, unknown>,
  options: { takesPayment: boolean },
): Promise<PlacesHold> {
  const { data: response } = await admin
    .from("responses")
    .select("form_id, form_version_id, hidden_fields, random_seed, is_preview")
    .eq("id", responseId)
    .maybeSingle();
  if (!response || response.is_preview) return { ok: true, taken: false, schema: null };
  const { data: version } = await admin
    .from("form_versions")
    .select("schema")
    .eq("id", response.form_version_id)
    .single();
  if (!version) return { ok: true, taken: false, schema: null };
  const schema = parseFormSchema(version.schema);
  const limited = limitedQuestions(schema);
  if (limited.length === 0) return { ok: true, taken: false, schema };

  const hidden = Object.fromEntries(
    Object.entries((response.hidden_fields ?? {}) as Record<string, unknown>).filter(
      (e): e is [string, string] => typeof e[1] === "string",
    ),
  );
  const reached = new Set(
    walkForm(compileFormSchema(schema), answers, {
      hidden,
      seed: response.random_seed ?? undefined,
    }).visitedQuestionIds,
  );
  const items = placesWanted(schema, answers, reached);
  if (items.length === 0) return { ok: true, taken: false, schema };

  // Paying: held for the form's time (the longest set); otherwise just
  // long enough to finish the submit.
  const minutes = options.takesPayment
    ? Math.max(
        ...limited.map((q) => activeLimits(q)!.holdMinutes ?? DEFAULT_HOLD_MINUTES),
      )
    : 10;
  const { data, error } = await admin.rpc("take_option_places", {
    p_response: responseId,
    p_items: items as unknown as Json,
    p_hold_until: new Date(Date.now() + minutes * 60_000).toISOString(),
  });
  if (error) throw error;
  const short = data ?? [];
  if (short.length === 0) return { ok: true, taken: true, schema };

  const filled = short.map((s) => ({
    questionId: s.out_question,
    optionId: s.out_option,
    left: s.out_left,
  }));
  const errors: { questionId: string; message: string }[] = [];
  for (const f of filled) {
    if (errors.some((e) => e.questionId === f.questionId)) continue;
    const q = limited.find((x) => x.id === f.questionId);
    const label = q?.settings.options.find((o) => o.id === f.optionId)?.label ?? "";
    const needed = items.find((i) => i.q === f.questionId && i.o === f.optionId)?.n ?? 1;
    errors.push({
      questionId: f.questionId,
      message: filledMessage(label, f.left, needed),
    });
  }
  // Was that the last place anywhere on a question that closes the form?
  const closed = closedByLimits(schema, await limitCounts(admin, response.form_id));
  return { ok: false, errors, filled, closed };
}

export { ALL_FULL_MESSAGE };

/**
 * After the submit: confirmed (nothing to pay), kept held (the payment
 * step is next), or given back (it didn't complete). Never throws: a
 * hold left behind runs out on its own.
 */
export async function settleOptionPlaces(
  admin: Client,
  responseId: string,
  outcome: "completed" | "payment_due" | "failed",
): Promise<void> {
  try {
    if (outcome === "completed") {
      await admin.rpc("confirm_option_places", { p_response: responseId });
    } else if (outcome === "failed") {
      await admin.rpc("release_option_places", {
        p_response: responseId,
        p_forget: true,
      });
    }
  } catch {
    // The minute job releases holds that run out.
  }
}

/** A payment failed or was cancelled: its places lapse (paying later
 * tries to take them again). */
export async function releaseUnpaidPlaces(admin: Client, responseId: string) {
  await admin
    .rpc("release_option_places", { p_response: responseId, p_forget: false })
    .then(
      () => null,
      () => null,
    );
}

/**
 * Before a payment starts (or starts again from "pay later"): places
 * that lapsed are held again if there's room. Otherwise the payment
 * doesn't start, with what filled up.
 */
export async function placesBeforePaying(
  admin: Client,
  responseId: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const { data: rows } = await admin
    .from("option_places")
    .select("question_id, option_id, qty, state, form_id")
    .eq("response_id", responseId);
  if (!rows?.length || rows.some((r) => r.state !== "lapsed")) return { ok: true };
  const { data: response } = await admin
    .from("responses")
    .select("form_versions!inner(schema)")
    .eq("id", responseId)
    .single();
  const schema = parseFormSchema(
    (response?.form_versions as { schema: unknown } | undefined)?.schema,
  );
  const minutes = Math.max(
    DEFAULT_HOLD_MINUTES,
    ...limitedQuestions(schema).map((q) => activeLimits(q)!.holdMinutes ?? 0),
  );
  const { data: short, error } = await admin.rpc("take_option_places", {
    p_response: responseId,
    p_items: rows.map((r) => ({ q: r.question_id, o: r.option_id, n: r.qty })) as Json,
    p_hold_until: new Date(Date.now() + minutes * 60_000).toISOString(),
  });
  if (error) throw error;
  if (!short?.length) return { ok: true };
  const first = short[0];
  const label =
    limitedQuestions(schema)
      .find((q) => q.id === first.out_question)
      ?.settings.options.find((o) => o.id === first.out_option)?.label ?? "Your choice";
  return {
    ok: false,
    message: `${label} filled up while this was waiting to be paid, so it can't be paid now.`,
  };
}

/**
 * Options taken past their limit, e.g. after responses come back from
 * Trash with no room left (P2 spec 12): "Over the limit by 2".
 */
export async function optionsOverLimit(
  admin: Client,
  formId: string,
): Promise<{ label: string; over: number }[]> {
  const { data: rows } = await admin
    .from("option_limits")
    .select("question_id, option_id, max_count, taken")
    .eq("form_id", formId);
  const over = (rows ?? []).filter((r) => r.taken > r.max_count);
  if (over.length === 0) return [];
  const { data: version } = await admin
    .from("form_versions")
    .select("schema")
    .eq("form_id", formId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  let limited: ReturnType<typeof limitedQuestions> = [];
  try {
    limited = limitedQuestions(parseFormSchema(version?.schema));
  } catch {
    // Labels fall back below.
  }
  return over.map((r) => ({
    label:
      limited
        .find((q) => q.id === r.question_id)
        ?.settings.options.find((o) => o.id === r.option_id)?.label ?? "An option",
    over: r.taken - r.max_count,
  }));
}
