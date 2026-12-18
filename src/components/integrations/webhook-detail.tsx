"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Copy,
  Eye,
  KeyRound,
  Plus,
  RotateCw,
  Send,
  Trash2,
} from "lucide-react";
import type { WebhookEndpoint } from "@/domains/webhooks/queries";
import type {
  DeliveryFilter,
  DeliveryLog,
  DeliveryLogRow,
  DeliveryRange,
} from "@/domains/webhooks/log";
import {
  redeliverAction,
  revealWebhookSecretAction,
  rotateWebhookSecretAction,
  saveCustomHeadersAction,
  sendTestDeliveryAction,
  setWebhookEnabledAction,
} from "@/app/(form)/forms/[id]/(sections)/integrations/actions";
import { WebhookEventsEditor } from "./webhook-events-editor";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { LocalTime } from "@/components/local-time";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "@/lib/toast";
import { cn } from "cn";

export type WebhookHealth = "healthy" | "failing" | "paused" | "off" | "new";

const FILTER_LABEL: Record<DeliveryFilter, string> = {
  all: "All",
  failed: "Failed",
  retrying: "Retrying",
  tests: "Tests",
};

const RANGE_LABEL: Record<DeliveryRange, string> = {
  "24h": "Last 24 hours",
  "7d": "Last 7 days",
  "15d": "Last 15 days",
};

const EVENT_LABEL: Record<string, string> = {
  "response.completed": "Completed",
  "response.partial_saved": "Answers saved",
  "response.abandoned": "Abandoned",
  "response.resumed": "Resumed",
  "response.deleted": "Response deleted",
  "response.restored": "Response restored",
  "option.full": "Option full",
  "response.updated": "Edited",
  "approval.decided": "Approval",
  "response.enriched": "Company details",
  "form.deleted": "Form deleted",
  "form.restored": "Form restored",
};

/** The outcome in words, never colour alone ("Failed · retried 3 times"). */
export function outcomeText(row: DeliveryLogRow): {
  text: string;
  tone: "ok" | "err" | "wait";
} {
  const retries = Math.max(0, row.attemptCount - 1);
  const retried = retries ? ` · retried ${retries} time${retries === 1 ? "" : "s"}` : "";
  if (row.status === "succeeded") return { text: `Delivered${retried}`, tone: "ok" };
  if (row.status === "exhausted") return { text: `Failed${retried}`, tone: "err" };
  if (row.status === "failed") {
    return {
      text: `Retrying · attempt ${row.attemptCount + 1} of ${row.maxAttempts}`,
      tone: "wait",
    };
  }
  return { text: "Waiting to send", tone: "wait" };
}

/**
 * One webhook's page (other screens §4): header with health and Send
 * test, the delivery log with filters and expandable rows, the payload,
 * and on the right its events, custom headers, retry rules and signing
 * secret.
 */
export function WebhookDetail({
  formId,
  endpoint,
  health,
  log,
  query,
  baseHref,
  headers,
  retryRules,
  samplePayload,
  keepsUnfinished,
  unfinishedOnPlan,
  unfinishedPlan,
  canManage,
}: {
  formId: string;
  endpoint: WebhookEndpoint;
  health: WebhookHealth;
  log: DeliveryLog;
  query: {
    filter: DeliveryFilter;
    range: DeliveryRange;
    q: string;
    before: string | null;
  };
  /** This webhook's page, without the log's own parameters. */
  baseHref: string;
  headers: { name: string; masked: string }[];
  retryRules: string;
  samplePayload: string;
  keepsUnfinished: boolean;
  unfinishedOnPlan: boolean;
  unfinishedPlan: string;
  canManage: boolean;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<"deliveries" | "payload">("deliveries");
  const [enabled, setEnabled] = useState(endpoint.enabled);
  const [testing, startTest] = useTransition();
  const [, startToggle] = useTransition();
  const name = endpoint.name || hostOf(endpoint.url);

  const href = (change: Partial<typeof query>) => {
    const next = { ...query, before: null, ...change };
    const p = new URLSearchParams();
    if (next.filter !== "all") p.set("filter", next.filter);
    if (next.range !== "15d") p.set("range", next.range);
    if (next.q) p.set("q", next.q);
    if (next.before) p.set("before", next.before);
    const s = p.toString();
    return s ? `${baseHref}&${s}` : baseHref;
  };

  const sendTest = () =>
    startTest(async () => {
      const result = await sendTestDeliveryAction(endpoint.id);
      if (result.ok) toast.success("Test delivered.");
      else
        toast.error("The test didn't go through.", {
          description: result.error ?? "No answer from your endpoint.",
        });
      router.refresh();
    });

  const toggle = (value: boolean) => {
    setEnabled(value);
    startToggle(async () => {
      try {
        await setWebhookEnabledAction(formId, endpoint.id, value);
        router.refresh();
      } catch {
        setEnabled(!value);
        toast.error("Couldn't update the webhook.", { description: "Try again." });
      }
    });
  };

  const badge =
    !enabled && health === "paused"
      ? {
          text: `Paused · ${endpoint.consecutiveFailures || 20} failures`,
          cls: "bg-[var(--alert-error-bg)] text-destructive border-[var(--alert-error-border)]",
        }
      : !enabled
        ? { text: "Off", cls: "bg-muted text-muted-foreground border-border" }
        : health === "failing"
          ? {
              text: "Failing",
              cls: "bg-[var(--alert-error-bg)] text-destructive border-[var(--alert-error-border)]",
            }
          : health === "new"
            ? {
                text: "No deliveries yet",
                cls: "bg-muted text-muted-foreground border-border",
              }
            : {
                text: "Healthy",
                cls: "bg-[var(--chip-live-bg)] text-[var(--chip-live-fg)] border-[var(--chip-live-fg)]/30",
              };

  return (
    <div className="flex flex-col gap-5">
      <Link
        href={`/forms/${formId}/integrations?section=webhooks`}
        className="text-muted-foreground hover:text-foreground inline-flex items-center gap-1.5 self-start text-[13px] font-semibold"
      >
        <ArrowLeft className="size-3.5" />
        All webhooks
      </Link>

      <header className="border-ink bg-card shadow-card flex flex-wrap items-center gap-3 rounded-lg border px-4 py-3.5">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            {endpoint.kind === "n8n" && (
              <span className="rounded-full bg-[#ffe9e3] px-2 py-0.5 text-[11.5px] font-bold text-[#a2361b]">
                n8n
              </span>
            )}
            <h2 className="font-heading truncate text-xl font-bold">{name}</h2>
            <span
              className={cn(
                "rounded-full border px-2 py-0.5 text-[11.5px] font-bold",
                badge.cls,
              )}
            >
              {badge.text}
            </span>
          </div>
          <div className="flex min-w-0 items-center gap-1.5">
            <code
              className="text-muted-foreground truncate font-mono text-[13px]"
              title={endpoint.url}
            >
              {endpoint.url}
            </code>
            <CopyButton text={endpoint.url} label="Copy URL" />
          </div>
        </div>
        <label className="text-muted-foreground flex items-center gap-2 text-[13px] font-semibold">
          {enabled ? "On" : "Off"}
          <Switch
            checked={enabled}
            disabled={!canManage}
            onCheckedChange={toggle}
            aria-label="Send deliveries to this webhook"
          />
        </label>
        <Button
          variant="outline"
          size="sm"
          className="font-semibold"
          disabled={!canManage || testing || !enabled}
          onClick={sendTest}
        >
          {testing ? <ButtonSpinner /> : <Send />}
          Send test
        </Button>
      </header>

      {!enabled && health === "paused" && endpoint.pausedAt && (
        <p
          role="alert"
          className="rounded-sm border border-[var(--alert-error-border)] bg-[var(--alert-error-bg)] px-3 py-2.5 text-[13.5px]"
        >
          <b>
            Paused <LocalTime variant="day" iso={endpoint.pausedAt} />
          </b>{" "}
          after 20 failed attempts in a row. Responses are still saved. Fix your endpoint,
          then turn the webhook back on; new responses are sent from then, and you can
          redeliver the failed ones below.
        </p>
      )}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
        <div className="flex min-w-0 flex-col gap-3">
          <div
            role="tablist"
            aria-label="Webhook"
            className="border-border flex gap-1 border-b"
          >
            {(
              [
                ["deliveries", "Deliveries"],
                ["payload", "Payload"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                id={`wh-tab-${key}`}
                aria-controls={`wh-panel-${key}`}
                aria-selected={tab === key}
                onClick={() => setTab(key)}
                className={cn(
                  "-mb-px border-b-2 px-3 py-2 text-sm font-semibold",
                  tab === key
                    ? "border-ink text-foreground"
                    : "text-muted-foreground border-transparent",
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === "deliveries" ? (
            <section
              role="tabpanel"
              id="wh-panel-deliveries"
              aria-labelledby="wh-tab-deliveries"
              className="flex flex-col gap-3"
            >
              <nav aria-label="Show" className="flex flex-wrap gap-1.5">
                {(Object.keys(FILTER_LABEL) as DeliveryFilter[]).map((f) => (
                  <Link
                    key={f}
                    href={href({ filter: f })}
                    aria-current={query.filter === f ? "page" : undefined}
                    className={cn(
                      "rounded-full border px-3 py-1 text-[13px] font-semibold",
                      query.filter === f
                        ? "border-sumi bg-sumi text-background"
                        : "border-border hover:border-ink",
                    )}
                  >
                    {FILTER_LABEL[f]} · {log.counts[f]}
                  </Link>
                ))}
              </nav>
              <form
                className="flex flex-wrap items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const data = new FormData(e.currentTarget);
                  router.push(
                    href({
                      q: String(data.get("q") ?? "").trim(),
                      range: String(data.get("range")) as DeliveryRange,
                    }),
                  );
                }}
              >
                <Input
                  name="q"
                  defaultValue={query.q}
                  placeholder="Search by name or response ID"
                  aria-label="Search deliveries by name or response ID"
                  className="h-9 min-w-0 flex-1 basis-[200px] text-[13.5px]"
                />
                <select
                  name="range"
                  defaultValue={query.range}
                  aria-label="Date range"
                  className="border-input bg-background h-9 rounded-md border px-2 text-[13.5px]"
                  onChange={(e) => e.currentTarget.form?.requestSubmit()}
                >
                  {(Object.keys(RANGE_LABEL) as DeliveryRange[]).map((r) => (
                    <option key={r} value={r}>
                      {RANGE_LABEL[r]}
                    </option>
                  ))}
                </select>
                <Button type="submit" variant="outline" size="sm" className="h-9">
                  Search
                </Button>
                {query.q && (
                  <Link
                    href={href({ q: "" })}
                    className="text-[13px] font-semibold underline"
                  >
                    Clear
                  </Link>
                )}
              </form>

              <div className="border-ink bg-card overflow-hidden rounded-lg border">
                {log.rows.length === 0 ? (
                  <p className="text-muted-foreground px-3.5 py-6 text-[13.5px]">
                    {query.q || query.filter !== "all"
                      ? "No deliveries match."
                      : "No deliveries yet. The next response this webhook is sent shows up here, or use Send test."}
                  </p>
                ) : (
                  <ul>
                    {log.rows.map((row) => (
                      <DeliveryLine
                        key={row.id}
                        row={row}
                        formId={formId}
                        url={endpoint.url}
                        headers={headers}
                        canManage={canManage}
                      />
                    ))}
                  </ul>
                )}
              </div>
              <div className="flex items-center gap-3 text-[13px]">
                {log.olderThan && (
                  <Button asChild variant="outline" size="sm">
                    <Link
                      href={href({
                        before: log.olderThan,
                        q: query.q,
                        filter: query.filter,
                        range: query.range,
                      })}
                    >
                      Load older
                    </Link>
                  </Button>
                )}
                {query.before && (
                  <Link href={href({})} className="font-semibold underline">
                    Back to newest
                  </Link>
                )}
                <span className="text-muted-foreground ml-auto">
                  Deliveries are kept for 15 days.
                </span>
              </div>
            </section>
          ) : (
            <section
              role="tabpanel"
              id="wh-panel-payload"
              aria-labelledby="wh-tab-payload"
              className="flex flex-col gap-3 text-[13.5px]"
            >
              <p className="text-muted-foreground max-w-[640px] leading-[1.55]">
                Each delivery is a POST with this JSON body. Answers are keyed by question
                ID, which doesn&apos;t change when you reorder or rename questions. Check
                the <span className="font-mono">X-Haikuform-Signature</span> header: an
                HMAC-SHA256 of the timestamp, a dot and the body, with your signing
                secret. Use <span className="font-mono">eventId</span> to skip a delivery
                you&apos;ve already handled; a redelivery keeps it.
              </p>
              <CodeBlock text={samplePayload} label="Copy example" />
            </section>
          )}
        </div>

        <aside className="flex flex-col gap-4">
          <div className="border-ink bg-card overflow-hidden rounded-lg border">
            <WebhookEventsEditor
              formId={formId}
              endpointId={endpoint.id}
              events={endpoint.events}
              abandonAfterMinutes={endpoint.abandonAfterMinutes}
              keepsUnfinished={keepsUnfinished}
              unfinishedOnPlan={unfinishedOnPlan}
              unfinishedPlan={unfinishedPlan}
              onSaved={() => router.refresh()}
            />
          </div>
          <HeadersEditor
            formId={formId}
            endpointId={endpoint.id}
            initial={headers}
            canManage={canManage}
          />
          <section className="border-ink bg-card flex flex-col gap-1.5 rounded-lg border px-3.5 py-3">
            <h3 className="text-[13.5px] font-bold">Retries</h3>
            <p className="text-muted-foreground text-[13px] leading-[1.5]">
              {retryRules}
            </p>
          </section>
          <SecretCard formId={formId} endpointId={endpoint.id} canManage={canManage} />
        </aside>
      </div>
    </div>
  );
}

function DeliveryLine({
  row,
  formId,
  url,
  headers,
  canManage,
}: {
  row: DeliveryLogRow;
  formId: string;
  url: string;
  headers: { name: string; masked: string }[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [sending, start] = useTransition();
  const outcome = outcomeText(row);
  const detailId = `delivery-${row.id}`;

  const redeliver = () =>
    start(async () => {
      const result = await redeliverAction(formId, row.id);
      if (result.ok) {
        toast.success("Sent again.", { description: "It's at the top of the list." });
        router.refresh();
      } else toast.error(result.message);
    });

  return (
    <li className="border-border border-b last:border-b-0">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={detailId}
        onClick={() => setOpen((o) => !o)}
        className="hover:bg-accent fc-focus flex w-full items-start gap-3 px-3.5 py-2.5 text-left text-[13.5px]"
      >
        <span
          aria-hidden
          className={cn(
            "mt-1.5 size-2 shrink-0 rounded-full",
            outcome.tone === "ok" && "bg-[var(--chip-live-fg)]",
            outcome.tone === "err" && "bg-destructive",
            outcome.tone === "wait" && "bg-primary",
          )}
        />
        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
            <b
              className={cn(
                "font-semibold",
                outcome.tone === "err" && "text-destructive",
              )}
            >
              {outcome.text}
            </b>
            <span className="text-muted-foreground">
              {row.isTest ? "Test" : (EVENT_LABEL[row.eventType] ?? row.eventType)}
              {row.redeliveryOf ? " · redelivery" : ""}
            </span>
          </span>
          <span className="text-muted-foreground flex min-w-0 flex-wrap gap-x-2 text-[12.5px]">
            <span className="text-foreground max-w-full truncate">
              {row.isTest
                ? "Example answers"
                : (row.respondent ??
                  (row.responseId ? `Response ${row.responseId.slice(0, 8)}` : "—"))}
            </span>
            <span>·</span>
            <span className="font-mono">
              {row.statusCode ? `HTTP ${row.statusCode}` : "No answer"}
            </span>
            {row.durationMs != null && (
              <>
                <span>·</span>
                <span>{row.durationMs} ms</span>
              </>
            )}
          </span>
        </span>
        <span className="text-muted-foreground shrink-0 text-[12.5px]">
          <LocalTime iso={row.createdAt} variant="day" />
        </span>
        <ChevronDown
          aria-hidden
          className={cn(
            "mt-0.5 size-4 shrink-0 transition-transform",
            open && "rotate-180",
          )}
        />
      </button>
      {open && (
        <div
          id={detailId}
          className="bg-background border-border grid gap-4 border-t px-3.5 py-3.5 text-[13px] 2xl:grid-cols-2"
        >
          <div className="flex min-w-0 flex-col gap-2">
            <h4 className="text-[12px] font-bold tracking-[0.06em] uppercase">Request</h4>
            <p className="font-mono text-[12.5px] wrap-anywhere">POST {url}</p>
            <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3 gap-y-0.5 font-mono text-[12px]">
              {[
                ["Content-Type", "application/json"],
                ["X-Haikuform-Event", row.eventType],
                ["X-Haikuform-Delivery", row.id],
                ["X-Haikuform-Timestamp", "time of sending"],
                ["X-Haikuform-Signature", "••••••  (signed with your secret)"],
                ...headers.map((h) => [h.name, h.masked]),
              ].map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-muted-foreground">{k}</dt>
                  <dd className="truncate">{v}</dd>
                </div>
              ))}
            </dl>
            <CodeBlock text={row.body} label="Copy body" compact />
          </div>
          <div className="flex min-w-0 flex-col gap-2">
            <h4 className="text-[12px] font-bold tracking-[0.06em] uppercase">
              Response
            </h4>
            <dl className="grid grid-cols-[max-content_minmax(0,1fr)] gap-x-3 gap-y-1">
              <dt className="text-muted-foreground">Code</dt>
              <dd>{row.statusCode ?? "No answer"}</dd>
              <dt className="text-muted-foreground">Time taken</dt>
              <dd>{row.durationMs != null ? `${row.durationMs} ms` : "—"}</dd>
              <dt className="text-muted-foreground">Attempts</dt>
              <dd>
                {row.attemptCount} of {row.isTest ? 1 : row.maxAttempts}
              </dd>
              {row.nextAttemptAt && (
                <>
                  <dt className="text-muted-foreground">Next retry</dt>
                  <dd>
                    <LocalTime iso={row.nextAttemptAt} variant="day" />
                  </dd>
                </>
              )}
              {row.lastError && row.status !== "succeeded" && (
                <>
                  <dt className="text-muted-foreground">Error</dt>
                  <dd className="text-destructive break-words">{row.lastError}</dd>
                </>
              )}
            </dl>
            <p className="text-muted-foreground text-[12px]">
              Haikuform doesn&apos;t read or keep what your endpoint sends back, so a
              webhook can&apos;t be used to fetch pages.
            </p>
            <div className="mt-auto flex flex-wrap gap-2 pt-1">
              {canManage && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={sending}
                  onClick={redeliver}
                >
                  {sending ? <ButtonSpinner /> : <RotateCw />}
                  Redeliver now
                </Button>
              )}
              {row.responseId && (
                <Button asChild size="sm" variant="ghost">
                  <Link href={`/forms/${formId}/responses/${row.responseId}`}>
                    Open response
                  </Link>
                </Button>
              )}
            </div>
          </div>
        </div>
      )}
    </li>
  );
}

type HeaderRow = { key: string; name: string; value: string | null; keep?: string };

/** Key/value rows; saved values come back masked and stay as they are
 * unless replaced. */
function HeadersEditor({
  formId,
  endpointId,
  initial,
  canManage,
}: {
  formId: string;
  endpointId: string;
  initial: { name: string; masked: string }[];
  canManage: boolean;
}) {
  const fromSaved = (list: { name: string; masked: string }[]): HeaderRow[] =>
    list.map((h, i) => ({
      key: `s${i}-${h.name}`,
      name: h.name,
      value: null,
      keep: h.name,
    }));
  const [saved, setSaved] = useState(initial);
  const [rows, setRows] = useState<HeaderRow[]>(() => fromSaved(initial));
  const [pending, start] = useTransition();
  const changed =
    rows.length !== saved.length ||
    rows.some((r, i) => r.value !== null || r.name !== saved[i]?.name);

  const update = (key: string, change: Partial<HeaderRow>) =>
    setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...change } : r)));

  const save = () =>
    start(async () => {
      const result = await saveCustomHeadersAction(
        formId,
        endpointId,
        rows.map(({ name, value, keep }) => ({ name, value, keep })),
      );
      if (!result.ok) return void toast.error(result.message);
      setSaved(result.headers);
      setRows(fromSaved(result.headers));
      toast.success("Headers saved.");
    });

  return (
    <section className="border-ink bg-card flex flex-col gap-2 rounded-lg border px-3.5 py-3">
      <h3 className="text-[13.5px] font-bold">Custom headers</h3>
      <p className="text-muted-foreground text-[12.5px]">
        Sent with every delivery, such as an API key your service asks for. Values are
        hidden once saved.
      </p>
      {rows.map((row) => {
        const mask = saved.find((h) => h.name === row.keep)?.masked;
        return (
          <div key={row.key} className="flex items-center gap-1.5">
            <Input
              aria-label="Header name"
              placeholder="Name"
              value={row.name}
              disabled={!canManage}
              onChange={(e) => update(row.key, { name: e.target.value })}
              className="h-8 w-[42%] font-mono text-[12.5px]"
            />
            <Input
              aria-label={`Value of ${row.name || "header"}`}
              placeholder={row.value === null && mask ? mask : "Value"}
              value={row.value ?? ""}
              disabled={!canManage}
              onChange={(e) => update(row.key, { value: e.target.value })}
              className="h-8 min-w-0 flex-1 font-mono text-[12.5px]"
            />
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={`Remove ${row.name || "header"}`}
              disabled={!canManage}
              onClick={() => setRows((rs) => rs.filter((r) => r.key !== row.key))}
            >
              <Trash2 />
            </Button>
          </div>
        );
      })}
      <div className="flex items-center gap-2">
        <Button
          variant="ghost"
          size="sm"
          disabled={!canManage || rows.length >= 10}
          onClick={() =>
            setRows((rs) => [...rs, { key: `n${Date.now()}`, name: "", value: "" }])
          }
        >
          <Plus />
          Add header
        </Button>
        {changed && (
          <Button size="sm" className="ml-auto" disabled={pending} onClick={save}>
            {pending && <ButtonSpinner />}
            Save headers
          </Button>
        )}
      </div>
    </section>
  );
}

/** Reveal (recorded in the audit log) and rotate with a confirm. */
function SecretCard({
  formId,
  endpointId,
  canManage,
}: {
  formId: string;
  endpointId: string;
  canManage: boolean;
}) {
  const [secret, setSecret] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [pending, start] = useTransition();

  const reveal = () =>
    start(async () => {
      const result = await revealWebhookSecretAction(formId, endpointId);
      if (result.ok) setSecret(result.secret);
      else toast.error(result.message);
    });
  const rotate = () =>
    start(async () => {
      setConfirm(false);
      const result = await rotateWebhookSecretAction(formId, endpointId);
      if (!result.ok)
        return void toast.error("Couldn't make a new secret.", {
          description: result.message,
        });
      setSecret(result.signingSecret);
      toast.success("New signing secret made.", {
        description: "The old one has stopped working. Update your receiver.",
      });
    });

  return (
    <section className="border-ink bg-card flex flex-col gap-2 rounded-lg border px-3.5 py-3">
      <h3 className="text-[13.5px] font-bold">Signing secret</h3>
      {secret ? (
        <div className="flex items-center gap-1.5">
          <code className="bg-muted min-w-0 flex-1 truncate rounded px-2 py-1 font-mono text-[12px]">
            {secret}
          </code>
          <CopyButton text={secret} label="Copy secret" />
        </div>
      ) : (
        <code className="bg-muted rounded px-2 py-1 font-mono text-[12px]">
          whsec_••••••••••••
        </code>
      )}
      <div className="flex flex-wrap gap-2">
        {!secret && (
          <Button
            size="sm"
            variant="outline"
            disabled={!canManage || pending}
            onClick={reveal}
          >
            <Eye />
            Reveal
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          disabled={!canManage || pending}
          onClick={() => setConfirm(true)}
        >
          <RotateCw />
          Rotate
        </Button>
      </div>
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogMedia>
              <KeyRound />
            </AlertDialogMedia>
            <AlertDialogTitle>Make a new signing secret?</AlertDialogTitle>
            <AlertDialogDescription>
              The current secret stops working straight away, so update your receiver with
              the new one. Do this if the old one may have leaked.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={rotate}>Make a new secret</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="ghost"
      size="icon-xs"
      aria-label={copied ? "Copied" : label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          toast.error("Couldn't copy.");
        }
      }}
    >
      {copied ? <Check /> : <Copy />}
    </Button>
  );
}

function CodeBlock({
  text,
  label,
  compact,
}: {
  text: string;
  label: string;
  compact?: boolean;
}) {
  return (
    <div className="relative">
      <pre
        className={cn(
          "bg-sumi text-background overflow-auto rounded-md p-3 font-mono text-[12px] leading-[1.5]",
          compact ? "max-h-[260px]" : "max-h-[520px]",
        )}
      >
        {text}
      </pre>
      <div className="[&_button]:text-background absolute top-1.5 right-1.5 [&_button:hover]:bg-white/10">
        <CopyButton text={text} label={label} />
      </div>
    </div>
  );
}

function hostOf(url: string) {
  try {
    return new URL(url).host;
  } catch {
    return url;
  }
}
