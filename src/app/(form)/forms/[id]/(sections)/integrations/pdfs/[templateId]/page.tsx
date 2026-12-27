import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { loadFormForPage } from "../../../../load-form";
import { readableTitle } from "@/domains/logic/recall-pattern";
import { getWorkspacePlan } from "@/domains/billing";
import { parseFormSchema } from "@/domains/forms/schema";
import { getConfirmationSettings } from "@/domains/notifications/confirmation";
import { answerQuestions, tagKeys, type SavedKeys } from "@/domains/doc-templates/keys";
import {
  parseFields,
  parseLinks,
  parsePdfSettings,
} from "@/domains/fillable-pdfs/fields";
import { PdfMapper, type MapperQuestion } from "@/components/fillable-pdfs/pdf-mapper";
import { FormSectionHeader } from "@/components/forms/form-top-bar";
import { FormPageActions } from "@/components/forms/form-page-actions";
import {
  EncryptedFieldsNotice,
  encryptedLabels,
} from "@/components/encryption/encrypted-fields-notice";
import { PhoneSectionBack } from "@/components/forms/phone-section-list";

export const metadata: Metadata = { title: "Fillable PDF" };

/** The options a question's answer can be, for a PDF option table. */
function optionsOf(q: ReturnType<typeof answerQuestions>[number]): string[] {
  if (q.type === "yes_no") return ["Yes", "No"];
  const settings = q.settings as { options?: { label: string }[] };
  return Array.isArray(settings.options) ? settings.options.map((o) => o.label) : [];
}

/**
 * A form's fillable PDF (P3 spec 30, screen pdf-01): its fields, what
 * fills each one, drawn boxes and settings. Editors only.
 */
export default async function FillablePdfPage({
  params,
}: {
  params: Promise<{ id: string; templateId: string }>;
}) {
  const { id: formId, templateId } = await params;
  if (!z.string().uuid().safeParse(templateId).success) notFound();
  const {
    supabase,
    workspace,
    form: loaded,
    isLive,
    publishState,
    hasUnpublishedChanges,
  } = await loadFormForPage(formId, { editorsOnly: true });

  const [
    { data: draft },
    { data: form },
    { data: template },
    { entitlements },
    confirmation,
    { data: drive },
  ] = await Promise.all([
    supabase
      .from("form_versions")
      .select("schema")
      .eq("form_id", formId)
      .eq("status", "draft")
      .maybeSingle(),
    supabase
      .from("forms")
      .select("document_tag_keys, encryption")
      .eq("id", formId)
      .single(),
    supabase
      .from("pdf_templates")
      .select("*")
      .eq("id", templateId)
      .eq("form_id", formId)
      .maybeSingle(),
    getWorkspacePlan(supabase, workspace.id),
    getConfirmationSettings(supabase, formId),
    supabase
      .from("connector_links")
      .select("id")
      .eq("form_id", formId)
      .eq("provider", "google_drive")
      .eq("enabled", true)
      .limit(1),
  ]);
  if (!draft || !form || !template) notFound();
  const schema = parseFormSchema(draft.schema);
  const keys = tagKeys(schema, (form.document_tag_keys ?? {}) as SavedKeys);
  const questions: MapperQuestion[] = answerQuestions(schema).map((q) => ({
    id: q.id,
    type: q.type,
    title: readableTitle(q.label, schema.questions, "Untitled question"),
    writtenTitle: q.label || "Untitled question",
    key: keys.get(q.id) ?? "",
    options: optionsOf(q),
    // Each part of a contact question can fill its own field (HF-104).
    ...(q.type === "contact_info" ? { parts: q.settings.fields } : {}),
  }));

  return (
    <div className="flex flex-col gap-6 max-md:gap-5">
      <PhoneSectionBack
        href={`/forms/${formId}/integrations?section=pdf`}
        back="Back to PDF documents"
        title="Fillable PDF"
      />
      <FormSectionHeader
        formId={formId}
        title={loaded.title}
        active="integrations"
        state={publishState}
        hasChanges={hasUnpublishedChanges}
        actions={
          <FormPageActions
            formId={formId}
            isLive={isLive}
            archived={publishState === "archived"}
          />
        }
      />
      <EncryptedFieldsNotice labels={encryptedLabels(schema, form.encryption)} />
      <PdfMapper
        key={`${template.id}:${template.version}:${template.updated_at}`}
        formId={formId}
        initial={{
          id: template.id,
          name: template.name,
          sourceName: template.source_name,
          pageCount: template.page_count,
          pageSizes: (template.page_sizes as [number, number][] | null) ?? [],
          fields: parseFields(template.fields),
          links: parseLinks(template.links),
          settings: parsePdfSettings(template.settings),
          version: template.version,
          madeFormId: template.made_form_id,
        }}
        questions={questions}
        schema={schema}
        allowed={entitlements.document_templates}
        hasEmailQuestion={schema.questions.some(
          (q) =>
            q.type === "email" ||
            (q.type === "contact_info" && q.settings.fields.includes("email")),
        )}
        driveLinked={(drive ?? []).length > 0}
        confirmationOn={confirmation.enabled}
      />
    </div>
  );
}
