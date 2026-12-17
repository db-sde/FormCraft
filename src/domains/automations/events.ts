import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import {
  fireAutomations,
  processAutomationRuns,
  wakeWaiting,
  type AutomationEvent,
} from "./engine";
import type { AutomationDeps } from "./steps";

type Client = SupabaseClient<Database>;

/**
 * Where the rest of the app tells automations (P3 spec 27) that
 * something happened. Each inserts the runs the event starts and runs
 * them at once (callers are in `after()`, so never inside the request a
 * respondent waits on); the cron picks up anything left. Never throws.
 */

async function fireAndRun(
  admin: Client,
  event: AutomationEvent,
  deps: AutomationDeps = {},
) {
  try {
    const ids = await fireAutomations(admin, event, deps);
    if (ids.length) await processAutomationRuns(admin, { runIds: ids }, deps);
    return ids.length;
  } catch (error) {
    console.error("automations: event failed", event.kind, error);
    return 0;
  }
}

/** A run's depth, for events a run itself caused (loops stop at 3). */
async function depthOf(admin: Client, runId: string | null | undefined): Promise<number> {
  if (!runId) return 0;
  const { data } = await admin
    .from("automation_runs")
    .select("depth")
    .eq("id", runId)
    .maybeSingle();
  return data ? data.depth + 1 : 0;
}

export async function onResponseCompleted(
  admin: Client,
  responseId: string,
  deps: AutomationDeps = {},
) {
  const n = await fireAndRun(
    admin,
    { kind: "new_response", responseId, eventId: "completed" },
    deps,
  );
  // Paid before the response was finished: "Payment received" fires now.
  const { data: paid } = await admin
    .from("payment_attempts")
    .select("amount, currency, provider_ref")
    .eq("response_id", responseId)
    .eq("status", "paid")
    .limit(1)
    .maybeSingle();
  if (paid) {
    await onPaymentPaid(
      admin,
      {
        responseId,
        reference: paid.provider_ref,
        amountMinor: paid.amount,
        currency: paid.currency,
      },
      deps,
    );
  }
  return n;
}

/** A respondent's or a member's edit. Automations never edit responses. */
export function onResponseEdited(
  admin: Client,
  input: { responseId: string; version: number | string; changed: string[] },
  deps: AutomationDeps = {},
) {
  if (!input.changed.length) return Promise.resolve(0);
  return fireAndRun(
    admin,
    {
      kind: "response_edited",
      responseId: input.responseId,
      eventId: `edit:${input.version}`,
      changed: input.changed,
    },
    deps,
  );
}

/** The final decision: wakes runs waiting on it, then fires the trigger. */
export async function onApprovalDecided(
  admin: Client,
  responseId: string,
  decision: "approved" | "rejected",
  deps: AutomationDeps = {},
) {
  try {
    const { data: waiting } = await admin
      .from("automation_runs")
      .select("depth")
      .eq("status", "waiting")
      .contains("waiting_on", { approval: responseId })
      .order("depth", { ascending: false })
      .limit(1)
      .maybeSingle();
    await wakeWaiting(admin, { approval: responseId }, deps);
    const { data: r } = await admin
      .from("responses")
      .select("approval_round")
      .eq("id", responseId)
      .maybeSingle();
    return fireAndRun(
      admin,
      {
        kind: "approval_decided",
        responseId,
        eventId: `approval:${r?.approval_round ?? 1}:${decision}`,
        decision,
        depth: waiting ? waiting.depth + 1 : 0,
      },
      deps,
    );
  } catch (error) {
    console.error("automations: approval event failed", error);
    return 0;
  }
}

export function onPaymentPaid(
  admin: Client,
  input: { responseId: string; reference: string; amountMinor: number; currency: string },
  deps: AutomationDeps = {},
) {
  return fireAndRun(
    admin,
    {
      kind: "payment_received",
      responseId: input.responseId,
      // One per response (a response has one payment): the completion
      // and the provider's event can't both start a run.
      eventId: "payment",
      amountMinor: input.amountMinor,
      currency: input.currency,
    },
    deps,
  );
}

/** A signing request ended: completed, declined or expired. */
export async function onSigningEnded(
  admin: Client,
  requestId: string,
  status: "completed" | "declined" | "expired",
  deps: AutomationDeps = {},
) {
  try {
    await wakeWaiting(admin, { signature_request_id: requestId }, deps);
    const { data: request } = await admin
      .from("signature_requests")
      .select("response_id, automation_run_id")
      .eq("id", requestId)
      .maybeSingle();
    if (!request?.response_id) return 0;
    return fireAndRun(
      admin,
      {
        kind: "signing_finished",
        responseId: request.response_id,
        eventId: `signing:${requestId}`,
        signing: status,
        depth: await depthOf(admin, request.automation_run_id),
      },
      deps,
    );
  } catch (error) {
    console.error("automations: signing event failed", error);
    return 0;
  }
}
