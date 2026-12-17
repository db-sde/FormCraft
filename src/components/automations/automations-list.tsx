"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { PlanBadge } from "@/components/shared/plan-badge";
import { LocalTime } from "@/components/local-time";
import { TRIGGER_LABELS, triggerSummary } from "@/domains/automations/definition";
import type { AutomationSummary } from "@/domains/automations/manage";
import { RunStatus } from "./run-status";
import { cn } from "cn";

/**
 * Form → Integrations → Workflows → Automations (P3 spec 27): each
 * automation with its trigger, on/off, runs this month and last result.
 */
export function AutomationsList({
  formId,
  formTitle,
  automations,
  allowed,
  limit,
  runLimit,
  lockedPlan,
}: {
  formId: string;
  formTitle: string;
  automations: AutomationSummary[];
  allowed: boolean;
  limit: number | null;
  runLimit: number | null;
  lockedPlan: string | null;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const atLimit = limit !== null && automations.length >= limit;

  async function create() {
    setBusy("new");
    setMessage(null);
    const res = await fetch(`/api/forms/${formId}/automations`, { method: "POST" });
    const data = (await res.json().catch(() => ({}))) as {
      id?: string;
      message?: string;
    };
    setBusy(null);
    if (!res.ok || !data.id) {
      setMessage({ ok: false, text: data.message ?? "Couldn't add an automation." });
      return;
    }
    router.push(`/forms/${formId}/automations/${data.id}`);
  }

  async function toggle(a: AutomationSummary, on: boolean) {
    setBusy(a.id);
    setMessage(null);
    const res = await fetch(`/api/forms/${formId}/automations/${a.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: a.pausedReason && on ? "resume" : on ? "on" : "off",
      }),
    });
    const data = (await res.json().catch(() => ({}))) as {
      message?: string;
      problems?: string[];
    };
    setBusy(null);
    if (!res.ok) {
      setMessage({
        ok: false,
        text: [data.message ?? "That didn't work.", ...(data.problems ?? [])].join(" "),
      });
    }
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4" data-testid="automations-list">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted-foreground text-sm">
          {lockedPlan ? (
            <span className="inline-flex items-center gap-2">
              Automations are available on {lockedPlan} and up.{" "}
              <PlanBadge plan={lockedPlan} />
            </span>
          ) : (
            <>
              {automations.length} of {limit ?? "unlimited"} automations on this form
              {runLimit !== null && ` · ${runLimit.toLocaleString("en-IN")} runs a month`}
            </>
          )}
        </p>
        <Button
          type="button"
          onClick={create}
          disabled={!allowed || atLimit || busy === "new"}
        >
          <Plus className="size-4" /> New automation
        </Button>
      </div>
      {message && (
        <p
          role="status"
          className={cn(
            "text-sm",
            message.ok ? "text-muted-foreground" : "text-destructive",
          )}
        >
          {message.text}
        </p>
      )}
      {automations.length === 0 ? (
        <div className="border-border rounded-[10px] border border-dashed p-6 text-center">
          <p className="font-semibold">No automations yet</p>
          <p className="text-muted-foreground mt-1 text-sm">
            For example: email the respondent, update a Sheets row, add a HubSpot contact
            and make an offer letter, all after each response.
          </p>
        </div>
      ) : (
        <ul className="divide-border border-border divide-y rounded-[10px] border">
          {automations.map((a) => (
            <li
              key={a.id}
              className="flex flex-wrap items-center gap-x-4 gap-y-2 p-4"
              data-testid="automation-row"
            >
              <label className="flex items-center">
                <Switch
                  checked={a.enabled && !a.pausedReason}
                  disabled={!allowed || busy === a.id}
                  onCheckedChange={(on) => toggle(a, on)}
                  aria-label={`${a.name} is on`}
                />
              </label>
              <div className="min-w-0 flex-1">
                <Link
                  href={`/forms/${formId}/automations/${a.id}`}
                  className="fc-focus block truncate font-semibold hover:underline"
                >
                  {a.name}
                </Link>
                <p className="text-muted-foreground truncate text-[13px]">
                  {a.trigger
                    ? `${TRIGGER_LABELS[a.trigger.kind]} · ${triggerSummary(a.trigger, formTitle)}`
                    : "Trigger not set"}
                </p>
                {a.pausedReason && (
                  <p
                    className="text-destructive mt-1 text-[13px]"
                    data-testid="automation-paused"
                  >
                    {a.pausedReason}
                  </p>
                )}
              </div>
              <div className="text-muted-foreground text-[13px] tabular-nums">
                {a.runsThisMonth.toLocaleString("en-IN")}{" "}
                {a.runsThisMonth === 1 ? "run" : "runs"} this month
                {a.failedThisMonth > 0 && (
                  <Link
                    href={`/forms/${formId}/automations/${a.id}?tab=log&status=failed`}
                    className="text-destructive ml-1 font-semibold hover:underline"
                  >
                    · {a.failedThisMonth} failed
                  </Link>
                )}
              </div>
              <div className="flex items-center gap-2 text-[13px]">
                {a.last ? (
                  <>
                    <RunStatus status={a.last.status} />
                    <span className="text-muted-foreground">
                      <LocalTime iso={a.last.at} />
                    </span>
                  </>
                ) : (
                  <span className="text-muted-foreground">No runs yet</span>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
