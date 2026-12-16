import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { buildWebhookPayload } from "@/domains/webhooks";
import { apiError, withApiKey, methodNotAllowed } from "../../../shared";
import { labelsForResponse } from "@/domains/responses/results";

/**
 * Completed (non-spam) responses, newest first, in the same shape a
 * webhook delivery has. Cursor pagination: `?limit=1..100` (default 25)
 * and `?cursor=` from the previous page's `next_cursor` (null at the
 * end). Zapier's sample uses `?limit=3`.
 */
const Query = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().max(200).optional(),
});

function decodeCursor(cursor: string | undefined): { at: string; id: string } | null {
  if (!cursor) return null;
  try {
    const [at, id] = Buffer.from(cursor, "base64url").toString("utf8").split("|");
    return z.string().datetime({ offset: true }).safeParse(at).success &&
      z.string().uuid().safeParse(id).success
      ? { at, id }
      : null;
  } catch {
    return null;
  }
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const query = Query.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!query.success) return apiError("invalid_query", "limit must be 1–100.", 400);
  const cursor = decodeCursor(query.data.cursor);
  if (query.data.cursor && !cursor)
    return apiError("invalid_query", "That cursor isn't valid.", 400);

  return withApiKey(request, "responses:read", async (caller, admin) => {
    // Checked after the key, so a malformed id can't skip it (QA FC16-A01).
    if (!z.string().uuid().safeParse(id).success)
      return apiError("not_found", "Form not found.", 404);
    const { data: form } = await admin
      .from("forms")
      .select("id, confidential")
      .eq("id", id)
      .eq("workspace_id", caller.workspaceId)
      .is("deleted_at", null)
      .maybeSingle();
    if (!form) return apiError("not_found", "Form not found.", 404);
    // Confidential feedback (F-30): individual responses never leave.
    if (form.confidential) {
      return apiError("confidential", "This form's responses are confidential.", 403);
    }
    let q = admin
      .from("responses")
      .select(
        "id, completed_at, ending_id, calculations, form_version_id, hidden_fields, random_seed, answers(question_id, value), consent_certificates(id)",
      )
      .eq("form_id", id)
      .eq("status", "completed")
      .eq("is_test", false)
      .eq("spam_suspected", false)
      .order("completed_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(query.data.limit + 1);
    if (cursor) {
      q = q.or(
        `completed_at.lt."${cursor.at}",and(completed_at.eq."${cursor.at}",id.lt.${cursor.id})`,
      );
    }
    const { data: rows, error } = await q;
    if (error) throw error;
    const page = (rows ?? []).slice(0, query.data.limit);
    const last = page.at(-1);
    // Each response's own version, read once, for its choice labels as
    // shown (P1 spec 14).
    const versionIds = [...new Set(page.map((r) => r.form_version_id))];
    const { data: versions } = versionIds.length
      ? await admin.from("form_versions").select("id, schema").in("id", versionIds)
      : { data: [] };
    const schemaOf = new Map((versions ?? []).map((v) => [v.id, v.schema]));
    return NextResponse.json({
      data: page.map((r) => {
        const answers = Object.fromEntries(
          (r.answers ?? []).map((a) => [a.question_id, a.value]),
        );
        const schema = schemaOf.get(r.form_version_id);
        return buildWebhookPayload({
          eventId: r.id,
          formId: id,
          responseId: r.id,
          submittedAt: r.completed_at ?? "",
          endingId: r.ending_id,
          answers,
          calculations: r.calculations as Record<string, number>,
          consentCertificateId: r.consent_certificates?.id,
          shownLabels: schema
            ? labelsForResponse({
                schema,
                answers,
                hidden: r.hidden_fields,
                completedAt: r.completed_at,
                seed: r.random_seed,
              })
            : {},
        });
      }),
      next_cursor:
        (rows?.length ?? 0) > query.data.limit && last?.completed_at
          ? Buffer.from(`${last.completed_at}|${last.id}`).toString("base64url")
          : null,
    });
  });
}

// Other methods: 405 with Allow and the rate-limit headers (QA FC15-04).
const notAllowed = methodNotAllowed(["GET"]);
export const POST = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
