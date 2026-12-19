"use server";

import { SWITCHED_OFF, featureEnabled } from "@/domains/flags";
import { copyChoiceSources } from "@/domains/sources/copy";
import { copyListsTo, listIdsIn } from "@/domains/choice-lists/queries";
import { cannotCreate } from "@/domains/workspaces/status";
import { rateLimit } from "@/domains/abuse/limit";

import { recordAudit } from "@/domains/audit/record";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { WORKSPACE_COOKIE } from "@/lib/auth/current-workspace";
import { canEdit } from "@/domains/workspaces";
import { z } from "zod";
import {
  createFolder,
  createFormWithDraft,
  blankFormSchema,
  duplicateForm,
  getDraftForEdit,
  FolderError,
  moveFormToFolder,
  renameFolder,
  archiveForm,
  restoreForm,
  type UpcomingBooking,
} from "@/domains/forms";
import {
  deleteWorkspaceTemplate,
  duplicateWorkspaceTemplate,
  saveFormAsTemplate,
  schemaFromAgencyTemplate,
  schemaFromWorkspaceTemplate,
  TEMPLATE_VISIBILITIES,
  TemplateError,
  updateWorkspaceTemplate,
} from "@/domains/templates";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createFromTemplate } from "./from-template";
import { workspaceManager } from "@/domains/agencies";
import { trackEvent } from "@/lib/analytics/track";
import { aiConfigured, MAX_FORM_PROMPT_LENGTH } from "@/domains/ai/config";
import { generateForm } from "@/domains/ai/generate-form";
import { hitRateLimit } from "@/domains/abuse/shared-rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { getWorkspacePlan } from "@/domains/billing";
import { beginAi, failedAiAction } from "@/domains/ai/gateway";
import { countLeadsForForm } from "@/domains/leads";
import { ImportError, importFromUrl, logImportFailure } from "@/domains/forms/import";
import type { Json } from "@/lib/supabase/database.types";
import { notSetUpMessage } from "@/lib/not-set-up";
import { planBlocks } from "@/domains/billing/entitlements";
import { actorName, trashFolder, trashForm } from "@/domains/trash";
import { reportError } from "@/lib/observability/report";

export async function createFormAction(): Promise<void> {
  const { supabase, user, workspace } = await getCurrentWorkspace();
  if (!canEdit(workspace.role)) redirect("/dashboard");
  // Said, not silent (QA AR1-30): the dashboard explains why.
  if (cannotCreate(workspace)) redirect("/dashboard?blocked=create");
  const { id } = await createFormWithDraft(
    supabase,
    workspace.id,
    user.id,
    "Untitled form",
  );
  trackEvent({
    formId: id,
    eventType: "form_created",
    actorId: user.id,
    metadata: { source: "scratch" },
  });
  redirect(`/forms/${id}`);
}

/** A blank form: only a welcome screen (QA FC4-26). */
export async function createBlankFormAction(): Promise<void> {
  return createBlankForm(UNTITLED_FORM);
}

const UNTITLED_FORM = "Untitled form";

/** A name typed in "Start a new form", or null when it was left as it
 * came ("Untitled form") or blank. */
function chosenName(formData: FormData): string | null {
  const name = String(formData.get("name") ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 200);
  return name && name !== UNTITLED_FORM ? name : null;
}

async function createBlankForm(name: string): Promise<void> {
  const { supabase, user, workspace } = await getCurrentWorkspace();
  if (!canEdit(workspace.role)) redirect("/dashboard");
  // Said, not silent (QA AR1-30): the dashboard explains why.
  if (cannotCreate(workspace)) redirect("/dashboard?blocked=create");
  const { id } = await createFormWithDraft(
    supabase,
    workspace.id,
    user.id,
    name,
    blankFormSchema(name),
  );
  trackEvent({
    formId: id,
    eventType: "form_created",
    actorId: user.id,
    metadata: { source: "blank" },
  });
  redirect(`/forms/${id}`);
}

/** "Try a sample form" (first-run welcome): a copy of the first
 * template, ready to poke around in. Falls back to a blank form if no
 * templates are installed. */
export async function createSampleFormAction(): Promise<void> {
  const { supabase } = await getCurrentWorkspace();
  const { data } = await supabase
    .from("templates")
    .select("id")
    .order("sort_order", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (!data) return createFormAction();
  return createFormFromTemplateAction(data.id);
}

export async function createFormFromTemplateAction(templateId: string): Promise<void> {
  return createFromTemplate(templateId, null);
}

export type GenerateFormState = { message: string } | null;

/**
 * "Describe your form" (Phase 31): the model drafts, buildGeneratedForm
 * turns the draft into a schema that has passed the same validation as
 * a saved draft, and it becomes an ordinary new draft the creator edits
 * before publishing. Nothing is published.
 */
export async function generateFormAction(
  _previous: GenerateFormState,
  formData: FormData,
): Promise<GenerateFormState> {
  return generateInto(String(formData.get("prompt") ?? ""), null);
}

/** Templates offered in "Start a new form": the first six, as the
 * templates page orders them. */
export async function listStarterTemplatesAction(): Promise<
  { id: string; title: string; category: string }[]
> {
  const { supabase } = await getCurrentWorkspace();
  const { data } = await supabase
    .from("templates")
    .select("id, title, category")
    .order("sort_order", { ascending: true })
    .limit(6);
  return data ?? [];
}

/**
 * "Start a new form" (builder fixes §5): its name, and blank, from a
 * template or described for AI. Blank and template go straight to the
 * builder; AI may come back with a message to show in the dialog.
 */
export async function startNewFormAction(
  _previous: GenerateFormState,
  formData: FormData,
): Promise<GenerateFormState> {
  const name = chosenName(formData);
  const how = String(formData.get("how") ?? "blank");
  if (how === "template") {
    const templateId = String(formData.get("templateId") ?? "");
    if (!z.string().uuid().safeParse(templateId).success) {
      return { message: "Pick a template." };
    }
    await createFromTemplate(templateId, name);
    return null;
  }
  if (how === "ai") return generateInto(String(formData.get("prompt") ?? ""), name);
  await createBlankForm(name ?? UNTITLED_FORM);
  return null;
}

async function generateInto(
  raw: string,
  name: string | null,
): Promise<GenerateFormState> {
  if (!aiConfigured()) {
    return { message: notSetUpMessage("Writing forms with AI") };
  }
  const prompt = raw.trim();
  if (!prompt) return { message: "Describe the form you want." };
  if (prompt.length > MAX_FORM_PROMPT_LENGTH) {
    return { message: `Keep it under ${MAX_FORM_PROMPT_LENGTH} characters.` };
  }

  const { supabase, user, workspace } = await getCurrentWorkspace();
  if (!canEdit(workspace.role)) {
    return { message: "You have view-only access to this workspace." };
  }
  if (cannotCreate(workspace)) {
    return { message: cannotCreate(workspace)! };
  }
  const limit = await rateLimit(`ai-form:${user.id}`, 10, 3_600_000);
  if (!limit.allowed) {
    return { message: "That's a lot of generated forms for one hour. Try again later." };
  }
  const admin = createAdminClient();
  const { entitlements } = await getWorkspacePlan(admin, workspace.id);
  const begun = await beginAi(admin, {
    feature: "form_generate",
    workspaceId: workspace.id,
    entitlements,
  });
  if (!begun.ok) return { message: begun.message };

  let result;
  try {
    result = await generateForm(begun.ai, prompt);
  } catch (error) {
    return {
      message: (await failedAiAction(admin, workspace.id, begun.ai, error)).message,
    };
  }
  if (!result.ok) return { message: result.message };

  const title = name ?? result.schema.meta.title;
  const { id } = await createFormWithDraft(supabase, workspace.id, user.id, title, {
    ...result.schema,
    meta: { ...result.schema.meta, title },
  });
  trackEvent({
    formId: id,
    eventType: "form_created",
    actorId: user.id,
    metadata: { source: "ai", warnings: result.warnings.length },
  });
  redirect(`/forms/${id}`);
}

export type ImportFormState = { message: string } | null;

/**
 * "Import from a link" (F-05): a public Google Form or typeform becomes
 * an unpublished draft with a report of what came over. Nothing is
 * published and no responses are imported; the creator reviews it in the
 * builder and publishes it themselves.
 */
export async function importFormAction(
  _previous: ImportFormState,
  formData: FormData,
): Promise<ImportFormState> {
  const link = String(formData.get("url") ?? "").trim();
  if (!link) return { message: "Paste the form's link." };
  if (link.length > 2000) return { message: "That link is too long." };
  const { supabase, user, workspace } = await getCurrentWorkspace();
  if (!canEdit(workspace.role)) {
    return { message: "You have view-only access to this workspace." };
  }
  if (cannotCreate(workspace)) {
    return { message: cannotCreate(workspace)! };
  }
  const admin = createAdminClient();
  const limit = await hitRateLimit(admin, `import-form:${user.id}`, 20, 3_600_000);
  if (!limit.allowed) {
    return { message: "That's a lot of imports for one hour. Try again later." };
  }

  let result;
  try {
    result = await importFromUrl(link);
  } catch (error) {
    if (error instanceof ImportError) return { message: error.message };
    logImportFailure({
      step: "unexpected",
      error: error instanceof Error ? (error.stack ?? error.message) : String(error),
    });
    return { message: "That form couldn't be imported. Try again." };
  }

  const { id } = await createFormWithDraft(
    supabase,
    workspace.id,
    user.id,
    result.schema.meta.title,
    result.schema,
  );
  // The report rides on the form until the creator dismisses it.
  await admin
    .from("forms")
    .update({ import_report: result.report as unknown as Json })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  trackEvent({
    formId: id,
    eventType: "form_created",
    actorId: user.id,
    metadata: {
      source: "import",
      importSource: result.report.source,
      unknown: result.report.fields.filter((f) => f.status === "unknown").length,
    },
  });
  redirect(`/forms/${id}`);
}

const FormId = z.string().uuid();

export async function duplicateFormAction(
  formId: string,
): Promise<{ ok: true; id: string } | { ok: false; message: string }> {
  if (!FormId.safeParse(formId).success) return { ok: false, message: "Form not found." };
  const { supabase, user, workspace } = await getCurrentWorkspace();
  if (!canEdit(workspace.role)) {
    return { ok: false, message: "You have view-only access to this workspace." };
  }
  if (cannotCreate(workspace)) return { ok: false, message: cannotCreate(workspace)! };
  try {
    const copy = await duplicateForm(supabase, formId, workspace.id, user.id);
    if (!copy) return { ok: false, message: "Form not found." };
    // Its choices from a sheet, paused (P2 spec 11). Best effort.
    await copyChoiceSources(createAdminClient(), formId, copy.id, workspace.id).catch(
      () => undefined,
    );
    trackEvent({
      formId: copy.id,
      eventType: "form_created",
      actorId: user.id,
      metadata: { source: "duplicate" },
    });
    revalidatePath("/dashboard");
    return { ok: true, id: copy.id };
  } catch {
    return { ok: false, message: "Couldn't duplicate the form. Please try again." };
  }
}

export async function deleteFormAction(
  formId: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!FormId.safeParse(formId).success) return { ok: false, message: "Form not found." };
  const { workspace, user } = await getCurrentWorkspace();
  if (!canEdit(workspace.role)) {
    return { ok: false, message: "You have view-only access to this workspace." };
  }
  if (workspace.status === "suspended") {
    return { ok: false, message: "This workspace is read-only." };
  }
  try {
    // Trash (P1 spec 11): kept for 30 days, then deleted for good.
    const result = await trashForm(createAdminClient(), {
      workspaceId: workspace.id,
      formId,
      actor: { userId: user.id, name: actorName(user) },
    });
    if (!result.ok) return result;
    await recordAudit({
      workspaceId: workspace.id,
      actorId: user.id,
      action: "form.deleted",
      target: { type: "form", id: formId },
      metadata: { trashItemId: result.itemId },
    });
    revalidatePath("/dashboard");
    revalidatePath("/trash");
    return { ok: true };
  } catch (error) {
    // Nothing was changed (it's one transaction); say why in the reports.
    reportError(error, {
      operation: "forms.trash",
      formId,
      workspaceId: workspace.id,
    });
    return { ok: false, message: "Couldn't delete the form. Please try again." };
  }
}

/** Archives a form or restores it (every plan). */
export type ArchiveActionResult =
  | { ok: true; cancelled?: number }
  | { ok: false; message: string }
  | {
      ok: false;
      code: "upcoming_bookings";
      message: string;
      count: number;
      bookings: UpcomingBooking[];
    };

/** Archives or restores one form (owners, admins and editors). Archiving
 * a form with upcoming bookings needs `keepBookings` (developer spec 4). */
export async function archiveFormAction(
  formId: string,
  archived: boolean,
  keepBookings = false,
): Promise<ArchiveActionResult> {
  if (!FormId.safeParse(formId).success) return { ok: false, message: "Form not found." };
  const { supabase, workspace, user } = await getCurrentWorkspace();
  if (!canEdit(workspace.role)) {
    return { ok: false, message: "You have view-only access to this workspace." };
  }
  if (archived && !(await featureEnabled("form_archiving", workspace.id)))
    return { ok: false, message: SWITCHED_OFF };
  try {
    if (archived) {
      const result = await archiveForm(supabase, formId, Boolean(keepBookings));
      if (!result.ok) {
        if (result.code === "upcoming_bookings") {
          return {
            ok: false,
            code: "upcoming_bookings",
            count: result.count,
            bookings: result.bookings,
            message: `This form has ${result.count} upcoming booking${result.count === 1 ? "" : "s"}.`,
          };
        }
        return { ok: false, message: "You can't archive this form." };
      }
      await recordAudit({
        workspaceId: workspace.id,
        actorId: user.id,
        action: "form.archived",
        target: { type: "form", id: formId },
        metadata: {
          cancelledDeliveries: result.cancelled,
          keptBookings: Boolean(keepBookings),
        },
      });
      revalidatePath("/dashboard");
      return { ok: true, cancelled: result.cancelled };
    }
    const result = await restoreForm(supabase, formId);
    if (!result.ok) return { ok: false, message: "You can't restore this form." };
    await recordAudit({
      workspaceId: workspace.id,
      actorId: user.id,
      action: "form.restored",
      target: { type: "form", id: formId },
    });
    revalidatePath("/dashboard");
    return { ok: true };
  } catch {
    return { ok: false, message: "Couldn't change that. Please try again." };
  }
}

/** Archives or restores several forms at once, one audit entry each.
 * Forms with upcoming bookings are left as they are and named, so the
 * user can decide about each one. */
export async function archiveFormsAction(
  formIds: string[],
  archived: boolean,
): Promise<
  { ok: true; changed: number; withBookings: string[] } | { ok: false; message: string }
> {
  const ids = z.array(FormId).max(200).safeParse(formIds);
  if (!ids.success || ids.data.length === 0)
    return { ok: false, message: "Choose forms first." };
  const { supabase, workspace, user } = await getCurrentWorkspace();
  if (!canEdit(workspace.role)) {
    return { ok: false, message: "You have view-only access to this workspace." };
  }
  if (archived && !(await featureEnabled("form_archiving", workspace.id)))
    return { ok: false, message: SWITCHED_OFF };
  let changed = 0;
  const withBookings: string[] = [];
  for (const id of new Set(ids.data)) {
    try {
      const result = archived
        ? await archiveForm(supabase, id)
        : await restoreForm(supabase, id);
      if (!result.ok) {
        if (result.code === "upcoming_bookings") withBookings.push(id);
        continue;
      }
      changed += 1;
      await recordAudit({
        workspaceId: workspace.id,
        actorId: user.id,
        action: archived ? "form.archived" : "form.restored",
        target: { type: "form", id },
        metadata: { bulk: true },
      });
    } catch {
      // Left as it was; the count says how many changed.
    }
  }
  revalidatePath("/dashboard");
  return { ok: true, changed, withBookings };
}

/** Moves several forms to Trash at once (bug list HF-78), as the form's
 * own Delete does: each kept 30 days, one audit entry each. */
export async function deleteFormsAction(
  formIds: string[],
): Promise<{ ok: true; changed: number } | { ok: false; message: string }> {
  const ids = z.array(FormId).max(200).safeParse(formIds);
  if (!ids.success || ids.data.length === 0)
    return { ok: false, message: "Choose forms first." };
  const { workspace, user } = await getCurrentWorkspace();
  if (!canEdit(workspace.role)) {
    return { ok: false, message: "You have view-only access to this workspace." };
  }
  if (workspace.status === "suspended") {
    return { ok: false, message: "This workspace is read-only." };
  }
  const admin = createAdminClient();
  let changed = 0;
  for (const formId of new Set(ids.data)) {
    try {
      const result = await trashForm(admin, {
        workspaceId: workspace.id,
        formId,
        actor: { userId: user.id, name: actorName(user) },
      });
      if (!result.ok) continue;
      changed += 1;
      await recordAudit({
        workspaceId: workspace.id,
        actorId: user.id,
        action: "form.deleted",
        target: { type: "form", id: formId },
        metadata: { trashItemId: result.itemId, bulk: true },
      });
    } catch (error) {
      reportError(error, { operation: "forms.trash", formId, workspaceId: workspace.id });
    }
  }
  revalidatePath("/dashboard");
  revalidatePath("/trash");
  return { ok: true, changed };
}

/** Moves several forms into a folder, or out of one (null), at once (bug
 * list HF-78). */
export async function moveFormsToFolderAction(
  formIds: string[],
  folderId: string | null,
): Promise<{ ok: true; changed: number } | { ok: false; message: string }> {
  const ids = z.array(FormId).max(200).safeParse(formIds);
  if (!ids.success || ids.data.length === 0)
    return { ok: false, message: "Choose forms first." };
  if (folderId !== null && !FormId.safeParse(folderId).success)
    return { ok: false, message: "Folder not found." };
  const ctx = await editableWorkspace();
  if (!ctx) return { ok: false, message: "You have view-only access to this workspace." };
  let changed = 0;
  for (const formId of new Set(ids.data)) {
    try {
      await moveFormToFolder(ctx.supabase, ctx.workspace.id, formId, folderId);
      changed += 1;
    } catch {
      // Left where it was; the count says how many moved.
    }
  }
  revalidatePath("/dashboard");
  return { ok: true, changed };
}

/** Leads a form has, for the delete dialog's warning. */
export async function formLeadCountAction(formId: string): Promise<number | null> {
  if (!FormId.safeParse(formId).success) return null;
  const { supabase, workspace } = await getCurrentWorkspace();
  try {
    return await countLeadsForForm(supabase, workspace.id, formId);
  } catch {
    return null;
  }
}

/** Switches the workspace the app shows. Only a workspace the user is a
 * member of can be chosen; the cookie is a preference, re-checked on
 * every request. */
export async function switchWorkspaceAction(workspaceId: string): Promise<void> {
  const { workspaces } = await getCurrentWorkspace();
  if (!workspaces.some((w) => w.id === workspaceId)) return;
  (await cookies()).set(WORKSPACE_COOKIE, workspaceId, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  revalidatePath("/", "layout");
  redirect("/dashboard");
}

export type FolderResult =
  { ok: true; folder?: { id: string; name: string } } | { ok: false; message: string };

async function editableWorkspace() {
  const ctx = await getCurrentWorkspace();
  return canEdit(ctx.workspace.role) ? ctx : null;
}

export async function createFolderAction(name: string): Promise<FolderResult> {
  const ctx = await editableWorkspace();
  if (!ctx) return { ok: false, message: "You have view-only access to this workspace." };
  const blocked = await planBlocks(ctx.supabase, ctx.workspace.id, "folders");
  if (blocked) return { ok: false, message: blocked };
  try {
    const folder = await createFolder(ctx.supabase, ctx.workspace.id, name);
    revalidatePath("/dashboard");
    return { ok: true, folder };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof FolderError ? error.message : "Couldn't create it.",
    };
  }
}

export async function renameFolderAction(
  folderId: string,
  name: string,
): Promise<FolderResult> {
  const ctx = await editableWorkspace();
  if (!ctx || !FormId.safeParse(folderId).success)
    return { ok: false, message: "Folder not found." };
  try {
    await renameFolder(ctx.supabase, ctx.workspace.id, folderId, name);
    revalidatePath("/dashboard");
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof FolderError ? error.message : "Couldn't rename it.",
    };
  }
}

export async function deleteFolderAction(folderId: string): Promise<FolderResult> {
  const ctx = await editableWorkspace();
  if (!ctx || !FormId.safeParse(folderId).success)
    return { ok: false, message: "Folder not found." };
  if (ctx.workspace.status === "suspended")
    return { ok: false, message: "This workspace is read-only." };
  try {
    // Trash (P1 spec 11): the folder and its forms, for 30 days.
    const result = await trashFolder(createAdminClient(), {
      workspaceId: ctx.workspace.id,
      folderId,
      actor: { userId: ctx.user.id, name: actorName(ctx.user) },
    });
    if (!result.ok) return result;
    await recordAudit({
      workspaceId: ctx.workspace.id,
      actorId: ctx.user.id,
      action: "folder.deleted",
      target: { type: "folder", id: folderId },
      metadata: { trashItemId: result.itemId },
    });
    revalidatePath("/dashboard");
    revalidatePath("/trash");
    return { ok: true };
  } catch (error) {
    if (!(error instanceof FolderError))
      reportError(error, { operation: "folders.trash", workspaceId: ctx.workspace.id });
    return {
      ok: false,
      message: error instanceof FolderError ? error.message : "Couldn't delete it.",
    };
  }
}

export async function moveFormToFolderAction(
  formId: string,
  folderId: string | null,
): Promise<FolderResult> {
  const ctx = await editableWorkspace();
  if (
    !ctx ||
    !FormId.safeParse(formId).success ||
    (folderId !== null && !FormId.safeParse(folderId).success)
  ) {
    return { ok: false, message: "Form not found." };
  }
  try {
    await moveFormToFolder(ctx.supabase, ctx.workspace.id, formId, folderId);
    revalidatePath("/dashboard");
    return { ok: true };
  } catch (error) {
    return {
      ok: false,
      message: error instanceof FolderError ? error.message : "Couldn't move it.",
    };
  }
}

// --- custom templates (F-61) ---------------------------------------------------

const TemplateInput = z.object({
  title: z.string().trim().min(1, "Give the template a name.").max(120),
  description: z.string().max(500).optional(),
  category: z.string().max(40).optional(),
  visibility: z.enum(TEMPLATE_VISIBILITIES),
});

/** Saves a form's current draft as a template. Only the schema goes in:
 * no responses, integrations, keys or payment settings. */
export async function saveFormAsTemplateAction(
  formId: string,
  input: z.input<typeof TemplateInput>,
): Promise<{ ok: true; id: string } | { ok: false; message: string }> {
  if (!FormId.safeParse(formId).success) return { ok: false, message: "Form not found." };
  const parsed = TemplateInput.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Check the details.",
    };
  }
  const { supabase, user, workspace } = await getCurrentWorkspace();
  if (!canEdit(workspace.role)) {
    return { ok: false, message: "You have view-only access to this workspace." };
  }
  if (!(await rateLimit(`template:${user.id}`, 30, 60 * 60 * 1000)).allowed) {
    return { ok: false, message: "That's a lot of templates. Try again in a while." };
  }
  const draft = await getDraftForEdit(supabase, formId, workspace.id);
  if (!draft) return { ok: false, message: "Form not found." };
  try {
    const saved = await saveFormAsTemplate(supabase, {
      workspaceId: workspace.id,
      userId: user.id,
      schema: draft.schema,
      sourceFormId: formId,
      ...parsed.data,
    });
    void recordAudit({
      workspaceId: workspace.id,
      actorId: user.id,
      action: "template.created",
      target: { type: "template", id: saved.id },
      metadata: { formId, visibility: parsed.data.visibility },
    });
    revalidatePath("/templates");
    return { ok: true, id: saved.id };
  } catch (error) {
    if (error instanceof TemplateError) return { ok: false, message: error.message };
    return { ok: false, message: "Couldn't save the template. Please try again." };
  }
}

export async function createFormFromWorkspaceTemplateAction(
  templateId: string,
): Promise<void> {
  if (!FormId.safeParse(templateId).success) redirect("/templates");
  const { supabase, user, workspace } = await getCurrentWorkspace();
  if (!canEdit(workspace.role)) redirect("/dashboard");
  const template = await schemaFromWorkspaceTemplate(supabase, workspace.id, templateId);
  if (!template) redirect("/templates");
  // A welcome screen still titled after the form the template was saved
  // from takes the new form's name, as the form's own title does (QA FC15-25).
  const sourceName = template.schema.meta.title?.trim();
  const schema = {
    ...template.schema,
    meta: { ...template.schema.meta, title: template.title },
    questions: template.schema.questions.map((q) =>
      q.type === "welcome_screen" && sourceName && q.label.trim() === sourceName
        ? { ...q, label: template.title }
        : q,
    ),
  } as typeof template.schema;
  const { id } = await createFormWithDraft(
    supabase,
    workspace.id,
    user.id,
    template.title,
    schema,
  );
  // Which template it started from: the brand kit's "18 uses" (spec 12).
  await supabase.from("forms").update({ workspace_template_id: templateId }).eq("id", id);
  trackEvent({
    formId: id,
    eventType: "form_created",
    actorId: user.id,
    metadata: { source: "workspace_template", templateId },
  });
  redirect(`/forms/${id}`);
}

/** A new form in a client workspace from one of its agency's shared
 * templates (P1 spec 1). */
export async function createFormFromAgencyTemplateAction(
  templateId: string,
): Promise<void> {
  if (!FormId.safeParse(templateId).success) redirect("/templates");
  const { supabase, user, workspace } = await getCurrentWorkspace();
  if (!canEdit(workspace.role)) redirect("/dashboard");
  if (cannotCreate(workspace)) redirect("/dashboard?blocked=create");
  const manager = await workspaceManager(supabase, workspace.id);
  if (!manager) redirect("/templates");
  const template = await schemaFromAgencyTemplate(
    supabase,
    workspace.id,
    manager.homeWorkspaceId,
    templateId,
  );
  if (!template) redirect("/templates");
  const { id } = await createFormWithDraft(
    supabase,
    workspace.id,
    user.id,
    template.title,
    template.schema,
  );
  // Which template it started from: the brand kit's "18 uses" (spec 12).
  await supabase.from("forms").update({ workspace_template_id: templateId }).eq("id", id);
  // Its lists for dependent dropdowns come along (P3 spec 57); a sheet
  // list arrives as a copy of its rows, without the sheet.
  await copyListsTo(
    createAdminClient(),
    manager.homeWorkspaceId,
    workspace.id,
    listIdsIn(template.schema),
    user.id,
    "own",
  ).catch(() => 0);
  trackEvent({
    formId: id,
    eventType: "form_created",
    actorId: user.id,
    metadata: { source: "agency_template", templateId },
  });
  redirect(`/forms/${id}`);
}

export async function duplicateWorkspaceTemplateAction(
  templateId: string,
): Promise<{ ok: true; id: string } | { ok: false; message: string }> {
  if (!FormId.safeParse(templateId).success) {
    return { ok: false, message: "Template not found." };
  }
  const { supabase, user, workspace } = await getCurrentWorkspace();
  if (!canEdit(workspace.role)) {
    return { ok: false, message: "You have view-only access to this workspace." };
  }
  try {
    const copy = await duplicateWorkspaceTemplate(supabase, {
      workspaceId: workspace.id,
      userId: user.id,
      templateId,
    });
    if (!copy) return { ok: false, message: "Template not found." };
    void recordAudit({
      workspaceId: workspace.id,
      actorId: user.id,
      action: "template.created",
      target: { type: "template", id: copy.id },
      metadata: { copiedFrom: templateId, visibility: "private" },
    });
    revalidatePath("/templates");
    return { ok: true, id: copy.id };
  } catch (error) {
    if (error instanceof TemplateError) return { ok: false, message: error.message };
    return { ok: false, message: "Couldn't copy the template. Please try again." };
  }
}

export async function updateWorkspaceTemplateAction(
  templateId: string,
  patch: {
    title?: string;
    category?: string;
    visibility?: (typeof TEMPLATE_VISIBILITIES)[number];
  },
): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!FormId.safeParse(templateId).success) {
    return { ok: false, message: "Template not found." };
  }
  const parsed = z
    .object({
      title: z.string().max(120).optional(),
      category: z.string().max(40).optional(),
      visibility: z.enum(TEMPLATE_VISIBILITIES).optional(),
    })
    .safeParse(patch);
  if (!parsed.success) return { ok: false, message: "Check the details." };
  const { supabase, workspace } = await getCurrentWorkspace();
  try {
    const changed = await updateWorkspaceTemplate(
      supabase,
      workspace.id,
      templateId,
      parsed.data,
    );
    if (!changed) {
      return {
        ok: false,
        message: "Only its creator or an admin can change this template.",
      };
    }
    revalidatePath("/templates");
    return { ok: true };
  } catch (error) {
    if (error instanceof TemplateError) return { ok: false, message: error.message };
    return { ok: false, message: "Couldn't change the template. Please try again." };
  }
}

export async function deleteWorkspaceTemplateAction(
  templateId: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!FormId.safeParse(templateId).success) {
    return { ok: false, message: "Template not found." };
  }
  const { supabase, user, workspace } = await getCurrentWorkspace();
  const removed = await deleteWorkspaceTemplate(supabase, workspace.id, templateId).catch(
    () => false,
  );
  if (!removed) {
    return {
      ok: false,
      message: "Only its creator or an admin can delete this template.",
    };
  }
  void recordAudit({
    workspaceId: workspace.id,
    actorId: user.id,
    action: "template.deleted",
    target: { type: "template", id: templateId },
  });
  revalidatePath("/templates");
  return { ok: true };
}
