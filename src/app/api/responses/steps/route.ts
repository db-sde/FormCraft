import type { NextRequest } from "next/server";
import { NextResponse, after } from "next/server";
import { hitRateLimit } from "@/domains/abuse";
import {
  StepBatch,
  placeStepEvents,
  type StoredStepEvent,
} from "@/domains/analytics/steps-ingest";
import { NON_ANSWERABLE_TYPES } from "@/domains/forms/schema/question-types";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { isLikelyBot } from "@/lib/http/bots";
import { apiError, getClientIp, readJsonBody } from "../shared";

type Admin = ReturnType<typeof createAdminClient>;

const VERSION_CACHE_MS = 60_000;
type VersionInfo = { formId: string; workspaceId: string; questionIds: Set<string> };
const versionCache = new Map<string, { info: VersionInfo | null; expires: number }>();

/** A published (or once-published) version: its form, workspace and
 * answerable question ids, cached briefly since every batch asks. */
async function versionInfo(admin: Admin, versionId: string): Promise<VersionInfo | null> {
  const hit = versionCache.get(versionId);
  if (hit && hit.expires > Date.now()) return hit.info;
  const { data } = await admin
    .from("form_versions")
    .select("form_id, status, schema, forms!inner(workspace_id)")
    .eq("id", versionId)
    .maybeSingle();
  const questions = (
    data?.schema as { questions?: { id?: unknown; type?: unknown }[] } | null
  )?.questions;
  const info =
    data && data.status !== "draft" && Array.isArray(questions)
      ? {
          formId: data.form_id,
          workspaceId: (data.forms as unknown as { workspace_id: string }).workspace_id,
          questionIds: new Set(
            questions
              .filter(
                (q) =>
                  typeof q.id === "string" &&
                  typeof q.type === "string" &&
                  !NON_ANSWERABLE_TYPES.has(q.type),
              )
              .map((q) => q.id as string),
          ),
        }
      : null;
  if (versionCache.size > 500) versionCache.clear();
  versionCache.set(versionId, { info, expires: Date.now() + VERSION_CACHE_MS });
  return info;
}

/** A signed-in member of the form's workspace looking at their own form:
 * not counted (only checked when the browser has a session cookie). */
async function isOwnVisit(request: NextRequest, admin: Admin, workspaceId: string) {
  if (!request.cookies.getAll().some((c) => /^sb-.*-auth-token/.test(c.name)))
    return false;
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;
  const { data } = await admin
    .from("workspace_members")
    .select("id")
    .eq("workspace_id", workspaceId)
    .eq("user_id", user.id)
    .maybeSingle();
  return !!data;
}

/**
 * Summary's per-question reach (migration 66) counts a response as having
 * reached a question it was shown: a question_viewed event carrying the
 * response id. Recorded for this form's own responses only.
 */
async function recordReach(
  admin: ReturnType<typeof createAdminClient>,
  batch: StepBatch,
  events: StoredStepEvent[],
) {
  const viewed = [...new Set(events.filter((e) => e.kind === "view").map((e) => e.q!))];
  if (!batch.responseId || viewed.length === 0) return;
  const { data: owned } = await admin
    .from("responses")
    .select("id")
    .eq("id", batch.responseId)
    .eq("form_id", batch.formId)
    .eq("is_preview", false)
    .maybeSingle();
  if (!owned) return;
  const { error } = await admin.from("analytics_events").insert(
    viewed.map((questionId) => ({
      form_id: batch.formId,
      event_type: "question_viewed",
      session_id: batch.responseId!,
      metadata: { questionId },
    })),
  );
  if (error) {
    console.error(
      JSON.stringify({
        event: "step_reach_failed",
        formId: batch.formId,
        error: error.message,
      }),
    );
  }
}

/**
 * Step events from the public form (Formflow features, stage 1): which
 * question a session saw, answered or skipped, for how long, and whether
 * it reached an ending. Ids and times only, never answers. Accepted for
 * a published version of the form and its own questions; bots and the
 * form's own members aren't counted. Stored after the reply, so the
 * respondent never waits, and never fails the form.
 */
export async function POST(request: NextRequest) {
  const parsed = StepBatch.safeParse(await readJsonBody(request));
  if (!parsed.success) return apiError("invalid_body", "Invalid request.", 400);
  if (isLikelyBot(request.headers.get("user-agent"))) {
    return new NextResponse(null, { status: 204 });
  }
  const batch = parsed.data;
  const admin = createAdminClient();
  // About 120 events a session a minute (a batch is at most 40), and a
  // ceiling per address and form.
  for (const [key, limit, windowMs] of [
    [`steps-session:${batch.sessionId}`, 30, 60 * 1000],
    [`steps:${getClientIp(request)}:${batch.formId}`, 600, 10 * 60 * 1000],
  ] as const) {
    if (!(await hitRateLimit(admin, key, limit, windowMs)).allowed)
      return apiError("rate_limited", "Too many events.", 429);
  }

  const info = await versionInfo(admin, batch.versionId);
  if (!info || info.formId !== batch.formId) {
    return apiError("not_found", "Form not found.", 404);
  }
  if (await isOwnVisit(request, admin, info.workspaceId)) {
    return new NextResponse(null, { status: 204 });
  }
  const { startedAt, events } = placeStepEvents(batch, info.questionIds);
  if (events.length === 0) return new NextResponse(null, { status: 204 });

  after(async () => {
    const { error } = await admin.rpc("record_step_events", {
      p_session_id: batch.sessionId,
      p_form_id: batch.formId,
      p_version_id: batch.versionId,
      p_device: batch.device,
      p_classic: batch.classic ?? false,
      p_started_at: startedAt,
      p_events: events,
    });
    if (error) {
      // Analytics never affects respondents.
      console.error(
        JSON.stringify({
          event: "step_events_failed",
          formId: batch.formId,
          error: error.message,
        }),
      );
    }
    await recordReach(admin, batch, events);
  });
  return new NextResponse(null, { status: 204 });
}
