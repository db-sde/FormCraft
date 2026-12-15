import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createServer, type Server } from "node:http";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { completeResponse, startResponse } from "@/domains/responses";
import {
  chatUrlContext,
  dispatchDueDeliveries,
  enqueueWebhookDeliveries,
} from "@/domains/webhooks/queries";
import { encryptJson } from "@/lib/crypto/encryption";

vi.mock("server-only", () => ({}));

/**
 * Teams and Discord alerts (P2 spec 3) against the real database and a
 * local stand-in for both services (never the real ones): an Adaptive
 * Card for Teams, an embed that pings nobody for Discord, a filter that
 * holds back small budgets, and quiet hours summed up in one message.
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
    { id: "q_name", type: "short_text", order: 0, label: "Name", settings: {} },
    {
      id: "q_phone",
      type: "phone",
      order: 1,
      label: "Phone",
      settings: { defaultCountry: "IN" },
    },
    { id: "q_budget", type: "number", order: 2, label: "Budget", settings: {} },
    { id: "q_note", type: "long_text", order: 3, label: "Anything else?", settings: {} },
    {
      id: "q_doc",
      type: "file_upload",
      order: 4,
      label: "ID proof",
      settings: { acceptedMimeTypes: ["application/pdf"], maxSizeMb: 10 },
    },
  ],
} as unknown as FormSchemaV1;

type Received = { path: string; body: Record<string, unknown> };
const received: Received[] = [];
let server: Server;
let base: string;
let ownerId: string;
let workspaceId: string;
let formId: string;

beforeAll(async () => {
  await new Promise<void>((resolve) => {
    server = createServer((req, res) => {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        received.push({ path: req.url ?? "", body: JSON.parse(body || "{}") });
        // Teams Workflows answer 202 with no body.
        res.writeHead(req.url?.startsWith("/teams") ? 202 : 204);
        res.end();
      });
    });
    server.listen(0, "127.0.0.1", () => {
      const a = server.address();
      if (a && typeof a === "object") base = `http://127.0.0.1:${a.port}`;
      resolve();
    });
  });
  const { data: user, error } = await admin.auth.admin.createUser({
    email: `chat-${runId}@example.com`,
    password: `Pw-${crypto.randomUUID()}`,
    email_confirm: true,
  });
  if (error) throw error;
  ownerId = user.user.id;
  const { data: ws } = await admin
    .from("workspaces")
    .insert({ name: "Kiran", slug: `chat-${runId}`, owner_id: ownerId, plan_id: "free" })
    .select("id")
    .single();
  workspaceId = ws!.id;
  const { data: form } = await admin
    .from("forms")
    .insert({
      workspace_id: workspaceId,
      title: "Property enquiry",
      slug: `chat-${runId}`,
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
  server?.close();
  await admin.from("workspaces").delete().eq("id", workspaceId);
  await admin.auth.admin.deleteUser(ownerId);
});

async function alert(
  kind: "teams" | "discord",
  path: string,
  config: Record<string, unknown>,
) {
  await admin.from("webhook_endpoints").delete().eq("form_id", formId);
  const { data, error } = await admin
    .from("webhook_endpoints")
    .insert({
      form_id: formId,
      kind,
      url: "https://discord.com/…masked",
      signing_secret: "whsec_unused",
      secret_url: encryptJson(
        `${base}${path}`,
        chatUrlContext(formId),
      ) as unknown as Json,
      config: { events: ["response.completed"], ...config } as Json,
    })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

async function respond(answers: Record<string, unknown>): Promise<string> {
  const { responseId } = await startResponse(admin, formId);
  const done = await completeResponse(
    admin,
    responseId,
    1,
    "q_note",
    answers as never,
    crypto.randomUUID(),
  );
  expect(done.ok).toBe(true);
  return responseId;
}

const PRIYA = {
  q_name: "Priya Shah",
  q_phone: "+919822012345",
  q_budget: 12000000,
  q_note: "@everyone call me after 6",
};

describe("Discord", () => {
  it("posts an embed with the answers that pings nobody", async () => {
    await alert("discord", "/discord", {});
    received.length = 0;
    const id = await respond(PRIYA);
    expect(await enqueueWebhookDeliveries(admin, id)).toBe(1);
    await dispatchDueDeliveries(admin, { responseId: id });
    expect(received).toHaveLength(1);
    const body = received[0].body as {
      username: string;
      allowed_mentions: { parse: string[] };
      embeds: { title: string; url: string; fields: { name: string; value: string }[] }[];
    };
    expect(body.username).toBe("Haikuform");
    expect(body.allowed_mentions).toEqual({ parse: [] });
    expect(body.embeds[0].title).toBe("New response: Property enquiry");
    expect(body.embeds[0].url).toMatch(new RegExp(`/forms/${formId}/responses/${id}$`));
    const fields = Object.fromEntries(
      body.embeds[0].fields.map((f) => [f.name, f.value]),
    );
    // Contact answers first; never the file upload.
    expect(body.embeds[0].fields[0].name).toBe("Phone");
    expect(fields).toMatchObject({
      Name: "Priya Shah",
      "Anything else?": "@everyone call me after 6",
    });
    expect(fields).not.toHaveProperty("ID proof");
    const { data: d } = await admin
      .from("webhook_deliveries")
      .select("status")
      .eq("response_id", id)
      .single();
    expect(d!.status).toBe("succeeded");
  });
});

describe("Microsoft Teams", () => {
  it("posts an Adaptive Card with the chosen answers and an Open response button", async () => {
    await alert("teams", "/teams", { questionIds: ["q_name", "q_budget"] });
    received.length = 0;
    const id = await respond(PRIYA);
    await enqueueWebhookDeliveries(admin, id);
    await dispatchDueDeliveries(admin, { responseId: id });
    const card = received[0].body as {
      type: string;
      attachments: { contentType: string; content: Record<string, unknown> }[];
    };
    expect(card.type).toBe("message");
    expect(card.attachments[0].contentType).toBe(
      "application/vnd.microsoft.card.adaptive",
    );
    const content = card.attachments[0].content as {
      version: string;
      body: { type: string; facts?: { title: string; value: string }[] }[];
      actions: { type: string; title: string; url: string }[];
    };
    expect(content.version).toBe("1.4");
    expect(content.body[1].facts).toEqual([
      { title: "Name", value: "Priya Shah" },
      { title: "Budget", value: "12000000" },
    ]);
    expect(content.actions[0]).toMatchObject({
      type: "Action.OpenUrl",
      title: "Open response",
    });
  });
});

describe("filters and quiet hours", () => {
  it("a ₹30,00,000 budget sends nothing when the filter wants more than ₹50,00,000", async () => {
    await alert("discord", "/discord", {
      condition: {
        type: "compare",
        left: { type: "answer", questionId: "q_budget" },
        op: "gt",
        right: { type: "literal", value: 5000000 },
      },
    });
    received.length = 0;
    const low = await respond({ ...PRIYA, q_budget: 3000000 });
    await enqueueWebhookDeliveries(admin, low);
    await dispatchDueDeliveries(admin, { responseId: low });
    expect(received).toHaveLength(0);
    const { data: d } = await admin
      .from("webhook_deliveries")
      .select("status, last_error")
      .eq("response_id", low)
      .single();
    expect(d).toEqual({
      status: "skipped",
      last_error: "Didn't match the alert's filter",
    });
    // Recorded, so the recovery sweep doesn't look for it again.
    const { data: missing } = await admin.rpc("responses_missing_webhook_delivery", {
      p_limit: 500,
    });
    expect((missing ?? []).some((m) => m.response_id === low)).toBe(false);

    const high = await respond(PRIYA);
    await enqueueWebhookDeliveries(admin, high);
    await dispatchDueDeliveries(admin, { responseId: high });
    expect(received).toHaveLength(1);
  });

  it("holds alerts in quiet hours and sends one summary with the count", async () => {
    // A window around now, in UTC.
    const hhmm = (ms: number) => new Date(ms).toISOString().slice(11, 16);
    const endpointId = await alert("teams", "/teams-quiet", {
      quietHours: {
        start: hhmm(Date.now() - 60 * 60_000),
        end: hhmm(Date.now() + 60 * 60_000),
        timeZone: "UTC",
      },
    });
    received.length = 0;
    const a = await respond(PRIYA);
    const b = await respond({ ...PRIYA, q_name: "Rahul Mehta" });
    await enqueueWebhookDeliveries(admin, a);
    await enqueueWebhookDeliveries(admin, b);
    await dispatchDueDeliveries(admin, { responseId: a });
    expect(received).toHaveLength(0);
    const { data: held } = await admin
      .from("webhook_deliveries")
      .select("dedupe_key, next_attempt_at, status")
      .eq("endpoint_id", endpointId);
    expect(held).toHaveLength(2);
    expect(
      held!.every((h) => h.status === "pending" && h.dedupe_key.startsWith("quiet:")),
    ).toBe(true);
    expect(new Date(held![0].next_attempt_at).getTime()).toBeGreaterThan(
      Date.now() + 50 * 60_000,
    );

    // The window ends.
    await admin
      .from("webhook_deliveries")
      .update({ next_attempt_at: new Date(Date.now() - 1000).toISOString() })
      .eq("endpoint_id", endpointId);
    await dispatchDueDeliveries(admin);
    const summaries = received.filter((r) => r.path === "/teams-quiet");
    expect(summaries).toHaveLength(1);
    const content = (
      summaries[0].body as { attachments: { content: { body: { text?: string }[] } }[] }
    ).attachments[0].content;
    expect(content.body[0].text).toMatch(
      /^2 new responses to Property enquiry during quiet hours/,
    );
    const { data: after } = await admin
      .from("webhook_deliveries")
      .select("status")
      .eq("endpoint_id", endpointId);
    expect(after!.every((d) => d.status === "succeeded")).toBe(true);
  });
});

describe("the link", () => {
  it("is encrypted for its form, and members can't read it", async () => {
    const endpointId = await alert("discord", "/discord", {});
    const { data } = await admin
      .from("webhook_endpoints")
      .select("url, secret_url")
      .eq("id", endpointId)
      .single();
    expect(JSON.stringify(data!.secret_url)).not.toContain("127.0.0.1");
    // Members read through column grants that don't include secret_url.
    const anon = createClient<Database>(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { persistSession: false } },
    );
    const { error } = await anon.from("webhook_endpoints").select("secret_url").limit(1);
    expect(error).not.toBeNull();
  });
});
