import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// Outside a request: work after the reply runs straight away, and the
// signed-in-member check is what each test says.
let member = false;
vi.mock("@/lib/auth/member-visit", () => ({
  isWorkspaceMemberVisit: async () => member,
}));
vi.mock("next/server", async (original) => ({
  ...(await original<typeof import("next/server")>()),
  after: (task: () => unknown) => void Promise.resolve().then(task),
}));

import { NextRequest } from "next/server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { completeResponse, startResponse } from "@/domains/responses";
import { countryRefusal, forgetCountryRule } from "@/domains/geo/server";
import type { GeoRule } from "@/domains/geo/rule";
import { createTestLink, DEFAULT_TEST_SETTINGS } from "@/domains/testing/links";
import { testLinkBlockedPage } from "@/domains/geo/test-gate";

/**
 * Restrict by country (P3 spec 54) against the real database: the rule's
 * shape, what the proxy may read, the server's check, phone numbers and
 * the log of blocked visits.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const admin: SupabaseClient<Database> = createClient<Database>(
  url,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
const anon: SupabaseClient<Database> = createClient<Database>(
  url,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
  { auth: { persistSession: false } },
);

const runId = crypto.randomUUID().slice(0, 8);
const slug = `country-rules-${runId}`;
const live = {
  schemaVersion: 1,
  meta: { title: "Property enquiry" },
  theme: { primaryColor: "#c43c26", backgroundColor: "#ffffff" },
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  questions: [
    { id: "q1", type: "short_text", order: 0, label: "Name", settings: {} },
    {
      id: "q2",
      type: "phone",
      order: 1,
      label: "Phone",
      settings: { defaultCountry: "IN" },
    },
    {
      id: "q3",
      type: "contact_info",
      order: 2,
      label: "Your details",
      required: false,
      settings: { fields: ["email", "phone"], requiredFields: [] },
    },
  ],
  logic: [],
} as unknown as Json;

const rule: GeoRule = {
  mode: "allow",
  countries: ["IN", "AE", "GB", "US", "SG"],
  unknown: "allow",
  message: { en: "Sorry, this form is for buyers in India and NRIs." },
  show_country: true,
  check_phone: true,
  phone_message: {
    en: "Please use a phone number from one of these countries: {countries}.",
  },
};

let userId: string;
let workspaceId: string;
let formId: string;

async function setRule(value: GeoRule | null) {
  const { error } = await admin
    .from("forms")
    .update({ geo_rule: value as unknown as Json })
    .eq("id", formId);
  if (error) throw error;
  forgetCountryRule(formId);
}

function request(country: string | null) {
  const headers = new Headers({ "user-agent": "Mozilla/5.0 (iPhone) Mobile" });
  if (country) headers.set("x-vercel-ip-country", country);
  return new NextRequest("http://localhost/api/responses/start", {
    method: "POST",
    headers,
  });
}

beforeAll(async () => {
  const { data: user, error } = await admin.auth.admin.createUser({
    email: `country-rules-${runId}@example.com`,
    password: crypto.randomUUID(),
    email_confirm: true,
  });
  if (error) throw error;
  userId = user.user.id;
  const { data: workspace } = await admin
    .from("workspaces")
    .insert({ name: "Kiran Realty", slug: `country-rules-${runId}`, owner_id: userId })
    .select("id")
    .single();
  workspaceId = workspace!.id;
  await admin
    .from("workspace_members")
    .insert({ workspace_id: workspaceId, user_id: userId, role: "owner" });
  const { data: form, error: formError } = await admin
    .from("forms")
    .insert({ workspace_id: workspaceId, title: "Enquiry", slug, created_by: userId })
    .select("id")
    .single();
  if (!form) throw new Error(JSON.stringify(formError));
  formId = form.id;
  await admin
    .from("form_versions")
    .insert({ form_id: formId, status: "draft", version_number: 1, schema: live });
  const { error: publishError } = await admin.rpc("publish_form_version", {
    target_form_id: formId,
    compiled_schema: live,
  });
  if (publishError) throw publishError;
}, 60_000);

afterAll(async () => {
  if (workspaceId) await admin.from("workspaces").delete().eq("id", workspaceId);
  if (userId) await admin.auth.admin.deleteUser(userId);
});

beforeEach(async () => {
  member = false;
  await admin.from("workspaces").update({ plan_id: "pro" }).eq("id", workspaceId);
  await admin.from("geo_blocks").delete().eq("form_id", formId);
  await admin.from("geo_block_days").delete().eq("form_id", formId);
  await setRule(rule);
});

describe("the stored rule", () => {
  it("the database refuses a rule of the wrong shape", async () => {
    for (const bad of [
      { ...rule, countries: [] },
      { ...rule, countries: ["india"] },
      { ...rule, mode: "maybe" },
      { ...rule, message: { en: "x".repeat(201) } },
      { ...rule, message: {} },
      { ...rule, show_country: "yes" },
    ]) {
      const { error } = await admin
        .from("forms")
        .update({ geo_rule: bad as unknown as Json })
        .eq("id", formId);
      expect(error?.message).toMatch(/forms_geo_rule_valid/);
    }
  });
});

describe("what the proxy reads", () => {
  it("gives anyone the rule and the page's look, by slug, on Pro", async () => {
    const { data, error } = await anon.rpc("form_public_gate", { p_slug: slug });
    expect(error).toBeNull();
    const gate = data as {
      archived: boolean;
      geo: {
        form_id: string;
        rule: GeoRule;
        title: string;
        language: string;
        theme: Record<string, unknown>;
      };
    };
    expect(gate.archived).toBe(false);
    expect(gate.geo.form_id).toBe(formId);
    expect(gate.geo.rule.countries).toEqual(rule.countries);
    expect(gate.geo.title).toBe("Property enquiry");
    expect(gate.geo.language).toBe("en");
    expect(gate.geo.theme.primaryColor).toBe("#c43c26");
    // Only the colours and logo of the theme.
    expect(Object.keys(gate.geo.theme).sort()).toEqual([
      "backgroundColor",
      "logoUrl",
      "primaryColor",
      "textColor",
    ]);
  });

  it("a plan without country rules has no rule", async () => {
    await admin.from("workspaces").update({ plan_id: "starter" }).eq("id", workspaceId);
    const { data } = await anon.rpc("form_public_gate", { p_slug: slug });
    expect((data as { geo: unknown }).geo).toBeNull();
  });

  it("anyone can't write the log or read it", async () => {
    const { error } = await anon.rpc("log_country_block", {
      p_form_id: formId,
      p_country: "BR",
      p_kind: "view",
      p_device: "phone",
      p_visitor_hash: "abcdef0123456789",
    });
    expect(error).not.toBeNull();
    const { error: readError } = await anon.from("geo_blocks").select("id").limit(1);
    expect(readError).not.toBeNull();
    const { error: ruleError } = await anon.rpc("country_rule_for", {
      p_form_id: formId,
    });
    expect(ruleError).not.toBeNull();
  });
});

describe("the server's check", () => {
  it("blocks Brazil with the owner's message, and lets India in", async () => {
    const refused = await countryRefusal(request("BR"), admin, { formId });
    expect(refused?.status).toBe(403);
    expect(await refused?.json()).toEqual({
      error: {
        code: "country_blocked",
        message: "Sorry, this form is for buyers in India and NRIs.",
      },
    });
    expect(await countryRefusal(request("IN"), admin, { formId })).toBeNull();
  });

  it("an unknown country follows the owner's choice", async () => {
    expect(await countryRefusal(request(null), admin, { formId })).toBeNull();
    await setRule({ ...rule, unknown: "block" });
    expect((await countryRefusal(request(null), admin, { formId }))?.status).toBe(403);
  });

  it("never blocks a signed-in member or a form without a rule; a test is blocked, unlogged (HF-108)", async () => {
    member = true;
    expect(await countryRefusal(request("DE"), admin, { formId })).toBeNull();
    member = false;
    const made = await createTestLink(admin, {
      workspaceId,
      formId,
      name: "Checks",
      target: "live",
      expiry: "24h",
      settings: DEFAULT_TEST_SETTINGS,
      createdBy: userId,
    });
    if (!made.ok) throw new Error(made.message);
    const { responseId } = await startResponse(admin, formId, {
      test: { linkId: made.id, target: "live" },
    });
    // A test link keeps the same visitors out as the live link...
    const refused = await countryRefusal(request("DE"), admin, { responseId });
    expect(refused?.status).toBe(403);
    // ...but never counts in the form's log.
    await new Promise((r) => setTimeout(r, 300));
    const { data: logged } = await admin
      .from("geo_blocks")
      .select("id")
      .eq("form_id", formId);
    expect(logged).toEqual([]);
    await setRule(null);
    expect(await countryRefusal(request("DE"), admin, { formId })).toBeNull();
  });

  it("a test link shows the blocked page like the live link, and its preview (HF-108)", async () => {
    const form = { slug, workspace_id: workspaceId };
    const at = (country: string, preview = false) =>
      testLinkBlockedPage(admin, form, { country, preview, lang: null });
    expect(await at("IN")).toBeNull();
    const page = await at("BR");
    expect(page).toContain("Sorry, this form is for buyers in India and NRIs.");
    expect(page).toContain("We think you&#39;re in Brazil.");
    expect(await at("IN", true)).toContain("Sorry, this form is for buyers");
    member = true;
    expect(await at("BR")).toBeNull();
  });

  it("a plan without country rules blocks nobody", async () => {
    await admin.from("workspaces").update({ plan_id: "free" }).eq("id", workspaceId);
    forgetCountryRule(formId);
    expect(await countryRefusal(request("BR"), admin, { formId })).toBeNull();
  });

  it("logs a blocked try at sending", async () => {
    await countryRefusal(request("BR"), admin, { formId }, "submit");
    await expect
      .poll(async () => {
        const { data } = await admin
          .from("geo_blocks")
          .select("country, kind, device")
          .eq("form_id", formId);
        return data;
      })
      .toEqual([{ country: "BR", kind: "submit", device: "phone" }]);
  });
});

describe("phone numbers", () => {
  it("refuses +62 with the phone message; +91 goes through", async () => {
    const first = await startResponse(admin, formId, {});
    const refused = await completeResponse(
      admin,
      first.responseId,
      1,
      "q2",
      { q1: "Ada", q2: "+62 812 3456 7890" },
      crypto.randomUUID(),
    );
    expect(refused.ok).toBe(false);
    if (refused.ok || !("errors" in refused)) throw new Error("expected errors");
    expect(refused.errors).toEqual([
      {
        questionId: "q2",
        reason: "country",
        message:
          "Please use a phone number from one of these countries: India, UAE, UK, US, Singapore.",
      },
    ]);

    const second = await startResponse(admin, formId, {});
    const sent = await completeResponse(
      admin,
      second.responseId,
      1,
      "q2",
      { q1: "Ada", q2: "+91 98220 12345" },
      crypto.randomUUID(),
    );
    expect(sent.ok).toBe(true);
  });

  it("refuses the same number on a test link (HF-108)", async () => {
    const made = await createTestLink(admin, {
      workspaceId,
      formId,
      name: "Phone check",
      target: "live",
      expiry: "24h",
      settings: DEFAULT_TEST_SETTINGS,
      createdBy: userId,
    });
    if (!made.ok) throw new Error(made.message);
    const { responseId } = await startResponse(admin, formId, {
      test: { linkId: made.id, target: "live" },
    });
    const refused = await completeResponse(
      admin,
      responseId,
      1,
      "q2",
      { q1: "Ada", q2: "+62 812 3456 7890" },
      crypto.randomUUID(),
    );
    expect(refused.ok).toBe(false);
    if (refused.ok || !("errors" in refused)) throw new Error("expected errors");
    expect(refused.errors[0]).toMatchObject({ questionId: "q2", reason: "country" });
  });

  it("checks the phone in a contact-info question too (round two)", async () => {
    const first = await startResponse(admin, formId, {});
    const refused = await completeResponse(
      admin,
      first.responseId,
      1,
      "q3",
      { q1: "Ada", q2: "+91 98220 12345", q3: { phone: "+62 812 3456 7890" } },
      crypto.randomUUID(),
    );
    expect(refused.ok).toBe(false);
    if (refused.ok || !("errors" in refused)) throw new Error("expected errors");
    expect(refused.errors[0]).toMatchObject({ questionId: "q3", reason: "country" });

    const second = await startResponse(admin, formId, {});
    const sent = await completeResponse(
      admin,
      second.responseId,
      1,
      "q3",
      { q1: "Ada", q2: "+91 98220 12345", q3: { phone: "+91 98220 12345" } },
      crypto.randomUUID(),
    );
    expect(sent.ok).toBe(true);
  });

  it("a number without a code takes the question's country", async () => {
    const { responseId } = await startResponse(admin, formId, {});
    const sent = await completeResponse(
      admin,
      responseId,
      1,
      "q2",
      { q1: "Ada", q2: "98220 12345" },
      crypto.randomUUID(),
    );
    expect(sent.ok).toBe(true);
  });
});

describe("the log", () => {
  const log = (kind: string, hash = "visitor-hash-0001") =>
    admin.rpc("log_country_block", {
      p_form_id: formId,
      p_country: "br",
      p_kind: kind,
      p_device: "phone",
      p_visitor_hash: hash,
    });

  it("keeps one row per visitor, kind and hour, and counts the day once", async () => {
    for (let i = 0; i < 10; i += 1) expect((await log("view")).error).toBeNull();
    await log("submit");
    await log("view", "visitor-hash-0002");
    const { data: rows } = await admin
      .from("geo_blocks")
      .select("country, kind, workspace_id")
      .eq("form_id", formId);
    expect(rows).toHaveLength(3);
    expect(rows!.every((r) => r.country === "BR" && r.workspace_id === workspaceId)).toBe(
      true,
    );
    const { data: days } = await admin
      .from("geo_block_days")
      .select("blocked")
      .eq("form_id", formId);
    expect(days).toEqual([{ blocked: 3 }]);
  });

  it("an unknown country is XX; a bad kind is refused", async () => {
    await admin.rpc("log_country_block", {
      p_form_id: formId,
      p_country: "",
      p_kind: "view",
      p_device: "computer",
      p_visitor_hash: "visitor-hash-0003",
    });
    const { data } = await admin
      .from("geo_blocks")
      .select("country")
      .eq("form_id", formId);
    expect(data).toEqual([{ country: "XX" }]);
    expect((await log("answers")).error).not.toBeNull();
  });
});
