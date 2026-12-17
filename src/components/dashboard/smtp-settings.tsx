"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import type { SmtpOverview } from "@/domains/smtp/manage";
import { securityFor, type DnsCheck, type DnsChecks } from "@/domains/smtp/settings";
import {
  checkDnsAction,
  resendHeldAction,
  saveSmtpAction,
  turnOffSmtpAction,
} from "@/app/(dashboard)/settings/smtp-actions";
import { SettingsSection } from "@/components/dashboard/account-settings";
import { PlanBadge } from "@/components/shared/plan-badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "cn";

/**
 * Settings → Email → Sending (P3 spec 39, screen smtp-01): Haikuform's
 * email or the workspace's own SMTP server, the test result, the DNS
 * checks and the recent events.
 */

const SELECT =
  "border-input bg-background fc-focus h-9 w-full rounded-md border px-2 text-sm disabled:opacity-60";

const when = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
});
const time = new Intl.DateTimeFormat("en-IN", {
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
});

const KIND: Record<string, { label: string; tone: string }> = {
  sent: { label: "Sent", tone: "bg-[#e3f1dd]" },
  test: { label: "Test", tone: "bg-[#e7eefc]" },
  temp_fail: { label: "Retrying", tone: "bg-[#fff6d6]" },
  perm_fail: { label: "Failed", tone: "bg-[#fbe0dc]" },
  fallback: { label: "Fallback", tone: "bg-[#fdecc8]" },
  held: { label: "Held", tone: "bg-[#fbe0dc]" },
  state_change: { label: "State", tone: "bg-[#ecebe8]" },
};

const CHIP: Record<DnsCheck["state"], { label: string; tone: string }> = {
  found: { label: "Found", tone: "bg-[#e3f1dd]" },
  missing: { label: "Missing", tone: "bg-[#fbe0dc]" },
  unknown: { label: "Can't tell", tone: "bg-[#ecebe8]" },
};

export function SmtpSettings({
  data,
  canManage,
  memberEmail,
}: {
  data: SmtpOverview;
  canManage: boolean;
  memberEmail: string;
}) {
  const [mode, setMode] = useState<"haikuform" | "smtp">(
    data.settings.enabled ? "smtp" : "haikuform",
  );
  const [form, setForm] = useState(data.settings);
  const [password, setPassword] = useState<string | null>(
    data.settings.passwordSaved ? null : "",
  );
  const [to, setTo] = useState(memberEmail);
  const [result, setResult] = useState<{
    ok: boolean;
    message: string;
    reply?: string | null;
  } | null>(null);
  const [dns, setDns] = useState<DnsChecks | null>(data.dns);
  const [pending, start] = useTransition();
  const editable = canManage && data.entitled;
  const set = <K extends keyof typeof form>(key: K, value: (typeof form)[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const payload = () => ({
    host: form.host,
    port: form.port,
    username: form.username,
    password: password ? password : null,
    fromName: form.fromName || null,
    fromAddress: form.fromAddress,
    replyTo: form.replyTo || "",
    dkimSelector: form.dkimSelector || "",
    hourlyLimit: form.hourlyLimit,
    fallback: form.fallback,
  });

  function run(testOnly: boolean) {
    setResult(null);
    start(async () => {
      const r = await saveSmtpAction({ settings: payload(), to, testOnly });
      setResult(r);
      if (r.ok && !testOnly) {
        if (password) setPassword(null);
        if ("dns" in r && r.dns) setDns(r.dns);
      }
    });
  }

  function useHaikuform() {
    setResult(null);
    start(async () => setResult(await turnOffSmtpAction()));
  }

  return (
    <div className="flex flex-col gap-8" data-testid="smtp-settings">
      {data.settings.enabled && data.state === "failing" && (
        <div
          role="alert"
          className="rounded-md border border-[#e3a59c] bg-[#fbe0dc] px-3 py-2 text-sm"
          data-testid="smtp-failing"
        >
          <strong>Your mail server isn&apos;t sending.</strong> {data.lastError}
          {data.failingSince &&
            ` Failing since ${when.format(new Date(data.failingSince))}.`}
          {data.held > 0 &&
            ` ${data.held} email${data.held === 1 ? " is" : "s are"} held.`}
        </div>
      )}
      <SettingsSection
        title="Sending"
        description="Where your forms' notification, confirmation, approval and portal sign-in emails come from."
      >
        <div className="flex flex-col gap-4">
          {!data.entitled && (
            <div className="flex flex-wrap items-center gap-3 rounded-md border px-3 py-2 text-sm">
              <PlanBadge plan={data.lockedPlan ?? "Pro"} />
              <span className="flex-1">
                Your own SMTP server is available on Pro and up.
              </span>
              <Button asChild size="sm">
                <Link href="/settings?tab=plan">Upgrade to Pro</Link>
              </Button>
            </div>
          )}
          <fieldset className="flex flex-col gap-2" disabled={!editable}>
            <legend className="sr-only">How emails are sent</legend>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="smtp-mode"
                checked={mode === "haikuform"}
                onChange={() => setMode("haikuform")}
              />
              Haikuform&apos;s email
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="smtp-mode"
                checked={mode === "smtp"}
                onChange={() => setMode("smtp")}
              />
              Your own SMTP server
              {data.settings.enabled && (
                <span
                  data-testid="smtp-state"
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[12px] font-bold",
                    data.state === "failing" ? "bg-[#fbe0dc]" : "bg-[#e3f1dd]",
                  )}
                >
                  {data.state === "failing" ? "Failing" : "Working"}
                </span>
              )}
            </label>
          </fieldset>
          {data.lastTestedAt && mode === "smtp" && (
            <p className="text-muted-foreground text-[13px]">
              Last test {when.format(new Date(data.lastTestedAt))}
              {data.lastTestedBy ? ` by ${data.lastTestedBy}` : ""}
            </p>
          )}

          {mode === "haikuform" ? (
            data.settings.enabled && (
              <div>
                <Button
                  type="button"
                  disabled={!editable || pending}
                  onClick={useHaikuform}
                >
                  Save
                </Button>
              </div>
            )
          ) : (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Host" id="smtp-host">
                  <Input
                    id="smtp-host"
                    value={form.host}
                    placeholder="smtp.zoho.in"
                    disabled={!editable}
                    onChange={(e) => set("host", e.target.value)}
                  />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Port" id="smtp-port">
                    <select
                      id="smtp-port"
                      className={SELECT}
                      value={form.port}
                      disabled={!editable}
                      onChange={(e) => set("port", Number(e.target.value))}
                    >
                      <option value={587}>587</option>
                      <option value={465}>465</option>
                      <option value={2525}>2525</option>
                    </select>
                  </Field>
                  <Field label="Security" id="smtp-security">
                    <p id="smtp-security" className="py-2 text-sm">
                      {securityFor(form.port)}
                    </p>
                  </Field>
                </div>
                <Field label="Username" id="smtp-username">
                  <Input
                    id="smtp-username"
                    value={form.username}
                    maxLength={200}
                    autoComplete="off"
                    disabled={!editable}
                    onChange={(e) => set("username", e.target.value)}
                  />
                </Field>
                <Field label="Password" id="smtp-password">
                  {password === null ? (
                    <div className="flex items-center gap-2">
                      <span
                        className="text-sm font-medium"
                        data-testid="smtp-password-saved"
                      >
                        Saved
                      </span>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={!editable}
                        onClick={() => setPassword("")}
                      >
                        Replace
                      </Button>
                    </div>
                  ) : (
                    <Input
                      id="smtp-password"
                      type="password"
                      autoComplete="new-password"
                      maxLength={500}
                      value={password}
                      disabled={!editable}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  )}
                </Field>
                <Field
                  label="DKIM selector"
                  id="smtp-dkim"
                  hint="Optional, for the DKIM check"
                >
                  <Input
                    id="smtp-dkim"
                    value={form.dkimSelector}
                    placeholder="zmail"
                    disabled={!editable}
                    onChange={(e) => set("dkimSelector", e.target.value)}
                  />
                </Field>
                <Field label="From name" id="smtp-from-name">
                  <Input
                    id="smtp-from-name"
                    value={form.fromName}
                    maxLength={60}
                    disabled={!editable}
                    onChange={(e) => set("fromName", e.target.value)}
                  />
                </Field>
                <Field label="From address" id="smtp-from">
                  <Input
                    id="smtp-from"
                    type="email"
                    value={form.fromAddress}
                    disabled={!editable}
                    onChange={(e) => set("fromAddress", e.target.value)}
                  />
                </Field>
                <Field label="Reply-to" id="smtp-reply-to">
                  <Input
                    id="smtp-reply-to"
                    type="email"
                    value={form.replyTo}
                    disabled={!editable}
                    onChange={(e) => set("replyTo", e.target.value)}
                  />
                </Field>
                <Field
                  label="Sending limit"
                  id="smtp-limit"
                  hint="Extra emails wait in the queue"
                >
                  <div className="flex items-center gap-2">
                    <Input
                      id="smtp-limit"
                      type="number"
                      min={10}
                      max={5000}
                      className="w-28"
                      value={form.hourlyLimit}
                      disabled={!editable}
                      onChange={(e) => set("hourlyLimit", Number(e.target.value))}
                    />
                    <span className="text-sm">an hour</span>
                  </div>
                </Field>
                <Field label="If my server fails" id="smtp-fallback">
                  <select
                    id="smtp-fallback"
                    className={SELECT}
                    value={form.fallback}
                    disabled={!editable}
                    onChange={(e) =>
                      set("fallback", e.target.value as "haikuform" | "hold")
                    }
                  >
                    <option value="haikuform">Send through Haikuform instead</option>
                    <option value="hold">Don&apos;t send, keep it as failed</option>
                  </select>
                  <span className="text-muted-foreground text-[12px]">
                    {form.fallback === "haikuform"
                      ? "From Haikuform's sending domain, with your From name and reply-to"
                      : "Resend held emails from here once the server works"}
                  </span>
                </Field>
              </div>

              {result && (
                <div
                  role="status"
                  data-testid="smtp-result"
                  className={cn(
                    "rounded-md border px-3 py-2 text-sm",
                    result.ok
                      ? "border-[#b9dcae] bg-[#eef7ea]"
                      : "border-[#e3a59c] bg-[#fdf0ee]",
                  )}
                >
                  <p>{result.message}</p>
                  {!result.ok && result.reply && (
                    <p className="text-muted-foreground mt-1 font-mono text-[12px] break-all">
                      {result.reply}
                    </p>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-end gap-3">
                <Field label="Send the test to" id="smtp-test-to">
                  <Input
                    id="smtp-test-to"
                    type="email"
                    className="w-64"
                    value={to}
                    disabled={!editable}
                    onChange={(e) => setTo(e.target.value)}
                  />
                </Field>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!editable || pending}
                  onClick={() => run(true)}
                >
                  Send a test email
                </Button>
                <Button
                  type="button"
                  disabled={!editable || pending}
                  onClick={() => run(false)}
                >
                  {pending ? "Testing…" : "Test and save"}
                </Button>
              </div>
              <p className="text-muted-foreground text-[13px]">
                Saving runs a test with these values first. Until it passes, the old
                settings stay in use.
              </p>
            </>
          )}
          {result && mode === "haikuform" && (
            <p role="status" className="text-muted-foreground text-sm">
              {result.message}
            </p>
          )}
        </div>
      </SettingsSection>

      {data.settings.enabled && dns && (
        <SettingsSection
          title={`${dns.domain} DNS`}
          description="Advice only: these never stop you saving."
        >
          <div className="flex flex-col gap-2" data-testid="smtp-dns">
            {(["spf", "dkim", "dmarc"] as const).map((k) => {
              const check = dns[k];
              return (
                <div key={k} className="flex flex-wrap items-start gap-2 text-sm">
                  <span
                    data-testid={`smtp-dns-${k}`}
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[12px] font-bold",
                      CHIP[check.state].tone,
                    )}
                  >
                    {CHIP[check.state].label}
                  </span>
                  <span className="w-14 font-bold uppercase">{k}</span>
                  <span className="min-w-0 flex-1">
                    {check.value && (
                      <code className="block text-[12px] break-all">{check.value}</code>
                    )}
                    {check.advice && (
                      <span className="text-muted-foreground">{check.advice}</span>
                    )}
                  </span>
                </div>
              );
            })}
            <div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!canManage || pending}
                onClick={() =>
                  start(async () => {
                    const r = await checkDnsAction();
                    if (r.ok && "dns" in r && r.dns) setDns(r.dns);
                  })
                }
              >
                Check again
              </Button>
            </div>
          </div>
        </SettingsSection>
      )}

      <SettingsSection title="Sent through this server" last={data.events.length === 0}>
        <p className="text-muted-foreground text-sm">
          Notifications, confirmations, recovery emails, portal sign-in codes and approval
          emails. Survey sends and account emails stay on Haikuform&apos;s email.
        </p>
      </SettingsSection>

      {data.events.length > 0 && (
        <SettingsSection title="Recent events" last>
          <div className="flex flex-col gap-2">
            {data.held > 0 && (
              <div className="flex items-center gap-2 text-sm">
                <span>
                  {data.held} held email{data.held === 1 ? "" : "s"}
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={!canManage || pending}
                  onClick={() =>
                    start(async () => setResult(await resendHeldAction(null)))
                  }
                >
                  Resend all held
                </Button>
              </div>
            )}
            <ul className="divide-y rounded-md border" data-testid="smtp-events">
              {data.events.map((e) => (
                <li key={e.id} className="flex items-start gap-3 px-3 py-2 text-sm">
                  <span className="text-muted-foreground w-16 shrink-0">
                    {time.format(new Date(e.at))}
                  </span>
                  <span className="min-w-0 flex-1">
                    {e.label ?? "Email"}
                    {e.reply && (
                      <span className="text-muted-foreground block font-mono text-[12px] break-all">
                        {e.reply}
                      </span>
                    )}
                  </span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[12px] font-bold",
                      KIND[e.kind]?.tone ?? "bg-[#ecebe8]",
                    )}
                  >
                    {KIND[e.kind]?.label ?? e.kind}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </SettingsSection>
      )}
    </div>
  );
}

function Field({
  label,
  id,
  hint,
  children,
}: {
  label: string;
  id: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {hint && <span className="text-muted-foreground text-[12px]">{hint}</span>}
    </div>
  );
}
