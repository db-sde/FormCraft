/**
 * The page a document is printed from (P3 spec 29), without the server's
 * embedded fonts: the editor's live preview uses this as is, the printer
 * (render.ts) adds the Noto fonts. Pure, for the browser too.
 */

export const FONT_STACK = `"HK Sans","HK Devanagari","HK Bengali","HK Tamil","HK Arabic","Noto Sans",sans-serif`;

export const BASE_CSS = `
html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font-family:${FONT_STACK};font-size:11pt;line-height:1.5;color:#1f2937;margin:0}
h1{font-size:20pt;margin:0 0 10pt}h2{font-size:15pt;margin:14pt 0 8pt}h3{font-size:12pt}
table{border-collapse:collapse}td,th{vertical-align:top}
img{max-width:100%}
.hk-answer-image{max-height:110mm;display:block;margin:4pt 0}
.hk-sign{display:inline-block;min-width:60mm;min-height:16mm;border:1px dashed #94a3b8;border-radius:4px;padding:2mm 3mm;color:#64748b;font-size:9pt;vertical-align:bottom;box-sizing:border-box}
.hk-sign-initials{min-width:24mm}.hk-sign-date_signed{min-width:36mm;min-height:8mm}
[dir=rtl],:lang(ar){text-align:right}
`;

/**
 * The whole page: the filled template, with extra head content (fonts)
 * and the base styles first so the template's own CSS wins. A template
 * may be a fragment or a full document.
 */
export function documentHtml(filled: string, fonts = ""): string {
  const head = `<meta charset="utf-8"><style>${fonts}\n${BASE_CSS}</style>`;
  if (/<html[\s>]/i.test(filled)) {
    if (/<head[\s>]/i.test(filled))
      return filled.replace(/<head(\s[^>]*)?>/i, (m) => `${m}${head}`);
    return filled.replace(/<html(\s[^>]*)?>/i, (m) => `${m}<head>${head}</head>`);
  }
  return `<!doctype html><html><head>${head}</head><body>${filled}</body></html>`;
}
