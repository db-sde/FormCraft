"use client";

import { liveValue, useLiveValue } from "@/lib/live-value";
import { webhookStatus, type WebhookState } from "./webhook-status";
import { StatusDot, StatusText, type ShownStatus } from "./section-status";

/** The webhooks as the panel has them now: added, deleted, on or off. */
export const liveWebhooks = liveValue<WebhookState[]>();

/** The Webhooks entry's dot and "2 active" in the integrations menu,
 * following the panel beside it (round-three retest HF-123). */
export function WebhookNavStatus({
  part,
  server,
  current,
}: {
  part: "dot" | "text";
  server: ShownStatus;
  current: boolean;
}) {
  const live = useLiveValue(liveWebhooks);
  const status = live ? webhookStatus(live) : server;
  return part === "dot" ? (
    <StatusDot status={status} />
  ) : (
    <StatusText status={status} current={current} />
  );
}
