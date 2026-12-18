import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { checkAvailability } from "@/domains/forms/availability";
import { parseFormSchema } from "@/domains/forms/schema/validate";
import { compileFormSchema } from "@/domains/forms/schema/compile";
import { evaluateNextStep } from "@/domains/logic/evaluate";
import {
  FormClosedError,
  FormNotAvailableError,
  FormNotOpenError,
  saveResponseAnswers,
  StaleResponseWriteError,
  startResponse,
} from "@/domains/responses/queries";
import { inviteFill, findInvite, CLOSED, linkClosed, linkResponse } from "./invite";
import { inmailQuestion } from "./inmail";
import { submitEncryption } from "@/domains/encryption/state";
import { SendEmail } from "./model";

type Client = SupabaseClient<Database>;

export const ALREADY_COMPLETE = "This survey is already complete.";

export type InmailSaved = {
  ok: true;
  responseId: string;
  formId: string;
  formVersionId: string;
  revision: number;
  /** Everything saved on the response so far, by question id. */
  answers: Record<string, unknown>;
  questionId: string;
  nextQuestionId: string;
  created: boolean;
  workspaceId: string;
};

export type InmailRefused = {
  ok: false;
  status: 409 | 410 | 422;
  code: "already_complete" | "form_closed" | "choose_again";
  message: string;
};

const closed: InmailRefused = {
  ok: false,
  status: 410,
  code: "form_closed",
  message: CLOSED.title,
};

/**
 * An answer tapped in a survey email (P3 spec 41), saved by the form
 * page's POST once it's on screen, never by opening the link. One
 * response per recipient: a second tap replaces the answer until they
 * submit. The recipient becomes Started with the answer kept on them.
 */
export async function recordInmailAnswer(
  admin: Client,
  input: {
    token: string;
    value: number;
    seed?: string;
    ip?: string;
    isMember?: (workspaceId: string) => Promise<boolean>;
    now?: Date;
  },
): Promise<InmailSaved | InmailRefused> {
  const now = input.now ?? new Date();
  const row = await findInvite(admin, input.token);
  if (!row) return closed;
  if (linkClosed(row, now.getTime())) return closed;
  if (row.status === "completed")
    return {
      ok: false,
      status: 409,
      code: "already_complete",
      message: ALREADY_COMPLETE,
    };

  const { data: send } = await admin
    .from("survey_sends")
    .select("first_question_in_email, email")
    .eq("id", row.send_id)
    .maybeSingle();
  if (!send?.first_question_in_email) return closed;
  const email = SendEmail.safeParse(send.email);

  const { data: form } = await admin
    .from("forms")
    .select("archived_at, deleted_at")
    .eq("id", row.form_id)
    .maybeSingle();
  if (!form || form.archived_at || form.deleted_at) return closed;
  if (!(await checkAvailability(admin, row.form_id, now)).open) return closed;
  const { data: version } = await admin
    .from("form_versions")
    .select("id, schema")
    .eq("form_id", row.form_id)
    .eq("status", "published")
    .maybeSingle();
  if (!version) return closed;
  const schema = parseFormSchema(version.schema);

  // Encrypted forms (P3 spec 38): an encrypted first question is never
  // saved from an email tap (it would be stored in plain text).
  const { encryptedIds } = await submitEncryption(admin, row.form_id, schema);
  const question = inmailQuestion(schema, encryptedIds);
  const choice = "reason" in question ? undefined : question.choices[input.value];
  if ("reason" in question || !choice)
    return {
      ok: false,
      status: 422,
      code: "choose_again",
      message: "Please choose again.",
    };

  // The recipient's response, if it's still open on this version.
  let existing: { id: string; revision: number; seed: string | null } | null = null;
  if (row.response_id) {
    const { data } = await admin
      .from("responses")
      .select("id, status, form_version_id, client_revision, random_seed")
      .eq("id", row.response_id)
      .maybeSingle();
    if (data?.status === "completed")
      return {
        ok: false,
        status: 409,
        code: "already_complete",
        message: ALREADY_COMPLETE,
      };
    if (data && data.form_version_id === version.id)
      existing = { id: data.id, revision: data.client_revision, seed: data.random_seed };
  }

  const hidden = inviteFill(row, schema, now).hidden;
  let responseId = existing?.id;
  let created = false;
  if (!responseId) {
    try {
      const started = await startResponse(admin, row.form_id, {
        hidden,
        seed: input.seed,
        ip: input.ip,
        isMember: input.isMember,
      });
      responseId = started.responseId;
      created = true;
    } catch (error) {
      if (
        error instanceof FormClosedError ||
        error instanceof FormNotOpenError ||
        error instanceof FormNotAvailableError
      )
        return closed;
      throw error;
    }
    await linkResponse(admin, row.recipient_id, responseId);
  }

  const answer = { [question.questionId]: choice.answer };
  const compiled = compileFormSchema(schema);
  const next = evaluateNextStep(
    compiled,
    question.questionId,
    answer,
    new Set([question.questionId]),
    { hidden, seed: existing?.seed ?? input.seed },
  );
  const nextQuestionId = next.type === "question" ? next.questionId : question.questionId;
  const counts = email.success ? email.data.inmail.countEmailOnly : true;

  let revision = existing?.revision ?? 0;
  let saved: { revision: number } | null = null;
  for (let attempt = 0; attempt < 2 && !saved; attempt++) {
    try {
      saved = await saveResponseAnswers(
        admin,
        responseId,
        revision + 1,
        nextQuestionId,
        answer,
        { countsAsAnswer: counts },
      );
    } catch (error) {
      if (!(error instanceof StaleResponseWriteError)) throw error;
      revision = error.currentRevision;
    }
  }
  if (!saved) throw new Error("Couldn't save the answer.");

  const nowIso = now.toISOString();
  await admin.from("responses").update({ started_in_email: true }).eq("id", responseId);
  await admin
    .from("survey_send_recipients")
    .update({
      inmail_answer: {
        questionId: question.questionId,
        index: input.value,
        answer: choice.answer,
        at: nowIso,
      } as Json,
      last_change_at: nowIso,
    })
    .eq("id", row.recipient_id)
    .neq("status", "completed");
  await admin
    .from("survey_send_recipients")
    .update({ status: "started", started_at: nowIso })
    .eq("id", row.recipient_id)
    .in("status", ["queued", "sent", "opened"]);

  const { data: rows } = await admin
    .from("answers")
    .select("question_id, value")
    .eq("response_id", responseId);
  return {
    ok: true,
    responseId,
    formId: row.form_id,
    formVersionId: version.id,
    revision: saved.revision,
    answers: Object.fromEntries((rows ?? []).map((a) => [a.question_id, a.value])),
    questionId: question.questionId,
    nextQuestionId,
    created,
    workspaceId: row.workspace_id,
  };
}
