import { afterEach, describe, expect, it, vi } from "vitest";
import {
  EMBED_FRAME_ORIGINS,
  EMBED_PROVIDERS,
  EMBED_SAMPLES,
  EMBED_UNSUPPORTED,
  embedPageUrl,
  embedShape,
  embedSrc,
  embedThumbPath,
  embedsIn,
  facadeLabel,
  isPending,
  parseEmbedUrl,
  validEmbedId,
  type ParsedEmbed,
} from "@/domains/forms/embeds";
import { parseFormSchema } from "@/domains/forms/schema";
import { blockProblem, validateForPublish } from "@/domains/forms/schema/validate";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { publishBlockedBy } from "@/domains/billing/schema-features";
import { PLAN_ENTITLEMENTS } from "@/domains/billing/catalog";
import { buildCsp } from "@/lib/http/csp";

vi.mock("server-only", () => ({}));

function parsed(link: string): ParsedEmbed {
  const result = parseEmbedUrl(link);
  if (!result || isPending(result)) throw new Error(`not parsed: ${link}`);
  return result;
}

function form(blocks: unknown[] | undefined, endingBlocks?: unknown[]): FormSchemaV1 {
  return parseFormSchema({
    schemaVersion: 1,
    meta: { title: "Trek feedback" },
    theme: {},
    endings: [
      {
        id: "end",
        title: "Thanks, see you next trek",
        isDefault: true,
        blocks: endingBlocks,
      },
    ],
    questions: [
      {
        id: "rate",
        type: "rating",
        order: 0,
        label: "How was the trek?",
        settings: {},
        blocks,
      },
    ],
    logic: [],
  });
}

const INSTAGRAM = {
  id: "b2",
  kind: "embed",
  provider: "instagram",
  embedId: "p/C9xT2kLq8Zr",
  size: "width",
  preview: { author: "@sahyadritreks", thumb: true },
};

describe("links from the 17 services (P1 spec 13)", () => {
  it("recognises every service's sample link", () => {
    for (const provider of EMBED_PROVIDERS) {
      const result = parsed(EMBED_SAMPLES[provider]);
      expect(result.provider, provider).toBe(provider);
      expect(validEmbedId(provider, result.embedId), provider).toBe(true);
    }
  });

  it("reads the ids each embed needs", () => {
    expect(parsed("https://www.instagram.com/p/C9xT2kLq8Zr/")).toMatchObject({
      provider: "instagram",
      embedId: "p/C9xT2kLq8Zr",
      kind: "post",
    });
    expect(parsed("instagram.com/reel/C9xT2kLq8Zr").aspect).toBe("9:16");
    expect(parsed("https://youtube.com/shorts/dQw4w9WgXcQ").embedId).toBe(
      "dQw4w9WgXcQ~s",
    );
    expect(parsed("https://vimeo.com/76979871/abc123def").embedId).toBe(
      "76979871~abc123def",
    );
    expect(
      parsed("https://open.spotify.com/intl-de/track/4uLU6hMCjMI75M1A2tKUQC"),
    ).toMatchObject({ embedId: "track:4uLU6hMCjMI75M1A2tKUQC", kind: "audio" });
    expect(
      parsed("https://twitter.com/sahyadritreks/status/1866001234567890123").embedId,
    ).toBe("sahyadritreks/1866001234567890123");
    expect(parsed("https://clips.twitch.tv/FunnyClipName-abc").embedId).toBe(
      "clip:FunnyClipName-abc",
    );
    expect(parsed("https://www.twitch.tv/SahyadriLive").embedId).toBe(
      "channel:sahyadrilive",
    );
    expect(
      parsed("https://www.linkedin.com/feed/update/urn:li:activity:7271234567890123456/")
        .embedId,
    ).toBe("activity:7271234567890123456");
    expect(
      parsed("https://www.pinterest.com/pin/trek-photos--123456789012/").embedId,
    ).toBe("123456789012");
    expect(parsed("https://www.facebook.com/watch/?v=1234567890").embedId).toBe(
      "video:1234567890",
    );
  });

  it("follows short links and Bluesky handles on the server", () => {
    for (const link of [
      "https://vm.tiktok.com/ZMabc123/",
      "https://spoti.fi/3abcDEF",
      "https://on.soundcloud.com/AbC12",
      "https://pin.it/1a2b3c",
    ]) {
      const result = parseEmbedUrl(link);
      expect(result && isPending(result) && result.pending, link).toBe("short_link");
    }
    const handle = parseEmbedUrl(
      "https://bsky.app/profile/sahyadri.bsky.social/post/3lbsx2v6ow22w",
    );
    expect(handle && isPending(handle) && handle.pending).toBe("handle");
  });

  it("refuses other sites, look-alikes and other schemes", () => {
    for (const link of [
      "https://example.com/p/C9xT2kLq8Zr",
      "https://instagram.com.evil.example/p/C9xT2kLq8Zr",
      "https://evil-instagram.com/p/C9xT2kLq8Zr",
      "javascript:alert(1)//instagram.com/p/abc",
      "ftp://www.instagram.com/p/C9xT2kLq8Zr",
      "https://user:pw@www.instagram.com/p/C9xT2kLq8Zr",
      "https://www.instagram.com:8443/p/C9xT2kLq8Zr",
      "https://www.instagram.com/sahyadritreks/",
      "https://x.com/sahyadritreks",
      "",
    ]) {
      expect(parseEmbedUrl(link), link).toBeNull();
    }
    expect(EMBED_UNSUPPORTED).toBe("We can't show links from this site yet.");
  });

  it("only frames each service's official embed address", () => {
    for (const provider of EMBED_PROVIDERS) {
      const { embedId } = parsed(EMBED_SAMPLES[provider]);
      const src = new URL(embedSrc(provider, embedId, "forms.example.org"));
      const allowed = [
        ...EMBED_FRAME_ORIGINS,
        "https://www.youtube-nocookie.com",
        "https://player.vimeo.com",
        "https://www.loom.com",
      ];
      expect(allowed, `${provider}: ${src.origin}`).toContain(src.origin);
      expect(embedPageUrl(provider, embedId)).toMatch(/^https:\/\//);
    }
    expect(embedSrc("twitch", "channel:sahyadrilive", "forms.example.org")).toContain(
      "parent=forms.example.org",
    );
  });

  it("sizes audio compact and tall posts tall", () => {
    expect(embedShape("spotify", "track:4uLU6hMCjMI75M1A2tKUQC").height).toBe(152);
    expect(embedShape("youtube", "dQw4w9WgXcQ").aspect).toBe("16:9");
    expect(embedShape("youtube", "dQw4w9WgXcQ~s").aspect).toBe("9:16");
    expect(embedShape("tiktok", "7311234567890123456").height).toBe(740);
  });

  it("serves pictures from our own host and names the facade", () => {
    expect(embedThumbPath("instagram", "p/C9xT2kLq8Zr")).toBe(
      "/api/responses/media/thumb/instagram/embed?id=p%2FC9xT2kLq8Zr",
    );
    expect(facadeLabel("instagram", { author: "@sahyadritreks" })).toBe(
      "View Instagram post by @sahyadritreks",
    );
    expect(facadeLabel("spotify", undefined)).toBe("Play Spotify audio");
  });
});

describe("content blocks in the schema", () => {
  it("keeps up to six blocks, in order", () => {
    const schema = form([
      { id: "b1", kind: "text", text: "Here are last weekend's highlights." },
      INSTAGRAM,
      { id: "b3", kind: "divider" },
    ]);
    expect(schema.questions[0].blocks?.map((b) => b.kind)).toEqual([
      "text",
      "embed",
      "divider",
    ]);
    expect(embedsIn(schema)).toEqual([
      { provider: "instagram", embedId: "p/C9xT2kLq8Zr" },
    ]);
  });

  it("refuses a seventh block", () => {
    const seven = Array.from({ length: 7 }, (_, i) => ({ id: `d${i}`, kind: "divider" }));
    expect(() => form(seven)).toThrow();
  });

  it("refuses an id the service can't have, and a URL instead of an id", () => {
    expect(() => form([{ ...INSTAGRAM, embedId: "../../evil" }])).toThrow();
    expect(() =>
      form([{ ...INSTAGRAM, embedId: "https://www.instagram.com/p/C9xT2kLq8Zr/" }]),
    ).toThrow();
    expect(() => form([{ ...INSTAGRAM, provider: "myspace" }])).toThrow();
    expect(() =>
      form([{ id: "i", kind: "image", url: "javascript:alert(1)", alt: "x" }]),
    ).toThrow();
  });

  it("saves unfinished blocks in a draft but refuses them at publish", () => {
    const draft = form([
      {
        id: "e",
        kind: "embed",
        provider: "youtube",
        embedId: "",
        size: "width",
        preview: {},
      },
    ]);
    expect(blockProblem(draft)?.message).toBe(
      "Question 1 has a media block with no link. Finish it or remove it, then publish.",
    );
    expect(() => validateForPublish(draft)).toThrow(/no link/);
    const noAlt = form([
      {
        id: "i",
        kind: "image",
        url: "https://x.supabase.co/a.png",
        alt: " ",
        fit: "width",
      },
    ]);
    expect(blockProblem(noAlt)?.message).toMatch(/no alt text/);
    const ending = form(undefined, [{ id: "t", kind: "text", text: "" }]);
    expect(blockProblem(ending)).toMatchObject({ endingId: "end" });
  });
});

describe("plans", () => {
  it("needs Pro for media on endings; text and pictures there are every plan", () => {
    const media = form(undefined, [INSTAGRAM]);
    expect(publishBlockedBy(media, PLAN_ENTITLEMENTS.free)).toMatch(
      /Media blocks on endings.*Pro/,
    );
    expect(publishBlockedBy(media, PLAN_ENTITLEMENTS.pro)).toBeNull();
    const plain = form(undefined, [
      { id: "t", kind: "text", text: "See you on the next trek." },
      { id: "i", kind: "image", url: "https://x.supabase.co/a.png", alt: "Group photo" },
      { id: "d", kind: "divider" },
    ]);
    expect(publishBlockedBy(plain, PLAN_ENTITLEMENTS.free)).toBeNull();
    // Under a question, media is every plan.
    expect(publishBlockedBy(form([INSTAGRAM]), PLAN_ENTITLEMENTS.free)).toBeNull();
  });
});

describe("page policy", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("frames the services on form pages only", () => {
    const frames = (publicForm: boolean) =>
      /frame-src ([^;]+)/
        .exec(
          buildCsp({ nonce: "n", supabaseUrl: "https://abc.supabase.co", publicForm }),
        )![1]
        .split(" ");
    expect(frames(true)).toEqual(expect.arrayContaining([...EMBED_FRAME_ORIGINS]));
    for (const origin of EMBED_FRAME_ORIGINS) expect(frames(false)).not.toContain(origin);
  });
});
