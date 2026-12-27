import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { loadFormForPage } from "../../../../load-form";
import { readableTitle } from "@/domains/logic/recall-pattern";
import { getWorkspacePlan } from "@/domains/billing";
import { parseFormSchema } from "@/domains/forms/schema";
import { getConfirmationSettings } from "@/domains/notifications/confirmation";
import { formatAnswerValue } from "@/domains/responses/format";
import {
  answerQuestions,
  knownTags,
  tagCatalog,
  tagKeys,
  type SavedKeys,
} from "@/domains/doc-templates/keys";
import { parseDocPage, parseDocSettings } from "@/domains/doc-templates/settings";
import { TemplateEditor } from "@/components/doc-templates/template-editor";
import {
  EncryptedFieldsNotice,
  encryptedLabels,
} from "@/components/encryption/encrypted-fields-notice";
import { FormSectionHeader } from "@/components/forms/form-top-bar";
import { FormPageActions } from "@/components/forms/form-page-actions";
import { PhoneSectionBack } from "@/components/forms/phone-section-list";
import { formatDateTime } from "@/lib/time/format";
import { getViewer } from "@/lib/time/viewer-server";

export const metadata: Metadata = { title: "Document template" };

/**
 * A form's document template (P3 spec 29, screen docs-01): "new" for a
 * new one (?kind=docx for a Word file), or its id. Editors only.
 */
export default async function DocumentTemplatePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; templateId: string }>;
  searchParams: Promise<{ kind?: string }>;
}) {
  const { id: formId, templateId } = await params;
  const { kind } = await searchParams;
  const isNew = templateId === "new";
  if (!isNew && !z.string().uuid().safeParse(templateId).success) notFound();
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
      .select("title, document_tag_keys, encryption")
      .eq("id", formId)
      .single(),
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
  if (!draft || !form) notFound();
  const schema = parseFormSchema(draft.schema);
  const saved = (form.document_tag_keys ?? {}) as SavedKeys;

  const { data: template } = isNew
    ? { data: null }
    : await supabase
        .from("document_templates")
        .select("*")
        .eq("id", templateId)
        .eq("form_id", formId)
        .maybeSingle();
  if (!isNew && !template) notFound();

  const catalog = tagCatalog(schema, saved);
  const known = new Set(knownTags(schema, saved));
  const keys = tagKeys(schema, saved);
  const answers = answerQuestions(schema);

  // The latest responses to preview with: "#12 Priya Shah".
  const { data: recent } = await supabase
    .from("responses")
    .select("id, completed_at, response_numbers(number)")
    .eq("form_id", formId)
    .eq("status", "completed")
    .order("completed_at", { ascending: false })
    .limit(20);
  const nameQuestion = answers.find(
    (q) => q.type === "short_text" || q.type === "contact_info",
  );
  const { data: names } =
    nameQuestion && recent?.length
      ? await supabase
          .from("answers")
          .select("response_id, value")
          .eq("question_id", nameQuestion.id)
          .in(
            "response_id",
            recent.map((r) => r.id),
          )
      : { data: [] };
  const nameOf = new Map(
    (names ?? []).map((a) => [a.response_id, formatAnswerValue(nameQuestion!, a.value)]),
  );
  const viewer = await getViewer();
  const responses = (recent ?? []).map((r) => {
    const number = (r.response_numbers as { number: number } | null)?.number;
    const when = r.completed_at
      ? formatDateTime(r.completed_at, { ...viewer, style: "date" })
      : "";
    const name = nameOf.get(r.id)?.slice(0, 40);
    return {
      id: r.id,
      label: [number ? `#${number}` : null, name || when].filter(Boolean).join(" "),
    };
  });

  const templateKind =
    template?.kind === "docx" || (isNew && kind === "docx") ? "docx" : "html";

  return (
    <div className="flex flex-col gap-6 max-md:gap-5">
      <PhoneSectionBack
        href={`/forms/${formId}/integrations?section=pdf`}
        back="Back to PDF documents"
        title="Document template"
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
      <TemplateEditor
        key={
          template
            ? `${template.id}:${template.version}:${template.updated_at}`
            : `new:${templateKind}`
        }
        formId={formId}
        initial={{
          id: template?.id ?? null,
          name:
            template?.name ??
            (templateKind === "docx"
              ? "Word document"
              : `${form.title} document`.slice(0, 80)),
          kind: templateKind,
          html: template?.html ?? "",
          docxName: template?.docx_name ?? null,
          page: parseDocPage(template?.page),
          settings: parseDocSettings(template?.settings),
          warnings: (template?.warnings as string[] | null) ?? [],
          version: template?.version ?? 1,
          missing: (template?.tags_used ?? []).filter((t) => !known.has(t)),
        }}
        catalog={catalog}
        answerKeys={answers.map((q) => ({
          questionId: q.id,
          key: keys.get(q.id) ?? "",
          label: readableTitle(q.label, schema.questions, ""),
        }))}
        schema={schema}
        responses={responses}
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
