import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { PDFDocument } from "pdf-lib";
import type { Database, Json } from "@/lib/supabase/database.types";
import { completeResponse, startResponse } from "@/domains/responses";
import { parseFormSchema } from "@/domains/forms/schema";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { getWorkspacePlan } from "@/domains/billing/entitlements";
import {
  DOCUMENTS_BUCKET,
  processDocuments,
  queueDocuments,
  TEMPLATES_BUCKET,
} from "@/domains/doc-templates/jobs";
import { autoLink, parseLinks, type PdfLinks } from "@/domains/fillable-pdfs/fields";
import {
  makeFormFromPdf,
  notifyBrokenPdfLinks,
  pdfNoteFor,
  savePdfTemplate,
  uploadPdf,
} from "@/domains/fillable-pdfs/manage";
import { flatPdf, lockedPdf, scholarshipPdf, xfaPdf } from "../fixtures/scholarship-pdf";

/**
 * Fillable PDFs (P3 spec 30) on the real submit path with the local
 * database: upload, links, filling after a submit, make-a-form.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const admin = createClient<Database>(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});
const runId = crypto.randomUUID().slice(0, 8);

const SCHEMA = parseFormSchema({
  schemaVersion: 1,
  meta: { title: "Scholarship" },
  theme: {},
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  questions: [
    { id: "q_name", type: "short_text", order: 1, label: "Full name", settings: {} },
    { id: "q_dob", type: "date", order: 2, label: "Date of birth", settings: {} },
    { id: "q_address", type: "long_text", order: 3, label: "Address", settings: {} },
    { id: "q_pin", type: "short_text", order: 4, label: "PIN code", settings: {} },
    {
      id: "q_course",
      type: "single_select",
      order: 5,
      label: "Course",
      settings: {
        options: [
          { id: "bcom", label: "B.Com" },
          { id: "bsc", label: "B.Sc" },
          { id: "parttime", label: "Part-time" },
        ],
      },
    },
    { id: "q_hostel", type: "yes_no", order: 6, label: "Hostel", settings: {} },
    { id: "q_email", type: "email", order: 7, label: "Email", settings: {} },
    {
      id: "q_cv",
      type: "file_upload",
      order: 8,
      label: "CV",
      settings: { acceptedMimeTypes: ["application/pdf"], maxSizeMb: 10 },
    },
  ],
  logic: [],
});

let userId: string;
let userClient: ReturnType<typeof createClient<Database>>;
let otherClient: ReturnType<typeof createClient<Database>>;
let otherId: string;
let workspaceId: string;
let formId: string;
let templateId: string;

async function signedIn(email: string) {
  const password = crypto.randomUUID();
  const { data } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  const client = createClient<Database>(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false },
  });
  await client.auth.signInWithPassword({ email, password });
  return { id: data.user!.id, client };
}

async function ctx(schema: FormSchemaV1 = SCHEMA, form = formId) {
  const { entitlements } = await getWorkspacePlan(admin, workspaceId);
  return { workspaceId, formId: form, userId, schema, entitlements };
}

async function publish(form: string, schema: FormSchemaV1) {
  const { error } = await admin.rpc("publish_form_version", {
    target_form_id: form,
    compiled_schema: schema as unknown as Json,
  });
  if (error) throw error;
}

async function submit(form: string, answers: Record<string, unknown>, last: string) {
  const { responseId } = await startResponse(admin, form);
  const result = await completeResponse(
    admin,
    responseId,
    0,
    last,
    answers,
    crypto.randomUUID(),
  );
  if (!result.ok) throw new Error(`submit: ${JSON.stringify(result)}`);
  return responseId;
}

/** The text on each page of a PDF, with pdf.js. */
async function pageTexts(bytes: Uint8Array): Promise<string[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false })
    .promise;
  const out: string[] = [];
  for (let i = 1; i <= doc.numPages; i += 1) {
    const content = await (await doc.getPage(i)).getTextContent();
    out.push(content.items.map((item) => ("str" in item ? item.str : "")).join(" "));
  }
  return out;
}

async function madeDocument(responseId: string) {
  expect(await processDocuments(admin, { responseId })).toBeGreaterThanOrEqual(1);
  const { data: docs } = await admin
    .from("generated_documents")
    .select("*")
    .eq("response_id", responseId)
    .not("pdf_template_id", "is", null);
  expect(docs).toHaveLength(1);
  const doc = docs![0];
  expect(doc.status).toBe("ready");
  const { data: file } = await admin.storage
    .from(DOCUMENTS_BUCKET)
    .download(doc.storage_path!);
  return { doc, bytes: new Uint8Array(await file!.arrayBuffer()) };
}

beforeAll(async () => {
  const owner = await signedIn(`fillable-${runId}@example.com`);
  userId = owner.id;
  userClient = owner.client;
  const other = await signedIn(`fillable-other-${runId}@example.com`);
  otherId = other.id;
  otherClient = other.client;
  const { data: ws } = await admin
    .from("workspaces")
    .insert({ name: "PDFs", slug: `pdfs-${runId}`, owner_id: userId, plan_id: "pro" })
    .select("id")
    .single();
  workspaceId = ws!.id;
  await admin
    .from("workspace_members")
    .upsert({ workspace_id: workspaceId, user_id: userId, role: "owner" });
  const { data: form } = await admin
    .from("forms")
    .insert({
      workspace_id: workspaceId,
      title: "Scholarship",
      slug: `pdfs-${runId}`,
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
  await publish(formId, SCHEMA);
}, 60_000);

afterAll(async () => {
  if (workspaceId) {
    const [{ data: docs }, { data: pdfs }] = await Promise.all([
      admin
        .from("generated_documents")
        .select("storage_path")
        .eq("workspace_id", workspaceId),
      admin.from("pdf_templates").select("source_path").eq("workspace_id", workspaceId),
    ]);
    const paths = (docs ?? []).map((d) => d.storage_path).filter(Boolean) as string[];
    if (paths.length) await admin.storage.from(DOCUMENTS_BUCKET).remove(paths);
    const sources = (pdfs ?? []).map((p) => p.source_path);
    if (sources.length) await admin.storage.from(TEMPLATES_BUCKET).remove(sources);
    await admin.from("workspaces").delete().eq("id", workspaceId);
  }
  for (const id of [userId, otherId]) if (id) await admin.auth.admin.deleteUser(id);
});

describe("fillable PDFs", () => {
  it("refuses XFA and locked PDFs, and accepts a flat one with no fields", async () => {
    const xfa = await uploadPdf(admin, await ctx(), {
      fileName: "xfa.pdf",
      bytes: await xfaPdf(),
    });
    expect(xfa).toMatchObject({ ok: false });
    if (!xfa.ok) expect(xfa.message).toMatch(/uses XFA, which we can't fill/);
    const locked = await uploadPdf(admin, await ctx(), {
      fileName: "locked.pdf",
      bytes: await lockedPdf(),
    });
    expect(locked).toEqual({
      ok: false,
      message:
        "This PDF is locked with a password. Remove the password and upload it again.",
    });
    const flat = await uploadPdf(admin, await ctx(), {
      fileName: "Scanned.pdf",
      bytes: await flatPdf(),
    });
    expect(flat).toMatchObject({ ok: true, fields: 0, noFields: true });
    if (flat.ok) await admin.from("pdf_templates").delete().eq("id", flat.id);
  });

  it("stores the scholarship PDF's 42 fields on 3 pages", async () => {
    const up = await uploadPdf(admin, await ctx(), {
      fileName: "Scholarship application.pdf",
      bytes: await scholarshipPdf(),
    });
    expect(up).toMatchObject({ ok: true, fields: 42, noFields: false, version: 1 });
    if (!up.ok) return;
    templateId = up.id;
    const { data: row } = await admin
      .from("pdf_templates")
      .select("name, page_count, fields, source_name")
      .eq("id", templateId)
      .single();
    expect(row!.name).toBe("Scholarship application");
    expect(row!.page_count).toBe(3);
    expect((row!.fields as unknown[]).length).toBe(42);
    // Members of another workspace can't see it (RLS).
    const { data: seen } = await otherClient
      .from("pdf_templates")
      .select("id")
      .eq("id", templateId);
    expect(seen).toEqual([]);
    const { data: own } = await userClient
      .from("pdf_templates")
      .select("id")
      .eq("id", templateId);
    expect(own).toHaveLength(1);
  });

  it("allows 5 PDFs a form on Pro", async () => {
    const { data: row } = await admin
      .from("pdf_templates")
      .select("*")
      .eq("id", templateId)
      .single();
    const r = row!;
    const { data: extra } = await admin
      .from("pdf_templates")
      .insert(
        Array.from({ length: 4 }, (_, i) => ({
          workspace_id: r.workspace_id,
          form_id: r.form_id,
          name: `Copy ${i}`,
          source_path: r.source_path,
          source_name: r.source_name,
          source_sha256: r.source_sha256,
          source_bytes: r.source_bytes,
          page_count: r.page_count,
          page_sizes: r.page_sizes,
          fields: r.fields,
        })),
      )
      .select("id");
    const sixth = await uploadPdf(admin, await ctx(), {
      fileName: "Sixth.pdf",
      bytes: await flatPdf(),
    });
    expect(sixth).toEqual({
      ok: false,
      message: "A form can have 5 fillable PDFs on this plan. Delete one first.",
    });
    // Copies share the file: delete the rows without the file going too.
    await admin
      .from("pdf_templates")
      .delete()
      .in(
        "id",
        extra!.map((e) => e.id),
      );
  });

  it("refuses links to missing questions or answers that can't fill the field", async () => {
    const base = { id: templateId, name: "Scholarship application", drawn: [] };
    const missing = await savePdfTemplate(admin, await ctx(), {
      ...base,
      links: { applicant_name: { source: { kind: "question", questionId: "q_gone" } } },
      settings: {},
    });
    expect(missing).toMatchObject({ ok: false });
    const upload = await savePdfTemplate(admin, await ctx(), {
      ...base,
      links: { school_name: { source: { kind: "question", questionId: "q_cv" } } },
      settings: {},
    });
    expect(upload).toMatchObject({ ok: false });
    if (!upload.ok) expect(upload.message).toMatch(/school_name/);
    const offPage = await savePdfTemplate(admin, await ctx(), {
      ...base,
      drawn: [
        {
          id: "d_offpage",
          pdfName: "Text 1",
          kind: "text",
          page: 0,
          rect: [900, 900, 100, 20],
          drawn: true,
        },
      ],
      links: {},
      settings: {},
    });
    expect(offPage).toMatchObject({ ok: false });
  });

  it("fills the PDF after a submit, once, flattened", { timeout: 60_000 }, async () => {
    const { data: row } = await admin
      .from("pdf_templates")
      .select("fields")
      .eq("id", templateId)
      .single();
    const fields = row!.fields as unknown as Parameters<typeof autoLink>[0];
    const guesses = autoLink(
      fields,
      SCHEMA.questions.map((q) => ({
        id: q.id,
        type: q.type,
        title: q.label,
        key: "",
      })),
      {},
    );
    expect(guesses.applicant_name?.source).toEqual({
      kind: "question",
      questionId: "q_name",
    });
    const links: PdfLinks = {
      ...guesses,
      course: {
        ...guesses.course!,
        source: { kind: "question", questionId: "q_course" },
      },
      remarks: {
        source: { kind: "meta", key: "response.number" },
        fontSize: "auto",
        align: "left",
        caps: false,
      },
    };
    const saved = await savePdfTemplate(admin, await ctx(), {
      id: templateId,
      name: "Scholarship application",
      drawn: [],
      links,
      settings: {
        fileName: "Scholarship {{answer.full_name}}",
        respondentDownload: true,
      },
    });
    expect(saved).toMatchObject({ ok: true, version: 2 });

    const responseId = await submit(
      formId,
      {
        q_name: "Priya Shah",
        q_dob: "2007-03-14",
        q_address:
          "Flat 12, Shanti Apartments, Near the old municipal school, Karve Road, Kothrud, Pune",
        q_pin: "411038",
        q_course: "parttime",
        q_hostel: true,
        q_email: "priya@example.com",
      },
      "q_email",
    );
    const queued = await queueDocuments(admin, responseId, "trigger");
    expect(queued).toHaveLength(1);
    expect(await queueDocuments(admin, responseId, "trigger")).toHaveLength(1);
    const { doc, bytes } = await madeDocument(responseId);
    expect(doc.file_name).toBe("Scholarship Priya Shah.pdf");
    expect(doc.counted).toBe(true);
    // The fill log: the course has no PDF option, the address was cut.
    expect(doc.error).toMatch(/No PDF option for 'Part-time'/);

    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBe(3);
    expect(pdf.getForm().getFields()).toHaveLength(0);
    const text = (await pageTexts(bytes)).join(" ");
    expect(text).toContain("Priya Shah");
    expect(text).toContain("14/03/2007");
    // The comb: one digit per box.
    expect(text).toMatch(/4\s*1\s*1\s*0\s*3\s*8/);
    // No scripts in the output.
    expect(Buffer.from(bytes).toString("latin1")).not.toMatch(
      /\/JavaScript|\/OpenAction/,
    );
  });

  it("keeps the links of fields with the same name in a new version", async () => {
    const before = parseLinks(
      (await admin.from("pdf_templates").select("links").eq("id", templateId).single())
        .data!.links,
    );
    const up = await uploadPdf(admin, await ctx(), {
      id: templateId,
      fileName: "Scholarship application v2.pdf",
      bytes: await scholarshipPdf(),
    });
    expect(up).toMatchObject({ ok: true, added: [], removed: [] });
    const after = parseLinks(
      (await admin.from("pdf_templates").select("links").eq("id", templateId).single())
        .data!.links,
    );
    expect(after).toEqual(before);
  });

  it("emails once when a linked question is deleted", async () => {
    const without = {
      ...SCHEMA,
      questions: SCHEMA.questions.filter((q) => q.id !== "q_pin"),
    } as FormSchemaV1;
    const sent: string[] = [];
    const send = async (email: { subject: string; text: string }) => {
      sent.push(email.text);
      return { ok: true as const };
    };
    expect(await notifyBrokenPdfLinks(admin, formId, without, send)).toBe(1);
    expect(sent[0]).toContain("pin_code");
    expect(await notifyBrokenPdfLinks(admin, formId, without, send)).toBe(0);
  });

  it(
    "makes a 3-page form whose first response fills the PDF",
    { timeout: 60_000 },
    async () => {
      const made = await makeFormFromPdf(admin, userClient, await ctx(), templateId);
      expect(made).toMatchObject({ ok: true });
      if (!made.ok) return;
      const { data: draft } = await admin
        .from("form_versions")
        .select("schema")
        .eq("form_id", made.formId)
        .eq("status", "draft")
        .single();
      const schema = parseFormSchema(draft!.schema);
      expect(schema.questions.filter((q) => q.type === "page_break")).toHaveLength(2);
      expect(schema.theme.progressLabel).toBe("count");
      const name = schema.questions.find((q) => q.label === "Name of applicant");
      const course = schema.questions.find((q) => q.label === "Course");
      const sign = schema.questions.find((q) => q.type === "signature");
      expect(name?.type).toBe("short_text");
      expect(course?.type).toBe("single_select");
      expect(sign).toBeDefined();
      // The remarks field filled with the response number isn't asked.
      expect(schema.questions.some((q) => q.label === "Remarks")).toBe(false);

      const { data: original } = await admin
        .from("pdf_templates")
        .select("made_form_id")
        .eq("id", templateId)
        .single();
      expect(original!.made_form_id).toBe(made.formId);
      expect(await pdfNoteFor(admin, made.formId)).toBe(
        "This form fills in Scholarship application v2.pdf. You can download the filled PDF at the end.",
      );

      await publish(made.formId, schema);
      const options =
        course?.type === "single_select" ? course.settings.options : undefined;
      const last = schema.questions.filter((q) => q.type !== "page_break").at(-1)!;
      const responseId = await submit(
        made.formId,
        { [name!.id]: "Aarav Kulkarni", [course!.id]: options![1].id },
        last.id,
      );
      expect(await queueDocuments(admin, responseId, "trigger")).toHaveLength(1);
      const { bytes } = await madeDocument(responseId);
      const text = (await pageTexts(bytes)).join(" ");
      expect(text).toContain("Aarav Kulkarni");
    },
  );
});
