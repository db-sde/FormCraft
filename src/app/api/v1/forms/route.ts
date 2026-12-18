import { NextResponse, type NextRequest } from "next/server";
import { apiError, withApiKey, methodNotAllowed } from "../shared";
import { availabilityOf } from "@/domains/forms/availability";
import { everLive, publishStateFrom } from "@/domains/forms/queries";
import { customDomainOf } from "@/domains/domains/custom-domains";

/**
 * The workspace's forms, most recently changed first, each saying whether
 * it's live (`published`). `?archived=true` lists archived forms instead,
 * `all` both (developer spec item 4); the default is `false`. Unpublished
 * forms are listed too, so a restored form (which comes back
 * unpublished) never drops out of every list (QA FC15-19).
 *
 * For pickers such as the WordPress plugin (P1 spec 6), each form also
 * has `name`, `slug`, `status` (draft, live, closed, scheduled,
 * unpublished or archived), `url` (on the workspace's custom domain when
 * it has one) and `updated_at`; `?search=` matches the name and
 * `?limit=` (1–200) caps the list.
 */
export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const archived = params.get("archived") ?? "false";
  const search = (params.get("search") ?? "").trim();
  const limitRaw = params.get("limit");
  return withApiKey(request, "forms:read", async (caller, admin) => {
    // Checked after the key, so the reply carries the rate-limit headers
    // like any other (QA FC15-04).
    if (!["true", "false", "all"].includes(archived)) {
      return apiError("invalid_request", "archived must be true, false or all.", 400);
    }
    if (search.length > 100) {
      return apiError("invalid_request", "search can be up to 100 characters.", 400);
    }
    const limit = limitRaw === null ? 200 : Number(limitRaw);
    if (!Number.isInteger(limit) || limit < 1 || limit > 200) {
      return apiError(
        "invalid_request",
        "limit must be a whole number from 1 to 200.",
        400,
      );
    }
    // ilike's own wildcards are matched literally.
    const pattern = `%${search.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    const columns =
      "id, title, slug, updated_at, archived_at, opens_at, closes_at, staff_paused_at";
    type Row = {
      id: string;
      title: string;
      slug: string;
      updated_at: string;
      archived_at: string | null;
      opens_at: string | null;
      closes_at: string | null;
      staff_paused_at: string | null;
    };
    const listed: Row[] = [];
    if (archived !== "true") {
      let query = admin
        .from("forms")
        .select(columns)
        .eq("workspace_id", caller.workspaceId)
        .is("deleted_at", null)
        .is("archived_at", null);
      if (search) query = query.ilike("title", pattern);
      const { data, error } = await query
        .order("updated_at", { ascending: false })
        .limit(limit);
      if (error) throw error;
      listed.push(...((data ?? []) as Row[]));
    }
    if (archived !== "false" && listed.length < limit) {
      let query = admin
        .from("forms")
        .select(columns)
        .eq("workspace_id", caller.workspaceId)
        .is("deleted_at", null)
        .not("archived_at", "is", null);
      if (search) query = query.ilike("title", pattern);
      const { data, error } = await query
        .order("archived_at", { ascending: false })
        .limit(limit - listed.length);
      if (error) throw error;
      listed.push(...((data ?? []) as Row[]));
    }
    const versions = new Map<string, string[]>();
    if (listed.length > 0) {
      const { data, error } = await admin
        .from("form_versions")
        .select("form_id, status, published_at")
        .in("status", ["published", "archived"])
        .in(
          "form_id",
          listed.map((f) => f.id),
        );
      if (error) throw error;
      for (const v of (data ?? []).filter(everLive)) {
        versions.set(v.form_id, [...(versions.get(v.form_id) ?? []), v.status]);
      }
    }
    const host = await customDomainOf(admin, caller.workspaceId);
    const appUrl = (process.env.NEXT_PUBLIC_APP_URL ?? request.nextUrl.origin).replace(
      /\/$/,
      "",
    );
    const now = new Date();
    return NextResponse.json({
      forms: listed.map((f) => {
        const states = versions.get(f.id) ?? [];
        const published = states.includes("published");
        return {
          id: f.id,
          title: f.title,
          name: f.title,
          slug: f.slug,
          archived: f.archived_at !== null,
          published,
          status: statusOf(f, published, states, now),
          url: host ? `https://${host}/${f.slug}` : `${appUrl}/f/${f.slug}`,
          updated_at: f.updated_at,
        };
      }),
    });
  });
}

/** One word for where a form stands. A response cap isn't counted here
 * (that needs every form's responses): a full form still says live. */
function statusOf(
  form: {
    archived_at: string | null;
    opens_at: string | null;
    closes_at: string | null;
    staff_paused_at: string | null;
  },
  published: boolean,
  versionStates: string[],
  now: Date,
): "archived" | "draft" | "unpublished" | "live" | "closed" | "scheduled" {
  if (form.archived_at) return "archived";
  if (!published)
    return publishStateFrom(versionStates) === "unpublished" ? "unpublished" : "draft";
  const availability = availabilityOf(
    {
      pausedByStaff: form.staff_paused_at !== null,
      opensAt: form.opens_at,
      closesAt: form.closes_at,
      closedMessage: null,
      responseCap: null,
      fullMessage: null,
    },
    0,
    now,
  );
  if (availability.open) return "live";
  return availability.reason === "scheduled" ? "scheduled" : "closed";
}

// Other methods: 405 with Allow and the rate-limit headers (QA FC15-04).
const notAllowed = methodNotAllowed(["GET"]);
export const POST = notAllowed;
export const PUT = notAllowed;
export const PATCH = notAllowed;
export const DELETE = notAllowed;
