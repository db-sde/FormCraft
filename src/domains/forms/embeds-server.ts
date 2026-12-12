import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { FormSchemaV1 } from "./schema/v1";
import {
  EMBED_HOSTS,
  embedKey,
  embedsIn,
  embedPageUrl,
  isPending,
  parseEmbedUrl,
  toUrl,
  validEmbedId,
  type EmbedProvider,
  type ParsedEmbed,
} from "./embeds";

/**
 * The service lookups behind media blocks (P1 spec 13): following short
 * links and Bluesky handles, the preview (title, account, picture) from
 * each service's official oEmbed endpoint when a link is added, the
 * facade's picture, and whether a post is still there. Only each
 * service's own hosts are fetched, with ids already checked; a page is
 * never scraped. Tests set EMBED_PROVIDER_BASE to a stand-in, so they
 * never reach the services.
 */

const TIMEOUT_MS = 3000;
const WEEK = 7 * 24 * 60 * 60;
const MAX_THUMB_BYTES = 2 * 1024 * 1024;
const META_GRAPH = "https://graph.facebook.com/v21.0";

/** In tests, "https://host/path" becomes "<base>/host/path" (its own
 * stand-in, apart from the video one, so both suites can run at once). */
function viaBase(url: string): string {
  const base = process.env.EMBED_PROVIDER_BASE;
  if (!base) return url;
  const parsed = new URL(url);
  return `${base.replace(/\/$/, "")}/${parsed.host}${parsed.pathname}${parsed.search}`;
}

/** Instagram, Facebook and Threads previews need a Meta app token
 * ("app-id|client-token"). Without one they show the service's name. */
function metaToken(): string | null {
  return process.env.META_OEMBED_TOKEN?.trim() || null;
}

/** The oEmbed address for a post, or null when the service has none
 * that works without an account (Twitch, Apple, LinkedIn). */
function oembedUrl(provider: EmbedProvider, embedId: string): string | null {
  const page = encodeURIComponent(embedPageUrl(provider, embedId));
  const token = metaToken();
  switch (provider) {
    case "youtube":
      return `https://www.youtube.com/oembed?format=json&url=${page}`;
    case "vimeo":
      return `https://vimeo.com/api/oembed.json?url=${page}`;
    case "loom":
      return `https://www.loom.com/v1/oembed?url=${page}`;
    case "tiktok":
      return `https://www.tiktok.com/oembed?url=${page}`;
    case "spotify":
      return `https://open.spotify.com/oembed?url=${page}`;
    case "soundcloud":
      return `https://soundcloud.com/oembed?format=json&url=${page}`;
    case "x":
      return `https://publish.twitter.com/oembed?omit_script=1&dnt=true&url=${page}`;
    case "bluesky":
      return `https://embed.bsky.app/oembed?format=json&url=${page}`;
    case "reddit":
      return `https://www.reddit.com/oembed?url=${page}`;
    case "pinterest":
      return `https://www.pinterest.com/oembed.json?url=${page}`;
    case "instagram":
      return token
        ? `${META_GRAPH}/instagram_oembed?omitscript=true&url=${page}&access_token=${encodeURIComponent(token)}`
        : null;
    case "facebook":
      return token
        ? `${META_GRAPH}/${embedId.startsWith("post:") ? "oembed_post" : "oembed_video"}?omitscript=true&url=${page}&access_token=${encodeURIComponent(token)}`
        : null;
    case "threads":
      return token
        ? `https://graph.threads.net/v1.0/oembed?url=${page}&access_token=${encodeURIComponent(token)}`
        : null;
    default:
      return null;
  }
}

/** Where each service's preview pictures may come from. */
const THUMB_HOSTS: Partial<Record<EmbedProvider, RegExp>> = {
  youtube: /^i\d?\.ytimg\.com$/,
  vimeo: /^i\.vimeocdn\.com$/,
  loom: /^cdn\.loom\.com$/,
  tiktok: /^[a-z0-9-]+\.tiktokcdn(?:-us|-eu)?\.com$/,
  spotify: /^(?:i\.scdn\.co|mosaic\.scdn\.co|image-cdn-[a-z]+\.spotifycdn\.com)$/,
  soundcloud: /^i\d\.sndcdn\.com$/,
  pinterest: /^i\.pinimg\.com$/,
  instagram: /^(?:[a-z0-9-]+\.)?(?:cdninstagram\.com|fbcdn\.net)$/,
  facebook: /^(?:[a-z0-9-]+\.)?fbcdn\.net$/,
  threads: /^(?:[a-z0-9-]+\.)?(?:cdninstagram\.com|fbcdn\.net)$/,
};

type OEmbedBody = {
  title?: unknown;
  author_name?: unknown;
  thumbnail_url?: unknown;
  html?: unknown;
};

type Lookup =
  { state: "ok"; body: OEmbedBody } | { state: "unavailable" } | { state: "unknown" };

async function lookup(provider: EmbedProvider, embedId: string): Promise<Lookup> {
  if (!validEmbedId(provider, embedId)) return { state: "unavailable" };
  const url = oembedUrl(provider, embedId);
  if (!url) return { state: "unknown" };
  try {
    const response = await fetch(viaBase(url), {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { accept: "application/json" },
      next: { revalidate: WEEK },
    });
    // Private, deleted or age-restricted: the services answer 400, 401,
    // 403 or 404. Anything else (slow, rate limited) proves nothing.
    if ([400, 401, 403, 404, 410].includes(response.status)) {
      return { state: "unavailable" };
    }
    if (!response.ok) return { state: "unknown" };
    const body = (await response.json()) as unknown;
    return body && typeof body === "object"
      ? { state: "ok", body: body as OEmbedBody }
      : { state: "unknown" };
  } catch {
    return { state: "unknown" };
  }
}

function text(value: unknown, max: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const clean = value.replace(/\s+/g, " ").trim();
  return clean ? clean.slice(0, max) : undefined;
}

/** A text post's first line, from its oEmbed HTML (never rendered). */
function firstLine(html: unknown): string | undefined {
  if (typeof html !== "string") return undefined;
  const p = /<p[^>]*>([\s\S]*?)<\/p>/i.exec(html)?.[1];
  if (!p) return undefined;
  const plain = p
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/g, "'")
    .replace(/&[a-z]+;|&#\d+;/gi, " ");
  return text(plain, 200);
}

function thumbFrom(provider: EmbedProvider, body: OEmbedBody): string | null {
  if (typeof body.thumbnail_url !== "string") return null;
  const hosts = THUMB_HOSTS[provider];
  if (!hosts) return null;
  try {
    const url = new URL(body.thumbnail_url);
    return url.protocol === "https:" && hosts.test(url.hostname) ? url.toString() : null;
  } catch {
    return null;
  }
}

export type EmbedPreview = { title?: string; author?: string; thumb?: boolean };

export type EmbedCheck =
  | { state: "ok"; preview: EmbedPreview }
  | { state: "unavailable" }
  /** The service has no lookup, or didn't answer: assumed fine. */
  | { state: "unknown"; preview: EmbedPreview };

/** Whether the post is there, and its preview. */
export async function checkEmbed(
  provider: EmbedProvider,
  embedId: string,
): Promise<EmbedCheck> {
  const result = await lookup(provider, embedId);
  if (result.state === "unavailable") return { state: "unavailable" };
  if (result.state === "unknown")
    return { state: "unknown", preview: fallbackPreview(provider, embedId) };
  const { body } = result;
  const author = text(body.author_name, 100);
  const title =
    provider === "x" || provider === "bluesky" || provider === "threads"
      ? firstLine(body.html)
      : text(body.title, 200);
  return {
    state: "ok",
    preview: {
      title,
      author: author && provider !== "spotify" ? withAt(provider, author) : author,
      thumb: thumbFrom(provider, body) ? true : undefined,
    },
  };
}

/** Accounts read "@name" on services that use handles. */
function withAt(provider: EmbedProvider, author: string): string {
  return ["instagram", "tiktok", "x", "threads"].includes(provider) &&
    /^[A-Za-z0-9._]+$/.test(author)
    ? `@${author}`
    : author;
}

/** What the link itself says, when the service can't be asked. */
function fallbackPreview(provider: EmbedProvider, embedId: string): EmbedPreview {
  if (provider === "threads") return { author: `@${embedId.split("/")[0]}` };
  if (provider === "x") return { author: `@${embedId.split("/")[0]}` };
  if (provider === "twitch" && embedId.startsWith("channel:"))
    return { author: embedId.slice("channel:".length) };
  if (provider === "reddit") return { author: `r/${embedId.split("/")[0]}` };
  return {};
}

/** The preview picture's bytes and type, or null. */
export async function fetchEmbedThumb(
  provider: EmbedProvider,
  embedId: string,
): Promise<{ body: ArrayBuffer; type: string } | null> {
  const result = await lookup(provider, embedId);
  if (result.state !== "ok") return null;
  const source = thumbFrom(provider, result.body);
  if (!source) return null;
  try {
    const response = await fetch(viaBase(source), {
      signal: AbortSignal.timeout(TIMEOUT_MS),
      next: { revalidate: WEEK },
    });
    const type = (response.headers.get("content-type") ?? "").split(";")[0].trim();
    if (!response.ok || !/^image\/(jpeg|png|webp)$/.test(type)) return null;
    const body = await response.arrayBuffer();
    if (body.byteLength === 0 || body.byteLength > MAX_THUMB_BYTES) return null;
    return { body, type };
  } catch {
    return null;
  }
}

/**
 * A pasted link as a stored block's provider and id: short links are
 * followed (only ever to the same service's domains, at most five
 * hops), and a Bluesky handle becomes its account's id. Null for
 * anything else.
 */
export async function resolveEmbedLink(input: string): Promise<ParsedEmbed | null> {
  const parsed = parseEmbedUrl(input);
  if (!parsed) return null;
  if (!isPending(parsed)) return parsed;
  if (parsed.pending === "handle") return resolveBlueskyHandle(input);
  let url = toUrl(input);
  for (let hop = 0; url && hop < 5; hop += 1) {
    let response: Response;
    try {
      response = await fetch(viaBase(url.toString()), {
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      return null;
    }
    const location = response.headers.get("location");
    if (response.status < 300 || response.status >= 400 || !location) return null;
    let next: URL;
    try {
      next = new URL(location, url);
    } catch {
      return null;
    }
    if (next.protocol !== "https:" || !EMBED_HOSTS[parsed.provider].test(next.hostname)) {
      return null;
    }
    const again = parseEmbedUrl(next.toString());
    if (!again) return null;
    if (!isPending(again)) return again.provider === parsed.provider ? again : null;
    url = next;
  }
  return null;
}

async function resolveBlueskyHandle(input: string): Promise<ParsedEmbed | null> {
  const url = toUrl(input);
  const path = url?.pathname.split("/").filter(Boolean) ?? [];
  const [handle, rkey] = [path[1], path[3]];
  if (!handle || !rkey) return null;
  try {
    const response = await fetch(
      viaBase(
        `https://public.api.bsky.app/xrpc/com.atproto.identity.resolveHandle?handle=${encodeURIComponent(handle)}`,
      ),
      { signal: AbortSignal.timeout(TIMEOUT_MS) },
    );
    if (!response.ok) return null;
    const body = (await response.json()) as { did?: unknown };
    if (typeof body.did !== "string") return null;
    const parsed = parseEmbedUrl(`https://bsky.app/profile/${body.did}/post/${rkey}`);
    return parsed && !isPending(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

type Admin = SupabaseClient<Database>;

/** Keys (embedKey) of a form's posts the checks found gone. */
export async function unavailableEmbeds(
  admin: Admin,
  schema: FormSchemaV1,
): Promise<string[]> {
  const embeds = embedsIn(schema);
  if (embeds.length === 0) return [];
  const { data, error } = await admin
    .from("embed_checks")
    .select("provider, embed_id")
    .eq("available", false)
    .in(
      "embed_id",
      embeds.map((e) => e.embedId),
    );
  if (error || !data) return [];
  const wanted = new Set(embeds.map((e) => embedKey(e.provider, e.embedId)));
  return data
    .map((row) => `${row.provider}:${row.embed_id}`)
    .filter((key) => wanted.has(key));
}

/** Records what a check found. "unknown" changes nothing. */
export async function recordEmbedCheck(
  admin: Admin,
  provider: EmbedProvider,
  embedId: string,
  check: EmbedCheck,
): Promise<void> {
  if (check.state === "unknown") return;
  await admin.from("embed_checks").upsert({
    provider,
    embed_id: embedId,
    available: check.state === "ok",
    checked_at: new Date().toISOString(),
  });
}

/**
 * The daily check (retention cron): every linked post in a published
 * form, oldest check first, a few at a time so a service isn't flooded.
 * Checks older than 30 days for posts no form uses any more are
 * dropped.
 */
export async function recheckPublishedEmbeds(
  admin: Admin,
  { limit = 300 }: { limit?: number } = {},
): Promise<{ checked: number; unavailable: number }> {
  // Each live form's newest published version.
  const { data: versions, error } = await admin
    .from("form_versions")
    .select("form_id, schema, forms!inner(deleted_at)")
    .eq("status", "published")
    .is("forms.deleted_at", null)
    .order("published_at", { ascending: false })
    .limit(5000);
  if (error) throw error;
  const seen = new Set<string>();
  const embeds = new Map<string, { provider: EmbedProvider; embedId: string }>();
  for (const version of versions ?? []) {
    if (seen.has(version.form_id)) continue;
    seen.add(version.form_id);
    if (!JSON.stringify(version.schema).includes('"embed"')) continue;
    const parsed = FormSchemaV1.safeParse(version.schema);
    if (!parsed.success) continue;
    for (const e of embedsIn(parsed.data)) embeds.set(embedKey(e.provider, e.embedId), e);
  }
  // Oldest (or never) checked first.
  const { data: known } = await admin
    .from("embed_checks")
    .select("provider, embed_id, checked_at");
  const checkedAt = new Map(
    (known ?? []).map((row) => [`${row.provider}:${row.embed_id}`, row.checked_at]),
  );
  const queue = [...embeds.entries()]
    .sort(([a], [b]) => (checkedAt.get(a) ?? "").localeCompare(checkedAt.get(b) ?? ""))
    .slice(0, limit);
  let checked = 0;
  let unavailable = 0;
  for (let i = 0; i < queue.length; i += 5) {
    await Promise.all(
      queue.slice(i, i + 5).map(async ([, e]) => {
        const check = await checkEmbed(e.provider, e.embedId);
        await recordEmbedCheck(admin, e.provider, e.embedId, check);
        checked += 1;
        if (check.state === "unavailable") unavailable += 1;
      }),
    );
  }
  const stale = [...checkedAt.keys()].filter((key) => !embeds.has(key));
  const cutoff = new Date(Date.now() - 30 * 86_400_000).toISOString();
  for (const key of stale) {
    const at = checkedAt.get(key);
    if (at && at < cutoff) {
      const i = key.indexOf(":");
      await admin
        .from("embed_checks")
        .delete()
        .eq("provider", key.slice(0, i))
        .eq("embed_id", key.slice(i + 1));
    }
  }
  return { checked, unavailable };
}
