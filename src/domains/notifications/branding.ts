import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { getWorkspacePlan } from "@/domains/billing/entitlements";
import type { EmailBrand } from "./email-layout";
import { ownFromAddress, whiteLabelFrom } from "./mailer";
import { effectiveWhiteLabel } from "@/domains/white-label";
import { sendingDomainFor } from "@/domains/white-label/email-domains";

type Client = SupabaseClient<Database>;

/**
 * Email branding (pricing doc: custom email templates, Starter and up):
 * the workspace's accent colour, logo, footer and sender name on the
 * emails respondents and the team get (confirmations, owner notifications,
 * rule emails, booking emails). The wording of each email is set where it
 * always was (the confirmation's and each rule's own settings). On a plan
 * without it, emails use Haikuform's look.
 */
export const EmailBranding = z.object({
  accentColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  logoUrl: z.string().url().max(500).optional(),
  footer: z.string().trim().max(300).optional(),
  /** Shown as the sender's name; the address stays Haikuform's. */
  fromName: z
    .string()
    .trim()
    .max(60)
    .regex(/^[^<>"@,;\r\n]*$/)
    .optional(),
});
export type EmailBranding = z.infer<typeof EmailBranding>;

export function readEmailBranding(value: unknown): EmailBranding {
  const parsed = EmailBranding.safeParse(value ?? {});
  return parsed.success ? parsed.data : {};
}

export type WorkspaceSender = {
  brand?: EmailBrand;
  fromName?: string;
  /** A whole From header (white-label): pass it on as `from`. */
  from?: string;
  /** The address in `from`. */
  fromAddress?: string;
  /** White-label is on: no Haikuform name in the email. */
  whiteLabel?: boolean;
};

/** The brand to put on this workspace's emails, if its plan includes it.
 * With white-label on (P1 spec 3, phase B), the agency's name, logo and
 * colour, and the From address on its own domain once that's verified
 * (else Haikuform's address with the agency's name, never "via
 * Haikuform"). The workspace's own email branding still wins field by
 * field. */
export async function workspaceEmailBrand(
  admin: Client,
  workspaceId: string,
): Promise<WorkspaceSender> {
  try {
    const whiteLabel = await effectiveWhiteLabel(admin, workspaceId).catch(() => null);
    if (whiteLabel) {
      const [{ data }, domain] = await Promise.all([
        admin
          .from("workspaces")
          .select("email_branding")
          .eq("id", workspaceId)
          .maybeSingle(),
        sendingDomainFor(admin, workspaceId).catch(() => null),
      ]);
      const b = readEmailBranding(data?.email_branding);
      const name = b.fromName || whiteLabel.productName;
      const fromAddress = domain?.fromAddress ?? ownFromAddress();
      return {
        brand: {
          name,
          logoUrl: b.logoUrl ?? whiteLabel.logoUrl,
          accent: b.accentColor ?? whiteLabel.colours.primary,
          footer: b.footer ?? whiteLabel.productName,
        },
        fromName: name,
        from: whiteLabelFrom(name, fromAddress),
        fromAddress,
        whiteLabel: true,
      };
    }
    const { entitlements } = await getWorkspacePlan(admin, workspaceId);
    if (!entitlements.email_templates) return {};
    const { data } = await admin
      .from("workspaces")
      .select("name, email_branding")
      .eq("id", workspaceId)
      .maybeSingle();
    if (!data) return {};
    const b = readEmailBranding(data.email_branding);
    if (!b.accentColor && !b.logoUrl && !b.footer && !b.fromName) return {};
    return {
      brand: {
        name: b.fromName || data.name,
        logoUrl: b.logoUrl,
        accent: b.accentColor,
        footer: b.footer,
      },
      fromName: b.fromName,
    };
  } catch {
    return {};
  }
}
