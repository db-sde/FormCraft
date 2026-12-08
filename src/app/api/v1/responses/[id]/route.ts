import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { buildWebhookPayload } from "@/domains/webhooks";
import { apiError, withApiKey, methodNotAllowed } from "../../shared";

/** One completed response, in the delivery shape. */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return withApiKey(request, "responses:read", async (caller, admin) => {
    // Checked after the key, so a malformed id can't skip it (QA FC16-A01).
    if (!z.string().uuid().safeParse(id).success)
      return apiError("not_found", "Response not found.", 404);
    const { data: r } = await admin
      .from("responses")
      .select(
        "id, form_id, completed_at, ending_id, status, calculations, answers(question_id, value), forms!inner(workspace_id, confidential)",
      )
      .eq("id", id)
      .maybeSingle();
    if (
      !r ||
      r.status !== "completed" ||
      (r.forms as { workspace_id: string }).workspace_id !== caller.workspaceId
    ) {
      return apiError("not_found", "Response not found.", 404);
    }
    // Confidential feedback (F-30): individual responses never leave.
    if ((r.forms as { confidential: unknown }).confidential) {
      return apiError("confidential", "This form's responses are confidential.", 403);
    }
    return NextResponse.json(
      buildWebhookPayload({
        eventId: r.id,
        formId: r.form_id,
        responseId: r.id,
        submittedAt: r.completed_at ?? "",
        endingId: r.ending_id,
        answers: Object.fromEntries(
          (r.answers ?? []).map((a) => [a.question_id, a.value]),
        ),
        calculations: r.calculations as Record<string, number>,
      }),
    );
  });
}

// Other methods: 405 with Allow and the rate-limit headers (QA FC15-04).
const notAllowed = methodNotAllowed(["GET"]);
export const POST = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
