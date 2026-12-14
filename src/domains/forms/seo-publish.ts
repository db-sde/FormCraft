import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import type { Entitlements } from "@/domains/billing/entitlements";
import type { FormSchemaV1 } from "./schema/v1";
import { readSeo, type FormSeoLive } from "./seo";
import { storeShareCard } from "./share-assets";
import { cardImage, renderShareCard, shareCardDetails } from "./share-card";
import { NON_ANSWERABLE_TYPES } from "./schema/question-types";
import { showHaikuformBranding } from "@/domains/flywheel/branding";
import { effectiveWhiteLabel } from "@/domains/white-label";

type Client = SupabaseClient<Database>;

/**
 * On publish (developer spec item 1): the draft's link-preview settings
 * go live, and the automatic share card is made and stored. On a plan
 * without custom SEO only the card goes live (the settings stay saved for
 * an upgrade). A card that can't be made never stops the publish.
 */
export async function publishSeo(
  admin: Client,
  input: {
    formId: string;
    workspaceId: string;
    schema: FormSchemaV1;
    entitlements: Entitlements;
  },
): Promise<void> {
  const [{ data: form }, whiteLabel] = await Promise.all([
    admin.from("forms").select("seo, closes_at").eq("id", input.formId).maybeSingle(),
    effectiveWhiteLabel(admin, input.workspaceId).catch(() => null),
  ]);
  const draft = readSeo(form?.seo);
  const live: FormSeoLive = input.entitlements.custom_seo ? { ...draft } : {};
  try {
    // Haikuform's seal where the form shows Haikuform's branding (growth
    // flywheel v1, one rule for every surface); an agency's own mark, or
    // nothing, on white-label.
    const agencyMark = whiteLabel ? await cardImage(whiteLabel.markUrl) : null;
    const png = await renderShareCard({
      title: (live.title || input.schema.meta.title || "").toString(),
      theme: input.schema.theme,
      logo: await cardImage(input.schema.theme.logoUrl),
      details: shareCardDetails({
        closesAt: form?.closes_at ?? null,
        answerable: input.schema.questions.filter(
          (q) => !NON_ANSWERABLE_TYPES.has(q.type),
        ).length,
        timeZone: input.schema.meta.timezone,
      }),
      mark: agencyMark
        ? { kind: "agency", image: agencyMark }
        : showHaikuformBranding({
              brandingRemovable: input.entitlements.remove_branding,
              whiteLabel: whiteLabel !== null,
              schema: input.schema,
            })
          ? { kind: "haikuform" }
          : { kind: "none" },
    });
    live.cardUrl = await storeShareCard(
      admin,
      `${input.workspaceId}/${input.formId}/cards`,
      png,
    );
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "share_card_failed",
        formId: input.formId,
        message: error instanceof Error ? error.message : String(error),
      }),
    );
  }
  await admin
    .from("forms")
    .update({ seo_live: live as unknown as Json })
    .eq("id", input.formId);
}
