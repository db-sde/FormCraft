/**
 * Every Haikuform link a form carries (growth flywheel v1, part 5): the
 * form, which link it was (`src`) and, where known, the form's category
 * (`t`). The landing keeps them in a first-party cookie for 30 days and
 * copies them onto the account at sign-up (source.ts). Links use the
 * app's own address, so they work from a custom domain or an embed too.
 */

export const FLYWHEEL_SRCS = ["badge", "endcard", "closed", "embed", "share"] as const;
export type FlywheelSrc = (typeof FLYWHEEL_SRCS)[number];

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const DOMAIN = /^[a-z0-9.-]{1,253}$/;

export function isSrc(value: unknown): value is FlywheelSrc {
  return (
    typeof value === "string" && (FLYWHEEL_SRCS as readonly string[]).includes(value)
  );
}

function base(appUrl: string): string {
  return appUrl.replace(/\/$/, "");
}

/** The badge: `/made-with?form=…&t=…&src=badge` (`embed` inside an
 * embed, with the page it's on). */
export function madeWithHref(
  appUrl: string,
  input: {
    formId: string;
    category: string | null;
    src: FlywheelSrc;
    referrerDomain?: string | null;
  },
): string {
  const query = new URLSearchParams({ form: input.formId });
  if (input.category) query.set("t", input.category);
  query.set("src", input.src);
  if (input.referrerDomain) query.set("ref", input.referrerDomain);
  return `${base(appUrl)}/made-with?${query}`;
}

/** "Make one like this": `/make/{templateSlug}?from=…&src=…` — a
 * template of the same kind, never a copy of the form. */
export function makeHref(
  appUrl: string,
  input: { templateSlug: string; formId: string; src: FlywheelSrc },
): string {
  const query = new URLSearchParams({ from: input.formId, src: input.src });
  return `${base(appUrl)}/make/${input.templateSlug}?${query}`;
}

const CARRIED = [
  "form",
  "t",
  "src",
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
] as const;

/** "Start free" from a made-with page: /signup with the form, its kind,
 * the link and any UTM tags it came with (retest HF-81: they were
 * dropped). Each value is cut to 120 characters. */
export function signupHref(query: Record<string, string | string[] | undefined>): string {
  const carried = new URLSearchParams();
  for (const key of CARRIED) {
    const value = query[key];
    if (typeof value === "string" && value.trim())
      carried.set(key, value.trim().slice(0, 120));
  }
  const rest = carried.toString();
  return rest ? `/signup?${rest}` : "/signup";
}

/** The host of a page address, for `ref` (embeds pass document.referrer). */
export function referrerDomain(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const host = new URL(url).hostname.toLowerCase();
    return DOMAIN.test(host) ? host : null;
  } catch {
    return null;
  }
}
