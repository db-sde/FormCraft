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
import { canAdmin, canEdit } from "@/domains/workspaces/team";
import { sameOriginRequest } from "../../same-origin";
import { actorName, MAX_TRASH_RESPONSES, trashResponses } from "@/domains/trash";

const Body = z.union([
  z.object({ ids: z.array(z.string().uuid()).min(1).max(MAX_SELECTED_IDS) }),
  z.object({
    // "Select all N matching": the table's own filters, as in its URL.
    all: z.object({
      view: z.enum(["completed", "incomplete"]),
      params: z.record(z.string(), z.string().max(200)),
    }),
    // More than Trash takes (P1 spec 11): deleted for good, by an admin
    // who has exported them first.
    permanent: z.literal(true).optional(),
  }),
]);

/** Most responses one "delete forever" removes; more takes another go. */
const MAX_PERMANENT = 50_000;

/**
 * Deletes responses from the responses table (other screens §1): the
 * rows someone ticked, or every response its filters match. They go to
 * Trash for 30 days (P1 spec 11), up to 10,000 at a time; a larger
 * delete is for good, and only an admin's. A plain request rather than
 * a server action so the table can send it with `keepalive` when the
 * page closes during the 10-second undo.
 *
 * Only an editor of the form's workspace; the ids are read back through
 * the caller's own session first.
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

  const permanent = "all" in body.data && body.data.permanent === true;
  if (permanent && !canAdmin(workspace.role)) {
    return NextResponse.json(
      { message: "Only an admin can delete responses for good." },
      { status: 403 },
    );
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
        approval: p.approval,
        kind: p.kind,
      }),
      permanent ? MAX_PERMANENT : MAX_TRASH_RESPONSES + 1,
    );
    if (!permanent && ids.length > MAX_TRASH_RESPONSES) {
      return NextResponse.json(
        {
          code: "too_many_for_trash",
          message: `Up to ${MAX_TRASH_RESPONSES.toLocaleString("en-US")} responses go to Trash at a time. Export them, then delete them for good.`,
        },
        { status: 422 },
      );
    }
  }

  try {
    const admin = createAdminClient();
    let deleted: string[] = [];
    let trashItemId: string | null = null;
    if (ids.length && permanent) {
      deleted = await deleteResponses(supabase, ids, admin);
    } else if (ids.length) {
      const result = await trashResponses(admin, {
        workspaceId: workspace.id,
        formId,
        responseIds: ids,
        actor: { userId: user.id, name: actorName(user) },
      });
      if (!result.ok)
        return NextResponse.json({ message: result.message }, { status: 422 });
      trashItemId = result.count ? result.itemId : null;
      deleted = result.count ? ids : [];
    }
    // One audit entry per response, like a single delete.
    const audits = deleted.map(
      (id) => () =>
        recordAudit({
          workspaceId: workspace.id,
          actorId: user.id,
          action: permanent ? "response.deleted_forever" : "response.deleted",
          target: { type: "response", id },
          metadata: { formId, bulk: true, ...(trashItemId ? { trashItemId } : {}) },
          outcome: "succeeded",
        }),
    );
    for (let i = 0; i < audits.length; i += 20) {
      await Promise.all(audits.slice(i, i + 20).map((run) => run()));
    }
    revalidatePath(`/forms/${formId}/responses`);
    revalidatePath("/trash");
    return NextResponse.json({ deleted: deleted.length, trashed: !permanent });
  } catch {
    return NextResponse.json(
      { message: "Couldn't delete those responses. Nothing else changed." },
      { status: 500 },
    );
  }
}
