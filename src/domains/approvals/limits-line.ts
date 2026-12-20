import { PLAN_ENTITLEMENTS } from "@/domains/billing/catalog";

/** Approval limits as each plan has them (bug list HF-110): read from
 * the plan catalog, never written out by hand. */
const PRO = PLAN_ENTITLEMENTS.pro;
export const BUSINESS = PLAN_ENTITLEMENTS.business;

/** "Up to 3 steps and 5 approvers per step. Business allows 10 and 20."
 * On a plan without approvals, what Pro allows. */
export function approvalLimitsLine(
  steps: number | null,
  approvers: number | null,
  allowed: boolean,
): string {
  const business = `Business allows ${BUSINESS.approval_steps} and ${BUSINESS.approvers_per_step}.`;
  if (!allowed)
    return `Pro allows ${PRO.approval_steps} steps and ${PRO.approvers_per_step} approvers per step. ${business}`;
  if (steps === null) return "No limit on steps.";
  const line = `Up to ${steps} steps and ${approvers ?? "any number of"} approvers per step.`;
  return BUSINESS.approval_steps !== null && steps < BUSINESS.approval_steps
    ? `${line} ${business}`
    : line;
}
