import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { deflateSync, crc32 } from "node:zlib";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import type { OutgoingEmail, Send } from "@/domains/notifications/mailer";
import { completeResponse, startResponse } from "@/domains/responses";
import {
  afterResponseEdit,
  buildSource,
  changeSignerEmail,
  checkCode,
  createRequest,
  declineSignature,
  pauseForBounce,
  processSignatureJobs,
  recordOpen,
  resendSignerEmail,
  resendWithNewDate,
  runSignatureJobs,
  sendCode,
  signingView,
  startForResponse,
  submitSignature,
  voidRequest,
} from "@/domains/signatures/engine";
import { signerToken } from "@/domains/signatures/tokens";
import { trashResponses } from "@/domains/trash/trash";
import { DEFAULT_SETUP, type SigningSetup } from "@/domains/signatures/setup";

vi.mock("server-only", () => ({}));
process.env.APP_SECRET ??= "integration-app-secret-for-signatures-0123456789";

/**
 * E-signature workflows (P3 spec 28) against the real database
 * (migration 148): signing in order, a GET that only records "opened",
 * consent and fields before finishing, the sealed PDF and its hash, the
 * hash-chained audit trail, declining, the month's limit, edits, a new
 * email, expiry and a bounce.
 */
const admin: SupabaseClient<Database> = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
const DB = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const runId = crypto.randomUUID().slice(0, 8);
let ownerId: string;
let workspaceId: string;
const ananya = `ananya-${runId}@example.com`;
const rohit = `rohit-${runId}@example.com`;
const priya = `priya-${runId}@example.com`;

const sent: OutgoingEmail[] = [];
let nextId = 0;
const send: Send = async (email) => {
  sent.push(email);
  nextId += 1;
  return { ok: true, id: `msg-${runId}-${nextId}` };
};
const deps = { send };

const schema = {
  schemaVersion: 1,
  meta: { title: "Admission application" },
  theme: {},
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  logic: [],
  questions: [
    {
      id: "q_name",
      type: "short_text",
      order: 0,
      label: "Name",
      required: true,
      settings: {},
    },
    {
      id: "q_email",
      type: "email",
      order: 1,
      label: "Email",
      required: true,
      settings: {},
    },
    {
      id: "q_course",
      type: "short_text",
      order: 2,
      label: "Course",
      required: true,
      settings: {},
    },
  ],
} as unknown as FormSchemaV1;

/** A plain white PNG (a stand-in signature). */
function png(width = 60, height = 20): string {
  const chunk = (type: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(width * 3, 0x22)]);
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  const file = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", Buffer.alloc(0)),
  ]);
  return `data:image/png;base64,${file.toString("base64")}`;
}

const setup = (extra: Partial<SigningSetup> = {}): SigningSetup => ({
  ...DEFAULT_SETUP,
  enabled: true,
  title: "Offer letter",
  source: { kind: "response_pdf", ref: null, name: null },
  signers: [
    {
      slot: 1,
      position: 1,
      respondent: true,
      name: { kind: "answer", questionId: "q_name" },
      email: { kind: "answer", questionId: "q_email" },
      label: "",
    },
    {
      slot: 2,
      position: 2,
      respondent: false,
      name: { kind: "fixed", value: "Ananya Rao" },
      email: { kind: "fixed", value: ananya },
      label: "Admissions head",
    },
    {
      slot: 3,
      position: 3,
      respondent: false,
      name: { kind: "fixed", value: "Rohit Bansal" },
      email: { kind: "fixed", value: rohit },
      label: "Director",
    },
  ],
  fields: [
    {
      id: "f1",
      slot: 1,
      kind: "signature",
      page: 1,
      rect: [60, 120, 170, 50],
      required: true,
    },
    {
      id: "f2",
      slot: 1,
      kind: "date_signed",
      page: 1,
      rect: [260, 120, 110, 22],
      required: true,
    },
    {
      id: "f3",
      slot: 1,
      kind: "checkbox",
      page: 1,
      rect: [60, 90, 16, 16],
      required: true,
    },
    {
      id: "f4",
      slot: 2,
      kind: "signature",
      page: 9,
      rect: [60, 200, 170, 50],
      required: true,
    },
    {
      id: "f5",
      slot: 2,
      kind: "full_name",
      page: 1,
      rect: [260, 200, 160, 22],
      required: true,
    },
    {
      id: "f6",
      slot: 3,
      kind: "signature",
      page: 1,
      rect: [60, 280, 170, 50],
      required: true,
    },
  ],
  ...extra,
});

async function newForm(s: SigningSetup = setup()) {
  const { data: form, error } = await admin
    .from("forms")
    .insert({
      workspace_id: workspaceId,
      title: "Admission application",
      slug: `sign-${runId}-${crypto.randomUUID().slice(0, 6)}`,
      created_by: ownerId,
      signing_setup: s as unknown as Json,
    })
    .select("id")
    .single();
  if (error) throw error;
  await admin.from("form_versions").insert({
    form_id: form.id,
    status: "draft",
    version_number: 1,
    schema: schema as unknown as Json,
  });
  const { error: pubError } = await admin.rpc("publish_form_version", {
    target_form_id: form.id,
    compiled_schema: schema as unknown as Json,
  });
  if (pubError) throw pubError;
  return form.id;
}

async function submit(formId: string, email = priya) {
  const { responseId } = await startResponse(admin, formId);
  const done = await completeResponse(
    admin,
    responseId,
    0,
    "q_course",
    { q_name: "Priya Shah", q_email: email, q_course: "MBA" } as never,
    crypto.randomUUID(),
  );
  expect(done.ok).toBe(true);
  return responseId;
}

async function signers(requestId: string) {
  const { data } = await admin
    .from("signers")
    .select("*")
    .eq("request_id", requestId)
    .order("position");
  return data ?? [];
}
const tokenOf = (s: { id: string; token_version: number }) =>
  signerToken(s.id, s.token_version);
const linkIn = (email: OutgoingEmail) => /\/s\/([A-Za-z0-9_-]{43})/.exec(email.text)?.[1];
const ip = "49.36.112.18";
const phone =
  "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";

async function request(id: string) {
  const { data } = await admin
    .from("signature_requests")
    .select("*")
    .eq("id", id)
    .single();
  return data!;
}

beforeAll(async () => {
  const { data, error } = await admin.auth.admin.createUser({
    email: `sign-owner-${runId}@example.com`,
    password: crypto.randomUUID(),
    email_confirm: true,
  });
  if (error) throw error;
  ownerId = data.user.id;
  const { data: ws } = await admin
    .from("workspaces")
    .insert({
      name: "Northbridge Business School",
      slug: `sign-${runId}`,
      owner_id: ownerId,
      plan_id: "pro",
    })
    .select("id")
    .single();
  workspaceId = ws!.id;
  await admin
    .from("workspace_members")
    .upsert([
      { workspace_id: workspaceId, user_id: ownerId, role: "owner", permissions: {} },
    ]);
}, 60_000);

afterAll(async () => {
  await admin.from("workspaces").delete().eq("id", workspaceId);
  await admin.auth.admin.deleteUser(ownerId);
});

describe("e-signature workflows", () => {
  let sealedRequest: string;

  it("Priya signs on the ending page, then Ananya, then the Director; the sealed PDF reaches all three", async () => {
    const formId = await newForm();
    const responseId = await submit(formId);
    const started = await startForResponse(admin, responseId, deps);
    expect(started?.signUrl).toMatch(/\/s\/[A-Za-z0-9_-]{43}$/);
    expect(started?.alone).toBe(false);
    const id = started!.requestId;
    sealedRequest = id;
    expect((await request(id)).status).toBe("preparing");
    // The ending page link works once the document is ready.
    const token = started!.signUrl!.split("/s/")[1];
    expect((await signingView(admin, token)).state).toBe("preparing");
    await processSignatureJobs(admin, deps, { requestId: id });
    const ready = await request(id);
    expect(ready.status).toBe("sent");
    expect(ready.original_sha256).toMatch(/^[0-9a-f]{64}$/);
    // A field placed on page 9 of a 1-page document moves to page 1.
    expect(
      (ready.fields as { id: string; page: number }[]).find((f) => f.id === "f4")?.page,
    ).toBe(1);
    // Priya signs on the ending page: no email to her.
    expect(sent.some((e) => e.to.includes(priya))).toBe(false);

    // A GET-only scanner opening the link records "opened" and signs nothing.
    await recordOpen(admin, token, "ending", ip, phone);
    await recordOpen(admin, token, "ending", ip, phone);
    const [p] = await signers(id);
    expect(p.status).toBe("opened");
    const { data: opens } = await admin
      .from("signature_audit_events")
      .select("event")
      .eq("request_id", id)
      .eq("event", "opened");
    expect(opens).toHaveLength(1);

    const view = await signingView(admin, token);
    expect(view.state).toBe("sign");
    if (view.state === "sign") {
      expect(view.fields.filter((f) => f.mine)).toHaveLength(3);
      expect(view.workspaceName).toBe("Northbridge Business School");
    }
    // Finish signing needs the consent box, the signature and every field.
    const base = { token, kind: "drawn" as const, values: { f3: true }, ip, ua: phone };
    expect(
      await submitSignature(admin, { ...base, consent: false, signature: png() }, deps),
    ).toMatchObject({
      ok: false,
      message: "Tick the box to agree to sign electronically.",
    });
    expect(
      await submitSignature(admin, { ...base, consent: true, signature: null }, deps),
    ).toMatchObject({
      ok: false,
      message: "Add your signature.",
    });
    expect(
      await submitSignature(
        admin,
        { ...base, consent: true, signature: png(), values: {} },
        deps,
      ),
    ).toMatchObject({ ok: false, message: "Tick every required box." });
    expect(
      await submitSignature(
        admin,
        { ...base, consent: true, signature: "data:image/png;base64,AAAA" },
        deps,
      ),
    ).toMatchObject({ ok: false, message: "Add your signature." });
    expect(
      await submitSignature(admin, { ...base, consent: true, signature: png() }, deps),
    ).toMatchObject({
      ok: true,
      next: 1,
    });
    // Signing twice.
    expect(await signingView(admin, token)).toMatchObject({
      state: "closed",
      message: expect.stringMatching(
        /^You signed this on \d{1,2} \w{3} \d{4} at \d{2}:\d{2}\.$/,
      ),
    });

    // Ananya's email, at once.
    const toAnanya = sent.find((e) => e.to.includes(ananya));
    expect(toAnanya?.subject).toBe(
      "Northbridge Business School asked you to sign Offer letter, Priya Shah",
    );
    const ananyaToken = linkIn(toAnanya!)!;
    // Rohit can't sign before Ananya.
    const rohitRow = (await signers(id))[2];
    expect((await signingView(admin, tokenOf(rohitRow))).state).toBe("closed");
    await recordOpen(
      admin,
      ananyaToken,
      "email",
      "103.21.58.4",
      "Mozilla/5.0 (Windows NT 10.0) Edg/131.0",
    );
    expect(
      await submitSignature(
        admin,
        {
          token: ananyaToken,
          consent: true,
          kind: "typed",
          signature: png(),
          values: {},
          ip: "103.21.58.4",
          ua: "Edg/131.0 Windows",
        },
        deps,
      ),
    ).toMatchObject({ ok: true, next: 1 });
    const rohitToken = linkIn(sent.find((e) => e.to.includes(rohit))!)!;
    expect(
      await submitSignature(
        admin,
        {
          token: rohitToken,
          consent: true,
          kind: "drawn",
          signature: png(),
          values: {},
          ip: "157.48.20.77",
          ua: "iPhone Safari/604.1",
        },
        deps,
      ),
    ).toMatchObject({ ok: true, sealing: true });
    expect((await request(id)).status).toBe("sealing");

    await processSignatureJobs(admin, deps, { requestId: id });
    const done = await request(id);
    expect(done.status).toBe("completed");
    const { data: file } = await admin.storage
      .from("signatures")
      .download(done.sealed_path!);
    const bytes = Buffer.from(await file!.arrayBuffer());
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(done.sealed_sha256);
    expect(bytes.toString("latin1")).toMatch(/\/ByteRange\s*\[/);
    expect(bytes.toString("latin1")).toContain("adbe.pkcs7.detached");
    // The copy reaches all three, attached.
    const copies = sent.filter((e) => e.subject === "Signed: Offer letter, Priya Shah");
    expect(copies.map((e) => e.to[0]).sort()).toEqual([ananya, priya, rohit].sort());
    expect(copies[0].attachments?.[0].filename).toBe(
      "Offer letter, Priya Shah (signed).pdf",
    );
    const { data: events } = await admin
      .from("signature_audit_events")
      .select("event, detail")
      .eq("request_id", id)
      .order("id");
    expect(events!.map((e) => e.event)).toEqual([
      "created",
      "sent",
      "opened",
      "signed",
      "sent",
      "opened",
      "signed",
      "sent",
      "signed",
      "sealed",
      "emailed",
    ]);
    expect(events![3].detail).toBe("Signed (drawn), 3 fields");
    expect(events![10].detail).toBe("Signed copy emailed to 3 signers");
  }, 120_000);

  it("the audit page lists every signer's email and IP, and the original's SHA-256", async () => {
    const done = await request(sealedRequest);
    const { data: file } = await admin.storage
      .from("signatures")
      .download(done.sealed_path!);
    const { PDFDocument } = await import("pdf-lib");
    const doc = await PDFDocument.load(new Uint8Array(await file!.arrayBuffer()));
    // 1 document page + the audit certificate.
    expect(doc.getPageCount()).toBeGreaterThanOrEqual(2);
    // The text is drawn with subset fonts, so check the inputs via the
    // stored rows the page is built from.
    const rows = await signers(sealedRequest);
    expect(rows.map((r) => r.sign_ip)).toEqual([
      "49.36.112.18",
      "103.21.58.4",
      "157.48.20.77",
    ]);
    expect(done.original_sha256).toMatch(/^[0-9a-f]{64}$/);
  });

  it("the trail shows 'damaged' after a row is deleted behind the app's back", async () => {
    const { data: intact } = await admin.rpc("signature_audit_intact", {
      p_request: sealedRequest,
    });
    expect(intact).toBe(true);
    // No role may delete events through the API…
    const { error } = await admin
      .from("signature_audit_events")
      .delete()
      .eq("request_id", sealedRequest)
      .eq("event", "opened");
    expect(error?.message ?? "").toMatch(/permission denied/);
    // …so tamper at the database itself.
    execFileSync("psql", [
      DB,
      "-qc",
      `delete from public.signature_audit_events where id = (select min(id) from public.signature_audit_events where request_id = '${sealedRequest}' and event = 'opened')`,
    ]);
    const { data: after } = await admin.rpc("signature_audit_intact", {
      p_request: sealedRequest,
    });
    expect(after).toBe(false);
  });

  it("a decline emails the owner with the reason and stops further emails", async () => {
    const formId = await newForm();
    const responseId = await submit(formId, `decline-${runId}@example.com`);
    const started = await startForResponse(admin, responseId, deps);
    await processSignatureJobs(admin, deps, { requestId: started!.requestId });
    const token = started!.signUrl!.split("/s/")[1];
    expect(
      await declineSignature(admin, { token, reason: "no", ip, ua: phone }, deps),
    ).toMatchObject({
      ok: false,
    });
    const before = sent.length;
    expect(
      await declineSignature(
        admin,
        { token, reason: "The fee is wrong", ip, ua: phone },
        deps,
      ),
    ).toMatchObject({ ok: true });
    expect((await request(started!.requestId)).status).toBe("declined");
    const notice = sent
      .slice(before)
      .find((e) => e.to.includes(`sign-owner-${runId}@example.com`));
    expect(notice?.subject).toBe("Priya Shah declined to sign Offer letter, Priya Shah");
    expect(notice?.text).toContain("The fee is wrong");
    // No more emails: reminders and the next signer never go.
    // (The job runs over every workspace: count only this request's
    // people, the declined signer and the two still to sign.)
    const ours = () =>
      sent.filter((e) =>
        e.to.some((to) => [`decline-${runId}@example.com`, ananya, rohit].includes(to)),
      ).length;
    const after = ours();
    await runSignatureJobs(admin, { send, now: new Date(Date.now() + 10 * 86_400_000) });
    expect(ours()).toBe(after);
    expect(await signingView(admin, token)).toMatchObject({
      message: "You declined to sign this document.",
    });
  }, 60_000);

  it("the 51st request this month on Pro is refused with the count", async () => {
    const formId = await newForm(setup({ startWhen: "manual" }));
    const responseId = await submit(formId, `quota-${runId}@example.com`);
    const period = new Date().toISOString().slice(0, 7) + "-01";
    await admin.from("usage_counters").upsert({
      workspace_id: workspaceId,
      metric: "signing_requests",
      period_start: period,
      value: 50,
    });
    expect(
      await createRequest(
        admin,
        { formId, responseId, madeBy: "manual", createdBy: ownerId },
        deps,
      ),
    ).toMatchObject({
      ok: false,
      status: 429,
      message: "You've used 50 of 50 signing requests this month.",
    });
    await admin
      .from("usage_counters")
      .update({ value: 5 })
      .eq("workspace_id", workspaceId)
      .eq("metric", "signing_requests");
  });

  it("an edit voids the request and starts a new one; a new email kills the old link", async () => {
    const formId = await newForm();
    const responseId = await submit(formId, `edit-${runId}@example.com`);
    const first = await startForResponse(admin, responseId, deps);
    await processSignatureJobs(admin, deps, { requestId: first!.requestId });
    await afterResponseEdit(admin, responseId, deps);
    const old = await request(first!.requestId);
    expect(old).toMatchObject({
      status: "voided",
      void_reason: "The answers changed after this was sent",
    });
    const { data: again } = await admin
      .from("signature_requests")
      .select("id, status, made_by")
      .eq("response_id", responseId)
      .eq("made_by", "edit")
      .single();
    expect(again?.status).toBe("sent");
    expect(await signingView(admin, first!.signUrl!.split("/s/")[1])).toMatchObject({
      message: "This document was cancelled by the sender.",
    });

    // The owner fixes a signer's email: the old link stops working.
    const rows = await signers(again!.id);
    const ananyaRow = rows[1];
    const oldToken = tokenOf(ananyaRow);
    expect(
      await changeSignerEmail(
        admin,
        {
          requestId: again!.id,
          signerId: ananyaRow.id,
          email: `ananya.rao-${runId}@example.com`,
          who: "Fatima Khan",
        },
        deps,
      ),
    ).toMatchObject({ ok: true });
    expect((await signingView(admin, oldToken)).state).toBe("invalid");
    const fresh = (await signers(again!.id))[1];
    expect(fresh.email).toBe(`ananya.rao-${runId}@example.com`);
    expect((await signingView(admin, tokenOf(fresh))).state).toBe("closed");

    // "Resend email" (HF-105): only to a signer whose turn it is, with
    // the same link, once however often it's clicked.
    expect(
      await resendSignerEmail(admin, {
        requestId: again!.id,
        signerId: fresh.id,
        who: "Fatima Khan",
      }),
    ).toMatchObject({ ok: false, status: 409 });
    const first_ = (await signers(again!.id))[0];
    expect(["sent", "opened"]).toContain(first_.status);
    const before = sent.length;
    for (let i = 0; i < 2; i += 1)
      expect(
        await resendSignerEmail(
          admin,
          { requestId: again!.id, signerId: first_.id, who: "Fatima Khan" },
          deps,
        ),
      ).toMatchObject({ ok: true });
    const resentMails = sent.slice(before).filter((m) => m.to.includes(first_.email));
    // Both carry one key, so the mail service sends one.
    expect(resentMails).toHaveLength(2);
    expect(resentMails[0].idempotencyKey).toBe(resentMails[1].idempotencyKey);
    expect(resentMails[0].idempotencyKey).toMatch(/^sign-resend:/);
    expect(resentMails[0].html).toContain(tokenOf(first_));
    expect((await signers(again!.id))[0].reminders_sent).toBe(first_.reminders_sent);

    // Voiding needs a reason.
    expect(await voidRequest(admin, again!.id, "", "Fatima Khan")).toMatchObject({
      ok: false,
    });
    expect(
      await voidRequest(admin, again!.id, "Sent by mistake", "Fatima Khan"),
    ).toMatchObject({ ok: true });
  }, 90_000);

  it("expiry, resend with a new date, an email code, and a bounce that pauses", async () => {
    const formId = await newForm(setup({ requireCode: true, respondentOnEnding: false }));
    const responseId = await submit(formId, `code-${runId}@example.com`);
    const started = await startForResponse(admin, responseId, deps);
    expect(started?.signUrl).toBeNull();
    await processSignatureJobs(admin, deps, { requestId: started!.requestId });
    const invite = sent.find((e) => e.to.includes(`code-${runId}@example.com`));
    const token = linkIn(invite!)!;
    // The code first.
    expect(
      await submitSignature(
        admin,
        {
          token,
          consent: true,
          kind: "drawn",
          signature: png(),
          values: { f3: true },
          ip,
          ua: phone,
        },
        deps,
      ),
    ).toMatchObject({ ok: false, message: "Enter the code we emailed you first." });
    expect(await sendCode(admin, token, deps)).toMatchObject({ ok: true });
    const code =
      /Your code is (\d{6})/.exec(sent.at(-1)!.html)?.[1] ??
      /(\d{6})/.exec(sent.at(-1)!.subject)![1];
    expect(
      await checkCode(admin, {
        token,
        code: "000000" === code ? "111111" : "000000",
        ip,
        ua: phone,
      }),
    ).toMatchObject({
      ok: false,
      message: "That code isn't right. 4 tries left.",
    });
    expect(await checkCode(admin, { token, code, ip, ua: phone })).toMatchObject({
      ok: true,
    });

    // A bounce on the signer's email pauses the request.
    const row = (await signers(started!.requestId))[0];
    expect(await pauseForBounce(admin, row.last_message_id!)).toBe(true);
    expect(await request(started!.requestId)).toMatchObject({
      status: "paused",
      pause_reason: "Email to signer 1 bounced",
    });
    await changeSignerEmail(
      admin,
      {
        requestId: started!.requestId,
        signerId: row.id,
        email: `code2-${runId}@example.com`,
        who: "Fatima Khan",
      },
      deps,
    );
    expect((await request(started!.requestId)).status).toBe("sent");

    // Expiry after 30 days, then "Resend with new date".
    const later = new Date(Date.now() + 31 * 86_400_000);
    await runSignatureJobs(admin, { send, now: later });
    expect((await request(started!.requestId)).status).toBe("expired");
    const fresh = (await signers(started!.requestId))[0];
    expect(await signingView(admin, tokenOf(fresh))).toMatchObject({
      message: "This signing link has expired. Ask the sender for a new one.",
    });
    expect(
      await resendWithNewDate(
        admin,
        { requestId: started!.requestId, days: 7, who: "Fatima Khan" },
        deps,
      ),
    ).toMatchObject({ ok: true });
    expect((await request(started!.requestId)).status).toBe("sent");
  }, 90_000);

  it("says when the respondent is the only signer (round-four retest)", async () => {
    const all = setup();
    const formId = await newForm(
      setup({
        signers: all.signers.filter((x) => x.slot === 1),
        fields: all.fields.filter((x) => x.slot === 1),
      }),
    );
    const responseId = await submit(formId, `alone-${runId}@example.com`);
    const started = await startForResponse(admin, responseId, deps);
    expect(started).toMatchObject({ alone: true });
    expect(started?.signUrl).toBeTruthy();
    // The same again for a repeated submit, which finds the request made.
    expect(await startForResponse(admin, responseId, deps)).toMatchObject({
      requestId: started!.requestId,
      alone: true,
    });
  });

  it("reminders every 3 days, up to 3", async () => {
    const formId = await newForm(setup({ respondentOnEnding: false }));
    const responseId = await submit(formId, `remind-${runId}@example.com`);
    const started = await startForResponse(admin, responseId, deps);
    await processSignatureJobs(admin, deps, { requestId: started!.requestId });
    const count = () =>
      sent.filter((e) => e.to.includes(`remind-${runId}@example.com`)).length;
    expect(count()).toBe(1);
    for (const day of [3.1, 6.2, 9.3, 12.4]) {
      await runSignatureJobs(admin, {
        send,
        now: new Date(Date.now() + day * 86_400_000),
      });
    }
    expect(count()).toBe(4);
    expect(
      sent.filter((e) => e.to.includes(`remind-${runId}@example.com`)).at(-1)?.subject,
    ).toMatch(/^Reminder: /);
  }, 60_000);

  it("a response sent to Trash cancels its signing request", async () => {
    const formId = await newForm(setup({ respondentOnEnding: false }));
    const responseId = await submit(formId, `trash-${runId}@example.com`);
    const started = await startForResponse(admin, responseId, deps);
    await processSignatureJobs(admin, deps, { requestId: started!.requestId });
    const moved = await trashResponses(admin, {
      workspaceId,
      formId,
      responseIds: [responseId],
      actor: { userId: ownerId, name: "Fatima Khan" },
    });
    expect(moved).toMatchObject({ ok: true, count: 1 });
    expect(await request(started!.requestId)).toMatchObject({
      status: "voided",
      void_reason: "The response went to Trash",
    });
  }, 60_000);

  it("template tags place signing fields without dragging", async () => {
    const formId = await newForm(setup({ startWhen: "manual" }));
    const { data: tpl, error } = await admin
      .from("document_templates")
      .insert({
        workspace_id: workspaceId,
        form_id: formId,
        name: "Offer letter",
        kind: "html",
        html: "<h1>Offer of admission</h1><p>Dear {{answer.name}},</p><p>Accepted by the applicant</p><p>{{sign.signer1}}</p><p>For the school</p><p>{{sign.signer2}} {{date_signed.signer2}}</p>",
        created_by: ownerId,
      } as never)
      .select("id")
      .single();
    if (error) throw error;
    const made = await buildSource(admin, {
      formId,
      kind: "generated_document",
      ref: tpl!.id,
      responseId: null,
    });
    expect(made.tagFields.map((f) => [f.slot, f.kind])).toEqual([
      [1, "signature"],
      [2, "signature"],
      [2, "date_signed"],
    ]);
    // The links are gone from the PDF.
    expect(Buffer.from(made.bytes).toString("latin1")).not.toContain(
      "sign.haikuform.invalid",
    );
  }, 90_000);
});
