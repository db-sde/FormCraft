// Checks, after `next build`, that the routes carrying the PDF printer
// (P3 spec 29) ship everything it needs (bug list HF-101). It packs each
// route's traced files into an empty folder, the way Vercel builds a
// function, then loads playwright-core from there and looks for the
// serverless Chromium and the fonts. A file left out by tracing fails
// here instead of on the live site ("The PDF printer didn't start").
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";

const ROOT = process.cwd();
const DIST = process.env.NEXT_DIST_DIR ?? ".next";
const PRINTER = [
  /node_modules\/playwright-core\/browsers\.json$/,
  /node_modules\/@sparticuz\/chromium\/bin\/chromium\.br$/,
  /node_modules\/@fontsource\/noto-sans-devanagari\/files\/.*-normal\.woff2$/,
];
const FILLER = [
  /node_modules\/@fontsource\/noto-sans-devanagari\/files\/.*-normal\.woff$/,
];
const ROUTES = [
  { route: "api/documents/run", needs: [...PRINTER, ...FILLER], printer: true },
  { route: "api/forms/[id]/document-templates/preview", needs: PRINTER, printer: true },
  {
    route: "api/forms/[id]/pdf-templates/[templateId]/preview",
    needs: FILLER,
    printer: false,
  },
];

let failed = false;
for (const { route, needs, printer } of ROUTES) {
  const nft = path.join(ROOT, DIST, "server/app", route, "route.js.nft.json");
  if (!existsSync(nft)) {
    console.error(`✗ ${route}: no trace at ${nft} (run next build first)`);
    failed = true;
    continue;
  }
  const out = mkdtempSync(path.join(tmpdir(), "printer-fn-"));
  const shipped = [];
  for (const file of JSON.parse(readFileSync(nft, "utf8")).files) {
    const src = path.resolve(path.dirname(nft), file);
    const rel = path.relative(ROOT, src);
    if (rel.startsWith("..") || !existsSync(src)) continue;
    shipped.push(rel.split(path.sep).join("/"));
    const dst = path.join(out, rel);
    mkdirSync(path.dirname(dst), { recursive: true });
    try {
      copyFileSync(src, dst);
    } catch {
      // A folder entry: its files are listed on their own.
    }
  }
  const problems = needs
    .filter((re) => !shipped.some((f) => re.test(f)))
    .map((re) => `missing ${re.source.replaceAll("\\", "")}`);
  if (printer)
    try {
      const pw = createRequire(path.join(out, "route.js"))("playwright-core");
      if (typeof pw.chromium?.launch !== "function")
        problems.push("playwright-core has no chromium");
    } catch (error) {
      problems.push(
        `playwright-core won't load: ${String(error.message).split("\n")[0]}`,
      );
    }
  rmSync(out, { recursive: true, force: true });
  if (problems.length) {
    failed = true;
    console.error(`✗ ${route}\n  ${problems.join("\n  ")}`);
  } else {
    console.log(`✓ ${route}: the printer's files are all there`);
  }
}
process.exit(failed ? 1 : 0);
