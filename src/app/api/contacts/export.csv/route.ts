import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { canEdit } from "@/domains/workspaces";
import { recordAudit } from "@/domains/audit/record";
import { contactsCsv } from "@/domains/surveys/contacts";

/** Contacts as a CSV (P3 spec 40): a list's, or the workspace's. Editors
 * only; every export goes in the audit log. */
export async function GET(request: NextRequest) {
  const { workspace, user } = await getCurrentWorkspace();
  if (!canEdit(workspace.role))
    return NextResponse.json(
      { error: "Only editors can export contacts." },
      { status: 403 },
    );
  const list = z.string().uuid().safeParse(request.nextUrl.searchParams.get("list"));
  const admin = createAdminClient();
  if (list.success) {
    const { data } = await admin
      .from("contact_lists")
      .select("id")
      .eq("id", list.data)
      .eq("workspace_id", workspace.id)
      .maybeSingle();
    if (!data) return NextResponse.json({ error: "List not found." }, { status: 404 });
  }
  const { csv, count } = await contactsCsv(
    admin,
    workspace.id,
    list.success ? list.data : null,
  );
  await recordAudit({
    workspaceId: workspace.id,
    actorId: user.id,
    action: "contacts.exported",
    ...(list.success ? { target: { type: "contact_list", id: list.data } } : {}),
    metadata: { count },
  });
  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="contacts.csv"',
      "Cache-Control": "private, no-store",
    },
  });
}
