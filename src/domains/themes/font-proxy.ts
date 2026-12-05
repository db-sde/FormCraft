/**
 * Font library files are served from Haikuform's own domain (/fonts/file)
 * so respondents' browsers never contact Google. Google's stylesheets
 * point at fonts.gstatic.com in two forms, both mapped to safe paths:
 *
 *   https://fonts.gstatic.com/s/fraunces/v38/AbC.woff2
 *     → /fonts/file/s/fraunces/v38/AbC.woff2
 *   https://fonts.gstatic.com/l/font?kit=AbC&skey=2eca4ab215eafb9c&v=v38
 *     → /fonts/file/l/AbC/2eca4ab215eafb9c/v38.woff2
 *
 * The second (a "kit" URL) is what Google sometimes sends instead; a
 * stylesheet with it used to be refused outright (502).
 */

// Large (CJK) families come in numbered slices: `AbC.10.woff2`.
const PLAIN = /^[a-z0-9]+\/[a-z0-9]+\/v\d+\/[A-Za-z0-9_-]+(?:\.\d{1,4})?\.woff2$/;
const KIT = /^l\/([A-Za-z0-9_-]{1,600})\/([a-f0-9]{1,64})\/(v\d{1,6})\.woff2$/;

/** The stylesheet with every font URL moved to /fonts/file, or null if
 * anything else would still load from another site. */
export function rewriteFontCss(css: string): string | null {
  const rewritten = css
    .replace(
      /url\(https:\/\/fonts\.gstatic\.com\/([A-Za-z0-9/_.-]+\.woff2)\)/g,
      (whole, path: string) => (PLAIN.test(path) ? `url(/fonts/file/${path})` : whole),
    )
    .replace(
      /url\(https:\/\/fonts\.gstatic\.com\/l\/font\?kit=([A-Za-z0-9_-]+)&(?:amp;)?skey=([a-f0-9]+)&(?:amp;)?v=(v\d+)\)/g,
      (whole, kit: string, skey: string, v: string) => {
        const path = `l/${kit}/${skey}/${v}.woff2`;
        return KIT.test(path) ? `url(/fonts/file/${path})` : whole;
      },
    );
  return /https?:\/\//.test(rewritten.replace(/\/\*[\s\S]*?\*\//g, ""))
    ? null
    : rewritten;
}

/** Where a /fonts/file path really lives, or null for anything else. */
export function gstaticUrlFor(path: string): string | null {
  if (PLAIN.test(path)) return `https://fonts.gstatic.com/${path}`;
  const kit = KIT.exec(path);
  if (kit) {
    return `https://fonts.gstatic.com/l/font?kit=${kit[1]}&skey=${kit[2]}&v=${kit[3]}`;
  }
  return null;
}
