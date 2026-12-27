"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy, Info, RotateCw, TriangleAlert } from "lucide-react";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useLiveValue } from "@/lib/live-value";
import { savedProductName } from "./white-label-name";
import {
  addEmailDomainAction,
  checkEmailDomainAction,
  removeEmailDomainAction,
  resumeEmailDomainAction,
} from "@/app/(dashboard)/settings/white-label-actions";

/** One sending domain, as the settings page passes it (P1 spec 3, phase B). */
export type EmailDomainView = {
  id: string;
  domain: string;
  fromAddress: string;
  status: "pending" | "verified" | "failed";
  records: {
    purpose: string;
    type: string;
    name: string;
    value: string;
    priority?: number;
    status: "found" | "missing" | "failed";
    optional?: boolean;
  }[];
  lastError: string | null;
  lastCheckedAt: string | null;
  pausedAt: string | null;
  pausedReason: string | null;
};

const card = "border-border bg-card flex flex-col gap-4 rounded-lg border p-5";
const caption = "fc-caption text-[11px]";

function ago(iso: string | null): string {
  if (!iso) return "Not checked yet";
  const minutes = Math.max(
    0,
    Math.round((Date.now() - new Date(iso).getTime()) / 60_000),
  );
  if (minutes < 1) return "Last checked just now";
  if (minutes < 60) return `Last checked ${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return `Last checked ${hours} h ago`;
}

export function WhiteLabelEmailDomain({
  own,
  shared,
  isHome,
  senderName: serverSender,
  ownSender,
  agencyName,
  health,
  configured,
}: {
  /** On the agency's own workspace: the domain all its workspaces share. */
  own: EmailDomainView | null;
  /** On a client workspace: the agency's shared domain, read-only. */
  shared: EmailDomainView | null;
  isHome: boolean;
  senderName: string;
  /** Emails have a sender name of their own (Settings → Email), so a new
   * product name doesn't change it. */
  ownSender: boolean;
  agencyName: string;
  health: { sent: number; bounced: number; complained: number } | null;
  /** The server can send email (the provider's key is set). */
  configured: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const renamed = useLiveValue(savedProductName);
  const senderName = (!ownSender && renamed) || serverSender;
  const [domain, setDomain] = useState("");
  const [fromLocal, setFromLocal] = useState("forms");
  const [error, setError] = useState<string | null>(null);

  function run(
    action: () => Promise<
      { ok: true; message?: string } | { ok: false; message: string }
    >,
  ) {
    setError(null);
    start(async () => {
      const result = await action();
      if (!result.ok) {
        setError(result.message);
        toast.error(result.message);
        return;
      }
      if (result.message) toast.success(result.message);
      router.refresh();
    });
  }

  const typedDomain = domain.trim().toLowerCase() || "mail.example.com";

  return (
    <section className={card} aria-labelledby="wl-email">
      <div className="flex flex-col gap-1">
        <h2 id="wl-email" className="text-[17px] font-bold">
          Send emails from your own domain
        </h2>
        <p className="text-muted-foreground text-[14px]">
          Receipts, notifications and client invites will come from {senderName}, not
          Haikuform.
          {isHome &&
            " Every workspace with white-label on uses this domain, unless it has its own."}
        </p>
      </div>

      {!own && shared && (
        <p className="flex gap-2 rounded-sm bg-[var(--alert-info-bg)] px-3 py-2.5 text-[13px] text-[var(--alert-info-fg)]">
          <Info className="mt-0.5 size-4 shrink-0" />
          <span>
            {shared.status === "verified" && !shared.pausedAt
              ? `Emails go from ${agencyName}'s shared domain, ${shared.fromAddress}.`
              : `${agencyName}'s shared domain, ${shared.domain}, isn't sending yet.`}{" "}
            Add this client&apos;s own domain to send from it instead.
          </span>
        </p>
      )}

      {!own ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            run(() => addEmailDomainAction({ domain, fromLocal }));
          }}
        >
          <div className="grid gap-3 md:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="wl-email-domain">Sending domain</Label>
              <Input
                id="wl-email-domain"
                value={domain}
                onChange={(e) => setDomain(e.target.value)}
                placeholder="mail.acme.agency"
                autoComplete="off"
                spellCheck={false}
                className="font-mono"
                required
              />
              <p className="text-muted-foreground text-[12.5px]">
                A subdomain you own, kept for email (we suggest mail.yourdomain).
              </p>
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="wl-email-local">From address</Label>
              <div className="border-input flex h-10 items-center overflow-hidden rounded-md border">
                <input
                  id="wl-email-local"
                  value={fromLocal}
                  onChange={(e) => setFromLocal(e.target.value)}
                  className="h-full w-24 min-w-0 shrink-0 bg-transparent px-3 font-mono text-[16px] outline-none md:text-[14px]"
                  autoComplete="off"
                  spellCheck={false}
                  aria-describedby="wl-email-at"
                />
                <span
                  id="wl-email-at"
                  className="text-muted-foreground truncate pr-3 font-mono text-[14px]"
                >
                  @{typedDomain}
                </span>
              </div>
            </div>
          </div>
          {error && (
            <p role="alert" className="text-destructive text-[13px]">
              {error}
            </p>
          )}
          <div className="flex items-center gap-3">
            <Button type="submit" disabled={pending || !configured || !domain.trim()}>
              {pending && <ButtonSpinner />} Add domain
            </Button>
            {!configured && (
              <span className="text-muted-foreground text-[13px]">
                Email isn&apos;t set up on this server yet.
              </span>
            )}
          </div>
        </form>
      ) : (
        <DomainDetails
          d={own}
          senderName={senderName}
          health={health}
          pending={pending}
          onCheck={() => run(() => checkEmailDomainAction(own.id))}
          onResume={() => run(() => resumeEmailDomainAction(own.id))}
          onRemove={() => {
            if (
              window.confirm(
                `Remove ${own.domain}? Emails go from our address with your sender name until you add a domain again.`,
              )
            ) {
              run(() => removeEmailDomainAction(own.id));
            }
          }}
        />
      )}
    </section>
  );
}

function DomainDetails({
  d,
  senderName,
  health,
  pending,
  onCheck,
  onResume,
  onRemove,
}: {
  d: EmailDomainView;
  senderName: string;
  health: { sent: number; bounced: number; complained: number } | null;
  pending: boolean;
  onCheck: () => void;
  onResume: () => void;
  onRemove: () => void;
}) {
  const bouncedPct =
    health && health.sent > 0
      ? Math.round((health.bounced / health.sent) * 1000) / 10
      : 0;
  return (
    <>
      <dl className="grid gap-3 text-[14px] md:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-1">
          <dt className="text-muted-foreground text-[13px]">Sending domain</dt>
          <dd className="truncate font-mono">{d.domain}</dd>
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <dt className="text-muted-foreground text-[13px]">From name</dt>
          <dd className="truncate">{senderName}</dd>
        </div>
        <div className="flex min-w-0 flex-col gap-1">
          <dt className="text-muted-foreground text-[13px]">From address</dt>
          <dd className="truncate font-mono">{d.fromAddress}</dd>
        </div>
      </dl>

      <div className="border-border flex flex-col gap-3 border-t pt-4">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className={caption}>Add these records at your DNS provider</span>
          <span className="flex-1" />
          <span className="text-muted-foreground text-[12.5px]">
            {ago(d.lastCheckedAt)} · we check every 10 minutes
          </span>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onCheck}
            disabled={pending}
            className="min-h-11 md:min-h-8"
          >
            {pending ? <ButtonSpinner /> : <RotateCw className="size-3.5" />} Check
            records
          </Button>
        </div>

        <ul className="divide-border flex flex-col divide-y" aria-label="DNS records">
          <li className="text-muted-foreground hidden grid-cols-[56px_minmax(0,1.1fr)_minmax(0,1.6fr)_112px_44px] gap-3 pb-2 text-[11px] font-semibold tracking-wide uppercase md:grid">
            <span>Type</span>
            <span>Name</span>
            <span>Value</span>
            <span>Status</span>
            <span />
          </li>
          {d.records.map((r) => (
            <li
              key={`${r.type}-${r.name}-${r.value}`}
              className="grid grid-cols-[minmax(0,1fr)_44px] items-start gap-x-3 gap-y-1 py-3 md:grid-cols-[56px_minmax(0,1.1fr)_minmax(0,1.6fr)_112px_44px]"
            >
              <span className="font-mono text-[13px] font-bold">
                {r.type}
                <span className="text-muted-foreground font-sans font-normal md:hidden">
                  {" "}
                  · {r.purpose}
                </span>
              </span>
              <span className="col-start-1 font-mono text-[13px] break-all md:col-start-auto">
                {r.name}
              </span>
              <span className="text-muted-foreground col-start-1 font-mono text-[13px] break-all md:col-start-auto">
                {r.value}
                {r.priority !== undefined && ` · priority ${r.priority}`}
                {r.optional && " (optional, recommended)"}
              </span>
              <span className="col-start-1 md:col-start-auto">
                <RecordStatus status={r.status} />
              </span>
              <span className="col-start-2 row-span-4 row-start-1 flex justify-end md:col-start-auto md:row-span-1 md:row-start-auto">
                <button
                  type="button"
                  aria-label={`Copy the ${r.purpose} ${r.type} value`}
                  className="border-border hover:bg-muted inline-flex size-11 items-center justify-center rounded-full border md:size-9"
                  onClick={() => {
                    void navigator.clipboard
                      ?.writeText(r.value)
                      .then(() => toast.success("Copied."));
                  }}
                >
                  <Copy className="size-4" />
                </button>
              </span>
            </li>
          ))}
        </ul>

        {d.pausedAt ? (
          <div className="flex flex-wrap items-center gap-3 rounded-sm bg-[var(--alert-error-bg)] px-3 py-2.5 text-[13px] text-[var(--alert-error-fg)]">
            <TriangleAlert className="size-4 shrink-0" />
            <span className="min-w-0 flex-1">
              Sending from {d.domain} is paused: {d.pausedReason ?? "too many bounces"}{" "}
              Emails go from our address with &ldquo;{senderName}&rdquo; as the sender
              name meanwhile.
            </span>
            <Button type="button" size="sm" onClick={onResume} disabled={pending}>
              Resume sending
            </Button>
          </div>
        ) : d.status === "verified" ? (
          <p className="flex gap-2 rounded-sm bg-[var(--alert-success-bg)] px-3 py-2.5 text-[13px] text-[var(--alert-success-fg)]">
            <Info className="mt-0.5 size-4 shrink-0" />
            Verified. Emails now go from {senderName} &lt;{d.fromAddress}&gt;.
          </p>
        ) : (
          <p
            className={cn(
              "flex gap-2 rounded-sm px-3 py-2.5 text-[13px]",
              d.status === "failed"
                ? "bg-[var(--alert-error-bg)] text-[var(--alert-error-fg)]"
                : "bg-[var(--alert-warning-bg)] text-[var(--alert-warning-fg)]",
            )}
          >
            <TriangleAlert className="mt-0.5 size-4 shrink-0" />
            <span>
              {d.status === "failed"
                ? `The email provider couldn't find the records within 72 hours. Check them and press Check records. `
                : ""}
              Until all required records are found, emails go from Haikuform&apos;s
              address with &ldquo;{senderName}&rdquo; as the sender name. Copy each value
              exactly.
            </span>
          </p>
        )}
      </div>

      <div className="border-border flex flex-col gap-3 border-t pt-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className={caption}>Sending health</span>
          <span className="flex-1" />
          <span className="text-muted-foreground text-[12.5px]">
            Sending pauses if more than 5% bounce in a day
          </span>
        </div>
        <div className="flex flex-wrap gap-x-10 gap-y-3">
          <Stat value={String(health?.sent ?? 0)} label="Sent in the last 30 days" />
          <Stat value={`${bouncedPct}%`} label="Bounced" />
          <Stat value={String(health?.complained ?? 0)} label="Spam complaints" />
        </div>
      </div>

      <div className="flex">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onRemove}
          disabled={pending}
          className="text-destructive min-h-11 md:min-h-8"
        >
          Remove domain
        </Button>
      </div>
    </>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div>
      <div className="text-[22px] font-bold tabular-nums">{value}</div>
      <div className="text-muted-foreground text-[12.5px]">{label}</div>
    </div>
  );
}

function RecordStatus({ status }: { status: "found" | "missing" | "failed" }) {
  return (
    <span
      className={cn(
        "inline-block rounded-full px-2.5 py-0.5 text-[12px] font-semibold",
        status === "found"
          ? "bg-[var(--alert-success-bg)] text-[var(--alert-success-fg)]"
          : status === "failed"
            ? "bg-[var(--alert-error-bg)] text-[var(--alert-error-fg)]"
            : "bg-[var(--alert-warning-bg)] text-[var(--alert-warning-fg)]",
      )}
    >
      {status === "found" ? "Found" : status === "failed" ? "Failed" : "Not found yet"}
    </span>
  );
}
