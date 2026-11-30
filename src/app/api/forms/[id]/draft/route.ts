import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { needsSecondFactor } from "@/domains/identity/mfa";
import type { FormSchemaV1 } from "@/domains/forms";
import { saveDraft } from "@/app/(form)/forms/[id]/save-draft";
import { sameOriginRequest } from "../same-origin";

const Body = z.object({
  draftVersionId: z.string().uuid(),
  revision: z.number().int().min(0),
  schema: z.unknown(),
});

/**
 * The builder's autosave (see save-draft.ts). A plain request rather
 * than a server action, so the builder can time it out and retry, and
 * it never waits behind the page's other actions (QA FC17-B01, B02).
 * Same answers as the action it replaces, always as 200 JSON except for
 * a bad request or a missing session.
 */
export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!sameOriginRequest(request)) {
    return NextResponse.json({ message: "Not allowed." }, { status: 403 });
  }
  const { id: formId } = await params;
  const body = Body.safeParse(await request.json().catch(() => null));
  if (!z.string().uuid().safeParse(formId).success || !body.success) {
    return NextResponse.json({ message: "Bad request." }, { status: 400 });
  }
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || (await needsSecondFactor(supabase))) {
    return NextResponse.json(
      { message: "Sign in again to keep saving." },
      { status: 401 },
    );
  }
  // The draft, seen through row-level security: it's only found by a
  // member of its workspace, and only an editor's write gets through.
  const { data: draft } = await supabase
    .from("form_versions")
    .select("id, forms!inner(workspace_id)")
    .eq("id", body.data.draftVersionId)
    .eq("form_id", formId)
    .eq("status", "draft")
    .maybeSingle();
  if (!draft) {
    return NextResponse.json({ message: "Form not found." }, { status: 404 });
  }
  const workspaceId = (draft.forms as { workspace_id: string }).workspace_id;
  const result = await saveDraft(
    supabase,
    workspaceId,
    draft.id,
    body.data.revision,
    body.data.schema as FormSchemaV1,
  );
  return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
}

/**
 * What's stored now: `{ revision, schema }`. The builder checks this when
 * it opens, since a page restored by Back can carry an older draft than
 * the server has (QA FC17-B01, run 18).
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id: formId } = await params;
  const versionId = request.nextUrl.searchParams.get("v");
  if (
    !z.string().uuid().safeParse(formId).success ||
    !z.string().uuid().safeParse(versionId).success
  ) {
    return NextResponse.json({ message: "Bad request." }, { status: 400 });
  }
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user || (await needsSecondFactor(supabase))) {
    return NextResponse.json({ message: "Sign in again." }, { status: 401 });
  }
  const { data } = await supabase
    .from("form_versions")
    .select("revision, schema")
    .eq("id", versionId!)
    .eq("form_id", formId)
    .eq("status", "draft")
    .maybeSingle();
  if (!data) return NextResponse.json({ message: "Form not found." }, { status: 404 });
  return NextResponse.json(
    { revision: data.revision, schema: data.schema },
    { headers: { "Cache-Control": "no-store" } },
  );
}
