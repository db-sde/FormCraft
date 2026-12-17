"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { canEdit } from "@/domains/workspaces";
import { recordAudit } from "@/domains/audit/record";
import { getConnection } from "@/domains/connectors/framework";
import "@/domains/connectors/registry";
import {
  readHeaders,
  sheetTabs,
  SourceError,
  spreadsheetIdFrom,
} from "@/domains/sources/read";
import { getPublishedSchema } from "@/domains/forms/queries";
import {
  addToList,
  contactsFromResponses,
  contactsFromSheet,
  ContactsError,
  createList,
  editContact,
  questionChoices,
  ResponsesSource,
  SheetSource,
  syncList,
} from "@/domains/surveys/contacts";
import { sendingContext } from "@/domains/surveys/sends";
import { importReport } from "@/domains/surveys/model";

/**
 * Contacts and lists (P3 spec 40): what the Contacts page calls besides
 * /api/contacts/import. Members read; editors change; Starter and up.
 */

type Fail = { ok: false; message: string };
const fail = (message: string): Fail => ({ ok: false, message });
const uuid = z.string().uuid();
const PLAN = "Email surveys and contact lists are on Starter and up.";

async function editor() {
  const ctx = await getCurrentWorkspace();
  if (!canEdit(ctx.workspace.role)) return null;
  const admin = createAdminClient();
  const sending = await sendingContext(admin, ctx.workspace.id);
  return { ...ctx, admin, sending };
}

const readFailed = (error: unknown) =>
  error instanceof SourceError || error instanceof ContactsError
    ? error.message
    : "Something went wrong. Try again.";

/** The forms and questions a list from past responses can read. */
export async function responseSourcesAction(): Promise<
  | {
      ok: true;
      forms: {
        id: string;
        title: string;
        email: { id: string; label: string }[];
        name: { id: string; label: string }[];
        consent: { id: string; label: string }[];
      }[];
    }
  | Fail
> {
  const ctx = await editor();
  if (!ctx) return fail("Only editors can change contacts.");
  const { data: forms } = await ctx.admin
    .from("forms")
    .select("id, title")
    .eq("workspace_id", ctx.workspace.id)
    .is("deleted_at", null)
    .order("updated_at", { ascending: false })
    .limit(100);
  const out = [];
  for (const f of forms ?? []) {
    const schema = await getPublishedSchema(ctx.admin, f.id).catch(() => null);
    if (!schema) continue;
    const choices = questionChoices(schema.questions);
    if (choices.email.length) out.push({ id: f.id, title: f.title, ...choices });
  }
  return { ok: true, forms: out };
}

export async function createResponsesListAction(input: {
  name: string;
  source: unknown;
}): Promise<{ ok: true; id: string; report: string } | Fail> {
  const ctx = await editor();
  if (!ctx) return fail("Only editors can change contacts.");
  if (!ctx.sending.entitled) return fail(PLAN);
  const name = z.string().trim().min(1).max(80).safeParse(input.name);
  if (!name.success) return fail("Name the list.");
  const source = ResponsesSource.safeParse(input.source);
  if (!source.success) return fail("Pick a form and its email question.");
  try {
    const rows = await contactsFromResponses(ctx.admin, ctx.workspace.id, source.data);
    if (ctx.sending.maxPerList !== null && rows.length > ctx.sending.maxPerList)
      return fail(
        `That's ${rows.length.toLocaleString("en-US")} people, more than the ${ctx.sending.maxPerList.toLocaleString("en-US")} a list can have on your plan.`,
      );
    const id = await createList(ctx.admin, {
      workspaceId: ctx.workspace.id,
      userId: ctx.user.id,
      name: name.data,
      source: "responses",
      sourceRef: source.data,
      maxLists: ctx.sending.maxLists,
    });
    const r = await addToList(
      ctx.admin,
      ctx.workspace.id,
      id,
      rows,
      ctx.sending.maxPerList,
    );
    await recordAudit({
      workspaceId: ctx.workspace.id,
      actorId: ctx.user.id,
      action: "contacts.imported",
      target: { type: "contact_list", id: id },
      metadata: { source: "responses", added: r.added },
    });
    revalidatePath("/contacts");
    return { ok: true, id, report: importReport(r.added, [], r.already) };
  } catch (error) {
    return fail(readFailed(error));
  }
}

export async function sheetSetupAction(): Promise<
  { ok: true; connections: { id: string; label: string; ok: boolean }[] } | Fail
> {
  const ctx = await editor();
  if (!ctx) return fail("Only editors can change contacts.");
  const { data } = await ctx.admin
    .from("connector_connections")
    .select("id, label, status")
    .eq("workspace_id", ctx.workspace.id)
    .is("user_id", null)
    .eq("provider", "google_sheets");
  return {
    ok: true,
    connections: (data ?? []).map((c) => ({
      id: c.id,
      label: c.label ?? "Google account",
      ok: c.status === "ok",
    })),
  };
}

async function sheetAccess(connectionId: string) {
  const ctx = await editor();
  if (!ctx) return { error: "Only editors can change contacts." } as const;
  if (!ctx.sending.entitled) return { error: PLAN } as const;
  if (!uuid.safeParse(connectionId).success)
    return { error: "Connect Google Sheets first." } as const;
  const c = await getConnection(ctx.admin, connectionId);
  if (
    !c ||
    c.workspaceId !== ctx.workspace.id ||
    c.userId ||
    c.provider !== "google_sheets"
  )
    return { error: "Connect Google Sheets first." } as const;
  return ctx;
}

export async function sheetTabsAction(
  connectionId: string,
  link: string,
): Promise<{ ok: true; spreadsheetId: string; tabs: string[] } | Fail> {
  const ctx = await sheetAccess(connectionId);
  if ("error" in ctx) return fail(ctx.error ?? "Not allowed.");
  const spreadsheetId = spreadsheetIdFrom(link);
  if (!spreadsheetId) return fail("Paste a Google Sheets link.");
  try {
    const tabs = await sheetTabs(ctx.admin, connectionId, spreadsheetId);
    return { ok: true, spreadsheetId, tabs: tabs.map((t) => t.title) };
  } catch (error) {
    return fail(readFailed(error));
  }
}

export async function sheetHeadersAction(
  connectionId: string,
  spreadsheetId: string,
  tab: string,
): Promise<{ ok: true; headers: string[] } | Fail> {
  const ctx = await sheetAccess(connectionId);
  if ("error" in ctx) return fail(ctx.error ?? "Not allowed.");
  try {
    const headers = await readHeaders(ctx.admin, {
      provider: "google_sheets",
      connection_id: connectionId,
      locator: { spreadsheetId, sheetTitle: tab },
    });
    return { ok: true, headers };
  } catch (error) {
    return fail(readFailed(error));
  }
}

export async function createSheetListAction(input: {
  name: string;
  source: unknown;
}): Promise<{ ok: true; id: string; report: string } | Fail> {
  const source = SheetSource.safeParse(input.source);
  if (!source.success) return fail("Pick the Sheet's email column.");
  const ctx = await sheetAccess(source.data.connectionId);
  if ("error" in ctx) return fail(ctx.error ?? "Not allowed.");
  const name = z.string().trim().min(1).max(80).safeParse(input.name);
  if (!name.success) return fail("Name the list.");
  try {
    const rows = await contactsFromSheet(ctx.admin, source.data);
    if (ctx.sending.maxPerList !== null && rows.length > ctx.sending.maxPerList)
      return fail(
        `The Sheet has ${rows.length.toLocaleString("en-US")} people, more than the ${ctx.sending.maxPerList.toLocaleString("en-US")} a list can have on your plan.`,
      );
    const id = await createList(ctx.admin, {
      workspaceId: ctx.workspace.id,
      userId: ctx.user.id,
      name: name.data,
      source: "sheet",
      sourceRef: source.data,
      fieldNames: source.data.fields,
      maxLists: ctx.sending.maxLists,
    });
    const r = await addToList(
      ctx.admin,
      ctx.workspace.id,
      id,
      rows,
      ctx.sending.maxPerList,
    );
    await recordAudit({
      workspaceId: ctx.workspace.id,
      actorId: ctx.user.id,
      action: "contacts.imported",
      target: { type: "contact_list", id: id },
      metadata: { source: "sheet", added: r.added },
    });
    revalidatePath("/contacts");
    return { ok: true, id, report: importReport(r.added, [], r.already) };
  } catch (error) {
    return fail(readFailed(error));
  }
}

export async function syncListAction(
  listId: string,
): Promise<{ ok: true; message: string } | Fail> {
  const ctx = await editor();
  if (!ctx) return fail("Only editors can change contacts.");
  if (!uuid.safeParse(listId).success) return fail("List not found.");
  const { data: list } = await ctx.admin
    .from("contact_lists")
    .select("id, workspace_id, source, source_ref")
    .eq("id", listId)
    .eq("workspace_id", ctx.workspace.id)
    .maybeSingle();
  if (!list) return fail("List not found.");
  const r = await syncList(ctx.admin, list, { maxPerList: ctx.sending.maxPerList });
  revalidatePath("/contacts");
  return r.ok
    ? {
        ok: true,
        message: `${r.added.toLocaleString("en-US")} added, ${r.removed.toLocaleString("en-US")} left the list.`,
      }
    : fail(r.message);
}

export async function renameListAction(
  listId: string,
  name: string,
): Promise<{ ok: true } | Fail> {
  const ctx = await editor();
  if (!ctx) return fail("Only editors can change contacts.");
  const n = z.string().trim().min(1).max(80).safeParse(name);
  if (!n.success || !uuid.safeParse(listId).success) return fail("Name the list.");
  await ctx.admin
    .from("contact_lists")
    .update({ name: n.data })
    .eq("id", listId)
    .eq("workspace_id", ctx.workspace.id);
  revalidatePath("/contacts");
  return { ok: true };
}

export async function deleteListAction(listId: string): Promise<{ ok: true } | Fail> {
  const ctx = await editor();
  if (!ctx) return fail("Only editors can change contacts.");
  if (!uuid.safeParse(listId).success) return fail("List not found.");
  const { count } = await ctx.admin
    .from("survey_sends")
    .select("id", { count: "exact", head: true })
    .eq("list_id", listId);
  if (count)
    return fail(
      `This list was used by ${count === 1 ? "a send" : `${count} sends`}, so it stays for their records. Remove its contacts instead.`,
    );
  const { count: schedules } = await ctx.admin
    .from("survey_schedules")
    .select("id", { count: "exact", head: true })
    .eq("list_id", listId);
  if (schedules)
    return fail(
      "A recurring survey uses this list. Pick another list for it, or delete the survey first.",
    );
  await ctx.admin
    .from("contact_lists")
    .delete()
    .eq("id", listId)
    .eq("workspace_id", ctx.workspace.id);
  revalidatePath("/contacts");
  return { ok: true };
}

export async function editContactAction(input: {
  id: string;
  firstName: string | null;
  lastName: string | null;
}): Promise<{ ok: true } | Fail> {
  const ctx = await editor();
  if (!ctx) return fail("Only editors can change contacts.");
  if (!uuid.safeParse(input.id).success) return fail("Contact not found.");
  const ok = await editContact(ctx.admin, ctx.workspace.id, input.id, input);
  revalidatePath("/contacts");
  return ok ? { ok: true } : fail("Contact not found.");
}

/** Deletes contacts: their send rows go too; their responses stay,
 * unlinked. */
export async function deleteContactsAction(ids: string[]): Promise<{ ok: true } | Fail> {
  const ctx = await editor();
  if (!ctx) return fail("Only editors can change contacts.");
  const valid = ids.filter((id) => uuid.safeParse(id).success).slice(0, 500);
  if (!valid.length) return fail("Pick contacts to delete.");
  await ctx.admin
    .from("contacts")
    .delete()
    .eq("workspace_id", ctx.workspace.id)
    .in("id", valid);
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "contacts.deleted",
    target: { type: "contact", id: valid[0]! },
    metadata: { count: valid.length },
  });
  revalidatePath("/contacts");
  return { ok: true };
}

/** Removes contacts from a list only (they stay in the workspace). */
export async function removeFromListAction(
  listId: string,
  ids: string[],
): Promise<{ ok: true } | Fail> {
  const ctx = await editor();
  if (!ctx) return fail("Only editors can change contacts.");
  const valid = ids.filter((id) => uuid.safeParse(id).success).slice(0, 500);
  if (!uuid.safeParse(listId).success || !valid.length) return fail("Pick contacts.");
  await ctx.admin
    .from("contact_list_members")
    .delete()
    .eq("list_id", listId)
    .eq("workspace_id", ctx.workspace.id)
    .in("contact_id", valid);
  revalidatePath("/contacts");
  return { ok: true };
}
