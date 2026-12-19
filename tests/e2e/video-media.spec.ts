import { test, expect, type Page } from "@playwright/test";
import { createServer, type Server } from "node:http";
import { randomBytes } from "node:crypto";
import sharp from "sharp";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { FAKE_VIDEO_PORT } from "../../playwright.config";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
  loginViaUI,
  waitForSaved,
} from "./helpers";

/**
 * Video or GIF on questions (P1 spec 2) through the running app. The
 * providers are never reached: their oEmbed and poster hosts are a
 * stand-in here (VIDEO_PROVIDER_BASE), and the players themselves are
 * answered by the browser with a fake page.
 */
test.describe.configure({ mode: "serial" });

const YT = "dQw4w9WgXcQ";
const TITLE = "How our kitchen remodels work";
const PROVIDER_HOST = /youtube|ytimg|vimeo|loom/;

let server: Server;
let poster: Buffer;

test.beforeAll(async () => {
  poster = await sharp({
    create: { width: 480, height: 360, channels: 3, background: "#4b6b8a" },
  })
    .jpeg()
    .toBuffer();
  server = createServer((req, res) => {
    const url = req.url ?? "";
    if (url.startsWith("/www.youtube.com/oembed")) {
      res.setHeader("content-type", "application/json");
      res.end(
        JSON.stringify({ title: TITLE, thumbnail_url: "https://i.ytimg.com/x.jpg" }),
      );
      return;
    }
    if (/^\/i\.ytimg\.com\/vi\/[\w-]{11}\/hqdefault\.jpg$/.test(url)) {
      res.setHeader("content-type", "image/jpeg");
      res.end(poster);
      return;
    }
    res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(FAKE_VIDEO_PORT, resolve));
});

test.afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

const theme = {
  primaryColor: "#c93a23",
  backgroundColor: "#ffffff",
  fontFamily: "inter",
  buttonStyle: "rounded",
};

function videoForm(
  media: Record<string, unknown>,
  extra: Record<string, unknown>[] = [],
): FormSchemaV1 {
  return {
    schemaVersion: 1,
    meta: { title: "Kitchen remodel enquiry" },
    theme,
    endings: [{ id: "end", title: "Thanks!", isDefault: true }],
    questions: [
      {
        id: "q_how",
        type: "statement",
        order: 0,
        label: "Watch how a remodel works",
        required: false,
        settings: {},
        media: { kind: "video_link", provider: "youtube", videoId: YT, ...media },
      },
      {
        id: "q_room",
        type: "short_text",
        order: 1,
        label: "Which room?",
        required: false,
        settings: {},
      },
      ...extra,
    ],
    logic: [],
  } as unknown as FormSchemaV1;
}

/** A stand-in YouTube player: answers the page's "listening" message,
 * reports half watched, then the end. */
const FAKE_PLAYER = `<!doctype html><body style="background:#111;color:#fff">player
<script>
let started = false;
addEventListener("message", (e) => {
  if (started) return;
  started = true;
  const send = (m) => parent.postMessage(JSON.stringify(m), "*");
  send({ event: "onReady" });
  setTimeout(() => send({ event: "infoDelivery", info: { currentTime: 5, duration: 10, playerState: 1 } }), 400);
  setTimeout(() => send({ event: "infoDelivery", info: { currentTime: 10, duration: 10, playerState: 0 } }), 1600);
});
</script></body>`;

function watchProviders(page: Page) {
  const seen: string[] = [];
  page.on("request", (r) => {
    if (PROVIDER_HOST.test(new URL(r.url()).hostname)) seen.push(r.url());
  });
  return seen;
}

test.describe("video and GIF on questions", () => {
  let user: Awaited<ReturnType<typeof createConfirmedUser>>;

  test.beforeEach(async () => {
    user = await createConfirmedUser("e2e-video");
  });
  test.afterEach(async () => {
    await deleteUser(user.userId);
  });

  test("nothing loads from the provider before play; play embeds no-cookie at the start time", async ({
    page,
  }) => {
    const { liveLink } = await createPublishedForm(user, videoForm({ startSeconds: 42 }));
    const seen = watchProviders(page);
    await page.route("https://www.youtube-nocookie.com/**", (route) =>
      route.fulfill({ contentType: "text/html", body: FAKE_PLAYER }),
    );
    await page.goto(liveLink);
    const play = page.getByRole("button", { name: /^Play .*YouTube video/ });
    await expect(play).toBeVisible();
    // The poster comes through Haikuform.
    const posterImg = play.locator("img");
    await expect(posterImg).toHaveAttribute(
      "src",
      `/api/responses/media/thumb/youtube/${YT}`,
    );
    await expect
      .poll(() => posterImg.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBe(480);
    expect(seen).toEqual([]);

    await play.click();
    const frame = page.locator("iframe");
    await expect(frame).toHaveAttribute(
      "src",
      `https://www.youtube-nocookie.com/embed/${YT}?rel=0&playsinline=1&start=42&autoplay=1`,
    );
    await expect(frame).toHaveAttribute(
      "referrerpolicy",
      "strict-origin-when-cross-origin",
    );
    expect(seen.every((u) => u.startsWith("https://www.youtube-nocookie.com/"))).toBe(
      true,
    );
  });

  test("Hold Next: Watch to continue until the video ends", async ({ page }) => {
    const { liveLink } = await createPublishedForm(
      user,
      videoForm({ holdUntilEnded: true }),
    );
    await page.route("https://www.youtube-nocookie.com/**", (route) =>
      route.fulfill({ contentType: "text/html", body: FAKE_PLAYER }),
    );
    await page.goto(liveLink);
    const next = page.getByRole("button", { name: "Watch to continue" });
    await expect(next).toBeDisabled();
    // Enter doesn't skip it either.
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("heading", { name: "Watch how a remodel works" }),
    ).toBeVisible();

    await page.getByRole("button", { name: /^Play / }).click();
    await expect(page.locator("iframe")).toHaveAttribute("src", /enablejsapi=1/);
    await expect(page.getByText("Video watched. You can go on.")).toBeVisible({
      timeout: 8000,
    });
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByRole("heading", { name: /Which room/ })).toBeVisible();
  });

  test("Hold Next drops after 10 seconds when the player never loads", async ({
    page,
  }) => {
    test.setTimeout(45_000);
    const { liveLink } = await createPublishedForm(
      user,
      videoForm({ holdUntilEnded: true }),
    );
    await page.route("https://www.youtube-nocookie.com/**", (route) => route.abort());
    await page.goto(liveLink);
    await page.getByRole("button", { name: /^Play / }).click();
    await expect(page.getByRole("button", { name: "Watch to continue" })).toBeDisabled();
    await expect(page.getByRole("button", { name: "Continue" })).toBeEnabled({
      timeout: 14_000,
    });
  });

  test("muted autoplay starts on the question and stops when they move on", async ({
    page,
  }) => {
    const { liveLink } = await createPublishedForm(
      user,
      videoForm({ play: "autoplay_muted" }),
    );
    await page.route("https://www.youtube-nocookie.com/**", (route) =>
      route.fulfill({ contentType: "text/html", body: "<body>player</body>" }),
    );
    await page.goto(liveLink);
    await expect(page.locator("iframe")).toHaveAttribute("src", /autoplay=1&mute=1/);
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByRole("heading", { name: /Which room/ })).toBeVisible();
    await expect(page.locator("iframe")).toHaveCount(0);
  });

  test("left layout sits beside the question on desktop and above it at 390px", async ({
    browser,
  }) => {
    const form = videoForm({ layout: "left" });
    const { liveLink } = await createPublishedForm(user, form);
    for (const width of [1280, 390]) {
      const context = await browser.newContext({ viewport: { width, height: 844 } });
      const page = await context.newPage();
      await page.route("https://www.youtube-nocookie.com/**", (route) => route.abort());
      await page.goto(liveLink);
      const media = page.getByTestId("question-media");
      const heading = page.getByRole("heading", { name: "Watch how a remodel works" });
      await expect(media).toBeVisible();
      const m = (await media.boundingBox())!;
      const h = (await heading.boundingBox())!;
      if (width === 1280) {
        expect(m.x + m.width).toBeLessThanOrEqual(h.x);
      } else {
        expect(m.y + m.height).toBeLessThanOrEqual(h.y);
        expect(m.width).toBeGreaterThan(390 - 60);
      }
      await context.close();
    }
  });

  test("the builder takes a link, refuses other sites, and stores provider and id", async ({
    page,
  }) => {
    const { formId } = await createPublishedForm(user, videoForm({}));
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}`);
    // The statement before it has no number (bug list HF-59): by name.
    await page
      .getByRole("list", { name: "Questions" })
      .getByRole("button", { name: /Which room\?/ })
      .first()
      .click();
    await page.getByRole("tab", { name: "Video" }).click();
    const link = page.getByLabel("Video link");
    await link.fill("https://drive.google.com/file/d/abc/view");
    await link.blur();
    await expect(page.getByText("Paste a YouTube, Vimeo or Loom link")).toBeVisible();

    await link.fill(`https://youtu.be/${YT}?t=42`);
    await expect(page.getByTestId("video-card")).toContainText(`YouTube · “${TITLE}”`);
    await expect(page.getByLabel("Start at")).toHaveValue("0:42");
    await page.getByRole("switch", { name: /Hold Next until the video ends/ }).click();
    await waitForSaved(page);

    const { data } = await adminClient()
      .from("form_versions")
      .select("schema")
      .eq("form_id", formId)
      .eq("status", "draft")
      .maybeSingle();
    const question = (data?.schema as unknown as FormSchemaV1).questions.find(
      (q) => q.id === "q_room",
    );
    expect(question?.media).toMatchObject({
      kind: "video_link",
      provider: "youtube",
      videoId: YT,
      startSeconds: 42,
      title: TITLE,
      holdUntilEnded: true,
    });
    expect(JSON.stringify(question?.media)).not.toContain("youtu.be");
  });

  test("a 7 MB GIF keeps its animation; reduced motion shows its first frame; no text alternative warns before publishing", async ({
    page,
    browser,
  }) => {
    test.setTimeout(90_000);
    const { formId, liveLink } = await createPublishedForm(user, videoForm({}));
    const frames = await Promise.all(
      Array.from({ length: 14 }, () =>
        sharp(randomBytes(600 * 600 * 3), {
          raw: { width: 600, height: 600, channels: 3 },
        })
          .png()
          .toBuffer(),
      ),
    );
    const gif = await sharp(frames, { join: { animated: true } })
      .gif({ delay: 100, loop: 0, effort: 1 })
      .toBuffer();
    expect(gif.length).toBeGreaterThan(6 * 1024 * 1024);
    expect(gif.length).toBeLessThan(8 * 1024 * 1024);

    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}`);
    await page
      .getByRole("list", { name: "Questions" })
      .getByRole("button", { name: /Which room\?/ })
      .first()
      .click();
    await page.getByRole("tab", { name: "GIF" }).click();
    await page
      .locator('input[type="file"][accept="image/gif"]')
      .setInputFiles({ name: "wave.gif", mimeType: "image/gif", buffer: gif });
    await expect(page.getByText("Still frame ready for reduced motion")).toBeVisible({
      timeout: 30_000,
    });
    await waitForSaved(page);

    const { data } = await adminClient()
      .from("form_versions")
      .select("schema")
      .eq("form_id", formId)
      .eq("status", "draft")
      .maybeSingle();
    const media = (data?.schema as unknown as FormSchemaV1).questions.find(
      (q) => q.id === "q_room",
    )?.media;
    if (media?.kind !== "gif") throw new Error("no GIF saved");
    const stored = Buffer.from(await (await fetch(media.url)).arrayBuffer());
    expect(stored.length).toBe(gif.length);
    expect((await sharp(stored, { pages: -1 }).metadata()).pages).toBe(14);
    const still = Buffer.from(await (await fetch(media.posterUrl!)).arrayBuffer());
    expect((await sharp(still).metadata()).format).toBe("png");

    // No text alternative: a warning, then it publishes anyway.
    await page
      .getByRole("button", { name: /^Publish( changes)?$/ })
      .first()
      .click();
    await expect(page.getByRole("alertdialog")).toContainText("1 GIF not described");
    await page.getByRole("button", { name: "Publish anyway" }).click();
    await page
      .getByText(/^(Re)?[Pp]ublished\.$/)
      .first()
      .waitFor({ timeout: 15_000 });

    const visitor = await browser.newContext({ reducedMotion: "reduce" });
    const respondent = await visitor.newPage();
    await respondent.route("https://www.youtube-nocookie.com/**", (route) =>
      route.abort(),
    );
    await respondent.goto(liveLink);
    await respondent.getByRole("button", { name: "Continue" }).click();
    await expect(respondent.getByRole("heading", { name: /Which room/ })).toBeVisible();
    const shown = respondent.getByTestId("question-media").locator("img");
    await expect(shown).toHaveAttribute("src", media.posterUrl!);
    await respondent.getByRole("button", { name: "Play the GIF" }).click();
    await expect(respondent.getByTestId("question-media")).toHaveAttribute(
      "src",
      media.url,
    );
    await visitor.close();
  });

  test("on a phone the Media controls are 44px to tap with 16px text", async ({
    browser,
  }) => {
    const { formId } = await createPublishedForm(user, videoForm({}));
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}`);
    await page
      .getByRole("button", { name: /Watch how a remodel works/ })
      .first()
      .click();
    await page.getByRole("button", { name: "More settings" }).first().click();
    await page.locator("#panel-media").scrollIntoViewIfNeeded();
    const section = page.locator("#panel-media").locator("..");
    for (const control of [
      section.getByRole("tab", { name: "Video" }),
      section.getByRole("radio", { name: "Above" }),
      section.getByRole("radio", { name: "When they press play" }),
      section.getByRole("button", { name: "Remove video" }),
    ]) {
      expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    const link = section.getByLabel("Video link");
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await link.evaluate((e) => getComputedStyle(e).fontSize)).toBe("16px");
    await context.close();
  });

  test("the poster route only answers for real provider ids", async ({ request }) => {
    const ok = await request.get(`/api/responses/media/thumb/youtube/${YT}`);
    expect(ok.status()).toBe(200);
    expect(ok.headers()["content-type"]).toBe("image/jpeg");
    expect(ok.headers()["cache-control"]).toContain("max-age=604800");
    expect((await request.get("/api/responses/media/thumb/youtube/nope")).status()).toBe(
      404,
    );
    expect((await request.get(`/api/responses/media/thumb/evil/${YT}`)).status()).toBe(
      404,
    );
  });
});
