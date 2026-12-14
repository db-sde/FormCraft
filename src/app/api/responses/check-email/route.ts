import { z } from "zod";
import { NextResponse, type NextRequest } from "next/server";
import { hitRateLimit } from "@/domains/abuse";
import { parseFormSchema } from "@/domains/forms/schema";
import { resolveEntitlements } from "@/domains/billing/entitlements";
import { emailChecksOf } from "@/domains/leads/checks";
import { checkEmail } from "@/domains/leads/email-checks";
import { createAdminClient } from "@/lib/supabase/admin";
import { apiError, getClientIp } from "../shared";

const Body = z.object({
  formId: z.string().uuid(),
  questionId: z.string().min(1).max(64),
  email: z.string().max(320),
  /** Look the domain's mail server up even with no mail check on, so a
   * typo suggestion can be dropped for a domain that's real. */
  probe: z.boolean().optional(),
});

/**
 * An email question's lead checks (P2 spec 5), run when the respondent
 * leaves the field: the published form's own settings and the
 * workspace's plan, never the browser's. A mail-server lookup that takes
 * longer than 1.5 seconds lets the address through. 30 a minute per
 * address. Under /api/responses/ so it works on custom domains too (the
 * spec's /api/f/{formId}/check-email). The submit checks again.
 */
export async function POST(request: NextRequest) {
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return apiError("invalid_body", "Invalid request.", 400);
  const { formId, questionId, email, probe } = parsed.data;
  const admin = createAdminClient();
  const ip = getClientIp(request);
  if (!(await hitRateLimit(admin, `check-email:${ip}`, 30, 60_000)).allowed) {
    return apiError("rate_limited", "Too many requests.", 429);
  }
  const { data: live } = await admin
    .from("form_versions")
    .select(
      "schema, forms!inner(deleted_at, workspaces!inner(entitlement_overrides, plans!workspaces_plan_id_fkey(entitlements)))",
    )
    .eq("form_id", formId)
    .eq("status", "published")
    .is("forms.deleted_at", null)
    .maybeSingle();
  if (!live) return apiError("not_found", "Form not found.", 404);

  const question = parseFormSchema(live.schema).questions.find(
    (q) => q.id === questionId,
  );
  if (!question || question.type !== "email") {
    return apiError("not_found", "Question not found.", 404);
  }
  const ws = (
    live.forms as unknown as {
      workspaces: {
        entitlement_overrides: unknown;
        plans: { entitlements: unknown } | null;
      };
    }
  ).workspaces;
  const pro = resolveEntitlements(
    ws.plans?.entitlements,
    ws.entitlement_overrides as never,
  ).lead_checks;

  const outcome = await checkEmail(admin, email, emailChecksOf(question), {
    pro,
    probe,
  });
  return NextResponse.json(
    outcome.ok
      ? { ok: true, hasMail: outcome.hasMail }
      : { ok: false, reason: outcome.reason, message: outcome.message },
    { headers: { "Cache-Control": "no-store" } },
  );
}
