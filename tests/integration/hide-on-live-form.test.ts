import { afterAll, beforeAll, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import {
  completeResponse,
  saveResponseAnswers,
  startResponse,
} from "@/domains/responses";
import { parseFormSchema } from "@/domains/forms/schema";

/** Hiding questions on the live form (P1 spec 10), on the real submit
 * path: a hidden required question isn't asked for; a link value for a
 * hidden question is saved, anything else sent for one is dropped; and
 * publishing with every question hidden is refused. */
const admin = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
const runId = crypto.randomUUID().slice(0, 8);
const schema = parseFormSchema({
  schemaVersion: 1,
  meta: { title: "Hidden" },
  theme: {},
  endings: [{ id: "end", title: "Done", isDefault: true }],
  questions: [
    { id: "name", type: "short_text", order: 0, label: "Your name", settings: {} },
    {
      id: "area",
      type: "short_text",
      order: 1,
      label: "Which area?",
      required: true,
      prefillKey: "area",
      hiddenFromRespondents: true,
      settings: {},
    },
    {
      id: "visit",
      type: "short_text",
      order: 2,
      label: "Site visit date",
      required: true,
      hiddenFromRespondents: true,
      settings: {},
    },
  ],
  logic: [],
});

let userId: string;
let workspaceId: string;
let formId: string;

beforeAll(async () => {
  const { data: user } = await admin.auth.admin.createUser({
    email: `hidden-${runId}@example.com`,
    password: crypto.randomUUID(),
    email_confirm: true,
  });
  userId = user!.user!.id;
  const { data: ws } = await admin
    .from("workspaces")
    .insert({ name: "Hidden", slug: `hidden-${runId}`, owner_id: userId })
    .select("id")
    .single();
  workspaceId = ws!.id;
  const { data: form } = await admin
    .from("forms")
    .insert({
      workspace_id: workspaceId,
      title: "Hidden",
      slug: `hidden-${runId}`,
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

async function stored(responseId: string) {
  const { data } = await admin
    .from("answers")
    .select("question_id, value")
    .eq("response_id", responseId);
  return Object.fromEntries((data ?? []).map((a) => [a.question_id, a.value]));
}

it("asks for no hidden question, and keeps only a link value for one", async () => {
  const { responseId } = await startResponse(admin, formId);
  // Autosave keeps the link value and drops the rest.
  await saveResponseAnswers(admin, responseId, 1, "name", {
    name: "Priya",
    area: "Baner",
    visit: "Monday",
  });
  expect(await stored(responseId)).toEqual({ name: "Priya", area: "Baner" });
  const result = await completeResponse(
    admin,
    responseId,
    2,
    "name",
    { name: "Priya", area: "Baner", visit: "Monday" },
    crypto.randomUUID(),
  );
  expect(result).toMatchObject({ ok: true });
  expect(await stored(responseId)).toEqual({ name: "Priya", area: "Baner" });
});

it("refuses to publish a form with every question hidden", async () => {
  const { publishForm } = await import("@/domains/forms");
  const all = {
    ...schema,
    questions: schema.questions.map((q) => ({ ...q, hiddenFromRespondents: true })),
  };
  await admin
    .from("form_versions")
    .update({ schema: all as unknown as Json })
    .eq("form_id", formId)
    .eq("status", "draft");
  await expect(publishForm(admin, formId, admin)).rejects.toMatchObject({
    code: "all_hidden",
  });
});
