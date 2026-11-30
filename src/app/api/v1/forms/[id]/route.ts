import { publishedVersionNumber } from "@/domains/forms/versions/history";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { apiError, withApiKey, methodNotAllowed } from "../../shared";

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
      .select("id, title, slug, created_at, updated_at")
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
    return NextResponse.json({
      ...form,
      published: version
        ? {
            // Numbered as Version history does: the first publish is 1.
            version:
              (await publishedVersionNumber(admin, id, version.id)) ??
              version.version_number,
            published_at: version.published_at,
            schema: version.schema,
          }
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
