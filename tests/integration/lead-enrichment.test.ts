import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import sharp from "sharp";
import type { Database, Json } from "@/lib/supabase/database.types";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import type { OutgoingEmail, Send } from "@/domains/notifications/mailer";
import { completeResponse, startResponse } from "@/domains/responses";
import {
  afterEnriched,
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
 * connector mappings reading the company name. Also: "Look up again"
 * keeps a known company, the cache per provider, waiting deliveries
 * keeping their time, who may read it (RLS), and moved forms.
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
let otherWorkspaceId: string | null = null;
const extraUsers: string[] = [];
/** The first enriched response (meera@brightloom.io). */
let meeraId: string;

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

async function setLimit(limit: number) {
  const { error } = await admin
    .from("workspaces")
    .update({ enrichment_monthly_limit: limit })
    .eq("id", workspaceId);
  if (error) throw error;
}

/** A signed-in member's own client (RLS applies). */
async function signedIn(role: "admin" | "viewer" | null, permissions: Json = {}) {
  const email = `enrich-${role ?? "stranger"}-${crypto.randomUUID().slice(0, 6)}@example.com`;
  const password = crypto.randomUUID();
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) throw error;
  extraUsers.push(data.user.id);
  if (role)
    await admin.from("workspace_members").insert({
      workspace_id: workspaceId,
      user_id: data.user.id,
      role,
      permissions,
    });
  const client = createClient<Database>(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    { auth: { persistSession: false } },
  );
  const { error: signInError } = await client.auth.signInWithPassword({
    email,
    password,
  });
  if (signInError) throw signInError;
  return client;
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
  if (otherWorkspaceId)
    await admin.from("workspaces").delete().eq("id", otherWorkspaceId);
  for (const id of extraUsers) await admin.auth.admin.deleteUser(id);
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
    meeraId = id;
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
    // The limit is the workspace's, whatever a form's settings say.
    await setSettings({ monthlyLimit: 100_000, fillGaps: false });
    await setLimit(2);
    const calls = pdlCalls.length;
    const row = await enrich(await respond("sam@newco.dev"));
    expect(row.status).toBe("skipped");
    expect(row.reason).toBe("limit_reached");
    expect(pdlCalls.length).toBe(calls);
    const u = await usage();
    expect(u?.provider_lookups).toBe(2);
    expect(u?.paused_at).not.toBeNull();
  });

  it("keeps the known company when Look up again hits the limit", async () => {
    await startEnrichment(admin, meeraId, { refresh: true });
    const { data: during } = await admin
      .from("response_enrichments")
      .select("status, data")
      .eq("response_id", meeraId)
      .single();
    expect(during?.status).toBe("pending");
    expect((during?.data as { name?: string } | null)?.name).toBe("Brightloom Analytics");
    const row = await runEnrichmentNow(admin, meeraId, 15_000, deps);
    expect(row?.status).toBe("enriched");
    expect(row?.reason).toBe("limit_reached");
    expect(row?.source).toBe("peopledatalabs");
    expect((row?.data as { name?: string }).name).toBe("Brightloom Analytics");
  });

  it("doesn't let a website-only cached answer stand in for the provider", async () => {
    await setLimit(500);
    await setSettings({ source: "website" });
    // (The wrong-key check above asked People Data Labs once already.)
    const before = pdlCalls.filter((d) => d === "acme-robotics.com").length;
    const first = await enrich(await respond("a@acme-robotics.com"));
    expect(first.source).toBe("website");
    // Now with People Data Labs: it is asked (it knows nothing; the
    // reader fills in), and that answer is kept for People Data Labs.
    await setSettings({});
    const second = await enrich(await respond("b@acme-robotics.com"));
    expect(second.status).toBe("enriched");
    expect(second.source).toBe("website");
    expect(pdlCalls.filter((d) => d === "acme-robotics.com")).toHaveLength(before + 1);
    const hits = (await usage())?.cache_hits ?? 0;
    const third = await enrich(await respond("c@acme-robotics.com"));
    expect(third.source).toBe("website");
    expect((third.data as { name?: string }).name).toBe("Acme Robotics");
    expect(pdlCalls.filter((d) => d === "acme-robotics.com")).toHaveLength(before + 1);
    expect((await usage())?.cache_hits).toBe(hits + 1);
  });

  it("puts the company in waiting deliveries without changing when they go", async () => {
    const { data: endpoint, error } = await admin
      .from("webhook_endpoints")
      .insert({
        form_id: formId,
        url: "https://hooks.example.com/enrich",
        signing_secret: "whsec_enrichment_test",
      })
      .select("id")
      .single();
    if (error) throw error;
    const later = new Date(Date.now() + 8 * 60 * 60_000).toISOString();
    const { data: delivery, error: dError } = await admin
      .from("webhook_deliveries")
      .insert({
        endpoint_id: endpoint.id,
        response_id: meeraId,
        event_type: "response.completed",
        payload: { eventType: "response.completed" },
        status: "pending",
        next_attempt_at: later,
      })
      .select("id")
      .single();
    if (dError) throw dError;
    await afterEnriched(admin, meeraId);
    const { data: after } = await admin
      .from("webhook_deliveries")
      .select("status, next_attempt_at, payload")
      .eq("id", delivery.id)
      .single();
    expect(after?.status).toBe("pending");
    expect(Date.parse(after!.next_attempt_at)).toBe(Date.parse(later));
    expect(
      (after?.payload as { enrichment?: { company?: { name?: string } } }).enrichment
        ?.company?.name,
    ).toBe("Brightloom Analytics");
    await admin.from("webhook_endpoints").delete().eq("id", endpoint.id);
  });

  it("shows enrichment only to members who may see responses", async () => {
    const reader = await signedIn("admin");
    const blocked = await signedIn("viewer", { view_responses: false });
    const stranger = await signedIn(null);
    const read = async (c: SupabaseClient<Database>) => ({
      rows:
        (await c.from("response_enrichments").select("response_id").eq("form_id", formId))
          .data?.length ?? 0,
      cache:
        (
          await c
            .from("enrichment_cache")
            .select("domain")
            .eq("workspace_id", workspaceId)
        ).data?.length ?? 0,
      usage:
        (await c.from("enrichment_usage").select("month").eq("workspace_id", workspaceId))
          .data?.length ?? 0,
    });
    const ok = await read(reader);
    expect(ok.rows).toBeGreaterThan(0);
    expect(ok.cache).toBeGreaterThan(0);
    expect(ok.usage).toBe(1);
    expect(await read(blocked)).toMatchObject({ rows: 0, cache: 0 });
    expect(await read(stranger)).toEqual({ rows: 0, cache: 0, usage: 0 });
    // Logos: the workspace's members only.
    const path = `${workspaceId}/brightloom.io.png`;
    const signed = await reader.storage
      .from("enrichment-logos")
      .createSignedUrl(path, 60);
    expect(signed.data?.signedUrl).toBeTruthy();
    const refused = await stranger.storage
      .from("enrichment-logos")
      .createSignedUrl(path, 60);
    expect(refused.data?.signedUrl ?? null).toBeNull();
    // A confidential form hides each response's company, and new
    // responses aren't enriched at all.
    const { error: confError } = await admin
      .from("forms")
      .update({ confidential: { threshold: 3 } as Json })
      .eq("id", formId);
    if (confError) throw confError;
    try {
      expect((await read(reader)).rows).toBe(0);
      const id = await respond("dana@brightloom.io");
      expect(await startEnrichment(admin, id)).toBeNull();
    } finally {
      await admin.from("forms").update({ confidential: null }).eq("id", formId);
    }
  }, 30_000);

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

  it("moves a response's enrichment with its form", async () => {
    // Left behind in an archive form (move_form's "leave responses").
    const { data: archive, error } = await admin
      .from("forms")
      .insert({
        workspace_id: workspaceId,
        title: "Book a demo (archive)",
        slug: `enrich-archive-${runId}`,
        created_by: ownerId,
      })
      .select("id")
      .single();
    if (error) throw error;
    const { data: arjun } = await admin
      .from("response_enrichments")
      .select("response_id")
      .eq("form_id", formId)
      .neq("response_id", meeraId)
      .eq("status", "enriched")
      .limit(1)
      .single();
    const { error: moveError } = await admin
      .from("responses")
      .update({ form_id: archive.id })
      .eq("id", arjun!.response_id);
    if (moveError) throw moveError;
    const { data: left } = await admin
      .from("response_enrichments")
      .select("form_id, workspace_id")
      .eq("response_id", arjun!.response_id)
      .single();
    expect(left).toEqual({ form_id: archive.id, workspace_id: workspaceId });
    // The form itself to another workspace.
    const { data: ws } = await admin
      .from("workspaces")
      .insert({
        name: "Another team",
        slug: `enrich-b-${runId}`,
        owner_id: ownerId,
        plan_id: "pro",
      })
      .select("id")
      .single();
    otherWorkspaceId = ws!.id;
    const { error: formMoveError } = await admin
      .from("forms")
      .update({ workspace_id: otherWorkspaceId })
      .eq("id", formId);
    if (formMoveError) throw formMoveError;
    const { data: moved } = await admin
      .from("response_enrichments")
      .select("workspace_id")
      .eq("form_id", formId);
    expect(moved?.length).toBeGreaterThan(0);
    expect(new Set(moved!.map((r) => r.workspace_id))).toEqual(
      new Set([otherWorkspaceId]),
    );
    const { data: stayed } = await admin
      .from("response_enrichments")
      .select("workspace_id")
      .eq("response_id", arjun!.response_id)
      .single();
    expect(stayed?.workspace_id).toBe(workspaceId);
  });
});
