import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { completeResponse, startResponse } from "@/domains/responses";
import "@/domains/connectors/registry";
import { saveConnection } from "@/domains/connectors/framework";
import { enqueueConnectorSyncs } from "@/domains/connectors/links";

vi.mock("server-only", () => ({}));

/**
 * Email marketing beyond Mailchimp (P2 spec 2) against the real database,
 * each app faked at the fetch level: Brevo, ActiveCampaign, MailerLite
 * and Mailchimp add Priya to the chosen list with her first and last name
 * split, her phone in E.164 and her tags; consent is honoured; a phone
 * Brevo refuses is dropped, not the contact; a deleted list pauses the
 * link.
 */
const admin: SupabaseClient<Database> = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
const runId = crypto.randomUUID().slice(0, 8);

const schema = {
  schemaVersion: 1,
  meta: { title: "Property enquiry" },
  theme: {
    primaryColor: "#0f172a",
    backgroundColor: "#ffffff",
    fontFamily: "inter",
    buttonStyle: "rounded",
  },
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  logic: [],
  questions: [
    { id: "q_name", type: "short_text", order: 0, label: "Full name", settings: {} },
    { id: "q_email", type: "email", order: 1, label: "Email", settings: {} },
    {
      id: "q_phone",
      type: "phone",
      order: 2,
      label: "WhatsApp number",
      settings: { defaultCountry: "IN" },
    },
    {
      id: "q_intent",
      type: "single_select",
      order: 3,
      label: "Looking to buy or rent?",
      settings: {
        options: [
          { id: "buy", label: "Buy" },
          { id: "rent", label: "Rent" },
        ],
      },
    },
    { id: "q_city", type: "short_text", order: 4, label: "City", settings: {} },
    {
      id: "q_ok",
      type: "checkbox",
      order: 5,
      label: "Updates",
      required: false,
      settings: { text: "Send me new listings by email", consent: true },
    },
  ],
} as unknown as FormSchemaV1;

const EMAIL = "Priya.Shah@Example.com ";

let ownerId: string;
let workspaceId: string;
let formId: string;

beforeAll(async () => {
  const { data: user, error } = await admin.auth.admin.createUser({
    email: `mkt-${runId}@example.com`,
    password: `Pw-${crypto.randomUUID()}`,
    email_confirm: true,
  });
  if (error) throw error;
  ownerId = user.user.id;
  const { data: ws } = await admin
    .from("workspaces")
    .insert({
      name: "Kiran Realty",
      slug: `mkt-${runId}`,
      owner_id: ownerId,
      plan_id: "starter",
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
  const { data: form } = await admin
    .from("forms")
    .insert({
      workspace_id: workspaceId,
      title: "Property enquiry",
      slug: `mkt-${runId}`,
      created_by: ownerId,
    })
    .select("id")
    .single();
  formId = form!.id;
  const s = schema as unknown as Json;
  await admin
    .from("form_versions")
    .insert({ form_id: formId, status: "draft", version_number: 1, schema: s });
  const { error: pub } = await admin.rpc("publish_form_version", {
    target_form_id: formId,
    compiled_schema: s,
  });
  if (pub) throw pub;
}, 60_000);

afterAll(async () => {
  await admin.from("workspaces").delete().eq("id", workspaceId);
  await admin.auth.admin.deleteUser(ownerId);
});

async function submitted(answers: Record<string, unknown> = {}): Promise<string> {
  const { responseId } = await startResponse(admin, formId);
  const done = await completeResponse(
    admin,
    responseId,
    1,
    "q_ok",
    {
      q_name: "Priya  Shah",
      q_email: EMAIL,
      q_phone: "+91 98220 12345",
      q_intent: "buy",
      q_city: "Pune",
      q_ok: true,
      ...answers,
    } as never,
    crypto.randomUUID(),
  );
  expect(done.ok).toBe(true);
  return responseId;
}

async function connect(
  provider: string,
  settings: Record<string, string>,
  secrets: Record<string, string>,
) {
  await saveConnection(admin, {
    workspaceId,
    userId: null,
    provider,
    tokens: { accessToken: Object.values(secrets)[0], extra: secrets },
    label: provider,
    settings,
    createdBy: ownerId,
  });
}

async function link(
  provider: string,
  settings: Record<string, unknown>,
  mapping: { field: string; source: string }[],
): Promise<string> {
  await admin.from("connector_links").delete().eq("form_id", formId);
  const { data, error } = await admin
    .from("connector_links")
    .insert({
      form_id: formId,
      provider,
      settings: {
        emailSource: "answer:q_email",
        consentQuestionId: "q_ok",
        ...settings,
      } as Json,
      mapping: mapping as Json,
    })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

async function jobOf(responseId: string) {
  const { data } = await admin
    .from("connector_jobs")
    .select("*")
    .eq("response_id", responseId)
    .order("created_at");
  return (data ?? [])[0];
}

type Call = {
  method: string;
  url: string;
  headers: Record<string, string>;
  body: unknown;
};
function recorder(handle: (call: Call) => [number, unknown]) {
  const calls: Call[] = [];
  const fetcher = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const raw = typeof init?.body === "string" ? init.body : null;
    const call: Call = {
      method: init?.method ?? "GET",
      url: String(input),
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: raw ? JSON.parse(raw) : null,
    };
    calls.push(call);
    const [status, data] = handle(call);
    return new Response(status === 204 ? null : JSON.stringify(data), { status });
  }) as typeof fetch;
  return { fetcher, calls };
}

const NAME_MAP = (first: string) => [
  { field: "__full_name", source: "answer:q_name" },
  { field: first, source: "answer:q_phone" },
];

describe("Brevo", () => {
  it("adds Priya to the list: name split, phone in E.164, CITY, consent flag", async () => {
    await connect("brevo", {}, { apiKey: "xkeysib-test" });
    await link("brevo", { listId: "7" }, [
      ...NAME_MAP("SMS"),
      { field: "CITY", source: "answer:q_city" },
    ]);
    const app = recorder(() => [201, { id: 991 }]);
    const id = await submitted();
    await enqueueConnectorSyncs(admin, id, { fetch: app.fetcher });
    expect(app.calls).toHaveLength(1);
    expect(app.calls[0].url).toBe("https://api.brevo.com/v3/contacts");
    expect(app.calls[0].headers["api-key"]).toBe("xkeysib-test");
    expect(app.calls[0].body).toEqual({
      email: "priya.shah@example.com",
      attributes: {
        FIRSTNAME: "Priya",
        LASTNAME: "Shah",
        SMS: "+919822012345",
        CITY: "Pune",
      },
      listIds: [7],
      updateEnabled: true,
      emailBlacklisted: false,
    });
    expect(await jobOf(id)).toMatchObject({
      status: "succeeded",
      result: { status: "Added" },
    });

    // Sent again with a new phone: the same contact is updated (by email).
    const again = recorder(() => [204, null]);
    const second = await submitted({ q_phone: "+91 90000 11111" });
    await enqueueConnectorSyncs(admin, second, { fetch: again.fetcher });
    expect(again.calls[0].body).toMatchObject({
      email: "priya.shah@example.com",
      updateEnabled: true,
      attributes: { SMS: "+919000011111" },
    });
    expect(await jobOf(second)).toMatchObject({ result: { status: "Updated" } });
  });

  it("skips an unticked consent box, with the reason", async () => {
    await link("brevo", { listId: "7" }, []);
    const app = recorder(() => [201, {}]);
    const id = await submitted({ q_ok: undefined });
    await enqueueConnectorSyncs(admin, id, { fetch: app.fetcher });
    expect(app.calls).toHaveLength(0);
    expect(await jobOf(id)).toMatchObject({
      status: "skipped",
      last_error: "No marketing consent",
    });
  });

  it("drops a phone Brevo refuses and still adds the contact", async () => {
    await link("brevo", { listId: "7" }, NAME_MAP("SMS"));
    const app = recorder((call) =>
      (call.body as { attributes: Record<string, unknown> }).attributes.SMS
        ? [
            400,
            {
              code: "duplicate_parameter",
              message: "SMS is already associated with another Contact",
            },
          ]
        : [201, { id: 5 }],
    );
    const id = await submitted();
    await enqueueConnectorSyncs(admin, id, { fetch: app.fetcher });
    expect(app.calls).toHaveLength(2);
    expect(await jobOf(id)).toMatchObject({
      status: "succeeded",
      last_error: "Sent without the phone: Brevo didn't take it",
    });
  });

  it("double opt-in goes through Brevo's confirmation with the template", async () => {
    await link("brevo", { listId: "7", doubleOptIn: true, templateId: "14" }, []);
    const app = recorder(() => [201, {}]);
    const id = await submitted();
    await enqueueConnectorSyncs(admin, id, { fetch: app.fetcher });
    expect(app.calls[0].url).toBe(
      "https://api.brevo.com/v3/contacts/doubleOptinConfirmation",
    );
    expect(app.calls[0].body).toMatchObject({
      email: "priya.shah@example.com",
      includeListIds: [7],
      templateId: 14,
    });
    expect((app.calls[0].body as { redirectionUrl: string }).redirectionUrl).toMatch(
      /\/subscribed$/,
    );
    expect(await jobOf(id)).toMatchObject({
      result: { status: "Waiting for confirmation" },
    });
  });

  it("pauses the link when the list was deleted, and saving waits", async () => {
    const linkId = await link("brevo", { listId: "7" }, []);
    const app = recorder((call) =>
      call.method === "GET"
        ? [404, { message: "List not found" }]
        : [400, { message: "Invalid list" }],
    );
    const id = await submitted();
    await enqueueConnectorSyncs(admin, id, { fetch: app.fetcher });
    expect(await jobOf(id)).toMatchObject({
      status: "exhausted",
      last_error: "The Brevo list was deleted",
    });
    const { data: row } = await admin
      .from("connector_links")
      .select("paused_reason")
      .eq("id", linkId)
      .single();
    expect(row!.paused_reason).toBe("destination_missing");
    // New responses wait for another list.
    const next = await submitted();
    await enqueueConnectorSyncs(admin, next, { fetch: app.fetcher });
    expect(await jobOf(next)).toMatchObject({ status: "held", held_reason: "paused" });
  });
});

describe("ActiveCampaign", () => {
  it("syncs the contact, adds them to the list and tags them", async () => {
    await connect("activecampaign", { host: "kiran.api-us1.com" }, { apiKey: "ac_key" });
    await link(
      "activecampaign",
      { listId: "3", tags: ["Website lead"], tagQuestionId: "q_intent" },
      [...NAME_MAP("phone"), { field: "field.12", source: "answer:q_city" }],
    );
    const app = recorder((call) => {
      if (call.url.endsWith("/contact/sync")) return [201, { contact: { id: "55" } }];
      if (call.url.includes("/tags?search=Website"))
        return [200, { tags: [{ id: "8", tag: "website lead" }] }];
      if (call.url.includes("/tags?search=")) return [200, { tags: [] }];
      if (call.url.endsWith("/tags")) return [201, { tag: { id: "9" } }];
      return [201, {}];
    });
    const id = await submitted();
    await enqueueConnectorSyncs(admin, id, { fetch: app.fetcher });
    expect(await jobOf(id)).toMatchObject({ status: "succeeded" });
    const posts = app.calls.filter((c) => c.method === "POST");
    expect(posts[0]).toMatchObject({
      url: "https://kiran.api-us1.com/api/3/contact/sync",
      body: {
        contact: {
          email: "priya.shah@example.com",
          firstName: "Priya",
          lastName: "Shah",
          phone: "+919822012345",
          fieldValues: [{ field: "12", value: "Pune" }],
        },
      },
    });
    expect(posts[0].headers["api-token"]).toBe("ac_key");
    expect(posts[1].body).toEqual({ contactList: { list: 3, contact: 55, status: 1 } });
    // "Website lead" existed; "Buy" (from the answer) was made.
    expect(
      posts.filter((c) => c.url.endsWith("/contactTags")).map((c) => c.body),
    ).toEqual([
      { contactTag: { contact: 55, tag: 8 } },
      { contactTag: { contact: 55, tag: 9 } },
    ]);
    expect(posts.find((c) => c.url.endsWith("/tags"))!.body).toMatchObject({
      tag: { tag: "Buy" },
    });
  });
});

describe("MailerLite", () => {
  it("adds a new subscriber unconfirmed with double opt-in; tags become groups", async () => {
    await connect("mailerlite", {}, { apiKey: "ml_token" });
    await link("mailerlite", { groupId: "100", doubleOptIn: true, tags: ["Pune"] }, [
      { field: "__full_name", source: "answer:q_name" },
      { field: "phone", source: "answer:q_phone" },
    ]);
    const app = recorder((call) => {
      if (call.url.includes("/subscribers/")) return [404, { message: "Not found" }];
      if (call.url.includes("/groups?"))
        return [200, { data: [{ id: "100", name: "Leads" }], meta: { last_page: 1 } }];
      if (call.url.endsWith("/groups")) return [201, { data: { id: "200" } }];
      return [201, { data: { id: "s1" } }];
    });
    const id = await submitted();
    await enqueueConnectorSyncs(admin, id, { fetch: app.fetcher });
    expect(await jobOf(id)).toMatchObject({
      status: "succeeded",
      result: { status: "Waiting for confirmation" },
    });
    const upsert = app.calls.find(
      (c) => c.method === "POST" && c.url.endsWith("/subscribers"),
    )!;
    expect(upsert.headers.authorization).toBe("Bearer ml_token");
    expect(upsert.body).toEqual({
      email: "priya.shah@example.com",
      fields: { name: "Priya", last_name: "Shah", phone: "+919822012345" },
      groups: ["100", "200"],
      status: "unconfirmed",
    });
  });

  it("leaves people already there when updating is off", async () => {
    await link("mailerlite", { groupId: "100", updateExisting: false }, []);
    const app = recorder(() => [200, { data: { id: "s1" } }]);
    const id = await submitted();
    await enqueueConnectorSyncs(admin, id, { fetch: app.fetcher });
    expect(app.calls).toHaveLength(1);
    expect(await jobOf(id)).toMatchObject({
      status: "skipped",
      last_error: "Already on the list",
    });
  });

  it("pauses when the group was deleted", async () => {
    const linkId = await link("mailerlite", { groupId: "100" }, []);
    const app = recorder((call) => {
      if (call.url.includes("/subscribers/")) return [404, {}];
      if (call.url.includes("/groups?"))
        return [200, { data: [], meta: { last_page: 1 } }];
      return [422, { message: "The selected groups.0 is invalid." }];
    });
    const id = await submitted();
    await enqueueConnectorSyncs(admin, id, { fetch: app.fetcher });
    const { data: row } = await admin
      .from("connector_links")
      .select("paused_reason")
      .eq("id", linkId)
      .single();
    expect(row!.paused_reason).toBe("destination_missing");
  });
});

describe("Mailchimp keeps working, with the shared consent and tags", () => {
  it("adds a ticked respondent with FNAME/LNAME and a tag from the answer", async () => {
    await saveConnection(admin, {
      workspaceId,
      userId: null,
      provider: "mailchimp",
      tokens: { accessToken: "mc_token" },
      label: "mailchimp",
      settings: { dc: "us21" },
      createdBy: ownerId,
    });
    await link(
      "mailchimp",
      { audienceId: "aud1", tagQuestionId: "q_intent", tags: ["web"] },
      [
        { field: "__full_name", source: "answer:q_name" },
        { field: "PHONE", source: "answer:q_phone" },
      ],
    );
    const app = recorder(() => [200, { status: "pending" }]);
    const id = await submitted();
    await enqueueConnectorSyncs(admin, id, { fetch: app.fetcher });
    expect(await jobOf(id)).toMatchObject({ status: "succeeded" });
    expect(app.calls[0]).toMatchObject({
      method: "PUT",
      body: {
        email_address: "priya.shah@example.com",
        status_if_new: "pending",
        merge_fields: { FNAME: "Priya", LNAME: "Shah", PHONE: "+919822012345" },
      },
    });
    expect(app.calls[1].body).toEqual({
      tags: [
        { name: "web", status: "active" },
        { name: "Buy", status: "active" },
      ],
    });
  });

  it("an old link with no consent setting still sends (nothing to redo)", async () => {
    await admin.from("connector_links").delete().eq("form_id", formId);
    await admin.from("connector_links").insert({
      form_id: formId,
      provider: "mailchimp",
      settings: {
        audienceId: "aud1",
        emailSource: "answer:q_email",
        doubleOptIn: true,
        tags: [],
      },
      mapping: [],
    });
    const app = recorder(() => [200, { status: "subscribed" }]);
    const id = await submitted({ q_ok: undefined });
    await enqueueConnectorSyncs(admin, id, { fetch: app.fetcher });
    expect(await jobOf(id)).toMatchObject({ status: "succeeded" });
  });
});
