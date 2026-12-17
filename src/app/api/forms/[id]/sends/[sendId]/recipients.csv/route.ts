import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { recordAudit } from "@/domains/audit/record";
import { listRecipients } from "@/domains/surveys/sends";
import {
  skipReasonText,
  STATUS_LABEL,
  type RecipientStatus,
} from "@/domains/surveys/model";

const cell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};

/** A send's recipients as a CSV (P3 spec 40, screen list-02): members of
 * the workspace; logged in the audit log. */
export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string; sendId: string }> },
) {
  const { id, sendId } = await context.params;
  if (
    !z.string().uuid().safeParse(id).success ||
    !z.string().uuid().safeParse(sendId).success
  )
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  const { supabase, workspace, user } = await getCurrentWorkspace();
  // The member's own client: the send must be readable by them.
  const { data: send } = await supabase
    .from("survey_sends")
    .select("id, name")
    .eq("id", sendId)
    .eq("form_id", id)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!send) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const admin = createAdminClient();
  const { items } = await listRecipients(admin, sendId, { all: true });
  const lines = [
    ["Email", "Name", "Status", "Last change", "Reminders sent", "Note", "Response"].join(
      ",",
    ),
    ...items.map((r) =>
      [
        r.email,
        r.name,
        STATUS_LABEL[r.status as RecipientStatus] ?? r.status,
        r.lastChangeAt,
        r.remindersSent,
        r.status === "skipped"
          ? skipReasonText(r.skipReason, r.contactStatusAt)
          : r.status === "bounced" || r.status === "failed"
            ? r.skipReason
            : "",
        r.responseId ?? "",
      ]
        .map(cell)
        .join(","),
    ),
  ];
  await recordAudit({
    workspaceId: workspace.id,
    actorId: user.id,
    action: "survey_send.exported",
    target: { type: "survey_send", id: sendId },
    metadata: { count: items.length },
  });
  return new NextResponse(`${lines.join("\n")}\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="send-recipients.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
