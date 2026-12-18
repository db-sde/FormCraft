// @vitest-environment jsdom
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render } from "@testing-library/react";
import {
  celebrationOf,
  confettiColors,
  ENDING_ICONS,
  redirectsByItself,
} from "@/domains/forms/celebration";
import { parseFormSchema } from "@/domains/forms/schema";
import { publishBlockedBy } from "@/domains/billing/schema-features";
import { PLAN_ENTITLEMENTS } from "@/domains/billing/catalog";
import { EMBED_SDK_SOURCE, NEUTRAL_EMBED_SDK_SOURCE } from "@/domains/forms/embed-sdk";
import { uiStrings, LANGUAGE_CODES } from "@/domains/forms/i18n";
import { convertLibraryTemplate } from "@/domains/templates/library";
import { buttonLink, BUTTON_LABEL_MAX } from "@/components/builder/ending-touches";
import { EndingCelebration } from "@/components/runtime/celebration";

/** P1 spec 17: ending page touches. */

function withEnding(ending: Record<string, unknown>) {
  return parseFormSchema({
    schemaVersion: 1,
    meta: { title: "Rajmachi trek booking" },
    theme: {},
    endings: [{ id: "booked", title: "You're booked", isDefault: true, ...ending }],
    questions: [
      { id: "name", type: "short_text", order: 0, label: "Your name", settings: {} },
    ],
    logic: [],
  });
}

const template = (category: string, slug: string) =>
  convertLibraryTemplate(
    JSON.parse(
      readFileSync(
        join(
          __dirname,
          "..",
          "..",
          "website",
          "src",
          "data",
          "templates-v2",
          "templates",
          category,
          `${slug}.json`,
        ),
        "utf8",
      ),
    ),
  );

function reduceMotion(on: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn((query: string) => ({
      matches: on && query.includes("reduce"),
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })),
  );
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("celebration settings", () => {
  it("defaults to the tick, as endings always showed", () => {
    expect(celebrationOf({})).toEqual({ kind: "tick" });
    expect(celebrationOf({ celebration: { kind: "none" } })).toEqual({ kind: "none" });
    // An icon with none picked yet shows the tick.
    expect(celebrationOf({ celebration: { kind: "icon" } })).toEqual({ kind: "tick" });
    expect(celebrationOf({ celebration: { kind: "icon", icon: "tent" } })).toEqual({
      kind: "icon",
      icon: "tent",
    });
  });

  it("saves each ending's own celebration, button switch and blocks", () => {
    const schema = withEnding({
      celebration: { kind: "confetti" },
      redirectUrl: "https://sahyadritreks.in",
      buttonLabel: "Back to Sahyadri Treks",
      autoRedirect: false,
      blocks: [{ id: "kit", kind: "text", text: "We've sent the kit list." }],
    });
    expect(schema.endings[0].celebration).toEqual({ kind: "confetti" });
    expect(schema.endings[0].autoRedirect).toBe(false);
    expect(() => withEnding({ celebration: { kind: "fireworks" } })).toThrow();
    expect(() => withEnding({ celebration: { kind: "icon", icon: "skull" } })).toThrow();
    for (const icon of ENDING_ICONS) {
      expect(() => withEnding({ celebration: { kind: "icon", icon } })).not.toThrow();
    }
  });

  it("confetti uses the button colour and two lighter tints", () => {
    expect(confettiColors("#C2410C")).toEqual(["#c2410c", "#d78461", "#eabdaa"]);
    expect(confettiColors("not a colour")).toHaveLength(3);
  });

  it("keeps the confetti script small", () => {
    const size = statSync(
      join(__dirname, "..", "..", "src", "components", "runtime", "confetti.ts"),
    ).size;
    expect(size).toBeLessThan(5 * 1024);
  });
});

describe("the redirect", () => {
  it("only goes by itself when the switch is on; older links still do", () => {
    expect(redirectsByItself({})).toBe(true);
    expect(redirectsByItself({ autoRedirect: true })).toBe(true);
    expect(redirectsByItself({ autoRedirect: false })).toBe(false);
  });

  it("takes https links, adding https:// to a bare address", () => {
    expect(buttonLink("sahyadritreks.in")).toBe("https://sahyadritreks.in");
    expect(buttonLink("https://sahyadritreks.in/kit?x=1")).toBe(
      "https://sahyadritreks.in/kit?x=1",
    );
    expect(buttonLink("http://sahyadritreks.in")).toBeNull();
    expect(buttonLink("javascript:alert(1)")).toBeNull();
    expect(buttonLink("localhost")).toBeNull();
    expect(buttonLink("")).toBeNull();
    expect(BUTTON_LABEL_MAX).toBe(40);
  });

  it("the embed script only follows its own frames, to http(s) links", () => {
    expect(EMBED_SDK_SOURCE).toContain(
      'type === "haikuform:redirect" && e.origin === origin',
    );
    expect(EMBED_SDK_SOURCE).toContain("/^https?:\\/\\//i.test(d.url)");
    expect(EMBED_SDK_SOURCE).toContain("if (!ours) return;");
    // A popup closes before the page goes.
    expect(EMBED_SDK_SOURCE).toMatch(
      /if \(open\) close\(\);\s+window\.location\.href = d\.url;/,
    );
    expect(NEUTRAL_EMBED_SDK_SOURCE).toContain('type === "form:redirect"');
    expect(NEUTRAL_EMBED_SDK_SOURCE).not.toContain("haikuform");
  });

  it("says the countdown in every language", () => {
    for (const code of LANGUAGE_CODES) {
      const t = uiStrings(code);
      expect(t.takingYouTo, code).toContain("{host}");
      expect(t.takingYouTo, code).toContain("{n}");
      expect(t.stayHere, code).toBeTruthy();
    }
  });
});

describe("the celebration on screen", () => {
  it("draws the tick in, and confetti behind a layer that takes no taps", () => {
    reduceMotion(false);
    const { container } = render(
      <EndingCelebration celebration={{ kind: "confetti" }} color="#c2410c" />,
    );
    const canvas = document.querySelector("canvas")!;
    expect(canvas).not.toBeNull();
    expect(canvas.getAttribute("aria-hidden")).toBe("true");
    expect(canvas.className).toContain("pointer-events-none");
    expect(container.querySelector(".fc-tick-path")).not.toBeNull();
  });

  it("with less motion, only a still tick", () => {
    reduceMotion(true);
    const { container } = render(
      <EndingCelebration celebration={{ kind: "confetti" }} color="#c2410c" />,
    );
    expect(document.querySelector("canvas")).toBeNull();
    expect(container.querySelector("[data-celebration=confetti] path")).not.toBeNull();
  });

  it("shows an icon, or nothing", () => {
    reduceMotion(false);
    const icon = render(
      <EndingCelebration celebration={{ kind: "icon", icon: "tent" }} color="#000000" />,
    );
    expect(icon.container.querySelector("[data-celebration=icon] svg")).not.toBeNull();
    icon.unmount();
    const none = render(
      <EndingCelebration celebration={{ kind: "none" }} color="#000000" />,
    );
    expect(none.container.innerHTML).toBe("");
  });

  it("never moves on the builder's canvas", () => {
    reduceMotion(false);
    const { container } = render(
      <EndingCelebration celebration={{ kind: "confetti" }} color="#c2410c" still />,
    );
    expect(document.querySelector("canvas")).toBeNull();
    expect(container.querySelector(".fc-tick-path")).toBeNull();
  });
});

describe("plans and templates", () => {
  it("a text block on an ending works on Free; media needs Pro", () => {
    const text = withEnding({
      celebration: { kind: "confetti" },
      blocks: [{ id: "kit", kind: "text", text: "Bring 2 litres of water." }],
    });
    expect(publishBlockedBy(text, PLAN_ENTITLEMENTS.free)).toBeNull();
    const media = withEnding({
      blocks: [
        {
          id: "pack",
          kind: "embed",
          provider: "tiktok",
          embedId: "7311234567890123456",
          size: "width",
        },
      ],
    });
    expect(publishBlockedBy(media, PLAN_ENTITLEMENTS.free)).toMatch(
      /Media blocks on endings.*Pro/,
    );
    expect(publishBlockedBy(media, PLAN_ENTITLEMENTS.pro)).toBeNull();
  });

  it("booking and sign-up templates end with confetti; the rest keep the tick", () => {
    const booking = template("bookings", "salon-appointment-booking-form");
    expect(booking.schema.endings[0].celebration).toEqual({ kind: "confetti" });
    const workshop = template("events", "paid-workshop-registration-form");
    expect(workshop.schema.endings[0].celebration).toEqual({ kind: "confetti" });
    // "You're on the waitlist" doesn't celebrate.
    expect(workshop.schema.endings[1].celebration).toBeUndefined();
    const cancel = template("bookings", "appointment-cancellation-form");
    expect(cancel.schema.endings[0].celebration).toBeUndefined();
    const feedback = template("events", "post-event-feedback-survey");
    expect(feedback.schema.endings[0].celebration).toBeUndefined();
  });
});
