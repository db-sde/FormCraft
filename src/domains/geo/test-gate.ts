import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { isWorkspaceMemberVisit } from "@/lib/auth/member-visit";
import { blockedPageHtml, type BlockedPageTheme } from "./blocked-page";
import { countryName } from "./countries";
import { DEFAULT_BLOCKED_MESSAGE, isBlocked, readGeoRule, textFor } from "./rule";

/**
 * Restrict by country (P3 spec 54) on a test link (bug list HF-108): a
 * test changes only where the response goes, so a visitor the live link
 * keeps out is kept out here too (members never are, as on the live
 * link), and `?country_preview=1` shows the blocked page. A test is
 * never logged as a block, so it can't count in the form's numbers.
 */

type Gate = {
  geo: {
    rule: unknown;
    title: string;
    language: string;
    theme: BlockedPageTheme | null;
  } | null;
} | null;

export async function testLinkBlockedPage(
  admin: SupabaseClient<Database>,
  form: { slug: string; workspace_id: string },
  input: { country: string | null; preview: boolean; lang: string | null },
): Promise<string | null> {
  const { data } = await admin.rpc("form_public_gate", { p_slug: form.slug });
  const geo = (data as Gate)?.geo ?? null;
  const rule = geo ? readGeoRule(geo.rule) : null;
  if (!geo || !rule) return null;
  if (!input.preview) {
    if (!isBlocked(rule, input.country)) return null;
    if (await isWorkspaceMemberVisit(admin, form.workspace_id)) return null;
  }
  const lang = input.lang && rule.message[input.lang] ? input.lang : geo.language;
  return blockedPageHtml({
    title: geo.title,
    message: textFor(rule.message, lang, geo.language, DEFAULT_BLOCKED_MESSAGE),
    countryLine:
      rule.show_country && input.country
        ? `We think you're in ${countryName(input.country, lang)}.`
        : null,
    theme: geo.theme,
    lang,
  });
}
