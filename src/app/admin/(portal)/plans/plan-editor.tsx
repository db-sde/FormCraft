"use client";

import { useMemo, useState, useTransition } from "react";
import { showStaffError } from "../staff-error";
import { useRefreshThenToast } from "../use-refresh-then-toast";
import {
  ENTITLEMENT_KEYS,
  ENTITLEMENTS,
  changedKeys,
  label,
  show,
  type Values,
} from "@/lib/admin/entitlements";
import {
  LimitsTable,
  draftFrom,
  readDraft,
  type Draft,
} from "@/components/admin/limits-editor";
import { ReasonField } from "@/components/admin/confirm-dialog";
import { Card, buttonClass, inputClass, labelClass } from "@/components/admin/ui";
import { requestPlanChangeAction } from "../../actions";

type Plan = { id: string; name: string; entitlements: Values; workspaces: number };

const LIMITS = ENTITLEMENT_KEYS.filter((k) => ENTITLEMENTS[k]!.kind === "limit");
const FEATURES = ENTITLEMENT_KEYS.filter((k) => ENTITLEMENTS[k]!.kind === "feature");

/**
 * Change a plan (admin handoff §6 Plans): the same typed limit table as
 * the customer page, never JSON. It applies to every workspace on the
 * plan, so it goes to a second person for approval.
 */
export function PlanEditor({ plans }: { plans: Plan[] }) {
  const refreshThen = useRefreshThenToast();
  const [pending, start] = useTransition();
  const [planId, setPlanId] = useState(plans[0]?.id ?? "");
  const plan = plans.find((p) => p.id === planId);
  const now = useMemo(() => plan?.entitlements ?? {}, [plan]);
  const [draft, setDraft] = useState<Draft>(() => draftFrom(now, ENTITLEMENT_KEYS));
  const [reason, setReason] = useState("");
  const { values, errors } = useMemo(() => readDraft(draft), [draft]);
  const hasErrors = Object.keys(errors).length > 0;
  const changed = useMemo(
    () => (hasErrors ? [] : changedKeys(now, values)),
    [now, values, hasErrors],
  );
  const ready = changed.length > 0 && !hasErrors && reason.trim().length >= 5;

  function pick(id: string) {
    setPlanId(id);
    setDraft(
      draftFrom(plans.find((p) => p.id === id)?.entitlements ?? {}, ENTITLEMENT_KEYS),
    );
  }

  if (!plan) return null;
  return (
    <Card
      as="section"
      aria-labelledby="change-plan-limits"
      className="flex flex-col gap-5 p-5"
    >
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex flex-col gap-1">
          <h2 id="change-plan-limits" className="text-lg font-bold">
            Change a plan
          </h2>
          <p className="text-sm text-[#5E626B]">
            Applies to every workspace on the plan (
            {plan.workspaces.toLocaleString("en-US")} now). A second person approves it
            first.
          </p>
        </div>
        <label className="flex flex-col gap-1.5">
          <span className={labelClass}>Plan</span>
          <select
            value={planId}
            onChange={(e) => pick(e.target.value)}
            className={`${inputClass} w-auto min-w-[200px]`}
          >
            {plans.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <LimitsTable
        keys={LIMITS}
        now={now}
        nowLabel={`Now (${plan.name})`}
        draft={draft}
        errors={errors}
        onChange={(key, next) => setDraft((d) => ({ ...d, [key]: next }))}
        caption={`${plan.name} limits now and after the change`}
      />
      <details className="group rounded-[12px] border border-[#E6E3DD]">
        <summary className="hk-focus flex min-h-11 cursor-pointer items-center justify-between rounded-[12px] px-4 text-sm font-bold">
          <span>
            Features ({FEATURES.filter((k) => values[k] === true).length} of{" "}
            {FEATURES.length} on)
          </span>
          <span aria-hidden className="text-[#5E626B] group-open:rotate-180">
            ▾
          </span>
        </summary>
        <div className="p-3 pt-0">
          <LimitsTable
            keys={FEATURES}
            now={now}
            nowLabel={`Now (${plan.name})`}
            draft={draft}
            errors={errors}
            onChange={(key, next) => setDraft((d) => ({ ...d, [key]: next }))}
            caption={`${plan.name} features now and after the change`}
          />
        </div>
      </details>
      <div className="grid gap-4 md:grid-cols-2">
        <div
          role="status"
          aria-live="polite"
          className="flex flex-col gap-1.5 rounded-[12px] border border-dashed border-[#C9C6BF] bg-[#FBFAF8] p-4 text-sm"
        >
          {hasErrors ? (
            <b className="text-[#B42318]">Fix the values marked in red first.</b>
          ) : changed.length === 0 ? (
            <span className="text-[#5E626B]">Nothing changed yet.</span>
          ) : (
            <>
              <b>
                {changed.length} {changed.length === 1 ? "change" : "changes"} will be
                sent for approval
              </b>
              <span>
                {changed
                  .map((k) => `${label(k)} ${show(k, now[k])} to ${show(k, values[k])}`)
                  .join(" · ")}
              </span>
            </>
          )}
        </div>
        <ReasonField value={reason} onChange={setReason} />
      </div>
      <div className="flex flex-wrap justify-end gap-2.5 border-t border-[#E6E3DD] pt-4">
        <button
          type="button"
          className={buttonClass()}
          disabled={pending || (changed.length === 0 && !hasErrors && reason === "")}
          onClick={() => {
            setDraft(draftFrom(now, ENTITLEMENT_KEYS));
            setReason("");
          }}
        >
          Discard
        </button>
        <button
          type="button"
          className={buttonClass("primary")}
          disabled={!ready || pending}
          onClick={() =>
            start(async () => {
              const result = await requestPlanChangeAction({
                planId,
                entitlements: Object.fromEntries(changed.map((k) => [k, values[k]])),
                reason: reason.trim(),
              });
              if (result.ok) {
                setReason("");
                refreshThen("Sent for approval. Someone else approves it on Approvals.");
              } else showStaffError(result);
            })
          }
        >
          {pending ? "Sending…" : "Send for approval"}
        </button>
      </div>
    </Card>
  );
}
