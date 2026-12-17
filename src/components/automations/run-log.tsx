"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { RotateCcw, X } from "lucide-react";
import {
  STEP_LABELS,
  TRIGGER_LABELS,
  type Definition,
  type TriggerKind,
} from "@/domains/automations/definition";
import { flatten, numbering } from "@/domains/automations/tree";
import type { RunDetail, RunLog } from "@/domains/automations/manage";
import { Button } from "@/components/ui/button";
import { LocalTime } from "@/components/local-time";
import { RunStatus, RUN_STATUS_LABEL } from "./run-status";
import { cn } from "cn";

/**
 * The run log (P3 spec 27, screen auto-02; auto-m1 on a phone): runs
 * newest first with response, status, steps done and how long they
 * took, filtered by status and date. A run opens its steps, each with
 * its result, tries and what was sent (field names and sizes only).
 */

const SELECT = "border-input bg-background fc-focus h-9 rounded-md border px-2 text-sm";

function took(start: string, end: string | null): string {
  if (!end) return "—";
  const ms = new Date(end).getTime() - new Date(start).getTime();
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)} s`;
  const min = Math.round(ms / 60_000);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h} h ${min % 60 ? `${min % 60} min` : ""}`.trim();
  const d = Math.floor(h / 24);
  return `${d} d${h % 24 ? ` ${h % 24} h` : ""}`;
}

function statusLine(run: RunLog["runs"][number]): string | null {
  if (run.status === "waiting") {
    return run.waitingOn === "approval"
      ? "Waiting for approval"
      : run.waitingOn === "signatures"
        ? "Waiting for signatures"
        : "Waiting";
  }
  return run.error;
}

export function RunLogView({
  formId,
  automationId,
  definition,
  log,
  detail,
  filter,
  runLimit,
  canAct,
}: {
  formId: string;
  automationId: string;
  definition: Definition;
  log: RunLog;
  detail: RunDetail | null;
  filter: { status: string | null; days: number };
  runLimit: number | null;
  canAct: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const base = `/forms/${formId}/automations/${automationId}`;
  const href = (patch: Record<string, string | number | null>) => {
    const q = new URLSearchParams({ tab: "log" });
    const next = { status: filter.status, days: filter.days, ...patch };
    if (next.status) q.set("status", String(next.status));
    if (next.days && next.days !== 7) q.set("days", String(next.days));
    if ("run" in patch && patch.run) q.set("run", String(patch.run));
    return `${base}?${q.toString()}`;
  };
  const failed = log.counts.failed ?? 0;
  const latestFailed = log.runs.find((r) => r.status === "failed");

  async function retry(body: object, key: string) {
    setBusy(key);
    setMessage(null);
    const res = await fetch(`/api/forms/${formId}/automations/${automationId}/retry`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await res.json().catch(() => ({}))) as {
      retried?: number;
      message?: string;
    };
    setBusy(null);
    setMessage(
      res.ok
        ? {
            ok: true,
            text:
              data.retried === 1
                ? "Retrying 1 run."
                : `Retrying ${data.retried ?? 0} runs.`,
          }
        : { ok: false, text: data.message ?? "That didn't work." },
    );
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4" data-testid="run-log">
      {failed > 0 && latestFailed && !filter.status && (
        <div
          className="border-destructive/30 bg-destructive/5 rounded-[10px] border p-3"
          data-testid="failed-alert"
        >
          <p className="text-destructive font-semibold">
            {latestFailed.error ?? "Runs failed"}
          </p>
          <p className="text-muted-foreground text-sm">
            {failed} run{failed === 1 ? "" : "s"} failed this month. Retrying starts at
            the failed step; steps that already ran aren&apos;t sent again.
          </p>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <p className="text-sm font-semibold" data-testid="run-count">
          {log.monthTotal.toLocaleString("en-IN")} {log.monthTotal === 1 ? "run" : "runs"}
          {runLimit !== null && ` of ${runLimit.toLocaleString("en-IN")}`} this month
        </p>
        <div className="text-muted-foreground flex flex-wrap gap-3 text-[13px]">
          {(["done", "waiting", "retrying", "failed", "over_limit"] as const)
            .filter((s) => log.counts[s])
            .map((s) => (
              <span key={s}>
                {log.counts[s]} {RUN_STATUS_LABEL[s].toLowerCase()}
              </span>
            ))}
        </div>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <select
            aria-label="Status"
            className={SELECT}
            value={filter.status ?? ""}
            onChange={(e) => router.push(href({ status: e.target.value || null }))}
          >
            <option value="">All statuses</option>
            {Object.entries(RUN_STATUS_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <select
            aria-label="Dates"
            className={SELECT}
            value={filter.days}
            onChange={(e) => router.push(href({ days: Number(e.target.value) }))}
          >
            <option value={1}>Last 24 hours</option>
            <option value={7}>Last 7 days</option>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
          </select>
          <Button
            type="button"
            variant="outline"
            disabled={!canAct || failed === 0 || busy !== null}
            onClick={() => retry({ all: true }, "all")}
          >
            <RotateCcw className="size-4" /> Retry all failed ({Math.min(failed, 200)})
          </Button>
        </div>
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

      <div className={cn("grid gap-4", detail && "xl:grid-cols-[minmax(0,1fr)_420px]")}>
        <div className="border-border overflow-hidden rounded-[10px] border">
          <div className="text-muted-foreground bg-accent/40 hidden grid-cols-[130px_minmax(0,1fr)_minmax(0,1.3fr)_70px_80px] gap-3 px-3 py-2 text-[12px] font-semibold md:grid">
            <span>Started</span>
            <span>Response</span>
            <span>Status</span>
            <span>Steps</span>
            <span>Took</span>
          </div>
          {log.runs.length === 0 ? (
            <p className="text-muted-foreground p-6 text-center text-sm">
              No runs match.
            </p>
          ) : (
            <ul className="divide-border divide-y">
              {log.runs.map((run) => (
                <li key={run.id}>
                  <Link
                    href={href({ run: run.id })}
                    scroll={false}
                    data-testid="run-row"
                    aria-current={detail?.id === run.id ? "true" : undefined}
                    className={cn(
                      "fc-focus hover:bg-accent/40 grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 px-3 py-2.5 text-sm md:grid-cols-[130px_minmax(0,1fr)_minmax(0,1.3fr)_70px_80px] md:items-center",
                      detail?.id === run.id && "bg-accent/60",
                    )}
                  >
                    <span className="text-muted-foreground order-3 text-[13px] md:order-none">
                      <LocalTime iso={run.createdAt} />
                    </span>
                    <span className="order-1 truncate font-medium md:order-none">
                      {run.respondent}
                      {run.responseNumber ? ` #${run.responseNumber}` : ""}
                    </span>
                    <span className="order-2 flex min-w-0 flex-col items-end gap-0.5 md:order-none md:items-start">
                      <RunStatus status={run.status} />
                      {statusLine(run) && (
                        <span className="text-muted-foreground max-w-full truncate text-[12px]">
                          {statusLine(run)}
                        </span>
                      )}
                    </span>
                    <span className="order-4 text-[13px] tabular-nums md:order-none">
                      {run.stepsDone} of {run.stepsTotal}
                    </span>
                    <span className="text-muted-foreground order-5 text-[13px] tabular-nums md:order-none">
                      {took(run.createdAt, run.endedAt)}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
        {detail && (
          <RunPanel
            detail={detail}
            definition={definition}
            closeHref={href({ run: null })}
            canAct={canAct}
            busy={busy}
            onRetry={(stepId) => retry({ runId: detail.id, stepId }, detail.id)}
            run={log.runs.find((r) => r.id === detail.id)}
          />
        )}
      </div>
    </div>
  );
}

function RunPanel({
  detail,
  definition,
  closeHref,
  canAct,
  busy,
  onRetry,
  run,
}: {
  detail: RunDetail;
  definition: Definition;
  closeHref: string;
  canAct: boolean;
  busy: string | null;
  onRetry: (stepId: string) => void;
  run?: RunLog["runs"][number];
}) {
  const numbers = numbering(definition.steps);
  const records = new Map(detail.steps.map((s) => [s.id, s]));
  const order = flatten(definition.steps).map((e) => e.step);
  const failedStep = detail.steps.find(
    (s) => s.status === "failed" && !s.skipped_failure,
  );
  const before = failedStep
    ? detail.steps
        .slice(0, detail.steps.indexOf(failedStep))
        .filter((s) => s.status === "done")
        .map((s) => numbers.get(s.id))
        .filter(Boolean)
    : [];
  return (
    <aside
      className="border-border bg-card h-fit rounded-[10px] border p-4"
      data-testid="run-detail"
    >
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-semibold">
            {run
              ? `${run.respondent}${run.responseNumber ? ` · #${run.responseNumber}` : ""}`
              : "Run"}
          </p>
          <p className="text-muted-foreground mt-0.5 text-[13px]">
            {TRIGGER_LABELS[detail.trigger as TriggerKind] ?? detail.trigger} ·{" "}
            <LocalTime iso={detail.createdAt} /> · version {detail.version}
          </p>
        </div>
        <RunStatus status={detail.status} />
        <Link
          href={closeHref}
          scroll={false}
          aria-label="Close"
          className="fc-focus rounded p-1"
        >
          <X className="size-4" />
        </Link>
      </div>
      <ol className="mt-3 flex flex-col gap-2">
        {order.map((step) => {
          const r = records.get(step.id);
          const n = numbers.get(step.id);
          const title = `${n ? `${n}. ` : ""}${STEP_LABELS[step.kind]}${step.kind === "if_else" && step.branches ? "" : ""}`;
          return (
            <li
              key={step.id}
              className={cn(
                "rounded-md border p-2.5 text-sm",
                r?.status === "failed"
                  ? "border-destructive/40 bg-destructive/5"
                  : "border-border",
              )}
              data-testid="run-step"
            >
              <p className="font-semibold">{title}</p>
              {!r ? (
                <p className="text-muted-foreground text-[13px]">Not run</p>
              ) : (
                <>
                  <p className="text-muted-foreground text-[13px]">
                    {r.status === "done"
                      ? `Done${r.detail ? ` · ${r.detail}` : ""}`
                      : r.status === "failed"
                        ? `Failed after ${r.attempts} ${r.attempts === 1 ? "try" : "tries"}${r.skipped_failure ? " · skipped, the run carried on" : ""}`
                        : r.status === "retrying"
                          ? `Retrying · try ${r.attempts + 1} of 7`
                          : r.status === "waiting"
                            ? (r.detail ?? "Waiting")
                            : r.status === "skipped"
                              ? (r.detail ?? "Skipped")
                              : (r.detail ?? r.status)}
                    {r.ended_at && r.started_at && r.status !== "waiting" && (
                      <> · {took(r.started_at, r.ended_at)}</>
                    )}
                  </p>
                  {r.error && (
                    <p className="text-destructive mt-1 text-[13px]">{r.error}</p>
                  )}
                  {r.input && (
                    <p className="text-muted-foreground mt-1 text-[12px]">{r.input}</p>
                  )}
                  {r.status === "failed" && !r.skipped_failure && canAct && (
                    <Button
                      type="button"
                      size="sm"
                      className="mt-2"
                      disabled={
                        busy !== null ||
                        (detail.status !== "failed" && detail.status !== "stopped")
                      }
                      onClick={() => onRetry(step.id)}
                    >
                      Retry from this step
                    </Button>
                  )}
                </>
              )}
            </li>
          );
        })}
      </ol>
      {failedStep && before.length > 0 && (
        <p className="text-muted-foreground mt-3 text-[13px]">
          Step{before.length === 1 ? "" : "s"} {before.join(" and ")} won&apos;t be sent
          again when you retry.
        </p>
      )}
      {detail.status === "stopped" && detail.error && (
        <p className="text-muted-foreground mt-3 text-[13px]">Stopped: {detail.error}</p>
      )}
    </aside>
  );
}
