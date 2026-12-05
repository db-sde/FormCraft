"use client";

import { useMemo, useState, useTransition } from "react";
import { showStaffError } from "../../staff-error";
import { useRefreshThenToast } from "../../use-refresh-then-toast";
import {
  ENTITLEMENT_KEYS,
  ENTITLEMENTS,
  changedKeys,
  label,
  show,
  type Values,
} from "@/lib/admin/entitlements";
import { planName, usd } from "@/lib/admin/format";
import {
  LimitsTable,
  draftFrom,
  readDraft,
  type Draft,
} from "@/components/admin/limits-editor";
import { ReasonField } from "@/components/admin/confirm-dialog";
import { Card, buttonClass, inputClass, labelClass } from "@/components/admin/ui";
import { requestWorkspaceChangeAction } from "../../../actions";

export type PlanOption = {
  id: string;
  name: string;
  entitlements: Values;
  monthly_usd: number | null;
};

const LIMITS = ENTITLEMENT_KEYS.filter((k) => ENTITLEMENTS[k]!.kind === "limit");
const FEATURES = ENTITLEMENT_KEYS.filter((k) => ENTITLEMENTS[k]!.kind === "feature");

/**
 * Change plan (admin handoff §5.3), replacing the JSON editor: pick a
 * plan to pre-fill every limit, adjust single values, see exactly what
 * changes, give a reason, then send it for a second person's approval.
 */
export function PlanChange({
  workspaceId,
  plans,
  currentPlan,
  now,
}: {
  workspaceId: string;
  plans: PlanOption[];
  currentPlan: string;
  /** The workspace's values now: its plan plus its overrides. */
  now: Values;
}) {
  const refreshThen = useRefreshThenToast();
  const [pending, start] = useTransition();
  const [planId, setPlanId] = useState(currentPlan);
  const [draft, setDraft] = useState<Draft>(() => draftFrom(now, ENTITLEMENT_KEYS));
  const [reason, setReason] = useState("");
  const { values, errors } = useMemo(() => readDraft(draft), [draft]);
  const changed = useMemo(
    () => (Object.keys(errors).length ? [] : changedKeys(now, values)),
    [now, values, errors],
  );
  const from = plans.find((p) => p.id === currentPlan);
  const to = plans.find((p) => p.id === planId);
  const planChanged = planId !== currentPlan;
  const changes = changed.length + (planChanged ? 1 : 0);
  const hasErrors = Object.keys(errors).length > 0;
  const ready = changes > 0 && !hasErrors && reason.trim().length >= 5;
  const featureChanges = changed.filter(
    (k) => ENTITLEMENTS[k]!.kind === "feature",
  ).length;

  function pickPlan(id: string) {
    setPlanId(id);
    const plan = plans.find((p) => p.id === id);
    // Every limit pre-fills from the chosen plan; back to "now" for the current one.
    setDraft(
      draftFrom(id === currentPlan ? now : (plan?.entitlements ?? now), ENTITLEMENT_KEYS),
    );
  }

  function discard() {
    setPlanId(currentPlan);
    setDraft(draftFrom(now, ENTITLEMENT_KEYS));
    setReason("");
  }

  return (
    <Card as="section" aria-labelledby="change-plan" className="flex flex-col gap-5 p-5">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="change-plan" className="text-lg font-bold">
            Change plan
          </h2>
          <p className="text-sm text-[#5E626B]">
            Pick a plan or adjust single limits. You&apos;ll see exactly what changes
            before anything is sent.
          </p>
        </div>
        <label className="flex flex-col gap-1.5">
          <span className={labelClass}>New plan</span>
          <select
            value={planId}
            onChange={(e) => pickPlan(e.target.value)}
            className={`${inputClass} w-auto min-w-[240px]`}
          >
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
                {p.monthly_usd !== null
                  ? ` (${usd(p.monthly_usd)} a month)`
                  : " (custom price)"}
                {p.id === currentPlan ? ", current" : ""}
              </option>
            ))}
          </select>
        </label>
      </div>

      <LimitsTable
        keys={LIMITS}
        now={now}
        nowLabel={`Now (${planName(currentPlan, from?.name)})`}
        draft={draft}
        errors={errors}
        onChange={(key, next) => setDraft((d) => ({ ...d, [key]: next }))}
        caption="Limits now and after the change"
      />
      <details className="group rounded-[12px] border border-[#E6E3DD]">
        <summary className="hk-focus flex min-h-11 cursor-pointer items-center justify-between rounded-[12px] px-4 text-sm font-bold">
          <span>
            Features: {FEATURES.filter((k) => values[k] === true).length} of{" "}
            {FEATURES.length} on
            {featureChanges ? ` (${featureChanges} changed)` : ""}
          </span>
          <span aria-hidden className="text-[#5E626B] group-open:rotate-180">
            ▾
          </span>
        </summary>
        <div className="p-3 pt-0">
          <LimitsTable
            keys={FEATURES}
            now={now}
            nowLabel={`Now (${planName(currentPlan, from?.name)})`}
            draft={draft}
            errors={errors}
            onChange={(key, next) => setDraft((d) => ({ ...d, [key]: next }))}
            caption="Features now and after the change"
          />
        </div>
      </details>

      <div className="grid gap-4 md:grid-cols-2">
        <div
          role="status"
          aria-live="polite"
          className={
            changes
              ? "flex flex-col gap-1.5 rounded-[12px] border border-dashed border-[#7A4E00] bg-[#FFF8E6] p-4 text-sm"
              : "flex flex-col gap-1.5 rounded-[12px] border border-dashed border-[#C9C6BF] bg-[#FBFAF8] p-4 text-sm text-[#5E626B]"
          }
        >
          {hasErrors ? (
            <b className="text-[#B42318]">Fix the values marked in red first.</b>
          ) : changes === 0 ? (
            <span>Nothing changed yet. Pick a plan or edit a value.</span>
          ) : (
            <>
              <b>
                {changes} {changes === 1 ? "change" : "changes"} will be sent for approval
              </b>
              <span>
                {[
                  planChanged
                    ? `Plan ${planName(currentPlan, from?.name)} to ${planName(planId, to?.name)}`
                    : null,
                  ...changed.map(
                    (k) => `${label(k)} ${show(k, now[k])} to ${show(k, values[k])}`,
                  ),
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              {planChanged && from && to && from.monthly_usd !== to.monthly_usd && (
                <span>
                  The list price moves from{" "}
                  {from.monthly_usd === null
                    ? "custom"
                    : `${usd(from.monthly_usd)} a month`}{" "}
                  to{" "}
                  {to.monthly_usd === null ? "custom" : `${usd(to.monthly_usd)} a month`}.
                  Billing isn&apos;t changed here.
                </span>
              )}
            </>
          )}
        </div>
        <ReasonField
          value={reason}
          onChange={setReason}
          placeholder="For example: customer asked to upgrade on ticket 4821"
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E6E3DD] pt-4">
        <p className="text-[13px] text-[#5E626B]">
          A second staff member approves it, then you confirm with your authenticator
          code.
        </p>
        <span className="flex gap-2.5">
          <button
            type="button"
            className={buttonClass()}
            disabled={pending || (changes === 0 && !hasErrors && reason === "")}
            onClick={discard}
          >
            Discard
          </button>
          <button
            type="button"
            className={buttonClass("primary")}
            disabled={!ready || pending}
            title={
              changes === 0
                ? "Change a value first"
                : reason.trim().length < 5
                  ? "Give a reason first"
                  : undefined
            }
            onClick={() =>
              start(async () => {
                const result = await requestWorkspaceChangeAction({
                  action: "workspace.plan",
                  workspaceId,
                  planId,
                  limits: values,
                  reason: reason.trim(),
                });
                if (result.ok) {
                  setReason("");
                  refreshThen(
                    "Sent for approval. Someone else approves it on Approvals.",
                  );
                } else showStaffError(result);
              })
            }
          >
            {pending ? "Sending…" : "Send for approval"}
          </button>
        </span>
      </div>
    </Card>
  );
}
