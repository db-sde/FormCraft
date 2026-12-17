import { randomUUID } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { recordAudit } from "@/domains/audit/record";
import { editableFormForDocs } from "@/domains/doc-templates/access";
import { deleteTemplate, saveTemplate } from "@/domains/doc-templates/manage";
import { TEMPLATES_BUCKET } from "@/domains/doc-templates/jobs";
import { DOCX_MAX_BYTES } from "@/domains/doc-templates/settings";

export const maxDuration = 30;

const fail = (message: string, status = 400, extra: Record<string, unknown> = {}) =>
  NextResponse.json({ ok: false, message, ...extra }, { status });

const json = (raw: FormDataEntryValue | null): unknown => {
  try {
    return JSON.parse(String(raw ?? "null"));
  } catch {
    return null;
  }
};

/**
 * Saves a form's document template (P3 spec 29), multipart: id?, name,
 * kind (html | docx), html, page and settings as JSON, and a Word file
 * for a new or replaced DOCX template. Every tag is checked against the
 * form's questions here, whatever the editor showed: an unknown tag
 * blocks saving. Editors only, on Pro and up.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: formId } = await params;
  if (Number(request.headers.get("content-length") ?? 0) > DOCX_MAX_BYTES + 512 * 1024) {
    return fail("The file is over 10 MB.", 413);
  }
  const access = await editableFormForDocs(formId);
  if (!access) return fail("Only editors can change document templates.", 403);
  const body = await request.formData().catch(() => null);
  if (!body) return fail("Invalid request.");
  const kind = body.get("kind") === "docx" ? "docx" : "html";
  const idRaw = body.get("id");
  const id = typeof idRaw === "string" && idRaw ? idRaw : undefined;
  if (id && !z.string().uuid().safeParse(id).success)
    return fail("That template is gone.", 404);

  const admin = createAdminClient();
  let docx: { path: string; name: string; bytes: Uint8Array } | undefined;
  const file = body.get("file");
  if (kind === "docx" && file instanceof File && file.size > 0) {
    if (file.size > DOCX_MAX_BYTES) return fail("The file is over 10 MB.", 413);
    const name = file.name.slice(0, 200);
    if (/\.docm$/i.test(name))
      return fail("Files with macros (.docm) can't be used. Save it as .docx.");
    if (!/\.docx$/i.test(name)) return fail("Upload a Word file (.docx).");
    docx = {
      path: `${access.workspace.id}/${formId}/${randomUUID()}.docx`,
      name,
      bytes: new Uint8Array(await file.arrayBuffer()),
    };
  }

  const saved = await saveTemplate(
    admin,
    {
      workspaceId: access.workspace.id,
      formId,
      userId: access.user.id,
      schema: access.schema,
      entitlements: access.entitlements,
    },
    {
      id,
      name: String(body.get("name") ?? ""),
      kind,
      html: kind === "html" ? String(body.get("html") ?? "") : undefined,
      page: json(body.get("page")),
      settings: json(body.get("settings")),
      // Checked before it's stored: a refused file is never kept.
      docx,
    },
    {
      store: docx
        ? async () => {
            const { error } = await admin.storage
              .from(TEMPLATES_BUCKET)
              .upload(docx.path, docx.bytes, {
                contentType:
                  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
              });
            if (error) throw error;
          }
        : undefined,
    },
  );
  if (!saved.ok) return fail(saved.message, 400, { problems: saved.problems ?? [] });
  await recordAudit({
    workspaceId: access.workspace.id,
    actorId: access.user.id,
    action: "document_template.saved",
    target: { type: "document_template", id: saved.id },
    metadata: { form_id: formId, kind, version: saved.version, created: !id },
  });
  return NextResponse.json({
    ok: true,
    id: saved.id,
    version: saved.version,
    warnings: saved.warnings,
  });
}

/** Deletes a template; documents already made stay. */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: formId } = await params;
  const templateId = request.nextUrl.searchParams.get("template") ?? "";
  if (!z.string().uuid().safeParse(templateId).success)
    return fail("That template is gone.", 404);
  const access = await editableFormForDocs(formId);
  if (!access) return fail("Only editors can change document templates.", 403);
  const deleted = await deleteTemplate(createAdminClient(), formId, templateId);
  if (!deleted) return fail("That template is gone.", 404);
  await recordAudit({
    workspaceId: access.workspace.id,
    actorId: access.user.id,
    action: "document_template.deleted",
    target: { type: "document_template", id: templateId },
    metadata: { form_id: formId },
  });
  return NextResponse.json({ ok: true });
}
