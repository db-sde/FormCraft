import { describe, expect, it } from "vitest";
import {
  filterTemplates,
  readTemplateFilters,
  setupNeeds,
  templateSetupNeeds,
  templatesHref,
  type TemplateCard,
} from "@/domains/templates";
import { previewFromSchema } from "@/domains/forms/queries";

function card(over: Partial<TemplateCard>): TemplateCard {
  return {
    id: over.slug ?? "x",
    slug: "x",
    title: "Untitled",
    kind: "form",
    category: "events",
    categoryLabel: "Events",
    subcategory: null,
    description: null,
    tags: [],
    featured: false,
    requires: [],
    estimatedMinutes: 2,
    preview: previewFromSchema(null),
    questionCount: 3,
    ...over,
  };
}

const library = [
  card({ slug: "rsvp", title: "Wedding RSVP", tags: ["wedding", "guests"] }),
  card({
    slug: "quote",
    title: "Quote request",
    category: "sales-quotes",
    categoryLabel: "Sales & quotes",
    description: "For a wedding photographer or caterer.",
  }),
  card({
    slug: "capitals",
    title: "World capitals quiz",
    kind: "quiz",
    category: "quizzes",
  }),
  card({ slug: "café", title: "Café feedback", subcategory: "Restaurants" }),
];

describe("template gallery filters", () => {
  it("reads only known values from the address", () => {
    expect(
      readTemplateFilters({ q: "  nps ", kind: "quiz", category: "events" }, ["events"]),
    ).toEqual({ q: "nps", kind: "quiz", category: "events" });
    expect(
      readTemplateFilters({ q: ["a", "b"], kind: "survey", category: "nope" }, [
        "events",
      ]),
    ).toEqual({ q: "a", kind: null, category: null });
    expect(readTemplateFilters({ q: "x".repeat(200) }, []).q).toHaveLength(80);
  });

  it("links keep the other filters", () => {
    expect(templatesHref({})).toBe("/templates");
    expect(templatesHref({ q: "rsvp & more", kind: "poll", category: null })).toBe(
      "/templates?q=rsvp+%26+more&kind=poll",
    );
  });

  it("searches title, description, tags and subcategory; title matches first", () => {
    const slugs = (q: string, more = {}) =>
      filterTemplates(library, { q, kind: null, category: null, ...more }).map(
        (t) => t.slug,
      );
    expect(slugs("wedding")).toEqual(["rsvp", "quote"]);
    expect(slugs("WEDDING guests")).toEqual(["rsvp"]);
    expect(slugs("restaurants")).toEqual(["café"]);
    expect(slugs("cafe")).toEqual(["café"]);
    expect(slugs("sales")).toEqual(["quote"]);
    expect(slugs("", { kind: "quiz" })).toEqual(["capitals"]);
    expect(slugs("wedding", { category: "sales-quotes" })).toEqual(["quote"]);
    expect(slugs("nothing like this")).toEqual([]);
  });
});

describe("what a template needs set up", () => {
  const none = { payments: false, bookings: false };
  it("asks for a payment account and a booking type only when missing", () => {
    expect(setupNeeds(["products", "booking", "short_text"], none)).toEqual([
      "payments",
      "bookings",
    ]);
    expect(
      setupNeeds(["products", "booking"], { payments: true, bookings: true }),
    ).toEqual([]);
    expect(setupNeeds(["short_text"], none)).toEqual([]);
    expect(templateSetupNeeds(["bookings", "recall"], none)).toEqual(["bookings"]);
    expect(templateSetupNeeds(["payments"], { payments: true, bookings: false })).toEqual(
      [],
    );
  });
});
