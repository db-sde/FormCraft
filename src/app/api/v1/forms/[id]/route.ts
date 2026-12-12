import { publishedVersionNumber } from "@/domains/forms/versions/history";
import { fullRows, type ApiRow } from "@/domains/forms/rows";
import { parseFormSchema } from "@/domains/forms/schema";
import { audit } from "@/domains/audit/log";
import { checkAvailability, type Availability } from "@/domains/forms/availability";
import { scheduleProblem } from "@/domains/forms/schedule";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { apiError, withApiKey, methodNotAllowed } from "../../shared";
import { apiActorName, wantsPermanent } from "../../delete-shared";
import { DAY_MS, deleteFormForever, TRASH_DAYS, trashForm } from "@/domains/trash";

/** A form and its live schema (question ids, labels, options) — what
 * an integration needs to label the answers it receives. */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return withApiKey(request, "forms:read", async (caller, admin) => {
    // Checked after the key, so a malformed id can't skip it (QA FC16-A01).
    if (!z.string().uuid().safeParse(id).success)
      return apiError("not_found", "Form not found.", 404);
    const { data: form } = await admin
      .from("forms")
      .select("id, title, slug, created_at, updated_at, opens_at, closes_at, archived_at")
      .eq("id", id)
      .eq("workspace_id", caller.workspaceId)
      .is("deleted_at", null)
      .maybeSingle();
    if (!form) return apiError("not_found", "Form not found.", 404);
    const { data: version } = await admin
      .from("form_versions")
      .select("id, version_number, published_at, schema")
      .eq("form_id", id)
      .eq("status", "published")
      .maybeSingle();
    const { archived_at: archivedAt, ...fields } = form;
    return NextResponse.json({
      ...fields,
      status: statusOf(
        Boolean(version),
        Boolean(archivedAt),
        version ? await checkAvailability(admin, id) : null,
      ),
      published: version
        ? {
            // Numbered as Version history does: the first publish is 1.
            version:
              (await publishedVersionNumber(admin, id, version.id)) ??
              version.version_number,
            published_at: version.published_at,
            schema: version.schema,
            // Every page's rows in reading order, rows of one included
            // (P1 spec 7); clients that ignore it still get every question.
            layout: layoutOf(version.schema),
          }
        : null,
    });
  });
}

/** draft, scheduled, closed, paused, archived or open (P1 spec 5). */
function statusOf(
  published: boolean,
  archived: boolean,
  availability: Availability | null,
): "draft" | "scheduled" | "closed" | "paused" | "archived" | "open" {
  if (archived) return "archived";
  if (!published || !availability) return "draft";
  if (availability.open) return "open";
  if (availability.reason === "scheduled") return "scheduled";
  if (availability.reason === "closed" && availability.unavailable) return "paused";
  return "closed";
}

const PatchBody = z
  .object({
    opens_at: z.string().datetime({ offset: true }).nullable().optional(),
    closes_at: z.string().datetime({ offset: true }).nullable().optional(),
  })
  .strict();

/** Sets when a form opens and closes (P1 spec 5). Body: {"opens_at":
 * ISO or null, "closes_at": ISO or null}; a field left out stays as it
 * is. Needs the forms:write permission. */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const raw: unknown = await request.json().catch(() => undefined);
  return withApiKey(request, "forms:write", async (caller, admin) => {
    if (!z.string().uuid().safeParse(id).success)
      return apiError("not_found", "Form not found.", 404);
    const parsed = PatchBody.safeParse(raw);
    if (!parsed.success || Object.keys(parsed.data).length === 0) {
      return apiError(
        "invalid_request",
        'Send a JSON body with "opens_at" and/or "closes_at": an ISO 8601 time with its offset, or null.',
        400,
      );
    }
    const { data: form } = await admin
      .from("forms")
      .select("id, opens_at, closes_at")
      .eq("id", id)
      .eq("workspace_id", caller.workspaceId)
      .is("deleted_at", null)
      .maybeSingle();
    if (!form) return apiError("not_found", "Form not found.", 404);

    const iso = (v: string | null) => (v ? new Date(v).toISOString() : null);
    const storedOpens = iso(form.opens_at);
    const storedCloses = iso(form.closes_at);
    const opensAt =
      parsed.data.opens_at === undefined ? storedOpens : iso(parsed.data.opens_at);
    const closesAt =
      parsed.data.closes_at === undefined ? storedCloses : iso(parsed.data.closes_at);
    const problem =
      scheduleProblem(opensAt, closesAt, storedOpens) ??
      (closesAt && closesAt !== storedCloses && Date.parse(closesAt) <= Date.now()
        ? "Pick a closing time in the future."
        : null);
    if (problem) return apiError("invalid_schedule", problem, 422);

    const { error } = await admin
      .from("forms")
      .update({ opens_at: opensAt, closes_at: closesAt })
      .eq("id", id)
      .eq("workspace_id", caller.workspaceId);
    if (error) {
      if (error.code === "23514")
        return apiError("invalid_schedule", "It has to open before it closes.", 422);
      throw error;
    }
    await audit(admin, {
      workspaceId: caller.workspaceId,
      actorId: null,
      action: "form.availability_changed",
      target: { type: "form", id },
      metadata: {
        via: "api",
        keyId: caller.keyId,
        opens_at: opensAt,
        closes_at: closesAt,
      },
    });
    const availability = await checkAvailability(admin, id);
    const { count } = await admin
      .from("form_versions")
      .select("id", { count: "exact", head: true })
      .eq("form_id", id)
      .eq("status", "published");
    return NextResponse.json({
      id,
      opens_at: opensAt,
      closes_at: closesAt,
      status: statusOf((count ?? 0) > 0, false, availability),
    });
  });
}

/**
 * Deletes a form (P1 spec 11): to Trash for 30 days, or for good with
 * `?permanent=true` (a form already in Trash too). Needs forms:write.
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const permanent = wantsPermanent(request);
  return withApiKey(request, "forms:write", async (caller, admin) => {
    if (!z.string().uuid().safeParse(id).success)
      return apiError("not_found", "Form not found.", 404);
    let query = admin
      .from("forms")
      .select("id, deleted_at")
      .eq("id", id)
      .eq("workspace_id", caller.workspaceId);
    // A form in Trash is only found to delete it for good.
    if (!permanent) query = query.is("deleted_at", null);
    const { data: form } = await query.maybeSingle();
    if (!form) return apiError("not_found", "Form not found.", 404);

    if (permanent) {
      await deleteFormForever(admin, id);
      await audit(admin, {
        workspaceId: caller.workspaceId,
        actorId: null,
        action: "form.deleted_forever",
        target: { type: "form", id },
        metadata: { via: "api", keyId: caller.keyId },
      });
      return NextResponse.json({ id, deleted: true, permanent: true });
    }
    const result = await trashForm(admin, {
      workspaceId: caller.workspaceId,
      formId: id,
      actor: { userId: null, name: await apiActorName(admin, caller.keyId) },
    });
    if (!result.ok) return apiError("not_found", "Form not found.", 404);
    await audit(admin, {
      workspaceId: caller.workspaceId,
      actorId: null,
      action: "form.deleted",
      target: { type: "form", id },
      metadata: { via: "api", keyId: caller.keyId, trashItemId: result.itemId },
    });
    return NextResponse.json({
      id,
      deleted: true,
      permanent: false,
      in_trash_until: new Date(Date.now() + TRASH_DAYS * DAY_MS).toISOString(),
    });
  });
}

// Other methods: 405 with Allow and the rate-limit headers (QA FC15-04).
const notAllowed = methodNotAllowed(["GET", "PATCH", "DELETE"]);
export const POST = notAllowed;
export const PUT = notAllowed;

function layoutOf(raw: unknown): { rows: ApiRow[] } {
  try {
    return { rows: fullRows(parseFormSchema(raw)) };
  } catch {
    return { rows: [] };
  }
}
