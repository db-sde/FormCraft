import { countsForEdit, limitedQuestions } from "@/domains/forms/option-limits";
import { limitCounts } from "@/domains/limits/server";
import type { Metadata } from "next";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveEditLink } from "@/domains/responses/edits";
import { getWorkspacePlan } from "@/domains/billing/entitlements";
import { themeForPlan } from "@/domains/themes/fonts";
import { FormClosedScreen } from "@/components/runtime/form-closed";
import type { ThemeV1 } from "@/domains/forms/schema/v1";
import { EditFormRuntime } from "./edit-form-runtime";

/**
 * A respondent's edit link (P2 spec 6): their response's own form
 * version, filled with their current answers, from the first page. The
 * proxy sends it with no Referer, never cached, never indexed; the token
 * is only in the address.
 */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  // No product name: a white-labelled form's respondent never sees
  // Haikuform's (retest N-9).
  title: { absolute: "Change your response" },
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

/** No form's look for a link that doesn't work: nothing about the form
 * is shown, and no brand. */
const PLAIN: ThemeV1 = {
  primaryColor: "#17181C",
  backgroundColor: "#FFFFFF",
  fontFamily: "inter",
  buttonStyle: "rounded",
} as ThemeV1;

export default async function EditResponsePage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const admin = createAdminClient();
  const found = await resolveEditLink(admin, token);
  if (!found.ok) {
    const who = found.workspaceName
      ? ` Contact ${found.workspaceName} if something needs changing.`
      : "";
    return (
      <FormClosedScreen
        theme={PLAIN}
        title={found.reason === "used_up" ? "No more changes" : "This link has expired"}
        message={
          found.reason === "used_up"
            ? `You've made all the changes allowed to this response.${who}`
            : `You can no longer change this response.${who}`
        }
      />
    );
  }
  const r = found.response;
  const { data: form } = await admin
    .from("forms")
    .select("workspace_id")
    .eq("id", r.formId)
    .single();
  const { entitlements } = await getWorkspacePlan(admin, form!.workspace_id);
  const compiled = {
    ...r.compiled,
    schema: {
      ...r.compiled.schema,
      theme: themeForPlan(
        r.compiled.schema.theme,
        entitlements.custom_fonts,
        process.env.NEXT_PUBLIC_SUPABASE_URL,
      ),
    },
  };
  // Limits per option (P2 spec 12) on the edit too (round-two retest):
  // places left, with this response's own counted as theirs.
  const placesLeft =
    limitedQuestions(compiled.schema).length > 0
      ? await limitCounts(admin, r.formId)
          .then((counts) => countsForEdit(compiled.schema, counts, r.answers))
          .catch(() => null)
      : null;
  return (
    <EditFormRuntime
      token={token}
      formId={r.formId}
      versionId={r.formVersionId}
      limitCounts={placesLeft}
      compiled={compiled}
      answers={r.answers}
      hidden={r.hidden}
      seed={r.seed}
      version={r.version}
      submittedAt={r.submittedAt}
      locked={[...r.locked.keys()]}
    />
  );
}
