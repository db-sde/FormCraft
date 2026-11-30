import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { trackEvent } from "@/lib/analytics/track";
import { sameOriginRequest } from "../same-origin";

const Body = z.object({
  eventType: z.enum(["question_added", "form_previewed"]),
  questionType: z.string().max(40).optional(),
});

/**
 * Product events that happen purely in the builder's browser state
 * (they reach the server only via autosave otherwise). Ownership is
 * checked, through row-level security, so events can't be attributed to
 * someone else's form. A plain request rather than a server action, so
 * it never queues ahead of a save (QA FC17-B02).
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!sameOriginRequest(request)) return new NextResponse(null, { status: 403 });
  const { id: formId } = await params;
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!z.string().uuid().safeParse(formId).success || !body.success) {
    return new NextResponse(null, { status: 400 });
  }
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return new NextResponse(null, { status: 401 });
  const { data: form } = await supabase
    .from("forms")
    .select("id")
    .eq("id", formId)
    .maybeSingle();
  if (!form) return new NextResponse(null, { status: 404 });
  trackEvent({
    formId,
    eventType: body.data.eventType,
    actorId: user.id,
    metadata: body.data.questionType
      ? { questionType: body.data.questionType }
      : undefined,
  });
  return new NextResponse(null, { status: 204 });
}
