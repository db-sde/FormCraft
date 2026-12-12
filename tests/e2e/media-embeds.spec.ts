import { test, expect, type Page } from "@playwright/test";
import { createServer, type Server } from "node:http";
import sharp from "sharp";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { FAKE_EMBED_PORT } from "../../playwright.config";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
  loginViaUI,
  setPlan,
  waitForSaved,
} from "./helpers";

/**
 * Media blocks under the title (P1 spec 13) through the running app. The
 * services are never reached: oEmbed answers and pictures come from a
 * stand-in (EMBED_PROVIDER_BASE), and the players are answered by the
 * browser with a fake page.
 */
test.describe.configure({ mode: "serial" });

const POST = "C9xT2kLq8Zr";
const GONE = "Gone1234567";
const TIKTOK = "7311234567890123456";
const SERVICE_HOST =
  /instagram|cdninstagram|fbcdn|facebook|tiktok|spotify|scdn|twitter|x\.com|reddit|pinterest|bsky/;

let server: Server;
let picture: Buffer;

test.beforeAll(async () => {
  picture = await sharp({
    create: { width: 640, height: 640, channels: 3, background: "#3b5d4f" },
  })
    .jpeg()
    .toBuffer();
  server = createServer((req, res) => {
    const url = req.url ?? "";
    const json = (body: unknown) => {
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(body));
    };
    if (url.startsWith("/graph.facebook.com/v21.0/instagram_oembed")) {
      if (url.includes(GONE)) return void res.writeHead(404).end();
      return json({
        author_name: "sahyadritreks",
        title: "Rajmachi, 7 Dec",
        thumbnail_url: "https://scontent.cdninstagram.com/v/rajmachi.jpg",
      });
    }
    if (url.startsWith("/scontent.cdninstagram.com/")) {
      res.setHeader("content-type", "image/jpeg");
      return void res.end(picture);
    }
    if (url.startsWith("/www.tiktok.com/oembed")) {
      return json({
        author_name: "sahyadritreks",
        title: "Sunrise at Kalavantin",
        thumbnail_url: "https://p16-sign.tiktokcdn.com/obj/kalavantin.jpg",
      });
    }
    if (url.startsWith("/p16-sign.tiktokcdn.com/")) {
      res.setHeader("content-type", "image/jpeg");
      return void res.end(picture);
    }
    // A short link: one hop, to the service's own domain.
    if (url.startsWith("/vm.tiktok.com/ZMabc123")) {
      res.writeHead(301, {
        location: `https://www.tiktok.com/@sahyadritreks/video/${TIKTOK}`,
      });
      return void res.end();
    }
    // One that tries to leave the service.
    if (url.startsWith("/vm.tiktok.com/ZMevil")) {
      res.writeHead(302, { location: "https://evil.example/video/1" });
      return void res.end();
    }
    res.writeHead(404).end();
  });
  await new Promise<void>((resolve) => server.listen(FAKE_EMBED_PORT, resolve));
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

function trekForm(
  blocks: Record<string, unknown>[],
  endingBlocks?: Record<string, unknown>[],
): FormSchemaV1 {
  return {
    schemaVersion: 1,
    meta: { title: "Trek feedback" },
    theme,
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
        id: "q_name",
        type: "short_text",
        order: 0,
        label: "Your name",
        required: false,
        settings: {},
      },
      {
        id: "q_rate",
        type: "rating",
        order: 1,
        label: "How was the trek, {{answer:q_name}}?",
        required: false,
        settings: {},
        blocks,
      },
    ],
    logic: [],
  } as unknown as FormSchemaV1;
}

const instagram = (embedId = `p/${POST}`) => ({
  id: "b_post",
  kind: "embed",
  provider: "instagram",
  embedId,
  size: "width",
  preview: { author: "@sahyadritreks", title: "Rajmachi, 7 Dec", thumb: true },
});

function watchServices(page: Page) {
  const seen: string[] = [];
  page.on("request", (r) => {
    const host = new URL(r.url()).hostname;
    if (SERVICE_HOST.test(host)) seen.push(r.url());
  });
  return seen;
}

test.describe("media blocks under the title", () => {
  let user: Awaited<ReturnType<typeof createConfirmedUser>>;

  test.beforeEach(async () => {
    user = await createConfirmedUser("e2e-embeds");
  });
  test.afterEach(async () => {
    await deleteUser(user.userId);
  });

  test("blocks sit under the title; nothing loads from Instagram until the tap", async ({
    page,
  }) => {
    const { liveLink } = await createPublishedForm(
      user,
      trekForm([
        {
          id: "b_text",
          kind: "text",
          text: "Here are **last weekend's** highlights, {{answer:q_name}}.",
        },
        instagram(),
        { id: "b_line", kind: "divider" },
      ]),
    );
    const seen = watchServices(page);
    await page.route("https://www.instagram.com/**", (route) =>
      route.fulfill({ contentType: "text/html", body: "<body>post</body>" }),
    );
    await page.goto(liveLink);
    await page.getByRole("textbox").fill("Priya");
    await page.keyboard.press("Enter");
    await expect(
      page.getByRole("heading", { name: "How was the trek, Priya?" }),
    ).toBeVisible();
    const blocks = page.getByTestId("content-blocks");
    await expect(blocks.locator("strong")).toHaveText("last weekend's");
    await expect(blocks).toContainText("highlights, Priya.");
    await expect(blocks.locator("hr")).toHaveCount(1);

    const facade = page.getByRole("button", {
      name: "View Instagram post by @sahyadritreks",
    });
    await expect(facade).toBeVisible();
    // The picture comes through Haikuform.
    const img = facade.locator("img");
    await expect(img).toHaveAttribute(
      "src",
      `/api/responses/media/thumb/instagram/embed?id=p%2F${POST}`,
    );
    await expect
      .poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth))
      .toBe(640);
    await expect(page.getByText("Tap to load the Instagram post.")).toBeVisible();
    expect(seen).toEqual([]);

    await facade.click();
    const frame = page.locator("iframe");
    await expect(frame).toHaveAttribute(
      "src",
      `https://www.instagram.com/p/${POST}/embed/captioned/`,
    );
    await expect(frame).toHaveAttribute(
      "sandbox",
      "allow-scripts allow-same-origin allow-popups allow-presentation",
    );
    await expect(frame).toHaveAttribute(
      "referrerpolicy",
      "strict-origin-when-cross-origin",
    );
    expect(seen.every((u) => u.startsWith("https://www.instagram.com/"))).toBe(true);
  });

  test("a deleted post says it isn't available", async ({ page }) => {
    const { liveLink } = await createPublishedForm(
      user,
      trekForm([instagram(`p/${GONE}`)]),
    );
    await adminClient()
      .from("embed_checks")
      .upsert({ provider: "instagram", embed_id: `p/${GONE}`, available: false });
    await page.goto(liveLink);
    await page.getByRole("button", { name: "OK" }).click();
    await expect(page.getByTestId("embed-unavailable")).toContainText(
      "This post isn't available.",
    );
    await expect(page.getByTestId("embed-unavailable")).toContainText("Instagram");
  });

  test("a TikTok fits a 390px phone without sideways scrolling; Answer below scrolls to it", async ({
    browser,
  }) => {
    const { liveLink } = await createPublishedForm(
      user,
      trekForm([
        {
          id: "b_tt",
          kind: "embed",
          provider: "tiktok",
          embedId: TIKTOK,
          size: "width",
          preview: { author: "@sahyadritreks", thumb: true },
        },
        { id: "b_text", kind: "text", text: "Watch it before you rate." },
      ]),
    );
    const context = await browser.newContext({ viewport: { width: 390, height: 700 } });
    const page = await context.newPage();
    await page.route("https://www.tiktok.com/**", (route) =>
      route.fulfill({ contentType: "text/html", body: "<body>player</body>" }),
    );
    await page.goto(liveLink);
    await page.getByRole("button", { name: "OK" }).click();
    await page.getByRole("button", { name: /^Play TikTok video/ }).click();
    const frame = page.locator("iframe");
    await expect(frame).toBeVisible();
    const box = (await frame.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(box.height).toBeLessThanOrEqual(700 * 0.7 + 1);
    expect(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= document.documentElement.clientWidth,
      ),
    ).toBe(true);
    const below = page.getByTestId("answer-below");
    await expect(below).toBeVisible();
    await below.click();
    await expect(below).toBeHidden();
    await context.close();
  });

  test("the builder adds blocks, follows a short link, refuses other sites and stops at six", async ({
    page,
  }) => {
    const { formId } = await createPublishedForm(user, trekForm([]));
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}`);
    await page
      .getByRole("list", { name: "Questions" })
      .getByRole("button", { name: /^2\b/ })
      .first()
      .click();

    const add = page.getByRole("button", { name: "Add under the title" });
    await add.click();
    await page.getByRole("menuitem", { name: /Media from a link/ }).click();
    const link = page.getByPlaceholder("Paste a link to a post, video or track");
    await link.fill("https://example.com/p/abc");
    await link.blur();
    await expect(
      page
        .getByRole("alert")
        .filter({ hasText: "We can't show links from this site yet." }),
    ).toBeVisible();

    await link.fill("https://vm.tiktok.com/ZMevil/");
    await link.blur();
    await expect(
      page
        .getByRole("alert")
        .filter({ hasText: "We can't show links from this site yet." }),
    ).toBeVisible();

    await link.fill("https://vm.tiktok.com/ZMabc123/");
    await link.blur();
    await expect(page.getByText("TikTok video found · @sahyadritreks")).toBeVisible();
    await expect(
      page.getByRole("listitem").filter({ hasText: "TikTok" }).first(),
    ).toBeVisible();

    for (let i = 0; i < 5; i += 1) {
      await add.click();
      await page.getByRole("menuitem", { name: "Divider" }).click();
    }
    await expect(add).toBeDisabled();
    await expect(
      page.getByText("Up to 6 blocks. Remove one to add another."),
    ).toBeVisible();
    await expect(page.getByTestId("blocks-tag")).toHaveText("6 blocks");
    await waitForSaved(page);

    const { data } = await adminClient()
      .from("form_versions")
      .select("schema")
      .eq("form_id", formId)
      .eq("status", "draft")
      .maybeSingle();
    const question = (data?.schema as unknown as FormSchemaV1).questions.find(
      (q) => q.id === "q_rate",
    );
    expect(question?.blocks?.[0]).toMatchObject({
      kind: "embed",
      provider: "tiktok",
      embedId: TIKTOK,
      preview: { author: "@sahyadritreks", thumb: true },
    });
    expect(JSON.stringify(question?.blocks)).not.toContain("vm.tiktok.com");
    expect(question?.blocks).toHaveLength(6);
  });

  test("an Instagram link in the Video box can go under the title instead", async ({
    page,
  }) => {
    const { formId } = await createPublishedForm(user, trekForm([]));
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}`);
    await page
      .getByRole("list", { name: "Questions" })
      .getByRole("button", { name: /^2\b/ })
      .first()
      .click();
    await page.getByRole("tab", { name: "Video" }).click();
    const link = page.getByLabel("Video link");
    await link.fill(`https://www.instagram.com/p/${POST}/`);
    await link.blur();
    await expect(
      page.getByText("Instagram links can't be the main video."),
    ).toBeVisible();
    await page.getByRole("button", { name: "Add it as a content block instead" }).click();
    await expect(
      page.getByRole("list", { name: "Blocks under the title" }),
    ).toContainText("Instagram post");
    await expect(page.getByTestId("blocks-tag")).toHaveText("1 block");
  });

  test("media on an ending needs Pro; text on an ending doesn't", async ({ page }) => {
    const { formId } = await createPublishedForm(user, trekForm([]));
    const setDraft = (schema: FormSchemaV1) =>
      adminClient()
        .from("form_versions")
        .update({ schema: schema as unknown as never })
        .eq("form_id", formId)
        .eq("status", "draft");
    await setDraft(trekForm([], [instagram()]));
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}`);
    const warning = page.getByText(
      /uses Media blocks on endings, which (isn't|aren't) included in your plan/,
    );
    await expect(warning.first()).toBeVisible();

    await setPlan(user.userId, "pro");
    await page.reload();
    await expect(page.getByText("Your name").first()).toBeVisible();
    await expect(warning).toHaveCount(0);

    await setPlan(user.userId, "free");
    await setDraft(
      trekForm([], [{ id: "t", kind: "text", text: "See you on the next trek." }]),
    );
    await page.reload();
    await expect(page.getByText("Your name").first()).toBeVisible();
    await expect(warning).toHaveCount(0);
  });
});
