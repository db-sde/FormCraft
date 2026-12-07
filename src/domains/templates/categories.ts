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

/** Where a category sits in the list (unknown ones last). */
export function categoryRank(category: string): number {
  const i = TEMPLATE_CATEGORIES.findIndex((c) => c.id === category);
  return i === -1 ? TEMPLATE_CATEGORIES.length : i;
}
