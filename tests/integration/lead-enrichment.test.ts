import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import sharp from "sharp";
import type { Database, Json } from "@/lib/supabase/database.types";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import type { OutgoingEmail, Send } from "@/domains/notifications/mailer";
import { completeResponse, startResponse } from "@/domains/responses";
import {
  runEnrichmentNow,
  startEnrichment,
  type EngineDeps,
} from "@/domains/enrichment/engine";
import { connectKey } from "@/domains/enrichment/manage";
import {
  DEFAULT_SETTINGS,
  monthKey,
  type EnrichmentSettings,
} from "@/domains/enrichment/settings";
import { loadResponseContext } from "@/domains/responses/context";
import { resolveSource } from "@/domains/connectors/mapping";
import { contactProperties } from "@/domains/integrations/hubspot";
import { createTestLink, DEFAULT_TEST_SETTINGS } from "@/domains/testing/links";

vi.mock("server-only", () => ({}));

/**
 * Lead enrichment (P3 spec 59) against the real database (migration
 * 158), with People Data Labs, the company websites, DNS and email all
 * stand-ins: a found company with a logo from the free reader, a free
 * domain skipped without a lookup, the cache, one lookup for two
 * responses at once, a wrong key ("needs attention") with the reader
 * still filling in, the monthly limit pausing it, and the HubSpot and
 * connector mappings reading the company name.
 */
const admin: SupabaseClient<Database> = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
const runId = crypto.randomUUID().slice(0, 8);
let ownerId: string;
let workspaceId: string;
let formId: string;

const schema = {
  schemaVersion: 1,
  meta: { title: "Book a demo" },
  theme: {
    primaryColor: "#0f172a",
    backgroundColor: "#ffffff",
    fontFamily: "inter",
    buttonStyle: "rounded",
  },
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  logic: [],
  hiddenFields: [],
  questions: [
    {
      id: "q_email",
      type: "email",
      order: 0,
      label: "Work email",
      required: true,
      settings: {},
    },
  ],
} as unknown as FormSchemaV1;

// --- stand-ins ------------------------------------------------------------------

/** Provider lookups by domain, and how People Data Labs answers. */
const pdlCalls: string[] = [];
let pdlKeyWorks = true;
const PDL: Record<string, unknown> = {
  "brightloom.io": {
    status: 200,
    display_name: "Brightloom Analytics",
    size: "51-200",
    industry: "software",
    location: { locality: "bengaluru", country: "india" },
    linkedin_url: "linkedin.com/company/brightloom",
    website: "brightloom.io",
  },
  "twin.io": { status: 200, display_name: "Twin Labs", size: "11-50" },
};
const providerFetch = (async (input: string | URL | Request) => {
  const url = new URL(typeof input === "string" ? input : input.toString());
  const domain = url.searchParams.get("website") ?? "";
  if (domain === "haikuform.com")
    return Response.json({ status: 200, name: "haikuform" });
  pdlCalls.push(domain);
  if (!pdlKeyWorks) return new Response("{}", { status: 401 });
  // A little slow, like the real thing: two at once overlap.
  await new Promise((r) => setTimeout(r, 150));
  const body = PDL[domain];
  return body
    ? Response.json(body, { headers: { "x-totallimit-remaining": "9500" } })
    : new Response("{}", { status: 404 });
}) as typeof fetch;

let iconPng: Buffer;
const pages: Record<string, string> = {
  "brightloom.io": `<html><head><title>Brightloom</title>
    <meta property="og:site_name" content="Brightloom">
    <link rel="apple-touch-icon" href="/icon.png"></head></html>`,
  "acme-robotics.com": `<html><head><title>Acme Robotics | Home</title>
    <script type="application/ld+json">{"@type":"Organization","name":"Acme Robotics","logo":"https://acme-robotics.com/logo.png"}</script>
    </head></html>`,
};
const readerFetch = async (url: string) => {
  const u = new URL(url);
  if (u.pathname === "/robots.txt") return new Response("", { status: 404 });
  if (u.pathname.endsWith(".png"))
    return new Response(new Uint8Array(iconPng), {
      headers: { "content-type": "image/png" },
    });
  const html = pages[u.hostname];
  return html
    ? new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } })
    : new Response("", { status: 404 });
};
const emails: OutgoingEmail[] = [];
const send: Send = async (email) => {
  emails.push(email);
  return { ok: true };
};
const deps: EngineDeps = {
  fetch: providerFetch,
  reader: { fetch: readerFetch, resolve: async () => ["93.184.216.34"] },
  send,
};

async function setSettings(over: Partial<EnrichmentSettings>) {
  const settings: EnrichmentSettings = {
    ...DEFAULT_SETTINGS,
    on: true,
    questionId: "q_email",
    source: "peopledatalabs",
    ...over,
  };
  const { error } = await admin
    .from("forms")
    .update({ enrichment: settings as unknown as Json })
    .eq("id", formId);
  if (error) throw error;
}

/** A completed response with this email, enriched as a submit would. */
async function respond(email: string) {
  const { responseId } = await startResponse(admin, formId);
  const done = await completeResponse(
    admin,
    responseId,
    0,
    "q_email",
    { q_email: email } as never,
    crypto.randomUUID(),
  );
  expect(done.ok).toBe(true);
  return responseId;
}

async function enrich(responseId: string) {
  const started = await startEnrichment(admin, responseId);
  if (started?.status === "pending")
    await runEnrichmentNow(admin, responseId, 15_000, deps);
  const { data } = await admin
    .from("response_enrichments")
    .select("*")
    .eq("response_id", responseId)
    .single();
  return data!;
}

async function usage() {
  const { data } = await admin
    .from("enrichment_usage")
    .select("*")
    .eq("workspace_id", workspaceId)
    .eq("month", monthKey(Date.now()))
    .maybeSingle();
  return data;
}

beforeAll(async () => {
  iconPng = await sharp({
    create: { width: 32, height: 32, channels: 4, background: "#123456" },
  })
    .png()
    .toBuffer();
  const { data, error } = await admin.auth.admin.createUser({
    email: `enrich-owner-${runId}@example.com`,
    password: crypto.randomUUID(),
    email_confirm: true,
  });
  if (error) throw error;
  ownerId = data.user.id;
  const { data: ws } = await admin
    .from("workspaces")
    .insert({
      name: "Brightloom sales",
      slug: `enrich-${runId}`,
      owner_id: ownerId,
      plan_id: "pro",
    })
    .select("id")
    .single();
  workspaceId = ws!.id;
  await admin.from("workspace_members").upsert({
    workspace_id: workspaceId,
    user_id: ownerId,
    role: "owner",
    permissions: {},
  });
  const { data: form, error: formError } = await admin
    .from("forms")
    .insert({
      workspace_id: workspaceId,
      title: "Book a demo",
      slug: `enrich-${runId}`,
      created_by: ownerId,
    })
    .select("id")
    .single();
  if (formError) throw formError;
  formId = form.id;
  await admin.from("form_versions").insert({
    form_id: formId,
    status: "draft",
    version_number: 1,
    schema: schema as unknown as Json,
  });
  const { error: pubError } = await admin.rpc("publish_form_version", {
    target_form_id: formId,
    compiled_schema: schema as unknown as Json,
  });
  if (pubError) throw pubError;
}, 60_000);

afterAll(async () => {
  const { data: logos } = await admin.storage.from("enrichment-logos").list(workspaceId);
  if (logos?.length)
    await admin.storage
      .from("enrichment-logos")
      .remove(logos.map((f) => `${workspaceId}/${f.name}`));
  const { error } = await admin.from("workspaces").delete().eq("id", workspaceId);
  expect(error).toBeNull();
  await admin.auth.admin.deleteUser(ownerId);
});

describe("lead enrichment", () => {
  it("connects a People Data Labs key, keeping only its last four characters", async () => {
    const result = await connectKey(
      admin,
      {
        workspaceId,
        userId: ownerId,
        provider: "peopledatalabs",
        key: "pdl_test_key_9a3f",
      },
      providerFetch,
    );
    expect(result).toMatchObject({ ok: true, ending: "9a3f" });
    const { data } = await admin
      .from("connector_connections")
      .select("label, status, settings")
      .eq("workspace_id", workspaceId)
      .eq("provider", "peopledatalabs")
      .single();
    expect(data?.label).toBe("People Data Labs key ending 9a3f");
    expect(JSON.stringify(data)).not.toContain("pdl_test_key");
    await setSettings({});
  });

  it("enriches meera@brightloom.io, with the logo from the company's website", async () => {
    const id = await respond("meera@brightloom.io");
    const row = await enrich(id);
    expect(row.status).toBe("enriched");
    expect(row.source).toBe("peopledatalabs");
    const data = row.data as Record<string, unknown>;
    expect(data).toMatchObject({
      name: "Brightloom Analytics",
      size: "51 to 200",
      industry: "Software",
      linkedin: "https://www.linkedin.com/company/brightloom",
    });
    expect(String(data.location)).toMatch(/^Bengaluru/);
    expect(data.logo_path).toBe(`${workspaceId}/brightloom.io.png`);
    expect(data.fromWebsite).toContain("logo");
    expect(pdlCalls).toEqual(["brightloom.io"]);
    expect((await usage())?.provider_lookups).toBe(1);
  });

  it("feeds HubSpot and connector mappings the company name", async () => {
    const { data: rows } = await admin
      .from("response_enrichments")
      .select("response_id")
      .eq("form_id", formId)
      .eq("status", "enriched")
      .limit(1);
    const ctx = await loadResponseContext(admin, rows![0].response_id);
    expect(ctx?.enrichment?.status).toBe("enriched");
    expect(resolveSource(ctx!, "company:name")).toBe("Brightloom Analytics");
    const props = contactProperties(
      schema,
      ctx!.answers as Record<string, unknown>,
      { email: "q_email", company: "company:name" },
      ctx!.enrichment!.company,
    );
    expect(props.company).toBe("Brightloom Analytics");
  });

  it("skips rahul.v@gmail.com as a free email provider, without a lookup", async () => {
    const row = await enrich(await respond("rahul.v@gmail.com"));
    expect(row.status).toBe("skipped");
    expect(row.reason).toBe("free_domain");
    expect(row.domain).toBe("gmail.com");
    expect((await usage())?.provider_lookups).toBe(1);
    expect(pdlCalls).toEqual(["brightloom.io"]);
  });

  it("uses the cache for a second lead from the same domain", async () => {
    const row = await enrich(await respond("arjun@brightloom.io"));
    expect(row.status).toBe("enriched");
    expect((row.data as { name?: string }).name).toBe("Brightloom Analytics");
    const u = await usage();
    expect(u?.provider_lookups).toBe(1);
    expect(u?.cache_hits).toBe(1);
    expect(pdlCalls).toEqual(["brightloom.io"]);
  });

  it("spends one lookup for two responses from a new domain at once", async () => {
    const [a, b] = await Promise.all([respond("one@twin.io"), respond("two@twin.io")]);
    const [ra, rb] = await Promise.all([enrich(a), enrich(b)]);
    expect(ra.status).toBe("enriched");
    expect(rb.status).toBe("enriched");
    expect(pdlCalls.filter((d) => d === "twin.io")).toHaveLength(1);
    expect((await usage())?.provider_lookups).toBe(2);
  }, 30_000);

  it("marks a wrong key 'needs attention' and still fills in from the website", async () => {
    pdlKeyWorks = false;
    const row = await enrich(await respond("lee@acme-robotics.com"));
    expect(row.status).toBe("enriched");
    expect(row.source).toBe("website");
    expect((row.data as { name?: string }).name).toBe("Acme Robotics");
    expect((row.data as { logo_path?: string }).logo_path).toBe(
      `${workspaceId}/acme-robotics.com.png`,
    );
    const { data: conn } = await admin
      .from("connector_connections")
      .select("status")
      .eq("workspace_id", workspaceId)
      .eq("provider", "peopledatalabs")
      .single();
    expect(conn?.status).toBe("invalid");
    // The refused lookup isn't counted against the month.
    expect((await usage())?.provider_lookups).toBe(2);
    expect(emails.some((e) => /needs attention|People Data Labs/i.test(e.subject))).toBe(
      true,
    );
  });

  it("pauses at the monthly limit with the message", async () => {
    pdlKeyWorks = true;
    await connectKey(
      admin,
      {
        workspaceId,
        userId: ownerId,
        provider: "peopledatalabs",
        key: "pdl_test_key_9a3f",
      },
      providerFetch,
    );
    await setSettings({ monthlyLimit: 2, fillGaps: false });
    const calls = pdlCalls.length;
    const row = await enrich(await respond("sam@newco.dev"));
    expect(row.status).toBe("skipped");
    expect(row.reason).toBe("limit_reached");
    expect(pdlCalls.length).toBe(calls);
    const u = await usage();
    expect(u?.provider_lookups).toBe(2);
    expect(u?.paused_at).not.toBeNull();
  });

  it("doesn't enrich test responses", async () => {
    const made = await createTestLink(admin, {
      workspaceId,
      formId,
      name: "Enrichment check",
      target: "live",
      expiry: "24h",
      settings: DEFAULT_TEST_SETTINGS,
      createdBy: ownerId,
    });
    if (!made.ok) throw new Error(made.message);
    const { responseId } = await startResponse(admin, formId, {
      test: { linkId: made.id, target: "live" },
    });
    const done = await completeResponse(
      admin,
      responseId,
      0,
      "q_email",
      { q_email: "tester@brightloom.io" } as never,
      crypto.randomUUID(),
    );
    expect(done.ok).toBe(true);
    expect(await startEnrichment(admin, responseId)).toBeNull();
  });
});
