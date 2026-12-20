import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { checkAvailability } from "@/domains/forms/availability";
import { getPublishedSchema } from "@/domains/forms/queries";
import { cellAnswer, lockToken, prefillable } from "@/domains/sources/prefill";
import { issuePortalEditLink } from "@/domains/responses/edits";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { markOpened } from "./events";
import { contactValue, LINK_DAYS, SendEmail } from "./model";
import { hashToken, TOKEN_PATTERN } from "./tokens";

type Client = SupabaseClient<Database>;

/**
 * A respondent's personal link `/i/{token}` (P3 spec 40). It opens the
 * form with the contact's mapped fields filled in, and ties the response
 * to the recipient. It works once: after completing, it says so, unless
 * the form lets respondents edit (P2 spec 6), when it opens the edit.
 * It closes when the form closes or 30 days after the invite went.
 */

export const CLOSED = { title: "This survey has closed.", body: "Thanks for your time." };
export const ANSWERED = {
  title: "You've already answered. Thanks!",
  body: "Your answers are in.",
};

export type InviteFill = {
  /** Answers the link fills in, by question id. */
  answers: Record<string, unknown>;
  /** Of those, the ones the respondent can't change. */
  locked: string[];
  /** The signed note of the locked answers, which the server enforces. */
  token?: string;
  /** Hidden-field values. */
  hidden: Record<string, string>;
};

export type Invite =
  | { kind: "invalid" }
  | { kind: "closed" }
  | { kind: "answered" }
  | { kind: "edit"; token: string }
  | {
      kind: "form";
      recipientId: string;
      formId: string;
      slug: string;
      fill: InviteFill;
      firstName: string | null;
      /** The send puts the form's first question in the email (P3 spec 41). */
      inmail: boolean;
    };

type InviteRow = Database["public"]["Functions"]["survey_invite"]["Returns"][number];

/** A link works for LINK_DAYS after its invite; a recurring survey's
 * wave (P3 spec 42) instead closes when its send says (the next wave). */
export function linkClosed(
  row: { sent_at: string | null; links_close_at?: string | null },
  now: number,
): boolean {
  if (!row.sent_at) return true;
  if (row.links_close_at) return now >= Date.parse(row.links_close_at);
  return now > Date.parse(row.sent_at) + LINK_DAYS * 86_400_000;
}

export async function findInvite(
  admin: Client,
  token: string,
): Promise<InviteRow | null> {
  if (!TOKEN_PATTERN.test(token)) return null;
  const { data } = await admin.rpc("survey_invite", { p_token_hash: hashToken(token) });
  return data?.[0] ?? null;
}

/** What the contact's fields fill in, by the send's prefill rules. */
export function inviteFill(
  row: InviteRow,
  schema: FormSchemaV1,
  now = new Date(),
): InviteFill {
  const email = SendEmail.safeParse(row.email);
  const contact = {
    email: row.contact_email,
    first_name: row.first_name,
    last_name: row.last_name,
    fields: (row.fields ?? {}) as Record<string, unknown>,
  };
  const fill: InviteFill = { answers: {}, locked: [], hidden: {} };
  const hiddenNames = new Set((schema.hiddenFields ?? []).map((h) => h.name));
  for (const rule of email.success ? email.data.prefill : []) {
    const value = contactValue(contact, rule.field);
    if (!value) continue;
    if (rule.target.kind === "hidden") {
      if (hiddenNames.has(rule.target.name))
        fill.hidden[rule.target.name] = value.slice(0, 500);
      continue;
    }
    const target = rule.target;
    const question = schema.questions.find((q) => q.id === target.id);
    // A part of a contact question (HF-109): first and last names share
    // its one name part, in that order.
    if (question?.type === "contact_info" && target.part) {
      if (!question.settings.fields.includes(target.part)) continue;
      const record = { ...((fill.answers[question.id] as Record<string, string>) ?? {}) };
      const text = value.trim().slice(0, 200);
      record[target.part] =
        target.part === "name" && record.name
          ? rule.field === "first_name"
            ? `${text} ${record.name}`
            : `${record.name} ${text}`
          : text;
      fill.answers[question.id] = record;
      continue;
    }
    if (!question || !prefillable(question)) continue;
    const answer = cellAnswer(question, value);
    if (answer === undefined || answer === null) continue;
    fill.answers[question.id] = answer;
    if (target.locked) fill.locked.push(question.id);
  }
  if (fill.locked.length) {
    fill.token = lockToken(
      row.form_id,
      Object.fromEntries(fill.locked.map((id) => [id, fill.answers[id]])),
      now.getTime(),
    );
  }
  return fill;
}

export async function resolveInvite(
  admin: Client,
  token: string,
  now = new Date(),
): Promise<Invite> {
  const row = await findInvite(admin, token);
  if (!row) return { kind: "invalid" };
  if (linkClosed(row, now.getTime())) return { kind: "closed" };
  if (row.status === "completed") {
    if (row.response_id) {
      const edit = await issuePortalEditLink(admin, row.response_id, now).catch(
        () => null,
      );
      if (edit) return { kind: "edit", token: edit };
    }
    return { kind: "answered" };
  }
  const { data: form } = await admin
    .from("forms")
    .select("slug, archived_at, deleted_at")
    .eq("id", row.form_id)
    .maybeSingle();
  if (!form || form.archived_at || form.deleted_at) return { kind: "closed" };
  const open = await checkAvailability(admin, row.form_id, now);
  if (!open.open) return { kind: "closed" };
  const schema = await getPublishedSchema(admin, row.form_id).catch(() => null);
  if (!schema) return { kind: "closed" };

  const fill = inviteFill(row, schema, now);
  await markOpened(admin, row.recipient_id, now);
  const { data: send } = await admin
    .from("survey_sends")
    .select("first_question_in_email")
    .eq("id", row.send_id)
    .maybeSingle();
  return {
    kind: "form",
    recipientId: row.recipient_id,
    formId: row.form_id,
    slug: form.slug,
    fill,
    firstName: row.first_name,
    inmail: !!send?.first_question_in_email,
  };
}

/**
 * Called when the personal link's form starts a response: the response
 * is tied to the recipient (its hidden values are the contact's, never
 * the browser's), unless the recipient already completed.
 */
export async function inviteForStart(
  admin: Client,
  token: string,
  formId: string,
  now = new Date(),
): Promise<
  { recipientId: string; hidden: Record<string, string> } | "closed" | "answered" | null
> {
  const row = await findInvite(admin, token);
  if (!row || row.form_id !== formId) return null;
  if (linkClosed(row, now.getTime())) return "closed";
  if (row.status === "completed") return "answered";
  const schema = await getPublishedSchema(admin, formId).catch(() => null);
  if (!schema) return "closed";
  return { recipientId: row.recipient_id, hidden: inviteFill(row, schema, now).hidden };
}

export async function linkResponse(
  admin: Client,
  recipientId: string,
  responseId: string,
) {
  await admin
    .from("survey_send_recipients")
    .update({ response_id: responseId })
    .eq("id", recipientId)
    .neq("status", "completed");
}
