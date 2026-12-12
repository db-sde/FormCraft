"use client";

import { useState } from "react";
import { Film, ImagePlus, Trash2 } from "lucide-react";
import {
  canHold,
  formatClock,
  GIF_MAX_BYTES,
  parseClock,
  parseVideoUrl,
  PROVIDER_NAMES,
  VIDEO_LINK_HELP,
  videoPageUrl,
  videoThumbPath,
  type MediaLayout,
  type ResolvedMedia,
} from "@/domains/forms/media";
import { createClient } from "@/lib/supabase/client";
import {
  embedLinkAction,
  gifPosterAction,
  themeAssetUploadAction,
  videoLinkAction,
} from "@/app/(form)/forms/[id]/asset-actions";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "cn";
import { ImageUploadField } from "./image-upload-field";
import {
  PANEL_INPUT,
  PanelField,
  PanelNote,
  SectionHead,
  Segmented,
  SwitchRow,
} from "./panel-ui";
import { EMBED_SPECS, parseEmbedUrl } from "@/domains/forms/embeds";
import type { ContentBlockV1 } from "@/domains/forms/schema/v1";

type Tab = "image" | "gif" | "video";
type VideoMedia = Extract<ResolvedMedia, { kind: "video_link" }>;

const LAYOUTS: { value: MediaLayout; label: string }[] = [
  { value: "above", label: "Above" },
  { value: "left", label: "Left" },
  { value: "right", label: "Right" },
  { value: "background", label: "Background" },
];

/** The id of the Media section, so a click on the canvas's media can
 * bring it into view. */
export const MEDIA_SECTION_ID = "panel-media";

export function scrollToMediaSettings() {
  const section = document.getElementById(MEDIA_SECTION_ID);
  section?.scrollIntoView({ block: "start", behavior: "smooth" });
}

/** A short form of the link, for the box once a video is set. */
function shownLink(media: VideoMedia): string {
  const base = videoPageUrl(media).replace(/^https:\/\/(www\.)?/, "");
  if (media.provider === "youtube") {
    return `youtu.be/${media.videoId}${media.startSeconds ? `?t=${media.startSeconds}` : ""}`;
  }
  return base;
}

/**
 * Media on a question, welcome screen, statement or ending (P1 spec 2,
 * screens video-01 and video-m2): a picture, an animated GIF or a
 * YouTube, Vimeo or Loom link. One at a time; picking another replaces
 * it.
 */
export function MediaSettings({
  media,
  onChange,
  workspaceId,
  formId,
  allowSide = true,
  onAddBlock,
}: {
  /** A link from another service (an Instagram post…) can go under the
   * title instead (P1 spec 13). Absent when there's no room. */
  onAddBlock?: (block: ContentBlockV1) => void;
  media: ResolvedMedia | null;
  onChange: (media: ResolvedMedia | undefined) => void;
  workspaceId: string;
  formId: string;
  /** Left and right layouts (not offered where they'd make no sense). */
  allowSide?: boolean;
}) {
  const [tab, setTab] = useState<Tab>(
    media?.kind === "video_link" ? "video" : media?.kind === "gif" ? "gif" : "image",
  );
  const layouts = allowSide
    ? LAYOUTS
    : LAYOUTS.filter((l) => l.value === "above" || l.value === "background");

  return (
    <>
      <div id={MEDIA_SECTION_ID} className="col-span-full scroll-mt-4">
        <SectionHead>Media</SectionHead>
      </div>
      <div
        role="tablist"
        aria-label="Media type"
        className="border-input bg-background col-span-full flex gap-0.5 rounded-[8px] border p-[3px]"
      >
        {(
          [
            ["image", "Image"],
            ["gif", "GIF"],
            ["video", "Video"],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            className={cn(
              "fc-focus h-[30px] flex-1 rounded-[5px] px-2.5 text-[13px] font-semibold max-md:h-11",
              tab === value
                ? "bg-secondary text-secondary-foreground"
                : "text-foreground hover:bg-hover-wash",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "image" && (
        <>
          <ImageUploadField
            label="Image"
            noun="an image"
            workspaceId={workspaceId}
            formId={formId}
            value={media?.kind === "image" ? media.url : undefined}
            onChange={(url) =>
              onChange(
                url
                  ? {
                      kind: "image",
                      url,
                      alt: media?.kind === "image" ? media.alt : undefined,
                      layout: media?.kind === "image" ? media.layout : "above",
                    }
                  : undefined,
              )
            }
          />
          {media?.kind === "image" && (
            <>
              <PanelField label="Image description (alt text)">
                <Input
                  className={PANEL_INPUT}
                  value={media.alt ?? ""}
                  placeholder="What the image shows, for screen readers"
                  maxLength={300}
                  onChange={(e) =>
                    onChange({ ...media, alt: e.target.value || undefined })
                  }
                />
              </PanelField>
              <LayoutPicker
                options={layouts}
                value={media.layout}
                onChange={(layout) => onChange({ ...media, layout })}
              />
            </>
          )}
        </>
      )}

      {tab === "gif" && (
        <>
          <GifUploadField
            workspaceId={workspaceId}
            formId={formId}
            value={media?.kind === "gif" ? media : null}
            onUploaded={(url, posterUrl) =>
              onChange({
                kind: "gif",
                url,
                posterUrl,
                alt: media?.kind === "gif" ? media.alt : undefined,
                layout: media?.kind === "gif" ? media.layout : "above",
              })
            }
            onRemove={() => onChange(undefined)}
          />
          {media?.kind === "gif" && (
            <>
              <PanelField
                label="Text alternative"
                hint={
                  media.alt?.trim()
                    ? "Read by screen readers."
                    : "What the GIF shows. Without it, publishing warns you."
                }
              >
                <Input
                  className={PANEL_INPUT}
                  value={media.alt ?? ""}
                  placeholder="What the GIF shows"
                  maxLength={300}
                  onChange={(e) =>
                    onChange({ ...media, alt: e.target.value || undefined })
                  }
                />
              </PanelField>
              <LayoutPicker
                options={layouts}
                value={media.layout}
                onChange={(layout) => onChange({ ...media, layout })}
              />
              <PanelNote>GIFs always loop.</PanelNote>
            </>
          )}
        </>
      )}

      {tab === "video" && (
        <VideoFields
          media={media?.kind === "video_link" ? media : null}
          onChange={onChange}
          allowSide={allowSide}
          onAddBlock={onAddBlock}
        />
      )}
    </>
  );
}

function LayoutPicker<T extends MediaLayout>({
  options,
  value,
  onChange,
}: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (layout: T) => void;
}) {
  const side = options.some((o) => o.value === "left");
  return (
    <>
      <Segmented label="Layout" value={value} options={options} onChange={onChange} />
      {side && <PanelNote>Left and right stack above the question on phones.</PanelNote>}
    </>
  );
}

function GifUploadField({
  workspaceId,
  formId,
  value,
  onUploaded,
  onRemove,
}: {
  workspaceId: string;
  formId: string;
  value: Extract<ResolvedMedia, { kind: "gif" }> | null;
  onUploaded: (url: string, posterUrl: string | undefined) => void;
  onRemove: () => void;
}) {
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    // UX only: the bucket refuses other types and anything over 8 MB.
    if (file.type !== "image/gif") {
      setError("Choose a .gif file.");
      return;
    }
    if (file.size > GIF_MAX_BYTES) {
      setError("That GIF is over 8 MB. Try a smaller one.");
      return;
    }
    setUploading(true);
    try {
      const target = await themeAssetUploadAction(workspaceId, formId, file.type).catch(
        () => null,
      );
      if (!target?.ok) {
        setError(target?.message ?? "The upload failed. Try again.");
        return;
      }
      // Uploaded as it is: re-encoding in the browser would drop the
      // animation.
      const { error: uploadError } = await createClient()
        .storage.from("theme-assets")
        .uploadToSignedUrl(target.path, target.token, file, { contentType: file.type });
      if (uploadError) {
        setError("The upload failed. Try again.");
        return;
      }
      const poster = await gifPosterAction(workspaceId, formId, target.publicUrl).catch(
        () => ({ ok: false as const }),
      );
      onUploaded(target.publicUrl, poster.ok ? poster.posterUrl : undefined);
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="col-span-full flex flex-col gap-1.5">
      <span className="text-[13.5px] font-semibold">GIF</span>
      {value ? (
        <div className="border-ink flex items-center gap-2.5 rounded-[8px] border p-2">
          {/* eslint-disable-next-line @next/next/no-img-element -- creator-uploaded Supabase Storage URL */}
          <img
            src={value.url}
            alt=""
            className="bg-muted h-10 w-14 shrink-0 rounded-[5px] object-cover"
          />
          <span className="flex min-w-0 flex-1 flex-col">
            <b className="truncate text-[13px]">Animated GIF</b>
            <span className="text-muted-foreground text-xs">
              {value.posterUrl
                ? "Still frame ready for reduced motion"
                : "No still frame"}
            </span>
          </span>
          <button
            type="button"
            aria-label="Remove GIF"
            onClick={onRemove}
            className="fc-focus hover:bg-hover-wash grid size-7 shrink-0 place-items-center rounded-sm max-md:size-11"
          >
            <Trash2 className="size-3.5" />
          </button>
        </div>
      ) : (
        <label className="border-ink hover:bg-hover-wash focus-within:shadow-focus flex cursor-pointer items-center gap-3 rounded-[8px] border border-dashed p-3">
          {uploading ? (
            <span className="border-ink size-5 shrink-0 animate-spin rounded-full border-2 border-t-transparent" />
          ) : (
            <ImagePlus className="size-5 shrink-0" />
          )}
          <span className="flex flex-col">
            <b className="text-[13.5px]">{uploading ? "Uploading…" : "Upload a GIF"}</b>
            <span className="text-muted-foreground text-xs">.gif · up to 8 MB</span>
          </span>
          <input
            type="file"
            accept="image/gif"
            className="sr-only"
            disabled={uploading}
            onChange={(e) => void handleFile(e.target.files?.[0])}
          />
        </label>
      )}
      {error && (
        <p role="alert" className="text-destructive text-xs">
          {error}
        </p>
      )}
    </div>
  );
}

function VideoFields({
  media,
  onChange,
  allowSide,
  onAddBlock,
}: {
  onAddBlock?: (block: ContentBlockV1) => void;
  media: VideoMedia | null;
  onChange: (media: ResolvedMedia | undefined) => void;
  allowSide: boolean;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const [startDraft, setStartDraft] = useState<string | null>(null);
  const shown = draft ?? (media ? shownLink(media) : "");
  // A post or track from one of the other services (P1 spec 13).
  const other = draft !== null && !parseVideoUrl(draft) ? parseEmbedUrl(draft) : null;
  const elsewhere =
    other && !["youtube", "vimeo", "loom"].includes(other.provider) ? other : null;

  async function addAsBlock(text: string) {
    if (!onAddBlock) return;
    setChecking(true);
    try {
      const result = await embedLinkAction(text).catch(() => null);
      if (!result?.ok) {
        setError(result?.message ?? "Couldn't add the link. Try again.");
        return;
      }
      onAddBlock({
        id: `blk_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`,
        kind: "embed",
        provider: result.provider,
        embedId: result.embedId,
        size: "width",
        preview: result.preview,
      });
      setDraft(null);
      setError(null);
    } finally {
      setChecking(false);
    }
  }

  async function applyLink(text: string) {
    const parsed = parseVideoUrl(text);
    if (!text.trim()) {
      setError(null);
      return;
    }
    if (!parsed) {
      setError(VIDEO_LINK_HELP);
      return;
    }
    setError(null);
    setChecking(true);
    try {
      const result = await videoLinkAction(text).catch(() => null);
      if (!result) {
        setError("Couldn't add the video. Try again.");
        return;
      }
      if (!result.ok) {
        setError(result.message);
        return;
      }
      setWarning(result.warning ?? null);
      setDraft(null);
      const { video } = result;
      onChange({
        kind: "video_link",
        provider: video.provider,
        videoId: video.videoId,
        hash: video.hash,
        startSeconds: video.startSeconds,
        aspect: video.aspect,
        title: result.title,
        durationSeconds: result.durationSeconds,
        play: media?.play ?? "tap",
        holdUntilEnded: (media?.holdUntilEnded ?? false) && canHold(video.provider),
        transcript: media?.transcript,
        layout: media?.layout ?? "above",
      });
    } finally {
      setChecking(false);
    }
  }

  return (
    <>
      <PanelField
        label="Video link"
        hint={
          error
            ? undefined
            : "YouTube, Vimeo or Loom. Nothing loads from them until someone presses play."
        }
      >
        <Input
          className={cn(PANEL_INPUT, "max-md:h-11 max-md:text-base")}
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          value={shown}
          placeholder="youtu.be/…"
          aria-invalid={error ? true : undefined}
          onChange={(e) => {
            setDraft(e.target.value);
            if (parseVideoUrl(e.target.value)) void applyLink(e.target.value);
          }}
          onBlur={() => {
            if (draft !== null) void applyLink(draft);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && draft !== null) {
              e.preventDefault();
              void applyLink(draft);
            }
          }}
        />
      </PanelField>
      {error && (
        <p role="alert" className="text-destructive col-span-full -mt-1 text-xs">
          {elsewhere
            ? `${EMBED_SPECS[elsewhere.provider].name} links can't be the main video.`
            : error}
        </p>
      )}
      {error && elsewhere && onAddBlock && draft !== null && (
        <button
          type="button"
          onClick={() => void addAsBlock(draft)}
          className="fc-focus border-input hover:bg-hover-wash col-span-full -mt-1 h-[34px] rounded-[8px] border text-[13px] font-semibold max-md:h-11"
        >
          Add it as a content block instead
        </button>
      )}
      {checking && (
        <p className="text-muted-foreground col-span-full -mt-1 text-xs">
          Checking the video…
        </p>
      )}
      {media && (
        <>
          <div
            data-testid="video-card"
            className="border-ink col-span-full flex items-center gap-2.5 rounded-[8px] border p-2"
          >
            <span className="bg-muted relative h-12 w-20 shrink-0 overflow-hidden rounded-[5px]">
              <Film
                aria-hidden
                className="text-muted-foreground absolute inset-0 m-auto size-5"
              />
              {/* eslint-disable-next-line @next/next/no-img-element -- poster proxied through Haikuform */}
              <img
                src={videoThumbPath(media)}
                alt=""
                className="absolute inset-0 size-full object-cover"
                onError={(e) => (e.currentTarget.style.display = "none")}
              />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <b className="truncate text-[13px]">
                {PROVIDER_NAMES[media.provider]}
                {media.title ? ` · “${media.title}”` : ""}
              </b>
              <span className="text-muted-foreground text-xs">
                {media.durationSeconds
                  ? formatClock(media.durationSeconds)
                  : "Length unknown"}
                {media.aspect === "9:16" ? " · upright" : ""}
              </span>
            </span>
            <button
              type="button"
              aria-label="Remove video"
              onClick={() => {
                setDraft(null);
                setWarning(null);
                onChange(undefined);
              }}
              className="fc-focus hover:bg-hover-wash grid size-7 shrink-0 place-items-center rounded-sm max-md:size-11"
            >
              <Trash2 className="size-3.5" />
            </button>
          </div>
          {warning && (
            <p role="status" className="col-span-full -mt-1 text-xs text-amber-700">
              {warning}
            </p>
          )}
          <Segmented
            label="Layout"
            value={media.layout}
            options={
              allowSide
                ? LAYOUTS.filter((l) => l.value !== "background").map((l) => ({
                    value: l.value as VideoMedia["layout"],
                    label: l.label,
                  }))
                : [{ value: "above" as const, label: "Above" }]
            }
            onChange={(layout) => onChange({ ...media, layout })}
          />
          {allowSide && (
            <PanelNote>Left and right stack above the question on phones.</PanelNote>
          )}
          <PanelField
            label="Start at"
            hint={
              startDraft !== null && parseClock(startDraft) === null && startDraft.trim()
                ? "Use minutes and seconds, like 1:05."
                : undefined
            }
          >
            <Input
              className={cn(
                PANEL_INPUT,
                "w-28 tabular-nums max-md:h-11 max-md:text-base",
              )}
              inputMode="numeric"
              value={startDraft ?? formatClock(media.startSeconds ?? 0)}
              onChange={(e) => setStartDraft(e.target.value)}
              onBlur={() => {
                if (startDraft === null) return;
                const seconds = startDraft.trim() === "" ? 0 : parseClock(startDraft);
                if (seconds !== null && seconds <= 86_400) {
                  onChange({ ...media, startSeconds: seconds || undefined });
                  setStartDraft(null);
                }
              }}
            />
          </PanelField>
          <Segmented
            label="Play"
            value={media.play}
            options={[
              { value: "tap", label: "When they press play" },
              { value: "autoplay_muted", label: "Start muted when it appears" },
            ]}
            onChange={(play) => onChange({ ...media, play })}
          />
          <SwitchRow
            label="Hold Next until the video ends"
            hint={
              canHold(media.provider)
                ? "Next unlocks after 10 s if the video can't load. They can still go back."
                : "Loom doesn't report progress, so it can't hold Next."
            }
            checked={media.holdUntilEnded}
            disabled={!canHold(media.provider)}
            onCheckedChange={(holdUntilEnded) => onChange({ ...media, holdUntilEnded })}
          />
          <PanelField label="Transcript" hint="Shown under “Show transcript”.">
            <Textarea
              rows={3}
              className="text-sm max-md:text-base"
              value={media.transcript ?? ""}
              maxLength={5000}
              placeholder="What's said in the video"
              onChange={(e) =>
                onChange({ ...media, transcript: e.target.value || undefined })
              }
            />
          </PanelField>
        </>
      )}
    </>
  );
}
