import type { TemplateCard, TemplateKind } from "./queries";

/** What the template gallery is showing: a search, a kind, a category.
 * Read from the address (`/templates?q=…&kind=quiz&category=…`), so a
 * filtered gallery is a link and works without JavaScript. */
export type TemplateFilters = {
  q: string;
  kind: TemplateKind | null;
  category: string | null;
};

export const KIND_FILTERS: { kind: TemplateKind | null; label: string }[] = [
  { kind: null, label: "All" },
  { kind: "form", label: "Forms" },
  { kind: "quiz", label: "Quizzes" },
  { kind: "poll", label: "Polls" },
];

type Param = string | string[] | undefined;
const one = (value: Param) => (Array.isArray(value) ? value[0] : value) ?? "";

/** The filters in an address; anything unknown is ignored. */
export function readTemplateFilters(
  params: { q?: Param; kind?: Param; category?: Param },
  categories: readonly string[],
): TemplateFilters {
  const kind = one(params.kind);
  const category = one(params.category);
  return {
    q: one(params.q).trim().slice(0, 80),
    kind: kind === "form" || kind === "quiz" || kind === "poll" ? kind : null,
    category: categories.includes(category) ? category : null,
  };
}

/** The gallery address for some filters. */
export function templatesHref(filters: Partial<TemplateFilters>): string {
  const params = new URLSearchParams();
  if (filters.q) params.set("q", filters.q);
  if (filters.kind) params.set("kind", filters.kind);
  if (filters.category) params.set("category", filters.category);
  const query = params.toString();
  return query ? `/templates?${query}` : "/templates";
}

const fold = (text: string) =>
  text.toLowerCase().normalize("NFKD").replace(/\p{M}/gu, "");

/**
 * The templates the filters let through, in gallery order. A search
 * looks at the title, description, tags, subcategory and category;
 * every word must match somewhere. Title matches come first.
 */
export function filterTemplates(
  templates: TemplateCard[],
  filters: TemplateFilters,
): TemplateCard[] {
  const words = fold(filters.q).split(/\s+/).filter(Boolean);
  const kept = templates.filter(
    (t) =>
      (!filters.kind || t.kind === filters.kind) &&
      (!filters.category || t.category === filters.category),
  );
  if (words.length === 0) return kept;
  const inTitle: TemplateCard[] = [];
  const elsewhere: TemplateCard[] = [];
  for (const t of kept) {
    const title = fold(t.title);
    const text = fold(
      [t.title, t.description, t.subcategory, t.categoryLabel, ...t.tags].join(" "),
    );
    if (!words.every((w) => text.includes(w))) continue;
    (words.every((w) => title.includes(w)) ? inTitle : elsewhere).push(t);
  }
  return [...inTitle, ...elsewhere];
}
