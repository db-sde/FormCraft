/** What admin_portal_counts answers (migration 101): sidebar badges and
 * the single-owner warning. A count is missing when the role can't see it. */
export type PortalCounts = {
  role?: string;
  owners?: number;
  approvals?: number;
  approvals_next_expiry?: string | null;
  /** Open alerts, an overdue restore drill included (migration 177). */
  alerts?: number;
  drill_overdue?: boolean;
  drill_due?: string | null;
  privacy?: number;
  privacy_oldest?: string | null;
  privacy_next_due?: string | null;
};
