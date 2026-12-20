import { documentHtml as pageHtml, FONT_STACK } from "./preview-html";
import { readFileSync } from "node:fs";
import path from "node:path";
import { PDFDocument } from "pdf-lib";
import type { Browser } from "playwright-core";
import { escapeHtml } from "./language";
import { DOCUMENT_FAILED, MAX_PAGES, RENDER_TIMEOUT_MS, type DocPage } from "./settings";

/**
 * Prints a filled HTML document to PDF with headless Chromium (P3 spec
 * 29): @sparticuz/chromium in Vercel's functions, the Chromium that
 * Playwright installs everywhere else (CHROMIUM_PATH overrides both).
 *
 * The owner's HTML runs with JavaScript off and no network: every
 * request is refused except pictures from Haikuform's own public
 * storage, so a template can't be used to reach internal addresses.
 * Answers' pictures (uploads, signatures) arrive as data: URLs. Text is
 * set in Noto Sans, with its Devanagari, Bengali, Tamil and Arabic
 * families bundled, so answers in those scripts never print as boxes.
 */

export { DOCUMENT_FAILED };

export class RenderError extends Error {
  /** False when trying again can't help (too many pages). */
  retry: boolean;
  /** The technical cause, for the error log only. */
  detail?: string;
  constructor(message: string, retry = true, detail?: string) {
    super(message);
    this.retry = retry;
    this.detail = detail;
  }
}

const FONT_ROOT = path.join(process.cwd(), "node_modules/@fontsource");

type Face = { family: string; file: string; weight: 400 | 700; range?: RegExp };

const FACES: Face[] = [
  ...(["latin", "latin-ext", "cyrillic", "greek", "vietnamese"] as const).flatMap(
    (subset) =>
      ([400, 700] as const).map((weight) => ({
        family: "HK Sans",
        file: `noto-sans/files/noto-sans-${subset}-${weight}-normal.woff2`,
        weight,
      })),
  ),
  ...(
    [
      ["HK Devanagari", "devanagari", /[ऀ-ॿ꣠-ꣿ]/],
      ["HK Bengali", "bengali", /[ঀ-৿]/],
      ["HK Tamil", "tamil", /[஀-௿]/],
      ["HK Arabic", "arabic", /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/],
    ] as const
  ).flatMap(([family, script, range]) =>
    ([400, 700] as const).map((weight) => ({
      family,
      file: `noto-sans-${script}/files/noto-sans-${script}-${script}-${weight}-normal.woff2`,
      weight,
      range,
    })),
  ),
];

/** The latin subsets declare unicode-range so the browser mixes them. */
const SUBSET_RANGE: Record<string, string> = {
  latin:
    "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD, U+20B9",
  "latin-ext":
    "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF",
  cyrillic: "U+0301, U+0400-045F, U+0490-0491, U+04B0-04B1, U+2116",
  greek: "U+0370-0377, U+037A-037F, U+0384-038A, U+038C, U+038E-03A1, U+03A3-03FF",
  vietnamese:
    "U+0102-0103, U+0110-0111, U+0128-0129, U+0168-0169, U+01A0-01A1, U+01AF-01B0, U+0300-0301, U+0303-0304, U+0308-0309, U+0323, U+0329, U+1EA0-1EF9, U+20AB",
};

const fontCache = new Map<string, string>();
function fontData(file: string): string {
  let data = fontCache.get(file);
  if (!data) {
    data = readFileSync(path.join(FONT_ROOT, file)).toString("base64");
    fontCache.set(file, data);
  }
  return data;
}

/** @font-face rules for the scripts this text uses (Latin always). */
export function fontCss(text: string): string {
  return FACES.filter((face) => !face.range || face.range.test(text))
    .map((face) => {
      const subset = /noto-sans-([a-z-]+)-(?:400|700)-normal/.exec(face.file)?.[1] ?? "";
      const range = face.family === "HK Sans" ? SUBSET_RANGE[subset] : undefined;
      return `@font-face{font-family:"${face.family}";font-weight:${face.weight};font-style:normal;src:url(data:font/woff2;base64,${fontData(face.file)}) format("woff2");${range ? `unicode-range:${range};` : ""}}`;
    })
    .join("\n");
}

/** The page to print: the filled template with its fonts. */
export function documentHtml(filled: string): string {
  return pageHtml(filled, fontCss(filled));
}

/** Header and footer: one line of text each, and the page numbers. */
function marginTemplate(
  text: string,
  pageNumbers: boolean,
  where: "header" | "footer",
): string {
  const style = `font-family:${FONT_STACK.replace(/"/g, "'")};font-size:8pt;color:#6b7280;width:100%;padding:0 12mm;display:flex;justify-content:space-between;`;
  const numbers =
    where === "footer" && pageNumbers
      ? `<span>Page <span class="pageNumber"></span> of <span class="totalPages"></span></span>`
      : "<span></span>";
  return `<div style="${style}"><span>${escapeHtml(text)}</span>${numbers}</div>`;
}

let browserPromise: Promise<Browser> | null = null;

async function launch(): Promise<Browser> {
  const { chromium } = await import("playwright-core");
  if (process.env.CHROMIUM_PATH) {
    return chromium.launch({ executablePath: process.env.CHROMIUM_PATH, headless: true });
  }
  if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
    const sparticuz = (await import("@sparticuz/chromium")).default;
    return chromium.launch({
      executablePath: await sparticuz.executablePath(),
      args: sparticuz.args,
      headless: true,
    });
  }
  return chromium.launch({ headless: true });
}

/** One browser per warm function, started on first use. */
async function browser(): Promise<Browser> {
  if (!browserPromise) {
    browserPromise = launch().catch((error) => {
      browserPromise = null;
      throw new RenderError(
        DOCUMENT_FAILED,
        true,
        `The PDF printer didn't start: ${(error as Error).message}`,
      );
    });
  }
  const b = await browserPromise;
  if (!b.isConnected()) {
    browserPromise = null;
    return browser();
  }
  return b;
}

/** Haikuform's own public storage: the only place pictures may come from. */
function allowedRequest(url: string): boolean {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!base) return false;
  try {
    const u = new URL(url);
    const own = new URL(base);
    return (
      u.origin === own.origin &&
      u.pathname.startsWith("/storage/v1/object/public/") &&
      (u.protocol === "https:" || own.protocol === "http:")
    );
  } catch {
    return false;
  }
}

export type Printed = {
  bytes: Uint8Array;
  pages: number;
  /** Addresses the template tried to reach and was refused. */
  blocked: string[];
};

/** Prints a filled template (HTML or Word made into HTML) to PDF. */
export async function printPdf(
  filled: string,
  page: Pick<DocPage, "size" | "marginMm" | "pageNumbers"> & {
    header?: string;
    footer?: string;
  },
): Promise<Printed> {
  const b = await browser();
  const context = await b.newContext({ javaScriptEnabled: false, offline: false });
  const blocked: string[] = [];
  try {
    await context.route("**/*", (route) => {
      const url = route.request().url();
      if (allowedRequest(url) && route.request().resourceType() === "image") {
        return route.continue();
      }
      blocked.push(url);
      return route.abort("blockedbyclient");
    });
    const tab = await context.newPage();
    tab.setDefaultTimeout(RENDER_TIMEOUT_MS);
    const work = (async () => {
      await tab.setContent(documentHtml(filled), {
        waitUntil: "load",
        timeout: RENDER_TIMEOUT_MS,
      });
      const margin = `${page.marginMm}mm`;
      const header = page.header?.trim() ?? "";
      const footer = page.footer?.trim() ?? "";
      const showMargins = Boolean(header || footer || page.pageNumbers);
      return tab.pdf({
        format: page.size,
        printBackground: true,
        margin: { top: margin, bottom: margin, left: margin, right: margin },
        displayHeaderFooter: showMargins,
        headerTemplate: showMargins ? marginTemplate(header, false, "header") : undefined,
        footerTemplate: showMargins
          ? marginTemplate(footer, page.pageNumbers, "footer")
          : undefined,
      });
    })();
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new RenderError("The document took more than 60 seconds to make.")),
        RENDER_TIMEOUT_MS,
      );
    });
    const pdf = await Promise.race([work, timeout]).finally(() => clearTimeout(timer));
    const bytes = new Uint8Array(pdf);
    const pages = (
      await PDFDocument.load(bytes, { updateMetadata: false })
    ).getPageCount();
    if (pages > MAX_PAGES) {
      throw new RenderError(`The document has more than ${MAX_PAGES} pages.`, false);
    }
    return { bytes, pages, blocked };
  } finally {
    await context.close().catch(() => undefined);
  }
}

/** Closes the shared browser (tests, and a function shutting down). */
export async function closePrinter(): Promise<void> {
  const current = browserPromise;
  browserPromise = null;
  if (current) await (await current.catch(() => null))?.close().catch(() => undefined);
}

/** A Word file as HTML (mammoth), for its PDF. Pictures come inline. */
export async function docxToHtml(bytes: Uint8Array): Promise<string> {
  const mammoth = await import("mammoth");
  const result = await mammoth.convertToHtml({ buffer: Buffer.from(bytes) });
  return `<style>table td,table th{border:1px solid #d1d5db;padding:4pt 6pt}p{margin:0 0 6pt}</style>${result.value}`;
}
