"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { AlertTriangle, Info, Plus, ShieldAlert, X } from "lucide-react";
import {
  CODE_MAX_BYTES,
  DEFAULT_ALLOWED_HOSTS,
  MAX_ALLOWED_HOSTS,
  byteLength,
  normalizeHost,
  sizeLabel,
  type CustomCode,
  type CustomCodeInput,
} from "@/domains/custom-code/rules";
import { SettingsSection } from "@/components/dashboard/account-settings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/lib/toast";
import { cn } from "cn";

type Change = { id: number; who: string; what: string; at: string };

const BOXES = [
  {
    key: "head",
    label: "In the page head",
    hint: "Tag managers, analytics and fonts: <script>, <link> and <meta> tags.",
    placeholder:
      '<!-- Google Tag Manager -->\n<script>(function(w,d,s,l,i){ … })(window,document,"script","dataLayer","GTM-XXXX");</script>',
  },
  {
    key: "afterSubmit",
    label: "After a response is submitted",
    hint: "Runs once on the ending. window.haikuform.response has the response's id and hidden fields, never the answers.",
    placeholder:
      '<script>\n  dataLayer.push({ event: "form_submitted", responseId: window.haikuform.response.id });\n</script>',
  },
  {
    key: "bodyEnd",
    label: "At the end of the page body",
    hint: "Chat widgets and other scripts that go before </body>.",
    placeholder: '<script src="https://static.hotjar.com/…"></script>',
  },
] as const;

/**
 * Settings → Custom code (P2 spec 7), for a form or the whole workspace:
 * code in the page head, after a submit and at the end of the body, and
 * the domains it may load from. It runs only on the workspace's own
 * custom domains, and its head and body code never on a form that takes
 * payments.
 */
export function CustomCodePanel({
  scope,
  initial,
  save,
  upgrade,
  canManage,
  domain,
  slug,
  takesPayments = false,
  staffOff = null,
  workspaceHasCode = false,
  trackingHref,
  changes = [],
}: {
  scope: "form" | "workspace";
  initial: CustomCode | null;
  save: (
    input: CustomCodeInput,
  ) => Promise<{ ok: true; flagged?: boolean } | { ok: false; message: string }>;
  /** Why the plan can't (null: it can). */
  upgrade: string | null;
  canManage: boolean;
  /** The workspace's verified custom domain, if any. */
  domain: string | null;
  slug?: string;
  takesPayments?: boolean;
  /** Turned off by Haikuform support. */
  staffOff?: { reason: string | null } | null;
  workspaceHasCode?: boolean;
  /** The built-in tracking settings, for the note. */
  trackingHref?: string;
  changes?: Change[];
}) {
  const [code, setCode] = useState<CustomCodeInput>(() => ({
    head: initial?.head ?? "",
    bodyEnd: initial?.bodyEnd ?? "",
    afterSubmit: initial?.afterSubmit ?? "",
    allowedHosts: initial?.allowedHosts ?? [...DEFAULT_ALLOWED_HOSTS],
    useWorkspaceCode: initial?.useWorkspaceCode ?? true,
  }));
  const [saved, setSaved] = useState(code);
  const [hostDraft, setHostDraft] = useState("");
  const [hostError, setHostError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const locked = !canManage || (upgrade !== null && !hasAny(saved));
  const dirty = JSON.stringify(code) !== JSON.stringify(saved);
  const over = BOXES.some((b) => byteLength(code[b.key]) > CODE_MAX_BYTES);

  function addHost() {
    const host = normalizeHost(hostDraft);
    if (!host) {
      setHostError("Type a domain like cdn.example.com.");
      return;
    }
    if (code.allowedHosts.includes(host)) {
      setHostDraft("");
      return;
    }
    if (code.allowedHosts.length >= MAX_ALLOWED_HOSTS) {
      setHostError(`Up to ${MAX_ALLOWED_HOSTS} domains.`);
      return;
    }
    setCode({ ...code, allowedHosts: [...code.allowedHosts, host] });
    setHostDraft("");
    setHostError(null);
  }

  function submit() {
    start(async () => {
      const result = await save(code).catch(() => null);
      if (!result) {
        toast.error("Couldn't save the code. Try again.");
        return;
      }
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      setSaved(code);
      toast.success(
        result.flagged
          ? "Saved. Part of it looks like something we check for, so our team may take a look."
          : "Saved. It runs from the next page load.",
      );
    });
  }

  return (
    <SettingsSection
      title="Custom code"
      description={
        scope === "form"
          ? "Your own tags and scripts on this form's page, for tracking and tools we don't have built in."
          : "Tags and scripts on every form in this workspace. Each form can add its own or leave these out."
      }
      wide
    >
      <div className="flex flex-col gap-5" data-testid="custom-code">
        {upgrade && (
          <p className="bg-hover-wash text-muted-foreground flex items-start gap-2 rounded-md px-3 py-2.5 text-[13px]">
            <Info aria-hidden className="mt-0.5 size-3.5 shrink-0" />
            <span>
              <span className="bg-ink text-background me-1.5 rounded-full px-2 py-0.5 text-[11px] font-bold">
                Business
              </span>
              {upgrade}
            </span>
          </p>
        )}
        {staffOff && (
          <p
            role="alert"
            className="bg-destructive/10 text-destructive flex items-start gap-2 rounded-md px-3 py-2.5 text-[13px]"
          >
            <ShieldAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" />
            <span>
              Haikuform support turned custom code off for this form, so none of it runs
              and its HTML blocks don&apos;t show.
              {staffOff.reason ? ` Their note: ${staffOff.reason}` : ""} Contact support
              to have it looked at again.
            </span>
          </p>
        )}

        <div className="flex flex-col gap-1.5 text-[13px]">
          <span className="font-semibold">Where it runs</span>
          {domain ? (
            <span className="text-muted-foreground">
              Only on your custom domain:{" "}
              <span className="text-foreground font-mono">
                {domain}
                {slug ? `/${slug}` : ""}
              </span>
              . Never on Haikuform&apos;s own address, in the builder, previews, the edit
              page or emails.
            </span>
          ) : (
            <span className="text-muted-foreground">
              Custom code runs only on your own domain, so it can&apos;t touch other
              people&apos;s forms.{" "}
              <Link href="/settings?tab=domains" className="text-foreground underline">
                Add a custom domain
              </Link>{" "}
              to use it.
            </span>
          )}
          {scope === "form" && takesPayments && (
            <span className="text-muted-foreground flex items-start gap-1.5">
              <AlertTriangle aria-hidden className="mt-0.5 size-3.5 shrink-0" />
              This form takes payments, so head and body code don&apos;t load on it.
              After-submit code still runs on the ending, once they&apos;ve paid.
            </span>
          )}
          {trackingHref && (
            <span className="text-muted-foreground">
              Google Analytics, Tag Manager, Meta, LinkedIn and TikTok are{" "}
              <Link href={trackingHref} className="text-foreground underline">
                built in
              </Link>{" "}
              and work everywhere, with the visitor&apos;s consent.
            </span>
          )}
        </div>

        {scope === "form" && (
          <div className="flex items-center justify-between gap-3">
            <Label
              htmlFor="use-workspace-code"
              className="flex flex-col items-start gap-0.5"
            >
              <span className="text-[14px] font-semibold">
                Use the workspace&apos;s code too
              </span>
              <span className="text-muted-foreground text-xs font-normal">
                {workspaceHasCode
                  ? "It runs first, then this form's."
                  : "The workspace has none yet."}
              </span>
            </Label>
            <Switch
              id="use-workspace-code"
              checked={code.useWorkspaceCode}
              disabled={locked || pending}
              onCheckedChange={(useWorkspaceCode) =>
                setCode({ ...code, useWorkspaceCode })
              }
            />
          </div>
        )}

        {BOXES.map((box) => {
          const value = code[box.key];
          const big = byteLength(value) > CODE_MAX_BYTES;
          return (
            <div key={box.key} className="flex flex-col gap-1.5">
              <div className="flex items-baseline justify-between gap-3">
                <Label htmlFor={`code-${box.key}`} className="text-[14px] font-semibold">
                  {box.label}
                </Label>
                <span
                  className={cn(
                    "text-muted-foreground shrink-0 text-xs tabular-nums",
                    big && "text-destructive font-semibold",
                  )}
                >
                  {sizeLabel(value, CODE_MAX_BYTES)}
                </span>
              </div>
              <Textarea
                id={`code-${box.key}`}
                value={value}
                rows={6}
                spellCheck={false}
                disabled={locked}
                aria-invalid={big}
                placeholder={box.placeholder}
                onChange={(e) => setCode({ ...code, [box.key]: e.target.value })}
                className="font-mono text-[12.5px] leading-[1.5]"
              />
              <span className="text-muted-foreground text-xs">{box.hint}</span>
            </div>
          );
        })}

        <div className="flex flex-col gap-2">
          <span className="text-[14px] font-semibold">Domains it can load from</span>
          <span className="text-muted-foreground text-xs">
            Scripts, pictures and requests from other sites are blocked unless their
            domain is here (subdomains included). Your own inline scripts always run.
          </span>
          <ul aria-label="Allowed domains" className="flex flex-wrap gap-1.5">
            {code.allowedHosts.map((host) => (
              <li
                key={host}
                className="bg-muted inline-flex items-center gap-1 rounded-full py-1 ps-2.5 pe-1 font-mono text-xs"
              >
                {host}
                <button
                  type="button"
                  aria-label={`Remove ${host}`}
                  disabled={locked}
                  onClick={() =>
                    setCode({
                      ...code,
                      allowedHosts: code.allowedHosts.filter((h) => h !== host),
                    })
                  }
                  className="fc-focus hover:bg-hover-wash grid size-5 place-items-center rounded-full"
                >
                  <X aria-hidden className="size-3" />
                </button>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <Input
              value={hostDraft}
              disabled={locked}
              placeholder="cdn.example.com"
              aria-label="Add a domain"
              aria-invalid={!!hostError}
              onChange={(e) => {
                setHostDraft(e.target.value);
                setHostError(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addHost();
                }
              }}
              className="h-9 max-w-xs font-mono text-[13px]"
            />
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={locked || !hostDraft.trim()}
              onClick={addHost}
            >
              <Plus aria-hidden className="size-3.5" /> Add
            </Button>
          </div>
          {hostError && (
            <span role="alert" className="text-destructive text-xs">
              {hostError}
            </span>
          )}
        </div>

        <div className="bg-hover-wash flex flex-col gap-1 rounded-md px-3 py-2.5 text-[13px]">
          <span className="font-semibold">Never runs on</span>
          <span className="text-muted-foreground">
            Haikuform&apos;s own address, the builder and previews, the page where people
            edit an answer, emails and the payment step. When this form is embedded on
            another site, it runs inside the embed and can&apos;t reach that site.
          </span>
        </div>

        {canManage && (
          <div className="flex items-center gap-3">
            <Button
              type="button"
              onClick={submit}
              disabled={!dirty || pending || over || locked}
            >
              {pending ? "Saving…" : "Save code"}
            </Button>
            {dirty && !pending && (
              <span className="text-muted-foreground text-xs">Not saved yet</span>
            )}
          </div>
        )}

        {changes.length > 0 && (
          <div className="flex flex-col gap-1.5">
            <span className="text-[14px] font-semibold">Recent changes</span>
            <ul className="flex flex-col gap-1 text-[13px]">
              {changes.map((c) => (
                <li key={c.id} className="text-muted-foreground">
                  <span className="text-foreground font-medium">{c.who}</span> {c.what} ·{" "}
                  {new Date(c.at).toLocaleString("en-GB", {
                    day: "numeric",
                    month: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </SettingsSection>
  );
}

function hasAny(code: CustomCodeInput) {
  return [code.head, code.bodyEnd, code.afterSubmit].some((c) => c.trim());
}
