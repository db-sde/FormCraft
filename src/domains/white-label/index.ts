import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { getWorkspacePlan } from "@/domains/billing/entitlements";
import { canAdmin } from "@/domains/workspaces/team";

type Client = SupabaseClient<Database>;

export { defaultProductName } from "./names";

/**
 * Full white-label (P1 spec 3): on the Agency plan, a workspace's forms,
 * emails and client sign-in carry the agency's name, mark and colour,
 * never Haikuform's. Stored as `workspaces.white_label` (only the server
 * writes it, migration 117) and in force only while the workspace's
 * plan includes `white_label`: a handover to another plan, or the agency
 * ending, turns it off without touching the settings.
 */
export type WhiteLabel = {
  enabled: boolean;
  /** Shown where "Haikuform" would be, e.g. "Acme Forms". */
  productName: string;
  logoUrl?: string;
  /** Square icon: favicon, app icon, email header. */
  markUrl?: string;
  colours: { primary: string; primaryText: string };
  supportEmail?: string;
  helpUrl?: string;
  legal?: { termsUrl?: string; privacyUrl?: string };
  /** On an agency's own workspace: copy these into new client workspaces. */
  applyToNewClients?: boolean;
};

export const DEFAULT_PRIMARY = "#C93A23";
export const MIN_CONTRAST = 4.5;

const HEX = /^#[0-9a-fA-F]{6}$/;
const httpsUrl = z
  .string()
  .trim()
  .max(500)
  .url()
  .refine((u) => u.startsWith("https://"), "Use an https:// address.");
const optional = <T extends z.ZodTypeAny>(schema: T) =>
  z.preprocess((v) => (v === "" || v === null ? undefined : v), schema.optional());

export const WhiteLabelInput = z.object({
  enabled: z.boolean(),
  productName: z
    .string()
    .trim()
    .min(2, "The product name needs 2 to 40 characters.")
    .max(40, "The product name needs 2 to 40 characters."),
  logoUrl: optional(z.string().max(1000)),
  markUrl: optional(z.string().max(1000)),
  colours: z.object({
    primary: z.string().regex(HEX, "Pick a colour like #0F6E6A."),
    primaryText: z.string().regex(HEX).default("#FFFFFF"),
  }),
  supportEmail: optional(z.string().trim().max(200).email("Check the support email.")),
  helpUrl: optional(httpsUrl),
  legal: z
    .object({ termsUrl: optional(httpsUrl), privacyUrl: optional(httpsUrl) })
    .optional(),
  applyToNewClients: z.boolean().optional(),
});

// --- colour ---------------------------------------------------------------

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
}

function luminance(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  return (
    0.2126 * channel((n >> 16) & 255) +
    0.7152 * channel((n >> 8) & 255) +
    0.0722 * channel(n & 255)
  );
}

/** WCAG contrast ratio between two #rrggbb colours (1 to 21). */
export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

/** The nearest darker colour (same hue) that reaches 4.5:1 with `text`. */
export function nearestPassing(hex: string, text = "#FFFFFF"): string {
  const n = parseInt(hex.slice(1), 16);
  let [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  for (let i = 0; i < 100; i++) {
    const candidate = `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
    if (contrastRatio(candidate, text) >= MIN_CONTRAST) return candidate.toUpperCase();
    [r, g, b] = [r, g, b].map((v) => Math.max(0, Math.floor(v * 0.96)));
  }
  return "#17181C";
}

/** Hover: 8% darker. */
export function hoverOf(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255]
    .map((v) =>
      Math.max(0, Math.round(v * 0.92))
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

// --- reading --------------------------------------------------------------

/** Stored settings, read leniently: anything malformed counts as unset. */
export function parseWhiteLabel(raw: unknown): WhiteLabel | null {
  const parsed = WhiteLabelInput.safeParse(raw);
  return parsed.success ? (parsed.data as WhiteLabel) : null;
}

/** The workspace's settings, whatever its plan (for the settings page). */
export async function whiteLabelSettings(
  admin: Client,
  workspaceId: string,
): Promise<WhiteLabel | null> {
  const { data } = await admin
    .from("workspaces")
    .select("white_label")
    .eq("id", workspaceId)
    .maybeSingle();
  return parseWhiteLabel(data?.white_label ?? null);
}

/** The white-label in force for a workspace: switched on, and its plan
 * includes it. Null means Haikuform's own branding. */
export async function effectiveWhiteLabel(
  admin: Client,
  workspaceId: string,
): Promise<WhiteLabel | null> {
  const [settings, plan] = await Promise.all([
    whiteLabelSettings(admin, workspaceId),
    getWorkspacePlan(admin, workspaceId).catch(() => null),
  ]);
  if (!settings?.enabled || !plan?.entitlements.white_label) return null;
  return settings;
}

/** Whether a URL is one of this workspace's own uploaded images. */
export function isOwnImage(url: string, workspaceId: string): boolean {
  const base = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").replace(/\/$/, "");
  return (
    base !== "" &&
    url.startsWith(`${base}/storage/v1/object/public/theme-assets/${workspaceId}/`)
  );
}

export function toJson(w: WhiteLabel): Json {
  return w as unknown as Json;
}

/** Who sees and changes a workspace's white-label: the agency's team
 * admins. That's an owner or admin of the agency's own workspace, or an
 * admin who is in a client workspace through the agency. Never a client
 * user, even one who is an admin of their own client workspace. */
export function canManageWhiteLabel(workspace: {
  role: string;
  kind: string;
  viaAgency: boolean;
  agencyId: string | null;
}): boolean {
  if (!workspace.agencyId || !canAdmin(workspace.role)) return false;
  return workspace.kind === "agency_home" || workspace.viaAgency;
}
