import { isSitePage, siteFile, templatePagePath } from "./pages";

/**
 * What the proxy does with a request on Haikuform's own host, as far as
 * the marketing website goes (src/proxy.ts):
 *  - page: serve the static file (a rewrite, so the address stays clean)
 *  - redirect: a permanent move (a trailing slash, an old template URL)
 *  - static: a file of the site's (CSS, scripts, llms.txt): served as is,
 *    with no session work
 *  - hidden: public/site's own file names are never an address
 *  - null: not the site's; the app handles it
 */
export type SiteRoute =
  | { kind: "page"; file: string }
  | { kind: "redirect"; to: string }
  | { kind: "static" }
  | { kind: "hidden" }
  | null;

const INDEXNOW_KEY_FILE = /^\/[0-9a-f]{32}\.txt$/;

export function siteRoute(path: string, signedIn: boolean): SiteRoute {
  if (path === "/site" || path.startsWith("/site/")) return { kind: "hidden" };
  if (
    path.startsWith("/assets/") ||
    path === "/llms.txt" ||
    INDEXNOW_KEY_FILE.test(path)
  ) {
    return { kind: "static" };
  }
  const clean =
    path.length > 1 && path.endsWith("/") ? path.replace(/\/+$/, "") || "/" : path;
  // Signed in, Templates is the app's own gallery, where a template
  // becomes a form in one click; the site's hub is for everyone else.
  if (clean === "/templates" && signedIn) return null;
  if (isSitePage(clean)) {
    return clean === path
      ? { kind: "page", file: siteFile(clean) }
      : { kind: "redirect", to: clean };
  }
  // The app's template pages were /templates/<slug> until 18 Dec 2026.
  const old = /^\/templates\/([a-z0-9-]+)$/.exec(clean);
  if (old) {
    const to = templatePagePath(old[1]);
    if (to) return { kind: "redirect", to };
  }
  return null;
}

/** Whether the request carries a Supabase session cookie. Only for
 * choosing which page to show, never for access: the app checks the
 * session itself. */
export function hasSessionCookie(names: string[]): boolean {
  return names.some((name) => /^sb-.+-auth-token(\.\d+)?$/.test(name));
}
