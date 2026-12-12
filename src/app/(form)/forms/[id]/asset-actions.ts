"use server";

import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { parseVideoUrl, VIDEO_LINK_HELP, type ParsedVideo } from "@/domains/forms/media";
import { fetchVideoDetails } from "@/domains/forms/media-server";
import { createAdminClient } from "@/lib/supabase/admin";
import { rateLimit } from "@/domains/abuse/limit";
import {
  EMBED_PROVIDERS,
  EMBED_UNSUPPORTED,
  embedKey,
  validEmbedId,
  type EmbedProvider,
} from "@/domains/forms/embeds";
import {
  checkEmbed,
  recordEmbedCheck,
  resolveEmbedLink,
  type EmbedPreview,
} from "@/domains/forms/embeds-server";

const EXTENSIONS: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/gif": "gif",
};

/**
 * A one-time upload address for an image in the builder (theme-assets).
 * Made with the signed-in user's own client, so storage's row-level
 * security decides (editors of the workspace); the browser then uploads
 * to it without needing the session, whose cookie page scripts can't
 * read (QA FC17-19). The bucket itself refuses other types and anything
 * over 5 MB.
 */
export async function themeAssetUploadAction(
  workspaceId: string,
  formId: string,
  contentType: string,
): Promise<
  | { ok: true; path: string; token: string; publicUrl: string }
  | { ok: false; message: string }
> {
  const ext = EXTENSIONS[contentType];
  if (
    !ext ||
    !z.string().uuid().safeParse(workspaceId).success ||
    !z.string().uuid().safeParse(formId).success
  ) {
    return { ok: false, message: "Use a PNG, JPEG, WebP or GIF image." };
  }
  const supabase = await createServerSupabaseClient();
  // A random, plain-ASCII name: storage refuses keys with characters like
  // the "·" in a picture option's label (QA FC4-05).
  const path = `${workspaceId}/${formId}/${crypto.randomUUID()}.${ext}`;
  const { data, error } = await supabase.storage
    .from("theme-assets")
    .createSignedUploadUrl(path);
  if (error || !data) return { ok: false, message: "The upload failed. Try again." };
  const { data: url } = supabase.storage.from("theme-assets").getPublicUrl(path);
  return { ok: true, path, token: data.token, publicUrl: url.publicUrl };
}

/**
 * A pasted video link checked on the server (P1 spec 2): the provider
 * and id it parses to (the same parser as the builder and the schema),
 * and the title and length from the provider's oEmbed. When the provider
 * can't confirm it, the link is still usable, with a warning.
 */
export async function videoLinkAction(link: string): Promise<
  | {
      ok: true;
      video: ParsedVideo;
      title?: string;
      durationSeconds?: number;
      warning?: string;
    }
  | { ok: false; message: string }
> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sign in again to add a video." };
  if (typeof link !== "string" || link.length > 2000) {
    return { ok: false, message: VIDEO_LINK_HELP };
  }
  const video = parseVideoUrl(link);
  if (!video) return { ok: false, message: VIDEO_LINK_HELP };
  const details = await fetchVideoDetails(video);
  if (!details) {
    return {
      ok: true,
      video,
      warning: "We couldn't check this video. Make sure it's public or unlisted.",
    };
  }
  return { ok: true, video, ...details };
}

/**
 * The first frame of an uploaded GIF as a PNG (P1 spec 2), shown when a
 * respondent's device asks for reduced motion. Made on the server from
 * the file already in storage; stored beside it with the editor's own
 * rights, so storage's row-level security decides.
 */
export async function gifPosterAction(
  workspaceId: string,
  formId: string,
  gifUrl: string,
): Promise<{ ok: true; posterUrl: string } | { ok: false }> {
  if (
    !z.string().uuid().safeParse(workspaceId).success ||
    !z.string().uuid().safeParse(formId).success
  ) {
    return { ok: false };
  }
  const supabase = await createServerSupabaseClient();
  const prefix = supabase.storage.from("theme-assets").getPublicUrl("").data.publicUrl;
  if (typeof gifUrl !== "string" || !gifUrl.startsWith(prefix)) return { ok: false };
  const path = decodeURIComponent(gifUrl.slice(prefix.length).replace(/^\//, ""));
  if (!new RegExp(`^${workspaceId}/${formId}/[0-9a-f-]{36}\\.gif$`).test(path)) {
    return { ok: false };
  }
  const { data: file, error } = await supabase.storage
    .from("theme-assets")
    .download(path);
  if (error || !file) return { ok: false };
  try {
    const sharp = (await import("sharp")).default;
    const png = await sharp(Buffer.from(await file.arrayBuffer()), { pages: 1 })
      .png()
      .toBuffer();
    const posterPath = path.replace(/\.gif$/, "-poster.png");
    const { error: uploadError } = await supabase.storage
      .from("theme-assets")
      .upload(posterPath, png, { contentType: "image/png", upsert: true });
    if (uploadError) return { ok: false };
    return {
      ok: true,
      posterUrl: supabase.storage.from("theme-assets").getPublicUrl(posterPath).data
        .publicUrl,
    };
  } catch {
    return { ok: false };
  }
}

export type EmbedLinkResult =
  | {
      ok: true;
      provider: EmbedProvider;
      embedId: string;
      preview: EmbedPreview;
      /** The service says it's private, deleted or age-restricted. */
      unavailable: boolean;
    }
  | { ok: false; message: string };

/**
 * A link pasted into "Media from a link" (P1 spec 13): short links and
 * Bluesky handles followed, the post checked once with the service's
 * oEmbed, and its preview (account, first line, whether there's a
 * picture) for the facade. What the check found is kept for the live
 * form and the builder's flags.
 */
export async function embedLinkAction(link: string): Promise<EmbedLinkResult> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "Sign in again to add media." };
  if (typeof link !== "string" || link.length > 2000) {
    return { ok: false, message: EMBED_UNSUPPORTED };
  }
  const limited = await rateLimit(`embed-link:${user.id}`, 60, 60_000);
  if (!limited.allowed)
    return { ok: false, message: "Too many links at once. Try again in a minute." };
  const parsed = await resolveEmbedLink(link);
  if (!parsed) return { ok: false, message: EMBED_UNSUPPORTED };
  const check = await checkEmbed(parsed.provider, parsed.embedId);
  await recordEmbedCheck(
    createAdminClient(),
    parsed.provider,
    parsed.embedId,
    check,
  ).catch(() => undefined);
  return {
    ok: true,
    provider: parsed.provider,
    embedId: parsed.embedId,
    preview: check.state === "unavailable" ? {} : check.preview,
    unavailable: check.state === "unavailable",
  };
}

/** Which of the builder's linked posts the checks found gone (keys from
 * embedKey), for its "isn't available" flags. */
export async function embedStatusAction(
  items: { provider: string; embedId: string }[],
): Promise<string[]> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || !Array.isArray(items)) return [];
  const valid = items
    .slice(0, 200)
    .filter(
      (i): i is { provider: EmbedProvider; embedId: string } =>
        typeof i?.embedId === "string" &&
        (EMBED_PROVIDERS as readonly string[]).includes(i.provider) &&
        validEmbedId(i.provider as EmbedProvider, i.embedId),
    );
  if (valid.length === 0) return [];
  const { data } = await createAdminClient()
    .from("embed_checks")
    .select("provider, embed_id")
    .eq("available", false)
    .in(
      "embed_id",
      valid.map((i) => i.embedId),
    );
  const wanted = new Set(valid.map((i) => embedKey(i.provider, i.embedId)));
  return (data ?? [])
    .map((row) => `${row.provider}:${row.embed_id}`)
    .filter((key) => wanted.has(key));
}
