import { NextResponse, type NextRequest } from "next/server";
import { fetchVideoThumb } from "@/domains/forms/media-server";
import type { VideoProvider } from "@/domains/forms/media";
import {
  EMBED_PROVIDERS,
  validEmbedId,
  type EmbedProvider,
} from "@/domains/forms/embeds";
import { fetchEmbedThumb } from "@/domains/forms/embeds-server";

const PROVIDERS = new Set<VideoProvider>(["youtube", "vimeo", "loom"]);
const WEEK = 7 * 24 * 60 * 60;

/**
 * A video's poster for the play-button facade (P1 spec 2). Fetched here,
 * so a respondent's browser makes no request to YouTube, Vimeo or Loom
 * until they press play. Only ids each provider can have, only the
 * providers' own image hosts; cached for a week. Under /api/responses/
 * so it works on custom domains too.
 *
 * A content block's picture (P1 spec 13) is `/{provider}/embed?id=…`,
 * for any of the 17 services, from its oEmbed answer.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ provider: string; id: string }> },
) {
  const { provider, id } = await params;
  const embedId = request.nextUrl.searchParams.get("id");
  if (id === "embed" && embedId !== null) {
    if (
      !(EMBED_PROVIDERS as readonly string[]).includes(provider) ||
      !validEmbedId(provider as EmbedProvider, embedId)
    ) {
      return new NextResponse("Not found", { status: 404 });
    }
    return send(await fetchEmbedThumb(provider as EmbedProvider, embedId));
  }
  if (!PROVIDERS.has(provider as VideoProvider)) {
    return new NextResponse("Not found", { status: 404 });
  }
  const hash = request.nextUrl.searchParams.get("h") ?? undefined;
  const thumb = await fetchVideoThumb({
    provider: provider as VideoProvider,
    videoId: id,
    hash: hash || undefined,
  });
  return send(thumb);
}

function send(thumb: { body: ArrayBuffer; type: string } | null) {
  if (!thumb) {
    return new NextResponse("Not found", {
      status: 404,
      headers: { "Cache-Control": "public, max-age=300" },
    });
  }
  return new NextResponse(thumb.body, {
    headers: {
      "Content-Type": thumb.type,
      "Cache-Control": `public, max-age=${WEEK}, s-maxage=${WEEK}, immutable`,
      "X-Content-Type-Options": "nosniff",
    },
  });
}
