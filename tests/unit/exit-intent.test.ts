import { describe, expect, it } from "vitest";
// @ts-expect-error jsdom ships no types here; only JSDOM is used.
import { JSDOM } from "jsdom";
import {
  DEFAULT_EXIT_CONFIG,
  EXIT_MATCH_JS,
  ExitConfig,
  pageVerdict,
  pathMatches,
  readExitConfig,
  ruleError,
  ruleFrom,
  ruleKind,
  verdictText,
  type ExitConfig as Config,
} from "@/domains/forms/exit-intent";
import {
  buildSdkSnippet,
  EMBED_SDK_SOURCE,
  NEUTRAL_EMBED_SDK_SOURCE,
  parseTrigger,
} from "@/domains/forms/embed-sdk";

/** Exit-intent popups (P3 spec 52). */

const CASES: [rule: string, path: string, matches: boolean][] = [
  ["/pricing*", "/pricing/team", true],
  ["/pricing*", "/pricing", true],
  ["/pricing*", "/plans", false],
  ["/plans", "/plans", true],
  ["/plans", "/plans/", true],
  ["/plans", "/PLANS?x=1#top", true],
  ["/plans", "/plans/team", false],
  ["/checkout*", "/checkout/pay", true],
  ["*blog*", "/news/blog/post", true],
  ["/blog/*/2026", "/blog/kitchens/2026", true],
  ["/blog/*/2026", "/blog/kitchens/2025", false],
  ["/a.b", "/axb", false],
  ["/", "/", true],
  ["/", "/about", false],
];

const jsMatches = new Function(`${EXIT_MATCH_JS}; return exitMatches;`)() as (
  rule: string,
  path: string,
) => boolean;
const jsAllowed = new Function(`${EXIT_MATCH_JS}; return exitPageAllowed;`)() as (
  c: Pick<Config, "include" | "exclude">,
  path: string,
) => boolean;

describe("page rules", () => {
  it.each(CASES)("%s against %s: %s", (rule, path, matches) => {
    expect(pathMatches(rule, path)).toBe(matches);
    // The embed script's copy agrees.
    expect(jsMatches(rule, path)).toBe(matches);
  });

  it("lets a Don't show rule win, and says why in Test a URL", () => {
    const rules = { include: ["/pricing*", "/checkout*"], exclude: ["/checkout*"] };
    expect(pageVerdict(rules, "/pricing/team")).toEqual({
      show: true,
      rule: "/pricing*",
    });
    // HF-122: it says which rule, in the panel's words.
    expect(verdictText(pageVerdict(rules, "/pricing/team"))).toBe(
      "Would show: matches starts with /pricing",
    );
    expect(verdictText(pageVerdict(rules, "/checkout/pay"))).toBe(
      "Wouldn't show: matches starts with /checkout",
    );
    expect(verdictText(pageVerdict(rules, "https://brightdesk.io/blog?x=1"))).toBe(
      "Wouldn't show: not one of the pages it shows on",
    );
    expect(verdictText(pageVerdict({ include: [], exclude: [] }, "/anything"))).toBe(
      "Would show: it shows on all pages",
    );
    for (const path of ["/pricing/team", "/checkout/pay", "/blog"])
      expect(jsAllowed(rules, path)).toBe(pageVerdict(rules, path).show);
  });

  it("names a rule four ways and stores one pattern", () => {
    expect(ruleKind("/plans")).toEqual({ kind: "is", value: "/plans" });
    expect(ruleKind("/pricing*")).toEqual({ kind: "starts", value: "/pricing" });
    expect(ruleKind("*blog*")).toEqual({ kind: "contains", value: "blog" });
    expect(ruleKind("/blog/*/2026")).toEqual({ kind: "matches", value: "/blog/*/2026" });
    expect(ruleFrom("starts", "pricing")).toBe("/pricing*");
    expect(ruleFrom("contains", "blog")).toBe("*blog*");
    expect(ruleFrom("is", "plans")).toBe("/plans");
  });

  it("takes paths only", () => {
    expect(ruleError("/pricing*")).toBeNull();
    expect(ruleError("https://site.com/pricing")).toMatch(/Paths only/);
    expect(ruleError("/pricing?x=1")).toMatch(/Paths only/);
    expect(ruleError("/a,b")).not.toBeNull();
    expect(ruleError("/a b")).not.toBeNull();
    expect(ruleError("x".repeat(201))).not.toBeNull();
  });
});

describe("settings", () => {
  it("fills in the defaults, and refuses what the spec doesn't allow", () => {
    expect(readExitConfig({})).toEqual(DEFAULT_EXIT_CONFIG);
    expect(readExitConfig({ exit: { cap: "1d" } }).cap).toBe("1d");
    expect(readExitConfig({ exit: { cap: "hourly" } })).toEqual(DEFAULT_EXIT_CONFIG);
    const ok = (change: Partial<Config>) =>
      ExitConfig.safeParse({ ...DEFAULT_EXIT_CONFIG, ...change }).success;
    expect(ok({ mobile_time_s: 9 })).toBe(false);
    expect(ok({ mobile_time_s: 300 })).toBe(true);
    expect(ok({ min_time_s: 61 })).toBe(false);
    expect(ok({ min_scroll_pct: 91 })).toBe(false);
    expect(ok({ include: Array.from({ length: 21 }, (_, i) => `/p${i}`) })).toBe(false);
    expect(ok({ exclude: ["https://x.com/a"] })).toBe(false);
  });

  it("puts only the trigger in the code: the rest is saved on the form", () => {
    expect(parseTrigger("exit")).toEqual({ kind: "exit" });
    const code = buildSdkSnippet({
      origin: "https://forms.example.com",
      slug: "pricing-guide",
      mode: "popup",
      trigger: { kind: "exit" },
    });
    expect(code).toContain('data-trigger="exit"');
  });

  it("keeps the brand out of the white-label script", () => {
    expect(NEUTRAL_EMBED_SDK_SOURCE).not.toMatch(/haikuform|hk_exit/i);
    expect(NEUTRAL_EMBED_SDK_SOURCE).toContain("fm_exit_");
  });
});

// ---------------------------------------------------------------------
// The embed script on a page, one fresh page per visit.
// ---------------------------------------------------------------------

const ORIGIN = "https://forms.example.com";

type Page = {
  window: Window & typeof globalThis & Record<string, unknown>;
  beacons: Record<string, unknown>[];
  storage: string[];
  overlays: () => number;
  launchers: () => number;
  settle: () => Promise<void>;
};

function visit({
  path = "/pricing/team",
  attrs = 'data-mode="popup" data-trigger="exit"',
  config = {},
  status = "live",
  exitOnPlan = true,
  phone = false,
  saved = {},
  start = 0,
}: {
  path?: string;
  attrs?: string;
  config?: Partial<Config>;
  status?: string;
  exitOnPlan?: boolean;
  phone?: boolean;
  /** localStorage from the visitor's earlier visits. */
  saved?: Record<string, string>;
  /** Milliseconds on the page once the settings have arrived. */
  start?: number;
} = {}): Page {
  const dom = new JSDOM(
    `<!doctype html><body><div data-haikuform="pricing-guide" ${attrs}></div></body>`,
    {
      url: `https://brightdesk.io${path}`,
      pretendToBeVisual: true,
      runScripts: "outside-only",
    },
  );
  const window = dom.window as Page["window"];
  for (const [k, v] of Object.entries(saved)) window.localStorage.setItem(k, v);
  const storage: string[] = [];
  const proto = window.Storage.prototype;
  const get = proto.getItem;
  const set = proto.setItem;
  proto.getItem = function (key: string) {
    storage.push(`get ${key}`);
    return get.call(this, key);
  };
  proto.setItem = function (key: string, value: string) {
    storage.push(`set ${key}`);
    return set.call(this, key, value);
  };
  const beacons: Record<string, unknown>[] = [];
  Object.defineProperty(window.navigator, "sendBeacon", {
    value: (_url: string, body: string) => {
      beacons.push(JSON.parse(body) as Record<string, unknown>);
      return true;
    },
  });
  window.fetch = (async (url: string) => {
    expect(url).toBe(`${ORIGIN}/api/embed/config/pricing-guide`);
    return {
      ok: true,
      json: async () => ({
        status,
        exit: exitOnPlan ? { ...DEFAULT_EXIT_CONFIG, ...config } : null,
      }),
    };
  }) as unknown as typeof fetch;
  window.matchMedia = ((q: string) => ({
    matches: phone && q === "(pointer: coarse)",
  })) as unknown as typeof window.matchMedia;
  Object.defineProperty(window.document, "currentScript", {
    configurable: true,
    get: () => ({ src: `${ORIGIN}/api/embed/sdk.js` }),
  });
  window.eval(EMBED_SDK_SOURCE);
  return {
    window,
    beacons,
    storage,
    overlays: () => window.document.querySelectorAll("[data-haikuform-overlay]").length,
    // Launchers are shadow hosts on the body or in the embed.
    launchers: () =>
      Array.from(window.document.querySelectorAll("div")).filter(
        (d) => (d as HTMLElement).shadowRoot && !d.hasAttribute("data-haikuform-overlay"),
      ).length,
    // The settings arrive, the watch starts; then `start` passes.
    settle: async () => {
      for (let i = 0; i < 5; i++) await new Promise((r) => setTimeout(r, 0));
      if (start) {
        const before = window.Date.now;
        window.Date.now = () => before() + start;
      }
    },
  };
}

/** The pointer leaving the window: through the top, or a side. */
function leave(page: Page, clientY = 0) {
  const event = new page.window.MouseEvent("mouseout", {
    bubbles: true,
    clientY,
    relatedTarget: null,
  });
  page.window.document.dispatchEvent(event);
}

/** Moves the clock: everything the script reads as "now". */
function later(page: Page, ms: number) {
  const before = page.window.Date.now;
  page.window.Date.now = () => before() + ms;
}

const savedFrom = (page: Page) =>
  Object.fromEntries(
    Object.keys(page.window.localStorage).map((k) => [
      k,
      page.window.localStorage.getItem(k) ?? "",
    ]),
  );

describe("the embed script on a computer", () => {
  it("opens when the pointer leaves through the top after the wait, not through a side", async () => {
    const page = visit();
    await page.settle();
    leave(page); // Before 5 seconds.
    expect(page.overlays()).toBe(0);
    later(page, 5_000);
    leave(page, 300); // Through a side: still inside the top edge.
    expect(page.overlays()).toBe(0);
    leave(page);
    expect(page.overlays()).toBe(1);
    const dialog = page.window.document
      .querySelector("[data-haikuform-overlay]")!
      .shadowRoot!.querySelector('[role="dialog"]')!;
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(page.beacons).toContainEqual(
      expect.objectContaining({ event: "open", trigger: "exit", device: "computer" }),
    );
  });

  it("with Once every 7 days, doesn't show again on the next visit until reset", async () => {
    const first = visit({ start: 10_000 });
    await first.settle();
    leave(first);
    expect(first.overlays()).toBe(1);

    const second = visit({ start: 10_000, saved: savedFrom(first) });
    await second.settle();
    leave(second);
    expect(second.overlays()).toBe(0);

    // Eight days later it may show again.
    const record = JSON.parse(savedFrom(first)["hk_exit_pricing-guide"]!) as {
      last: number;
    };
    const old = {
      "hk_exit_pricing-guide": JSON.stringify({
        ...record,
        last: record.last - 8 * 86_400_000,
      }),
    };
    const third = visit({ start: 10_000, saved: old });
    await third.settle();
    leave(third);
    expect(third.overlays()).toBe(1);

    // resetExitCap, for testing.
    const fourth = visit({ start: 10_000, saved: savedFrom(first) });
    await fourth.settle();
    (fourth.window.Haikuform as { resetExitCap: (s: string) => void }).resetExitCap(
      "pricing-guide",
    );
    leave(fourth);
    expect(fourth.overlays()).toBe(1);
  });

  it("never shows again in this browser after a response, and counts the response", async () => {
    const page = visit({ start: 10_000 });
    await page.settle();
    leave(page);
    const frame = page.window.document
      .querySelector("[data-haikuform-overlay]")!
      .shadowRoot!.querySelector("iframe")!;
    page.window.dispatchEvent(
      new page.window.MessageEvent("message", {
        data: { type: "haikuform:submitted", formId: "f1" },
        origin: ORIGIN,
        source: frame.contentWindow,
      }),
    );
    expect(page.beacons).toContainEqual(
      expect.objectContaining({ event: "submit", trigger: "exit", device: "computer" }),
    );
    const next = visit({
      start: 10_000,
      config: { cap: "always" },
      saved: savedFrom(page),
    });
    await next.settle();
    leave(next);
    expect(next.overlays()).toBe(0);
  });

  it("ignores a submit message from another site", async () => {
    const page = visit({ start: 10_000, config: { cap: "always" } });
    await page.settle();
    page.window.dispatchEvent(
      new page.window.MessageEvent("message", {
        data: { type: "haikuform:submitted" },
        origin: "https://evil.example",
        source: page.window,
      }),
    );
    leave(page);
    expect(page.overlays()).toBe(1);
  });

  it("follows the page rules", async () => {
    const rules = { include: ["/pricing*"], exclude: ["/checkout*"] };
    for (const [path, shows] of [
      ["/pricing/team", 1],
      ["/checkout/pay", 0],
      ["/blog", 0],
    ] as const) {
      const page = visit({ path, start: 10_000, config: rules });
      await page.settle();
      leave(page);
      expect(page.overlays(), path).toBe(shows);
    }
    // The embed's own attributes override the saved rules.
    const page = visit({
      path: "/blog",
      start: 10_000,
      config: rules,
      attrs: 'data-mode="popup" data-trigger="exit" data-pages="/blog*"',
    });
    await page.settle();
    leave(page);
    expect(page.overlays()).toBe(1);
  });

  it("with consent required, touches no storage until the site agrees", async () => {
    const page = visit({ start: 10_000, config: { consent_required: true } });
    await page.settle();
    leave(page);
    expect(page.overlays()).toBe(0);
    expect(page.storage.filter((s) => s.includes("exit"))).toEqual([]);
    (page.window.Haikuform as { consent: (yes: boolean) => void }).consent(true);
    leave(page);
    expect(page.overlays()).toBe(1);
    expect(page.storage).toContain("set hk_exit_pricing-guide");
  });

  it("never opens for a closed form", async () => {
    const page = visit({ start: 10_000, status: "closed" });
    await page.settle();
    leave(page);
    expect(page.overlays()).toBe(0);
  });

  it("below Starter, stays a button that opens on a click", async () => {
    const page = visit({ start: 10_000, exitOnPlan: false });
    await page.settle();
    leave(page);
    expect(page.overlays()).toBe(0);
    expect(page.launchers()).toBe(1);
    // A full-screen overlay has no button of its own: it gets one.
    const full = visit({
      start: 10_000,
      exitOnPlan: false,
      attrs: 'data-mode="full-page" data-trigger="exit"',
    });
    await full.settle();
    expect(full.launchers()).toBe(1);
  });

  it("opens only the first exit popup on a page", async () => {
    const page = visit({ start: 10_000 });
    const second = page.window.document.createElement("div");
    second.setAttribute("data-haikuform", "other-form");
    second.setAttribute("data-mode", "slide-in");
    second.setAttribute("data-trigger", "exit");
    const warnings: string[] = [];
    page.window.console.warn = (m: string) => warnings.push(m);
    page.window.document.body.append(second);
    (page.window.Haikuform as { scan: () => void }).scan();
    await page.settle();
    expect(warnings[0]).toMatch(/Only one exit-intent popup/);
    leave(page);
    expect(page.overlays()).toBe(1);
  });
});

describe("the embed script on a phone", () => {
  function scrollTo(page: Page, y: number) {
    Object.defineProperty(page.window, "scrollY", { configurable: true, value: y });
    page.window.dispatchEvent(new page.window.Event("scroll"));
  }

  it("opens on a quick scroll back up, never on page load", async () => {
    const page = visit({ phone: true, start: 10_000 });
    await page.settle();
    expect(page.overlays()).toBe(0);
    leave(page); // No mouse on a phone.
    expect(page.overlays()).toBe(0);
    scrollTo(page, 2_000);
    scrollTo(page, 1_900); // Not far enough.
    expect(page.overlays()).toBe(0);
    scrollTo(page, 1_500);
    expect(page.overlays()).toBe(1);
    expect(page.beacons).toContainEqual(
      expect.objectContaining({ event: "open", trigger: "exit", device: "phone" }),
    );
  });

  it("stays away on phones when told to", async () => {
    const page = visit({ phone: true, start: 10_000, config: { mobile: "off" } });
    await page.settle();
    scrollTo(page, 2_000);
    scrollTo(page, 1_000);
    expect(page.overlays()).toBe(0);
  });
});

describe("page rules as typed (round-two retest)", () => {
  it("refuses a rule written like a regular expression", async () => {
    const { newRuleError } = await import("@/domains/forms/exit-intent");
    expect(newRuleError("/blog/.*")).toMatch(/only wildcard/);
    expect(newRuleError("/blog/**")).toMatch(/only wildcard/);
    expect(newRuleError("/(a|b)")).not.toBeNull();
    expect(newRuleError("/blog/*/2026")).toBeNull();
  });

  it("says Save's problem in Test a URL, so an empty rule doesn't pass", async () => {
    const { pageRulesError } = await import("@/domains/forms/exit-intent");
    expect(pageRulesError({ onlySome: true, include: [], exclude: [] })).toBe(
      "Add a page to show it on, or choose All pages.",
    );
    expect(pageRulesError({ onlySome: false, include: [], exclude: ["/x"] })).toBeNull();
  });
});
