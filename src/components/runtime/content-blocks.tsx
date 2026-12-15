"use client";

import { createContext, useContext, useEffect, useState } from "react";
import {
  ArrowDown,
  ExternalLink,
  Music,
  Play,
  SquareArrowOutUpRight,
} from "lucide-react";
import {
  EMBED_SPECS,
  embedKey,
  embedPageUrl,
  embedShape,
  embedSrc,
  embedThumbPath,
  facadeLabel,
  type EmbedProvider,
} from "@/domains/forms/embeds";
import type { ContentBlockV1 } from "@/domains/forms/schema/v1";
import { cn } from "cn";
import { NoticeText } from "./range-consent-inputs";
import { HtmlBlock } from "./html-block";

/**
 * Where blocks are shown: which linked posts the daily check found gone
 * (keys from embedKey), and whether players may load (not in the
 * builder's preview, whose page doesn't allow them).
 */
export const EmbedStateContext = createContext<{
  unavailable: ReadonlySet<string>;
  live: boolean;
}>({ unavailable: new Set(), live: true });

/** The iframe's limits (P1 spec 13). */
const SANDBOX = "allow-scripts allow-same-origin allow-popups allow-presentation";
const ALLOW =
  "autoplay; encrypted-media; picture-in-picture; fullscreen; clipboard-write";

/**
 * Text, pictures, media and dividers under a question's (or an
 * ending's) title, in order, 16px apart. `recall` pipes answers into
 * text. `preview` (the builder's canvas) draws facades that never load.
 */
export function ContentBlocks({
  blocks,
  recall,
  preview = false,
  centered = false,
  className,
}: {
  blocks: ContentBlockV1[] | undefined;
  recall?: (text: string) => string;
  preview?: boolean;
  /** Endings centre their text (P1 spec 17); questions start-align. */
  centered?: boolean;
  className?: string;
}) {
  if (!blocks?.some(finished)) return null;
  return (
    <div
      data-testid="content-blocks"
      className={cn(
        "fc-blocks flex w-full min-w-0 flex-col gap-4",
        centered ? "text-center" : "text-start",
        className,
      )}
    >
      {blocks.filter(finished).map((block) => (
        <Block key={block.id} block={block} recall={recall} preview={preview} />
      ))}
    </div>
  );
}

/** A draft's block still being filled in shows nothing. */
function finished(block: ContentBlockV1): boolean {
  if (block.kind === "text") return block.text.trim() !== "";
  if (block.kind === "image") return block.url !== "";
  if (block.kind === "embed") return block.embedId !== "";
  if (block.kind === "html") return block.code.trim() !== "";
  return true;
}

function Block({
  block,
  recall,
  preview,
}: {
  block: ContentBlockV1;
  recall?: (text: string) => string;
  preview: boolean;
}) {
  switch (block.kind) {
    case "text":
      return (
        <div className="fc-block-text text-[15px] leading-relaxed text-(--st-text) [&_p]:my-0 [&_p+p]:mt-2">
          <NoticeText text={recall ? recall(block.text) : block.text} />
        </div>
      );
    case "image":
      return (
        // eslint-disable-next-line @next/next/no-img-element -- creator-uploaded Supabase Storage URL
        <img
          src={block.url}
          alt={block.alt}
          loading="lazy"
          className={cn(
            "max-h-[70vh] max-w-full rounded-(--st-tile-br) object-contain",
            block.fit === "width" ? "w-full" : "self-start",
          )}
        />
      );
    case "divider":
      return <hr className="border-0 border-t border-(--st-line)" />;
    case "embed":
      return <EmbedBlock block={block} preview={preview} />;
    case "html":
      return <HtmlBlock block={block} />;
  }
}

type EmbedBlockV1 = Extract<ContentBlockV1, { kind: "embed" }>;

/**
 * A post or player behind a facade: nothing loads from the service
 * until the respondent taps, so forms stay fast and its scripts stay off
 * until they choose. The picture comes from our own server.
 */
export function EmbedBlock({
  block,
  preview = false,
}: {
  block: EmbedBlockV1;
  preview?: boolean;
}) {
  const state = useContext(EmbedStateContext);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState(false);
  const spec = EMBED_SPECS[block.provider];
  const width = block.size === "small" ? "w-full max-w-[320px]" : "w-full";

  if (state.unavailable.has(embedKey(block.provider, block.embedId))) {
    return (
      <div
        data-testid="embed-unavailable"
        className={cn(
          width,
          "rounded-(--st-tile-br) border border-(--st-line) bg-(--st-sel) px-4 py-3 text-sm text-(--st-muted)",
        )}
      >
        <strong className="font-semibold text-(--st-text)">{spec.name}</strong>
        <span className="block">This post isn&apos;t available.</span>
      </div>
    );
  }

  if (open) return <EmbedFrame block={block} className={width} />;

  const label = facadeLabel(block.provider, block.preview);
  const shape = embedShape(block.provider, block.embedId);
  const thumb = block.preview?.thumb
    ? embedThumbPath(block.provider, block.embedId)
    : null;
  const audio = shape.kind === "audio";
  return (
    <div className={cn(width, "flex flex-col gap-1.5")} data-testid="embed-block">
      <button
        type="button"
        aria-label={label}
        data-provider={block.provider}
        onClick={() => {
          if (preview) return;
          if (!state.live) {
            setNote(true);
            return;
          }
          setOpen(true);
        }}
        className={cn(
          "group relative flex w-full overflow-hidden rounded-(--st-tile-br) border border-(--st-line) bg-(--st-sel) text-start outline-none focus-visible:ring-2 focus-visible:ring-(--st-primary)",
          audio || !thumb ? "items-center gap-3 p-3" : "flex-col",
          preview && "cursor-default",
        )}
      >
        {thumb && !audio ? (
          <span
            className={cn(
              "relative block w-full bg-black/5",
              shape.aspect === "9:16" || shape.height
                ? "aspect-[4/5] max-h-[min(70vh,420px)]"
                : "aspect-video",
            )}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- served from our own /api/responses/media/thumb */}
            <img
              src={thumb}
              alt=""
              loading="lazy"
              className="absolute inset-0 size-full object-cover"
            />
            <span
              aria-hidden
              className="absolute inset-0 m-auto grid size-14 place-items-center rounded-full bg-black/60 text-white transition-transform group-hover:scale-105"
            >
              {shape.kind === "post" ? (
                <SquareArrowOutUpRight className="size-6" />
              ) : (
                <Play className="size-6 fill-current" />
              )}
            </span>
            {/* The account and caption over the picture (media-01). */}
            <span className="absolute inset-x-0 bottom-0 flex items-center gap-2 bg-black/65 px-3 py-2 text-[13px] text-white">
              <b className="min-w-0 truncate font-semibold">
                {[block.preview?.author, block.preview?.title]
                  .filter(Boolean)
                  .join(" · ") || `${spec.name} ${spec.noun}`}
              </b>
              <span className="ms-auto shrink-0">{spec.name}</span>
            </span>
          </span>
        ) : (
          <span
            aria-hidden
            className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-(--st-tile-br) bg-(--st-primary) text-(--st-on-primary)"
          >
            {thumb ? (
              // eslint-disable-next-line @next/next/no-img-element -- served from our own /api/responses/media/thumb
              <img src={thumb} alt="" loading="lazy" className="size-full object-cover" />
            ) : audio ? (
              <Music className="size-5" />
            ) : shape.kind === "post" ? (
              <SquareArrowOutUpRight className="size-5" />
            ) : (
              <Play className="size-5 fill-current" />
            )}
          </span>
        )}
        {thumb && !audio ? null : (
          <span className="flex min-w-0 flex-col">
            <span className="truncate text-sm font-semibold text-(--st-text)">
              {block.preview?.author ?? spec.name}
            </span>
            {block.preview?.title && (
              <span className="line-clamp-2 text-[13px] text-(--st-muted)">
                {block.preview.title}
              </span>
            )}
            <span className="text-xs text-(--st-muted)">
              {spec.name} · {shape.kind === "post" ? `View ${spec.noun}` : "Play"}
            </span>
          </span>
        )}
      </button>
      <p className="text-xs text-(--st-muted)" role={note ? "status" : undefined}>
        {note
          ? `The ${spec.name} player loads on the live form.`
          : `Tap to load the ${spec.name} ${audio ? "player" : spec.kind === "post" ? spec.noun : "player"}. ${spec.name} may set cookies.`}
      </p>
    </div>
  );
}

function EmbedFrame({ block, className }: { block: EmbedBlockV1; className: string }) {
  // Only ever drawn after a tap, in the browser.
  const host = typeof window === "undefined" ? "" : window.location.hostname;
  const shape = embedShape(block.provider, block.embedId);
  const spec = EMBED_SPECS[block.provider];
  return (
    <div className={cn(className, "flex flex-col gap-1.5")} data-testid="embed-frame">
      <iframe
        src={embedSrc(block.provider, block.embedId, host)}
        title={facadeLabel(block.provider, block.preview).replace(/^(Play|View) /, "")}
        sandbox={SANDBOX}
        referrerPolicy="strict-origin-when-cross-origin"
        allow={ALLOW}
        allowFullScreen
        className={cn(
          "w-full max-w-full rounded-(--st-tile-br) border-0 bg-(--st-sel)",
          shape.aspect === "16:9" && "aspect-video",
          shape.aspect === "9:16" && "mx-auto aspect-[9/16] max-h-[70vh] w-auto",
        )}
        style={shape.height ? { height: `min(${shape.height}px, 70vh)` } : undefined}
      />
      <a
        href={embedPageUrl(block.provider, block.embedId)}
        target="_blank"
        rel="noopener noreferrer nofollow"
        className="inline-flex items-center gap-1 self-start text-xs text-(--st-muted) underline-offset-2 hover:underline"
      >
        Open on {spec.name}
        <ExternalLink aria-hidden className="size-3" />
      </a>
    </div>
  );
}

/**
 * One-at-a-time layout: when blocks push the answer below the fold, a
 * small "Answer below" arrow scrolls to it. `target` finds the answer.
 */
export function AnswerBelow({
  stepId,
  target,
  label,
}: {
  stepId: string;
  target: () => Element | null;
  label: string;
}) {
  const [hidden, setHidden] = useState<{ id: string; below: boolean }>({
    id: stepId,
    below: false,
  });
  useEffect(() => {
    const el = target();
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) =>
        setHidden({
          id: stepId,
          below: !entry.isIntersecting && entry.boundingClientRect.top > 0,
        }),
      { threshold: 0 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [stepId, target]);
  if (hidden.id !== stepId || !hidden.below) return null;
  return (
    <button
      type="button"
      data-testid="answer-below"
      onClick={() => target()?.scrollIntoView({ behavior: "smooth", block: "center" })}
      className="fixed bottom-20 left-1/2 z-20 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-(--st-line) bg-(--st-bg) px-3 py-1.5 text-[13px] font-medium text-(--st-text) shadow-md"
    >
      <ArrowDown aria-hidden className="size-3.5" />
      {label}
    </button>
  );
}

export type { EmbedProvider };
