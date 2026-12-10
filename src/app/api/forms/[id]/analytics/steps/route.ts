import { NextResponse } from "next/server";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { hasPermission } from "@/domains/workspaces/permissions";
import { getWorkspacePlan, planBlocks } from "@/domains/billing/entitlements";
import { loadStepsData } from "@/app/(form)/forms/[id]/(sections)/responses/steps-data";

/**
 * Question by question as JSON (Formflow spec 03, Read API):
 * `?from=2026-11-08&to=2026-12-07&device=all&version=live`, or
 * `?range=30d`. The plan is checked here: Starter gets the form's
 * numbers and the first two questions, with `"locked": true` (QA
 * NF26-29); time per question is Pro's. Read as the caller (RLS).
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: formId } = await params;
  const search = new URL(request.url).searchParams;
  const { supabase, workspace } = await getCurrentWorkspace();
  const error = (status: number, code: string, message: string) =>
    NextResponse.json({ error: { code, message } }, { status });
  if (!(await hasPermission(supabase, workspace.id, "view_responses"))) {
    return error(403, "forbidden", "You don't have permission to see responses.");
  }
  const blocked = await planBlocks(supabase, workspace.id, "advanced_analytics");
  if (blocked) return error(403, "not_on_plan", blocked);
  const { data: form } = await supabase
    .from("forms")
    .select("id")
    .eq("id", formId)
    .eq("workspace_id", workspace.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!form) return error(404, "not_found", "Form not found.");

  const { entitlements } = await getWorkspacePlan(supabase, workspace.id);
  const timed = entitlements.step_timing;
  const device = search.get("device");
  const version = search.get("version");
  const data = await loadStepsData(
    supabase,
    formId,
    {
      range: search.get("range") ?? undefined,
      from: search.get("from") ?? undefined,
      to: search.get("to") ?? undefined,
      device: device && device !== "all" ? device : undefined,
      version: version && version !== "live" ? version : undefined,
    },
    timed,
  );
  const report = data.report;
  return NextResponse.json(
    {
      from: data.from,
      to: data.to,
      device: data.device ?? "all",
      version: data.version?.id ?? null,
      views: report?.views ?? 0,
      starts: report?.starts ?? 0,
      completions: report?.completions ?? 0,
      medianFinishMs: timed ? (report?.medianFinishMs ?? null) : null,
      questions: (report?.questions ?? []).map((q) => ({
        id: q.id,
        number: q.number,
        title: q.label,
        ...(q.branchNote ? { branchNote: q.branchNote } : {}),
        saw: q.saw,
        answered: q.answered,
        leftHere: q.leftHere,
        dropOff: q.dropOff,
        ...(timed ? { medianMs: q.medianMs, p90Ms: q.p90Ms } : {}),
      })),
      callout: report?.callout
        ? { questionId: report.callout.questionId, reason: report.callout.reason }
        : null,
      locked: data.locked,
    },
    { headers: { "Cache-Control": "private, no-store" } },
  );
}
