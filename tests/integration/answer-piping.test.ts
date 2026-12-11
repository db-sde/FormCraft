import { afterAll, beforeAll, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import {
  buildResponsesTable,
  completeResponse,
  startResponse,
} from "@/domains/responses";
import { enqueueWebhookDeliveries } from "@/domains/webhooks/queries";
import { parseFormSchema } from "@/domains/forms/schema";

/** Answer piping (P1 spec 14) after a real submission: the export and
 * webhook deliveries show a piped choice as the respondent saw it, with
 * its fixed id kept for logic. Nothing extra is stored: it's re-derived
 * from the response's own form version. */
const admin = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
const runId = crypto.randomUUID().slice(0, 8);
const schema = parseFormSchema({
  schemaVersion: 1,
  meta: { title: "Pipes" },
  theme: {},
  endings: [{ id: "end", title: "Done", isDefault: true }],
  questions: [
    {
      id: "area",
      type: "single_select",
      order: 0,
      label: "Which area?",
      settings: {
        options: [
          { id: "baner", label: "Baner" },
          { id: "wakad", label: "Wakad" },
        ],
      },
    },
    {
      id: "send",
      type: "multi_select",
      order: 1,
      label: "What should we send first?",
      settings: {
        options: [
          { id: "listings", label: "New listings in {{answer:area|your chosen area}}" },
          { id: "loans", label: "Home loan offers" },
        ],
      },
    },
  ],
  logic: [],
});

let userId: string;
let workspaceId: string;
let formId: string;

beforeAll(async () => {
  const { data: user } = await admin.auth.admin.createUser({
    email: `pipes-${runId}@example.com`,
    password: crypto.randomUUID(),
    email_confirm: true,
  });
  userId = user!.user!.id;
  const { data: ws } = await admin
    .from("workspaces")
    .insert({ name: "Pipes", slug: `pipes-${runId}`, owner_id: userId })
    .select("id")
    .single();
  workspaceId = ws!.id;
  const { data: form } = await admin
    .from("forms")
    .insert({
      workspace_id: workspaceId,
      title: "Pipes",
      slug: `pipes-${runId}`,
      created_by: userId,
    })
    .select("id")
    .single();
  formId = form!.id;
  await admin.from("form_versions").insert({
    form_id: formId,
    status: "draft",
    version_number: 1,
    schema: schema as unknown as Json,
  });
  const { error } = await admin.rpc("publish_form_version", {
    target_form_id: formId,
    compiled_schema: schema as unknown as Json,
  });
  if (error) throw error;
});

afterAll(async () => {
  if (workspaceId) await admin.from("workspaces").delete().eq("id", workspaceId);
  if (userId) await admin.auth.admin.deleteUser(userId);
});

async function submit(answers: Record<string, unknown>) {
  const { responseId } = await startResponse(admin, formId);
  const result = await completeResponse(
    admin,
    responseId,
    1,
    "send",
    answers,
    crypto.randomUUID(),
  );
  expect(result).toMatchObject({ ok: true });
  return responseId;
}

it("exports the label as shown, and the fixed ids when asked", async () => {
  await submit({ area: "baner", send: ["listings"] });
  await submit({ send: ["listings", "loans"] });
  const { columns, rows } = await buildResponsesTable(
    admin,
    formId,
    "completed",
    {},
    {
      choiceIds: true,
    },
  );
  const column = columns.find((c) => c.startsWith("What should we send first?"))!;
  expect(rows.map((r) => r[column]).sort()).toEqual([
    "New listings in Baner",
    "New listings in your chosen area; Home loan offers",
  ]);
  const ids = columns.find((c) => c.endsWith("(choice ids)") && c.startsWith("What"))!;
  expect(rows.map((r) => r[ids]).sort()).toEqual(["listings", "listings; loans"]);
});

it("sends the labels as shown with the webhook", async () => {
  const { data: endpoint } = await admin
    .from("webhook_endpoints")
    .insert({
      form_id: formId,
      url: "https://example.com/hook",
      signing_secret: "whsec_t",
    })
    .select("id")
    .single();
  const responseId = await submit({ area: "wakad", send: ["listings"] });
  await enqueueWebhookDeliveries(admin, responseId, [endpoint!.id]);
  const { data: delivery } = await admin
    .from("webhook_deliveries")
    .select("payload")
    .eq("response_id", responseId)
    .single();
  const payload = delivery!.payload as {
    answers: Record<string, unknown>;
    shownLabels: Record<string, string[]>;
  };
  expect(payload.answers.send).toEqual(["listings"]);
  expect(payload.shownLabels).toEqual({
    area: ["Wakad"],
    send: ["New listings in Wakad"],
  });
  // Never actually sent from a test.
  await admin
    .from("webhook_deliveries")
    .update({ status: "exhausted" })
    .eq("response_id", responseId);
});
