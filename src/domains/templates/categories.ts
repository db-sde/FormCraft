import categories from "../../../content/template-library/categories.json";

/** The template library's 22 categories, in display order (the
 * library's categories.json). Templates store the id; screens show the
 * name. */
export type TemplateCategory = { id: string; name: string };

export const TEMPLATE_CATEGORIES: readonly TemplateCategory[] = categories.map((c) => ({
  id: c.id,
  name: c.name,
}));

const NAMES = new Map(TEMPLATE_CATEGORIES.map((c) => [c.id, c.name]));

/** A category's name; older templates stored the name itself. */
export function categoryName(category: string): string {
  return NAMES.get(category) ?? category;
}

/** Every category the gallery shows: the library's, in order, then any
 * other a template uses (older or test templates), by name. */
export function galleryCategories(
  templates: readonly { category: string }[],
): TemplateCategory[] {
  const extra = [...new Set(templates.map((t) => t.category))]
    .filter((id) => !NAMES.has(id))
    .sort((a, b) => a.localeCompare(b));
  return [...TEMPLATE_CATEGORIES, ...extra.map((id) => ({ id, name: id }))];
}

/** Where a category sits in the list (unknown ones last). */
export function categoryRank(category: string): number {
  const i = TEMPLATE_CATEGORIES.findIndex((c) => c.id === category);
  return i === -1 ? TEMPLATE_CATEGORIES.length : i;
}
