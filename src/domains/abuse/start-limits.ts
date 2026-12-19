/**
 * How many responses can be started on one form (decision D-15). A group
 * on one Wi-Fi shares an address, so the address limits are generous;
 * scripts (no visitor cookie) still share one small budget per form, and
 * the whole form takes a start a second.
 */
export const START_LIMITS = {
  /** One address, one form, in a minute: a class starting together. */
  ipBurst: 60,
  /** One address, one form, in 10 minutes. */
  ipTenMinutes: 120,
  /** One browser (its visitor cookie), one form, in 10 minutes. */
  visitorTenMinutes: 30,
} as const;
