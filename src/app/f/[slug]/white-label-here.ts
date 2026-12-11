import { headers } from "next/headers";
import { effectiveWhiteLabel, type WhiteLabel } from "@/domains/white-label";
import { CUSTOM_DOMAIN_HEADER } from "@/lib/http/custom-domain";
import { createAdminClient } from "@/lib/supabase/admin";

/** The white-label settings of the workspace whose custom domain this
 * request came in on, if any: for pages that have no form to go by (a
 * form that doesn't exist). */
export async function whiteLabelHere(): Promise<WhiteLabel | null> {
  const domainId = (await headers()).get(CUSTOM_DOMAIN_HEADER);
  if (!domainId) return null;
  const admin = createAdminClient();
  const { data } = await admin
    .from("custom_domains")
    .select("workspace_id")
    .eq("id", domainId)
    .maybeSingle();
  if (!data) return null;
  return effectiveWhiteLabel(admin, data.workspace_id).catch(() => null);
}
