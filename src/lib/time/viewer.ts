/**
 * The viewer's time zone and locale, remembered by their browser in a
 * cookie so the server can render times the way the browser will (QA
 * RT2-02: no first paint in UTC that then jumps to local time). Shared by
 * the server (reading it) and the browser (writing it).
 */
export const VIEWER_COOKIE = "fc_tz";

export type Viewer = { timeZone: string; locale: string };

/** The cookie's value, or null when it's missing or not a real zone and locale. */
export function parseViewer(raw: string | undefined | null): Viewer | null {
  if (!raw || raw.length > 120) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return null;
  }
  const [timeZone, locale] = decoded.split("|");
  if (!timeZone || !locale) return null;
  try {
    const [canonical] = Intl.getCanonicalLocales(locale);
    // Throws a RangeError for a zone that doesn't exist.
    new Intl.DateTimeFormat(canonical, { timeZone });
    return canonical ? { timeZone, locale: canonical } : null;
  } catch {
    return null;
  }
}

export function viewerCookieValue(viewer: Viewer): string {
  return encodeURIComponent(`${viewer.timeZone}|${viewer.locale}`);
}
