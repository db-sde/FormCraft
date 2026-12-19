"use client";

import Link from "next/link";
import { useState, useSyncExternalStore } from "react";
import { Check, ChevronRight, Mail, MessageCircle, QrCode, Share2 } from "lucide-react";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { toast } from "@/lib/toast";
import { usePublicFormUrl } from "./live-link-actions";
import { ShareQr } from "./share-popover";
import { cn } from "cn";

const noSubscribe = () => () => {};

/** Whether this browser has a system share sheet (most phones do). */
function useCanShare(): boolean {
  return useSyncExternalStore(
    noSubscribe,
    () => typeof navigator !== "undefined" && typeof navigator.share === "function",
    () => false,
  );
}

/** The link, with a Copy button that says when it worked. */
export function CopyLinkRow({ slug }: { slug: string }) {
  const url = usePublicFormUrl()(slug);
  const [copied, setCopied] = useState(false);
  return (
    <div className="border-input flex h-[52px] items-center gap-2 rounded-[12px] border pr-1.5 pl-3.5">
      <span className="min-w-0 flex-1 truncate text-[15px]">
        {url.replace(/^https?:\/\//, "")}
      </span>
      <button
        type="button"
        onClick={() =>
          void navigator.clipboard.writeText(url).then(
            () => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1600);
            },
            () =>
              toast.error("Couldn't copy.", {
                description: "Select the link and copy it yourself.",
              }),
          )
        }
        className="fc-focus bg-secondary text-secondary-foreground hover:bg-secondary-hover flex h-11 shrink-0 items-center gap-1.5 rounded-full px-4 text-[14px] font-bold"
      >
        {copied ? (
          <>
            <Check className="size-4" /> Copied
          </>
        ) : (
          "Copy"
        )}
      </button>
    </div>
  );
}

/**
 * Sending the live link from a phone (phone fixes P1-6): WhatsApp first
 * and full width, then the system share sheet ("More apps", only where
 * the browser has one), a QR code and email.
 */
export function ShareNow({ slug, title }: { slug: string; title: string }) {
  const url = usePublicFormUrl()(slug);
  const canShare = useCanShare();
  const [qr, setQr] = useState(false);
  const tile =
    "fc-focus border-border bg-card hover:bg-hover-wash flex h-[76px] flex-col items-center justify-center gap-1.5 rounded-[14px] border text-[13px] font-medium";
  return (
    <div className="flex flex-col gap-3">
      <a
        href={`https://wa.me/?text=${encodeURIComponent(url)}`}
        target="_blank"
        rel="noreferrer"
        className="fc-focus flex h-14 items-center justify-center gap-2.5 rounded-full bg-[#1A6B43] text-[17px] font-bold text-white hover:bg-[#155a37]"
      >
        <MessageCircle className="size-[22px]" /> Send on WhatsApp
      </a>
      <div className={cn("grid gap-2", canShare ? "grid-cols-3" : "grid-cols-2")}>
        {canShare && (
          <button
            type="button"
            className={tile}
            onClick={() =>
              void navigator.share({ title, url }).catch(() => {
                // Closed without sharing: nothing to say.
              })
            }
          >
            <Share2 className="size-[22px]" /> More apps
          </button>
        )}
        <button
          type="button"
          aria-expanded={qr}
          className={cn(tile, qr && "border-ink bg-accent")}
          onClick={() => setQr((on) => !on)}
        >
          <QrCode className="size-[22px]" /> QR code
        </button>
        <a
          className={tile}
          href={`mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(url)}`}
        >
          <Mail className="size-[22px]" /> Email
        </a>
      </div>
      {qr && (
        <div className="border-border flex flex-col items-center gap-3 rounded-[14px] border p-3">
          <ShareQr slug={slug} />
        </div>
      )}
    </div>
  );
}

/**
 * What a phone shows after Publish (phone fixes P1-6): it's live, the
 * link with Copy, the ways to send it, and the website embed one row
 * away (no code on the phone unless asked for).
 */
export function PublishedSheet({
  open,
  onOpenChange,
  formId,
  slug,
  title,
  republished,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  formId: string;
  slug: string;
  title: string;
  /** The changes to a live form went out (not the first publish). */
  republished: boolean;
}) {
  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title={republished ? "Your changes are live" : "Your form is live"}
      description={
        republished
          ? `Everyone who opens ${title} now sees the new version.`
          : `${title} is ready for answers. Send it where your people are.`
      }
      footer={
        <button
          type="button"
          onClick={() => onOpenChange(false)}
          className="fc-focus bg-background hover:bg-hover-wash flex h-12 w-full items-center justify-center rounded-full text-[15px] font-bold"
        >
          Done
        </button>
      }
    >
      <CopyLinkRow slug={slug} />
      <ShareNow slug={slug} title={title} />
      <Link
        href={`/forms/${formId}/share?embed=1`}
        className="fc-focus border-border flex min-h-14 items-center justify-between gap-3 border-t px-1 pt-2"
      >
        <span className="flex flex-col">
          <span className="text-[15px] font-medium">Put it on your website</span>
          <span className="text-muted-foreground text-[13px]">
            Embed code, popup or button
          </span>
        </span>
        <ChevronRight className="text-muted-foreground size-5" />
      </Link>
    </BottomSheet>
  );
}
