import { NextResponse } from "next/server";
import { z } from "zod";
import { CSV_BOM } from "@/domains/exports";
import { listPlays, playsCsv } from "@/domains/gamification/game";
import { hasPermission } from "@/domains/workspaces/permissions";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Export CSV of a reward game's plays (P3 spec 58): time, email (for
 * members who may see responses), prize and code. Test plays are left
 * out. Members who may export responses only.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: formId } = await params;
  const prize = new URL(request.url).searchParams.get("prize");
  if (!z.string().uuid().safeParse(formId).success) {
    return new Response("Not found.", { status: 404 });
  }
  const { supabase, workspace } = await getCurrentWorkspace();
  const [canExport, canView, { data: form }] = await Promise.all([
    hasPermission(supabase, workspace.id, "export_responses"),
    hasPermission(supabase, workspace.id, "view_responses"),
    supabase
      .from("forms")
      .select("id, slug")
      .eq("id", formId)
      .eq("workspace_id", workspace.id)
      .is("deleted_at", null)
      .maybeSingle(),
  ]);
  if (!canExport) {
    return new Response("You don't have permission to export responses.", {
      status: 403,
    });
  }
  if (!form) {
    return NextResponse.json(
      { error: { code: "not_found", message: "Form not found." } },
      { status: 404 },
    );
  }
  const rows = await listPlays(createAdminClient(), formId, {
    prizeId: prize && z.string().uuid().safeParse(prize).success ? prize : null,
    showEmails: canView,
    limit: 50_000,
  });
  return new Response(CSV_BOM + playsCsv(rows, canView), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${form.slug}-reward-plays.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
