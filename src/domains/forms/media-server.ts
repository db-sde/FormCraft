import "server-only";
import {
  VIDEO_ID_PATTERNS,
  VIMEO_HASH_PATTERN,
  videoPageUrl,
  type VideoLinkFields,
  type VideoProvider,
} from "./media";

/**
 * The provider lookups behind video links (P1 spec 2): the title and
 * length from oEmbed when a link is added, and the poster the facade
 * shows. Only these fixed hosts are ever fetched, with ids already
 * checked, so nothing here can be pointed at another site. Tests set
 * VIDEO_PROVIDER_BASE to a stand-in, so they never reach the providers.
 */

const OEMBED: Record<VideoProvider, string> = {
  youtube: "https://www.youtube.com/oembed",
  vimeo: "https://vimeo.com/api/oembed.json",
  loom: "https://www.loom.com/v1/oembed",
};

/** Where a provider's poster images may come from. */
const THUMB_HOSTS: Record<VideoProvider, RegExp> = {
  youtube: /^i\d?\.ytimg\.com$/,
  vimeo: /^i\.vimeocdn\.com$/,
  loom: /^cdn\.loom\.com$/,
};

const WEEK = 7 * 24 * 60 * 60;
const TIMEOUT_MS = 3000;
const MAX_THUMB_BYTES = 2 * 1024 * 1024;

/** In tests, "https://host/path" becomes "<base>/host/path". */
function viaBase(url: string): string {
  const base = process.env.VIDEO_PROVIDER_BASE;
  if (!base) return url;
  const parsed = new URL(url);
  return `${base.replace(/\/$/, "")}/${parsed.host}${parsed.pathname}${parsed.search}`;
}

export function validVideo(video: VideoLinkFields): boolean {
  return (
    VIDEO_ID_PATTERNS[video.provider]?.test(video.videoId) === true &&
    (video.hash === undefined ||
      (video.provider === "vimeo" && VIMEO_HASH_PATTERN.test(video.hash)))
  );
}

type OEmbed = { title?: unknown; duration?: unknown; thumbnail_url?: unknown };

async function oembed(video: VideoLinkFields): Promise<OEmbed | null> {
  if (!validVideo(video)) return null;
  const q = new URLSearchParams({ url: videoPageUrl(video), format: "json" });
  try {
    const response = await fetch(viaBase(`${OEMBED[video.provider]}?${q}`), {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { accept: "application/json" },
      next: { revalidate: WEEK },
    });
    if (!response.ok) return null;
    const body = (await response.json()) as unknown;
    return body && typeof body === "object" ? (body as OEmbed) : null;
  } catch {
    return null;
  }
}

export type VideoDetails = { title?: string; durationSeconds?: number };

/** Title and length, or null when the provider couldn't confirm the
 * video (private, deleted, or the provider is slow). */
export async function fetchVideoDetails(
  video: VideoLinkFields,
): Promise<VideoDetails | null> {
  const body = await oembed(video);
  if (!body) return null;
  const title =
    typeof body.title === "string" && body.title.trim()
      ? body.title.trim().slice(0, 200)
      : undefined;
  const duration =
    typeof body.duration === "number" &&
    Number.isFinite(body.duration) &&
    body.duration > 0
      ? Math.round(body.duration)
      : undefined;
  return { title, durationSeconds: duration };
}

/** The poster image's address at the provider, checked against its own
 * image host. */
async function thumbSource(video: VideoLinkFields): Promise<string | null> {
  if (!validVideo(video)) return null;
  if (video.provider === "youtube") {
    return `https://i.ytimg.com/vi/${video.videoId}/hqdefault.jpg`;
  }
  const body = await oembed(video);
  if (typeof body?.thumbnail_url !== "string") return null;
  try {
    const url = new URL(body.thumbnail_url);
    return url.protocol === "https:" && THUMB_HOSTS[video.provider].test(url.hostname)
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

/** The poster's bytes and type, or null. */
export async function fetchVideoThumb(
  video: VideoLinkFields,
): Promise<{ body: ArrayBuffer; type: string } | null> {
  const source = await thumbSource(video);
  if (!source) return null;
  try {
    const response = await fetch(viaBase(source), {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      next: { revalidate: WEEK },
    });
    const type = response.headers.get("content-type") ?? "";
    if (!response.ok || !/^image\/(jpeg|png|webp)$/.test(type.split(";")[0].trim())) {
      return null;
    }
    const body = await response.arrayBuffer();
    if (body.byteLength === 0 || body.byteLength > MAX_THUMB_BYTES) return null;
    return { body, type: type.split(";")[0].trim() };
  } catch {
    return null;
  }
}
