import { SITE_PAGES_JSON } from "./pages.generated";

/** The site's canonical address (website/src/lib.py SITE): every page's
 * canonical link and sitemap entry use it. */
export const SITE_ORIGIN = "https://www.haikuform.com";

/**
 * The marketing website's pages (website/, built into public/site by
 * `npm run site:build`). Each entry is a clean address and its sitemap
 * priority (null: not listed, e.g. noindex pages). The list is a JSON
 * string, not a JSON import, so the type checker doesn't model 1,200
 * literal tuples.
 */
const PAGES = (JSON.parse(SITE_PAGES_JSON) as { pages: [string, number | null][] }).pages;

const SITE_PAGES = new Set(PAGES.map(([path]) => path));

/** Template slug → its category, from /templates/<category>/<slug>. */
const TEMPLATE_CATEGORY = new Map<string, string>();
for (const [path] of PAGES) {
  const m = /^\/templates\/([a-z0-9-]+)\/([a-z0-9-]+)$/.exec(path);
  if (m) TEMPLATE_CATEGORY.set(m[2], m[1]);
}

/** Whether the site has a page at this address (no trailing slash). */
export function isSitePage(path: string): boolean {
  return SITE_PAGES.has(path);
}

/** The static file in public/ that holds the page at `path`. */
export function siteFile(path: string): string {
  return path === "/" ? "/site/index.html" : `/site${path}/index.html`;
}

/** The site's page for a template, /templates/<category>/<slug>; null if
 * the site has none. */
export function templatePagePath(slug: string): string | null {
  const category = TEMPLATE_CATEGORY.get(slug);
  return category ? `/templates/${category}/${slug}` : null;
}

/** The pages sitemap.xml lists, with their priority. */
export function sitemapPages(): { path: string; priority: number }[] {
  return PAGES.filter((p): p is [string, number] => p[1] !== null).map(
    ([path, priority]) => ({ path, priority }),
  );
}
