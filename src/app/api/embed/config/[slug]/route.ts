import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { checkAvailability } from "@/domains/forms/availability";
import { getWorkspacePlan, hasFeature } from "@/domains/billing/entitlements";
import { readExitConfig, type ExitConfig } from "@/domains/forms/exit-intent";

const SLUG = /^[a-z0-9][a-z0-9-]{0,80}$/;

export type EmbedConfigResponse = {
  /** live: taking responses; closed: closed, full or taken down;
   * scheduled: not open yet; missing: no such live form. */
  status: "live" | "closed" | "scheduled" | "missing";
  /** Exit-intent settings (P3 spec 52), or null when the plan doesn't
   * include them: the embed then opens on a click only. */
  exit: ExitConfig | null;
};

const HEADERS = {
  // Shared caches keep it a minute (a saved change reaches sites within
  // one), browsers not at all; a slow origin is covered for 10 minutes.
  "cache-control": "public, max-age=0, s-maxage=60, stale-while-revalidate=600",
  "access-control-allow-origin": "*",
  "cross-origin-resource-policy": "cross-origin",
};

/**
 * The embed script's settings for one form (P3 spec 52): only what any
 * site embedding it needs (its status and exit-intent settings), never
 * member data or answers. Public, cached and the same for everyone.
 */
export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const missing = (): NextResponse =>
    NextResponse.json({ status: "missing", exit: null } satisfies EmbedConfigResponse, {
      headers: HEADERS,
    });
  if (!SLUG.test(slug)) return missing();
  const admin = createAdminClient();
  const { data: form } = await admin
    .from("forms")
    .select("id, workspace_id, embed_config, form_versions!inner(status)")
    .eq("slug", slug)
    .eq("form_versions.status", "published")
    .is("deleted_at", null)
    .maybeSingle();
  if (!form) return missing();
  const [availability, plan] = await Promise.all([
    checkAvailability(admin, form.id),
    getWorkspacePlan(admin, form.workspace_id),
  ]);
  const body: EmbedConfigResponse = {
    status: availability.open
      ? "live"
      : availability.reason === "scheduled"
        ? "scheduled"
        : "closed",
    exit: hasFeature(plan.entitlements, "exit_intent")
      ? readExitConfig(form.embed_config)
      : null,
  };
  return NextResponse.json(body, { headers: HEADERS });
}
