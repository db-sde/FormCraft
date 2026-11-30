import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import {
  createWebhookEndpoint,
  outboundUrlProblem,
  resolvesToDisallowedAddress,
} from "@/domains/webhooks";
import { apiError, withApiKey, methodNotAllowed } from "../shared";
import { audit } from "@/domains/audit";

const Body = z.object({
  formId: z.string().uuid(),
  url: z.string().url().max(2000),
  source: z.enum(["zapier", "make"]).default("zapier"),
});

/**
 * Subscribes to "new completed response" (Zapier / Make REST hooks).
 * The subscription is an ordinary signed webhook endpoint, so it gets
 * the same queue, retries and URL safety checks; it's removed when the
 * Zap is turned off (DELETE) or the key is revoked.
 */
export async function POST(request: NextRequest) {
  return withApiKey(request, "hooks:write", async (caller, admin) => {
    const parsed = Body.safeParse(await request.json().catch(() => null));
    // Only the url wrong: say so by name (QA FC16-A02).
    if (
      !parsed.success &&
      parsed.error.issues.every((issue) => issue.path[0] === "url")
    ) {
      return apiError(
        "invalid_url",
        "url must be a full https:// address, like https://hooks.example.com/formcraft.",
        400,
      );
    }
    if (!parsed.success)
      return apiError(
        "invalid_body",
        'Send formId (a form id) and url (https). source is optional: "zapier" (the default) or "make".',
        400,
      );
    const target = new URL(parsed.data.url);
    if (
      target.protocol !== "https:" ||
      outboundUrlProblem(target) !== null ||
      (await resolvesToDisallowedAddress(target.hostname))
    ) {
      return apiError("invalid_url", "The URL must be public and use HTTPS.", 400);
    }
    const { data: form } = await admin
      .from("forms")
      .select("id")
      .eq("id", parsed.data.formId)
      .eq("workspace_id", caller.workspaceId)
      .is("deleted_at", null)
      .maybeSingle();
    if (!form) return apiError("not_found", "Form not found.", 404);
    const { id } = await createWebhookEndpoint(admin, form.id, parsed.data.url, {
      kind: parsed.data.source,
      apiKeyId: caller.keyId,
    });
    await audit(admin, {
      workspaceId: caller.workspaceId,
      actorId: null,
      action: "api.hook_created",
      target: { type: "webhook", id },
      metadata: { apiKeyId: caller.keyId, source: parsed.data.source, formId: form.id },
    });
    return NextResponse.json({ id }, { status: 201 });
  });
}

// Other methods: 405 with Allow and the rate-limit headers (QA FC15-04).
const notAllowed = methodNotAllowed(["POST"]);
export const GET = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
