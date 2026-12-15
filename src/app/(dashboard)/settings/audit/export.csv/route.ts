import { NextResponse } from "next/server";
import {
  auditActor,
  listAuditLog,
  parseAuditFilters,
  type AuditRecord,
} from "@/domains/audit";
import { auditLabel } from "@/domains/audit/labels";
import { recordAudit } from "@/domains/audit/record";
import { planBlocks } from "@/domains/billing/entitlements";
import { CSV_BOM, toCsv } from "@/domains/exports";
import { canAdmin } from "@/domains/workspaces/team";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";

/** The most rows one export holds: newest first. */
const MAX_ROWS = 10_000;

const COLUMNS = [
  "When (UTC)",
  "Who",
  "Email",
  "Actor type",
  "Action",
  "Action key",
  "Outcome",
  "Target",
  "Reason",
  "Details",
  "IP address",
  "Browser",
  "Request id",
];

function row(r: AuditRecord): Record<string, unknown> {
  return {
    "When (UTC)": r.createdAt,
    Who: auditActor(r),
    Email: r.actorType === "staff" ? "" : (r.actorEmail ?? ""),
    "Actor type": r.actorType,
    Action: auditLabel(r.action),
    "Action key": r.action,
    Outcome: r.outcome,
    Target: r.targetType ? `${r.targetType} ${r.targetId ?? ""}`.trim() : "",
    Reason: r.reason ?? "",
    Details: JSON.stringify(r.metadata),
    "IP address": r.ip ?? "",
    Browser: r.userAgent ?? "",
    "Request id": r.requestId ?? "",
  };
}

/** Settings → Audit log → Export CSV (P2 spec 13): the entries the page's
 * filters select, for owners and admins on a plan with the audit log.
 * The export itself is recorded. */
export async function GET(request: Request) {
  const { supabase, user, workspace } = await getCurrentWorkspace();
  if (!canAdmin(workspace.role)) {
    return new Response("Only owners and admins can export the audit log.", {
      status: 403,
    });
  }
  const blocked = await planBlocks(supabase, workspace.id, "audit_log");
  if (blocked) return new Response(blocked, { status: 403 });
  const filters = parseAuditFilters(
    Object.fromEntries(new URL(request.url).searchParams.entries()),
  );
  const records: AuditRecord[] = [];
  let before: number | undefined;
  while (records.length < MAX_ROWS) {
    const page = await listAuditLog(supabase, workspace.id, before, filters, 1000);
    records.push(...page);
    if (page.length < 1000) break;
    before = page[page.length - 1].id;
  }
  await recordAudit({
    workspaceId: workspace.id,
    actorId: user.id,
    actorEmail: user.email ?? null,
    action: "audit.exported",
    metadata: {
      rows: Math.min(records.length, MAX_ROWS),
      action: filters.action ?? null,
      from: filters.from ?? null,
      to: filters.to ?? null,
    },
  });
  const day = new Date().toISOString().slice(0, 10);
  return new NextResponse(CSV_BOM + toCsv(COLUMNS, records.slice(0, MAX_ROWS).map(row)), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="audit-log-${day}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
