/**
 * The one email layout (Part 7 §8): 600px, table-based, solid colours,
 * Arial (no web fonts) and a "bulletproof" button — a padded table cell
 * rather than a styled link alone, so it renders in Outlook too. Emails
 * always use the light palette.
 */

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export type EmailLayoutInput = {
  /** Small pill above the title, e.g. "New response". */
  tag: string;
  tagColor: string;
  title: string;
  body: string;
  /** Label / value lines in a shaded box. */
  meta?: { label: string; value: string; href?: string }[];
  /** Omitted (or empty) for an email with no call to action. */
  button?: { label: string; href: string };
  /** Small print under the button. */
  fine: string;
  /** "Sent to …" line in the footer. */
  sentTo?: string;
  /** Footer link, e.g. Notification settings. */
  footerLink?: { label: string; href: string };
  /** A workspace's own branding (Starter and up): its name or logo at the
   * top, its colour on the button, its footer instead of Haikuform's. */
  brand?: EmailBrand;
  /**
   * Values already safe for HTML — used for template placeholders such as
   * Supabase's `{{ .ConfirmationURL }}`, which must not be escaped.
   */
  raw?: { buttonHref?: boolean; sentTo?: boolean };
};

export type EmailBrand = {
  name?: string;
  /** This app's own storage only (checked when it's saved). */
  logoUrl?: string;
  /** #rrggbb. */
  accent?: string;
  footer?: string;
};

const INK = "#17181c";

/** White or ink, whichever reads on the colour (a brand accent can be
 * light or dark). */
function onColor(hex: string): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return INK;
  const lin = (c: string) => {
    const v = parseInt(c, 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const l = 0.2126 * lin(m[1]!) + 0.7152 * lin(m[2]!) + 0.0722 * lin(m[3]!);
  return 1.05 / (l + 0.05) >= (l + 0.05) / 0.05 ? "#ffffff" : INK;
}
const FONT = "Arial, Helvetica, sans-serif";

export function renderEmailHtml(input: EmailLayoutInput): string {
  const e = escapeHtml;
  const brand = input.brand;
  const accent =
    brand?.accent && /^#[0-9a-fA-F]{6}$/.test(brand.accent) ? brand.accent : "#c93a23";
  const button = input.button?.label && input.button.href ? input.button : null;
  const href = button ? (input.raw?.buttonHref ? button.href : e(button.href)) : "";
  const sentTo = input.sentTo ? (input.raw?.sentTo ? input.sentTo : e(input.sentTo)) : "";
  const meta = input.meta?.length
    ? `<tr><td style="padding:0 0 24px 0;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f4f2ee;border-radius:12px;">
            <tr><td style="padding:14px 16px;font-family:${FONT};font-size:14px;line-height:1.6;color:${INK};">
              ${input.meta
                .map(
                  (m) =>
                    `<div style="padding:2px 0;"><span style="color:#5e626b;">${e(m.label)}:</span> ${
                      m.href
                        ? `<a href="${e(m.href)}" target="_blank" style="color:#c93a23;font-weight:bold;">${e(m.value)}</a>`
                        : `<strong>${e(m.value)}</strong>`
                    }</div>`,
                )
                .join("")}
            </td></tr>
          </table>
        </td></tr>`
    : "";

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light">
<title>${e(input.title)}</title>
</head>
<body style="margin:0;padding:0;background:#f4f2ee;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f4f2ee;">
  <tr><td align="center" style="padding:24px 12px;">
    <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">
      <tr><td style="padding:0 8px 16px 8px;font-family:${FONT};font-size:18px;font-weight:bold;letter-spacing:-0.02em;color:${INK};">
        ${
          brand?.logoUrl
            ? `<img src="${e(brand.logoUrl)}" alt="${e(brand.name ?? "")}" height="32" style="display:block;height:32px;width:auto;border:0;">`
            : brand?.name
              ? e(brand.name)
              : `<span style="display:inline-block;width:16px;height:16px;background:#e2452c;border-radius:4px;vertical-align:-2px;"></span>&nbsp;Haikuform`
        }
      </td></tr>
      <tr><td style="background:#ffffff;border:1px solid #e6e3dd;border-radius:14px;padding:32px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
          <tr><td style="font-family:${FONT};">
            <span style="display:inline-block;padding:4px 10px;border-radius:999px;background:${input.tagColor};font-size:12px;font-weight:bold;letter-spacing:0.06em;text-transform:uppercase;color:${onColor(input.tagColor)};">${e(input.tag)}</span>
          </td></tr>
          <tr><td style="padding:16px 0 10px 0;font-family:${FONT};font-size:28px;line-height:1.15;font-weight:bold;letter-spacing:-0.02em;color:${INK};">${e(input.title)}</td></tr>
          <tr><td style="padding:0 0 20px 0;font-family:${FONT};font-size:16px;line-height:1.55;color:#3d4048;white-space:pre-line;">${e(input.body)}</td></tr>
          ${meta}
          ${
            button
              ? `<tr><td>
            <table role="presentation" cellpadding="0" cellspacing="0" border="0">
              <tr><td bgcolor="${accent}" style="border-radius:12px;">
                <a href="${href}" target="_blank" style="display:inline-block;padding:14px 24px;font-family:${FONT};font-size:16px;font-weight:bold;color:${onColor(accent)};text-decoration:none;">${e(button.label)}</a>
              </td></tr>
            </table>
          </td></tr>`
              : ""
          }
          <tr><td style="padding:24px 0 0 0;font-family:${FONT};font-size:13px;line-height:1.5;color:#5e626b;">${e(input.fine)}</td></tr>
        </table>
      </td></tr>
      <tr><td style="padding:18px 8px 0 8px;font-family:${FONT};font-size:12px;line-height:1.6;color:#5e626b;">
        ${sentTo ? `Sent to ${sentTo}.<br>` : ""}${brand?.footer ? e(brand.footer) : brand?.name ? e(brand.name) : "Haikuform"}${
          input.footerLink
            ? ` · <a href="${e(input.footerLink.href)}" style="color:#5e626b;text-decoration:underline;">${e(input.footerLink.label)}</a>`
            : ""
        }
      </td></tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}
