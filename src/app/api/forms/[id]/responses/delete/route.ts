import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  deleteResponses,
  filtersFromParams,
  matchingResponseIds,
  MAX_SELECTED_IDS,
} from "@/domains/responses";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import { recordAudit } from "@/domains/audit/record";
import { canEdit } from "@/domains/workspaces/team";
import { sameOriginRequest } from "../../same-origin";

const Body = z.union([
  z.object({ ids: z.array(z.string().uuid()).min(1).max(MAX_SELECTED_IDS) }),
  z.object({
    // "Select all N matching": the table's own filters, as in its URL.
    all: z.object({
      view: z.enum(["completed", "incomplete"]),
      params: z.record(z.string(), z.string().max(200)),
    }),
  }),
]);

/**
 * Deletes responses from the responses table (other screens §1): the
 * rows someone ticked, or every response its filters match. A plain
 * request rather than a server action so the table can send it with
 * `keepalive` when the page closes during the 10-second undo.
 *
 * Authorization is the caller's own session: row-level security only
 * lets an editor of the form's workspace delete its responses.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!sameOriginRequest(request)) {
    return NextResponse.json({ message: "Not allowed." }, { status: 403 });
  }
  const { id: formId } = await params;
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!z.string().uuid().safeParse(formId).success || !body.success) {
    return NextResponse.json({ message: "Bad request." }, { status: 400 });
  }

  const { supabase, user, workspace } = await getCurrentWorkspace();
  if (!canEdit(workspace.role) || workspace.status === "suspended") {
    return NextResponse.json(
      { message: "You don't have permission to delete responses." },
      { status: 403 },
    );
  }
  const { data: form } = await supabase
    .from("forms")
    .select("id")
    .eq("id", formId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!form) {
    return NextResponse.json({ message: "Form not found." }, { status: 404 });
  }

  let ids: string[];
  if ("ids" in body.data) {
    // Only this form's responses, whatever ids were sent.
    const { data, error } = await supabase
      .from("responses")
      .select("id")
      .eq("form_id", formId)
      .in("id", body.data.ids);
    if (error) {
      return NextResponse.json({ message: "Couldn't delete." }, { status: 500 });
    }
    ids = (data ?? []).map((r) => r.id);
  } else {
    const p = body.data.all.params;
    ids = await matchingResponseIds(
      supabase,
      formId,
      body.data.all.view,
      filtersFromParams({
        period: p.period,
        ending: body.data.all.view === "completed" ? p.ending : null,
        q: p.q,
        a: p.a,
        search: p.search,
        source: p.source,
        status: p.status,
        assignee: p.assignee,
      }),
    );
  }

  try {
    const deleted = ids.length
      ? await deleteResponses(supabase, ids, createAdminClient())
      : [];
    // One audit entry per response, like a single delete.
    const audits = deleted.map(
      (id) => () =>
        recordAudit({
          workspaceId: workspace.id,
          actorId: user.id,
          action: "response.deleted",
          target: { type: "response", id },
          metadata: { formId, bulk: true },
          outcome: "succeeded",
        }),
    );
    for (let i = 0; i < audits.length; i += 20) {
      await Promise.all(audits.slice(i, i + 20).map((run) => run()));
    }
    revalidatePath(`/forms/${formId}/responses`);
    return NextResponse.json({ deleted: deleted.length });
  } catch {
    return NextResponse.json(
      { message: "Couldn't delete those responses. Nothing else changed." },
      { status: 500 },
    );
  }
}
