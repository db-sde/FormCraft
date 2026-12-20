import { z } from "zod";
import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { hitRateLimit } from "@/domains/abuse";
import { parseFormSchema } from "@/domains/forms/schema";
import { choicesFor } from "@/domains/choice-lists/queries";
import { resolveTestToken } from "@/domains/testing/links";
import { MAX_CHOICES_PER_CALL } from "@/domains/choice-lists/model";
import { apiError, getClientIp } from "../../../../responses/shared";

const Params = z.object({
  formId: z.string().uuid(),
  questionId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
});
const Query = z.object({
  /** A version's id, or "draft" (the builder's Preview: members only). */
  version: z.union([z.string().uuid(), z.literal("draft")]),
  parent: z.array(z.string().min(1).max(200)).max(3),
  /** A test link's token: its draft version by id (HF-118). */
  test: z.string().max(64).optional(),
});

/**
 * Dependent dropdowns (P3 spec 57): a level's choices under the values
 * picked above it, `?version=…&parent=IN&parent=IN.16`. Public, like any
 * dropdown on a live form; at most 5,000 choices. A live version's
 * answers are cached at the edge (Places a day, lists a minute); a draft
 * (Preview, test links) is never cached. 120 calls a minute per IP per
 * form.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ formId: string; questionId: string }> },
) {
  const p = Params.safeParse(await params);
  const q = Query.safeParse({
    version: request.nextUrl.searchParams.get("version"),
    parent: request.nextUrl.searchParams.getAll("parent"),
    test: request.nextUrl.searchParams.get("test") ?? undefined,
  });
  if (!p.success || !q.success) return apiError("invalid_query", "Invalid request.", 400);

  const admin = createAdminClient();
  const limited = await hitRateLimit(
    admin,
    `choices:${p.data.formId}:${getClientIp(request)}`,
    120,
    60_000,
  );
  if (!limited.allowed) return apiError("rate_limited", "Too many requests.", 429);

  // A draft test link (HF-118): the draft version it serves, by id, for
  // anyone holding a working link to this form.
  const testLink =
    q.data.test && q.data.version !== "draft"
      ? await resolveTestToken(admin, q.data.test).catch(() => null)
      : null;
  const draftByTest =
    testLink !== null &&
    testLink.form_id === p.data.formId &&
    testLink.target === "draft";

  // The draft by name only for the form's members (RLS decides).
  const reader = q.data.version === "draft" ? await createServerSupabaseClient() : admin;
  let query = reader
    .from("form_versions")
    .select("status, schema, forms!inner(workspace_id, deleted_at)")
    .eq("form_id", p.data.formId)
    .is("forms.deleted_at", null);
  query =
    q.data.version === "draft"
      ? query.eq("status", "draft")
      : // A version respondents were served: the live one, or an older
        // one someone is still filling in. A draft by its id only on a
        // draft test link.
        query
          .eq("id", q.data.version)
          .in(
            "status",
            draftByTest ? ["draft", "published", "archived"] : ["published", "archived"],
          );
  const { data: version } = await query.maybeSingle();
  if (!version) return apiError("not_found", "Form not found.", 404);

  const workspaceId = (version.forms as { workspace_id: string }).workspace_id;
  const result = await choicesFor(
    admin,
    workspaceId,
    parseFormSchema(version.schema),
    p.data.questionId,
    q.data.parent,
  ).catch(() => undefined);
  if (result === undefined)
    return apiError("unavailable", "Couldn't load the choices.", 503);
  if (result === null) return apiError("not_found", "No choices here.", 404);

  // Published and archived versions never change: shareable caching.
  const live = version.status !== "draft";
  const seconds = result.places ? 86_400 : 60;
  return NextResponse.json(
    {
      choices: result.choices,
      truncated: result.choices.length >= MAX_CHOICES_PER_CALL,
    },
    {
      headers: {
        "Cache-Control": live
          ? `public, max-age=${result.places ? 3600 : 0}, s-maxage=${seconds}, stale-while-revalidate=${seconds}`
          : "private, no-store",
      },
    },
  );
}
