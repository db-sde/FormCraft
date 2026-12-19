"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { X } from "lucide-react";
import { cn } from "cn";
import { LogoMark } from "@/components/app-shell/brand";
import type { CardWords } from "@/domains/flywheel/headlines";
import { madeWithHref, makeHref, referrerDomain } from "@/domains/flywheel/links";

/**
 * Haikuform's branding on a live form (growth flywheel v1): the badge on
 * every page and, on Free forms, the "Make one like this" card. Decided
 * on the server (domains/flywheel/branding.ts) and handed to the runtime;
 * the builder, its Preview and look-only embeds never get one.
 * Always Haikuform's own look, never the form's theme.
 */
export type MadeWith = {
  formId: string;
  /** The form's category (`t` on the links). */
  category: string | null;
  /** Inside an embed: the badge's link says so and stays in the frame. */
  embedded: boolean;
  /** The form's background is dark: the dark badge. */
  dark: boolean;
  /** Free forms: the card's template and words. */
  card: { templateSlug: string; words: CardWords } | null;
};

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/$/, "");
/** Hidden for one form only (D-2): `haikuform:make-card-hidden:<formId>`.
 * The old browser-wide key is ignored. */
const dismissedKey = (formId: string) => `haikuform:make-card-hidden:${formId}`;

type ClientEvent = "badge_view" | "endcard_view" | "endcard_click" | "endcard_dismiss";

/** Product analytics for the flywheel: ids only, best effort. */
export function sendFlywheelEvent(
  event: ClientEvent,
  formId: string,
  src: "badge" | "embed" | "endcard" | "closed",
) {
  try {
    const body = JSON.stringify({ event, formId, src });
    // text/plain: no preflight, and it survives the page going away.
    const blob = new Blob([body], { type: "text/plain" });
    if (!navigator.sendBeacon?.("/api/flywheel/event", blob)) {
      void fetch("/api/flywheel/event", { method: "POST", body, keepalive: true }).catch(
        () => {},
      );
    }
  } catch {
    // Never breaks the form.
  }
}

const noSubscribe = () => () => {};

/** The page the embed sits on (its referrer), for `ref`. */
function useEmbedReferrer(embedded: boolean): string | null {
  return useSyncExternalStore(
    noSubscribe,
    () => (embedded ? referrerDomain(document.referrer) : null),
    () => null,
  );
}

/**
 * "Made with Haikuform". Desktop: fixed bottom right, 20 px in. Phone
 * (under 640 px): in the page under the content, centred, never fixed,
 * so it can't cover the answer bar or the keyboard. After the form's
 * content in reading order.
 */
export function MadeWithBadge({ madeWith }: { madeWith: MadeWith }) {
  const ref = useEmbedReferrer(madeWith.embedded);
  const src = madeWith.embedded ? "embed" : "badge";
  // One page view in ten is counted, once per page load.
  useEffect(() => {
    if (Math.random() < 0.1) sendFlywheelEvent("badge_view", madeWith.formId, src);
  }, [madeWith.formId, src]);
  return (
    <div
      data-testid="made-with-badge"
      className="flex shrink-0 justify-center pt-6 pb-2 sm:fixed sm:right-5 sm:bottom-5 sm:z-20 sm:p-0"
    >
      <a
        href={madeWithHref(APP_URL, {
          formId: madeWith.formId,
          category: madeWith.category,
          src,
          referrerDomain: ref,
        })}
        target="_blank"
        rel="noopener"
        aria-label="Made with Haikuform, opens in a new tab"
        className={cn(
          "flex h-8 items-center gap-1.5 rounded-full border px-3 font-sans text-[12px] whitespace-nowrap shadow-[0_1px_3px_rgb(0_0_0/0.08)] focus-visible:outline-2 focus-visible:outline-offset-2",
          madeWith.dark
            ? "border-white/15 bg-[#17181c] text-[#f4f3ef] focus-visible:outline-white"
            : "border-[#e3e1db] bg-white text-[#3d3d3a] focus-visible:outline-[#17181c]",
        )}
      >
        <LogoMark size={14} />
        <span>
          Made with{" "}
          <strong
            className={cn("font-bold", madeWith.dark ? "text-white" : "text-[#17181c]")}
          >
            Haikuform
          </strong>
        </span>
      </a>
    </div>
  );
}

function subscribeStorage(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

function readDismissed(formId: string): boolean {
  try {
    return localStorage.getItem(dismissedKey(formId)) === "1";
  } catch {
    return false;
  }
}

/**
 * "Make one like this" (screens 02, 03 and 05): a template of the same
 * kind as the form, opened in a new tab with no account. On the thank-you
 * page it fades in 600 ms after the creator's message and has a × that
 * hides it for this person on this form (D-2); on closed and full pages it shows straight
 * away, with no ×.
 */
export function MakeOneCard({
  madeWith,
  place,
}: {
  madeWith: MadeWith;
  place: "endcard" | "closed";
}) {
  const card = madeWith.card;
  const dismissed = useSyncExternalStore(
    subscribeStorage,
    () => readDismissed(madeWith.formId),
    () => true,
  );
  const [hidden, setHidden] = useState(false);
  const [shown, setShown] = useState(place === "closed");
  useEffect(() => {
    if (place !== "endcard") return;
    const timer = setTimeout(() => setShown(true), 600);
    return () => clearTimeout(timer);
  }, [place]);
  const visible = !!card && shown && !hidden && (place === "closed" || !dismissed);
  useEffect(() => {
    if (visible) sendFlywheelEvent("endcard_view", madeWith.formId, place);
  }, [visible, madeWith.formId, place]);
  if (!card || hidden || (place === "endcard" && dismissed)) return null;

  const closed = place === "closed";
  return (
    <aside
      data-testid="make-one-card"
      aria-label="Made with Haikuform"
      className={cn(
        "relative mt-6 w-full max-w-[520px] rounded-[14px] border border-[#e3e1db] bg-[#f3f2ee] p-5 text-left font-sans text-[#17181c] transition-opacity duration-500 motion-reduce:transition-none",
        shown ? "opacity-100" : "pointer-events-none opacity-0",
      )}
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p className="flex items-center gap-1.5 text-[12px] text-[#6b6a66]">
            <LogoMark size={14} />
            {closed ? "Haikuform" : "This form was made with Haikuform"}
          </p>
          <p className="pr-6 text-[15px] font-bold sm:pr-0">
            {closed ? card.words.closedTitle : card.words.endcard}
          </p>
          <p className="text-[13px] text-[#5d5c58]">
            {closed
              ? card.words.closedBody
              : "Start from this same layout. Free, no sign-up to try it."}
          </p>
        </div>
        <a
          href={makeHref(APP_URL, {
            templateSlug: card.templateSlug,
            formId: madeWith.formId,
            src: place,
          })}
          target="_blank"
          rel="noopener"
          onClick={() => sendFlywheelEvent("endcard_click", madeWith.formId, place)}
          className="flex h-10 shrink-0 items-center justify-center rounded-[10px] border border-[#17181c] bg-white px-4 text-[13px] font-bold whitespace-nowrap text-[#17181c] hover:bg-[#fafaf8] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#17181c] sm:mr-7"
        >
          {closed ? "Make one free" : "Make one like this"}
          <span className="sr-only"> (opens in a new tab)</span>
        </a>
      </div>
      {!closed && (
        <button
          type="button"
          aria-label="Hide this"
          onClick={() => {
            setHidden(true);
            try {
              localStorage.setItem(dismissedKey(madeWith.formId), "1");
            } catch {
              // Private mode: hidden for this page only.
            }
            sendFlywheelEvent("endcard_dismiss", madeWith.formId, place);
          }}
          className="absolute top-3 right-3 flex size-8 items-center justify-center rounded-full text-[#6b6a66] hover:bg-black/5 focus-visible:outline-2 focus-visible:outline-[#17181c]"
        >
          <X className="size-4" />
        </button>
      )}
    </aside>
  );
}
