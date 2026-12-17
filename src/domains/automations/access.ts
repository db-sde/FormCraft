import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { editableFormForDocs } from "@/domains/doc-templates/access";

/**
 * An automation request's caller and automation (P3 spec 27): editors of
 * the form only, on a plan with automations. Null `automation` when the
 * id isn't one of this form's.
 */
export async function automationAccess(formId: string, automationId?: string) {
  const access = await editableFormForDocs(formId);
  if (!access)
    return {
      ok: false as const,
      status: 403,
      message: "Only editors can change automations.",
    };
  if (!access.entitlements.automations) {
    return {
      ok: false as const,
      status: 403,
      message: "Automations are available on Starter and up.",
    };
  }
  const admin = createAdminClient();
  if (!automationId) return { ok: true as const, access, admin, automation: null };
  const { data: automation } = await admin
    .from("automations")
    .select("*")
    .eq("id", automationId)
    .eq("form_id", formId)
    .maybeSingle();
  if (!automation)
    return { ok: false as const, status: 404, message: "That automation is gone." };
  return { ok: true as const, access, admin, automation };
}
