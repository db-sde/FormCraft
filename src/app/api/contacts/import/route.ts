import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { canEdit } from "@/domains/workspaces";
import { recordAudit } from "@/domains/audit/record";
import { hitRateLimit } from "@/domains/abuse/shared-rate-limit";
import { addToList, ContactsError, createList } from "@/domains/surveys/contacts";
import { sendingContext } from "@/domains/surveys/sends";
import {
  contactsFromTable,
  CsvMapping,
  csvTable,
  decodeCsv,
  fieldKey,
  importReport,
  IMPORTS_PER_HOUR,
  MAX_CSV_BYTES,
  MAX_CSV_ROWS,
} from "@/domains/surveys/model";

// Reading a 10 MB file is quick; this bounds a slow one.
export const maxDuration = 60;

const fail = (message: string, status = 400) =>
  NextResponse.json({ ok: false, message }, { status });

/**
 * Contacts from a CSV (P3 spec 40): multipart with the file, the column
 * mapping (JSON), the permission tick, and a new list's name or an
 * existing list's id. Parsed here, whatever the browser's preview said.
 * 10 MB and 50,000 rows at most; UTF-8 or UTF-16. Editors only; 20
 * imports an hour per workspace.
 */
export async function POST(request: NextRequest) {
  if (Number(request.headers.get("content-length") ?? 0) > MAX_CSV_BYTES + 64 * 1024)
    return fail("The file is over 10 MB.", 413);
  const { workspace, user } = await getCurrentWorkspace();
  if (!canEdit(workspace.role)) return fail("Only editors can change contacts.", 403);
  const admin = createAdminClient();
  const ctx = await sendingContext(admin, workspace.id);
  if (!ctx.entitled)
    return fail("Email surveys and contact lists are on Starter and up.", 403);

  const form = await request.formData().catch(() => null);
  if (!form) return fail("Invalid request.");
  if (form.get("permission") !== "yes")
    return fail("Tick “I have permission to email these people”.");
  const file = form.get("file");
  if (!(file instanceof File)) return fail("Choose a CSV file.");
  if (file.size > MAX_CSV_BYTES) return fail("The file is over 10 MB.", 413);
  let mappingRaw: unknown = null;
  try {
    mappingRaw = JSON.parse(String(form.get("mapping") ?? "null"));
  } catch {
    mappingRaw = null;
  }
  const mapping = CsvMapping.safeParse(mappingRaw);
  if (!mapping.success) return fail("Pick the column with email addresses.");
  const listId = z.string().uuid().safeParse(form.get("listId"));
  const name = z.string().trim().min(1).max(80).safeParse(form.get("name"));
  if (!listId.success && !name.success) return fail("Name the list.");

  if (
    !(
      await hitRateLimit(
        admin,
        `contacts-import:${workspace.id}`,
        IMPORTS_PER_HOUR,
        3600_000,
      )
    ).allowed
  )
    return fail("That's 20 imports this hour. Try again later.", 429);

  const table = csvTable(decodeCsv(new Uint8Array(await file.arrayBuffer())));
  if (table.length < 2) return fail("The file has no rows under its header.");
  if (table.length - 1 > MAX_CSV_ROWS) return fail("The file has more than 50,000 rows.");
  const { rows, skipped } = contactsFromTable(table, mapping.data);
  if (!rows.length) return fail(importReport(0, skipped));
  if (ctx.maxPerList !== null && rows.length > ctx.maxPerList)
    return fail(
      `The file has ${rows.length.toLocaleString("en-US")} people, more than the ${ctx.maxPerList.toLocaleString("en-US")} a list can have on your plan.`,
    );

  try {
    let id: string;
    if (listId.success) {
      const { data: list } = await admin
        .from("contact_lists")
        .select("id, field_names")
        .eq("id", listId.data)
        .eq("workspace_id", workspace.id)
        .maybeSingle();
      if (!list) return fail("List not found.", 404);
      id = list.id;
      const names = [
        ...new Set([...list.field_names, ...mapping.data.fields.map((f) => f.name)]),
      ];
      await admin
        .from("contact_lists")
        .update({ field_names: names.slice(0, 20) })
        .eq("id", id);
    } else {
      id = await createList(admin, {
        workspaceId: workspace.id,
        userId: user.id,
        name: name.data!,
        source: "csv",
        fieldNames: mapping.data.fields.map((f) => f.name),
        maxLists: ctx.maxLists,
      });
    }
    const r = await addToList(admin, workspace.id, id, rows, ctx.maxPerList);
    await recordAudit({
      workspaceId: workspace.id,
      actorId: user.id,
      action: "contacts.imported",
      target: { type: "contact_list", id },
      metadata: { source: "csv", added: r.added, skipped: skipped.length },
    });
    return NextResponse.json({
      ok: true,
      id,
      report: importReport(r.added, skipped, r.already),
      fields: mapping.data.fields.map((f) => fieldKey(f.name)),
    });
  } catch (error) {
    if (error instanceof ContactsError) return fail(error.message);
    throw error;
  }
}
