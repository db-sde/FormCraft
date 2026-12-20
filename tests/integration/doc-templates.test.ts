import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { createClient } from "@supabase/supabase-js";
import { PDFDocument } from "pdf-lib";
import type { Database, Json } from "@/lib/supabase/database.types";
import { completeResponse, startResponse } from "@/domains/responses";
import { parseFormSchema } from "@/domains/forms/schema";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { getWorkspacePlan } from "@/domains/billing/entitlements";
import {
  documentsForEmail,
  documentToken,
  DOCUMENTS_BUCKET,
  endingDocuments,
  processDocuments,
  queueDocuments,
  queueManual,
  scopeForResponse,
  verifyDocumentToken,
} from "@/domains/doc-templates/jobs";
import {
  notifyMissingTags,
  renameTagKey,
  saveTemplate,
} from "@/domains/doc-templates/manage";
import { closePrinter, printPdf } from "@/domains/doc-templates/render";
import { renderHtml } from "@/domains/doc-templates/language";
import {
  DEFAULT_CONFIRMATION,
  saveConfirmationSettings,
  sendConfirmationEmail,
  sendDocumentFollowUp,
} from "@/domains/notifications/confirmation";

/**
 * Documents from the owner's own templates (P3 spec 29), on the real
 * submit path with the local database and the local Chromium.
 */
const admin = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
const runId = crypto.randomUUID().slice(0, 8);

const SCHEMA = parseFormSchema({
  schemaVersion: 1,
  meta: { title: "Offer letter" },
  theme: {},
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  questions: [
    { id: "q_name", type: "short_text", order: 1, label: "Full name", settings: {} },
    { id: "q_salary", type: "number", order: 2, label: "Salary", settings: {} },
    { id: "q_email", type: "email", order: 3, label: "Email", settings: {} },
    { id: "q_city", type: "short_text", order: 4, label: "City", settings: {} },
  ],
  logic: [],
});

const OFFER = `<h1>Offer for {{answer.full_name}}</h1>
<p>Salary: {{money answer.salary "INR"}}</p>
<p>City: {{answer.city}}</p>
<p>Reference {{response.number}}</p>`;

let userId: string;
let workspaceId: string;
let formId: string;
let templateId: string;

async function submit(answers: Record<string, unknown>) {
  const { responseId } = await startResponse(admin, formId);
  const result = await completeResponse(
    admin,
    responseId,
    0,
    "q_city",
    answers,
    crypto.randomUUID(),
  );
  if (!result.ok) throw new Error(`submit: ${JSON.stringify(result)}`);
  return responseId;
}

async function ctx(schema: FormSchemaV1 = SCHEMA) {
  const { entitlements } = await getWorkspacePlan(admin, workspaceId);
  return { workspaceId, formId, userId, schema, entitlements };
}

const PRIYA = {
  q_name: "Priya Shah",
  q_salary: 125000,
  q_email: "priya@example.com",
  q_city: "पुणे",
};

beforeAll(async () => {
  const { data: user } = await admin.auth.admin.createUser({
    email: `doc-templates-${runId}@example.com`,
    password: crypto.randomUUID(),
    email_confirm: true,
  });
  userId = user!.user!.id;
  const { data: ws } = await admin
    .from("workspaces")
    .insert({ name: "Docs", slug: `docs-${runId}`, owner_id: userId, plan_id: "pro" })
    .select("id")
    .single();
  workspaceId = ws!.id;
  const { data: form } = await admin
    .from("forms")
    .insert({
      workspace_id: workspaceId,
      title: "Offer letter",
      slug: `docs-${runId}`,
      created_by: userId,
    })
    .select("id")
    .single();
  formId = form!.id;
  await admin.from("form_versions").insert({
    form_id: formId,
    status: "draft",
    version_number: 1,
    schema: SCHEMA as unknown as Json,
  });
  const { error } = await admin.rpc("publish_form_version", {
    target_form_id: formId,
    compiled_schema: SCHEMA as unknown as Json,
  });
  if (error) throw error;
}, 60_000);

afterAll(async () => {
  await closePrinter();
  if (workspaceId) {
    const { data: docs } = await admin
      .from("generated_documents")
      .select("storage_path")
      .eq("workspace_id", workspaceId);
    const paths = (docs ?? []).map((d) => d.storage_path).filter(Boolean) as string[];
    if (paths.length) await admin.storage.from(DOCUMENTS_BUCKET).remove(paths);
    await admin.from("workspaces").delete().eq("id", workspaceId);
  }
  if (userId) await admin.auth.admin.deleteUser(userId);
});

describe("document templates", () => {
  it("refuses an unknown tag, with a suggestion", async () => {
    const saved = await saveTemplate(admin, await ctx(), {
      name: "Offer",
      kind: "html",
      html: "<p>{{answer.full_nam}}</p>",
      page: {},
      settings: {},
    });
    expect(saved.ok).toBe(false);
    if (!saved.ok) {
      expect(saved.message).toBe(
        "Unknown tag {{answer.full_nam}} on line 1. Did you mean {{answer.full_name}}?",
      );
    }
  });

  it("needs an email question to attach to the confirmation", async () => {
    const noEmail = {
      ...SCHEMA,
      questions: SCHEMA.questions.filter((q) => q.id !== "q_email"),
    } as FormSchemaV1;
    const saved = await saveTemplate(admin, await ctx(noEmail), {
      name: "Offer",
      kind: "html",
      html: "<p>Hi</p>",
      page: {},
      settings: { attachConfirmation: true },
    });
    expect(saved.ok).toBe(false);
  });

  it("saves a template and freezes the form's keys", async () => {
    const saved = await saveTemplate(admin, await ctx(), {
      name: "Offer letter",
      kind: "html",
      html: OFFER,
      page: {},
      settings: {
        respondentDownload: true,
        attachConfirmation: true,
        attachOwner: true,
        fileName: "Offer {{answer.full_name}}",
      },
    });
    expect(saved.ok).toBe(true);
    if (!saved.ok) return;
    templateId = saved.id;
    const { data: form } = await admin
      .from("forms")
      .select("document_tag_keys")
      .eq("id", formId)
      .single();
    expect(form!.document_tag_keys).toMatchObject({
      q_name: "full_name",
      q_salary: "salary",
    });
    const { data: row } = await admin
      .from("document_templates")
      .select("tags_used, version")
      .eq("id", templateId)
      .single();
    expect(row!.tags_used).toEqual([
      "answer.city",
      "answer.full_name",
      "answer.salary",
      "response.number",
    ]);
    expect(row!.version).toBe(1);
  });

  it(
    "makes the PDF after a submit (once), with the answers",
    { timeout: 120_000 },
    async () => {
      const responseId = await submit(PRIYA);
      const queued = await queueDocuments(admin, responseId, "trigger");
      expect(queued).toHaveLength(1);
      // A second call (the submit effects) adds nothing.
      expect(await queueDocuments(admin, responseId, "trigger")).toHaveLength(1);

      const scope = await scopeForResponse(admin, responseId, true);
      const filled = renderHtml(OFFER, scope);
      expect(filled).toContain("Offer for Priya Shah");
      expect(filled).toContain("₹1,25,000");
      expect(filled).toContain("पुणे");
      expect(filled).toContain("Reference 1");

      expect(await processDocuments(admin, { responseId })).toBe(1);
      const { data: doc } = await admin
        .from("generated_documents")
        .select("*")
        .eq("id", queued[0].id)
        .single();
      expect(doc!.status).toBe("ready");
      expect(doc!.file_name).toBe("Offer Priya Shah.pdf");
      expect(doc!.counted).toBe(true);
      expect(doc!.sha256).toMatch(/^[0-9a-f]{64}$/);
      const { data: file } = await admin.storage
        .from(DOCUMENTS_BUCKET)
        .download(doc!.storage_path!);
      const bytes = new Uint8Array(await file!.arrayBuffer());
      expect(bytes.byteLength).toBe(doc!.size_bytes);
      const pdf = await PDFDocument.load(bytes);
      expect(pdf.getPageCount()).toBe(1);
      // Hindi prints with the Devanagari font, not as boxes.
      expect(Buffer.from(bytes).toString("latin1")).toMatch(/NotoSansDevanagari/);

      // The ending page's link: this document, this response, 24 hours.
      const ending = await endingDocuments(admin, [doc!], { confirmationEmail: true });
      expect(ending).toHaveLength(1);
      expect(ending[0]).toMatchObject({
        buttonText: "Download your document",
        format: "pdf",
        emailed: true,
      });
      expect(verifyDocumentToken(ending[0].token, doc!.id, responseId)).toBe(true);
      expect(verifyDocumentToken(ending[0].token, doc!.id, crypto.randomUUID())).toBe(
        false,
      );
      const old = documentToken(doc!.id, responseId, Date.now() - 25 * 60 * 60_000);
      expect(verifyDocumentToken(old, doc!.id, responseId)).toBe(false);

      // The emails carry it; over 10 MB in all, a link instead.
      const confirmation = await documentsForEmail(admin, responseId, "confirmation");
      expect(confirmation.attachments.map((a) => a.filename)).toEqual([
        "Offer Priya Shah.pdf",
      ]);
      await admin
        .from("generated_documents")
        .update({ size_bytes: 14 * 1024 * 1024 })
        .eq("id", doc!.id);
      const big = await documentsForEmail(admin, responseId, "owner");
      expect(big.attachments).toEqual([]);
      expect(big.links[0].name).toBe("Offer Priya Shah.pdf");
      expect(big.links[0].url).toContain("token=");

      // "Make again": a new copy, the old one kept; numbers stay.
      const again = await queueManual(admin, { responseId, templateId });
      await processDocuments(admin, { responseId });
      const { data: all } = await admin
        .from("generated_documents")
        .select("status, made_by")
        .eq("response_id", responseId);
      expect(all).toHaveLength(2);
      expect(again[0].made_by).toBe("manual");
      expect(all!.every((d) => d.status === "ready")).toBe(true);
      expect(
        (await scopeForResponse(admin, responseId, false))["response.number"].text,
      ).toBe("1");
    },
  );

  it(
    "emails a document made after the confirmation went, once (HF-101)",
    { timeout: 120_000 },
    async () => {
      await saveConfirmationSettings(admin, formId, {
        ...DEFAULT_CONFIRMATION,
        enabled: true,
        recipientQuestionId: "q_email",
      });
      type Sent = { to: string; subject: string; attachments?: { filename: string }[] };
      const sent: Sent[] = [];
      const send = async (m: Sent) => {
        sent.push(m);
        return true;
      };

      // Ready before the confirmation: it goes with it, and never again.
      const early = await submit({ ...PRIYA, q_name: "Asha" });
      const [earlyDoc] = await queueDocuments(admin, early, "trigger");
      await processDocuments(admin, { responseId: early });
      expect((await sendConfirmationEmail(admin, early, { send })).sent).toBe(true);
      expect(sent[0].attachments?.map((a) => a.filename)).toEqual(["Offer Asha.pdf"]);
      expect(await sendDocumentFollowUp(admin, early, earlyDoc.id, { send })).toEqual({
        sent: false,
        reason: "already_handled",
      });

      // Made after the confirmation went without it: emailed on its own.
      const late = await submit({ ...PRIYA, q_name: "Meera" });
      const [lateDoc] = await queueDocuments(admin, late, "trigger");
      expect(await sendDocumentFollowUp(admin, late, lateDoc.id, { send })).toEqual({
        sent: false,
        reason: "no_confirmation_yet",
      });
      await admin
        .from("confirmation_email_log")
        .insert({ response_id: late, form_id: formId, status: "sent" });
      await processDocuments(admin, { responseId: late });
      sent.length = 0;
      expect(await sendDocumentFollowUp(admin, late, lateDoc.id, { send })).toEqual({
        sent: true,
      });
      expect(sent).toHaveLength(1);
      expect(sent[0]).toMatchObject({
        to: "priya@example.com",
        subject: "Your document is ready",
      });
      expect(sent[0].attachments?.map((a) => a.filename)).toEqual(["Offer Meera.pdf"]);
      // Once only.
      expect(await sendDocumentFollowUp(admin, late, lateDoc.id, { send })).toEqual({
        sent: false,
        reason: "already_handled",
      });
      await saveConfirmationSettings(admin, formId, DEFAULT_CONFIRMATION);
    },
  );

  it("waits as Over limit past the month's documents", { timeout: 60_000 }, async () => {
    const period = new Date().toISOString().slice(0, 8) + "01";
    await admin.from("usage_counters").upsert(
      {
        workspace_id: workspaceId,
        metric: "documents",
        period_start: period,
        value: 500,
      },
      { onConflict: "workspace_id,metric,period_start" },
    );
    const responseId = await submit({ ...PRIYA, q_name: "Ravi" });
    const [doc] = await queueDocuments(admin, responseId, "trigger");
    await processDocuments(admin, { responseId });
    const { data: row } = await admin
      .from("generated_documents")
      .select("status, counted, error, next_attempt_at")
      .eq("id", doc.id)
      .single();
    expect(row!.status).toBe("over_limit");
    expect(row!.counted).toBe(false);
    expect(new Date(row!.next_attempt_at).getTime()).toBeGreaterThan(
      Date.now() + 50 * 60_000,
    );
  });

  it("blocks requests from the printer", { timeout: 60_000 }, async () => {
    const printed = await printPdf(
      '<p>x</p><img src="http://169.254.169.254/latest/meta-data/"><link rel="stylesheet" href="https://example.com/x.css">',
      { size: "A4", marginMm: 18, pageNumbers: true },
    );
    expect(printed.pages).toBe(1);
    expect(printed.blocked).toEqual(
      expect.arrayContaining([
        "http://169.254.169.254/latest/meta-data/",
        "https://example.com/x.css",
      ]),
    );
  });

  it("renames a key in the templates", async () => {
    const renamed = await renameTagKey(admin, {
      formId,
      schema: SCHEMA,
      questionId: "q_city",
      key: "town",
    });
    expect(renamed).toEqual({ ok: true, notUpdated: [] });
    const { data } = await admin
      .from("document_templates")
      .select("html, tags_used")
      .eq("id", templateId)
      .single();
    expect(data!.html).toContain("{{answer.town}}");
    expect(data!.tags_used).toContain("answer.town");
  });

  it("emails once when a template uses a question that's gone", async () => {
    const without = {
      ...SCHEMA,
      questions: SCHEMA.questions.filter((q) => q.id !== "q_salary"),
    } as FormSchemaV1;
    const sent: string[] = [];
    const send = async (email: { subject: string; text: string }) => {
      sent.push(email.text);
      return { ok: true as const };
    };
    expect(await notifyMissingTags(admin, formId, without, send)).toBe(1);
    expect(sent[0]).toContain("{{answer.salary}}");
    expect(await notifyMissingTags(admin, formId, without, send)).toBe(0);
  });
});
