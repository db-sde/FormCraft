import { NextResponse } from "next/server";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { CSV_BOM } from "@/domains/exports";
import { loadImport } from "@/domains/importers/manage";
import { reviewCsv } from "@/domains/importers/rules";

/**
 * "Download this list (CSV)" on an import's review (P3 spec 60): every
 * item, with what happened and why. Read as the caller (members only).
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const { supabase, workspace } = await getCurrentWorkspace();
  const loaded = /^[0-9a-f-]{36}$/i.test(id)
    ? await loadImport(supabase, workspace.id, id)
    : null;
  if (!loaded) {
    return NextResponse.json(
      { error: { code: "not_found", message: "Import not found." } },
      { status: 404 },
    );
  }
  const name =
    (loaded.row.source_name || "import")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "import";
  return new Response(CSV_BOM + reviewCsv(loaded.items), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${name}-import-review.csv"`,
      "cache-control": "private, no-store",
    },
  });
}
