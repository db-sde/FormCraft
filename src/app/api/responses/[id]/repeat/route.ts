import { z } from "zod";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { hitRateLimit } from "@/domains/abuse";
import { checkRepeatEarly } from "@/domains/responses/queries";
import { isWorkspaceMemberVisit } from "@/lib/auth/member-visit";
import { createAdminClient } from "@/lib/supabase/admin";
import { apiError, getClientIp, readJsonBody, writeDenied } from "../../shared";

/**
 * Duplicate blocking, "Same answer" (P1 spec 8): asked once the
 * respondent moves past the matched question, so a repeat learns early.
 * The answer to that question is the only thing sent; the submit checks
 * again and is the one that counts.
 */
const Body = z.object({
  value: z.union([z.string().max(2000), z.number()]),
});

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const parsed = Body.safeParse(await readJsonBody(request));
  if (!z.string().uuid().safeParse(id).success || !parsed.success)
    return apiError("invalid_body", "Invalid request.", 400);
  const admin = createAdminClient();
  const limit = await hitRateLimit(
    admin,
    `repeat:${getClientIp(request)}:${id}`,
    20,
    600_000,
  );
  if (!limit.allowed) return apiError("rate_limited", "Too many requests.", 429);
  // Only the browser that started it may ask (QA FC4-14).
  const denied = await writeDenied(request, admin, id);
  if (denied) return denied;
  const result = await checkRepeatEarly(admin, id, parsed.data.value, (workspaceId) =>
    isWorkspaceMemberVisit(admin, workspaceId),
  );
  return result.duplicate
    ? NextResponse.json(
        { error: { code: "duplicate_response", message: result.message } },
        { status: 409 },
      )
    : NextResponse.json({ duplicate: false });
}
