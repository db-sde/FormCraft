import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { getWorkspacePlan } from "@/domains/billing/entitlements";
import { deleteFormForever } from "@/domains/trash";
import { canAdmin } from "@/domains/workspaces/team";
import { API_ADAPTERS, type SourceFormSummary } from "./adapters";
import { createHttp, ImportStop, type Credentials, type Fetcher } from "./http";
import { createPlannedForm, sealCredentials } from "./jobs";
import { planForm } from "./plan";
import { loadPublicForm, type PageFetcher, type PublicTool } from "./public";
import {
  MAX_FORMS_PER_IMPORT,
  MAX_LISTED_FORMS,
  SYNC_DAYS,
  TOKEN_TTL_MS,
  canUndo,
  importAllowance,
  unreadableMessage,
  type ReviewItem,
} from "./rules";
import { TOOLS, type ImportTool } from "./tools";

/**
 * What the import page's actions do (P3 spec 60), after the caller has
 * signed the member in and checked they may edit the workspace. All
 * writes use the service-role client: members can only read imports.
 */

type Client = SupabaseClient<Database>;

export type ImportResult<T> = { ok: true; value: T } | { ok: false; message: string };

const fail = (message: string) => ({ ok: false as const, message });

/** "Check and list my forms": the token is used for this call only. */
export async function listSourceForms(
  tool: ImportTool,
  credentials: Credentials,
  options: { fetcher?: Fetcher } = {},
): Promise<ImportResult<SourceFormSummary[]>> {
  const adapter = API_ADAPTERS[tool];
  if (!adapter) return fail(`${TOOLS[tool].name} is imported from a public link.`);
  try {
    const http = createHttp(tool, credentials, options);
    const forms = await adapter.listForms(http);
    return { ok: true, value: forms.slice(0, MAX_LISTED_FORMS) };
  } catch (error) {
    if (error instanceof ImportStop) return fail(error.message);
    throw error;
  }
}

export type StartInput = {
  workspaceId: string;
  userId: string;
  tool: ImportTool;
  credentials: Credentials;
  forms: { id: string; name: string }[];
  includeResponses: boolean;
  sync: boolean;
};

/** Queues one import per ticked form; the token is stored encrypted on
 * each (it's wiped when that form's job ends). */
export async function startApiImport(
  admin: Client,
  input: StartInput,
): Promise<ImportResult<{ batchId: string; ids: string[] }>> {
  if (!API_ADAPTERS[input.tool]) return fail("Paste the form's public link instead.");
  const unique = [
    ...new Map(
      input.forms.filter((f) => f.id && f.id.length <= 300).map((f) => [f.id, f]),
    ).values(),
  ];
  if (unique.length === 0) return fail("Tick at least one form to import.");
  if (unique.length > MAX_FORMS_PER_IMPORT) {
    return fail(`Tick up to ${MAX_FORMS_PER_IMPORT} forms at a time.`);
  }
  const { entitlements } = await getWorkspacePlan(admin, input.workspaceId);
  const allowed = importAllowance(entitlements, input.tool);
  if (input.includeResponses && !allowed.responses) {
    return fail("Importing past responses is available on Starter and up.");
  }
  if (input.sync && !allowed.sync) {
    return fail("Bringing in new responses is available on Pro and up.");
  }
  const batchId = crypto.randomUUID();
  const now = Date.now();
  const rows = unique.map((f) => {
    const id = crypto.randomUUID();
    return {
      id,
      batch_id: batchId,
      workspace_id: input.workspaceId,
      tool: input.tool,
      source_form_id: f.id,
      source_name: f.name.slice(0, 300),
      include_responses: input.includeResponses,
      status: "queued",
      phase: "form",
      token_ciphertext: sealCredentials(id, input.credentials),
      token_expires_at: new Date(now + TOKEN_TTL_MS).toISOString(),
      sync_until: input.sync
        ? new Date(now + SYNC_DAYS * 86_400_000).toISOString()
        : null,
      created_by: input.userId,
    };
  });
  const { error } = await admin.from("imports").insert(rows);
  if (error) throw error;
  return { ok: true, value: { batchId, ids: rows.map((r) => r.id) } };
}

/** A Google or Microsoft form from its public link, imported at once. */
export async function importPublicLink(
  admin: Client,
  input: { workspaceId: string; userId: string; tool: PublicTool; url: string },
  fetcher?: PageFetcher,
): Promise<ImportResult<{ importId: string; formId: string }>> {
  let read;
  try {
    read = await loadPublicForm(input.tool, input.url, fetcher);
  } catch (error) {
    if (error instanceof ImportStop) return fail(error.message);
    throw error;
  }
  const plan = planForm(read.loaded, input.tool, read.url, { responses: false });
  // Built right here, in this request. The cron never claims a public
  // link (import_claim skips these tools); the lock is a second guard.
  const { data: row, error } = await admin
    .from("imports")
    .insert({
      workspace_id: input.workspaceId,
      tool: input.tool,
      source_form_id: read.sourceId,
      source_name: plan.title.slice(0, 300),
      status: "running",
      phase: "form",
      created_by: input.userId,
      locked_until: new Date(Date.now() + 10 * 60_000).toISOString(),
    })
    .select("id")
    .single();
  if (error) throw error;
  let formId: string;
  try {
    ({ formId } = await createPlannedForm(admin, row.id, plan, "finished"));
  } catch (cause) {
    await admin
      .from("imports")
      .update({
        status: "failed",
        error: unreadableMessage(input.tool),
        finished_at: new Date().toISOString(),
        locked_until: null,
      })
      .eq("id", row.id);
    throw cause;
  }
  await admin
    .from("imports")
    .update({
      status: "done",
      error: null,
      finished_at: new Date().toISOString(),
      locked_until: null,
    })
    .eq("id", row.id);
  return { ok: true, value: { importId: row.id, formId } };
}

type ImportRow = Database["public"]["Tables"]["imports"]["Row"];

async function ownImport(admin: Client, workspaceId: string, id: string) {
  const { data } = await admin
    .from("imports")
    .select("*")
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  return data as ImportRow | null;
}

/** Paste the token again: a paused (or stopped) import carries on from
 * where its cursor stopped. */
export async function resumeImport(
  admin: Client,
  input: { workspaceId: string; importId: string; credentials: Credentials },
): Promise<ImportResult<{ id: string }>> {
  const row = await ownImport(admin, input.workspaceId, input.importId);
  if (!row) return fail("Import not found.");
  if (row.status !== "paused_limit" && row.status !== "failed") {
    return fail("This import isn't waiting for a token.");
  }
  if (!API_ADAPTERS[row.tool as ImportTool])
    return fail("Import the link again instead.");
  // The plan may have changed since the import started.
  const { entitlements } = await getWorkspacePlan(admin, input.workspaceId);
  const allowed = importAllowance(entitlements, row.tool as ImportTool);
  if (row.include_responses && !allowed.responses) {
    return fail("Importing past responses is available on Starter and up.");
  }
  const keepSyncing = !!row.sync_until && allowed.sync;
  await admin
    .from("imports")
    .update({
      status: "queued",
      error: null,
      ...(keepSyncing ? {} : { sync_until: null }),
      token_ciphertext: sealCredentials(row.id, input.credentials),
      token_expires_at: new Date(Date.now() + TOKEN_TTL_MS).toISOString(),
      token_deleted_at: null,
      locked_until: null,
      finished_at: null,
    })
    .eq("id", row.id);
  return { ok: true, value: { id: row.id } };
}

export const UNDO_MOVED_MESSAGE =
  "This form has moved to another workspace, so the import can't be undone from here. New responses from the other tool have stopped.";

/** "Undo this import": the new form and its responses, for good. Like
 * deleting from Trash for good, it's for whoever ran the import, or an
 * owner or admin; and only while the form is still this workspace's. */
export async function undoImport(
  admin: Client,
  input: { workspaceId: string; importId: string; userId: string; role: string },
): Promise<ImportResult<{ formId: string | null }>> {
  const row = await ownImport(admin, input.workspaceId, input.importId);
  if (!row) return fail("Import not found.");
  if (row.created_by !== input.userId && !canAdmin(input.role)) {
    return fail("Only the person who ran this import, or an admin, can undo it.");
  }
  if (!canUndo(row.created_at, row.status)) {
    return fail(
      row.status === "running" || row.status === "queued"
        ? "Wait for the import to finish, then undo it."
        : "This import can't be undone any more (it's allowed for 7 days).",
    );
  }
  const formId = row.form_id;
  if (formId) {
    const { data: form } = await admin
      .from("forms")
      .select("workspace_id")
      .eq("id", formId)
      .maybeSingle();
    if (form && form.workspace_id !== input.workspaceId) {
      // Moved (P2 move_form keeps the id): not ours to delete. Its sync
      // stops, so this workspace's token stops feeding it.
      await admin
        .from("imports")
        .update({
          sync_until: row.sync_until ? new Date().toISOString() : null,
          token_ciphertext: null,
          token_deleted_at: row.token_ciphertext
            ? new Date().toISOString()
            : row.token_deleted_at,
        })
        .eq("id", row.id);
      return fail(UNDO_MOVED_MESSAGE);
    }
    if (form) await deleteFormForever(admin, formId);
  }
  await admin
    .from("imports")
    .update({
      status: "undone",
      undone_at: new Date().toISOString(),
      token_ciphertext: null,
      token_deleted_at: row.token_ciphertext
        ? new Date().toISOString()
        : row.token_deleted_at,
      sync_until: null,
    })
    .eq("id", row.id);
  return { ok: true, value: { formId } };
}

/** "Stop now": sync ends and the token is deleted. */
export async function stopSync(
  admin: Client,
  input: { workspaceId: string; importId: string },
): Promise<ImportResult<null>> {
  const row = await ownImport(admin, input.workspaceId, input.importId);
  if (!row) return fail("Import not found.");
  if (!row.sync_until) return fail("This import isn't bringing in new responses.");
  await admin
    .from("imports")
    .update({
      sync_until: new Date().toISOString(),
      token_ciphertext: null,
      token_deleted_at: new Date().toISOString(),
    })
    .eq("id", row.id);
  return { ok: true, value: null };
}

/** The columns members may read (never the token). */
export const IMPORT_COLUMNS =
  "id, workspace_id, batch_id, tool, source_form_id, source_name, form_id, include_responses, status, phase, token_expires_at, token_deleted_at, sync_until, last_synced_at, counts, error, created_by, created_at, finished_at, undone_at";

export type ImportView = Omit<
  ImportRow,
  "token_ciphertext" | "cursor" | "locked_until" | "form_version_id"
> & { form_version_id?: string | null };

/** The workspace's imports, newest first (member's client, RLS). */
export async function listImports(supabase: Client, workspaceId: string) {
  const { data, error } = await supabase
    .from("imports")
    .select(IMPORT_COLUMNS)
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false })
    .limit(50);
  if (error) throw error;
  return (data ?? []) as unknown as ImportView[];
}

/** One import and its review items (member's client, RLS). */
export async function loadImport(
  supabase: Client,
  workspaceId: string,
  id: string,
): Promise<{ row: ImportView; items: ReviewItem[]; batch: ImportView[] } | null> {
  const { data: row } = await supabase
    .from("imports")
    .select(IMPORT_COLUMNS)
    .eq("id", id)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!row) return null;
  const view = row as unknown as ImportView;
  const [{ data: items }, { data: batch }] = await Promise.all([
    supabase
      .from("import_items")
      .select("kind, source_ref, result, label, note, question_id")
      .eq("import_id", id)
      .order("id")
      .limit(2000),
    supabase
      .from("imports")
      .select(IMPORT_COLUMNS)
      .eq("batch_id", view.batch_id)
      .order("created_at"),
  ]);
  return {
    row: view,
    items: (items ?? []) as ReviewItem[],
    batch: (batch ?? []) as unknown as ImportView[],
  };
}
