import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { canEdit } from "@/domains/workspaces";
import { recordAudit } from "@/domains/audit/record";
import {
  levelsFromHeader,
  csvRows,
  MAX_CSV_BYTES,
  parseList,
} from "@/domains/choice-lists/model";
import { cleanLevels, saveAllowed, saveOwnList } from "@/domains/choice-lists/manage";

// Reading a 5 MB file is quick; this bounds a slow one.
export const maxDuration = 30;

const fail = (message: string, status = 400) =>
  NextResponse.json({ ok: false, message }, { status });

/**
 * Saves a workspace's own list for dependent dropdowns (P3 spec 57) from
 * pasted rows or a CSV file (multipart: id?, name, levels as JSON,
 * format, and text or file). Parsed here, whatever the browser's preview
 * said; editors only; 30 saves an hour per workspace.
 */
export async function POST(request: NextRequest) {
  if (Number(request.headers.get("content-length") ?? 0) > MAX_CSV_BYTES + 64 * 1024)
    return fail("The file is over 5 MB.", 413);
  const { workspace, user } = await getCurrentWorkspace();
  if (!canEdit(workspace.role)) return fail("Only editors can change lists.", 403);

  const form = await request.formData().catch(() => null);
  if (!form) return fail("Invalid request.");
  const format = form.get("format") === "csv" ? "csv" : "paste";
  const file = form.get("file");
  let text: string;
  if (format === "csv") {
    if (!(file instanceof File)) return fail("Choose a CSV file.");
    if (file.size > MAX_CSV_BYTES) return fail("The file is over 5 MB.", 413);
    text = await file.text();
  } else {
    text = String(form.get("text") ?? "");
    if (text.length > MAX_CSV_BYTES)
      return fail("That's over 5 MB. Upload it as a CSV file.");
  }

  let levelsRaw: unknown = null;
  try {
    levelsRaw = JSON.parse(String(form.get("levels") ?? "null"));
  } catch {
    levelsRaw = null;
  }
  const levels =
    cleanLevels(levelsRaw) ??
    (format === "csv"
      ? cleanLevels(levelsFromHeader(csvRows(text.split(/\r?\n/, 1)[0] ?? "")[0] ?? []))
      : null);
  if (!levels) return fail("A list needs 2 to 4 levels, each with its own name.");

  const idRaw = form.get("id");
  const id = typeof idRaw === "string" && idRaw ? idRaw : null;
  if (id && !z.string().uuid().safeParse(id).success) return fail("List not found.", 404);

  const parsed = parseList(text, levels, format);
  if (parsed.error) return fail(parsed.error);
  if (!parsed.items.length) return fail("There's nothing to save in this list yet.");

  const admin = createAdminClient();
  if (!(await saveAllowed(admin, workspace.id)))
    return fail("You've saved lists 30 times in the last hour. Try again later.", 429);
  const saved = await saveOwnList(admin, {
    workspaceId: workspace.id,
    userId: user.id,
    id,
    name: String(form.get("name") ?? ""),
    levels,
    items: parsed.items,
  });
  if (!saved.ok) return fail(saved.message);
  await recordAudit({
    workspaceId: workspace.id,
    actorId: user.id,
    action: "choice_list.saved",
    target: { type: "choice_list", id: saved.id },
    metadata: { items: saved.items, levels: levels.length, created: !id },
  });
  return NextResponse.json({
    ok: true,
    id: saved.id,
    items: saved.items,
    problems: parsed.problems,
    skipped: parsed.skipped,
  });
}
