// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  EMBED_SDK_SOURCE,
  buildSdkSnippet,
  hiddenAttribute,
} from "@/domains/forms/embed-sdk";

/** The WordPress plugin's side of the embed script (P1 spec 6). */

/** Runs the embed script as if loaded from `origin`, on the current page. */
function runSdk(origin = "https://forms.example.com") {
  delete (window as unknown as Record<string, unknown>).Haikuform;
  delete (window as unknown as Record<string, unknown>).FormCraft;
  Object.defineProperty(document, "currentScript", {
    configurable: true,
    get: () => ({ src: `${origin}/api/embed/sdk.js` }),
  });
  new Function(EMBED_SDK_SOURCE)();
}

describe("embed snippets from WordPress", () => {
  beforeEach(() => {
    document.body.innerHTML = "";
    sessionStorage.clear();
    window.history.replaceState(
      null,
      "",
      "/pricing?utm_source=newsletter&utm_medium=email&x=1",
    );
    document.title = "Kitchen remodels";
    navigator.sendBeacon = vi.fn(() => true);
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("tags its events with the source", () => {
    expect(
      buildSdkSnippet({
        origin: "https://forms.example.com",
        slug: "site-visit",
        mode: "inline",
        source: "wordpress",
      }),
    ).toContain('data-source="wordpress"');
    // Anything else isn't passed on.
    expect(
      buildSdkSnippet({
        origin: "https://forms.example.com",
        slug: "site-visit",
        mode: "inline",
        source: 'x" onload="alert(1)',
      }),
    ).not.toContain("onload");

    document.body.innerHTML =
      '<div data-haikuform="site-visit" data-source="wordpress"></div>';
    runSdk();
    const beacon = vi.mocked(navigator.sendBeacon).mock.calls[0];
    expect(beacon[0]).toBe("https://forms.example.com/api/embed/events");
    expect(JSON.parse(String(beacon[1]))).toMatchObject({
      slug: "site-visit",
      event: "impression",
      source: "wordpress",
    });
  });

  it("sends hidden values and page details on the form's link", () => {
    document.body.innerHTML = `<div data-haikuform="site-visit" data-page-details="1" data-hidden='${JSON.stringify(
      { source: "wordpress", name: "Asha K", embed: "0", fc_fbp: "x", "Bad Name": "y" },
    )}'></div>`;
    runSdk();
    const src = new URL(document.querySelector("iframe")!.src);
    expect(src.origin + src.pathname).toBe("https://forms.example.com/f/site-visit");
    expect(src.searchParams.get("embed")).toBe("1");
    expect(src.searchParams.get("source")).toBe("wordpress");
    expect(src.searchParams.get("name")).toBe("Asha K");
    expect(src.searchParams.get("page_url")).toBe(
      "http://localhost:3000/pricing?utm_source=newsletter&utm_medium=email&x=1",
    );
    expect(src.searchParams.get("page_title")).toBe("Kitchen remodels");
    expect(src.searchParams.get("utm_source")).toBe("newsletter");
    expect(src.searchParams.get("utm_medium")).toBe("email");
    expect(src.searchParams.has("utm_campaign")).toBe(false);
    // The form page's own parameters can't be set this way.
    expect(src.searchParams.getAll("embed")).toEqual(["1"]);
    expect(src.searchParams.has("fc_fbp")).toBe(false);
    expect(src.searchParams.has("Bad Name")).toBe(false);
  });

  it("sends no page details unless asked", () => {
    document.body.innerHTML = '<div data-haikuform="site-visit"></div>';
    runSdk();
    const src = new URL(document.querySelector("iframe")!.src);
    expect(src.searchParams.has("page_url")).toBe(false);
    expect(src.searchParams.has("utm_source")).toBe(false);
  });

  it("keeps a fixed height when given one, and grows otherwise", () => {
    document.body.innerHTML =
      '<div id="a" data-haikuform="one" data-height="700"></div><div id="b" data-haikuform="two"></div>';
    runSdk();
    const [fixed, grows] = Array.from(document.querySelectorAll("iframe"));
    expect(fixed.style.height).toBe("700px");
    expect(grows.style.height).toBe("600px");
    for (const frame of [fixed, grows]) {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: { type: "haikuform:height", height: 900 },
          source: frame.contentWindow,
        }),
      );
    }
    expect(fixed.style.height).toBe("700px");
    expect(grows.style.height).toBe("900px");
  });

  it("gives overlays a 44px close button", () => {
    document.body.innerHTML =
      '<div data-haikuform="site-visit" data-mode="button"></div>';
    runSdk();
    (window as unknown as { Haikuform: { open: (s: string) => void } }).Haikuform.open(
      "site-visit",
    );
    const overlay = document.querySelector("[data-haikuform-overlay]")!;
    const close = overlay.shadowRoot!.querySelector('button[aria-label="Close"]')!;
    expect(close.getAttribute("style")).toContain("width:44px;height:44px");
  });

  it("checks hidden values before they go in a snippet", () => {
    expect(
      JSON.parse(
        hiddenAttribute({
          source: "wordpress",
          theme: "dark",
          fc_fbclid: "x",
          "Not OK": "y",
          long: "z".repeat(600),
        })!,
      ),
    ).toEqual({ source: "wordpress", long: "z".repeat(500) });
    expect(hiddenAttribute({})).toBeNull();
  });
});
