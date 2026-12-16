/**
 * The page a blocked visitor sees (P3 spec 54, screen geo-m1): the
 * form's colours and logo, its name, the owner's message and, when the
 * owner wants it, "We think you're in Brazil." No questions and nothing
 * else about the form. Built by the proxy as plain HTML (no scripts),
 * sent with status 403 and never cached or indexed.
 */

export type BlockedPageTheme = {
  primaryColor?: unknown;
  backgroundColor?: unknown;
  textColor?: unknown;
  logoUrl?: unknown;
};

const HEX = /^#[0-9a-fA-F]{6}$/;
const RTL = new Set(["ar", "he", "ur"]);

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function colour(value: unknown, fallback: string): string {
  return typeof value === "string" && HEX.test(value) ? value : fallback;
}

/** Light or dark text for a background, by its brightness. */
function readableOn(background: string): string {
  const n = parseInt(background.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? "#17181c" : "#ffffff";
}

function safeLogo(value: unknown): string | null {
  if (typeof value !== "string" || value.length > 2000) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export function blockedPageHtml(page: {
  title: string;
  message: string;
  /** "We think you're in Brazil.", or null. */
  countryLine: string | null;
  theme: BlockedPageTheme | null;
  lang: string;
}): string {
  const background = colour(page.theme?.backgroundColor, "#ffffff");
  const text = colour(page.theme?.textColor, readableOn(background));
  const accent = colour(page.theme?.primaryColor, "#0f172a");
  const logo = safeLogo(page.theme?.logoUrl);
  const lang = /^[a-z]{2}$/.test(page.lang) ? page.lang : "en";
  const title = escapeHtml(page.title || "Form");
  return `<!doctype html><html lang="${lang}"${RTL.has(lang) ? ' dir="rtl"' : ""}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex, nofollow"><title>${title}</title></head><body style="margin:0;min-height:100vh;display:grid;place-items:center;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:${background};color:${text}"><main data-testid="country-blocked" style="max-width:440px;padding:2rem 1.5rem;text-align:center">${
    logo
      ? `<img src="${escapeHtml(logo)}" alt="" style="max-height:48px;max-width:180px;margin:0 auto 1.25rem;display:block">`
      : ""
  }<p style="margin:0 0 1rem;font-size:.95rem;font-weight:600;opacity:.75">${title}</p><div aria-hidden="true" style="width:40px;height:4px;border-radius:2px;background:${accent};margin:0 auto 1.25rem"></div><h1 style="font-size:1.35rem;line-height:1.4;margin:0 0 .75rem;font-weight:600">${escapeHtml(
    page.message,
  )}</h1>${
    page.countryLine
      ? `<p style="margin:0;font-size:.95rem;opacity:.75">${escapeHtml(page.countryLine)}</p>`
      : ""
  }</main></body></html>`;
}
