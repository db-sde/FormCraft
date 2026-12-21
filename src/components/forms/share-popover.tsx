"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { Check, Copy, ExternalLink, Share2, X } from "lucide-react";
import { toast } from "@/lib/toast";
import { buildEmbedSnippet } from "@/domains/forms/embed";
import {
  Popover,
  PopoverClose,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { usePublicFormUrl } from "./live-link-actions";
import {
  AUTO_OPEN_MODES,
  buildSdkSnippet,
  EMBED_MODE_LABEL,
  parseTrigger,
  type EmbedSdkMode,
  type EmbedTrigger,
} from "@/domains/forms/embed-sdk";
import { CopyLinkField } from "./copy-link-field";
import { cn } from "cn";
import { minimumPlan, notOnPlanMessage } from "@/domains/billing/entitlements";
import { PlanLockNote } from "@/components/shared/plan-gate";
import type { ExitConfig } from "@/domains/forms/exit-intent";
import { ExitIntentSettings, type ExitStats } from "./exit-intent-settings";

type Tab = "link" | "qr" | "embed";
type EmbedMode = "standard" | "full";

/** Header "Share" (Part 4): the live link, a QR code and embed code.
 * Only offered while the form is live. */
export function SharePopover({
  formId,
  slug,
  title,
  description,
  primaryColor,
  popupEmbeds = true,
  exitIntent = false,
}: {
  formId: string;
  slug: string;
  title: string;
  description?: string;
  /** The form theme's primary colour, for the link-preview card. */
  primaryColor: string;
  /** Popup and button embeds: on every plan (pricing doc), so on unless
   * the plan says otherwise (QA FC17-15). */
  popupEmbeds?: boolean;
  /** The plan includes exit-intent popups (HF-110). */
  exitIntent?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>("link");

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="outline" className={cn("h-9 px-3", open && "bg-accent")}>
          <Share2 /> <span className="max-2xl:sr-only">Share</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="end"
        sideOffset={10}
        className="shadow-lift w-[440px] max-w-[calc(100vw-32px)] overflow-hidden rounded-lg p-0"
      >
        <div className="flex items-center justify-between px-4 pt-3.5">
          <b className="font-heading text-[17px]">Share your form</b>
          <PopoverClose
            aria-label="Close"
            className="fc-focus hover:bg-hover-wash grid size-[30px] place-items-center rounded-sm"
          >
            <X className="size-4" />
          </PopoverClose>
        </div>
        <div
          role="tablist"
          className="bg-silk mx-4 mt-3 flex gap-0.5 rounded-full p-1 dark:bg-white/10"
        >
          {(
            [
              ["link", "Link"],
              ["qr", "QR code"],
              ["embed", "Embed"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={cn(
                "fc-focus flex-1 rounded-full px-3 py-1.5 text-sm",
                tab === id
                  ? "bg-sumi font-bold text-white dark:text-[#17181c]"
                  : "text-ink-2 hover:bg-card font-medium",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex flex-col gap-3.5 p-4">
          {tab === "link" && (
            <LinkTab
              slug={slug}
              title={title}
              description={description}
              primaryColor={primaryColor}
            />
          )}
          {tab === "qr" && <ShareQr slug={slug} />}
          {tab === "embed" && (
            <ShareEmbed
              slug={slug}
              formId={formId}
              title={title}
              popupEmbeds={popupEmbeds}
              exitIntent={exitIntent}
              color={primaryColor}
            />
          )}
          <Link
            href={`/forms/${formId}/share`}
            onClick={() => setOpen(false)}
            className="text-muted-foreground hover:text-foreground self-start text-[13px] underline underline-offset-2"
          >
            More ways to share
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}

export function useCopy(): [boolean, (text: string) => Promise<boolean>] {
  const [copied, setCopied] = useState(false);
  return [
    copied,
    async (text) => {
      try {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
        return true;
      } catch {
        toast.error("Couldn't copy.", {
          description: "Select the text and copy it yourself.",
        });
        return false;
      }
    },
  ];
}

function LinkTab({
  slug,
  title,
  description,
  primaryColor,
}: {
  slug: string;
  title: string;
  description?: string;
  primaryColor: string;
}) {
  const url = usePublicFormUrl()(slug);
  return (
    <>
      <CopyLinkField slug={slug} />
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className="decoration-primary flex items-center gap-1.5 self-start text-[13.5px] font-semibold underline decoration-2 underline-offset-2"
      >
        <ExternalLink className="size-3.5" /> Open live form
      </a>
      <div className="flex flex-col gap-1.5">
        <span className="text-muted-foreground text-xs font-bold tracking-[0.08em] uppercase">
          Link preview in chat apps
        </span>
        <div className="border-border bg-field flex overflow-hidden rounded-[8px] border">
          <span className="w-1 shrink-0" style={{ background: primaryColor }} />
          <div className="flex min-w-0 flex-1 flex-col gap-[3px] px-3 py-2.5 text-[13px]">
            <b className="truncate">{title}</b>
            {description && (
              <span className="text-muted-foreground line-clamp-2">{description}</span>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

/** The live link as a QR code, with PNG and SVG downloads. */
export function ShareQr({ slug }: { slug: string }) {
  const url = usePublicFormUrl()(slug);
  const [svg, setSvg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void QRCode.toString(url, {
      type: "svg",
      margin: 1,
      color: { dark: "#17181c", light: "#ffffff" },
    }).then((s) => !cancelled && setSvg(s));
    return () => {
      cancelled = true;
    };
  }, [url]);

  function download(href: string, ext: "png" | "svg") {
    const a = document.createElement("a");
    a.href = href;
    a.download = `${slug}-qr.${ext}`;
    a.click();
  }

  return (
    <div className="flex items-center gap-4">
      <div
        aria-label={`QR code for ${url}`}
        role="img"
        className="border-ink size-[170px] shrink-0 overflow-hidden rounded-[8px] border bg-white p-1.5 [&_svg]:size-full"
        // The SVG is generated locally from our own URL by the qrcode library.
        dangerouslySetInnerHTML={svg ? { __html: svg } : undefined}
      />
      <div className="text-muted-foreground flex flex-col gap-2.5 text-[13.5px] leading-[1.45]">
        <span>Put it on posters, slides or a table tent. It opens the live form.</span>
        <Button
          size="sm"
          className="h-9 self-start"
          onClick={async () =>
            download(
              await QRCode.toDataURL(url, {
                width: 1024,
                margin: 2,
                color: { dark: "#17181c", light: "#ffffff" },
              }),
              "png",
            )
          }
        >
          Download PNG
        </Button>
        {/* Made when asked, like the PNG, so it's never greyed out with
            no reason (bug list HF-76). Every plan. */}
        <button
          type="button"
          onClick={async () => {
            const code =
              svg ??
              (await QRCode.toString(url, {
                type: "svg",
                margin: 1,
                color: { dark: "#17181c", light: "#ffffff" },
              }));
            download(
              URL.createObjectURL(new Blob([code], { type: "image/svg+xml" })),
              "svg",
            );
          }}
          className="text-foreground self-start underline underline-offset-2"
        >
          Download SVG
        </button>
      </div>
    </div>
  );
}

/** Embed code: the standard auto-resizing iframe, or full page. */
export function ShareEmbed({
  slug,
  formId,
  title,
  popupEmbeds = true,
  color = "#1f1f1f",
  themes = [],
  formUrl,
  neutral = false,
  exit,
  exitIntent = exit ? !exit.locked : false,
}: {
  slug: string;
  formId: string;
  title: string;
  /** The form's address on its custom domain, when embeds should use it. */
  formUrl?: string;
  /** White-label (P1 spec 3): code with no brand in it. */
  neutral?: boolean;
  /** The form's link themes (F-66), to embed in one of them. */
  themes?: { id: string; name: string }[];
  /** The plan includes popup / slide-in / side-tab / button embeds. */
  popupEmbeds?: boolean;
  /** The plan includes exit-intent popups (P3 spec 52, HF-110): when it
   * doesn't, the option is locked and no code with it is given. */
  exitIntent?: boolean;
  /** The form's button colour, for the launcher. */
  color?: string;
  /** Exit-intent settings (P3 spec 52), on the Share page only. */
  exit?: {
    initial: ExitConfig;
    locked: string | null;
    canEdit: boolean;
    stats: ExitStats | null;
  };
}) {
  const [mode, setMode] = useState<EmbedMode | EmbedSdkMode>("standard");
  const [label, setLabel] = useState("Open form");
  const [trigger, setTrigger] = useState<EmbedTrigger>({ kind: "click" });
  const [theme, setTheme] = useState("");
  const [copied, copy] = useCopy();
  const ownUrl = usePublicFormUrl()(slug);
  const url = formUrl ?? ownUrl;
  const origin = (() => {
    try {
      return new URL(url).origin;
    } catch {
      return "";
    }
  })();
  const code =
    mode === "standard"
      ? buildEmbedSnippet({ formUrl: url, formId, title, theme, neutral })
      : mode === "full"
        ? `<iframe src="${url}?embed=1${theme ? `&theme=${theme}` : ""}" title="${title.replace(/"/g, "&quot;")}" allow="microphone; camera" style="position:fixed;inset:0;width:100%;height:100%;border:0"></iframe>`
        : buildSdkSnippet({
            origin,
            slug,
            mode,
            // Never an exit trigger the plan doesn't include (HF-110).
            trigger: trigger.kind === "exit" && !exitIntent ? { kind: "click" } : trigger,
            label,
            color,
            theme,
            neutral,
          });
  const sdkModes: EmbedSdkMode[] = popupEmbeds
    ? ["popup", "slide-in", "side-tab", "full-page", "button"]
    : [];
  const launcher = mode !== "standard" && mode !== "full" && mode !== "inline";
  const canAutoOpen = AUTO_OPEN_MODES.includes(mode as EmbedSdkMode);

  return (
    <>
      <div className="border-border bg-background flex flex-wrap gap-0.5 self-start rounded-[8px] border p-[3px]">
        {(
          [
            ["standard", "Standard"],
            ["full", "Full page"],
            ...sdkModes.map((m) => [m, EMBED_MODE_LABEL[m]] as const),
          ] as const
        ).map(([id, text]) => (
          <button
            key={id}
            type="button"
            aria-pressed={mode === id}
            onClick={() => setMode(id)}
            className={cn(
              "fc-focus rounded-[5px] px-3 py-[5px] text-[13px] font-semibold",
              mode === id
                ? "bg-secondary text-secondary-foreground"
                : "hover:bg-hover-wash",
            )}
          >
            {text}
          </button>
        ))}
      </div>
      {!popupEmbeds && (
        <p className="text-muted-foreground text-xs">
          {notOnPlanMessage("popup_embeds")}
        </p>
      )}
      {themes.length > 0 && (
        <label className="flex items-center gap-2 text-[13px] font-semibold">
          Theme
          <select
            value={theme}
            onChange={(e) => setTheme(e.target.value)}
            className="border-input bg-field h-8 rounded-sm border px-2 text-[13px] font-normal"
          >
            <option value="">The form&apos;s own</option>
            {themes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {launcher && (
        <label className="flex items-center gap-2 text-[13px] font-semibold">
          Button text
          <input
            value={label}
            maxLength={40}
            onChange={(e) => setLabel(e.target.value)}
            className="border-input bg-field h-8 rounded-sm border px-2 font-normal"
          />
        </label>
      )}
      {canAutoOpen && (
        <div className="flex flex-wrap items-center gap-2 text-[13px] font-semibold">
          Opens
          <select
            aria-label="When it opens"
            value={trigger.kind}
            onChange={(e) =>
              setTrigger(
                e.target.value === "delay"
                  ? { kind: "delay", seconds: 5 }
                  : e.target.value === "scroll"
                    ? { kind: "scroll", percent: 50 }
                    : e.target.value === "exit"
                      ? { kind: "exit" }
                      : { kind: "click" },
              )
            }
            className="border-input bg-field h-8 rounded-sm border px-2 font-normal"
          >
            <option value="click">when the button is clicked</option>
            <option value="delay">after a delay</option>
            <option value="scroll">when the visitor scrolls</option>
            <option value="exit" disabled={!exitIntent}>
              {exitIntent
                ? "when they're about to leave"
                : `when they're about to leave (${minimumPlan("exit_intent") ?? "paid"} plan)`}
            </option>
          </select>
          {(trigger.kind === "delay" || trigger.kind === "scroll") && (
            <>
              <input
                type="number"
                aria-label={trigger.kind === "delay" ? "Seconds" : "Percent scrolled"}
                min={trigger.kind === "delay" ? 0 : 1}
                max={trigger.kind === "delay" ? 120 : 100}
                value={trigger.kind === "delay" ? trigger.seconds : trigger.percent}
                onChange={(e) =>
                  setTrigger(
                    parseTrigger(
                      `${trigger.kind}:${Math.max(0, Number(e.target.value) || 0)}`,
                    ),
                  )
                }
                className="border-input bg-field h-8 w-20 rounded-sm border px-2 font-normal"
              />
              {trigger.kind === "delay" ? "seconds" : "% down the page"}
            </>
          )}
        </div>
      )}
      {canAutoOpen && (trigger.kind === "delay" || trigger.kind === "scroll") && (
        <p className="text-muted-foreground text-xs">
          It opens on its own at most once per visit.
        </p>
      )}
      {canAutoOpen && !exitIntent && (
        <PlanLockNote
          feature="exit_intent"
          reason="Opening when they're about to leave needs a bigger plan."
        />
      )}
      {canAutoOpen &&
        exitIntent &&
        trigger.kind === "exit" &&
        (exit ? (
          <ExitIntentSettings
            formId={formId}
            slug={slug}
            embedType={
              mode === "slide-in"
                ? "slider"
                : mode === "full-page"
                  ? "full_page"
                  : "popup"
            }
            initial={exit.initial}
            locked={exit.locked}
            canEdit={exit.canEdit}
            stats={exit.stats}
          />
        ) : (
          <p className="text-muted-foreground text-xs">
            Choose when it shows (phones, how often, which pages) under{" "}
            <Link
              href={`/forms/${formId}/share?embed=1`}
              className="underline underline-offset-2"
            >
              Share → Embed
            </Link>
            .
          </p>
        ))}
      <pre className="max-h-48 overflow-auto rounded-sm bg-[#17181c] p-3 font-mono text-xs leading-[1.55] break-all whitespace-pre-wrap text-[#edebe7]">
        {code}
      </pre>
      <Button
        variant="outline"
        size="sm"
        className="h-9 self-start"
        onClick={() => void copy(code)}
      >
        {copied ? <Check /> : <Copy />}
        {copied ? "Copied" : "Copy code"}
      </Button>
    </>
  );
}
