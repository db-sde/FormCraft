import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import type { Entitlements } from "@/domains/billing/entitlements";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { tokenize } from "@/domains/doc-templates/language";
import { deviceOf, sha256Hex } from "./pdf";
import { BUCKET } from "./engine";
import {
  MAX_PAGES,
  MAX_UPLOAD_BYTES,
  parseSetup,
  setupProblems,
  signerLimitProblem,
  SigningSetup,
  SIGNER_COLORS,
  STATUS_LABEL,
} from "./setup";

/**
 * The owner's side of e-signatures (P3 spec 28): saving a form's
 * signing setup, the fixed PDF it signs, and what the request page and
 * the response's panel show.
 */
type Client = SupabaseClient<Database>;

/** Signers a template places with {{sign.signerN}} tags (no dragging). */
export async function tagSlots(admin: Client, formId: string, templateId: string | null) {
  const slots = new Set<number>();
  if (!templateId) return slots;
  const { data } = await admin
    .from("document_templates")
    .select("html, kind")
    .eq("id", templateId)
    .eq("form_id", formId)
    .maybeSingle();
  if (!data) return slots;
  if (data.kind === "html") {
    for (const t of tokenize(data.html ?? "")) {
      if (t.kind === "sign" && t.role === "sign")
        slots.add(Number(t.signer.replace("signer", "")));
    }
  } else {
    // Word templates: trust the owner (checked again when it's printed).
    for (let i = 1; i <= 10; i += 1) slots.add(i);
  }
  return slots;
}

export async function saveSetup(
  admin: Client,
  input: { formId: string; entitlements: Entitlements; schema: FormSchemaV1 },
  raw: unknown,
): Promise<{ ok: true; setup: SigningSetup } | { ok: false; message: string }> {
  const parsed = SigningSetup.safeParse(raw);
  if (!parsed.success)
    return { ok: false, message: "That setup isn't valid. Reload and try again." };
  const setup = parsed.data;
  const limit = signerLimitProblem(
    setup,
    input.entitlements.signers_per_request as number | null,
  );
  if (limit) return { ok: false, message: limit };
  const questionIds = new Set(input.schema.questions.map((q) => q.id));
  const emailQuestionIds = new Set(
    input.schema.questions
      .filter((q) => q.type === "email" || q.type === "contact_info")
      .map((q) => q.id),
  );
  if (
    setup.source.kind === "generated_document" ||
    setup.source.kind === "pdf_template"
  ) {
    const table =
      setup.source.kind === "generated_document" ? "document_templates" : "pdf_templates";
    const { data } = await admin
      .from(table)
      .select("id")
      .eq("id", setup.source.ref ?? "00000000-0000-0000-0000-000000000000")
      .eq("form_id", input.formId)
      .maybeSingle();
    if (!data) return { ok: false, message: "Pick a document from this form." };
  }
  if (setup.source.kind === "upload" && setup.source.ref) {
    const { data: ws } = await admin
      .from("forms")
      .select("workspace_id")
      .eq("id", input.formId)
      .single();
    if (
      !ws ||
      !setup.source.ref.startsWith(`${ws.workspace_id}/forms/${input.formId}/`)
    ) {
      return { ok: false, message: "Upload the PDF again." };
    }
  }
  const slots =
    setup.source.kind === "generated_document"
      ? await tagSlots(admin, input.formId, setup.source.ref)
      : new Set<number>();
  const problems = setupProblems(setup, {
    questionIds,
    emailQuestionIds,
    tagSlots: slots,
  });
  // A switched-off setup may be unfinished; switched on, it must work.
  if (setup.enabled && problems.length) return { ok: false, message: problems[0] };
  const { error } = await admin
    .from("forms")
    .update({ signing_setup: setup as unknown as Json })
    .eq("id", input.formId);
  if (error) throw error;
  return { ok: true, setup };
}

/** The fixed PDF a form signs: checked, stored privately. */
export async function uploadFixedPdf(
  admin: Client,
  input: { workspaceId: string; formId: string; name: string; bytes: Uint8Array },
): Promise<
  { ok: true; ref: string; name: string; pages: number } | { ok: false; message: string }
> {
  if (input.bytes.byteLength > MAX_UPLOAD_BYTES)
    return { ok: false, message: "The PDF is over 20 MB." };
  const head = Buffer.from(input.bytes.slice(0, 5)).toString("latin1");
  if (head !== "%PDF-") return { ok: false, message: "That file isn't a PDF." };
  const { PDFDocument } = await import("pdf-lib");
  let pages = 0;
  try {
    const doc = await PDFDocument.load(input.bytes, { updateMetadata: false });
    pages = doc.getPageCount();
  } catch (error) {
    const locked = /encrypt/i.test(String(error));
    return {
      ok: false,
      message: locked
        ? "This PDF is locked with a password. Upload one without a password."
        : "This PDF couldn't be read.",
    };
  }
  if (pages > MAX_PAGES)
    return { ok: false, message: `The PDF has more than ${MAX_PAGES} pages.` };
  const ref = `${input.workspaceId}/forms/${input.formId}/${randomUUID()}.pdf`;
  const { error } = await admin.storage
    .from(BUCKET)
    .upload(ref, input.bytes, { contentType: "application/pdf" });
  if (error) throw error;
  return { ok: true, ref, name: input.name.slice(0, 200) || "Document.pdf", pages };
}

export async function editorSetup(admin: Client, formId: string) {
  const { data } = await admin
    .from("forms")
    .select("signing_setup")
    .eq("id", formId)
    .maybeSingle();
  return parseSetup(data?.signing_setup ?? null);
}

// ---------------------------------------------------------------------
// The request page (screen sign-02) and the response's panel.
// ---------------------------------------------------------------------

export type RequestPageData = NonNullable<Awaited<ReturnType<typeof requestPage>>>;

export async function requestPage(admin: Client, formId: string, requestId: string) {
  const { data: r } = await admin
    .from("signature_requests")
    .select("*")
    .eq("id", requestId)
    .eq("form_id", formId)
    .maybeSingle();
  if (!r) return null;
  const [{ data: signers }, { data: events }, { data: intact }, { data: number }] =
    await Promise.all([
      admin
        .from("signers")
        .select("*")
        .eq("request_id", r.id)
        .order("position")
        .order("slot"),
      admin.from("signature_audit_events").select("*").eq("request_id", r.id).order("id"),
      admin.rpc("signature_audit_intact", { p_request: r.id }),
      r.response_id
        ? admin
            .from("response_numbers")
            .select("number")
            .eq("response_id", r.response_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);
  const names = new Map((signers ?? []).map((s) => [s.id, s.name]));
  const signed = (signers ?? []).filter((s) => s.status === "signed").length;
  return {
    id: r.id,
    formId: r.form_id,
    responseId: r.response_id,
    responseNumber: number?.number ?? null,
    title: r.title,
    status: r.status,
    statusLabel: STATUS_LABEL[r.status] ?? r.status,
    madeBy: r.made_by,
    voidReason: r.void_reason,
    pauseReason: r.pause_reason,
    error: r.error,
    expiresAt: r.expires_at,
    createdAt: r.created_at,
    pages: r.page_count,
    originalSha256: r.original_sha256,
    sealedSha256: r.sealed_sha256,
    sealedAt: r.sealed_at,
    copiesSentAt: r.copies_sent_at,
    signedCount: signed,
    intact: intact === true,
    signers: (signers ?? []).map((s) => ({
      id: s.id,
      position: s.position,
      slot: s.slot,
      color: SIGNER_COLORS[(s.slot - 1) % SIGNER_COLORS.length],
      name: s.name,
      email: s.email,
      label: s.label,
      status: s.status,
      kind: s.signature_kind,
      signedAt: s.signed_at,
      declineReason: s.decline_reason,
      signature: s.signature_png ? `data:image/png;base64,${s.signature_png}` : null,
    })),
    events: (events ?? []).map((e) => ({
      id: e.id,
      at: e.at,
      who: auditWho(e, names),
      event: e.event,
      detail: e.detail ?? e.event,
      ip: (e.ip as string | null) ?? null,
      device: deviceOf(e.user_agent),
    })),
  };
}

/** The response page's list of its signing requests. */
export async function responseSignatures(admin: Client, responseId: string) {
  const { data } = await admin
    .from("signature_requests")
    .select("id, title, status, created_at, completed_at, signers(status)")
    .eq("response_id", responseId)
    .order("created_at", { ascending: false });
  return (data ?? []).map((r) => {
    const list = (r.signers ?? []) as { status: string }[];
    return {
      id: r.id,
      title: r.title,
      status: r.status,
      statusLabel: STATUS_LABEL[r.status] ?? r.status,
      createdAt: r.created_at,
      signed: list.filter((s) => s.status === "signed").length,
      total: list.length,
    };
  });
}

/** Who an audit row names. Cancelling is a teammate's doing and has no
 * signer, but the event says who: "Ana cancelled it: wrong price"
 * (round-three retest: it read "System"). */
export function auditWho(
  e: { signer_id: string | null; event: string; detail: string | null },
  names: ReadonlyMap<string, string>,
): string {
  if (e.signer_id) return names.get(e.signer_id) ?? "Signer";
  if (e.event === "voided" && e.detail && !e.detail.startsWith("Cancelled: "))
    return /^(.+?) cancelled it: /.exec(e.detail)?.[1] ?? "System";
  return "System";
}

/** The audit trail as CSV (the request page's "Export CSV"). */
export function auditCsv(page: RequestPageData, timeZone = "Asia/Kolkata"): string {
  const fmt = new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    timeZone,
  });
  const cell = (v: string) => {
    const safe = /^[=+\-@\t\r]/.test(v) ? `'${v}` : v;
    return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const rows = [
    ["Time (UTC)", `Time (${timeZone})`, "Who", "Event", "IP address", "Device"],
    ...page.events.map((e) => [
      new Date(e.at).toISOString(),
      fmt.format(new Date(e.at)),
      e.who,
      e.detail,
      e.ip ?? "",
      e.device,
    ]),
  ];
  return rows.map((r) => r.map(cell).join(",")).join("\n") + "\n";
}

/** Whether a file is one of our sealed documents (verify page). */
export async function verifyHash(admin: Client, sha256: string) {
  if (!/^[0-9a-f]{64}$/.test(sha256)) return null;
  const { data } = await admin
    .from("signature_requests")
    .select("sealed_at")
    .eq("sealed_sha256", sha256)
    .maybeSingle();
  return data?.sealed_at ? { sealedAt: data.sealed_at } : null;
}

export { sha256Hex };
