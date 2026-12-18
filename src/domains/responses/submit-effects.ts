import { startApproval } from "@/domains/approvals/engine";
import { processSignatureJobs, startForResponse } from "@/domains/signatures/engine";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { dispatchOwnerEmails, enqueueOwnerEmails } from "@/domains/notifications";
import { sendConfirmationEmail } from "@/domains/notifications/confirmation";
import { reportError } from "@/lib/observability/report";
import { enqueueWebhookDeliveries, dispatchDueDeliveries } from "@/domains/webhooks";
import { enqueueSheetsSync, dispatchDueSheetsSyncs } from "@/domains/sheets";
import { recordAnalyticsEvent } from "@/domains/analytics";
import { captureServerEvent } from "@/lib/analytics/posthog-server";
import { rememberProfile } from "@/domains/responses/profile";
import { emailEvent, logResponseEvent } from "@/domains/responses/timeline";
import { issueDocumentsForResponse } from "@/domains/documents/issue";
import { sendRuleEmails } from "@/domains/notifications/rules";
import { emailConfirmed } from "@/domains/bookings/submit";
import { enqueueConnectorSyncs } from "@/domains/connectors/links";
import { dispatchDueMetaEvents, recordMetaSubmit } from "@/domains/meta/capi";
import { queueDocuments, runDocumentsNow } from "@/domains/doc-templates/jobs";
import "@/domains/connectors/registry";
import { runEnrichmentNow, startEnrichment } from "@/domains/enrichment/engine";

type Client = SupabaseClient<Database>;

/** Lead enrichment's lookup right after a submit (the cron finishes it). */
const ENRICHMENT_RUN_MS = 20_000;
/** The longest a submit holds emails and integrations for enrichment. */
const ENRICHMENT_WAIT_CAP_MS = 25_000;
/** The time the waits share inside the request's 60 seconds. */
const SUBMIT_BUDGET_MS = 45_000;

/**
 * Everything a completed response sets off, after the respondent has
 * their reply: analytics, emails, Meta, webhooks, Sheets, documents,
 * notification rules and business apps. Run by the submit route, and by
 * the quiz timer's job for a quiz the server submits (P3 spec 49).
 *
 * The canonical write already succeeded, so a failure in any of these
 * (missing API key, an unreachable webhook endpoint, ...) can never
 * affect the response itself (see ARCHITECTURE.md).
 */
export async function runSubmitEffects(
  admin: Client,
  input: {
    responseId: string;
    formId: string;
    endingId: string;
    test: boolean;
    /** Bookings confirmed by this submit, to email. */
    confirmedBookings?: Parameters<typeof emailConfirmed>[1];
    /** The edit link, when it goes in the confirmation email. */
    editLinkUrl?: string;
    /** What Meta needs to match the event (stage 3). */
    metaInput?: Parameters<typeof recordMetaSubmit>[3];
    /**
     * Lead enrichment (P3 spec 59): "now" looks the company up here and
     * waits for it (one submit per request); "queue" only records the
     * job for the connectors cron (batches, like the quiz timer's).
     */
    enrichment?: "now" | "queue";
  },
): Promise<void> {
  const id = input.responseId;
  const result = { formId: input.formId, endingId: input.endingId };
  const test = input.test;
  if (input.confirmedBookings) {
    await emailConfirmed(admin, input.confirmedBookings).catch((error) =>
      reportError(error, { operation: "submit.bookings", responseId: id }),
    );
  }
  // Each step is independent: one failing (analytics down, no
  // email key, a webhook consumer erroring) must not skip the
  // rest. Anything that still doesn't happen is picked up by the
  // cron recovery sweeps, which create the missing jobs.
  const step = async (operation: string, work: () => Promise<unknown>) => {
    try {
      await work();
    } catch (error) {
      // Never affects the response — but reported, not lost.
      reportError(error, {
        operation: `submit.${operation}`,
        responseId: id,
        formId: result.formId,
      });
    }
  };
  // A test (P3 spec 55) is left out of analytics and never
  // remembered as a respondent's answers.
  if (!test) {
    await step("analytics", () =>
      recordAnalyticsEvent(admin, {
        formId: result.formId,
        eventType: "form_submitted",
        sessionId: id,
        metadata: { endingId: result.endingId || null },
      }),
    );
    await step("posthog", () =>
      captureServerEvent({
        distinctId: id,
        event: "form_submitted",
        properties: { formId: result.formId, endingId: result.endingId || null },
      }),
    );
    await step("profile", () => rememberProfile(admin, id));
  }
  // Emails go on the response's timeline (F-31) with their outcome.
  const logEmail = async (
    kind: "email_respondent",
    sent: Parameters<typeof emailEvent>[0],
  ) => {
    const event = emailEvent(sent);
    if (!event) return;
    await logResponseEvent(admin, {
      responseId: id,
      kind,
      outcome: event.outcome,
      detail: event.reason ? { reason: event.reason } : {},
    });
  };
  // Lead enrichment (P3 spec 59): looked up now, while the rest waits
  // up to the form's limit (20 seconds by default) so emails and
  // integrations carry the company. Never part of the submit itself; a
  // lookup that takes longer finishes below, and what already left gets
  // a response.enriched event.
  // The wait and the lookup are capped so they, plus the documents'
  // 30 seconds, stay inside the request's 60.
  const startedAt = Date.now();
  let enrichment: Promise<unknown> | null = null;
  await step("enrichment", async () => {
    const started = await startEnrichment(admin, id);
    if (started?.status !== "pending" || input.enrichment === "queue") return;
    enrichment = runEnrichmentNow(admin, id, ENRICHMENT_RUN_MS).catch((error) =>
      reportError(error, { operation: "submit.enrichment", responseId: id }),
    );
    const waitMs = Math.min(started.waitMs, ENRICHMENT_WAIT_CAP_MS);
    if (waitMs > 0)
      await Promise.race([
        enrichment,
        new Promise((resolve) => setTimeout(resolve, waitMs)),
      ]);
  });
  const enrichmentDone = async () => {
    if (enrichment) await enrichment;
  };
  // Documents from the owner's templates (P3 spec 29), queued by the
  // submit: made first (up to 30 seconds) so the emails can carry them.
  // Anything not ready by then is made by the next run, and the emails
  // go without it.
  await step("doc_templates", async () => {
    // Queued already by the submit route; the quiz timer's submit
    // queues them here (a second call adds nothing).
    const queued = await queueDocuments(admin, id, "trigger");
    if (queued.some((d) => d.status === "queued")) {
      // What enrichment's wait left of the request's time, 30 seconds
      // at most (5 at least).
      const left = SUBMIT_BUDGET_MS - (Date.now() - startedAt);
      await runDocumentsNow(
        admin,
        { responseId: id },
        Math.max(5_000, Math.min(30_000, left)),
      );
    }
  });
  // Approvals (P3 spec 26): started by the submit route already; the
  // quiz timer's submit starts it here (a second start does nothing).
  await step("approval", () => startApproval(admin, id));
  // E-signatures (P3 spec 28): likewise started by the submit route; a
  // second start finds the request and prepares it if it's still due.
  await step("signing", async () => {
    const started = await startForResponse(admin, id);
    if (started) await processSignatureJobs(admin, {}, { requestId: started.requestId });
  });
  // Automations (P3 spec 27): runs for "New response" (and a payment
  // made before the response was finished).
  await step("automations", async () => {
    const { onResponseCompleted } = await import("@/domains/automations/events");
    await onResponseCompleted(admin, id);
  });
  // New-response emails (P0-8): one queued per recipient, then sent
  // right away; anything that fails is retried by the once-a-minute
  // job, and every attempt is in the email log.
  await step("email_owner", async () => {
    const { queued } = await enqueueOwnerEmails(admin, id);
    if (queued > 0) await dispatchOwnerEmails(admin, { responseId: id });
  });
  await step("email_respondent", async () =>
    logEmail(
      "email_respondent",
      await sendConfirmationEmail(admin, id, { editLink: input.editLinkUrl }),
    ),
  );
  // Confidential feedback (F-30): nothing that carries individual
  // answers leaves (webhooks and their Slack/HubSpot/Zapier kinds,
  // Sheets, PDFs, rule emails). The owner's alert has no answers.
  const { data: formRow } = await admin
    .from("forms")
    .select("confidential")
    .eq("id", result.formId)
    .maybeSingle();
  if (formRow?.confidential) {
    await enrichmentDone();
    return;
  }
  // Meta Conversions API (stage 3): the consent, then the Lead,
  // queued and sent now; the once-a-minute job retries.
  // Webhooks, Sheets and apps log a test as skipped themselves; Meta
  // never hears of one.
  if (!test && input.metaInput) {
    const metaInput = input.metaInput;
    await step("meta", async () => {
      const queued = await recordMetaSubmit(admin, id, result.formId, metaInput);
      if (queued) await dispatchDueMetaEvents(admin, { responseId: id });
    });
  }
  await step("webhooks", async () => {
    await enqueueWebhookDeliveries(admin, id);
    // Send right away rather than waiting for the next scheduled
    // sweep; the sweep covers retries.
    await dispatchDueDeliveries(admin, { responseId: id });
  });
  await step("sheets", async () => {
    const enqueued = await enqueueSheetsSync(admin, result.formId, id);
    if (enqueued) await dispatchDueSheetsSyncs(admin, { responseId: id });
  });
  // PDF documents (F-07): numbered and emailed once; failures are
  // on the response's timeline.
  await step("documents", () => issueDocumentsForResponse(admin, id));
  // Notification rules (F-25): teammates, by condition.
  if (!test) await step("rule_emails", () => sendRuleEmails(admin, id));
  // Business apps (Phase 6): one job per linked app, run now; the
  // connectors cron retries and recovers.
  await step("connectors", () => enqueueConnectorSyncs(admin, id));
  await enrichmentDone();
}
