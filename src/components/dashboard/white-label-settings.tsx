"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, FileText, Globe, Info, Lock, Mail, TriangleAlert } from "lucide-react";
import { toast } from "@/lib/toast";
import { cn } from "@/lib/utils";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
import { ImageUploadField } from "@/components/builder/image-upload-field";
import { saveWhiteLabelAction } from "@/app/(dashboard)/settings/white-label-actions";
import { defaultProductName } from "@/domains/white-label/names";
import { savedProductName } from "./white-label-name";

/** The stored settings, as the page passes them in (P1 spec 3). */
export type WhiteLabelValue = {
  enabled: boolean;
  productName: string;
  logoUrl?: string;
  markUrl?: string;
  colours: { primary: string; primaryText: string };
  supportEmail?: string;
  helpUrl?: string;
  legal?: { termsUrl?: string; privacyUrl?: string };
  applyToNewClients?: boolean;
};

// The same WCAG formula as the server's check (src/domains/white-label).
function channel(c: number) {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}
function ratioWithWhite(hex: string): number | null {
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return null;
  const n = parseInt(hex.slice(1), 16);
  const l =
    0.2126 * channel((n >> 16) & 255) +
    0.7152 * channel((n >> 8) & 255) +
    0.0722 * channel(n & 255);
  return 1.05 / (l + 0.05);
}

const card = "border-border bg-card flex flex-col gap-4 rounded-lg border p-5";
const caption = "fc-caption text-[11px]";

export function WhiteLabelSettings({
  initial,
  workspaceId,
  workspaceName,
  agencyName,
  isHome,
  customHost,
  appHost,
  emailFrom,
  clientLogin,
}: {
  /** The agency's client sign-in address (phase C), or null. */
  clientLogin?: { host: string; status: "pending" | "verified" | "error" } | null;
  initial: WhiteLabelValue | null;
  workspaceId: string;
  workspaceName: string;
  agencyName: string;
  /** The agency's own workspace (it can hand settings to new clients). */
  isHome: boolean;
  /** The workspace's first verified custom domain, if any. */
  customHost: string | null;
  /** Haikuform's own host, where forms live without a custom domain. */
  appHost: string;
  /** The domain emails go from (phase B), or null for Haikuform's. */
  emailFrom?: {
    address: string;
    status: "pending" | "verified" | "failed" | "paused";
  } | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [v, setV] = useState<WhiteLabelValue>(
    initial ?? {
      enabled: false,
      productName: defaultProductName(agencyName),
      colours: { primary: "#0F6E6A", primaryText: "#FFFFFF" },
    },
  );
  const [error, setError] = useState<{ field?: string; message: string } | null>(null);
  const [suggestion, setSuggestion] = useState<string | null>(null);
  const set = (patch: Partial<WhiteLabelValue>) => setV((c) => ({ ...c, ...patch }));
  const ratio = ratioWithWhite(v.colours.primary);
  const passes = ratio !== null && ratio >= 4.5;

  useEffect(() => () => savedProductName.set(null), []);

  function save(next: WhiteLabelValue = v) {
    setError(null);
    setSuggestion(null);
    start(async () => {
      const r = await saveWhiteLabelAction(next);
      if (!r.ok) {
        setError({ field: r.field, message: r.message });
        if (r.suggestion) setSuggestion(r.suggestion);
        toast.error(r.message, { duration: 8000 });
        return;
      }
      toast.success(
        next.enabled
          ? "Saved. Respondents see your brand."
          : "Saved. White-label is off.",
      );
      savedProductName.set(next.productName.trim());
      router.refresh();
    });
  }

  const fieldError = (field: string) =>
    error?.field === field ? (
      <p role="alert" className="text-destructive text-[13px]">
        {error.message}
      </p>
    ) : null;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="font-heading text-[24px] leading-tight font-bold">
            White-label
          </h2>
          <p className="text-muted-foreground text-[14.5px]">
            {/* No possessive on the product name: "…Forms's brand" (HF-21). */}
            Respondents and {workspaceName}&apos;s own team see the{" "}
            {v.productName ? `${v.productName} brand` : "brand you set here"}, never
            Haikuform. Agency plan.
          </p>
        </div>
        <label className="flex min-h-11 items-center gap-2.5 text-sm font-semibold">
          <Switch
            checked={v.enabled}
            disabled={pending}
            onCheckedChange={(enabled) => {
              const next = { ...v, enabled };
              setV(next);
              save(next);
            }}
            aria-label="White-label"
          />
          {v.enabled ? "On" : "Off"}
        </label>
      </div>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <form
          className={card}
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <span className={caption}>Brand</span>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wl-name">Product name</Label>
            <Input
              id="wl-name"
              value={v.productName}
              maxLength={40}
              onChange={(e) => set({ productName: e.target.value })}
              className="h-11 text-base sm:text-sm"
            />
            <p className="text-muted-foreground text-[12.5px]">
              Shown wherever &ldquo;Haikuform&rdquo; would be.
            </p>
            {fieldError("productName")}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <ImageUploadField
              label="Mark (square, 512 × 512)"
              noun="a mark"
              meta="Icon in tabs, emails and sign-in"
              workspaceId={workspaceId}
              formId="white-label"
              value={v.markUrl}
              onChange={(markUrl) => set({ markUrl })}
            />
            <ImageUploadField
              label="Logo (optional)"
              noun="a logo"
              meta="Shown 32 px high"
              workspaceId={workspaceId}
              formId="white-label"
              value={v.logoUrl}
              onChange={(logoUrl) => set({ logoUrl })}
            />
          </div>
          {fieldError("markUrl")}
          {fieldError("logoUrl")}
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="wl-colour">Button colour</Label>
              <div className="border-input focus-within:border-ink flex h-11 items-center gap-2 rounded-sm border px-2">
                <input
                  type="color"
                  aria-label="Pick a button colour"
                  value={
                    /^#[0-9a-fA-F]{6}$/.test(v.colours.primary)
                      ? v.colours.primary
                      : "#0F6E6A"
                  }
                  onChange={(e) =>
                    set({
                      colours: { ...v.colours, primary: e.target.value.toUpperCase() },
                    })
                  }
                  className="size-7 shrink-0 cursor-pointer rounded-[6px] border-0 bg-transparent p-0"
                />
                <input
                  id="wl-colour"
                  value={v.colours.primary}
                  maxLength={7}
                  onChange={(e) =>
                    set({ colours: { ...v.colours, primary: e.target.value.trim() } })
                  }
                  className="min-w-0 flex-1 bg-transparent font-mono text-base outline-none sm:text-sm"
                />
                {ratio !== null && (
                  <span
                    className={cn(
                      "flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[12px] font-semibold tabular-nums",
                      passes
                        ? "bg-[var(--alert-success-bg)] text-[var(--alert-success-fg)]"
                        : "bg-[var(--alert-error-bg)] text-[var(--alert-error-fg)]",
                    )}
                  >
                    {passes ? (
                      <Check className="size-3" />
                    ) : (
                      <TriangleAlert className="size-3" />
                    )}
                    {ratio.toFixed(1)} : 1
                  </span>
                )}
              </div>
              {!passes && ratio !== null && (
                <p className="text-[12.5px] text-[var(--alert-error-fg)]">
                  White text needs 4.5 : 1 on buttons.
                </p>
              )}
              {suggestion && (
                <Button
                  type="button"
                  variant="outline"
                  className="self-start"
                  onClick={() => {
                    set({ colours: { ...v.colours, primary: suggestion } });
                    setSuggestion(null);
                    setError(null);
                  }}
                >
                  <span
                    aria-hidden
                    className="size-4 rounded-[4px]"
                    style={{ background: suggestion }}
                  />
                  Use {suggestion}
                </Button>
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="wl-support">Support email</Label>
              <Input
                id="wl-support"
                type="email"
                value={v.supportEmail ?? ""}
                placeholder="help@youragency.com"
                onChange={(e) => set({ supportEmail: e.target.value })}
                className="h-11 text-base sm:text-sm"
              />
              {fieldError("supportEmail")}
            </div>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="wl-help">Help link</Label>
            <Input
              id="wl-help"
              type="url"
              value={v.helpUrl ?? ""}
              placeholder="https://youragency.com/help"
              onChange={(e) => set({ helpUrl: e.target.value })}
              className="h-11 font-mono text-base sm:text-sm"
            />
            <p className="text-muted-foreground text-[12.5px]">
              Where Help links go. Without one, they&apos;re hidden.
            </p>
            {fieldError("helpUrl")}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="wl-terms">Terms link</Label>
              <Input
                id="wl-terms"
                type="url"
                value={v.legal?.termsUrl ?? ""}
                placeholder="https://…"
                onChange={(e) => set({ legal: { ...v.legal, termsUrl: e.target.value } })}
                className="h-11 text-base sm:text-sm"
              />
              {fieldError("legal.termsUrl")}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="wl-privacy">Privacy link</Label>
              <Input
                id="wl-privacy"
                type="url"
                value={v.legal?.privacyUrl ?? ""}
                placeholder="https://…"
                onChange={(e) =>
                  set({ legal: { ...v.legal, privacyUrl: e.target.value } })
                }
                className="h-11 text-base sm:text-sm"
              />
              {fieldError("legal.privacyUrl")}
            </div>
          </div>
          {isHome && (
            <label className="flex min-h-11 items-start gap-2.5 text-sm">
              <Checkbox
                checked={v.applyToNewClients === true}
                onCheckedChange={(c) => set({ applyToNewClients: c === true })}
                className="mt-0.5"
              />
              <span>
                <b>Use these settings for new client workspaces</b>
                <span className="text-muted-foreground block text-[13px]">
                  Each client keeps its own copy, which you can change there.
                </span>
              </span>
            </label>
          )}
          {error && !error.field && (
            <p role="alert" className="text-destructive text-sm">
              {error.message}
            </p>
          )}
          <Button type="submit" className="self-start" disabled={pending}>
            {pending && <ButtonSpinner />} Save
          </Button>
        </form>

        <section className={card} aria-labelledby="wl-where">
          <span id="wl-where" className={caption}>
            Where it applies
          </span>
          <ul className="divide-border flex flex-col divide-y text-[14px]">
            <li className="flex items-center gap-2.5 py-3">
              <FileText className="size-4 shrink-0" />
              <span className="flex-1">
                Forms, closed and not-open pages, payment and not-found pages
              </span>
              <Status on={v.enabled} label={v.enabled ? "On" : "Off"} />
            </li>
            <li className="flex items-center gap-2.5 py-3">
              <Globe className="size-4 shrink-0" />
              <span className="flex-1">
                Respondent address{" "}
                <code className="font-mono text-[13px]">{customHost ?? appHost}</code>
              </span>
              {customHost ? (
                <Status on label="Verified" />
              ) : (
                <Link
                  href="/settings?tab=domains"
                  className="text-primary shrink-0 text-[13px] font-bold"
                >
                  Add a domain
                </Link>
              )}
            </li>
            <li className="flex items-center gap-2.5 py-3">
              <Mail className="size-4 shrink-0" />
              <span className="min-w-0 flex-1">
                Emails from{" "}
                <code className="font-mono text-[13px] break-all">
                  {emailFrom?.status === "verified" ? emailFrom.address : "our address"}
                </code>
              </span>
              {emailFrom?.status === "verified" ? (
                <Status on label="Verified" />
              ) : emailFrom ? (
                <Status
                  on={false}
                  label={
                    emailFrom.status === "paused"
                      ? "Paused"
                      : emailFrom.status === "failed"
                        ? "Failed"
                        : "Pending"
                  }
                />
              ) : (
                <a
                  href="#wl-email"
                  className="text-primary shrink-0 text-[13px] font-bold"
                >
                  Add a domain
                </a>
              )}
            </li>
            <li className="flex items-center gap-2.5 py-3">
              <Lock className="size-4 shrink-0" />
              <span className="min-w-0 flex-1">
                Client sign-in at{" "}
                <code className="font-mono text-[13px] break-all">
                  {clientLogin?.status === "verified" ? clientLogin.host : "our address"}
                </code>
              </span>
              {clientLogin?.status === "verified" ? (
                <Status on label="Verified" />
              ) : clientLogin ? (
                <Status
                  on={false}
                  label={clientLogin.status === "error" ? "Error" : "Pending"}
                />
              ) : isHome ? (
                <a
                  href="#wl-login"
                  className="text-primary shrink-0 text-[13px] font-bold"
                >
                  Add an address
                </a>
              ) : null}
            </li>
          </ul>
          {!customHost && (
            <p className="text-muted-foreground text-[13px]">
              Respondents will see {appHost} in the address bar until you add a custom
              domain.
            </p>
          )}
          <p className="flex gap-2 rounded-sm bg-[var(--alert-info-bg,#EEF3F9)] px-3 py-2.5 text-[13px]">
            <Info className="mt-0.5 size-4 shrink-0" />
            Turning this off brings Haikuform&apos;s branding back within a minute.
            Domains keep working.
          </p>
          <details className="text-[13px]">
            <summary className="cursor-pointer font-semibold">
              What still says Haikuform
            </summary>
            <p className="text-muted-foreground mt-2">
              Payment pages show your client&apos;s own business name from their Stripe or
              Razorpay account. Haikuform&apos;s{" "}
              <Link href="/legal/terms" className="underline">
                terms
              </Link>{" "}
              and{" "}
              <Link href="/legal/subprocessors" className="underline">
                sub-processor list
              </Link>{" "}
              stay available to you here, never to respondents. DNS records, response
              headers and browser extensions may name the infrastructure.
            </p>
          </details>
        </section>
      </div>

      <section className={card} aria-labelledby="wl-preview">
        <span id="wl-preview" className={caption}>
          Preview
        </span>
        <div className="grid gap-4 md:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
          <div className="border-border overflow-hidden rounded-lg border">
            <div className="bg-muted flex items-center gap-2 px-3 py-2 font-mono text-[12.5px]">
              <Lock className="size-3.5" /> {customHost ?? appHost}/site-visit
            </div>
            <div className="flex flex-col gap-3 px-6 py-8">
              <span
                className="text-[12px] font-semibold"
                style={{ color: v.colours.primary }}
              >
                1 →
              </span>
              <b className="text-[19px]">Which project would you like to visit?</b>
              <span
                className="self-start rounded-[8px] px-3.5 py-2 text-sm font-bold"
                style={{ background: v.colours.primary, color: "#FFFFFF" }}
              >
                OK
              </span>
            </div>
            <p className="border-border text-muted-foreground border-t px-3 py-2 text-[12px]">
              {v.enabled
                ? "No badge, no Haikuform in the page title, icon or link preview."
                : "White-label is off: Haikuform's name is in the page title and icon. The badge shows only on forms whose own badge switch is on."}
            </p>
          </div>
          <div className="flex flex-col gap-3">
            <span className={caption}>Browser tab</span>
            <div className="bg-muted flex items-center gap-2 rounded-sm px-3 py-2 text-[13px]">
              {v.markUrl ? (
                // eslint-disable-next-line @next/next/no-img-element -- the agency's own upload
                <img src={v.markUrl} alt="" className="size-4 rounded-[3px]" />
              ) : (
                <span className="bg-input size-4 rounded-[3px]" />
              )}
              Book a site visit
            </div>
            <span className={caption}>Link preview</span>
            <div className="rounded-sm bg-[#E7F6E7] p-2 text-[13px] text-[#17181c]">
              <b className="block">Book a site visit</b>
              <span className="text-[12px] opacity-75">
                {v.enabled ? v.productName : "Haikuform"} · {customHost ?? appHost}
              </span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

function Status({ on, label }: { on: boolean; label: string }) {
  return (
    <span
      className={cn(
        "shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-semibold",
        on
          ? "bg-[var(--alert-success-bg)] text-[var(--alert-success-fg)]"
          : "bg-muted text-muted-foreground",
      )}
    >
      {label}
    </span>
  );
}
