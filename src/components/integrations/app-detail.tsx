"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ChevronLeft,
  CircleAlert,
  Monitor,
  RotateCw,
  Send,
  TriangleAlert,
} from "lucide-react";
import {
  connectWithKeyAction,
  disconnectAppAction,
  resumeLinkAction,
  retryDeliveriesAction,
  sendTestAction,
  setLinkEnabledAction,
  type TestOutcome,
} from "@/app/(form)/forms/[id]/(sections)/integrations/connector-actions";
import type { AppInfo } from "@/domains/connectors/catalog";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  LOG_FILTERS,
  LOG_RANGES,
  type ConnectorLog,
  type ConnectorLogRow,
  type LinkStats,
  type LogFilter,
  type LogRange,
} from "@/domains/connectors/log";
import { LinkEditor, type AppLinkState } from "./apps-panel";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { LocalTime } from "@/components/local-time";
import { PlanBadge } from "@/components/shared/plan-badge";
import { toast } from "@/lib/toast";
import { cn } from "cn";

export type DetailLink = AppLinkState & {
  pausedReason:
    "auto_paused_failures" | "moved_form" | "plan" | "destination_missing" | null;
  pausedAt: string | null;
};

type Option = { value: string; label: string };
type QuestionOption = { id: string; label: string; type: string };

const FILTER_LABEL: Record<LogFilter, string> = {
  all: "All results",
  failed: "Failed",
  retrying: "Retrying",
  waiting: "Waiting",
  tests: "Tests",
};
const RANGE_LABEL: Record<LogRange, string> = {
  "24h": "Last 24 hours",
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
};
const EVENT_LABEL: Record<ConnectorLogRow["event"], string> = {
  "response.created": "New response",
  "response.updated": "Response edited",
  test: "Test",
  other: "Other",
};

function duration(ms: number | null): string {
  if (ms === null) return "";
  return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
}

/** The row's result chip and the line under it. */
function result(row: ConnectorLogRow): {
  label: string;
  tone: "ok" | "warn" | "err" | "muted";
  line: string | null;
} {
  // Messages from an app's answer already start "HTTP 400: …".
  const coded = (text: string | null) =>
    text
      ? row.code && !text.startsWith("HTTP")
        ? `${row.code}: ${text}`
        : text
      : row.code
        ? `HTTP ${row.code}`
        : null;
  switch (row.status) {
    case "succeeded":
      return row.attemptCount > 1
        ? {
            label: "Delivered late",
            tone: "warn",
            line: `worked on try ${row.attemptCount} of ${row.maxAttempts}`,
          }
        : { label: "Delivered", tone: "ok", line: row.message };
    case "failed":
      return { label: "Retrying", tone: "warn", line: coded(row.message) };
    case "pending":
    case "running":
      return { label: "Sending", tone: "muted", line: null };
    case "held":
      return { label: "Waiting", tone: "warn", line: row.message };
    case "skipped":
      return { label: "Not sent", tone: "muted", line: row.message };
    default:
      return { label: "Failed", tone: "err", line: coded(row.message) };
  }
}

const CHIP = {
  ok: "bg-[var(--chip-live-bg)] text-[var(--chip-live-fg)]",
  warn: "bg-[var(--chip-draft-bg)] text-[var(--chip-draft-fg)]",
  err: "bg-[var(--chip-failed-bg)] text-[var(--chip-failed-fg)]",
  muted: "bg-muted text-muted-foreground",
} as const;

function Chip({
  tone,
  children,
}: {
  tone: keyof typeof CHIP;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "inline-flex w-fit items-center rounded-full px-2 py-0.5 text-[12px] font-bold",
        CHIP[tone],
      )}
    >
      {children}
    </span>
  );
}

function canRetry(row: ConnectorLogRow) {
  return (
    row.status === "exhausted" ||
    row.status === "failed" ||
    (row.status === "skipped" && /disconnected|reconnect/i.test(row.message ?? ""))
  );
}

export function AppDetail({
  formId,
  app,
  initials,
  color,
  canManage,
  connection,
  connectHref,
  lockedPlan,
  link,
  stats,
  preview,
  log,
  query,
  tab,
  reconnect,
  usedBy,
  schema,
  sources,
  questions,
}: {
  formId: string;
  app: AppInfo;
  initials: string;
  color: string;
  canManage: boolean;
  connection: {
    label: string | null;
    status: "ok" | "invalid";
    brokenAt: string | null;
  } | null;
  /** OAuth apps: where Connect goes. Key apps connect on the page. */
  connectHref: string | null;
  lockedPlan: string | null;
  link: DetailLink | null;
  stats: LinkStats | null;
  /** What the app gets from the newest response (spec 2). */
  preview: Preview | null;
  log: ConnectorLog | null;
  query: { filter: LogFilter; range: LogRange; before: string | null };
  tab: "setup" | "log";
  /** "Reconnect" was clicked: the key form shows though it works. */
  reconnect: boolean;
  /** Forms of the workspace sending to this app (disconnect asks first). */
  usedBy: { id: string; title: string }[];
  schema: FormSchemaV1 | null;
  sources: Option[];
  questions: QuestionOption[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const base = `/forms/${formId}/integrations?section=apps&app=${app.provider}`;
  const href = (p: Record<string, string | null>) => {
    const q = new URLSearchParams();
    const next = { tab, filter: query.filter, range: query.range, ...p };
    if (next.tab === "log") q.set("tab", "log");
    if (next.tab === "log" && next.filter && next.filter !== "all")
      q.set("filter", next.filter);
    if (next.tab === "log" && next.range && next.range !== "7d")
      q.set("range", next.range);
    if (p.before) q.set("before", p.before);
    const s = q.toString();
    return s ? `${base}&${s}` : base;
  };
  const connected = connection?.status === "ok";
  const failedCount = stats?.failed ?? 0;
  const run = (work: () => Promise<{ ok: boolean; message?: string }>, done?: string) =>
    start(async () => {
      const r = await work();
      if (r.ok) {
        if (done) toast.success(done);
        router.refresh();
      } else toast.error(r.message ?? "Something went wrong.");
    });

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_280px]">
      <div className="border-border bg-card flex min-w-0 flex-col gap-4 rounded-md border p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href={`/forms/${formId}/integrations?section=apps`}
            aria-label="Back to all apps"
            className="border-border hover:bg-muted inline-flex size-9 items-center justify-center rounded-full border max-md:hidden"
          >
            <ChevronLeft className="size-4" />
          </Link>
          <span
            aria-hidden
            className="inline-flex size-10 shrink-0 items-center justify-center rounded-[9px] text-[13px] font-bold text-white"
            style={{ backgroundColor: color }}
          >
            {initials}
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-[20px] font-bold tracking-tight">{app.label}</h2>
            <p className="text-muted-foreground truncate text-[12.5px]">
              {connection
                ? connected
                  ? `Connected${connection.label ? ` as ${connection.label}` : ""}`
                  : "The connection stopped working"
                : "Not connected"}
            </p>
          </div>
          {link && canManage && (
            <label className="flex items-center gap-2 text-sm font-semibold">
              <Switch
                checked={link.enabled && !link.pausedReason}
                disabled={pending}
                aria-label={`Send responses to ${app.label}`}
                onCheckedChange={(on) =>
                  run(() => setLinkEnabledAction(formId, app.provider, on))
                }
              />
              {link.pausedReason ? "Paused" : link.enabled ? "On" : "Off"}
            </label>
          )}
        </div>

        {connection && !connected && (
          <Banner tone="err">
            <b>
              {stats?.waiting
                ? `${stats.waiting} response${stats.waiting === 1 ? "" : "s"} didn't reach ${app.label} yet.`
                : `${app.label} needs reconnecting.`}
            </b>{" "}
            Its sign-in or key stopped working
            {connection.brokenAt ? (
              <>
                {" "}
                at <LocalTime iso={connection.brokenAt} variant="datetime" />
              </>
            ) : null}
            . Reconnect it and what&apos;s waiting goes out. Nothing is lost if you do it
            within 7 days.
          </Banner>
        )}
        {link?.pausedReason === "auto_paused_failures" && (
          <Banner
            tone="err"
            action={
              canManage && (
                <Button
                  size="sm"
                  disabled={pending}
                  onClick={() =>
                    run(() => resumeLinkAction(formId, app.provider), "Resumed.")
                  }
                >
                  Resume
                </Button>
              )
            }
          >
            <b>Paused after 20 failures in a row.</b> Responses are still saved and new
            ones wait. Check the delivery log for what {app.label} said, fix it, then
            resume.
          </Banner>
        )}
        {link?.pausedReason === "moved_form" && (
          <Banner
            tone="warn"
            action={
              canManage && (
                <Button
                  size="sm"
                  disabled={pending}
                  onClick={() =>
                    run(() => resumeLinkAction(formId, app.provider), "Resumed.")
                  }
                >
                  Resume
                </Button>
              )
            }
          >
            <b>Paused because this form moved here.</b> Check the settings point to this
            workspace&apos;s {app.label}, then resume.
          </Banner>
        )}
        {link?.pausedReason === "destination_missing" && (
          <Banner
            tone="err"
            action={
              canManage && (
                <Button
                  size="sm"
                  disabled={pending}
                  onClick={() =>
                    run(() => resumeLinkAction(formId, app.provider), "Resumed.")
                  }
                >
                  Resume
                </Button>
              )
            }
          >
            <b>
              Paused: the {app.label} {app.destination ?? "list"} was deleted.
            </b>{" "}
            Responses are saved and wait. Pick another {app.destination ?? "list"} below
            and save: everything waiting goes out.
          </Banner>
        )}
        {link?.pausedReason === "plan" && (
          <Banner tone="warn">
            <b>Paused: your plan doesn&apos;t include {app.label}.</b> Responses are saved
            and wait.{" "}
            <Link href="/settings?tab=plan" className="font-semibold underline">
              Change plan
            </Link>{" "}
            and they go out. Nothing is deleted.
          </Banner>
        )}

        <div role="tablist" className="border-border flex gap-1 border-b">
          {(
            [
              ["setup", "Setup"],
              ["log", "Delivery log"],
            ] as const
          ).map(([key, label]) => (
            <Link
              key={key}
              role="tab"
              aria-selected={tab === key}
              href={href({ tab: key, filter: null, range: null })}
              className={cn(
                "-mb-px border-b-2 px-3 py-2 text-[14px] font-semibold",
                tab === key
                  ? "text-foreground border-[var(--brand,#c93a23)]"
                  : "text-muted-foreground hover:text-foreground border-transparent",
              )}
            >
              {label}
              {key === "log" && failedCount > 0 && (
                <span className="ml-1.5 rounded-full bg-[var(--chip-failed-bg)] px-1.5 text-[11px] text-[var(--chip-failed-fg)]">
                  {failedCount}
                </span>
              )}
            </Link>
          ))}
        </div>

        {tab === "setup" ? (
          <Setup
            formId={formId}
            app={app}
            canManage={canManage}
            connected={connected}
            hasConnection={!!connection}
            connectHref={connectHref}
            lockedPlan={lockedPlan}
            link={link}
            reconnecting={reconnect}
            schema={schema}
            sources={sources}
            questions={questions}
            preview={preview}
          />
        ) : (
          <DeliveryLog
            formId={formId}
            app={app}
            canManage={canManage}
            log={log}
            query={query}
            href={href}
          />
        )}
      </div>

      <aside className="flex flex-col gap-4">
        <section className="border-border bg-card rounded-md border p-4">
          <h3 className="text-muted-foreground text-[11.5px] font-bold tracking-wide">
            LAST 7 DAYS
          </h3>
          <dl className="mt-2 grid grid-cols-3 gap-2">
            {(
              [
                ["delivered", stats?.delivered ?? 0, ""],
                ["retried", stats?.retried ?? 0, ""],
                [
                  "failed",
                  failedCount,
                  failedCount ? "text-[var(--alert-error-fg)]" : "",
                ],
              ] as const
            ).map(([label, n, cls]) => (
              <div key={label}>
                <dd className={cn("text-[22px] font-bold", cls)}>{n}</dd>
                <dt className="text-muted-foreground text-[12.5px]">{label}</dt>
              </div>
            ))}
          </dl>
        </section>
        <section className="border-border bg-card flex flex-col gap-2.5 rounded-md border p-4">
          <h3 className="text-muted-foreground text-[11.5px] font-bold tracking-wide">
            CONNECTION
          </h3>
          {connection ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Chip tone={connected ? "ok" : "err"}>
                  {connected ? "Working" : "Needs reconnecting"}
                </Chip>
                {connection.label && (
                  <span className="text-muted-foreground truncate text-[12.5px]">
                    {connection.label}
                  </span>
                )}
              </div>
              {canManage && (
                <div className="flex flex-wrap gap-2">
                  {connectHref ? (
                    <Button asChild size="sm" variant={connected ? "outline" : "default"}>
                      <a href={connectHref}>Reconnect {app.label}</a>
                    </Button>
                  ) : (
                    <Button asChild size="sm" variant={connected ? "outline" : "default"}>
                      <Link href={`${href({ tab: "setup" })}&reconnect=1`}>
                        Reconnect {app.label}
                      </Link>
                    </Button>
                  )}
                  <DisconnectButton formId={formId} app={app} usedBy={usedBy} />
                </div>
              )}
              <p className="text-muted-foreground text-[12.5px]">
                Reconnecting keeps every form&apos;s settings. Workspace admins get an
                email when a connection breaks.
              </p>
            </>
          ) : (
            <p className="text-muted-foreground text-[13px]">
              Not connected. Connect it once and every form in the workspace can use it.
            </p>
          )}
        </section>
        <section className="border-border bg-card rounded-md border p-4">
          <h3 className="text-muted-foreground text-[11.5px] font-bold tracking-wide">
            HOW RETRIES WORK
          </h3>
          <p className="text-muted-foreground mt-2 text-[13px] leading-relaxed">
            We try 7 times over about 21 hours: after 1, 5 and 30 minutes, then 2, 6 and
            12 hours. A sign-in error stops the retries until you reconnect. After 20
            failures in a row, the app is paused and you get an email.
          </p>
        </section>
      </aside>
    </div>
  );
}

function Banner({
  tone,
  children,
  action,
}: {
  tone: "err" | "warn";
  children: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div
      role={tone === "err" ? "alert" : "status"}
      className={cn(
        "flex flex-wrap items-center gap-2.5 rounded-sm border px-3 py-2.5 text-[13.5px]",
        tone === "err"
          ? "border-[var(--alert-error-border)] bg-[var(--alert-error-bg)] text-[var(--alert-error-fg)]"
          : "border-[var(--alert-warning-border)] bg-[var(--alert-warning-bg)] text-[var(--alert-warning-fg)]",
      )}
    >
      <TriangleAlert className="size-4 shrink-0" />
      <span className="min-w-0 flex-1">{children}</span>
      {action}
    </div>
  );
}

function Setup({
  formId,
  app,
  canManage,
  connected,
  hasConnection,
  connectHref,
  lockedPlan,
  link,
  reconnecting,
  schema,
  sources,
  questions,
  preview,
}: {
  formId: string;
  app: AppInfo;
  canManage: boolean;
  reconnecting: boolean;
  connected: boolean;
  hasConnection: boolean;
  connectHref: string | null;
  lockedPlan: string | null;
  link: DetailLink | null;
  schema: FormSchemaV1 | null;
  sources: Option[];
  questions: QuestionOption[];
  preview: Preview | null;
}) {
  const router = useRouter();
  if (!canManage)
    return (
      <p className="text-muted-foreground text-sm">
        You need permission to manage integrations to change this.
      </p>
    );
  if (lockedPlan && !hasConnection)
    return (
      <div className="flex flex-col items-start gap-2.5">
        <PlanBadge plan={lockedPlan} />
        <p className="text-sm">
          {app.label} is included on the {lockedPlan} plan and up.
        </p>
        <Button asChild size="sm">
          <Link href="/settings?tab=plan">See plans</Link>
        </Button>
      </div>
    );
  if (!connected || reconnecting)
    return app.keyAuth ? (
      <KeyConnect formId={formId} app={app} reconnect={hasConnection} />
    ) : connectHref ? (
      <div className="flex flex-col items-start gap-2.5">
        <p className="text-sm">{app.description}</p>
        <Button asChild>
          <a href={connectHref}>
            {hasConnection ? `Reconnect ${app.label}` : `Connect ${app.label}`}
          </a>
        </Button>
      </div>
    ) : (
      <p className="text-muted-foreground text-sm">
        {app.label} isn&apos;t set up on this site yet.
      </p>
    );
  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted-foreground flex items-center gap-2 rounded-sm bg-[var(--alert-info-bg,#eef3fb)] px-3 py-2.5 text-[13px] md:hidden">
        <Monitor className="size-4 shrink-0" />
        Set this up on a computer. On a phone you can check deliveries and retry them.
      </p>
      <div className="max-md:hidden">
        <LinkEditor
          formId={formId}
          app={app}
          initial={link}
          schema={schema}
          sources={sources}
          questions={questions}
          onDone={() => router.refresh()}
        />
      </div>
      {link && preview && preview.rows.length > 0 && (
        <PreviewCard app={app} preview={preview} formId={formId} />
      )}
      {link && <SendTest formId={formId} app={app} />}
    </div>
  );
}

type Preview = { responseId: string; rows: { field: string; value: string }[] };

/** "Example: latest response" (email-01): what the app gets, with the
 * values blurred until asked for. */
function PreviewCard({
  app,
  preview,
  formId,
}: {
  app: AppInfo;
  preview: Preview;
  formId: string;
}) {
  const [shown, setShown] = useState(false);
  return (
    <section
      aria-label="Example from the newest response"
      className="border-border flex flex-col gap-2 rounded-sm border p-3.5"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">
          What {app.label} gets from the{" "}
          <Link
            href={`/forms/${formId}/responses/${preview.responseId}`}
            className="underline"
          >
            newest response
          </Link>
        </h3>
        <Button size="sm" variant="ghost" onClick={() => setShown((v) => !v)}>
          {shown ? "Hide values" : "Show values"}
        </Button>
      </div>
      <dl className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)] gap-x-3 gap-y-1 text-[13px]">
        {preview.rows.map((r) => (
          <div key={r.field} className="contents">
            <dt className="text-muted-foreground truncate font-mono text-[12px]">
              {r.field === "__full_name" ? "Full name (split)" : r.field}
            </dt>
            <dd
              className={cn("truncate", !shown && "blur-[5px] select-none")}
              aria-hidden={!shown}
            >
              {r.value}
            </dd>
          </div>
        ))}
      </dl>
      <p className="text-muted-foreground text-xs">From the saved settings.</p>
    </section>
  );
}

function SendTest({ formId, app }: { formId: string; app: AppInfo }) {
  const [pending, start] = useTransition();
  const [outcome, setOutcome] = useState<TestOutcome | { error: string } | null>(null);
  return (
    <div className="border-border flex flex-col gap-2 rounded-sm border p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm">
          <b>Send a test.</b> Sends this form&apos;s newest response now.
        </span>
        <Button
          size="sm"
          variant="outline"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await sendTestAction(formId, app.provider);
              setOutcome(r.ok ? r.outcome : { error: r.message });
            })
          }
        >
          {pending ? <ButtonSpinner /> : <Send />}
          Send a test
        </Button>
      </div>
      {outcome && (
        <p
          role="status"
          className={cn(
            "text-[13px]",
            "error" in outcome || outcome.status === "failed"
              ? "text-[var(--alert-error-fg)]"
              : outcome.status === "succeeded"
                ? "text-[var(--alert-success-fg)]"
                : "text-muted-foreground",
          )}
        >
          {"error" in outcome
            ? outcome.error
            : outcome.status === "succeeded"
              ? `Delivered to ${app.label}.`
              : outcome.status === "skipped"
                ? `Not sent: ${outcome.message ?? "it was skipped"}.`
                : `${app.label} said: ${outcome.code ? `${outcome.code} ` : ""}${outcome.message ?? "it failed"}.`}
        </p>
      )}
    </div>
  );
}

function KeyConnect({
  formId,
  app,
  reconnect,
}: {
  formId: string;
  app: AppInfo;
  reconnect: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const keyAuth = app.keyAuth!;
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      keyAuth.fields.map((f) => [f.key, f.options ? (f.options[0]?.id ?? "") : ""]),
    ),
  );
  return (
    <form
      className="flex max-w-lg flex-col gap-3.5"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await connectWithKeyAction(formId, app.provider, values);
          if (r.ok) {
            setError(null);
            toast.success(`${app.label} connected (${r.account}).`);
            router.replace(
              `/forms/${formId}/integrations?section=apps&app=${app.provider}`,
            );
            router.refresh();
          } else setError(r.message);
        });
      }}
    >
      <p className="text-sm">
        {reconnect ? `Paste a working key to reconnect ${app.label}.` : app.description}
      </p>
      <p className="text-muted-foreground bg-muted rounded-sm px-3 py-2.5 text-[13px]">
        {keyAuth.where}
      </p>
      {keyAuth.fields.map((f) => (
        <div key={f.key} className="flex flex-col gap-1.5">
          <Label htmlFor={`key-${f.key}`}>{f.label}</Label>
          {f.options ? (
            <Select
              value={values[f.key]}
              onValueChange={(v) => setValues((s) => ({ ...s, [f.key]: v }))}
            >
              <SelectTrigger id={`key-${f.key}`} aria-label={f.label}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {f.options.map((o) => (
                  <SelectItem key={o.id} value={o.id}>
                    {o.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : (
            <Input
              id={`key-${f.key}`}
              type={f.secret ? "password" : "text"}
              autoComplete="off"
              spellCheck={false}
              required
              maxLength={600}
              placeholder={f.placeholder}
              value={values[f.key]}
              onChange={(e) => setValues((s) => ({ ...s, [f.key]: e.target.value }))}
            />
          )}
        </div>
      ))}
      {error && (
        <p role="alert" className="text-destructive flex items-start gap-1.5 text-sm">
          <CircleAlert className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}
      <p className="text-muted-foreground text-xs">
        {keyAuth.check === "verified"
          ? `We check it with ${app.label} before saving. It's stored encrypted and never shown again.`
          : `${app.label} has no way to check a key, so a wrong one shows up as failed deliveries. It's stored encrypted and never shown again.`}
      </p>
      <Button type="submit" disabled={pending} className="self-start">
        {pending && <ButtonSpinner />}
        {reconnect ? `Reconnect ${app.label}` : `Connect ${app.label}`}
      </Button>
    </form>
  );
}

function DisconnectButton({
  formId,
  app,
  usedBy,
}: {
  formId: string;
  app: AppInfo;
  usedBy: { id: string; title: string }[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  return (
    <>
      <Button
        size="sm"
        variant="ghost"
        className="text-destructive"
        onClick={() => setOpen(true)}
      >
        Disconnect
      </Button>
      <AlertDialog open={open} onOpenChange={setOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect {app.label} for the workspace?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="flex flex-col gap-2">
                {usedBy.length > 0 ? (
                  <>
                    <span>
                      {usedBy.length === 1 ? "This form stops" : "These forms stop"}{" "}
                      sending to {app.label}. Their settings are kept for when you connect
                      again.
                    </span>
                    <ul className="text-foreground list-disc pl-5">
                      {usedBy.slice(0, 10).map((f) => (
                        <li key={f.id}>{f.title}</li>
                      ))}
                      {usedBy.length > 10 && <li>and {usedBy.length - 10} more</li>}
                    </ul>
                  </>
                ) : (
                  <span>No form sends to {app.label} now.</span>
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              onClick={(e) => {
                e.preventDefault();
                start(async () => {
                  const r = await disconnectAppAction(formId, app.provider);
                  if (r.ok) {
                    toast.success(`${app.label} disconnected.`);
                    setOpen(false);
                    router.refresh();
                  } else toast.error(r.message);
                });
              }}
            >
              {pending && <ButtonSpinner />}
              Disconnect
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function DeliveryLog({
  formId,
  app,
  canManage,
  log,
  query,
  href,
}: {
  formId: string;
  app: AppInfo;
  canManage: boolean;
  log: ConnectorLog | null;
  query: { filter: LogFilter; range: LogRange; before: string | null };
  href: (p: Record<string, string | null>) => string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [open, setOpen] = useState<ConnectorLogRow | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  if (!log)
    return (
      <p className="text-muted-foreground text-sm">
        Nothing sent yet. Deliveries show here once this form sends to {app.label}.
      </p>
    );
  const failed = log.counts.failed;
  const retry = (jobId: string | null) => {
    setBusy(jobId ?? "all");
    start(async () => {
      const r = await retryDeliveriesAction(formId, app.provider, jobId);
      setBusy(null);
      if (r.ok) {
        toast.success(jobId ? "Sent again." : `Sending ${r.retried} again.`);
        router.refresh();
      } else toast.error(r.message);
    });
  };
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Select
          value={query.filter}
          onValueChange={(v) => router.push(href({ filter: v }))}
        >
          <SelectTrigger className="w-44" aria-label="Result">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {LOG_FILTERS.map((f) => (
              <SelectItem key={f} value={f}>
                {FILTER_LABEL[f]} ({log.counts[f]})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={query.range}
          onValueChange={(v) => router.push(href({ range: v }))}
        >
          <SelectTrigger className="w-40" aria-label="Dates">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {LOG_RANGES.map((r) => (
              <SelectItem key={r} value={r}>
                {RANGE_LABEL[r]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {canManage && failed > 0 && (
          <Button
            size="sm"
            variant="outline"
            className="ml-auto"
            disabled={pending}
            onClick={() => retry(null)}
          >
            {busy === "all" ? <ButtonSpinner /> : <RotateCw />}
            Retry {failed} failed
          </Button>
        )}
      </div>

      {log.rows.length === 0 ? (
        <p className="text-muted-foreground py-6 text-sm">
          No deliveries match. Try another result or longer dates.
        </p>
      ) : (
        <>
          {/* A phone lists deliveries one under another (int-m1). */}
          <ul className="flex flex-col md:hidden">
            {log.rows.map((row) => {
              const r = result(row);
              return (
                <li
                  key={row.id}
                  className={cn(
                    "border-border flex flex-col gap-1.5 border-b py-3",
                    r.tone === "err" && "-mx-2 bg-[var(--alert-error-bg)]/50 px-2",
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate text-[13.5px] font-semibold">
                      {row.respondent ?? EVENT_LABEL[row.event]}
                    </span>
                    <Chip tone={r.tone}>{r.label}</Chip>
                  </div>
                  <span className="text-muted-foreground text-[12.5px]">
                    <LocalTime iso={row.createdAt} variant="datetime" /> ·{" "}
                    {EVENT_LABEL[row.event]}
                  </span>
                  {r.line && (
                    <span className="text-muted-foreground text-[12.5px]">{r.line}</span>
                  )}
                  <span className="flex gap-1">
                    {canManage && canRetry(row) && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={pending}
                        onClick={() => retry(row.id)}
                      >
                        {busy === row.id && <ButtonSpinner />}
                        Retry
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => setOpen(row)}>
                      Details
                    </Button>
                  </span>
                </li>
              );
            })}
          </ul>
          <div className="-mx-1 overflow-x-auto max-md:hidden">
            <table className="w-full min-w-[640px] text-[13.5px]">
              <thead>
                <tr className="text-muted-foreground border-border border-b text-left text-[11.5px] font-bold tracking-wide">
                  <th className="px-2 py-2">WHEN</th>
                  <th className="px-2 py-2">RESPONSE</th>
                  <th className="px-2 py-2">EVENT</th>
                  <th className="px-2 py-2">RESULT</th>
                  <th className="px-2 py-2">TIME</th>
                  <th className="px-2 py-2">
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {log.rows.map((row) => {
                  const r = result(row);
                  return (
                    <tr
                      key={row.id}
                      className={cn(
                        "border-border border-b align-top",
                        r.tone === "err" && "bg-[var(--alert-error-bg)]/50",
                      )}
                    >
                      <td className="px-2 py-3 whitespace-nowrap">
                        <LocalTime iso={row.createdAt} variant="datetime" />
                      </td>
                      <td className="px-2 py-3">
                        {row.responseId ? (
                          <Link
                            href={`/forms/${formId}/responses/${row.responseId}`}
                            className="font-semibold hover:underline"
                          >
                            {row.respondent ?? "Response"}
                          </Link>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-2 py-3">{EVENT_LABEL[row.event]}</td>
                      <td className="px-2 py-3">
                        <div className="flex flex-col gap-1">
                          <Chip tone={r.tone}>{r.label}</Chip>
                          {r.line && (
                            <span className="text-muted-foreground line-clamp-2 text-[12.5px]">
                              {r.line}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="text-muted-foreground px-2 py-3 whitespace-nowrap">
                        {row.status === "exhausted" || row.status === "failed"
                          ? `${row.attemptCount} ${row.attemptCount === 1 ? "try" : "tries"}`
                          : duration(row.durationMs)}
                      </td>
                      <td className="px-2 py-3 text-right whitespace-nowrap">
                        {canManage && canRetry(row) ? (
                          <span className="inline-flex gap-1">
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={pending}
                              onClick={() => retry(row.id)}
                            >
                              {busy === row.id && <ButtonSpinner />}
                              Retry
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setOpen(row)}
                            >
                              Details
                            </Button>
                          </span>
                        ) : (
                          <Button size="sm" variant="ghost" onClick={() => setOpen(row)}>
                            Details
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
      {log.olderThan && (
        <Button asChild variant="outline" size="sm" className="self-center">
          <Link href={href({ before: log.olderThan })}>Load older</Link>
        </Button>
      )}
      {query.before && (
        <Link href={href({})} className="self-center text-sm font-semibold underline">
          Back to the newest
        </Link>
      )}

      <Dialog open={!!open} onOpenChange={(o) => !o && setOpen(null)}>
        <DialogContent>
          {open && (
            <>
              <DialogHeader>
                <DialogTitle>{EVENT_LABEL[open.event]}</DialogTitle>
                <DialogDescription>
                  <LocalTime iso={open.createdAt} variant="datetime" />
                  {open.respondent ? ` · ${open.respondent}` : ""}
                </DialogDescription>
              </DialogHeader>
              <DeliveryDetails row={open} app={app} />
            </>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function DeliveryDetails({ row, app }: { row: ConnectorLogRow; app: AppInfo }) {
  const r = result(row);
  return (
    <div className="flex flex-col gap-3 text-[13.5px]">
      <Chip tone={r.tone}>{r.label}</Chip>
      {row.message && (
        <p>
          <span className="text-muted-foreground">
            {row.status === "succeeded" ? "Note" : `What ${app.label} said`}:{" "}
          </span>
          {row.code && !row.message.startsWith("HTTP") ? `${row.code}: ` : ""}
          {row.message}
        </p>
      )}
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        <dt className="text-muted-foreground">Tries</dt>
        <dd>
          {row.attemptCount} of {row.maxAttempts}
        </dd>
        {row.durationMs !== null && (
          <>
            <dt className="text-muted-foreground">Took</dt>
            <dd>{duration(row.durationMs)}</dd>
          </>
        )}
        {row.lastAttemptAt && (
          <>
            <dt className="text-muted-foreground">Last try</dt>
            <dd>
              <LocalTime iso={row.lastAttemptAt} variant="datetime" />
            </dd>
          </>
        )}
        {row.nextAttemptAt && (
          <>
            <dt className="text-muted-foreground">Next try</dt>
            <dd>
              <LocalTime iso={row.nextAttemptAt} variant="datetime" />
            </dd>
          </>
        )}
      </dl>
      <div className="flex flex-col gap-1.5">
        <span className="font-semibold">What was sent</span>
        {row.request.length === 0 ? (
          <span className="text-muted-foreground">Nothing was sent.</span>
        ) : (
          <table className="w-full text-[13px]">
            <tbody>
              {row.request.map((f) => (
                <tr key={f.field} className="border-border border-b">
                  <td className="py-1 pr-2 font-mono text-[12px]">{f.field}</td>
                  <td className="text-muted-foreground py-1 text-right">
                    {f.size} {f.size === 1 ? "character" : "characters"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <span className="text-muted-foreground text-xs">
          Field names and sizes only. Answers aren&apos;t kept in the log.
        </span>
      </div>
    </div>
  );
}
