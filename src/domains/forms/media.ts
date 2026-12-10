/**
 * Video or GIF on questions (P1 spec 2, phase 1): one picture, GIF or
 * video link per question, welcome screen, statement or ending.
 *
 * Video links are stored as a provider and an id, never the pasted URL,
 * so a form can only ever frame YouTube (no-cookie), Vimeo or Loom. The
 * same parser runs in the builder (instant feedback) and in the schema
 * (every save, the API included).
 */

export type VideoProvider = "youtube" | "vimeo" | "loom";
export type MediaLayout = "above" | "left" | "right" | "background";
export type VideoAspect = "16:9" | "9:16" | "4:3";

export type ParsedVideo = {
  provider: VideoProvider;
  videoId: string;
  hash?: string;
  startSeconds?: number;
  aspect: VideoAspect;
};

export const VIDEO_LINK_HELP = "Paste a YouTube, Vimeo or Loom link";

/** Hosts a form may frame for a video: nothing else (CSP frame-src). */
export const VIDEO_FRAME_ORIGINS = [
  "https://www.youtube-nocookie.com",
  "https://player.vimeo.com",
  "https://www.loom.com",
] as const;

export const GIF_MAX_BYTES = 8 * 1024 * 1024;

/** An id each provider can really have: checked on every save. */
export const VIDEO_ID_PATTERNS: Record<VideoProvider, RegExp> = {
  youtube: /^[A-Za-z0-9_-]{11}$/,
  vimeo: /^\d{1,12}$/,
  loom: /^[a-f0-9]{32}$/,
};
export const VIMEO_HASH_PATTERN = /^[a-zA-Z0-9]{1,40}$/;

/** Players that report progress, so "Hold Next until it ends" works. */
export function canHold(provider: VideoProvider): boolean {
  return provider === "youtube" || provider === "vimeo";
}

/** "42", "42s", "1m30s", "1h2m3s", "1:30" → seconds; null if not a time. */
export function parseTimeParam(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const value = raw.trim().toLowerCase();
  if (/^\d+$/.test(value)) return Number(value);
  if (/^\d+s$/.test(value)) return Number(value.slice(0, -1));
  const hms = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s)?$/.exec(value);
  if (hms && (hms[1] || hms[2] || hms[3])) {
    return Number(hms[1] ?? 0) * 3600 + Number(hms[2] ?? 0) * 60 + Number(hms[3] ?? 0);
  }
  return parseClock(value);
}

/** "1:48", "01:02:03" or "75" → seconds; null when it isn't one. */
export function parseClock(raw: string): number | null {
  const value = raw.trim();
  if (value === "") return null;
  if (/^\d+$/.test(value)) return Number(value);
  const parts = value.split(":");
  if (parts.length < 2 || parts.length > 3) return null;
  if (!parts.every((p) => /^\d+$/.test(p))) return null;
  const nums = parts.map(Number);
  if (nums.slice(1).some((n) => n > 59)) return null;
  return nums.reduce((total, n) => total * 60 + n, 0);
}

/** 108 → "1:48"; 3723 → "1:02:03". */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rest = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${rest}` : `${m}:${rest}`;
}

function toUrl(input: string): URL | null {
  const trimmed = input.trim();
  if (!trimmed || /\s/.test(trimmed)) return null;
  try {
    const url = new URL(
      /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`,
    );
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (url.username || url.password || url.port) return null;
    return url;
  } catch {
    return null;
  }
}

function start(url: URL): number | undefined {
  const fromHash = /(?:^|&)t=([^&]+)/.exec(url.hash.slice(1))?.[1];
  const value =
    parseTimeParam(url.searchParams.get("t")) ??
    parseTimeParam(url.searchParams.get("start")) ??
    parseTimeParam(fromHash);
  return value !== null && value > 0 && value <= 86_400 ? value : undefined;
}

/**
 * The provider and id of a pasted YouTube, Vimeo or Loom link, or null
 * for anything else. Google Drive and Instagram aren't supported: their
 * embeds are unreliable.
 */
export function parseVideoUrl(input: string): ParsedVideo | null {
  const url = toUrl(input);
  if (!url) return null;
  const host = url.hostname.toLowerCase().replace(/^(?:www|m)\./, "");
  const path = url.pathname.split("/").filter(Boolean);
  const ok = (video: ParsedVideo): ParsedVideo | null =>
    VIDEO_ID_PATTERNS[video.provider].test(video.videoId) &&
    (video.hash === undefined || VIMEO_HASH_PATTERN.test(video.hash))
      ? video
      : null;

  if (host === "youtube.com" || host === "youtube-nocookie.com") {
    let id: string | null = null;
    let aspect: VideoAspect = "16:9";
    if (path[0] === "watch") id = url.searchParams.get("v");
    else if (path[0] === "shorts" && path[1]) {
      id = path[1];
      aspect = "9:16";
    } else if (path[0] === "embed" && path[1]) id = path[1];
    if (!id) return null;
    return ok({ provider: "youtube", videoId: id, startSeconds: start(url), aspect });
  }
  if (host === "youtu.be" && path[0]) {
    return ok({
      provider: "youtube",
      videoId: path[0],
      startSeconds: start(url),
      aspect: "16:9",
    });
  }
  if (host === "vimeo.com" && path[0] && /^\d+$/.test(path[0])) {
    const hash = path[1] ?? url.searchParams.get("h") ?? undefined;
    return ok({
      provider: "vimeo",
      videoId: path[0],
      hash: hash || undefined,
      startSeconds: start(url),
      aspect: "16:9",
    });
  }
  if (host === "player.vimeo.com" && path[0] === "video" && path[1]) {
    return ok({
      provider: "vimeo",
      videoId: path[1],
      hash: url.searchParams.get("h") || undefined,
      startSeconds: start(url),
      aspect: "16:9",
    });
  }
  if (host === "loom.com" && (path[0] === "share" || path[0] === "embed") && path[1]) {
    // Loom share links may end in a title slug: "…/share/<slug>-<id>".
    const id = /([a-f0-9]{32})$/.exec(path[1])?.[1] ?? path[1];
    return ok({
      provider: "loom",
      videoId: id,
      startSeconds: start(url),
      aspect: "16:9",
    });
  }
  return null;
}

export type VideoLinkFields = {
  provider: VideoProvider;
  videoId: string;
  hash?: string;
  startSeconds?: number;
};

/** The player's address: the no-cookie YouTube host, Vimeo with Do Not
 * Track. `jsApi` lets the page hear progress (Hold Next). */
export function videoEmbedSrc(
  video: VideoLinkFields,
  options: { autoplay?: boolean; muted?: boolean; jsApi?: boolean; origin?: string } = {},
): string {
  const startAt = video.startSeconds ?? 0;
  const { autoplay = false, muted = false, jsApi = false } = options;
  if (video.provider === "youtube") {
    const q = new URLSearchParams({ rel: "0", playsinline: "1" });
    if (startAt) q.set("start", String(startAt));
    if (autoplay) q.set("autoplay", "1");
    if (muted) q.set("mute", "1");
    if (jsApi) {
      q.set("enablejsapi", "1");
      if (options.origin) q.set("origin", options.origin);
    }
    return `https://www.youtube-nocookie.com/embed/${video.videoId}?${q}`;
  }
  if (video.provider === "vimeo") {
    const q = new URLSearchParams({ dnt: "1" });
    if (video.hash) q.set("h", video.hash);
    if (autoplay) q.set("autoplay", "1");
    if (muted) q.set("muted", "1");
    return `https://player.vimeo.com/video/${video.videoId}?${q}${startAt ? `#t=${startAt}s` : ""}`;
  }
  const q = new URLSearchParams();
  if (startAt) q.set("t", String(startAt));
  if (autoplay) q.set("autoplay", "1");
  if (muted) q.set("muted", "1");
  const query = q.toString();
  return `https://www.loom.com/embed/${video.videoId}${query ? `?${query}` : ""}`;
}

/** Where the respondent's browser gets the poster: through Haikuform, so
 * the provider sees nothing until someone plays. */
export function videoThumbPath(video: VideoLinkFields): string {
  const base = `/api/responses/media/thumb/${video.provider}/${video.videoId}`;
  return video.hash ? `${base}?h=${encodeURIComponent(video.hash)}` : base;
}

/** The public page of a video, for the provider's oEmbed lookup. */
export function videoPageUrl(video: VideoLinkFields): string {
  if (video.provider === "youtube")
    return `https://www.youtube.com/watch?v=${video.videoId}`;
  if (video.provider === "vimeo")
    return `https://vimeo.com/${video.videoId}${video.hash ? `/${video.hash}` : ""}`;
  return `https://www.loom.com/share/${video.videoId}`;
}

export const PROVIDER_NAMES: Record<VideoProvider, string> = {
  youtube: "YouTube",
  vimeo: "Vimeo",
  loom: "Loom",
};

export type ResolvedMedia =
  | { kind: "image"; url: string; alt?: string; layout: MediaLayout }
  | { kind: "gif"; url: string; posterUrl?: string; alt?: string; layout: MediaLayout }
  | {
      kind: "video_link";
      provider: VideoProvider;
      videoId: string;
      hash?: string;
      startSeconds?: number;
      aspect: VideoAspect;
      title?: string;
      durationSeconds?: number;
      play: "tap" | "autoplay_muted";
      holdUntilEnded: boolean;
      transcript?: string;
      layout: Exclude<MediaLayout, "background">;
    };

type WithMedia = {
  type?: string;
  media?: ResolvedMedia;
  image?: { url: string; alt?: string };
  settings?: unknown;
};

/**
 * What a question, welcome screen, statement or ending shows: its
 * `media`, else the picture it had before media existed (`image` on a
 * question, `settings.imageUrl` on a welcome screen or statement).
 */
export function mediaOf(item: WithMedia): ResolvedMedia | null {
  if (item.media) return item.media;
  if (item.image?.url)
    return { kind: "image", url: item.image.url, alt: item.image.alt, layout: "above" };
  const settings = item.settings as { imageUrl?: string; imageAlt?: string } | undefined;
  if (
    (item.type === "welcome_screen" || item.type === "statement") &&
    settings?.imageUrl
  ) {
    return {
      kind: "image",
      url: settings.imageUrl,
      alt: settings.imageAlt,
      layout: "above",
    };
  }
  return null;
}

/** "(video)" or "(GIF)" after a title where no player is shown. */
export function mediaNote(item: WithMedia): string {
  const media = mediaOf(item);
  if (media?.kind === "video_link") return " (video)";
  if (media?.kind === "gif") return " (GIF)";
  return "";
}
