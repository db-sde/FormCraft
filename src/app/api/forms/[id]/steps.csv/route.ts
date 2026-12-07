import { recordAudit } from "@/domains/audit/record";
import { NextResponse } from "next/server";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { hasPermission } from "@/domains/workspaces/permissions";
import { CSV_BOM, neutralizeFormulaInjection } from "@/domains/exports";
import { getWorkspacePlan, planBlocks } from "@/domains/billing/entitlements";
import { loadStepsData } from "@/app/(form)/forms/[id]/(sections)/responses/steps-data";

const cell = (value: string | number) => {
  const safe = neutralizeFormulaInjection(String(value));
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/**
 * Question by question as CSV (Formflow features, stage 1): the table
 * the Responses page shows for the same range, device and version. Time
 * columns on Pro (step_timing), like the page. Read as the caller (RLS).
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: formId } = await params;
  const search = new URL(request.url).searchParams;
  const { supabase, workspace, user } = await getCurrentWorkspace();
  if (!(await hasPermission(supabase, workspace.id, "export_responses"))) {
    return new Response("You don't have permission to export responses.", {
      status: 403,
    });
  }
  const blocked = await planBlocks(supabase, workspace.id, "advanced_analytics");
  if (blocked) return new Response(blocked, { status: 403 });
  const { data: form } = await supabase
    .from("forms")
    .select("id, title")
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
  const { entitlements } = await getWorkspacePlan(supabase, workspace.id);
  const timed = entitlements.step_timing;
  const data = await loadStepsData(
    supabase,
    formId,
    {
      range: search.get("range") ?? undefined,
      device: search.get("device") ?? undefined,
      version: search.get("version") ?? undefined,
    },
    timed,
  );
  const header = [
    "Number",
    "Question",
    "Saw",
    "Answered",
    "Skipped",
    "Left here",
    "Drop-off %",
    ...(timed ? ["Median seconds", "Slowest 10% seconds"] : []),
  ];
  const seconds = (ms: number | null) => (ms === null ? "" : Math.round(ms / 1000));
  const rows = (data.report?.questions ?? []).map((q) => [
    q.number,
    q.label,
    q.saw,
    q.answered,
    q.skipped,
    q.leftHere,
    q.dropOff === null ? "" : (Math.round(q.dropOff * 1000) / 10).toFixed(1),
    ...(timed ? [seconds(q.medianMs), seconds(q.p90Ms)] : []),
  ]);
  const csv = [header, ...rows].map((row) => row.map(cell).join(",")).join("\r\n");
  void recordAudit({
    workspaceId: workspace.id,
    actorId: user.id,
    action: "export.responses",
    target: { type: "form", id: formId },
    metadata: { view: "steps", from: data.from, to: data.to },
  });
  const base = form.title.replace(/[^a-z0-9-]+/gi, "-").toLowerCase() || "form";
  return new Response(CSV_BOM + csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${base}-question-by-question.csv"`,
    },
  });
}
