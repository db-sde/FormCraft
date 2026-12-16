import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { buildWebhookPayload } from "@/domains/webhooks";
import { apiError, withApiKey, methodNotAllowed } from "../../shared";
import { apiActorName, wantsPermanent } from "../../delete-shared";
import { audit } from "@/domains/audit/log";
import {
  DAY_MS,
  deleteResponseForever,
  TRASH_DAYS,
  trashResponses,
} from "@/domains/trash";
import { labelsForResponse } from "@/domains/responses/results";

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
        "id, form_id, completed_at, ending_id, status, calculations, form_version_id, hidden_fields, random_seed, answers(question_id, value), forms!inner(workspace_id, confidential), consent_certificates(id)",
      )
      .eq("id", id)
      // Test responses (P3 spec 55) stay out of the API, as from its list.
      .eq("is_test", false)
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
    const answers = Object.fromEntries(
      (r.answers ?? []).map((a) => [a.question_id, a.value]),
    );
    const { data: version } = await admin
      .from("form_versions")
      .select("schema")
      .eq("id", r.form_version_id)
      .single();
    return NextResponse.json(
      buildWebhookPayload({
        eventId: r.id,
        formId: r.form_id,
        responseId: r.id,
        submittedAt: r.completed_at ?? "",
        endingId: r.ending_id,
        answers,
        calculations: r.calculations as Record<string, number>,
        consentCertificateId: r.consent_certificates?.id,
        // Choice labels as shown (P1 spec 14).
        shownLabels: version
          ? labelsForResponse({
              schema: version.schema,
              answers,
              hidden: r.hidden_fields,
              completedAt: r.completed_at,
              seed: r.random_seed,
            })
          : {},
      }),
    );
  });
}

/**
 * Deletes a response (P1 spec 11): to Trash for 30 days, or for good
 * with `?permanent=true` (one already in Trash too). Needs
 * responses:write.
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const permanent = wantsPermanent(request);
  return withApiKey(request, "responses:write", async (caller, admin) => {
    if (!z.string().uuid().safeParse(id).success)
      return apiError("not_found", "Response not found.", 404);
    if (permanent) {
      const gone = await deleteResponseForever(admin, caller.workspaceId, id);
      if (!gone) return apiError("not_found", "Response not found.", 404);
      await audit(admin, {
        workspaceId: caller.workspaceId,
        actorId: null,
        action: "response.deleted_forever",
        target: { type: "response", id },
        metadata: { via: "api", keyId: caller.keyId },
      });
      return NextResponse.json({ id, deleted: true, permanent: true });
    }
    const { data: r } = await admin
      .from("responses")
      .select("id, form_id, forms!inner(workspace_id)")
      .eq("id", id)
      .eq("forms.workspace_id", caller.workspaceId)
      .maybeSingle();
    if (!r) return apiError("not_found", "Response not found.", 404);
    const result = await trashResponses(admin, {
      workspaceId: caller.workspaceId,
      formId: r.form_id,
      responseIds: [id],
      actor: { userId: null, name: await apiActorName(admin, caller.keyId) },
    });
    if (!result.ok || result.count === 0)
      return apiError("not_found", "Response not found.", 404);
    await audit(admin, {
      workspaceId: caller.workspaceId,
      actorId: null,
      action: "response.deleted",
      target: { type: "response", id },
      metadata: {
        via: "api",
        keyId: caller.keyId,
        formId: r.form_id,
        trashItemId: result.itemId,
      },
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
const notAllowed = methodNotAllowed(["GET", "DELETE"]);
export const POST = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
