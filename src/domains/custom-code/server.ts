import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { signingKey } from "@/lib/crypto/keys";
import { audit } from "@/domains/audit/log";
import { featureEnabled } from "@/domains/flags";
import { getWorkspacePlan } from "@/domains/billing/entitlements";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { parseFormSchema } from "@/domains/forms/schema";
import {
  CustomCodeInput,
  PREVIEW_TOKEN_SECONDS,
  hasCode,
  mergeCode,
  readCustomCode,
  type CustomCode,
  type EffectiveCode,
} from "./rules";
import { scanCode, type ScanHit } from "./scan";

type Client = SupabaseClient<Database>;

// --- the builder's draft preview ------------------------------------------

function previewSignature(formId: string, expires: number): string {
  return createHmac("sha256", signingKey("html-block-preview"))
    .update(`${formId}.${expires}`)
    .digest("base64url");
}

/** The query that lets the builder show a draft's HTML blocks for a
 * while: `e` (expiry, seconds) and `t` (signature). */
export function previewQuery(formId: string, now = Date.now()): string {
  const expires = Math.floor(now / 1000) + PREVIEW_TOKEN_SECONDS;
  return `e=${expires}&t=${previewSignature(formId, expires)}`;
}

export function validPreviewQuery(
  formId: string,
  e: string | null,
  t: string | null,
  now = Date.now(),
): boolean {
  if (!e || !t || !/^\d{9,11}$/.test(e)) return false;
  const expires = Number(e);
  if (expires * 1000 < now) return false;
  const expected = Buffer.from(previewSignature(formId, expires));
  const given = Buffer.from(t);
  return expected.length === given.length && timingSafeEqual(expected, given);
}

// --- what a form page runs --------------------------------------------------

/** The HTML blocks in a schema, by id. */
export function htmlBlocks(schema: FormSchemaV1) {
  const found: Extract<
    NonNullable<FormSchemaV1["questions"][number]["blocks"]>[number],
    { kind: "html" }
  >[] = [];
  for (const holder of [...schema.questions, ...schema.endings]) {
    for (const block of holder.blocks ?? []) {
      if (block.kind === "html") found.push(block);
    }
  }
  return found;
}

/** Whether a workspace may run custom code and HTML blocks now: its plan
 * and the staff switch (for everyone or this workspace). */
export async function customCodeAllowed(admin: Client, workspaceId: string) {
  const [{ entitlements }, on] = await Promise.all([
    getWorkspacePlan(admin, workspaceId),
    featureEnabled("custom_code", workspaceId, admin),
  ]);
  return entitlements.custom_code && on;
}

export type PageCode = {
  /** Head and body code: null on a form that takes payments. */
  page: { head: string; bodyEnd: string } | null;
  afterSubmit: string;
};

export type PublicCustomCode = {
  /** HTML blocks show (the plan has them, staff haven't turned them off). */
  blocks: boolean;
  /** The owner's code for this page, or null. */
  code: PageCode | null;
};

const NONE: PublicCustomCode = { blocks: false, code: null };

/**
 * What a published form's page runs of the owner's code (P2 spec 7).
 * HTML blocks: on a plan with custom code, unless staff turned it off
 * (for everyone, the workspace or the form). Head, body and after-submit
 * code: also only on the workspace's own custom domain (`onCustomDomain`,
 * the page has checked it's this workspace's), and head and body code
 * never on a form that takes payments.
 */
export async function publicCustomCode(
  admin: Client,
  input: {
    formId: string;
    workspaceId: string;
    /** The plan has custom code (entitlements.custom_code). */
    planAllows: boolean;
    onCustomDomain: boolean;
    /** The schema has an HTML block. */
    hasBlocks: boolean;
  },
): Promise<PublicCustomCode> {
  if (!input.planAllows || (!input.hasBlocks && !input.onCustomDomain)) return NONE;
  const [{ data: form }, on] = await Promise.all([
    admin
      .from("forms")
      .select("custom_code, custom_code_off_at, payment_config")
      .eq("id", input.formId)
      .maybeSingle(),
    featureEnabled("custom_code", input.workspaceId, admin),
  ]);
  if (!form || form.custom_code_off_at || !on) return NONE;
  if (!input.onCustomDomain) return { blocks: true, code: null };
  const { data: workspace } = await admin
    .from("workspaces")
    .select("custom_code")
    .eq("id", input.workspaceId)
    .maybeSingle();
  const code = mergeCode(
    readCustomCode(form.custom_code),
    readCustomCode(workspace?.custom_code),
  );
  return {
    blocks: true,
    code: code ? pageCode(code, form.payment_config !== null) : null,
  };
}

export function pageCode(code: EffectiveCode, takesPayments: boolean): PageCode | null {
  const page =
    !takesPayments && (code.head || code.bodyEnd)
      ? { head: code.head, bodyEnd: code.bodyEnd }
      : null;
  if (!page && !code.afterSubmit) return null;
  return { page, afterSubmit: code.afterSubmit };
}

// --- saving -----------------------------------------------------------------

/** A short line diff for the audit log: lines added and removed, with
 * the first few of each. */
export function codeDiff(before: string, after: string) {
  const a = before.split("\n").map((l) => l.trimEnd());
  const b = after.split("\n").map((l) => l.trimEnd());
  const removed = a.filter((l) => l.trim() && !b.includes(l));
  const added = b.filter((l) => l.trim() && !a.includes(l));
  const show = (lines: string[], sign: string) =>
    lines
      .slice(0, 5)
      .map((l) => `${sign} ${l.trim().slice(0, 120)}`)
      .join("\n");
  return {
    added: added.length,
    removed: removed.length,
    text: [show(removed, "-"), show(added, "+")]
      .filter(Boolean)
      .join("\n")
      .slice(0, 1500),
  };
}

const PARTS = [
  ["head", "head"],
  ["bodyEnd", "body_end"],
  ["afterSubmit", "after_submit"],
] as const;

/** The scan's matches for a piece of code, as flags for staff. */
async function recordFlags(
  admin: Client,
  rows: {
    workspace_id: string;
    form_id: string | null;
    part: "head" | "body_end" | "after_submit" | "html_block";
    block_id?: string | null;
    hits: ScanHit[];
  }[],
) {
  const inserts = rows.flatMap((r) =>
    r.hits.map((hit) => ({
      workspace_id: r.workspace_id,
      form_id: r.form_id,
      part: r.part,
      block_id: r.block_id ?? null,
      pattern: hit.pattern,
      excerpt: hit.excerpt.slice(0, 300),
    })),
  );
  if (inserts.length === 0) return;
  // A flag still open for the same thing isn't added twice.
  const { data: open } = await admin
    .from("custom_code_flags")
    .select("form_id, part, block_id, pattern")
    .eq("workspace_id", inserts[0].workspace_id)
    .is("reviewed_at", null);
  const key = (f: {
    form_id: string | null;
    part: string;
    block_id: string | null;
    pattern: string;
  }) => [f.form_id ?? "", f.part, f.block_id ?? "", f.pattern].join("|");
  const seen = new Set((open ?? []).map(key));
  const fresh = inserts.filter((i) => !seen.has(key(i)));
  if (fresh.length) await admin.from("custom_code_flags").insert(fresh);
}

export type SaveResult =
  { ok: true; code: CustomCode; flagged: boolean } | { ok: false; message: string };

/**
 * Saves a form's or a workspace's custom code (the caller has checked
 * the person may), scans it, and records the change with a diff in the
 * workspace's audit log. Service role: members can't write it
 * themselves (migration 130).
 */
export async function saveCustomCode(
  admin: Client,
  target: { workspaceId: string; formId: string | null; formTitle?: string },
  actorId: string,
  input: unknown,
): Promise<SaveResult> {
  const parsed = CustomCodeInput.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "That code couldn't be saved.",
    };
  }
  const next = parsed.data;
  const { data: row } = target.formId
    ? await admin
        .from("forms")
        .select("custom_code")
        .eq("id", target.formId)
        .eq("workspace_id", target.workspaceId)
        .maybeSingle()
    : await admin
        .from("workspaces")
        .select("custom_code")
        .eq("id", target.workspaceId)
        .maybeSingle();
  if (!row) return { ok: false, message: "That form couldn't be found." };
  const before = readCustomCode(row.custom_code);
  const code: CustomCode = {
    ...next,
    allowedHosts: [...new Set(next.allowedHosts)].sort(),
    updatedAt: new Date().toISOString(),
    updatedBy: actorId,
  };
  const value = (
    hasCode(code) || code.allowedHosts.length || !code.useWorkspaceCode ? code : null
  ) as Json;
  const { error } = target.formId
    ? await admin
        .from("forms")
        .update({ custom_code: value })
        .eq("id", target.formId)
        .eq("workspace_id", target.workspaceId)
    : await admin
        .from("workspaces")
        .update({ custom_code: value })
        .eq("id", target.workspaceId);
  if (error) return { ok: false, message: "Couldn't save the code." };

  // One audit entry per part that changed, with its diff.
  for (const [key, part] of PARTS) {
    const was = before?.[key] ?? "";
    if (was === code[key]) continue;
    const diff = codeDiff(was, code[key]);
    await audit(admin, {
      workspaceId: target.workspaceId,
      actorId,
      action: "custom_code.changed",
      target: target.formId
        ? { type: "form", id: target.formId }
        : { type: "workspace", id: target.workspaceId },
      metadata: {
        part,
        title: target.formTitle ?? null,
        scope: target.formId ? "form" : "workspace",
        lines_added: diff.added,
        lines_removed: diff.removed,
        diff: diff.text,
      },
    });
  }
  const hostsBefore = (before?.allowedHosts ?? []).join(" ");
  const hostsAfter = code.allowedHosts.join(" ");
  if (
    hostsBefore !== hostsAfter ||
    (before?.useWorkspaceCode ?? true) !== code.useWorkspaceCode
  ) {
    await audit(admin, {
      workspaceId: target.workspaceId,
      actorId,
      action: "custom_code.changed",
      target: target.formId
        ? { type: "form", id: target.formId }
        : { type: "workspace", id: target.workspaceId },
      metadata: {
        part: "settings",
        title: target.formTitle ?? null,
        scope: target.formId ? "form" : "workspace",
        allowed_domains: hostsAfter.slice(0, 1000),
        use_workspace_code: code.useWorkspaceCode,
      },
    });
  }

  const scans = PARTS.map(([key, part]) => ({
    workspace_id: target.workspaceId,
    form_id: target.formId,
    part,
    hits:
      code[key] !== (before?.[key] ?? "") ? scanCode(code[key], code.allowedHosts) : [],
  }));
  await recordFlags(admin, scans).catch(() => undefined);
  return { ok: true, code, flagged: scans.some((s) => s.hits.length > 0) };
}

/** Scans a form's HTML blocks when it's published; matches are flagged
 * for staff. Never blocks the publish. */
export async function scanHtmlBlocks(
  admin: Client,
  workspaceId: string,
  formId: string,
  schema: FormSchemaV1,
): Promise<void> {
  const rows = htmlBlocks(schema).map((block) => ({
    workspace_id: workspaceId,
    form_id: formId,
    part: "html_block" as const,
    block_id: block.id,
    hits: scanCode(block.code),
  }));
  await recordFlags(admin, rows).catch(() => undefined);
}

/** After a publish: scans the live version's HTML blocks. */
export async function scanPublishedBlocks(
  admin: Client,
  workspaceId: string,
  formId: string,
): Promise<void> {
  const { data } = await admin
    .from("form_versions")
    .select("schema")
    .eq("form_id", formId)
    .eq("status", "published")
    .maybeSingle();
  if (!data) return;
  try {
    await scanHtmlBlocks(admin, workspaceId, formId, parseFormSchema(data.schema));
  } catch {
    // Never fails a publish.
  }
}

/** The recent custom code changes for the panel's side card. */
export async function recentCodeChanges(
  supabase: Client,
  workspaceId: string,
  target: { type: "form" | "workspace"; id: string },
) {
  const { data } = await supabase
    .from("audit_logs")
    .select("id, action, metadata, created_at, profiles(full_name, email)")
    .eq("workspace_id", workspaceId)
    .in("action", [
      "custom_code.changed",
      "support.custom_code_off",
      "support.custom_code_on",
    ])
    .eq("target_type", target.type)
    .eq("target_id", target.id)
    .order("id", { ascending: false })
    .limit(5);
  return (data ?? []).map((row) => {
    const actor = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
    const meta = (row.metadata ?? {}) as Record<string, unknown>;
    return {
      id: row.id,
      who:
        row.action === "custom_code.changed"
          ? (actor?.full_name ?? actor?.email ?? "Someone")
          : "Haikuform support",
      what: changeLabel(row.action, meta),
      at: row.created_at,
    };
  });
}

function changeLabel(action: string, meta: Record<string, unknown>): string {
  if (action === "support.custom_code_off") return "turned custom code off";
  if (action === "support.custom_code_on") return "turned custom code back on";
  const part = meta.part;
  const added = Number(meta.lines_added ?? 0);
  const removed = Number(meta.lines_removed ?? 0);
  const where =
    part === "head"
      ? "the head code"
      : part === "body_end"
        ? "the body code"
        : part === "after_submit"
          ? "the after-submit code"
          : "the allowed domains";
  if (part === "settings") return "changed the allowed domains or workspace code";
  if (added && !removed) return `added ${where}`;
  if (removed && !added) return `removed ${where}`;
  return `changed ${where}`;
}
