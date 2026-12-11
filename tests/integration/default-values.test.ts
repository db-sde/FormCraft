import { afterAll, beforeAll, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { completeResponse, startResponse } from "@/domains/responses";
import { parseFormSchema } from "@/domains/forms/schema";

/** Default values (P1 spec 15): on submit, a "save" default with nothing
 * sent is stored; a "suggest" default never is. */
const admin = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
const runId = crypto.randomUUID().slice(0, 8);
const schema = parseFormSchema({
  schemaVersion: 1,
  meta: { title: "Defaults" },
  theme: {},
  endings: [{ id: "end", title: "Done", isDefault: true }],
  questions: [
    {
      id: "people",
      type: "number",
      order: 0,
      label: "How many people?",
      required: true,
      settings: { min: 1, max: 12 },
      default: { value: 2, mode: "save" },
    },
    {
      id: "note",
      type: "short_text",
      order: 1,
      label: "Note",
      settings: {},
      default: { value: "hi", mode: "suggest" },
    },
    { id: "last", type: "short_text", order: 2, label: "Last", settings: {} },
  ],
  logic: [],
});

let userId: string;
let workspaceId: string;
let formId: string;

beforeAll(async () => {
  const { data: user } = await admin.auth.admin.createUser({
    email: `defaults-${runId}@example.com`,
    password: crypto.randomUUID(),
    email_confirm: true,
  });
  userId = user!.user!.id;
  const { data: ws } = await admin
    .from("workspaces")
    .insert({ name: "Defaults", slug: `defaults-${runId}`, owner_id: userId })
    .select("id")
    .single();
  workspaceId = ws!.id;
  const { data: form } = await admin
    .from("forms")
    .insert({
      workspace_id: workspaceId,
      title: "Defaults",
      slug: `defaults-${runId}`,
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
    "last",
    answers,
    crypto.randomUUID(),
  );
  expect(result).toMatchObject({ ok: true });
  const { data } = await admin
    .from("answers")
    .select("question_id, value")
    .eq("response_id", responseId);
  return Object.fromEntries((data ?? []).map((a) => [a.question_id, a.value]));
}

it("stores a save default when nothing is sent, and no suggestion", async () => {
  expect(await submit({ last: "y" })).toEqual({ people: 2, last: "y" });
});

it("keeps what was sent over the default", async () => {
  expect(await submit({ people: 4, note: "hi", last: "y" })).toEqual({
    people: 4,
    note: "hi",
    last: "y",
  });
});
