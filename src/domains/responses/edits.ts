import "server-only";
import { customDomainOf } from "@/domains/domains/custom-domains";
import { createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { compileFormSchema, parseFormSchema } from "@/domains/forms/schema";
import type { CompiledFormV1 } from "@/domains/forms/schema/compile";
import type { AnswerMap } from "@/domains/logic";
import { storedCalculations } from "@/domains/logic/calculations";
import { withSavedDefaults } from "@/domains/forms/defaults";
import { resolveEntitlements } from "@/domains/billing/entitlements";
import { checkAvailability } from "@/domains/forms/availability";
import { readPaymentConfig } from "@/domains/payments/config";
import { getConfirmationSettings } from "@/domains/notifications/confirmation";
import { limitedQuestions, placesWanted } from "@/domains/forms/option-limits";
import { checkAnswers, filterAnswersToKnownQuestions, storedHidden } from "./queries";
import {
  changedQuestions,
  editExpiry,
  editsUnavailableReason,
  lockedQuestions,
  readEditSettings,
  consentChoice,
  sameAnswer,
  EditSettings,
  type LockReason,
} from "./edit-settings";

type Client = SupabaseClient<Database>;

/**
 * Respondents edit their answers after submitting (P2 spec 6). The link's
 * token is 32 random bytes; only its SHA-256 is stored (like resume
 * links), so the database can't be turned into links, and the response
 * id never appears in one. Service-role client only.
 */

export const EDIT_PATH = "/e/";
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

export const hashEditToken = (token: string) =>
  createHash("sha256").update(token).digest("hex");

type FormEdits = {
  settings: EditSettings;
  workspaceName: string;
};

/** The form's edit settings, when edits are on and the plan has them. */
async function formEdits(admin: Client, formId: string): Promise<FormEdits | null> {
  const { data } = await admin
    .from("forms")
    .select(
      "response_edits, deleted_at, workspaces!inner(name, entitlement_overrides, plans!workspaces_plan_id_fkey(entitlements))",
    )
    .eq("id", formId)
    .maybeSingle();
  if (!data || data.deleted_at) return null;
  const settings = readEditSettings(data.response_edits);
  if (!settings) return null;
  const ws = data.workspaces as unknown as {
    name: string;
    entitlement_overrides: unknown;
    plans: { entitlements: unknown } | null;
  };
  const entitlements = resolveEntitlements(
    ws.plans?.entitlements,
    ws.entitlement_overrides as never,
  );
  if (!entitlements.respondent_edits) return null;
  return { settings, workspaceName: ws.name };
}

/** The edit settings behind an approver's "Ask for changes" link: the
 * form's own when it offers edits (without a limit on edits), otherwise
 * the defaults. */
async function approvalEdits(admin: Client, formId: string): Promise<FormEdits | null> {
  const own = await formEdits(admin, formId);
  if (own) return { ...own, settings: { ...own.settings, maxEdits: undefined } };
  const { data } = await admin
    .from("forms")
    .select("deleted_at, workspaces!inner(name)")
    .eq("id", formId)
    .maybeSingle();
  if (!data || data.deleted_at) return null;
  return {
    settings: EditSettings.parse({ enabled: true, viaEnding: false, viaEmail: false }),
    workspaceName: (data.workspaces as unknown as { name: string }).name,
  };
}

/**
 * The private edit link "Ask for changes" sends (P3 spec 26), valid for
 * `days` whatever the form's edit settings. It replaces any edit link
 * the respondent had.
 */
export async function issueApprovalEditLink(
  admin: Client,
  responseId: string,
  days: number,
  now = new Date(),
): Promise<{ token: string; expiresAt: string }> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + days * 86_400_000).toISOString();
  const { error } = await admin
    .from("responses")
    .update({ edit_token_hash: hashEditToken(token), edit_expires_at: expiresAt })
    .eq("id", responseId);
  if (error) throw error;
  return { token, expiresAt };
}

export type IssuedEditLink = {
  token: string;
  expiresAt: string | null;
  viaEnding: boolean;
  viaEmail: boolean;
};

/**
 * A new edit link for a response just submitted (or a fresh one an
 * owner asks for: the old link stops working). Null when the form
 * doesn't offer edits, or the response is a test or suspected spam.
 */
export async function issueEditLink(
  admin: Client,
  responseId: string,
  options: { now?: Date; force?: boolean } = {},
): Promise<IssuedEditLink | null> {
  const { data: response } = await admin
    .from("responses")
    .select(
      "form_id, status, is_preview, spam_suspected, completed_at, encrypted_question_ids, form_versions!inner(schema)",
    )
    .eq("id", responseId)
    .maybeSingle();
  if (!response || response.status !== "completed") return null;
  if (response.is_preview || response.spam_suspected) return null;
  // Encrypted forms (P3 spec 38): the server can't show a respondent
  // their own encrypted answers, so there's no editing after sending.
  if (response.encrypted_question_ids) return null;
  const edits = await formEdits(admin, response.form_id);
  if (!edits) return null;
  const schema = parseFormSchema(
    (response.form_versions as unknown as { schema: unknown }).schema,
  );
  if (editsUnavailableReason(schema)) return null;
  const now = options.now ?? new Date();
  // An owner's fresh link keeps the window the first one had.
  const sentAt =
    options.force && response.completed_at ? new Date(response.completed_at) : now;
  const expiry = editExpiry(edits.settings, sentAt);
  if (expiry && expiry <= now) return null;
  const token = randomBytes(32).toString("base64url");
  const { error } = await admin
    .from("responses")
    .update({
      edit_token_hash: hashEditToken(token),
      edit_expires_at: expiry?.toISOString() ?? null,
      ...(options.force ? { edits_disabled: false } : {}),
    })
    .eq("id", responseId);
  if (error) throw error;
  return {
    token,
    expiresAt: expiry?.toISOString() ?? null,
    viaEnding: edits.settings.viaEnding,
    viaEmail: edits.settings.viaEmail,
  };
}

/** The link itself, on the host the form was filled in on. */
export type PortalEdit =
  { ok: true; until: string | null; changesAsked: boolean } | { ok: false; why: string };

/**
 * Whether the respondent may edit now, for the portal (P3 spec 31): the
 * same rules as the edit link (setting on, inside the window, edits
 * left, not stopped, not decided), with the reason when not.
 */
export async function portalEditState(
  admin: Client,
  responseId: string,
  now = new Date(),
): Promise<PortalEdit> {
  const { data: r } = await admin
    .from("responses")
    .select(
      "form_id, status, is_preview, spam_suspected, edit_token_hash, edit_count, edits_disabled, edit_expires_at, completed_at, approval_status, form_versions!inner(schema), forms!inner(archived_at)",
    )
    .eq("id", responseId)
    .maybeSingle();
  const closed = { ok: false as const, why: "Edits are closed for this form." };
  if (!r || r.status !== "completed" || r.is_preview || r.spam_suspected) return closed;
  const changesAsked = r.approval_status === "changes_requested";
  if (r.approval_status === "approved" || r.approval_status === "rejected") {
    return { ok: false, why: "This was decided, so it can't be changed." };
  }
  if ((r.forms as unknown as { archived_at: string | null }).archived_at) return closed;
  const edits = changesAsked
    ? await approvalEdits(admin, r.form_id)
    : await formEdits(admin, r.form_id);
  if (!edits) return closed;
  if (r.edits_disabled && !changesAsked) return closed;
  const schema = parseFormSchema(
    (r.form_versions as unknown as { schema: unknown }).schema,
  );
  if (editsUnavailableReason(schema)) return closed;
  // The window the emailed link has, or the form's rule from when it
  // was sent when no link went out.
  const until = r.edit_token_hash
    ? r.edit_expires_at
    : (editExpiry(edits.settings, new Date(r.completed_at ?? now))?.toISOString() ??
      null);
  if (until && new Date(until) <= now) {
    return { ok: false, why: `Edits closed on ${shortDate(until)}.` };
  }
  if (!until) {
    const open = await checkAvailability(admin, r.form_id, now);
    if (!open.open) return { ok: false, why: "Edits closed when the form closed." };
  }
  const max = edits.settings.maxEdits;
  if (!changesAsked && max !== undefined && r.edit_count >= max) {
    return { ok: false, why: "You've used all your edits." };
  }
  return { ok: true, until, changesAsked };
}

const shortDate = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(iso));

/**
 * The portal's Edit button (P3 spec 31): a fresh link for 15 minutes,
 * kept apart from the emailed one so that keeps working. The window
 * still applies: a response that never had a link gets the form's.
 */
export async function issuePortalEditLink(
  admin: Client,
  responseId: string,
  now = new Date(),
): Promise<string | null> {
  const state = await portalEditState(admin, responseId, now);
  if (!state.ok) return null;
  const token = randomBytes(32).toString("base64url");
  const { data: r } = await admin
    .from("responses")
    .select("edit_token_hash")
    .eq("id", responseId)
    .single();
  const { error } = await admin
    .from("responses")
    .update({
      portal_edit_token_hash: hashEditToken(token),
      portal_edit_expires_at: new Date(now.getTime() + 15 * 60_000).toISOString(),
      // The link's own window: set once, when no emailed link set it.
      ...(r?.edit_token_hash ? {} : { edit_expires_at: state.until }),
    })
    .eq("id", responseId);
  if (error) throw error;
  return token;
}

/** Where a respondent's edit link points: the workspace's custom domain
 * while it serves forms, else the address they submitted on (retest
 * HF-21). */
export async function editLinkOrigin(
  admin: Client,
  responseId: string,
  fallback: string,
): Promise<string> {
  const { data } = await admin
    .from("responses")
    .select("forms!inner(workspace_id)")
    .eq("id", responseId)
    .maybeSingle();
  const workspaceId = (data?.forms as { workspace_id: string } | null)?.workspace_id;
  if (!workspaceId) return fallback;
  const host = await customDomainOf(admin, workspaceId).catch(() => null);
  return host ? `https://${host}` : fallback;
}

export function editLinkUrl(origin: string, token: string): string {
  return `${origin.replace(/\/+$/, "")}${EDIT_PATH}${token}`;
}

export type EditUnavailable = "invalid" | "expired" | "used_up";

export type EditableResponse = {
  responseId: string;
  formId: string;
  formVersionId: string;
  compiled: CompiledFormV1;
  answers: AnswerMap;
  hidden: Record<string, string>;
  seed?: string;
  version: number;
  submittedAt: string;
  expiresAt: string | null;
  editsLeft: number | null;
  locked: Map<string, LockReason>;
  settings: EditSettings;
  workspaceName: string;
};

export type EditLookup =
  | { ok: true; response: EditableResponse }
  | { ok: false; reason: EditUnavailable; workspaceName?: string };

/**
 * What an edit link opens. Never throws for a bad token. The link stops
 * working when it expires, edits are turned off (for the form or this
 * response), the edits allowed are used, or the form is deleted, closed
 * ("until the form closes") or archived.
 */
export async function resolveEditLink(
  admin: Client,
  token: string,
  now = new Date(),
): Promise<EditLookup> {
  if (!TOKEN.test(token)) return { ok: false, reason: "invalid" };
  const hash = hashEditToken(token);
  const { data: r } = await admin
    .from("responses")
    .select(
      "id, form_id, form_version_id, status, hidden_fields, random_seed, version, edit_count, edits_disabled, edit_expires_at, completed_at, approval_status, portal_edit_token_hash, portal_edit_expires_at, form_versions!inner(schema), forms!inner(payment_config, archived_at)",
    )
    // The emailed link, or the portal's 15-minute one (P3 spec 31).
    .or(`edit_token_hash.eq.${hash},portal_edit_token_hash.eq.${hash}`)
    .maybeSingle();
  if (!r || r.status !== "completed") return { ok: false, reason: "invalid" };
  if (
    r.portal_edit_token_hash === hash &&
    (!r.portal_edit_expires_at || new Date(r.portal_edit_expires_at) <= now)
  ) {
    return { ok: false, reason: "invalid" };
  }
  // An approver asked for changes (P3 spec 26): the link they sent works
  // even when the form doesn't offer edits, and isn't held to a limit.
  const changesAsked = r.approval_status === "changes_requested";
  const edits = changesAsked
    ? await approvalEdits(admin, r.form_id)
    : await formEdits(admin, r.form_id);
  const form = r.forms as unknown as {
    payment_config: Json | null;
    archived_at: string | null;
  };
  const expired = (workspaceName?: string) => ({
    ok: false as const,
    reason: "expired" as const,
    workspaceName,
  });
  if (!edits) return expired();
  if ((r.edits_disabled && !changesAsked) || form.archived_at)
    return expired(edits.workspaceName);
  if (r.edit_expires_at && new Date(r.edit_expires_at) <= now)
    return expired(edits.workspaceName);
  if (!r.edit_expires_at) {
    // "Until the form closes".
    const open = await checkAvailability(admin, r.form_id, now);
    if (!open.open) return expired(edits.workspaceName);
  }
  const max = edits.settings.maxEdits;
  if (max !== undefined && r.edit_count >= max) {
    return { ok: false, reason: "used_up", workspaceName: edits.workspaceName };
  }
  const schema = parseFormSchema(
    (r.form_versions as unknown as { schema: unknown }).schema,
  );
  if (editsUnavailableReason(schema)) return expired(edits.workspaceName);

  const { data: rows, error } = await admin
    .from("answers")
    .select("question_id, value")
    .eq("response_id", r.id);
  if (error) throw error;
  const answers: AnswerMap = Object.fromEntries(
    (rows ?? []).map((a) => [a.question_id, a.value]),
  );
  const confirmation = edits.settings.viaEmail
    ? await getConfirmationSettings(admin, r.form_id)
    : null;
  // A consent certificate (P2 spec 5) records the consent as sent: its
  // questions can't change after.
  const { data: certificate } = await admin
    .from("consent_certificates")
    .select("id")
    .eq("response_id", r.id)
    .maybeSingle();
  const locked = lockedQuestions(
    schema,
    edits.settings,
    readPaymentConfig(form.payment_config),
    {
      recipient: confirmation?.enabled ? confirmation.recipientQuestionId : null,
      consentCertificates: certificate !== null,
    },
  );
  // Limits per option (spec 12): while places are held for an unpaid
  // payment, those questions stay as they are.
  const { data: places } = await admin
    .from("option_places")
    .select("question_id, state")
    .eq("response_id", r.id);
  for (const p of places ?? []) {
    if (p.state !== "taken") locked.set(p.question_id, "payment");
  }
  return {
    ok: true,
    response: {
      responseId: r.id,
      formId: r.form_id,
      formVersionId: r.form_version_id,
      compiled: compileFormSchema(schema),
      answers,
      hidden: storedHidden(r.hidden_fields),
      seed: r.random_seed ?? undefined,
      version: r.version,
      submittedAt: r.completed_at ?? now.toISOString(),
      expiresAt: r.edit_expires_at,
      editsLeft: max === undefined ? null : max - r.edit_count,
      locked,
      settings: edits.settings,
      workspaceName: edits.workspaceName,
    },
  };
}

export type EditOutcome =
  | {
      ok: true;
      responseId: string;
      formId: string;
      version: number;
      endingId: string;
      changed: string[];
      settings: EditSettings;
      schema: CompiledFormV1["schema"];
      /** The answers before and after. */
      before: AnswerMap;
      after: AnswerMap;
    }
  | {
      ok: false;
      status: 400 | 403 | 409 | 410 | 422;
      code:
        | "expired"
        | "used_up"
        | "conflict"
        | "locked_changed"
        | "missing_required"
        | "invalid_answer"
        | "option_full";
      message: string;
      errors?: { questionId: string; message: string }[];
      filled?: { questionId: string; optionId: string; left: number }[];
    };

export const EXPIRED_MESSAGE =
  "This link has expired. You can no longer change this response.";
export const CONFLICT_MESSAGE =
  "This response was changed in another window. Reload to see the latest answers.";

/**
 * One edit from a link: the same checks as a new submission, locked
 * answers unchanged (422 otherwise), the version the page loaded still
 * current (409 otherwise), limited-option places swapped, the old
 * answers kept as a version. Hidden fields keep their first values;
 * calculations are worked out again.
 */
export async function updateFromEditLink(
  admin: Client,
  token: string,
  input: { version: number; answers: AnswerMap },
): Promise<EditOutcome> {
  const found = await resolveEditLink(admin, token);
  if (!found.ok) {
    return {
      ok: false,
      status: 410,
      code: found.reason === "used_up" ? "used_up" : "expired",
      message:
        found.reason === "used_up"
          ? "You've made all the changes allowed to this response."
          : EXPIRED_MESSAGE,
    };
  }
  const r = found.response;
  if (input.version !== r.version) {
    return { ok: false, status: 409, code: "conflict", message: CONFLICT_MESSAGE };
  }
  const schema = r.compiled.schema;
  const sent = filterAnswersToKnownQuestions(schema, input.answers);
  const questionById = new Map(schema.questions.map((q) => [q.id, q]));
  const changedLocked = [...r.locked.keys()].filter((qid) => {
    if (!(qid in sent)) return false;
    const question = questionById.get(qid);
    return question
      ? !sameAnswer(
          consentChoice(question, sent[qid]),
          consentChoice(question, r.answers[qid]),
        )
      : !sameAnswer(sent[qid], r.answers[qid]);
  });
  if (changedLocked.length > 0) {
    return {
      ok: false,
      status: 422,
      code: "locked_changed",
      message: "Some answers can't be changed.",
      errors: changedLocked.map((questionId) => ({
        questionId,
        message: "This can't be changed.",
      })),
    };
  }
  // Locked answers are always the stored ones.
  const merged: AnswerMap = { ...sent };
  for (const qid of r.locked.keys()) {
    if (r.answers[qid] === undefined) delete merged[qid];
    else merged[qid] = r.answers[qid];
  }
  const known = withSavedDefaults(schema.questions, merged);
  const checked = await checkAnswers(admin, r.responseId, r.compiled, known, merged, {
    hidden: r.hidden,
    seed: r.seed,
    skip: new Set(r.locked.keys()),
  });
  if (!checked.ok) {
    return {
      ok: false,
      status: 422,
      code: checked.code,
      message:
        checked.code === "missing_required"
          ? "Please answer all required questions before updating."
          : "Some answers need fixing before you can update.",
      errors: checked.errors,
    };
  }
  const answers = checked.pathAnswers;
  // Locked answers stay even off the path the new answers take.
  for (const qid of r.locked.keys()) {
    if (r.answers[qid] !== undefined) answers[qid] = r.answers[qid];
  }
  const limited = limitedQuestions(schema).length > 0;
  const places = limited
    ? placesWanted(schema, answers, new Set(checked.walk.visitedQuestionIds)).filter(
        (p) => !r.locked.has(p.q),
      )
    : null;
  // Places for locked (held) questions stay as they are.
  const keepPlaces = limited
    ? await admin
        .from("option_places")
        .select("question_id, option_id, qty, state")
        .eq("response_id", r.responseId)
    : null;
  const placeItems = places
    ? [
        ...places,
        ...(keepPlaces?.data ?? [])
          .filter((p) => r.locked.has(p.question_id) && p.state === "taken")
          .map((p) => ({ q: p.question_id, o: p.option_id, n: p.qty })),
      ]
    : null;
  const { data, error } = await admin.rpc("update_response_answers", {
    p_response: r.responseId,
    p_version: input.version,
    p_answers: answers as Json,
    p_calculations: storedCalculations(schema, checked.walk.calculations) as Json,
    p_changed_by: "respondent",
    // Null where the function takes "none" (the generated types don't
    // say so).
    p_member: null as unknown as string,
    p_max_edits: (r.settings.maxEdits ?? null) as number,
    p_places: (placeItems ?? null) as Json,
    p_ending: checked.walk.endingId,
  });
  if (error) {
    if (/archived|form_paused|workspace_suspended/.test(error.message)) {
      return { ok: false, status: 410, code: "expired", message: EXPIRED_MESSAGE };
    }
    throw error;
  }
  const row = data?.[0];
  switch (row?.outcome) {
    case "ok":
      return {
        ok: true,
        responseId: r.responseId,
        formId: r.formId,
        version: row.new_version!,
        endingId: checked.walk.endingId,
        changed: changedQuestions(r.answers, answers),
        settings: r.settings,
        schema,
        before: r.answers,
        after: answers,
      };
    case "conflict":
      return { ok: false, status: 409, code: "conflict", message: CONFLICT_MESSAGE };
    case "limit":
      return {
        ok: false,
        status: 410,
        code: "used_up",
        message: "You've made all the changes allowed to this response.",
      };
    case "full": {
      const short = (row.short ?? []) as { q: string; o: string; left: number }[];
      const label = (q: string, o: string) =>
        limitedQuestions(schema)
          .find((x) => x.id === q)
          ?.settings.options.find((x) => x.id === o)?.label ?? "That option";
      return {
        ok: false,
        status: 409,
        code: "option_full",
        message: `${label(short[0].q, short[0].o)} is full. Please pick another.`,
        errors: short.map((s) => ({
          questionId: s.q,
          message: `${label(s.q, s.o)} is full. Please pick another.`,
        })),
        filled: short.map((s) => ({ questionId: s.q, optionId: s.o, left: s.left })),
      };
    }
    default:
      return { ok: false, status: 410, code: "expired", message: EXPIRED_MESSAGE };
  }
}

/** An owner turns edits off for one response ("Stop edits"). */
export async function stopEdits(admin: Client, responseId: string) {
  const { error } = await admin
    .from("responses")
    .update({ edits_disabled: true })
    .eq("id", responseId);
  if (error) throw error;
}
