"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Play } from "lucide-react";
import {
  canHold,
  formatClock,
  PROVIDER_NAMES,
  videoEmbedSrc,
  videoThumbPath,
  type ResolvedMedia,
} from "@/domains/forms/media";
import { cn } from "cn";
import { useRuntimeStrings } from "./runtime-strings";

type VideoMedia = Extract<ResolvedMedia, { kind: "video_link" }>;

const PLAYER_ORIGINS = new Set([
  "https://www.youtube-nocookie.com",
  "https://www.youtube.com",
  "https://player.vimeo.com",
]);
/** A player that says nothing for this long can't hold Next. */
const HOLD_FALLBACK_MS = 10_000;

function subscribeMotion(onChange: () => void) {
  const query = window.matchMedia("(prefers-reduced-motion: reduce)");
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** The device asks for less motion (GIFs show their first frame). */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(
    subscribeMotion,
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
}

const noSubscribe = () => () => undefined;

/** Muted autoplay is allowed: not on mobile data or Data Saver. */
function useAutoplayAllowed(): boolean {
  return useSyncExternalStore(
    noSubscribe,
    () => {
      const connection = (
        navigator as Navigator & { connection?: { type?: string; saveData?: boolean } }
      ).connection;
      return !(connection?.saveData || connection?.type === "cellular");
    },
    () => false,
  );
}

/** Where a GIF or picture fills the stage behind the question. */
export function backgroundOf(
  media: ResolvedMedia | null,
  reduced: boolean,
): string | null {
  if (!media || media.layout !== "background") return null;
  if (media.kind === "image") return media.url;
  if (media.kind === "gif")
    return reduced && media.posterUrl ? media.posterUrl : media.url;
  return null;
}

/**
 * Media beside or above the question (P1 spec 2). Left and right are a
 * two-column grid from 768px; on phones the wrappers are
 * `display: contents`, so the media stacks above and the answer bar
 * still sticks to the bottom (globals.css, `.fc-media-side`).
 */
export function MediaShell({
  media,
  node,
  children,
}: {
  media: ResolvedMedia | null;
  node: React.ReactNode;
  children: React.ReactNode;
}) {
  if (!media || media.layout === "background") return <>{children}</>;
  if (media.layout === "above") {
    return (
      <>
        {node}
        {children}
      </>
    );
  }
  return (
    <div className={cn("fc-media-side", media.layout === "right" && "fc-media-right")}>
      <div className="fc-media">{node}</div>
      <div className="fc-media-body">{children}</div>
    </div>
  );
}

/** Whether a layout widens the stage on desktop. */
export function isSideLayout(media: ResolvedMedia | null): boolean {
  return media?.layout === "left" || media?.layout === "right";
}

/**
 * A picture, GIF or video as respondents see it. `preview` (the builder
 * canvas) draws it without loading any player.
 */
export function QuestionMediaView({
  media,
  preview = false,
  onProgress,
  onRelease,
  onSelect,
}: {
  media: ResolvedMedia;
  preview?: boolean;
  /** Hold Next: how much has been watched, 0–1. */
  onProgress?: (share: number) => void;
  /** Hold Next: watched to the end (or the player never answered). */
  onRelease?: () => void;
  /** Builder canvas: a click selects the Media settings. */
  onSelect?: () => void;
}) {
  const reduced = useReducedMotion();
  const side = media.layout === "left" || media.layout === "right";
  if (media.kind === "video_link") {
    return (
      <VideoFacade
        media={media}
        preview={preview}
        onProgress={onProgress}
        onRelease={onRelease}
        onSelect={onSelect}
      />
    );
  }
  if (media.kind === "gif") {
    return <GifView media={media} reduced={reduced} side={side} onSelect={onSelect} />;
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- creator-uploaded Supabase Storage URL
    <img
      src={media.url}
      alt={media.alt ?? ""}
      onClick={onSelect}
      data-testid="question-media"
      className={cn(
        "fc-question-media w-full rounded-(--st-tile-br) object-contain",
        side ? "max-h-[480px]" : "max-h-56",
      )}
    />
  );
}

function GifView({
  media,
  reduced,
  side,
  onSelect,
}: {
  media: Extract<ResolvedMedia, { kind: "gif" }>;
  reduced: boolean;
  side: boolean;
  onSelect?: () => void;
}) {
  const [playAnyway, setPlayAnyway] = useState(false);
  const still = reduced && !playAnyway && !!media.posterUrl;
  const size = cn(
    "w-full rounded-(--st-tile-br) object-contain",
    side ? "max-h-[480px]" : "max-h-64",
  );
  if (still) {
    return (
      <div className="relative" data-testid="question-media">
        {/* eslint-disable-next-line @next/next/no-img-element -- creator-uploaded Supabase Storage URL */}
        <img src={media.posterUrl} alt={media.alt ?? ""} className={size} />
        <button
          type="button"
          onClick={() => setPlayAnyway(true)}
          aria-label="Play the GIF"
          className="absolute inset-0 m-auto grid size-14 place-items-center rounded-full bg-black/60 text-white"
        >
          <Play aria-hidden className="size-6 fill-current" />
        </button>
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- creator-uploaded Supabase Storage URL
    <img
      src={media.url}
      alt={media.alt ?? ""}
      onClick={onSelect}
      data-testid="question-media"
      className={size}
    />
  );
}

/** The parsed message a player posted, if it's from a player. */
function playerMessage(event: MessageEvent): Record<string, unknown> | null {
  if (!PLAYER_ORIGINS.has(event.origin)) return null;
  let data: unknown = event.data;
  if (typeof data === "string") {
    try {
      data = JSON.parse(data);
    } catch {
      return null;
    }
  }
  return data && typeof data === "object" ? (data as Record<string, unknown>) : null;
}

/**
 * A video behind a play button: the provider's poster (fetched through
 * Haikuform) until it's played, so the provider sees nothing before
 * then. Muted autoplay creates the player when the question appears;
 * leaving the question removes it, so no sound carries on.
 */
function VideoFacade({
  media,
  preview,
  onProgress,
  onRelease,
  onSelect,
}: {
  media: VideoMedia;
  preview: boolean;
  onProgress?: (share: number) => void;
  onRelease?: () => void;
  onSelect?: () => void;
}) {
  const t = useRuntimeStrings();
  const autoplayOk = useAutoplayAllowed();
  const [tapped, setTapped] = useState(false);
  const [thumbFailed, setThumbFailed] = useState(false);
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const playing = !preview && (tapped || (media.play === "autoplay_muted" && autoplayOk));
  const muted = !tapped;
  const holding = !preview && media.holdUntilEnded && canHold(media.provider);
  const shorts = media.aspect === "9:16";
  const name = PROVIDER_NAMES[media.provider];
  const label = media.title ? `${media.title} (${name} video)` : `${name} video`;

  // Hold Next: listen to the player; drop the hold if it never answers.
  const progressRef = useRef(onProgress);
  const releaseRef = useRef(onRelease);
  useEffect(() => {
    progressRef.current = onProgress;
    releaseRef.current = onRelease;
  });
  useEffect(() => {
    if (!playing || !holding) return;
    let heard = false;
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      releaseRef.current?.();
    };
    const fallback = setTimeout(() => {
      if (!heard) release();
    }, HOLD_FALLBACK_MS);
    const post = (message: unknown) => {
      const target = frameRef.current?.contentWindow;
      if (!target) return;
      const origin =
        media.provider === "youtube"
          ? "https://www.youtube-nocookie.com"
          : "https://player.vimeo.com";
      target.postMessage(JSON.stringify(message), origin);
    };
    // YouTube answers only once asked to; ask until it does.
    const knock = setInterval(() => {
      if (heard) return;
      if (media.provider === "youtube") {
        post({ event: "listening", id: 1, channel: "widget" });
        post({
          event: "command",
          func: "addEventListener",
          args: ["onStateChange"],
          id: 1,
          channel: "widget",
        });
      } else {
        post({ method: "addEventListener", value: "ended" });
        post({ method: "addEventListener", value: "timeupdate" });
      }
    }, 500);
    function onMessage(event: MessageEvent) {
      if (event.source !== frameRef.current?.contentWindow) return;
      const data = playerMessage(event);
      if (!data) return;
      heard = true;
      if (media.provider === "youtube") {
        const info = data.info as Record<string, unknown> | number | undefined;
        if (data.event === "onStateChange" && info === 0) return release();
        if (data.event === "infoDelivery" && info && typeof info === "object") {
          if (info.playerState === 0) return release();
          const at = Number(info.currentTime);
          const total = Number(info.duration);
          if (total > 0 && Number.isFinite(at)) {
            progressRef.current?.(Math.min(1, at / total));
            if (at / total >= 0.95) release();
          }
        }
        return;
      }
      if (data.event === "ready") {
        post({ method: "addEventListener", value: "ended" });
        post({ method: "addEventListener", value: "timeupdate" });
      }
      if (data.event === "ended" || data.event === "finish") return release();
      if (data.event === "timeupdate" || data.event === "playProgress") {
        const percent = Number(
          (data.data as Record<string, unknown> | undefined)?.percent,
        );
        if (Number.isFinite(percent)) {
          progressRef.current?.(Math.min(1, percent));
          if (percent >= 0.95) release();
        }
      }
    }
    window.addEventListener("message", onMessage);
    return () => {
      clearTimeout(fallback);
      clearInterval(knock);
      window.removeEventListener("message", onMessage);
    };
  }, [playing, holding, media.provider]);

  const src = playing
    ? videoEmbedSrc(media, {
        autoplay: true,
        muted,
        jsApi: holding,
        origin: typeof window === "undefined" ? undefined : window.location.origin,
      })
    : null;

  return (
    <div
      // The builder canvas is a fixed-size card: a smaller player there
      // leaves room for the question under it.
      className={cn(
        "flex w-full flex-col gap-2",
        preview && media.layout === "above" && "mx-auto max-w-[400px]",
      )}
      data-testid="question-media"
    >
      <div
        className={cn(
          "relative w-full overflow-hidden rounded-(--st-tile-br) bg-black",
          shorts && "mx-auto max-w-[320px]",
        )}
        style={{ aspectRatio: media.aspect.replace(":", " / ") }}
      >
        {src ? (
          <iframe
            ref={frameRef}
            src={src}
            title={label}
            allow="autoplay; fullscreen; picture-in-picture; encrypted-media"
            allowFullScreen
            referrerPolicy="strict-origin-when-cross-origin"
            loading="lazy"
            className="absolute inset-0 size-full border-0"
          />
        ) : (
          <button
            type="button"
            tabIndex={preview ? -1 : undefined}
            onClick={() => (preview ? onSelect?.() : setTapped(true))}
            aria-label={`Play ${label}`}
            className="group absolute inset-0 size-full"
          >
            {!thumbFailed && (
              // eslint-disable-next-line @next/next/no-img-element -- poster proxied through Haikuform
              <img
                src={videoThumbPath(media)}
                alt=""
                onError={() => setThumbFailed(true)}
                className="absolute inset-0 size-full object-cover"
              />
            )}
            <span
              aria-hidden
              className="absolute inset-0 m-auto grid size-16 place-items-center rounded-full bg-black/65 text-white transition-transform group-hover:scale-105"
            >
              <Play className="ml-1 size-7 fill-current" />
            </span>
            {(media.title || media.durationSeconds) && (
              <span
                aria-hidden
                className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-linear-to-t from-black/70 to-transparent px-3 pt-8 pb-2.5 text-left text-[13px] font-semibold text-white"
              >
                <span className="truncate">{media.title}</span>
                {media.durationSeconds ? (
                  <span className="shrink-0 rounded bg-black/60 px-1.5 py-0.5 tabular-nums">
                    {formatClock(media.durationSeconds)}
                  </span>
                ) : null}
              </span>
            )}
          </button>
        )}
      </div>
      {media.transcript && (
        <details className="text-[14px] text-(--st-muted)">
          <summary className="w-fit cursor-pointer underline underline-offset-2">
            {t.showTranscript}
          </summary>
          <p className="mt-2 whitespace-pre-line text-(--st-text)">{media.transcript}</p>
        </details>
      )}
    </div>
  );
}
