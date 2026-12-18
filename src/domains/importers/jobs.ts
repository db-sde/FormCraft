import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { customAlphabet } from "nanoid";
import type { Database, Json } from "@/lib/supabase/database.types";
import { decryptJson, encryptJson, type EncryptedPayload } from "@/lib/crypto/encryption";
import { slugify } from "@/domains/workspaces";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { reportError } from "@/lib/observability/report";
import { mapResponse, type MappedResponse } from "./answers";
import { API_ADAPTERS } from "./adapters";
import type { LoadedForm, PageCursor } from "./adapters/types";
import {
  createHttp,
  ImportStop,
  ImportYield,
  type Credentials,
  type Fetcher,
} from "./http";
import { planForm, type FormPlan } from "./plan";
import { RESPONSE_BATCH, STEP_BUDGET_MS, type ImportCounts } from "./rules";
import type { ImportTool } from "./tools";

/**
 * The import job (P3 spec 60). A step runs for at most 250 seconds and
 * saves where it stopped (`cursor`), so a crash or a timeout resumes on
 * the next run. The form's structure is built in one transaction;
 * responses go in batches of 500, made safe to re-run by their source
 * id. The token is decrypted only inside a step and wiped as soon as
 * the job ends, fails or pauses (unless sync keeps it).
 */

type Client = SupabaseClient<Database>;
type ImportRow = Database["public"]["Tables"]["imports"]["Row"];

const slugSuffix = customAlphabet("abcdefghijklmnopqrstuvwxyz0123456789", 6);

export const tokenContext = (importId: string) => `import:${importId}`;

export function sealCredentials(importId: string, credentials: Credentials): Json {
  return encryptJson(
    {
      token: credentials.token,
      ...(credentials.subdomain ? { subdomain: credentials.subdomain } : {}),
      ...(credentials.region ? { region: credentials.region } : {}),
    },
    tokenContext(importId),
  ) as unknown as Json;
}

function openCredentials(
  row: Pick<ImportRow, "id" | "token_ciphertext">,
): Credentials | null {
  if (!row.token_ciphertext) return null;
  try {
    return decryptJson<Credentials>(
      row.token_ciphertext as unknown as EncryptedPayload,
      tokenContext(row.id),
    );
  } catch {
    return null;
  }
}

/** What the job keeps between steps (no secrets). */
export type JobCursor = {
  page: PageCursor | null;
  lookup: Record<string, string>;
  questionIds: Record<string, string>;
  hiddenNames: Record<string, string>;
  /** Sync: responses submitted after this instant. */
  syncSince?: string | null;
};

export type RunOptions = {
  fetcher?: Fetcher;
  sleep?: (ms: number) => Promise<void>;
  /** Stop starting new work after this time (ms since epoch). */
  deadline?: number;
  /** Responses an import may bring in (the plan's cap); null: no cap. */
  cap?: number | null;
};

/** Writes a planned form in one transaction (a slug clash tries again). */
export async function createPlannedForm(
  admin: Client,
  importId: string,
  plan: FormPlan,
  nextPhase: "responses" | "finished",
  lookup: Record<string, string> = {},
): Promise<{ formId: string; versionId: string | null }> {
  const cursor: JobCursor = {
    page: null,
    lookup,
    questionIds: plan.questionIds,
    hiddenNames: plan.hiddenNames,
    syncSince: new Date().toISOString(),
  };
  const base = slugify(plan.title).slice(0, 48) || "form";
  for (let attempt = 0; attempt < 5; attempt++) {
    const { data, error } = await admin.rpc("import_create_form", {
      p_import_id: importId,
      p_title: plan.title,
      p_slug: `${base}-${slugSuffix()}`,
      p_draft: plan.draft as unknown as Json,
      p_compiled: (plan.compiled ?? null) as Json,
      p_report: plan.report as unknown as Json,
      p_items: plan.items as unknown as Json,
      p_counts: plan.counts as unknown as Json,
      p_next_phase: nextPhase,
      p_cursor: cursor as unknown as Json,
    });
    if (error) {
      if (error.code === "23505") continue;
      throw error;
    }
    const row = data?.[0];
    if (!row?.form_id) throw new Error("import_create_form returned no form");
    return { formId: row.form_id, versionId: row.form_version_id };
  }
  throw new Error("couldn't find a free slug for the imported form");
}

async function release(admin: Client, id: string, patch: Partial<ImportRow>) {
  await admin
    .from("imports")
    .update({ ...patch, locked_until: null } as never)
    .eq("id", id);
}

/** A 429 asked for a longer wait than the step had left: the import is
 * held (not failed) until then, and picked up again from its cursor. */
async function holdUntil(admin: Client, id: string, until: number) {
  await admin
    .from("imports")
    .update({ locked_until: new Date(until).toISOString() })
    .eq("id", id);
}

/** Where the form an import made now lives (it may have been moved to
 * another workspace, P2 move_form), or null when it's gone. */
async function formWorkspace(admin: Client, formId: string): Promise<string | null> {
  const { data } = await admin
    .from("forms")
    .select("workspace_id")
    .eq("id", formId)
    .maybeSingle();
  return data?.workspace_id ?? null;
}

/** Ends "keep bringing in new responses" for good: the token goes. */
async function endSync(admin: Client, id: string, error: string | null) {
  const now = new Date().toISOString();
  await release(admin, id, {
    sync_until: now,
    token_ciphertext: null,
    token_deleted_at: now,
    ...(error ? { error } : {}),
  });
}

export const SYNC_MOVED_MESSAGE =
  "The form moved to another workspace, so new responses stopped coming in.";
export const SYNC_PLAN_MESSAGE =
  "New responses stopped coming in: bringing them in is available on Pro and up.";

/** Ends an import with a stop reason; the token goes with it. */
async function stop(admin: Client, row: ImportRow, error: ImportStop) {
  const paused = error.reason === "daily_limit";
  await release(admin, row.id, {
    status: paused ? "paused_limit" : "failed",
    error: error.message.slice(0, 1000),
    token_ciphertext: null,
    token_deleted_at: new Date().toISOString(),
    ...(paused ? {} : { sync_until: null, finished_at: new Date().toISOString() }),
  });
}

async function snapshotSchema(admin: Client, row: ImportRow, live: boolean) {
  if (live) {
    const { data } = await admin
      .from("form_versions")
      .select("schema")
      .eq("form_id", row.form_id!)
      .eq("status", "published")
      .maybeSingle();
    if (data) return data.schema as unknown as FormSchemaV1;
  }
  const { data } = await admin
    .from("form_versions")
    .select("schema")
    .eq("id", row.form_version_id!)
    .single();
  return data!.schema as unknown as FormSchemaV1;
}

/** Writes mapped rows in batches; returns the rows actually new. */
async function writeRows(
  admin: Client,
  importId: string,
  rows: MappedResponse[],
  past: boolean,
): Promise<{ source_response_id: string; response_id: string }[]> {
  const written: { source_response_id: string; response_id: string }[] = [];
  for (let i = 0; i < rows.length; i += RESPONSE_BATCH) {
    const { data, error } = await admin.rpc("import_write_responses", {
      p_import_id: importId,
      p_rows: rows.slice(i, i + RESPONSE_BATCH) as unknown as Json,
      p_past: past,
    });
    if (error) throw error;
    written.push(...(data ?? []));
  }
  return written;
}

/** One step of one import. Returns its status afterwards. */
export async function runImportStep(
  admin: Client,
  importId: string,
  options: RunOptions = {},
): Promise<ImportRow["status"]> {
  const { data: row } = await admin
    .from("imports")
    .select("*")
    .eq("id", importId)
    .single();
  if (!row || row.status !== "running") return row?.status ?? "failed";
  const deadline = Math.min(options.deadline ?? Infinity, Date.now() + STEP_BUDGET_MS);
  const adapter = API_ADAPTERS[row.tool as ImportTool];
  const credentials = openCredentials(row);
  if (!adapter || !credentials) {
    await stop(
      admin,
      row,
      new ImportStop(
        "failed",
        "The token for this import was deleted before it finished. Paste it again to continue.",
      ),
    );
    return "failed";
  }
  try {
    const http = createHttp(row.tool as ImportTool, credentials, {
      ...options,
      deadline,
    });

    if (row.phase === "form" || !row.form_id) {
      const loaded: LoadedForm = await adapter.loadForm(http, row.source_form_id);
      const responses = row.include_responses && !loaded.encrypted;
      const plan = planForm(
        loaded,
        row.tool as ImportTool,
        `${row.tool}:${row.source_form_id}`,
        {
          responses: responses || row.sync_until !== null,
        },
      );
      await createPlannedForm(
        admin,
        row.id,
        plan,
        responses ? "responses" : "finished",
        loaded.lookup,
      );
      if (!responses) return finish(admin, row.id, plan.counts);
    }

    const { data: fresh } = await admin
      .from("imports")
      .select("*")
      .eq("id", row.id)
      .single();
    if (!fresh) return "failed";
    let cursor = fresh.cursor as unknown as JobCursor;
    let counts = fresh.counts as ImportCounts;
    if (fresh.phase !== "responses") return finish(admin, row.id, counts);
    if ((await formWorkspace(admin, fresh.form_id!)) !== fresh.workspace_id) {
      throw new ImportStop(
        "failed",
        "The form moved to another workspace, so its past responses stopped coming in.",
      );
    }

    const schema = await snapshotSchema(admin, fresh, false);
    const cap = options.cap === undefined ? null : options.cap;
    for (;;) {
      if (Date.now() > deadline) {
        await release(admin, row.id, {});
        return "running";
      }
      const page = await adapter.responses(
        http,
        fresh.source_form_id,
        cursor.page,
        cursor.lookup,
      );
      let rows = page.rows.filter((r) => r.id && r.submittedAt);
      let capped = false;
      if (cap !== null && (counts.responses ?? 0) + rows.length > cap) {
        const room = Math.max(0, cap - (counts.responses ?? 0));
        counts.overCap = (counts.overCap ?? 0) + rows.length - room;
        rows = rows.slice(0, room);
        capped = true;
      }
      let files = 0;
      let extras = 0;
      const mapped = rows.map((r) => {
        const m = mapResponse(schema, cursor.questionIds, cursor.hiddenNames, r);
        files += m.files;
        extras += m.extras;
        return m.row;
      });
      const written = await writeRows(admin, row.id, mapped, true);
      counts = {
        ...counts,
        responses: (counts.responses ?? 0) + written.length,
        files: (counts.files ?? 0) + files,
        extras: (counts.extras ?? 0) + extras,
      };
      cursor = { ...cursor, page: page.next };
      await admin
        .from("imports")
        .update({ cursor: cursor as unknown as Json, counts: counts as unknown as Json })
        .eq("id", row.id);
      if (!page.next || capped) return finish(admin, row.id, counts);
    }
  } catch (error) {
    if (error instanceof ImportYield) {
      await holdUntil(admin, row.id, error.until);
      return "running";
    }
    if (error instanceof ImportStop) {
      await stop(admin, row, error);
      return error.reason === "daily_limit" ? "paused_limit" : "failed";
    }
    reportError(error, { operation: "imports.step", workspaceId: row.workspace_id });
    await stop(
      admin,
      row,
      new ImportStop(
        "failed",
        "Something went wrong while importing. Try again; already imported responses are kept.",
      ),
    );
    return "failed";
  }
}

/** Ends an import: the review's response lines, and the token wiped
 * unless sync keeps it. */
async function finish(admin: Client, id: string, counts: ImportCounts) {
  const { data: row } = await admin
    .from("imports")
    .select("workspace_id, sync_until, tool, include_responses")
    .eq("id", id)
    .single();
  const lines: {
    kind: "response";
    source_ref: string;
    result: "changed" | "skipped";
    label: string;
    note: string;
  }[] = [];
  if ((counts.files ?? 0) > 0) {
    lines.push({
      kind: "response",
      source_ref: "files",
      result: "changed",
      label: `${counts.files!.toLocaleString("en")} file-upload answers`,
      note: "Imported as the original link text, not the file. The links may need a sign-in to the other tool.",
    });
  }
  if ((counts.extras ?? 0) > 0) {
    lines.push({
      kind: "response",
      source_ref: "extras",
      result: "changed",
      label: `${counts.extras!.toLocaleString("en")} responses with answers that didn't map`,
      note: "Those answers are kept as text in the “imported_extras” hidden field.",
    });
  }
  if ((counts.overCap ?? 0) > 0) {
    lines.push({
      kind: "response",
      source_ref: "over_cap",
      result: "skipped",
      label: `${counts.overCap!.toLocaleString("en")} responses`,
      note: "Over your plan's limit for one import, so they stayed in the other tool.",
    });
  }
  if (row && lines.length > 0) {
    await admin
      .from("import_items")
      .delete()
      .eq("import_id", id)
      .in("source_ref", ["files", "extras", "over_cap"]);
    await admin
      .from("import_items")
      .insert(
        lines.map((l) => ({ ...l, import_id: id, workspace_id: row.workspace_id })),
      );
  }
  const syncing = !!row?.sync_until && Date.parse(row.sync_until) > Date.now();
  await release(admin, id, {
    status: "done",
    phase: "finished",
    counts: counts as unknown as Json,
    finished_at: new Date().toISOString(),
    error: null,
    ...(syncing
      ? {}
      : { token_ciphertext: null, token_deleted_at: new Date().toISOString() }),
  });
  return "done" as const;
}

/** One sync pass: new responses since the last one, written as normal
 * responses (they count, notify and reach integrations). */
export async function runSyncStep(
  admin: Client,
  importId: string,
  options: RunOptions & {
    effects?: (responseId: string, formId: string, endingId: string) => Promise<void>;
  } = {},
): Promise<number> {
  const { data: row } = await admin
    .from("imports")
    .select("*")
    .eq("id", importId)
    .single();
  if (!row || row.status !== "done" || !row.form_id || !row.sync_until) return 0;
  if (Date.parse(row.sync_until) <= Date.now()) {
    await release(admin, row.id, {
      token_ciphertext: null,
      token_deleted_at: new Date().toISOString(),
    });
    return 0;
  }
  // The form may have moved to another workspace since: this
  // workspace's token must not keep feeding it.
  if ((await formWorkspace(admin, row.form_id)) !== row.workspace_id) {
    await endSync(admin, row.id, SYNC_MOVED_MESSAGE);
    return 0;
  }
  // Sync is Pro and up: a workspace that moved down stops here.
  const { getWorkspacePlan } = await import("@/domains/billing/entitlements");
  const { entitlements } = await getWorkspacePlan(admin, row.workspace_id);
  if (!entitlements.import_sync) {
    await endSync(admin, row.id, SYNC_PLAN_MESSAGE);
    return 0;
  }
  const adapter = API_ADAPTERS[row.tool as ImportTool];
  const credentials = openCredentials(row);
  if (!adapter || !credentials) return 0;
  const deadline = Math.min(options.deadline ?? Infinity, Date.now() + STEP_BUDGET_MS);
  const cursor = row.cursor as unknown as JobCursor;
  const started = new Date().toISOString();
  let added = 0;
  try {
    const http = createHttp(row.tool as ImportTool, credentials, {
      ...options,
      deadline,
    });
    const schema = await snapshotSchema(admin, row, true);
    const since = cursor.syncSince ?? row.finished_at ?? row.created_at;
    let page: PageCursor | null = null;
    for (let pages = 0; pages < 50; pages++) {
      if (Date.now() > deadline) break;
      const result = await adapter.responses(
        http,
        row.source_form_id,
        page,
        cursor.lookup,
        since,
      );
      const mapped = result.rows
        .filter((r) => r.id && r.submittedAt)
        .map((r) => mapResponse(schema, cursor.questionIds, cursor.hiddenNames, r).row);
      const written = await writeRows(admin, row.id, mapped, false);
      added += written.length;
      const ending = mapped[0]?.ending_id ?? "ending_1";
      for (const w of written) {
        await (options.effects ?? defaultEffects(admin))(
          w.response_id,
          row.form_id,
          ending,
        ).catch((error) =>
          reportError(error, {
            operation: "imports.sync_effects",
            workspaceId: row.workspace_id,
          }),
        );
      }
      if (!result.next) break;
      page = result.next;
    }
    const counts = row.counts as ImportCounts & { synced?: number };
    await release(admin, row.id, {
      last_synced_at: new Date().toISOString(),
      // A little overlap: the source id keeps it from duplicating.
      cursor: {
        ...cursor,
        syncSince: new Date(Date.parse(started) - 5 * 60_000).toISOString(),
      } as unknown as Json,
      counts: { ...counts, synced: (counts.synced ?? 0) + added } as unknown as Json,
      error: null,
    });
  } catch (error) {
    if (error instanceof ImportYield) {
      // Asked to wait: what came in so far stays; the next pass after
      // the wait goes over the same window again (no duplicates).
      await holdUntil(admin, row.id, error.until);
      return added;
    }
    const message =
      error instanceof ImportStop
        ? error.message
        : "The last check for new responses failed; we'll try again.";
    if (!(error instanceof ImportStop))
      reportError(error, { operation: "imports.sync", workspaceId: row.workspace_id });
    const fatal = error instanceof ImportStop && error.reason === "auth";
    await release(admin, row.id, {
      last_synced_at: new Date().toISOString(),
      error: message.slice(0, 1000),
      ...(fatal
        ? {
            sync_until: new Date().toISOString(),
            token_ciphertext: null,
            token_deleted_at: new Date().toISOString(),
          }
        : {}),
    });
  }
  return added;
}

function defaultEffects(admin: Client) {
  return async (responseId: string, formId: string, endingId: string) => {
    const { runSubmitEffects } = await import("@/domains/responses/submit-effects");
    await runSubmitEffects(admin, { responseId, formId, endingId, test: false });
  };
}

/** The plan's cap on responses per import, for a workspace. */
async function capFor(admin: Client, workspaceId: string): Promise<number | null> {
  const { getWorkspacePlan } = await import("@/domains/billing/entitlements");
  const plan = await getWorkspacePlan(admin, workspaceId);
  return plan.entitlements.import_responses_per_import;
}

/** The cron's run: due steps, then due syncs, then expired tokens. */
export async function runImports(
  admin: Client,
  options: RunOptions & { ids?: string[]; limit?: number; budgetMs?: number } = {},
): Promise<{ steps: number; synced: number; wiped: number }> {
  const deadline = Date.now() + (options.budgetMs ?? STEP_BUDGET_MS);
  const { data: wiped } = await admin.rpc("import_wipe_expired_tokens");
  let steps = 0;
  const targets = options.ids ?? [null];
  for (const target of targets) {
    const { data: claimed } = await admin.rpc("import_claim", {
      p_id: target as string,
      p_limit: options.limit ?? 4,
      p_sync: false,
    });
    for (const id of (claimed ?? []) as unknown as string[]) {
      if (Date.now() > deadline) {
        await release(admin, id, {});
        continue;
      }
      const { data: row } = await admin
        .from("imports")
        .select("workspace_id")
        .eq("id", id)
        .single();
      const cap =
        options.cap !== undefined
          ? options.cap
          : row
            ? await capFor(admin, row.workspace_id)
            : 0;
      await runImportStep(admin, id, { ...options, deadline, cap });
      steps += 1;
    }
  }
  let synced = 0;
  if (!options.ids) {
    const { data: due } = await admin.rpc("import_claim", {
      p_id: null as unknown as string,
      p_limit: 10,
      p_sync: true,
    });
    for (const id of (due ?? []) as unknown as string[]) {
      if (Date.now() > deadline) {
        await release(admin, id, {});
        continue;
      }
      synced += await runSyncStep(admin, id, { ...options, deadline });
    }
  }
  return { steps, synced, wiped: (wiped as number | null) ?? 0 };
}
