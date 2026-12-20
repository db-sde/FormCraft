import { companyLine } from "@/domains/enrichment/settings";
import { ENCRYPTED_EMAIL_TEXT } from "@/domains/encryption/marker";
import {
  documentsForEmail,
  withDocumentLinks,
  type DocumentDelivery,
} from "@/domains/doc-templates/jobs";
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { readTestSettings } from "@/domains/testing/settings";
import { takeQuota } from "@/domains/billing/quotas";
import { getWorkspacePlan } from "@/domains/billing/entitlements";
import {
  mergeContextFromResponse,
  templateForSend,
} from "@/domains/email-templates/queries";
import { renderForSend } from "@/domains/email-templates/send";
import { answerLines, loadResponseContext } from "@/domains/responses/context";
import { assignableMembers } from "@/domains/responses/records";
import { workspaceEmailBrand } from "./branding";
import { appBaseUrlFor } from "@/domains/white-label/app-host";
import { cleanAddress, type Send } from "./mailer";
import { routedSender } from "@/domains/smtp/queue";
import { buildOwnerResponseEmail, type OwnerEmailAnswer } from "./template";
import {
  OWNER_EMAIL_BATCH,
  failureOutcome,
  ownerEmailKey,
  suppressedMessage,
} from "./owner-rules";

type Client = SupabaseClient<Database>;
type LogRow = Database["public"]["Tables"]["owner_email_log"]["Row"];

export { ownerEmailKey } from "./owner-rules";

/** The first answers in the email (OWNER-EMAILS.md §6). */
const EMAIL_ANSWERS = 5;
const MAX_VALUE = 300;

/**
 * Who gets a form's new-response email: the workspace owner, plus the
 * teammates picked in Integrations → Email who can still see responses.
 * Nobody when the form's emails are off.
 */
export async function ownerEmailRecipients(
  admin: Client,
  formId: string,
  options: { evenWhenOff?: boolean } = {},
): Promise<{ workspaceId: string; recipients: string[] } | null> {
  const [{ data: form }, { data: settings }] = await Promise.all([
    admin.from("forms").select("workspace_id").eq("id", formId).maybeSingle(),
    admin
      .from("notification_settings")
      .select("enabled, member_ids")
      .eq("form_id", formId)
      .maybeSingle(),
  ]);
  if (!form) return null;
  if (settings && !settings.enabled && !options.evenWhenOff)
    return { workspaceId: form.workspace_id, recipients: [] };

  const { data: workspace } = await admin
    .from("workspaces")
    .select("owner_id")
    .eq("id", form.workspace_id)
    .maybeSingle();
  const extra = settings?.member_ids ?? [];
  const allowed = extra.length
    ? new Set((await assignableMembers(admin, form.workspace_id)).map((m) => m.id))
    : new Set<string>();
  const ids = [
    ...(workspace?.owner_id ? [workspace.owner_id] : []),
    ...extra.filter((id) => allowed.has(id)),
  ];
  if (ids.length === 0) return { workspaceId: form.workspace_id, recipients: [] };
  const { data: profiles } = await admin.from("profiles").select("email").in("id", ids);
  const recipients = [
    ...new Set((profiles ?? []).map((p) => cleanAddress(p.email)).filter(Boolean)),
  ] as string[];
  return { workspaceId: form.workspace_id, recipients };
}

/**
 * Queues one email per recipient for a completed response (P0-8 §3).
 * Never sends: the respondent's request isn't slowed by the provider.
 * A second call for the same response adds nothing (idempotency key).
 */
export async function enqueueOwnerEmails(
  admin: Client,
  responseId: string,
): Promise<{ queued: number }> {
  const { data: response } = await admin
    .from("responses")
    .select("form_id, is_test, form_test_links(settings)")
    .eq("id", responseId)
    .maybeSingle();
  if (!response) return { queued: 0 };
  // A test (P3 spec 55) emails the owner only when its link says so.
  if (
    response.is_test &&
    !readTestSettings((response.form_test_links as { settings: Json } | null)?.settings)
      .notify
  )
    return { queued: 0 };
  const who = await ownerEmailRecipients(admin, response.form_id);
  if (!who || who.recipients.length === 0) return { queued: 0 };
  const rows = who.recipients.map((recipient) => ({
    kind: "response" as const,
    response_id: responseId,
    form_id: response.form_id,
    workspace_id: who.workspaceId,
    recipient,
    idempotency_key: ownerEmailKey(responseId, recipient),
  }));
  const { data, error } = await admin
    .from("owner_email_log")
    .upsert(rows, { onConflict: "idempotency_key", ignoreDuplicates: true })
    .select("id");
  if (error) throw new Error(`owner email enqueue failed: ${error.message}`);
  return { queued: data?.length ?? 0 };
}

/**
 * The owner's "Resend notifications" on chosen responses: emails that
 * didn't go are put back in the queue, and a response whose emails all
 * went is queued again as a fresh email to today's recipients (QA
 * FC24-02: resending delivered ones sent nothing and said it failed). A
 * response from before the log gets its emails queued now.
 */
export async function requeueOwnerEmails(
  admin: Client,
  responseIds: string[],
): Promise<void> {
  if (responseIds.length === 0) return;
  await admin
    .from("owner_email_log")
    .update({
      status: "queued",
      attempts: 0,
      next_attempt_at: new Date().toISOString(),
      last_error: null,
    })
    .in("response_id", responseIds)
    .in("status", ["failed", "retrying", "deferred"]);
  for (const id of responseIds) await enqueueOwnerEmails(admin, id);

  const { data: rows } = await admin
    .from("owner_email_log")
    .select("response_id, status")
    .eq("kind", "response")
    .in("response_id", responseIds);
  const waiting = new Set(
    (rows ?? [])
      .filter((r) => r.status === "queued" || r.status === "sending")
      .map((r) => r.response_id),
  );
  const again = responseIds.filter((id) => !waiting.has(id));
  const stamp = Date.now();
  for (const responseId of again) {
    const { data: response } = await admin
      .from("responses")
      .select("form_id")
      .eq("id", responseId)
      .maybeSingle();
    if (!response) continue;
    const who = await ownerEmailRecipients(admin, response.form_id);
    if (!who || who.recipients.length === 0) continue;
    const { error } = await admin.from("owner_email_log").insert(
      who.recipients.map((recipient) => ({
        kind: "response" as const,
        response_id: responseId,
        form_id: response.form_id,
        workspace_id: who.workspaceId,
        recipient,
        // A new key, so it's a new email (the provider's key is the row's).
        idempotency_key: `${ownerEmailKey(responseId, recipient)}:again:${stamp}`,
      })),
    );
    if (error) throw new Error(`owner email resend failed: ${error.message}`);
  }
}

/**
 * Queues emails a completion missed (its after-response work died before
 * the queue was written): completed in the last 15 minutes, more than a
 * minute ago, with nothing in the email log. Responses from before the
 * log (an `email_owner` timeline event) are left alone, so nothing is
 * sent twice.
 */
export async function recoverMissedOwnerEmails(admin: Client): Promise<number> {
  const now = Date.now();
  const { data: recent } = await admin
    .from("responses")
    .select("id")
    .eq("status", "completed")
    // Past responses brought in by an import never email (P3 spec 60).
    .is("import_id", null)
    .gte("completed_at", new Date(now - 15 * 60_000).toISOString())
    .lte("completed_at", new Date(now - 60_000).toISOString())
    .limit(200);
  const ids = (recent ?? []).map((r) => r.id);
  if (ids.length === 0) return 0;
  const [{ data: logged }, { data: legacy }] = await Promise.all([
    admin.from("owner_email_log").select("response_id").in("response_id", ids),
    admin
      .from("response_events")
      .select("response_id")
      .eq("kind", "email_owner")
      .in("response_id", ids),
  ]);
  const done = new Set([
    ...(logged ?? []).map((r) => r.response_id),
    ...(legacy ?? []).map((r) => r.response_id),
  ]);
  let queued = 0;
  for (const id of ids) {
    if (done.has(id)) continue;
    queued += (await enqueueOwnerEmails(admin, id)).queued;
  }
  return queued;
}

export type DispatchResult = {
  sent: number;
  retrying: number;
  failed: number;
  deferred: number;
  suppressed: number;
};

/**
 * Sends the due emails (one response's right after it completes, or
 * any from the once-a-minute job). Each outcome is written to the log;
 * failures are retried after about 1, 5 and 30 minutes, then marked
 * failed with the reason. Never throws for one email's problem.
 */
export async function dispatchOwnerEmails(
  admin: Client,
  options: { responseId?: string; limit?: number; send?: Send | null } = {},
): Promise<DispatchResult> {
  const result: DispatchResult = {
    sent: 0,
    retrying: 0,
    failed: 0,
    deferred: 0,
    suppressed: 0,
  };
  const { data: claimed, error } = await admin.rpc("claim_owner_emails", {
    p_limit: options.limit ?? OWNER_EMAIL_BATCH,
    ...(options.responseId ? { p_response_id: options.responseId } : {}),
  });
  if (error) throw new Error(`owner email claim failed: ${error.message}`);
  // The workspace's own mail server when it has one on (P3 spec 39).
  const send = options.send === undefined ? routedSender(admin) : options.send;
  if (!send && (claimed ?? []).length > 0) {
    // Loud, never silent (P0-8 §2): the log, the form's status and
    // staff Operations all say so.
    console.error(
      JSON.stringify({ event: "owner_email_not_configured", pending: claimed!.length }),
    );
  }
  for (const row of claimed ?? []) {
    const outcome = await deliver(admin, row, send);
    result[outcome] += 1;
  }
  return result;
}

async function deliver(
  admin: Client,
  row: LogRow,
  send: Send | null,
): Promise<keyof DispatchResult> {
  const update = async (
    patch: Database["public"]["Tables"]["owner_email_log"]["Update"],
  ) => {
    await admin.from("owner_email_log").update(patch).eq("id", row.id);
  };
  const fail = async (reason: string): Promise<keyof DispatchResult> => {
    const next = failureOutcome(row.attempts, Date.now());
    await update({
      status: next.status,
      last_error: reason.slice(0, 500),
      next_attempt_at:
        next.status === "retrying" ? next.nextAttemptAt : row.next_attempt_at,
    });
    return next.status === "retrying" ? "retrying" : "failed";
  };

  try {
    const { data: suppressed } = await admin
      .from("email_suppressions")
      .select("reason")
      .eq("email", row.recipient)
      .maybeSingle();
    if (suppressed) {
      await update({
        status: "suppressed",
        last_error: suppressedMessage(row.recipient),
      });
      return "suppressed";
    }
    if (!send) {
      return fail(
        "Email isn't set up on this server (the email provider's key is missing).",
      );
    }
    // One email counts once against the month's emails, on its first try.
    if (row.attempts <= 1 && !(await takeQuota(admin, row.workspace_id, "emails"))) {
      await admin.rpc("ops_defer_notification", {
        p_workspace_id: row.workspace_id,
        p_form_id: row.form_id,
      });
      await update({
        status: "deferred",
        last_error:
          "This month's emails are used up, so it's in the daily summary instead.",
      });
      return "deferred";
    }
    const email = await composeOwnerEmail(admin, row);
    if (!email) {
      await update({ status: "failed", last_error: "The response no longer exists." });
      return "failed";
    }
    // Documents from the owner's templates (P3 spec 29) set to go to the
    // owner: attached up to 10 MB, as links beyond.
    const documents = row.response_id
      ? await documentsForEmail(admin, row.response_id, "owner").catch(
          () => ({ attachments: [], links: [], ids: [] }) as DocumentDelivery,
        )
      : { attachments: [], links: [], ids: [] };
    const body = withDocumentLinks(
      { html: email.html, text: email.text },
      documents.links,
    );
    const sent = await send({
      to: [row.recipient],
      subject: email.subject,
      html: body.html,
      text: body.text,
      ...(documents.attachments.length ? { attachments: documents.attachments } : {}),
      fromName: email.fromName,
      from: email.from,
      replyTo: email.replyTo,
      // The provider ignores a repeat of the same key: a retry after a
      // crash never sends twice.
      idempotencyKey: `owner-email/${row.id}`,
      smtp: { workspaceId: row.workspace_id, label: "New response alert" },
    });
    if (!sent.ok) {
      return fail(
        sent.error
          ? `The email service refused it: ${sent.error}`
          : "The email service refused it.",
      );
    }
    await update({
      status: "sent",
      sent_at: new Date().toISOString(),
      provider_message_id: sent.id ?? null,
      last_error: null,
    });
    return "sent";
  } catch (error) {
    return fail(error instanceof Error ? error.message : "Sending failed.");
  }
}

/** The email for one log row: the creator's own template (Starter and
 * up) or the standard one with the first answers (none for a
 * confidential form). */
async function composeOwnerEmail(admin: Client, row: LogRow) {
  const email = await composeOwnerEmailBody(admin, row);
  if (!email || !email.test) return email;
  // A test response (P3 spec 55): said in the subject.
  return { ...email, subject: testSubject(email.subject) };
}

/** "[Test] New response to …": once, whatever the template says. */
export function testSubject(subject: string): string {
  return subject.startsWith("[Test]") ? subject : `[Test] ${subject}`;
}

async function composeOwnerEmailBody(admin: Client, row: LogRow) {
  if (!row.response_id) return null;
  const ctx = await loadResponseContext(admin, row.response_id);
  if (!ctx) return null;
  const test = ctx.isTest;
  // The agency's own sign-in address, when it has one (white-label C).
  const appUrl = await appBaseUrlFor(admin, row.workspace_id);
  const responseUrl = `${appUrl}/forms/${row.form_id}/responses/${row.response_id}`;
  const settingsUrl = `${appUrl}/forms/${row.form_id}/integrations?section=email`;
  const { brand, fromName, from } = await workspaceEmailBrand(admin, row.workspace_id);
  const { entitlements } = await getWorkspacePlan(admin, row.workspace_id);
  const stored = await templateForSend(
    admin,
    row.workspace_id,
    { kind: "owner_notification", formId: row.form_id },
    entitlements,
  );
  if (stored) {
    const rendered = await renderForSend(admin, {
      workspaceId: row.workspace_id,
      stored,
      merge: mergeContextFromResponse(ctx),
      theme: ctx.schema.theme,
      footerReason:
        "You're getting this because you get new-response emails for this form.",
    });
    return rendered ? { ...rendered, test } : rendered;
  }
  const { data: form } = await admin
    .from("forms")
    .select("confidential")
    .eq("id", row.form_id)
    .maybeSingle();
  const answers: OwnerEmailAnswer[] | null = form?.confidential
    ? null
    : answerLines(ctx)
        .filter((l) => l.value)
        .slice(0, EMAIL_ANSWERS)
        .map((l) => ({
          label: l.label.slice(0, 200),
          value: ctx.encryptedIds?.includes(l.question.id)
            ? // Encrypted forms (P3 spec 38).
              ENCRYPTED_EMAIL_TEXT
            : l.value.length > MAX_VALUE
              ? `${l.value.slice(0, MAX_VALUE - 1)}…`
              : l.value,
          // Files are links to the response, never attachments (§6).
          href: l.question.type === "file_upload" ? responseUrl : undefined,
        }));
  return {
    ...buildOwnerResponseEmail({
      brand,
      formTitle: ctx.form.title,
      submittedAt: ctx.completedAt ?? row.created_at,
      responseUrl,
      settingsUrl,
      recipient: row.recipient,
      answers,
      company: form?.confidential
        ? null
        : companyLine(ctx.enrichment?.status === "enriched" ? ctx.enrichment.data : null),
    }),
    fromName,
    from,
    replyTo: process.env.EMAIL_REPLY_TO || undefined,
    test,
  };
}
