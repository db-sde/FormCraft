import { NextResponse } from "next/server";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { CSV_BOM, neutralizeFormulaInjection } from "@/domains/exports";
import { countryName } from "@/domains/geo/countries";
import { BLOCK_KIND_LABELS, countryBlockRows, DEVICE_LABELS } from "@/domains/geo/log";

const cell = (value: string) => {
  const safe = neutralizeFormulaInjection(value);
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/**
 * Restrict by country (P3 spec 54): the form's blocked visits of the
 * last 30 days as CSV. No IP addresses or answers: there are none to
 * give. Read as the caller (the log's own policy decides).
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: formId } = await params;
  const { supabase, workspace } = await getCurrentWorkspace();
  const { data: form } = await supabase
    .from("forms")
    .select("id, slug")
    .eq("id", formId)
    .eq("workspace_id", workspace.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!form) {
    return NextResponse.json(
      { error: { code: "not_found", message: "Form not found." } },
      { status: 404 },
    );
  }
  const rows = await countryBlockRows(supabase, formId);
  const lines = [
    ["When (UTC)", "Country code", "Country", "Blocked", "Device"],
    ...rows.map((r) => [
      r.created_at.slice(0, 19).replace("T", " "),
      r.country,
      r.country === "XX" ? "Unknown" : countryName(r.country),
      BLOCK_KIND_LABELS[r.kind as keyof typeof BLOCK_KIND_LABELS] ?? r.kind,
      DEVICE_LABELS[r.device as keyof typeof DEVICE_LABELS] ?? r.device,
    ]),
  ];
  const csv = lines.map((line) => line.map(cell).join(",")).join("\r\n");
  return new Response(CSV_BOM + csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${form.slug}-blocked-visits.csv"`,
      "cache-control": "private, no-store",
    },
  });
}
