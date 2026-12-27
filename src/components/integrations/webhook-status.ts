/** A webhook as the integrations menu counts it. */
export type WebhookState = { enabled: boolean; last?: { status: string } };

/** "1 active", "2 failing", "Paused", or nothing without a webhook: one
 * rule for the server's menu and the panel's own changes. */
export function webhookStatus(endpoints: readonly WebhookState[]): {
  text: string | null;
  tone: "ok" | "err" | "off";
  active: boolean;
} {
  const on = endpoints.filter((e) => e.enabled);
  const failing = on.filter(
    (e) => e.last?.status === "failed" || e.last?.status === "exhausted",
  ).length;
  if (endpoints.length === 0) return { text: null, tone: "off", active: false };
  if (failing > 0) return { text: `${failing} failing`, tone: "err", active: true };
  if (on.length > 0) return { text: `${on.length} active`, tone: "ok", active: true };
  return { text: "Paused", tone: "off", active: false };
}
