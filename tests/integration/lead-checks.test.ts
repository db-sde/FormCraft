import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  buildResponsesTable,
  completeResponse,
  startResponse,
} from "@/domains/responses";
import { checkEmail, domainHasMail } from "@/domains/leads/email-checks";
import { dnsMailLookup } from "@/domains/leads/mail-lookup";
import { refreshDisposableList } from "@/domains/leads/disposable-list";
import { certificateJson, verifyCertificate } from "@/domains/leads/certificates";
import { emailChecksOf } from "@/domains/leads/checks";
import { restoreTrashItem, trashResponses } from "@/domains/trash";
import { issueEditLink, updateFromEditLink } from "@/domains/responses/edits";
import { startFakeDnsServer, DISPOSABLE_LIST } from "../e2e/fake-dns-server.mjs";

vi.mock("server-only", () => ({}));

/**
 * Lead checks (P2 spec 5) against the real database (migration 128) and
 * a stand-in DNS server: the lists, mail-server lookups and their cache,
 * a timeout that lets the address through, the submit's 422 reasons,
 * phone numbers stored in E.164, and consent certificates sealed with the
 * response, insert-only and checkable.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const admin: SupabaseClient<Database> = createClient<Database>(
  url,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
const runId = crypto.randomUUID().slice(0, 8);
const DNS_PORT = 4629;

let ownerId: string;
let workspaceId: string;
let closeDns: () => Promise<void>;

const checks = (c: Record<string, unknown>) =>
  emailChecksOf({
    id: "q",
    type: "email",
    order: 0,
    label: "Email",
    required: false,
    settings: { checks: c },
  } as never);

const schema = {
  schemaVersion: 1,
  meta: { title: "Site visit" },
  theme: {
    primaryColor: "#0f172a",
    backgroundColor: "#ffffff",
    fontFamily: "inter",
    buttonStyle: "rounded",
  },
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  logic: [],
  questions: [
    {
      id: "q_email",
      type: "email",
      order: 0,
      label: "Work email",
      required: true,
      settings: { checks: { typos: true, mx: true, disposable: true, workOnly: true } },
    },
    {
      id: "q_phone",
      type: "phone",
      order: 1,
      label: "Mobile",
      required: true,
      settings: {
        defaultCountry: "IN",
        checks: { valid: true, blockFake: true, mobileOnly: true },
      },
    },
    {
      id: "q_ok",
      type: "checkbox",
      order: 2,
      label: "Calls",
      required: true,
      settings: { consent: true, text: "I agree that Kiran Realty may call me" },
    },
  ],
} as unknown as FormSchemaV1;

async function newForm(keep: boolean): Promise<string> {
  const { data: form, error } = await admin
    .from("forms")
    .insert({
      workspace_id: workspaceId,
      title: "Site visit",
      slug: `lead-${runId}-${crypto.randomUUID().slice(0, 6)}`,
      created_by: ownerId,
      keep_consent_certificates: keep,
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
  const { error: publishError } = await admin.rpc("publish_form_version", {
    target_form_id: form.id,
    compiled_schema: schema as unknown as Json,
  });
  if (publishError) throw publishError;
  return form.id;
}

async function submit(formId: string, answers: Record<string, unknown>) {
  const { responseId } = await startResponse(admin, formId);
  const result = await completeResponse(
    admin,
    responseId,
    0,
    "q_ok",
    answers as never,
    crypto.randomUUID(),
    {
      ip: "49.36.112.18",
      consent: {
        pageUrl: "https://kiranrealty.in/visit?utm=x",
        ticks: { q_ok: new Date(Date.now() - 5000).toISOString() },
        userAgent: "Mozilla/5.0 (Linux; Android 15) Chrome/131.0 Mobile Safari/537.36",
      },
    },
  );
  return { responseId, result };
}

const good = {
  q_email: `priya@kiran-${runId}.test`,
  q_phone: "+91 98220 12345",
  q_ok: { value: true },
};

beforeAll(async () => {
  closeDns = await startFakeDnsServer(DNS_PORT);
  process.env.EMAIL_DNS_SERVERS = `127.0.0.1:${DNS_PORT}`;
  const { data, error } = await admin.auth.admin.createUser({
    email: `lead-${runId}@example.com`,
    password: crypto.randomUUID(),
    email_confirm: true,
  });
  if (error) throw error;
  ownerId = data.user.id;
  const { data: ws } = await admin
    .from("workspaces")
    .insert({
      name: "Leads",
      slug: `lead-${runId}`,
      owner_id: ownerId,
      plan_id: "business",
    })
    .select("id")
    .single();
  workspaceId = ws!.id;
  await admin.from("workspace_members").insert({
    workspace_id: workspaceId,
    user_id: ownerId,
    role: "owner",
    permissions: {},
  });
}, 60_000);

afterAll(async () => {
  await admin.from("workspaces").delete().eq("id", workspaceId);
  await admin.auth.admin.deleteUser(ownerId);
  await admin.from("email_domain_checks").delete().like("domain", `%${runId}%`);
  await closeDns();
});

describe("email checks", () => {
  it("blocks throwaway, free and team addresses as set, and only on Pro for Pro checks", async () => {
    const all = checks({ disposable: true, role: true, workOnly: true });
    expect(await checkEmail(admin, "x@mailinator.com", all, { pro: true })).toMatchObject(
      {
        ok: false,
        reason: "disposable",
      },
    );
    expect(
      await checkEmail(admin, "x@mailinator.com", all, { pro: false }),
    ).toMatchObject({
      ok: true,
    });
    // Work email only is Pro and up too (bug list D-10).
    expect(await checkEmail(admin, "priya@gmail.com", all, { pro: false })).toMatchObject(
      { ok: true },
    );
    expect(await checkEmail(admin, "priya@gmail.com", all, { pro: true })).toMatchObject({
      ok: false,
      reason: "free",
      message: "Please use your work email",
    });
    expect(
      await checkEmail(admin, "sales@kiranrealty.in", all, { pro: true }),
    ).toMatchObject({ ok: false, reason: "role" });
    // A throwaway service's subdomain is still throwaway.
    expect(
      await checkEmail(admin, "x@eu.mailinator.com", all, { pro: true }),
    ).toMatchObject({ ok: false, reason: "disposable" });
  });

  it("keeps to the allowed domains", async () => {
    const internal = checks({ allowedDomains: ["kiranrealty.in"] });
    expect(
      await checkEmail(admin, "a@pune.kiranrealty.in", internal, { pro: false }),
    ).toMatchObject({ ok: true });
    expect(await checkEmail(admin, "a@other.in", internal, { pro: false })).toMatchObject(
      {
        ok: false,
        reason: "not_allowed",
      },
    );
  });

  it("looks the mail server up, caches the answer, and lets a timeout through", async () => {
    const lookup = dnsMailLookup(400);
    const mx = checks({ mx: true });
    expect(
      await checkEmail(admin, `a@nomail-${runId}.test`, mx, { pro: true, lookup }),
    ).toMatchObject({ ok: false, reason: "no_mail" });
    expect(
      await checkEmail(admin, `a@nullmx-${runId}.test`, mx, { pro: true, lookup }),
    ).toMatchObject({ ok: false, reason: "no_mail" });
    expect(
      await checkEmail(admin, `a@real-${runId}.test`, mx, { pro: true, lookup }),
    ).toEqual({ ok: true, hasMail: true });
    // The DNS server never answers: the address is accepted, not cached.
    const started = Date.now();
    expect(
      await checkEmail(admin, `a@slowdns-${runId}.test`, mx, { pro: true, lookup }),
    ).toEqual({ ok: true, hasMail: null });
    expect(Date.now() - started).toBeLessThan(2000);
    const { data: cached } = await admin
      .from("email_domain_checks")
      .select("domain, accepts_mail")
      .like("domain", `%${runId}%`)
      .order("domain");
    expect(cached).toEqual([
      { domain: `nomail-${runId}.test`, accepts_mail: false },
      { domain: `nullmx-${runId}.test`, accepts_mail: false },
      { domain: `real-${runId}.test`, accepts_mail: true },
    ]);
    // From the cache: a lookup that would fail isn't asked.
    const never = vi.fn(async () => null);
    expect(await domainHasMail(admin, `real-${runId}.test`, never)).toBe(true);
    expect(never).not.toHaveBeenCalled();
  });

  it("refreshes the throwaway list weekly and keeps Haikuform's own entries", async () => {
    const body = DISPOSABLE_LIST.join("\n") + "\n# comment\n";
    const fakeFetch = vi.fn(async () => new Response(body)) as unknown as typeof fetch;
    const done = await refreshDisposableList(admin, { fetch: fakeFetch, force: true });
    // mailinator.com is on Haikuform's own list already: left alone.
    expect(done).toMatchObject({ refreshed: true, count: DISPOSABLE_LIST.length - 1 });
    const again = await refreshDisposableList(admin, { fetch: fakeFetch });
    expect(again.refreshed).toBe(false);
    const { count } = await admin
      .from("email_domain_lists")
      .select("domain", { count: "exact", head: true })
      .eq("kind", "disposable")
      .eq("source", "haikuform");
    expect(count).toBeGreaterThan(40);
    // Too short a list is a broken download: nothing changes.
    const short = vi.fn(async () => new Response("a.test\n")) as unknown as typeof fetch;
    await expect(
      refreshDisposableList(admin, { fetch: short, force: true }),
    ).rejects.toThrow();
    const { data: still } = await admin
      .from("email_domain_lists")
      .select("domain")
      .eq("domain", "e2e-throwaway.test");
    expect(still).toHaveLength(1);
    // Leave the open list's rows out of later runs' way.
    await admin.from("email_domain_lists").delete().neq("source", "haikuform");
  });
});

describe("on submit", () => {
  it("refuses blocked answers with a reason, and stores phones in E.164", async () => {
    const formId = await newForm(false);
    const blocked = await submit(formId, { ...good, q_email: "x@mailinator.com" });
    expect(blocked.result).toMatchObject({ ok: false, code: "invalid_answer" });
    expect((blocked.result as { errors: unknown[] }).errors).toEqual([
      expect.objectContaining({ questionId: "q_email", reason: "disposable" }),
    ]);
    const fake = await submit(formId, { ...good, q_phone: "+91 9999999999" });
    expect((fake.result as { errors: unknown[] }).errors).toEqual([
      expect.objectContaining({ questionId: "q_phone", reason: "fake" }),
    ]);
    const landline = await submit(formId, { ...good, q_phone: "020 2553 0000" });
    expect((landline.result as { errors: unknown[] }).errors).toEqual([
      expect.objectContaining({ questionId: "q_phone", reason: "landline" }),
    ]);

    const ok = await submit(formId, good);
    expect(ok.result.ok).toBe(true);
    const { data: phone } = await admin
      .from("answers")
      .select("value")
      .eq("response_id", ok.responseId)
      .eq("question_id", "q_phone")
      .single();
    expect(phone!.value).toBe("+919822012345");
    // The form doesn't keep certificates.
    const { count } = await admin
      .from("consent_certificates")
      .select("id", { count: "exact", head: true })
      .eq("response_id", ok.responseId);
    expect(count).toBe(0);
  });

  it("below Pro, only the checks every plan has apply", async () => {
    await admin.from("workspaces").update({ plan_id: "free" }).eq("id", workspaceId);
    try {
      const formId = await newForm(true);
      // Throwaway, landline and (bug list D-10) free addresses pass: those
      // checks are all Pro's.
      const ok = await submit(formId, {
        ...good,
        q_email: "x@mailinator.com",
        q_phone: "020 2553 0000",
      });
      expect(ok.result.ok).toBe(true);
      const free = await submit(formId, { ...good, q_email: "x@gmail.com" });
      expect(free.result.ok).toBe(true);
      // No certificate below Business.
      const { count } = await admin
        .from("consent_certificates")
        .select("id", { count: "exact", head: true })
        .eq("response_id", ok.responseId);
      expect(count).toBe(0);
    } finally {
      await admin
        .from("workspaces")
        .update({ plan_id: "business" })
        .eq("id", workspaceId);
    }
  });
});

describe("consent certificates", () => {
  it("puts each certificate's link in the export (retest HF-44)", async () => {
    const formId = await newForm(true);
    const { responseId } = await submit(formId, good);
    const { columns, rows } = await buildResponsesTable(admin, formId);
    expect(columns).toContain("Consent certificate");
    const row = rows.find((r) => r["Response ID"] === responseId) ?? rows[0]!;
    expect(String(row["Consent certificate"])).toContain(responseId);
  });

  it("seals one with the response, insert-only, and verifies it", async () => {
    const formId = await newForm(true);
    const { responseId, result } = await submit(formId, good);
    expect(result.ok).toBe(true);
    const { data: cert } = await admin
      .from("consent_certificates")
      .select("id, workspace_id, body, content_hash, signature")
      .eq("response_id", responseId)
      .single();
    expect(cert!.id).toMatch(/^HKC(-[0-9A-HJKMNP-TV-Z]{4}){3}$/);
    expect(cert!.workspace_id).toBe(workspaceId);
    // Numbered as Version history numbers it: the first published
    // version is 1, though the draft before it took number 1 (retest HF-44).
    expect(cert!.body).toMatchObject({
      responseId,
      formId,
      formVersion: 1,
      pageUrl: "https://kiranrealty.in/visit",
      ipAddress: "49.36.112.18",
      consents: [
        {
          questionId: "q_ok",
          checked: true,
          language: "en",
          text: expect.stringContaining("I agree that Kiran Realty may call me"),
          checkedAt: expect.any(String),
        },
      ],
    });

    // Even the service role can't change it.
    const { error: updateError } = await admin
      .from("consent_certificates")
      .update({ signature: "0".repeat(64) })
      .eq("id", cert!.id);
    expect(updateError).not.toBeNull();

    const file = certificateJson(cert!);
    expect(await verifyCertificate(admin, cert!.id, file)).toBe("match");
    // One changed byte in a value.
    const tampered = file.replace("49.36.112.18", "49.36.112.19");
    expect(await verifyCertificate(admin, cert!.id, tampered)).toBe("mismatch");
    expect(await verifyCertificate(admin, cert!.id, "not json")).toBe("unreadable");
    expect(await verifyCertificate(admin, "HKC-0000-0000-0000", file)).toBe("unknown");
    // Another certificate's file under this id.
    const other = await submit(formId, good);
    const { data: otherCert } = await admin
      .from("consent_certificates")
      .select("id, body, content_hash, signature")
      .eq("response_id", other.responseId)
      .single();
    expect(await verifyCertificate(admin, cert!.id, certificateJson(otherCert!))).toBe(
      "mismatch",
    );

    // Trash takes it with the response; restoring brings it back as it was.
    const trashed = await trashResponses(admin, {
      workspaceId,
      formId,
      responseIds: [responseId],
      actor: { userId: ownerId, name: "Owner" },
    });
    if (!trashed.ok) throw new Error("not trashed");
    const { count: inTrash } = await admin
      .from("consent_certificates")
      .select("id", { count: "exact", head: true })
      .eq("id", cert!.id);
    expect(inTrash).toBe(0);
    expect((await restoreTrashItem(admin, trashed.itemId, { withForm: false })).ok).toBe(
      true,
    );
    expect(await verifyCertificate(admin, cert!.id, file)).toBe("match");

    // Deleting the response deletes its certificate.
    await admin.from("responses").delete().eq("id", responseId);
    const { count } = await admin
      .from("consent_certificates")
      .select("id", { count: "exact", head: true })
      .eq("id", cert!.id);
    expect(count).toBe(0);
  });

  it("an edit can't change a consent its certificate recorded", async () => {
    const EDITS = {
      enabled: true,
      viaEnding: true,
      viaEmail: false,
      window: "7d",
      locked: [] as string[],
      notify: false,
      integrations: false,
    };
    const optional = structuredClone(schema) as unknown as {
      questions: { id: string; required: boolean }[];
    };
    optional.questions.find((q) => q.id === "q_ok")!.required = false;
    for (const keep of [true, false]) {
      const formId = await newForm(keep);
      await admin
        .from("forms")
        .update({ response_edits: EDITS as unknown as Json })
        .eq("id", formId);
      await admin.rpc("publish_form_version", {
        target_form_id: formId,
        compiled_schema: optional as unknown as Json,
      });
      const { responseId, result } = await submit(formId, good);
      expect(result.ok).toBe(true);
      const link = (await issueEditLink(admin, responseId))!;
      const untick = await updateFromEditLink(admin, link.token, {
        version: 1,
        answers: { q_email: good.q_email, q_phone: good.q_phone, q_ok: { value: false } },
      });
      if (keep) {
        expect(untick.ok).toBe(false);
        if (!untick.ok) {
          expect([untick.status, untick.code]).toEqual([422, "locked_changed"]);
          expect(untick.errors?.[0].questionId).toBe("q_ok");
        }
        // Other answers still change; the consent, left out, stays as it was.
        const other = await updateFromEditLink(admin, link.token, {
          version: 1,
          answers: { q_email: good.q_email, q_phone: "+91 98220 54321" },
        });
        expect(other).toMatchObject({ ok: true });
        const { data: kept } = await admin
          .from("answers")
          .select("value")
          .eq("response_id", responseId)
          .eq("question_id", "q_ok")
          .single();
        expect(kept!.value).toMatchObject({ value: true });
      } else {
        // No certificate: nothing to keep in step with.
        expect(untick.ok).toBe(true);
      }
    }
  });

  it("records an unticked optional consent as unticked", async () => {
    const formId = await newForm(true);
    const optional = structuredClone(schema) as unknown as {
      questions: { id: string; required: boolean }[];
    };
    optional.questions.find((q) => q.id === "q_ok")!.required = false;
    const { error } = await admin.rpc("publish_form_version", {
      target_form_id: formId,
      compiled_schema: optional as unknown as Json,
    });
    expect(error).toBeNull();
    const { responseId, result } = await submit(formId, {
      q_email: good.q_email,
      q_phone: good.q_phone,
    });
    expect(result.ok).toBe(true);
    const { data: cert } = await admin
      .from("consent_certificates")
      .select("body")
      .eq("response_id", responseId)
      .single();
    expect((cert!.body as { consents: unknown[] }).consents).toEqual([
      expect.objectContaining({ questionId: "q_ok", checked: false }),
    ]);
  });
});
