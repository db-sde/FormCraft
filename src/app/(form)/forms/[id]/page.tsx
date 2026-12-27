import { emailCodesAvailable } from "@/domains/verification/email-code";
import { usedOutcomeKeys } from "@/domains/quiz/outcome-results";
import { placesConfigured } from "@/domains/places";
import type { Metadata } from "next";
import { cache } from "react";
import { notFound, redirect } from "next/navigation";
import { canEdit } from "@/domains/workspaces";
import { getDraftForEdit, getPublishInfo } from "@/domains/forms";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { MediaLibraryProvider } from "@/components/builder/media-library";
import { FormBuilder } from "@/components/builder/form-builder";
import {
  publishAction,
  unpublishAction,
  renameFormAction,
  proposeRuleAction,
  reviewFormAction,
  dismissImportReportAction,
  proposeFormEditAction,
} from "./actions";
import { ImportReport } from "@/domains/forms/import/report";
import { workspaceProductBrand } from "@/lib/white-label/workspace-brand";
import { aiConfigured } from "@/domains/ai/config";
import { getWorkspacePlan } from "@/domains/billing";
import { draftPlanWarning } from "@/domains/billing/schema-features";
import { OrdersChargedProvider } from "@/components/order-payment";
import { chargesOrders } from "@/domains/payments/config";
import { workspaceSetup } from "@/domains/templates/setup";
import { readDuplicateBlocking } from "@/domains/forms/duplicate-blocking";

/** Edit with AI runs from this page and may take two model calls; the
 * default serverless limit cut long edits off (bug list HF-30). */
export const maxDuration = 120;

// The title and the page both need the draft: load it once per request.
const loadDraft = cache(async (formId: string) => {
  const { supabase, workspace } = await getCurrentWorkspace();
  return getDraftForEdit(supabase, formId, workspace.id);
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const { workspace } = await getCurrentWorkspace();
  // Viewers can't edit; their place is the form's responses.
  if (!canEdit(workspace.role)) redirect(`/forms/${id}/responses`);
  const draft = await loadDraft(id);
  // No such form: the tab says so, as the page does (QA FC17-20). Next
  // applies this title after an in-app navigation, over the not-found
  // page's own.
  const title = draft ? `${draft.formTitle} · Build` : "Page not found";
  // The layout's own title pattern doesn't reach a page beside it, only
  // those below, so the workspace's product name goes on here (round-three
  // retest: publishing turned "· Acme Forms" back to "· Haikuform").
  const brand = await workspaceProductBrand();
  return { title: brand ? { absolute: `${title} · ${brand.name}` } : title };
}

export default async function FormBuilderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    leadCapture?: string;
    preview?: string;
    question?: string;
    pane?: string;
    panel?: string;
  }>;
}) {
  const { id } = await params;
  const { leadCapture, preview, question, pane: paneParam, panel } = await searchParams;
  // ?panel= works too, and "theme" is Design (bug list HF-76).
  const asked = (paneParam ?? panel)?.toLowerCase();
  const pane = asked === "theme" ? "design" : asked;
  const { supabase, workspace } = await getCurrentWorkspace();
  // Here too, not only in generateMetadata: metadata can stream after the
  // page, and the builder would mount (and try to join co-editing) first.
  if (!canEdit(workspace.role)) redirect(`/forms/${id}/responses`);

  const [
    draft,
    publishInfo,
    { entitlements },
    { data: imported },
    { count: responseCount },
    setup,
    outcomeKeys,
  ] = await Promise.all([
    loadDraft(id),
    getPublishInfo(supabase, id),
    getWorkspacePlan(supabase, workspace.id),
    supabase
      .from("forms")
      .select("import_report, payment_config, archived_at, opens_at, duplicate_blocking")
      .eq("id", id)
      .eq("workspace_id", workspace.id)
      .maybeSingle(),
    // For the phone tab bar (phone fixes P1-3).
    supabase
      .from("responses")
      .select("id", { count: "exact", head: true })
      .eq("form_id", id)
      .eq("status", "completed")
      .eq("is_test", false),
    workspaceSetup(supabase, workspace.id),
    // Outcome quizzes (P3 spec 56): keys responses have are fixed.
    usedOutcomeKeys(supabase, id).catch(() => [] as string[]),
  ]);
  if (!draft) notFound();
  const importReport = ImportReport.safeParse(imported?.import_report);

  return (
    <OrdersChargedProvider
      value={chargesOrders(imported?.payment_config ?? null, entitlements.payments)}
    >
      {/* The picture library: agencies and their clients (P1 spec 12). */}
      <MediaLibraryProvider
        available={workspace.kind !== "standard" && Boolean(workspace.agencyId)}
      >
        <FormBuilder
          addLeadCaptureOnOpen={leadCapture === "1"}
          openPreviewOnLoad={preview === "1"}
          selectQuestionOnOpen={question}
          formTitle={draft.formTitle}
          workspaceId={workspace.id}
          formId={draft.formId}
          takesPayment={Boolean(imported?.payment_config)}
          slug={publishInfo?.slug ?? ""}
          appUrl={process.env.NEXT_PUBLIC_APP_URL ?? ""}
          draftVersionId={draft.draftVersionId}
          initialRevision={draft.revision}
          archived={Boolean(imported?.archived_at)}
          repeatQuestionId={(() => {
            const repeats = readDuplicateBlocking(imported?.duplicate_blocking);
            return repeats?.method === "answer" ? repeats.questionId : undefined;
          })()}
          initialSchema={draft.schema}
          initialPlanWarning={draftPlanWarning(draft.schema, entitlements)}
          entitlements={entitlements}
          usedOutcomeKeys={outcomeKeys}
          initialPublishInfo={{
            isPublished: publishInfo?.isPublished ?? false,
            publishedAt: publishInfo?.publishedAt ?? null,
            publishedVersionNumber: publishInfo?.publishedVersionNumber ?? null,
            hasUnpublishedChanges: publishInfo?.hasUnpublishedChanges ?? false,
          }}
          publishedSchema={publishInfo?.publishedSchema ?? null}
          onPublish={publishAction}
          onUnpublish={unpublishAction}
          onRename={renameFormAction}
          aiEnabled={aiConfigured()}
          placesAvailable={placesConfigured()}
          emailCodesAvailable={emailCodesAvailable()}
          brandingRemovable={entitlements.remove_branding}
          customFonts={entitlements.custom_fonts}
          multilingual={entitlements.multilingual}
          onProposeRule={proposeRuleAction}
          onReviewForm={reviewFormAction}
          importReport={importReport.success ? importReport.data : null}
          onDismissImportReport={dismissImportReportAction}
          onProposeEdit={proposeFormEditAction}
          responseCount={responseCount ?? 0}
          initialPane={pane}
          workspaceSetup={setup}
          opensAt={imported?.opens_at ?? null}
        />
      </MediaLibraryProvider>
    </OrdersChargedProvider>
  );
}
