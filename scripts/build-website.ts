/**
 * Builds the marketing website (website/, the static Python generator
 * from the 18 Dec 2026 handoff) into the app:
 *
 *   public/site/<path>/index.html   every page (src/proxy.ts rewrites
 *                                    the clean address to it)
 *   public/assets/...               the site's CSS, scripts, brand files
 *                                    and self-hosted font
 *   public/llms.txt, public/<IndexNow key>.txt
 *   src/lib/site/pages.generated.ts the page list the proxy and
 *                                    sitemap.xml read
 *
 *   npm run site:build
 *
 * Needs python3. The output is committed, so the app's own build never
 * runs Python. What changes on the way in, and why:
 *  - Privacy, terms and subprocessors stay the app's own live pages
 *    (owner, 18 Dec 2026); the homepage design options aren't published.
 *  - Google Fonts become the same font served from this site (no
 *    visitor's address goes to Google, and the CSP stays 'self').
 *  - Inline scripts move to files, so the pages run under a CSP with
 *    no 'unsafe-inline' for scripts.
 *  - Every form posting to /api/ gets a hidden field bots fill in.
 *  - Asset links carry a content hash, so they can be cached for a year.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { HONEYPOT_FIELD } from "../src/domains/site/fields";

const ROOT = join(__dirname, "..");
const GENERATOR = join(ROOT, "website", "src", "build.py");
const SITE_ASSETS = join(ROOT, "website", "assets");
const PUBLIC = join(ROOT, "public");
const PAGES_OUT = join(PUBLIC, "site");
const ASSETS_OUT = join(PUBLIC, "assets");
const MANIFEST = join(ROOT, "src", "lib", "site", "pages.generated.ts");
const FONT_DIR = join(
  ROOT,
  "node_modules",
  "@fontsource",
  "zen-kaku-gothic-new",
  "files",
);

/** Pages the app serves itself, or that aren't published. */
const SKIP = [
  /^\/legal\/(privacy|terms|subprocessors)$/,
  /^\/home-options(\/|$)/,
  /^\/404$/,
];

const hash = (data: string | Buffer) =>
  createHash("sha256").update(data).digest("hex").slice(0, 12);

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

/** `templates/education/x/index.html` → `/templates/education/x`. */
function pathOf(rel: string): string {
  if (rel === "index.html") return "/";
  if (rel === "404.html") return "/404";
  return "/" + rel.replace(/\/index\.html$/, "");
}

function fontCss(): string {
  return [400, 500, 700]
    .map((weight) => {
      const file = `zen-kaku-gothic-new-latin-${weight}-normal.woff2`;
      return `@font-face{font-family:'Zen Kaku Gothic New';font-style:normal;font-display:swap;font-weight:${weight};src:url(/assets/fonts/${file}) format('woff2')}`;
    })
    .join("\n");
}

const GOOGLE_FONTS =
  /<link rel="preconnect" href="https:\/\/fonts\.googleapis\.com"><link rel="preconnect" href="https:\/\/fonts\.gstatic\.com" crossorigin>\s*<link rel="stylesheet" href="https:\/\/fonts\.googleapis\.com\/css2\?[^"]*">/;

function main() {
  const out = mkdtempSync(join(tmpdir(), "haikuform-site-"));
  try {
    execFileSync("python3", [GENERATOR], {
      env: { ...process.env, SITE_OUT: out },
      stdio: ["ignore", "inherit", "inherit"],
    });

    rmSync(PAGES_OUT, { recursive: true, force: true });
    rmSync(ASSETS_OUT, { recursive: true, force: true });
    cpSync(SITE_ASSETS, ASSETS_OUT, { recursive: true });
    mkdirSync(join(ASSETS_OUT, "fonts"), { recursive: true });
    mkdirSync(join(ASSETS_OUT, "js"), { recursive: true });
    for (const weight of [400, 500, 700]) {
      const file = `zen-kaku-gothic-new-latin-${weight}-normal.woff2`;
      copyFileSync(join(FONT_DIR, file), join(ASSETS_OUT, "fonts", file));
    }
    writeFileSync(join(ASSETS_OUT, "fonts.css"), fontCss() + "\n");
    writeFileSync(
      join(ASSETS_OUT, "site-app.css"),
      // The hidden field bots fill in (see src/domains/site/fields.ts).
      `.hf-hp{position:absolute!important;left:-10000px!important;width:1px;height:1px;overflow:hidden}\n`,
    );

    // A version on every asset link, from the file's content.
    const versions = new Map<string, string>();
    for (const file of walk(ASSETS_OUT)) {
      versions.set("/" + relative(PUBLIC, file), hash(readFileSync(file)));
    }
    const versioned = (url: string) => {
      const v = versions.get(url);
      return v ? `${url}?v=${v}` : url;
    };

    const pages: [string, number | null][] = [];
    const sitemap = new Map<string, number>();
    const sitemapXml = readFileSync(join(out, "sitemap.xml"), "utf8");
    for (const m of sitemapXml.matchAll(
      /<loc>https:\/\/www\.haikuform\.com([^<]*)<\/loc>.*?<priority>([\d.]+)<\/priority>/g,
    )) {
      sitemap.set(m[1] || "/", Number(m[2]));
    }

    let inlineScripts = 0;
    let honeypots = 0;
    for (const file of walk(out).filter((f) => f.endsWith(".html"))) {
      const rel = relative(out, file);
      const path = pathOf(rel);
      if (SKIP.some((re) => re.test(path))) continue;
      let html = readFileSync(file, "utf8");

      if (!GOOGLE_FONTS.test(html) && html.includes("fonts.googleapis.com")) {
        throw new Error(`${path}: a Google Fonts link this script doesn't recognise`);
      }
      html = html.replace(
        GOOGLE_FONTS,
        '<link rel="stylesheet" href="/assets/fonts.css"><link rel="stylesheet" href="/assets/site-app.css">',
      );

      html = html.replace(/<script>([\s\S]*?)<\/script>/g, (_, code: string) => {
        const name = `/assets/js/${hash(code)}.js`;
        const target = join(PUBLIC, name);
        if (!existsSync(target)) writeFileSync(target, code);
        versions.set(name, hash(code));
        inlineScripts += 1;
        return `<script src="${name}"></script>`;
      });

      html = html.replace(
        /(<form\b[^>]*\baction="\/api\/[^"]*"[^>]*>)/g,
        (form: string) => {
          honeypots += 1;
          return `${form}<input class="hf-hp" type="text" name="${HONEYPOT_FIELD}" tabindex="-1" autocomplete="off" aria-hidden="true">`;
        },
      );

      html = html.replace(
        /(href|src)="(\/assets\/[^"?#]+)"/g,
        (_, attr: string, url: string) =>
          url.startsWith("/assets/brand/")
            ? `${attr}="${url}"`
            : `${attr}="${versioned(url)}"`,
      );

      if (/<script>/.test(html)) throw new Error(`${path}: an inline script is left`);
      if (/https:\/\/fonts\.g/.test(html))
        throw new Error(`${path}: a Google Fonts link is left`);

      const target = join(PAGES_OUT, rel === "index.html" ? "index.html" : rel);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, html);
      pages.push([path, sitemap.get(path) ?? null]);
    }

    for (const name of readdirSync(out)) {
      if (name === "llms.txt" || /^[0-9a-f]{32}\.txt$/.test(name)) {
        copyFileSync(join(out, name), join(PUBLIC, name));
      }
    }

    pages.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    mkdirSync(dirname(MANIFEST), { recursive: true });
    writeFileSync(
      MANIFEST,
      [
        "// Written by scripts/build-website.ts (npm run site:build). Don't edit.",
        "// prettier-ignore",
        `export const SITE_PAGES_JSON = ${JSON.stringify(JSON.stringify({ pages }))};`,
        "",
      ].join("\n"),
    );
    console.log(
      `${pages.length} pages, ${inlineScripts} inline scripts moved to files, ${honeypots} forms given a hidden field`,
    );
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
}

main();
