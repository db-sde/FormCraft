/**
 * Workspace security settings (P2 spec 13): pure helpers shared by the
 * settings page, its actions and the invite check.
 */

const DOMAIN = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

/** "acme.com, @acme.co.uk" → ["acme.com", "acme.co.uk"]: at most 20,
 * lower-case, no duplicates. Empty means anyone can be invited. */
export function parseInviteDomains(
  input: string,
): { ok: true; domains: string[] } | { ok: false; message: string } {
  const domains = [
    ...new Set(
      input
        .split(/[\s,;]+/)
        .map((d) => d.trim().toLowerCase().replace(/^@/, ""))
        .filter(Boolean),
    ),
  ];
  const bad = domains.find((d) => !DOMAIN.test(d));
  if (bad) return { ok: false, message: `“${bad}” isn't a domain, like acme.com.` };
  if (domains.length > 20) return { ok: false, message: "Up to 20 domains." };
  return { ok: true, domains };
}

/** Whether an email may be invited, given the allowed domains. */
export function inviteAllowed(email: string, domains: string[]): boolean {
  if (domains.length === 0) return true;
  const domain = email.trim().toLowerCase().split("@").pop() ?? "";
  return domains.includes(domain);
}

export const SESSION_LENGTHS: [number, string][] = [
  [1, "1 day"],
  [7, "7 days"],
  [14, "14 days"],
  [30, "30 days"],
];
