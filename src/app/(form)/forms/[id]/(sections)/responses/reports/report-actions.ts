"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Json } from "@/lib/supabase/database.types";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasPermission } from "@/domains/workspaces/permissions";
import { getWorkspacePlan, notOnPlanMessage } from "@/domains/billing/entitlements";
import { recordAudit } from "@/domains/audit/record";
import { hashPassword } from "@/domains/forms/access";
import {
  cleanConfig,
  defaultConfig,
  defaultTitle,
  MAX_ALLOWED_EMAILS,
  MAX_REPORTS_PER_FORM,
  MAX_TITLE_LENGTH,
  newReportSlug,
  parseEmailList,
  PASSWORD_MAX,
  PASSWORD_MIN,
  ReportConfig,
  textShown,
} from "@/domains/reports/config";
import { reportSchema } from "@/domains/reports/load";

/**
 * Shareable results reports (P2 spec 9), the owner's side: make, change,
 * share and stop sharing. Anyone in the workspace who may see responses
 * may manage its reports; making one, saving it and turning a link on
 * need Pro and up. Turning a link off and deleting work on every plan.
 * Writes go through the service role after these checks (the table has
 * no write policies).
 */

type Fail = { ok: false; message: string };
const fail = (message: string): Fail => ({ ok: false, message });

async function access(formId: string, needPlan: boolean) {
  if (!z.string().uuid().safeParse(formId).success)
    return { error: "Form not found." } as const;
  const { supabase, workspace, user } = await getCurrentWorkspace();
  const { data: form } = await supabase
    .from("forms")
    .select("id, title")
    .eq("id", formId)
    .eq("workspace_id", workspace.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!form) return { error: "Form not found." } as const;
  if (!(await hasPermission(supabase, workspace.id, "view_responses")))
    return { error: "You don't have permission to see this form's responses." } as const;
  const admin = createAdminClient();
  if (needPlan) {
    const plan = await getWorkspacePlan(admin, workspace.id);
    if (!plan.entitlements.shared_reports)
      return { error: notOnPlanMessage("shared_reports") } as const;
  }
  return { admin, workspace, user, form } as const;
}

async function ownReport(
  admin: ReturnType<typeof createAdminClient>,
  formId: string,
  reportId: string,
) {
  if (!z.string().uuid().safeParse(reportId).success) return null;
  const { data } = await admin
    .from("reports")
    .select("id, workspace_id, form_id, title, config, access, revoked_at, slug")
    .eq("id", reportId)
    .eq("form_id", formId)
    .maybeSingle();
  return data;
}

function refresh(formId: string, reportId?: string) {
  revalidatePath(`/forms/${formId}/responses/reports`);
  if (reportId) revalidatePath(`/forms/${formId}/responses/reports/${reportId}`);
}

export async function createReportAction(
  formId: string,
): Promise<{ ok: true; id: string } | Fail> {
  const ctx = await access(formId, true);
  if ("error" in ctx) return fail(ctx.error ?? "Something went wrong.");
  const { count } = await ctx.admin
    .from("reports")
    .select("id", { count: "exact", head: true })
    .eq("form_id", formId);
  if ((count ?? 0) >= MAX_REPORTS_PER_FORM)
    return fail(`A form can have up to ${MAX_REPORTS_PER_FORM} reports.`);
  const schema = await reportSchema(ctx.admin, formId);
  const config = schema
    ? defaultConfig(schema)
    : {
        questions: [],
        dateRange: { kind: "all" as const },
        viewerFilters: [],
        hideSmallGroups: true,
        showPaymentTotal: false,
        allowPdf: true,
      };
  const { data, error } = await ctx.admin
    .from("reports")
    .insert({
      workspace_id: ctx.workspace.id,
      form_id: formId,
      slug: newReportSlug(),
      title: defaultTitle(ctx.form.title),
      config: config as unknown as Json,
      created_by: ctx.user.id,
    })
    .select("id")
    .single();
  if (error || !data) return fail("Couldn't create the report. Try again.");
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "report.created",
    target: { type: "report", id: data.id },
    metadata: { form_id: formId },
  });
  refresh(formId);
  return { ok: true, id: data.id };
}

const SaveInput = z.object({
  title: z.string().trim().min(1, "Give the report a title.").max(MAX_TITLE_LENGTH),
  config: ReportConfig,
});

export async function saveReportAction(
  formId: string,
  reportId: string,
  input: z.input<typeof SaveInput>,
): Promise<{ ok: true } | Fail> {
  const ctx = await access(formId, true);
  if ("error" in ctx) return fail(ctx.error ?? "Something went wrong.");
  const parsed = SaveInput.safeParse(input);
  if (!parsed.success)
    return fail(parsed.error.issues[0]?.message ?? "Check the settings.");
  const report = await ownReport(ctx.admin, formId, reportId);
  if (!report) return fail("Report not found.");
  const schema = await reportSchema(ctx.admin, formId);
  const config = schema ? cleanConfig(parsed.data.config, schema) : parsed.data.config;
  const before = ReportConfig.safeParse(report.config);
  const { error } = await ctx.admin
    .from("reports")
    .update({
      title: parsed.data.title,
      config: config as unknown as Json,
      updated_at: new Date().toISOString(),
    })
    .eq("id", report.id);
  if (error) return fail("Couldn't save the report. Try again.");
  // Turning on open-text answers is worth a line in the audit log.
  const was = new Set(before.success ? textShown(before.data) : []);
  for (const questionId of textShown(config).filter((id) => !was.has(id))) {
    await recordAudit({
      workspaceId: ctx.workspace.id,
      actorId: ctx.user.id,
      action: "report.text_shown",
      target: { type: "report", id: report.id },
      metadata: { form_id: formId, question_id: questionId },
    });
  }
  refresh(formId, report.id);
  return { ok: true };
}

const ShareInput = z.object({
  access: z.enum(["link", "password", "emails"]),
  /** Empty keeps the current password. */
  password: z.string().max(PASSWORD_MAX).optional(),
  emails: z.string().max(20_000).optional(),
  /** YYYY-MM-DD, or empty for never. */
  expiresOn: z
    .string()
    .regex(/^(\d{4}-\d{2}-\d{2})?$/)
    .optional(),
});

export async function shareReportAction(
  formId: string,
  reportId: string,
  input: z.input<typeof ShareInput>,
): Promise<{ ok: true } | Fail> {
  const ctx = await access(formId, true);
  if ("error" in ctx) return fail(ctx.error ?? "Something went wrong.");
  const parsed = ShareInput.safeParse(input);
  if (!parsed.success) return fail("Check the sharing settings.");
  const report = await ownReport(ctx.admin, formId, reportId);
  if (!report) return fail("Report not found.");
  const { data: current } = await ctx.admin
    .from("reports")
    .select("password_hash")
    .eq("id", report.id)
    .single();
  const update: {
    access: string;
    password_hash: string | null;
    allowed_emails: string[] | null;
    expires_at: string | null;
    updated_at: string;
  } = {
    access: parsed.data.access,
    password_hash: current?.password_hash ?? null,
    allowed_emails: null,
    expires_at: null,
    updated_at: new Date().toISOString(),
  };
  if (parsed.data.access === "password") {
    const password = parsed.data.password ?? "";
    if (password) {
      if (password.length < PASSWORD_MIN)
        return fail(`Use a password of ${PASSWORD_MIN} to ${PASSWORD_MAX} characters.`);
      update.password_hash = await hashPassword(password);
    } else if (!update.password_hash) {
      return fail("Set a password.");
    }
  } else {
    update.password_hash = null;
  }
  if (parsed.data.access === "emails") {
    const { emails, invalid } = parseEmailList(parsed.data.emails ?? "");
    if (invalid.length)
      return fail(`Not an email address: ${invalid.slice(0, 3).join(", ")}`);
    if (!emails.length) return fail("Add at least one email.");
    if (emails.length > MAX_ALLOWED_EMAILS)
      return fail(`Up to ${MAX_ALLOWED_EMAILS} emails per report.`);
    update.allowed_emails = emails;
  }
  if (parsed.data.expiresOn) {
    const end = new Date(`${parsed.data.expiresOn}T23:59:59Z`);
    if (end.getTime() <= Date.now()) return fail("Pick an end date in the future.");
    update.expires_at = end.toISOString();
  }
  const { error } = await ctx.admin.from("reports").update(update).eq("id", report.id);
  if (error) return fail("Couldn't save the sharing settings. Try again.");
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "report.access_changed",
    target: { type: "report", id: report.id },
    metadata: {
      form_id: formId,
      access: update.access,
      emails: update.allowed_emails?.length ?? 0,
      expires: update.expires_at ? update.expires_at.slice(0, 10) : null,
    },
  });
  refresh(formId, report.id);
  return { ok: true };
}

/** "Turn off link" (and back on). */
export async function setReportLinkAction(
  formId: string,
  reportId: string,
  on: boolean,
): Promise<{ ok: true } | Fail> {
  const ctx = await access(formId, on);
  if ("error" in ctx) return fail(ctx.error ?? "Something went wrong.");
  const report = await ownReport(ctx.admin, formId, reportId);
  if (!report) return fail("Report not found.");
  const { error } = await ctx.admin
    .from("reports")
    .update({
      revoked_at: on ? null : new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", report.id);
  if (error) return fail("Couldn't change the link. Try again.");
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: on ? "report.shared" : "report.link_turned_off",
    target: { type: "report", id: report.id },
    metadata: { form_id: formId },
  });
  refresh(formId, report.id);
  return { ok: true };
}

/** "New link": a new slug; the old link stops working at once. */
export async function newReportLinkAction(
  formId: string,
  reportId: string,
): Promise<{ ok: true } | Fail> {
  const ctx = await access(formId, true);
  if ("error" in ctx) return fail(ctx.error ?? "Something went wrong.");
  const report = await ownReport(ctx.admin, formId, reportId);
  if (!report) return fail("Report not found.");
  const { error } = await ctx.admin
    .from("reports")
    .update({ slug: newReportSlug(), updated_at: new Date().toISOString() })
    .eq("id", report.id);
  if (error) return fail("Couldn't make a new link. Try again.");
  await ctx.admin.from("report_cache").delete().eq("report_id", report.id);
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "report.new_link",
    target: { type: "report", id: report.id },
    metadata: { form_id: formId },
  });
  refresh(formId, report.id);
  return { ok: true };
}

export async function deleteReportAction(
  formId: string,
  reportId: string,
): Promise<{ ok: true } | Fail> {
  const ctx = await access(formId, false);
  if ("error" in ctx) return fail(ctx.error ?? "Something went wrong.");
  const report = await ownReport(ctx.admin, formId, reportId);
  if (!report) return fail("Report not found.");
  const { error } = await ctx.admin.from("reports").delete().eq("id", report.id);
  if (error) return fail("Couldn't delete the report. Try again.");
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "report.deleted",
    target: { type: "report", id: report.id },
    metadata: { form_id: formId, title: report.title },
  });
  refresh(formId);
  return { ok: true };
}
