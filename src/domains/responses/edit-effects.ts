import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { parseFormSchema } from "@/domains/forms/schema";
import { renderEmailHtml } from "@/domains/notifications/email-layout";
import { defaultSender, type Send } from "@/domains/notifications/mailer";
import { ownerEmailRecipients } from "@/domains/notifications/owner-queue";
import { workspaceEmailBrand } from "@/domains/notifications/branding";
import { appBaseUrlFor } from "@/domains/white-label/app-host";
import { takeQuota } from "@/domains/billing/quotas";
import { deliverQueuedNow, enqueueResponseUpdated } from "@/domains/webhooks/queries";
import { dispatchDueSheetsSyncs, enqueueSheetsUpdate } from "@/domains/sheets/queries";
import "@/domains/connectors/registry";
import { enqueueConnectorSyncs } from "@/domains/connectors/links";
import { queueDocuments, runDocumentsNow } from "@/domains/doc-templates/jobs";
import { afterApprovalEdit } from "@/domains/approvals/engine";
import { afterResponseEdit as afterSigningEdit } from "@/domains/signatures/engine";
import { formatAnswerValue } from "./format";
import type { EditSettings } from "./edit-settings";

type Client = SupabaseClient<Database>;

/** Answers longer than this are cut in the owner's email. */
const SHOWN = 120;

const short = (text: string) =>
  text.length > SHOWN ? `${text.slice(0, SHOWN - 1)}…` : text || "(no answer)";

/**
 * What follows a respondent's edit (P2 spec 6), after the reply: the
 * owner's "what changed" email when they asked for it, and, when the
 * form sends integrations an update, response.updated to webhooks that
 * asked for it, the Sheets row written over and apps that send edits
 * updated (P2 spec 1). Confidential forms send
 * no answers anywhere. Each part is separate; none can undo the edit.
 */
export async function afterRespondentEdit(
  admin: Client,
  edit: {
    responseId: string;
    formId: string;
    version: number;
    changed: string[];
    before: Record<string, unknown>;
    after: Record<string, unknown>;
    settings: EditSettings;
  },
  options: { send?: Send | null; report?: (error: unknown, step: string) => void } = {},
): Promise<void> {
  const report = options.report ?? (() => undefined);
  const { data: form } = await admin
    .from("forms")
    .select("title, workspace_id, confidential")
    .eq("id", edit.formId)
    .maybeSingle();
  if (!form || edit.changed.length === 0) return;

  // Automations (P3 spec 27): "Response edited". Changes automations make
  // never come through here (they don't edit responses).
  try {
    const { onResponseEdited } = await import("@/domains/automations/events");
    await onResponseEdited(admin, {
      responseId: edit.responseId,
      version: edit.version,
      changed: edit.changed,
    });
  } catch (error) {
    report(error, "automations");
  }

  // Documents from the owner's templates (P3 spec 29) that remake on an
  // edit: a new copy of each, the old ones kept. Whatever the form's
  // "send integrations an update" setting; never on confidential forms.
  if (!form.confidential) {
    await (async () => {
      await queueDocuments(admin, edit.responseId, "edit");
      await runDocumentsNow(admin, { responseId: edit.responseId }, 20_000);
    })().catch((e) => report(e, "documents"));
  }

  // Approvals (P3 spec 26): after "Ask for changes" a new round starts;
  // an edit nobody asked for runs the current step again.
  await afterApprovalEdit(admin, edit.responseId, { send: options.send }).catch((e) =>
    report(e, "approval"),
  );
  // E-signatures (P3 spec 28): a request not yet signed by everyone is
  // voided ("The answers changed after this was sent"); a new one starts
  // when the form starts one for every new response.
  await afterSigningEdit(admin, edit.responseId, { send: options.send }).catch((e) =>
    report(e, "signing"),
  );

  if (edit.settings.notify) {
    await emailOwner(admin, edit, form, options.send).catch((e) => report(e, "email"));
  }
  if (!edit.settings.integrations || form.confidential) return;
  await (async () => {
    const ids = await enqueueResponseUpdated(admin, edit.responseId, {
      version: edit.version,
      changed: edit.changed,
      editedAt: new Date().toISOString(),
    });
    await deliverQueuedNow(admin, ids);
  })().catch((e) => report(e, "webhooks"));
  await (async () => {
    await enqueueSheetsUpdate(admin, edit.formId, edit.responseId);
    await dispatchDueSheetsSyncs(admin, { responseId: edit.responseId });
  })().catch((e) => report(e, "sheets"));
  // Apps whose link sends edits update the same record (P2 spec 1).
  await enqueueConnectorSyncs(admin, edit.responseId, {
    edit: String(edit.version),
  }).catch((e) => report(e, "connectors"));
}

async function emailOwner(
  admin: Client,
  edit: Parameters<typeof afterRespondentEdit>[1],
  form: { title: string; workspace_id: string; confidential: unknown },
  sendOverride: Send | null | undefined,
) {
  const send = sendOverride === undefined ? defaultSender() : sendOverride;
  if (!send) return;
  const people = await ownerEmailRecipients(admin, edit.formId, { evenWhenOff: true });
  const to = people?.recipients ?? [];
  if (to.length === 0) return;
  if (!(await takeQuota(admin, form.workspace_id, "emails", to.length))) return;

  const { data: version } = await admin
    .from("responses")
    .select("form_versions!inner(schema)")
    .eq("id", edit.responseId)
    .maybeSingle();
  const schema = version
    ? parseFormSchema((version.form_versions as unknown as { schema: unknown }).schema)
    : null;
  const title = form.title || "Untitled form";
  const n = edit.changed.length;
  const subject = `Someone changed their response to “${title}”`;
  const confidential = Boolean(form.confidential);
  const body = confidential
    ? `${n} ${n === 1 ? "answer was" : "answers were"} changed. This form is confidential, so the answers aren't in this email.`
    : `${n} ${n === 1 ? "answer was" : "answers were"} changed. The responses table now shows the new answers; the earlier ones are in the response's version history.`;
  const meta = confidential
    ? []
    : edit.changed.slice(0, 10).map((qid) => {
        const q = schema?.questions.find((x) => x.id === qid);
        const fmt = (v: unknown) => (q ? formatAnswerValue(q, v) : String(v ?? ""));
        return {
          label: q?.label || "A question",
          value: `${short(fmt(edit.before[qid]))} → ${short(fmt(edit.after[qid]))}`,
        };
      });
  const dashboard = await appBaseUrlFor(admin, form.workspace_id);
  const url = `${dashboard}/forms/${edit.formId}/responses/${edit.responseId}`;
  const { brand, fromName, from } = await workspaceEmailBrand(admin, form.workspace_id);
  await send({
    to,
    subject,
    html: renderEmailHtml({
      tag: "Response edited",
      tagColor: "#e3eaf3",
      title: subject,
      body,
      meta,
      button: { label: "Open the response", href: url },
      fine: "You're getting this because “Tell me when someone edits” is on for this form.",
      brand,
    }),
    text: [
      subject,
      "",
      body,
      ...meta.map((m) => `${m.label}: ${m.value}`),
      "",
      `Open the response: ${url}`,
    ].join("\n"),
    fromName,
    from,
    idempotencyKey: `response-edited-${edit.responseId}-v${edit.version}`,
  });
}
