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
import { cn } from "cn";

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
  onTrial,
  paying,
}: {
  workspaceId: string;
  plans: PlanOption[];
  currentPlan: string;
  /** The workspace's values now: its plan plus its overrides. */
  now: Values;
  /** On a trial of its current plan now (it can be extended). */
  onTrial: boolean;
  /** Has a live subscription: no trials for paying customers. */
  paying: boolean;
}) {
  const refreshThen = useRefreshThenToast();
  const [pending, start] = useTransition();
  const [planId, setPlanId] = useState(currentPlan);
  const [draft, setDraft] = useState<Draft>(() => draftFrom(now, ENTITLEMENT_KEYS));
  const [reason, setReason] = useState("");
  const [asTrial, setAsTrial] = useState(false);
  const [days, setDays] = useState("14");
  const { values, errors } = useMemo(() => readDraft(draft), [draft]);
  const changed = useMemo(
    () => (Object.keys(errors).length ? [] : changedKeys(now, values)),
    [now, values, errors],
  );
  const from = plans.find((p) => p.id === currentPlan);
  const to = plans.find((p) => p.id === planId);
  const planChanged = planId !== currentPlan;
  // A trial: a paid plan for 1 to 30 days, then back to the plan before
  // (staff-granted only). Extending one keeps the same plan.
  const canTrial = !paying && planId !== "free" && (planChanged || onTrial);
  const trial = asTrial && canTrial;
  const trialDays = /^[0-9]{1,2}$/.test(days) ? Number(days) : NaN;
  const daysBad = trial && !(trialDays >= 1 && trialDays <= 30);
  const changes = changed.length + (planChanged || trial ? 1 : 0);
  const hasErrors = Object.keys(errors).length > 0 || daysBad;
  const pinned = changes > 0 || hasErrors || reason !== "";
  // Custom limits this customer has (off their plan's own values) that
  // the change would drop: listed, old and new, and confirmed first
  // (decided D-12).
  const customLost = from
    ? changed.filter((k) => now[k] !== from.entitlements[k] && values[k] !== now[k])
    : [];
  const [lossAccepted, setLossAccepted] = useState(false);
  const featureChanges = changed.filter(
    (k) => ENTITLEMENTS[k]!.kind === "feature",
  ).length;
  const ready =
    changes > 0 &&
    !hasErrors &&
    reason.trim().length >= 5 &&
    (customLost.length === 0 || lossAccepted);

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
    setAsTrial(false);
    setDays("14");
    setLossAccepted(false);
  }

  return (
    <Card
      as="section"
      aria-labelledby="change-plan"
      className="flex flex-col gap-5 p-5 max-[820px]:mb-24"
    >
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
        <label className="flex flex-col gap-1.5 max-[820px]:w-full">
          <span className={labelClass}>New plan</span>
          <select
            value={planId}
            onChange={(e) => pickPlan(e.target.value)}
            className={`${inputClass} w-auto min-w-[240px] max-[820px]:w-full max-[820px]:min-w-0 max-[820px]:text-base`}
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

      <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[12px] border border-[#E6E3DD] px-4 py-3 text-sm">
        <legend className="sr-only">Trial</legend>
        <label className="flex min-h-11 items-center gap-2.5 font-medium">
          <input
            type="checkbox"
            className="size-4 accent-[#17181C]"
            checked={trial}
            disabled={!canTrial}
            onChange={(e) => setAsTrial(e.target.checked)}
          />
          {onTrial && !planChanged ? "Extend the trial" : "Make it a trial"}
        </label>
        <label className="flex items-center gap-2">
          <span>for</span>
          <input
            type="text"
            inputMode="numeric"
            aria-label="Trial length in days (1 to 30)"
            aria-invalid={daysBad || undefined}
            disabled={!trial}
            value={days}
            onChange={(e) => setDays(e.target.value.trim())}
            className={cn(inputClass, "w-20 text-center")}
          />
          <span className="whitespace-nowrap">days (1 to 30)</span>
        </label>
        <span className="basis-full text-[13px] text-[#5E626B]">
          {paying
            ? "They pay for a subscription, so they can't be put on a trial."
            : planId === "free"
              ? "Pick a paid plan to offer it as a trial."
              : !canTrial
                ? "Pick a different plan to offer it as a trial."
                : onTrial && !planChanged
                  ? "The trial restarts from today; it still goes back to the plan they had before."
                  : `When it ends, they go back to ${planName(currentPlan, from?.name)} with today's limits, unless they've started paying.`}
        </span>
      </fieldset>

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
          {daysBad ? (
            <b className="text-[#B42318]">A trial lasts 1 to 30 days.</b>
          ) : hasErrors ? (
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
                  trial
                    ? `${planName(planId, to?.name)} trial for ${trialDays} ${trialDays === 1 ? "day" : "days"}`
                    : planChanged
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
        {customLost.length > 0 && (
          <div
            role="alert"
            className="flex flex-col gap-2 rounded-[10px] border border-[#F1C9A5] bg-[#FFF6ED] px-4 py-3 text-sm"
          >
            <b>
              This resets {customLost.length} custom{" "}
              {customLost.length === 1 ? "limit" : "limits"} set for this customer
            </b>
            <ul className="list-disc pl-5">
              {customLost.map((k) => (
                <li key={k}>
                  {label(k)}: {show(k, now[k])} now, {show(k, values[k])} after
                </li>
              ))}
            </ul>
            <label className="flex items-center gap-2 font-semibold">
              <input
                type="checkbox"
                checked={lossAccepted}
                onChange={(e) => setLossAccepted(e.target.checked)}
              />
              I understand these custom limits will be lost
            </label>
          </div>
        )}
        <ReasonField
          value={reason}
          onChange={setReason}
          placeholder="For example: customer asked to upgrade on ticket 4821"
        />
      </div>

      {/* On a phone this bar is pinned above the tab bar (P1-10), but only
          once there's something to send, and as one row of buttons: two
          stacked bars took about 100px of the screen (QA AD24-14). */}
      <div
        className={cn(
          "flex flex-wrap items-center justify-between gap-3 border-t border-[#E6E3DD] pt-4",
          pinned &&
            "max-[820px]:fixed max-[820px]:inset-x-0 max-[820px]:bottom-[calc(57px+env(safe-area-inset-bottom))] max-[820px]:z-10 max-[820px]:bg-white max-[820px]:px-4 max-[820px]:py-2 max-[820px]:shadow-[0_-6px_16px_rgba(23,24,28,.08)]",
        )}
      >
        <p className={cn("text-[13px] text-[#5E626B]", pinned && "max-[820px]:sr-only")}>
          {/* One code: approving applies it (decided D-6; retest D-6). */}A second staff
          member approves it with their authenticator code, and it applies then.
        </p>
        <span className="flex gap-2.5 max-[820px]:w-full max-[820px]:[&>button]:flex-1">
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
                  ...(trial ? { trialDays } : {}),
                  reason: reason.trim(),
                });
                if (result.ok) {
                  setReason("");
                  setAsTrial(false);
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
