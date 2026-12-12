import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { deliverQueuedNow, endpointEvents } from "@/domains/webhooks/queries";
import { stableEventId } from "@/domains/webhooks/partial";

type Client = SupabaseClient<Database>;

/** Trash's webhook events (P1 spec 11), for endpoints that chose them. */
export type TrashEvent = {
  type: "form.deleted" | "form.restored" | "response.deleted" | "response.restored";
  formId: string;
  responseId?: string;
  /** Makes the event's id: the Trash item, or the time of a restore. */
  key: string;
};

/** What an endpoint receives: which form or response, and when. */
export type TrashEventPayload = {
  eventId: string;
  eventType: TrashEvent["type"];
  formId: string;
  responseId: string | null;
  occurredAt: string;
};

/** Plain webhooks and n8n choose their events; other kinds get
 * completed responses only. */
const EVENT_KINDS = ["webhook", "n8n"];

/**
 * Queues the events for each enabled endpoint of the form that chose
 * them. With `sendNow` they're sent in this request too. Never throws:
 * an integration must never undo or block the delete or restore.
 */
export async function queueTrashEvents(
  admin: Client,
  events: TrashEvent[],
  options: { sendNow?: boolean } = {},
): Promise<number> {
  try {
    if (events.length === 0) return 0;
    const formIds = [...new Set(events.map((e) => e.formId))];
    const { data: endpoints } = await admin
      .from("webhook_endpoints")
      .select("id, form_id, config")
      .in("form_id", formIds)
      .eq("enabled", true)
      .in("kind", EVENT_KINDS);
    if (!endpoints?.length) return 0;

    const now = new Date();
    const occurredAt = now.toISOString();
    const rows = [];
    for (const endpoint of endpoints) {
      const wants = new Set<string>(endpointEvents(endpoint.config));
      for (const event of events) {
        if (event.formId !== endpoint.form_id || !wants.has(event.type)) continue;
        const eventId = stableEventId([
          endpoint.id,
          event.type,
          event.formId,
          event.responseId ?? "",
          event.key,
        ]);
        const payload: TrashEventPayload = {
          eventId,
          eventType: event.type,
          formId: event.formId,
          responseId: event.responseId ?? null,
          occurredAt,
        };
        rows.push({
          endpoint_id: endpoint.id,
          // A deleted response's row is gone, so it can't be linked.
          response_id: event.type === "response.restored" ? event.responseId! : null,
          event_id: eventId,
          event_type: event.type,
          dedupe_key: eventId,
          payload: payload as unknown as Json,
          status: "pending" as const,
          next_attempt_at: new Date(
            now.getTime() + (options.sendNow ? 10 * 60_000 : 0),
          ).toISOString(),
        });
      }
    }
    const queued: string[] = [];
    for (let i = 0; i < rows.length; i += 500) {
      const { data } = await admin
        .from("webhook_deliveries")
        .upsert(rows.slice(i, i + 500), {
          onConflict: "endpoint_id,response_id,event_type,dedupe_key",
          ignoreDuplicates: true,
        })
        .select("id");
      queued.push(...(data ?? []).map((r) => r.id));
    }
    if (options.sendNow) await deliverQueuedNow(admin, queued);
    return queued.length;
  } catch {
    return 0;
  }
}
