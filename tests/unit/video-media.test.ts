import { afterEach, describe, expect, it, vi } from "vitest";
import {
  formatClock,
  mediaNote,
  mediaOf,
  parseClock,
  parseTimeParam,
  parseVideoUrl,
  videoEmbedSrc,
  videoThumbPath,
} from "@/domains/forms/media";
import { QuestionMediaV1, QuestionV1, EndingV1 } from "@/domains/forms/schema/v1";
import { createQuestion } from "@/domains/forms/builder";
import { buildCsp } from "@/lib/http/csp";
import { parseTypeform } from "@/domains/forms/import/typeform";
import { buildImportedSchema } from "@/domains/forms/import/build";

vi.mock("server-only", () => ({}));

const YT = "dQw4w9WgXcQ";
const LOOM = "0123456789abcdef0123456789abcdef";

describe("video links (P1 spec 2)", () => {
  it("reads YouTube links with their start time", () => {
    expect(parseVideoUrl(`https://youtu.be/${YT}?t=42`)).toEqual({
      provider: "youtube",
      videoId: YT,
      startSeconds: 42,
      aspect: "16:9",
    });
    expect(parseVideoUrl(`youtube.com/watch?v=${YT}&t=1m30s`)?.startSeconds).toBe(90);
    expect(parseVideoUrl(`https://m.youtube.com/watch?v=${YT}`)?.videoId).toBe(YT);
    expect(
      parseVideoUrl(`https://www.youtube.com/embed/${YT}?start=7`)?.startSeconds,
    ).toBe(7);
    expect(parseVideoUrl(`https://youtube.com/shorts/${YT}`)?.aspect).toBe("9:16");
  });

  it("reads Vimeo (unlisted too) and Loom links", () => {
    expect(parseVideoUrl("https://vimeo.com/76979871")).toMatchObject({
      provider: "vimeo",
      videoId: "76979871",
    });
    expect(parseVideoUrl("https://vimeo.com/76979871/abc123ef")?.hash).toBe("abc123ef");
    expect(
      parseVideoUrl("https://player.vimeo.com/video/76979871?h=abc123ef")?.hash,
    ).toBe("abc123ef");
    expect(parseVideoUrl(`https://www.loom.com/share/${LOOM}`)?.videoId).toBe(LOOM);
    expect(parseVideoUrl(`https://www.loom.com/share/my-demo-${LOOM}`)?.videoId).toBe(
      LOOM,
    );
    expect(parseVideoUrl(`https://www.loom.com/embed/${LOOM}`)?.provider).toBe("loom");
  });

  it("refuses every other site and malformed links", () => {
    for (const link of [
      "https://drive.google.com/file/d/abc/view",
      "https://www.instagram.com/reel/abc/",
      `https://youtube.com.evil.example/watch?v=${YT}`,
      `https://evil.example/?u=youtu.be/${YT}`,
      `javascript:alert(1)//youtu.be/${YT}`,
      `https://user:pass@youtu.be/${YT}`,
      "https://youtu.be/short",
      "https://vimeo.com/notanumber",
      "https://www.loom.com/share/xyz",
      "not a link",
      "",
    ]) {
      expect(parseVideoUrl(link), link).toBeNull();
    }
  });

  it("embeds from the no-cookie and Do Not Track players only", () => {
    const yt = parseVideoUrl(`https://youtu.be/${YT}?t=42`)!;
    expect(videoEmbedSrc(yt)).toBe(
      `https://www.youtube-nocookie.com/embed/${YT}?rel=0&playsinline=1&start=42`,
    );
    expect(videoEmbedSrc(yt, { autoplay: true, muted: true })).toContain(
      "autoplay=1&mute=1",
    );
    const vimeo = parseVideoUrl("https://vimeo.com/76979871/abc123ef")!;
    expect(videoEmbedSrc(vimeo)).toBe(
      "https://player.vimeo.com/video/76979871?dnt=1&h=abc123ef",
    );
    expect(videoEmbedSrc(parseVideoUrl(`https://www.loom.com/share/${LOOM}`)!)).toBe(
      `https://www.loom.com/embed/${LOOM}`,
    );
    expect(videoThumbPath(vimeo)).toBe(
      "/api/responses/media/thumb/vimeo/76979871?h=abc123ef",
    );
  });

  it("reads and writes clock times", () => {
    expect(parseClock("1:48")).toBe(108);
    expect(parseClock("1:02:03")).toBe(3723);
    expect(parseClock("75")).toBe(75);
    expect(parseClock("1:75")).toBeNull();
    expect(parseClock("abc")).toBeNull();
    expect(formatClock(108)).toBe("1:48");
    expect(formatClock(3723)).toBe("1:02:03");
    expect(parseTimeParam("1h2m3s")).toBe(3723);
    expect(parseTimeParam("42s")).toBe(42);
  });
});

describe("media in the schema", () => {
  const video = {
    kind: "video_link",
    provider: "youtube",
    videoId: YT,
    startSeconds: 42,
  };

  it("stores a provider and id, with defaults", () => {
    expect(QuestionMediaV1.parse(video)).toEqual({
      ...video,
      aspect: "16:9",
      play: "tap",
      holdUntilEnded: false,
      layout: "above",
    });
  });

  it("refuses ids no provider has, keys on non-Vimeo links, and Loom holds", () => {
    expect(
      QuestionMediaV1.safeParse({ ...video, videoId: "evil.example/x" }).success,
    ).toBe(false);
    expect(QuestionMediaV1.safeParse({ ...video, provider: "dailymotion" }).success).toBe(
      false,
    );
    expect(QuestionMediaV1.safeParse({ ...video, hash: "abc" }).success).toBe(false);
    expect(
      QuestionMediaV1.safeParse({
        kind: "video_link",
        provider: "loom",
        videoId: LOOM,
        holdUntilEnded: true,
      }).success,
    ).toBe(false);
    expect(QuestionMediaV1.safeParse({ ...video, layout: "background" }).success).toBe(
      false,
    );
    expect(
      QuestionMediaV1.safeParse({ kind: "gif", url: "javascript:alert(1)" }).success,
    ).toBe(false);
  });

  it("goes on questions and endings", () => {
    const base = createQuestion("short_text", 0);
    const q = QuestionV1.parse({ ...base, media: video });
    expect(q.media?.kind).toBe("video_link");
    const ending = EndingV1.parse({
      id: "end_1",
      title: "Thanks",
      media: { kind: "gif", url: "https://example.com/a.gif", alt: "A wave" },
    });
    expect(ending.media).toMatchObject({ kind: "gif", layout: "above" });
  });

  it("falls back to the picture a question had before media", () => {
    const base = createQuestion("short_text", 0);
    const old = QuestionV1.parse({
      ...base,
      image: { url: "https://example.com/a.png" },
    });
    expect(mediaOf(old)).toEqual({
      kind: "image",
      url: "https://example.com/a.png",
      alt: undefined,
      layout: "above",
    });
    const welcome = createQuestion("welcome_screen", 0);
    const withPicture = QuestionV1.parse({
      ...welcome,
      settings: { ...welcome.settings, imageUrl: "https://example.com/w.png" },
    });
    expect(mediaOf(withPicture)).toMatchObject({
      kind: "image",
      url: "https://example.com/w.png",
    });
    const both = QuestionV1.parse({
      ...base,
      image: { url: "https://example.com/a.png" },
      media: video,
    });
    expect(mediaOf(both)?.kind).toBe("video_link");
    expect(mediaNote(both)).toBe(" (video)");
    expect(mediaNote(old)).toBe("");
  });
});

describe("video players in the page policy", () => {
  it("frames the three players and no other video site", () => {
    const policy = buildCsp({
      nonce: "n",
      supabaseUrl: "https://abc.supabase.co",
      publicForm: true,
    });
    const frames = /frame-src ([^;]+)/.exec(policy)![1].split(" ");
    expect(frames).toEqual(
      expect.arrayContaining([
        "https://www.youtube-nocookie.com",
        "https://player.vimeo.com",
        "https://www.loom.com",
      ]),
    );
    expect(frames).not.toContain("https://www.youtube.com");
  });
});

describe("video lookups on the server", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("takes title and length from oEmbed, and only provider image hosts", async () => {
    vi.stubEnv("VIDEO_PROVIDER_BASE", "http://fake.test");
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        calls.push(url);
        if (url.includes("/vimeo.com/api/oembed.json")) {
          return Response.json({
            title: "Demo",
            duration: 108,
            thumbnail_url: "https://evil.example/x.jpg",
          });
        }
        if (url.includes("/www.youtube.com/oembed"))
          return Response.json({ title: "Hi" });
        return new Response(new Uint8Array([1, 2, 3]), {
          headers: { "content-type": "image/jpeg" },
        });
      }),
    );
    const { fetchVideoDetails, fetchVideoThumb } =
      await import("@/domains/forms/media-server");
    const vimeo = { provider: "vimeo" as const, videoId: "76979871" };
    expect(await fetchVideoDetails(vimeo)).toEqual({
      title: "Demo",
      durationSeconds: 108,
    });
    // The poster's address came back on another host: not fetched.
    expect(await fetchVideoThumb(vimeo)).toBeNull();
    const yt = { provider: "youtube" as const, videoId: YT };
    expect((await fetchVideoThumb(yt))?.type).toBe("image/jpeg");
    expect(calls).toContain(`http://fake.test/i.ytimg.com/vi/${YT}/hqdefault.jpg`);
    expect(calls.every((c) => c.startsWith("http://fake.test/"))).toBe(true);
    // A made-up id never reaches the network.
    expect(await fetchVideoThumb({ provider: "youtube", videoId: "../../x" })).toBeNull();
  });
});

describe("importing from Typeform", () => {
  it("keeps a YouTube video on a question", () => {
    const imported = parseTypeform({
      title: "Demo",
      fields: [
        {
          ref: "a",
          type: "short_text",
          title: "Your name",
          attachment: { type: "video", href: `https://www.youtube.com/watch?v=${YT}` },
        },
        {
          ref: "b",
          type: "short_text",
          title: "Your town",
          attachment: { type: "image", href: "https://images.typeform.com/x.png" },
        },
      ],
    });
    const { schema, report } = buildImportedSchema(imported, {
      kind: "typeform",
      url: "https://example.typeform.com/to/abc",
    });
    const byLabel = (label: string) => schema.questions.find((q) => q.label === label);
    expect(byLabel("Your name")?.media).toMatchObject({
      kind: "video_link",
      provider: "youtube",
      videoId: YT,
    });
    expect(byLabel("Your town")?.media).toBeUndefined();
    expect(report.notes.join(" ")).toMatch(/Pictures on questions weren't copied/);
  });
});
