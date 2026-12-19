import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import categories from "../../content/template-library/categories.json";
import { madeWithHref, makeHref, referrerDomain } from "@/domains/flywheel/links";
import {
  decodeSource,
  encodeSource,
  mergeSource,
  readSource,
} from "@/domains/flywheel/source";
import { CARD_WORDS, cardWords, GENERAL_WORDS } from "@/domains/flywheel/headlines";
import { classifyForm } from "@/domains/flywheel/classify";
import { availabilityOf } from "@/domains/forms/availability";
import {
  MadeWithBadge,
  MakeOneCard,
  type MadeWith,
} from "@/components/runtime/made-with";
import { isDarkBackground } from "@/components/runtime/stage-theme";
import {
  DRAFT_KEY,
  clearDraft,
  readDraft,
  writeDraft,
} from "@/components/make/make-draft";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";

/** Growth flywheel, version 1 (P2 + Flywheel pack, 14 Dec 2026). */

const FORM = "6f1c2a7e-3b4d-4e5f-8a9b-0c1d2e3f4a5b";

afterEach(cleanup);

describe("the links a form carries (part 5)", () => {
  it("badge: /made-with with the form, its kind and the link's name", () => {
    expect(
      madeWithHref("https://app.example/", {
        formId: FORM,
        category: "events",
        src: "badge",
      }),
    ).toBe(`https://app.example/made-with?form=${FORM}&t=events&src=badge`);
    expect(
      madeWithHref("https://app.example", {
        formId: FORM,
        category: null,
        src: "embed",
        referrerDomain: "club.example.org",
      }),
    ).toBe(`https://app.example/made-with?form=${FORM}&src=embed&ref=club.example.org`);
  });

  it("card: /make/{template} from the form, never the form's own questions", () => {
    expect(
      makeHref("https://app.example", {
        templateSlug: "event-registration",
        formId: FORM,
        src: "endcard",
      }),
    ).toBe(`https://app.example/make/event-registration?from=${FORM}&src=endcard`);
  });

  it("takes only the host of the page an embed sits on", () => {
    expect(referrerDomain("https://Club.Example.org/races?x=1")).toBe("club.example.org");
    expect(referrerDomain("not a url")).toBeNull();
    expect(referrerDomain("")).toBeNull();
  });
});

describe("where a visitor came from (the 30-day cookie)", () => {
  it("keeps only what looks right", () => {
    expect(
      readSource({
        form: FORM.toUpperCase(),
        src: "badge",
        t: "events",
        ref: "Club.Example.org",
      }),
    ).toEqual({
      formId: FORM,
      src: "badge",
      category: "events",
      templateSlug: null,
      referrerDomain: "club.example.org",
    });
    expect(readSource({ form: "1; drop table", src: "spam", t: "<b>" })).toBeNull();
    expect(readSource({ from: FORM, src: "endcard", tpl: "event-registration" })).toEqual(
      expect.objectContaining({ formId: FORM, templateSlug: "event-registration" }),
    );
  });

  it("round-trips through the cookie and ignores junk", () => {
    const source = readSource({ form: FORM, src: "closed", t: "polls-voting" })!;
    expect(decodeSource(encodeSource(source))).toEqual(source);
    expect(decodeSource("x".repeat(700))).toBeNull();
    expect(decodeSource(undefined)).toBeNull();
  });

  it("keeps the first link they came by, adding the template opened later", () => {
    const first = readSource({ form: FORM, src: "badge", t: "events" });
    const later = readSource({
      from: "11111111-2222-4333-8444-555555555555",
      src: "endcard",
      tpl: "race-sign-up",
    });
    expect(mergeSource(first, later)).toEqual({
      formId: FORM,
      src: "badge",
      category: "events",
      templateSlug: "race-sign-up",
      referrerDomain: null,
    });
    expect(mergeSource(null, later)).toBe(later);
  });
});

describe("the card's words, by category", () => {
  it("has words for every library category, and general words otherwise", () => {
    for (const c of categories) expect(CARD_WORDS[c.id], c.id).toBeDefined();
    expect(cardWords("events").endcard).toBe("Need a race or event sign-up form?");
    expect(cardWords("events").closedTitle).toBe("Running your own event?");
    expect(cardWords(null)).toBe(GENERAL_WORDS);
    expect(cardWords("not-a-category")).toBe(GENERAL_WORDS);
  });
});

describe("a blank form's kind, tagged on publish", () => {
  const form = (title: string, labels: string[] = []) => ({
    meta: { title },
    questions: labels.map((label) => ({ label, type: "short_text" })),
  });
  it("reads the title first, then the questions", () => {
    expect(classifyForm(form("10K Winter Run: sign up", ["Your name"]))).toBe("events");
    expect(classifyForm(form("Club feedback", ["How did we do?"]))).toBe(
      "customer-feedback",
    );
    expect(classifyForm(form("Untitled", ["Upload your CV", "Which position?"]))).toBe(
      "hr-recruiting",
    );
  });
  it("is null when nothing matches", () => {
    expect(classifyForm(form("Untitled form", ["Your name"]))).toBeNull();
  });
});

describe("who took a form down (closed page card)", () => {
  const base = {
    closesAt: null,
    closedMessage: null,
    responseCap: null,
    fullMessage: null,
  };
  it("is the owner for an archived form and staff for a pause or suspension", () => {
    expect(availabilityOf({ ...base, archived: true }, 0)).toMatchObject({
      takenDownBy: "owner",
    });
    expect(availabilityOf({ ...base, pausedByStaff: true }, 0)).toMatchObject({
      takenDownBy: "staff",
    });
    expect(availabilityOf({ ...base, workspaceSuspended: true }, 0)).toMatchObject({
      takenDownBy: "staff",
    });
  });
});

const madeWith = (over: Partial<MadeWith> = {}): MadeWith => ({
  formId: FORM,
  category: "events",
  embedded: false,
  dark: false,
  card: { templateSlug: "event-registration", words: cardWords("events") },
  ...over,
});

describe("the badge (part 1)", () => {
  beforeEach(() => {
    vi.spyOn(Math, "random").mockReturnValue(0.5);
  });
  afterEach(() => vi.restoreAllMocks());

  it("links to /made-with in a new tab, labelled for screen readers", () => {
    render(<MadeWithBadge madeWith={madeWith()} />);
    const link = screen.getByRole("link", {
      name: "Made with Haikuform, opens in a new tab",
    });
    expect(link.getAttribute("href")).toMatch(
      new RegExp(`/made-with\\?form=${FORM}&t=events&src=badge$`),
    );
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noopener");
  });

  it("is fixed bottom right on wider screens, in the page flow on phones", () => {
    render(<MadeWithBadge madeWith={madeWith()} />);
    const wrapper = screen.getByTestId("made-with-badge");
    expect(wrapper.className).toContain("sm:fixed");
    expect(wrapper.className).toContain("sm:right-5");
    expect(wrapper.className).toContain("sm:bottom-5");
    expect(wrapper.className).not.toMatch(/(^| )fixed/);
  });

  it("says embed inside an embed, and turns dark on a dark form", () => {
    render(<MadeWithBadge madeWith={madeWith({ embedded: true, dark: true })} />);
    const link = screen.getByRole("link");
    expect(link.getAttribute("href")).toContain("src=embed");
    expect(link.className).toContain("bg-[#17181c]");
    expect(isDarkBackground({ backgroundColor: "#101214" })).toBe(true);
    expect(isDarkBackground({ backgroundColor: "#ffffff" })).toBe(false);
  });
});

describe("Make one like this (parts 2 and 4)", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
  });
  afterEach(() => vi.useRealTimers());

  it("fades in 600 ms after the thank-you message, and × hides it for good", () => {
    render(<MakeOneCard madeWith={madeWith()} place="endcard" />);
    const card = screen.getByTestId("make-one-card");
    expect(card.className).toContain("opacity-0");
    act(() => {
      vi.advanceTimersByTime(600);
    });
    expect(card.className).toContain("opacity-100");
    expect(screen.getByText("Need a race or event sign-up form?")).toBeTruthy();
    const link = screen.getByRole("link", { name: /Make one like this/ });
    expect(link.getAttribute("href")).toMatch(
      new RegExp(`/make/event-registration\\?from=${FORM}&src=endcard$`),
    );
    fireEvent.click(screen.getByRole("button", { name: "Hide this" }));
    expect(screen.queryByTestId("make-one-card")).toBeNull();
    // For this form only (D-2).
    expect(localStorage.getItem(`haikuform:make-card-hidden:${FORM}`)).toBe("1");
    cleanup();
    render(<MakeOneCard madeWith={madeWith()} place="endcard" />);
    expect(screen.queryByTestId("make-one-card")).toBeNull();
  });

  it("shows straight away on a closed page, with its own words and no ×", () => {
    localStorage.setItem(`haikuform:make-card-hidden:${FORM}`, "1");
    render(<MakeOneCard madeWith={madeWith()} place="closed" />);
    expect(screen.getByText("Running your own event?")).toBeTruthy();
    expect(
      screen.getByRole("link", { name: /Make one free/ }).getAttribute("href"),
    ).toContain("src=closed");
    expect(screen.queryByRole("button", { name: "Hide this" })).toBeNull();
  });

  it("isn't there without a card (paid plans)", () => {
    render(<MakeOneCard madeWith={madeWith({ card: null })} place="endcard" />);
    expect(screen.queryByTestId("make-one-card")).toBeNull();
  });
});

describe("the /make draft, kept in this browser for 7 days", () => {
  const schema = { meta: { title: "Race" } } as unknown as FormSchemaV1;
  beforeEach(() => localStorage.clear());

  it("comes back until 7 days have passed, then is dropped", () => {
    const savedAt = Date.parse("2026-12-14T10:00:00Z");
    writeDraft({
      v: 1,
      draftId: "6f1c2a7e-3b4d-4e5f-8a9b-0c1d2e3f4a5b",
      templateSlug: "event-registration",
      schema,
      savedAt,
    });
    expect(readDraft(savedAt + 6 * 86_400_000)?.templateSlug).toBe("event-registration");
    expect(readDraft(savedAt + 7 * 86_400_000 + 1)).toBeNull();
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
  });

  it("ignores anything that isn't a draft, and clears", () => {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ v: 2 }));
    expect(readDraft()).toBeNull();
    localStorage.setItem(DRAFT_KEY, "{not json");
    expect(readDraft()).toBeNull();
    writeDraft({ v: 1, draftId: "x", templateSlug: "t", schema, savedAt: Date.now() });
    clearDraft();
    expect(readDraft()).toBeNull();
  });
});
