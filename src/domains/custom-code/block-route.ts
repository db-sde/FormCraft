import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { parseFormSchema } from "@/domains/forms/schema";
import { blockDocument, blockHeaders } from "./block-page";
import { customCodeAllowed, htmlBlocks, validPreviewQuery } from "./server";

type Client = SupabaseClient<Database>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const BLOCK_ID = /^[A-Za-z0-9_-]{1,64}$/;

const notFound = () =>
  new Response("Not found", {
    status: 404,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "no-store",
      "x-robots-tag": "noindex, nofollow",
    },
  });

/**
 * Blocks only ever open in a frame: a browser that says it's loading
 * one as a page of its own (Sec-Fetch-Dest: document) gets nothing, so
 * a block can't pose as a Haikuform page. Older browsers send no header.
 */
export function openedAsPage(request: Request): boolean {
  const dest = request.headers.get("sec-fetch-dest");
  return dest !== null && dest !== "iframe" && dest !== "frame";
}

export const blockNotFound = notFound;

/** A form's embed sites (null: any), for where its blocks may be framed. */
async function frameAncestors(admin: Client, formId: string): Promise<string[] | null> {
  const { data } = await admin
    .from("forms")
    .select("embed_origins")
    .eq("id", formId)
    .maybeSingle();
  const origins = (data as { embed_origins?: unknown } | null)?.embed_origins;
  return Array.isArray(origins) && origins.length
    ? origins.filter((o): o is string => typeof o === "string")
    : null;
}

type FormRow = {
  id: string;
  workspace_id: string;
  deleted_at: string | null;
  staff_paused_at: string | null;
  custom_code_off_at: string | null;
};

/** The checks both routes share: the form is there, not turned off by
 * staff, on a plan with custom code, and (on a custom domain) that
 * domain's workspace's. */
async function formServes(
  admin: Client,
  formId: string,
  domainId: string | null,
): Promise<FormRow | null> {
  const { data: form } = await admin
    .from("forms")
    .select("id, workspace_id, deleted_at, staff_paused_at, custom_code_off_at")
    .eq("id", formId)
    .maybeSingle();
  if (!form || form.deleted_at || form.staff_paused_at || form.custom_code_off_at) {
    return null;
  }
  if (domainId) {
    const { data: domain } = await admin
      .from("custom_domains")
      .select("workspace_id, status")
      .eq("id", domainId)
      .maybeSingle();
    if (
      !domain ||
      domain.status !== "verified" ||
      domain.workspace_id !== form.workspace_id
    )
      return null;
  }
  if (!(await customCodeAllowed(admin, form.workspace_id))) return null;
  return form;
}

/** A published block: any version of the form that went live (a resumed
 * response may be on an older one). */
export async function publishedBlock(
  admin: Client,
  versionId: string,
  blockId: string,
  domainId: string | null,
): Promise<Response> {
  if (!UUID.test(versionId) || !BLOCK_ID.test(blockId)) return notFound();
  const { data: version } = await admin
    .from("form_versions")
    .select("form_id, status, schema")
    .eq("id", versionId)
    .maybeSingle();
  if (!version || version.status === "draft") return notFound();
  const form = await formServes(admin, version.form_id, domainId);
  if (!form) return notFound();
  const block = htmlBlocks(parseFormSchema(version.schema)).find((b) => b.id === blockId);
  if (!block) return notFound();
  return new Response(blockDocument(block.code), {
    headers: blockHeaders(await frameAncestors(admin, form.id), false),
  });
}

/** A draft's block, for the builder: only with the signed query the
 * builder was given, and only framed by this site. */
export async function draftBlock(
  admin: Client,
  formId: string,
  blockId: string,
  query: URLSearchParams,
): Promise<Response> {
  if (!UUID.test(formId) || !BLOCK_ID.test(blockId)) return notFound();
  if (!validPreviewQuery(formId, query.get("e"), query.get("t"))) return notFound();
  const form = await formServes(admin, formId, null);
  if (!form) return notFound();
  const { data: draft } = await admin
    .from("form_versions")
    .select("schema")
    .eq("form_id", formId)
    .eq("status", "draft")
    .maybeSingle();
  if (!draft) return notFound();
  const block = htmlBlocks(parseFormSchema(draft.schema)).find((b) => b.id === blockId);
  if (!block) return notFound();
  return new Response(blockDocument(block.code), { headers: blockHeaders([], true) });
}
