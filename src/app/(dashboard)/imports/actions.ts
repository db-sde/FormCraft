"use server";

import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { canEdit } from "@/domains/workspaces";
import { cannotCreate } from "@/domains/workspaces/status";
import { hitRateLimit } from "@/domains/abuse/shared-rate-limit";
import { recordAudit } from "@/domains/audit/record";
import { reportError } from "@/lib/observability/report";
import { IMPORT_TOOLS, TOOLS, type ImportTool } from "@/domains/importers/tools";
import { IMPORTS_PER_HOUR, MAX_FORMS_PER_IMPORT } from "@/domains/importers/rules";
import {
  importPublicLink,
  listSourceForms,
  resumeImport,
  startApiImport,
  stopSync,
  undoImport,
} from "@/domains/importers/manage";
import type { SourceFormSummary } from "@/domains/importers/adapters";
import { runImports } from "@/domains/importers/jobs";

/**
 * Import from another tool (P3 spec 60). The owner's token comes here
 * over HTTPS and goes no further than the server: it's used for the
 * listing and kept, encrypted, only while the import runs. It's never
 * logged, returned, or stored in the browser.
 */

type Fail = { ok: false; message: string };
const fail = (message: string): Fail => ({ ok: false, message });

const Credentials = z.object({
  tool: z.enum(IMPORT_TOOLS),
  token: z.string().trim().min(1).max(2000),
  subdomain: z
    .string()
    .trim()
    .max(63)
    .optional()
    .transform((v) => v || undefined),
  region: z.enum(["us", "eu"]).optional(),
});

async function editor() {
  const ctx = await getCurrentWorkspace();
  if (!canEdit(ctx.workspace.role)) return null;
  return ctx;
}

function credentialsOf(input: z.infer<typeof Credentials>) {
  return {
    token: input.token,
    ...(input.subdomain ? { subdomain: input.subdomain } : {}),
    ...(input.region ? { region: input.region } : {}),
  };
}

/** Runs the new imports' first steps after the reply; the cron carries on. */
function kick(ids: string[]) {
  after(async () => {
    try {
      await runImports(createAdminClient(), { ids, budgetMs: 50_000 });
    } catch (error) {
      reportError(error, { operation: "imports.kick" });
    }
  });
}

/** "Check and list my forms". */
export async function listSourceFormsAction(
  raw: unknown,
): Promise<{ ok: true; forms: SourceFormSummary[] } | Fail> {
  const parsed = Credentials.safeParse(raw);
  if (!parsed.success) return fail("Paste your token first.");
  const ctx = await editor();
  if (!ctx) return fail("You have view-only access to this workspace.");
  const admin = createAdminClient();
  const limit = await hitRateLimit(
    admin,
    `import-list:${ctx.workspace.id}`,
    30,
    3_600_000,
  );
  if (!limit.allowed)
    return fail("That's a lot of checks for one hour. Try again later.");
  try {
    const result = await listSourceForms(parsed.data.tool, credentialsOf(parsed.data));
    return result.ok ? { ok: true, forms: result.value } : result;
  } catch (error) {
    reportError(error, { operation: "imports.list", workspaceId: ctx.workspace.id });
    return fail(`${TOOLS[parsed.data.tool].name} couldn't be reached. Try again.`);
  }
}

const StartInput = Credentials.extend({
  forms: z
    .array(z.object({ id: z.string().min(1).max(300), name: z.string().max(300) }))
    .min(1)
    .max(MAX_FORMS_PER_IMPORT),
  includeResponses: z.boolean(),
  sync: z.boolean(),
});

/** "Import 3 forms". */
export async function startImportAction(
  raw: unknown,
): Promise<{ ok: true; batchId: string; firstId: string } | Fail> {
  const parsed = StartInput.safeParse(raw);
  if (!parsed.success) {
    return fail(`Tick between 1 and ${MAX_FORMS_PER_IMPORT} forms to import.`);
  }
  const ctx = await editor();
  if (!ctx) return fail("You have view-only access to this workspace.");
  const blocked = cannotCreate(ctx.workspace);
  if (blocked) return fail(blocked);
  const admin = createAdminClient();
  const limit = await hitRateLimit(
    admin,
    `imports:${ctx.workspace.id}`,
    IMPORTS_PER_HOUR,
    3_600_000,
  );
  if (!limit.allowed) {
    return fail(`Up to ${IMPORTS_PER_HOUR} imports an hour. Try again later.`);
  }
  const result = await startApiImport(admin, {
    workspaceId: ctx.workspace.id,
    userId: ctx.user.id,
    tool: parsed.data.tool,
    credentials: credentialsOf(parsed.data),
    forms: parsed.data.forms,
    includeResponses: parsed.data.includeResponses,
    sync: parsed.data.sync,
  });
  if (!result.ok) return result;
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "import.started",
    target: { type: "import", id: result.value.batchId },
    metadata: {
      tool: parsed.data.tool,
      forms: result.value.ids.length,
      responses: parsed.data.includeResponses,
      sync: parsed.data.sync,
    },
  });
  kick(result.value.ids);
  revalidatePath("/imports");
  return { ok: true, batchId: result.value.batchId, firstId: result.value.ids[0] };
}

const LinkInput = z.object({
  tool: z.enum(["google_forms", "microsoft_forms"]),
  url: z.string().trim().min(1).max(2000),
});

/** A Google or Microsoft form from its public link. */
export async function importLinkAction(
  raw: unknown,
): Promise<{ ok: true; importId: string; formId: string } | Fail> {
  const parsed = LinkInput.safeParse(raw);
  if (!parsed.success) return fail("Paste the form's public link.");
  const ctx = await editor();
  if (!ctx) return fail("You have view-only access to this workspace.");
  const blocked = cannotCreate(ctx.workspace);
  if (blocked) return fail(blocked);
  const admin = createAdminClient();
  const limit = await hitRateLimit(
    admin,
    `imports:${ctx.workspace.id}`,
    IMPORTS_PER_HOUR,
    3_600_000,
  );
  if (!limit.allowed) {
    return fail(`Up to ${IMPORTS_PER_HOUR} imports an hour. Try again later.`);
  }
  try {
    const result = await importPublicLink(admin, {
      workspaceId: ctx.workspace.id,
      userId: ctx.user.id,
      tool: parsed.data.tool,
      url: parsed.data.url,
    });
    if (!result.ok) return result;
    await recordAudit({
      workspaceId: ctx.workspace.id,
      actorId: ctx.user.id,
      action: "import.started",
      target: { type: "import", id: result.value.importId },
      metadata: { tool: parsed.data.tool, forms: 1, responses: false, sync: false },
    });
    revalidatePath("/imports");
    return { ok: true, ...result.value };
  } catch (error) {
    reportError(error, { operation: "imports.link", workspaceId: ctx.workspace.id });
    return fail("That form couldn't be imported. Try again.");
  }
}

const uuid = z.string().uuid();

export async function resumeImportAction(
  importId: string,
  raw: unknown,
): Promise<{ ok: true } | Fail> {
  const parsed = Credentials.safeParse(raw);
  if (!uuid.safeParse(importId).success || !parsed.success) {
    return fail("Paste your token again.");
  }
  const ctx = await editor();
  if (!ctx) return fail("You have view-only access to this workspace.");
  const admin = createAdminClient();
  const result = await resumeImport(admin, {
    workspaceId: ctx.workspace.id,
    importId,
    credentials: credentialsOf(parsed.data),
  });
  if (!result.ok) return result;
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "import.resumed",
    target: { type: "import", id: importId },
    metadata: { tool: parsed.data.tool as ImportTool },
  });
  kick([importId]);
  revalidatePath(`/imports/${importId}`);
  return { ok: true };
}

export async function undoImportAction(importId: string): Promise<{ ok: true } | Fail> {
  if (!uuid.safeParse(importId).success) return fail("Import not found.");
  const ctx = await editor();
  if (!ctx) return fail("You have view-only access to this workspace.");
  const admin = createAdminClient();
  const result = await undoImport(admin, {
    workspaceId: ctx.workspace.id,
    importId,
    userId: ctx.user.id,
    role: ctx.workspace.role,
  });
  if (!result.ok) return result;
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "import.undone",
    target: { type: "import", id: importId },
    metadata: { formId: result.value.formId },
  });
  revalidatePath("/imports");
  revalidatePath("/dashboard");
  return { ok: true };
}

export async function stopSyncAction(importId: string): Promise<{ ok: true } | Fail> {
  if (!uuid.safeParse(importId).success) return fail("Import not found.");
  const ctx = await editor();
  if (!ctx) return fail("You have view-only access to this workspace.");
  const admin = createAdminClient();
  const result = await stopSync(admin, { workspaceId: ctx.workspace.id, importId });
  if (!result.ok) return result;
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "import.sync_stopped",
    target: { type: "import", id: importId },
  });
  revalidatePath(`/imports/${importId}`);
  return { ok: true };
}
