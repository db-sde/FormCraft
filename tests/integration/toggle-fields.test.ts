import { afterAll, beforeAll, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import {
  completeResponse,
  saveResponseAnswers,
  startResponse,
} from "@/domains/responses";
import { parseFormSchema } from "@/domains/forms/schema";

/** Switch and checkbox (P1 spec 16) on the real submit path: an
 * untouched switch is stored as false; a checkbox as the server's record
 * of the text and the time; a required one refused unticked; unticking
 * during autosave clears an earlier tick. */
const admin = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
const runId = crypto.randomUUID().slice(0, 8);
const schema = parseFormSchema({
  schemaVersion: 1,
  meta: { title: "Toggles" },
  theme: {},
  endings: [{ id: "end", title: "Done", isDefault: true }],
  questions: [
    {
      id: "insurance",
      type: "yes_no",
      order: 0,
      label: "Add travel insurance?",
      settings: { display: "switch" },
    },
    {
      id: "agree",
      type: "checkbox",
      order: 1,
      label: "Safety rules",
      required: true,
      settings: { text: "I've read the trek safety rules." },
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
    email: `toggles-${runId}@example.com`,
    password: crypto.randomUUID(),
    email_confirm: true,
  });
  userId = user!.user!.id;
  const { data: ws } = await admin
    .from("workspaces")
    .insert({ name: "Toggles", slug: `toggles-${runId}`, owner_id: userId })
    .select("id")
    .single();
  workspaceId = ws!.id;
  const { data: form } = await admin
    .from("forms")
    .insert({
      workspace_id: workspaceId,
      title: "Toggles",
      slug: `toggles-${runId}`,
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

it("stores an untouched switch as false and the checkbox's record", async () => {
  const before = Date.now();
  const { responseId } = await startResponse(admin, formId);
  const result = await completeResponse(
    admin,
    responseId,
    1,
    "last",
    // The browser can't choose the text or the time.
    { agree: { value: true, agreed_text: "forged", agreed_at: "2099-01-01T00:00:00Z" } },
    crypto.randomUUID(),
  );
  expect(result).toMatchObject({ ok: true });
  const answers = await stored(responseId);
  expect(answers.insurance).toBe(false);
  const record = answers.agree as {
    value: boolean;
    agreed_text: string;
    agreed_at: string;
  };
  expect(record.value).toBe(true);
  expect(record.agreed_text).toBe("I've read the trek safety rules.");
  expect(Date.parse(record.agreed_at)).toBeGreaterThanOrEqual(before - 1000);
  expect(Date.parse(record.agreed_at)).toBeLessThanOrEqual(Date.now() + 1000);
});

it("refuses a required checkbox left unticked", async () => {
  const { responseId } = await startResponse(admin, formId);
  const result = await completeResponse(
    admin,
    responseId,
    1,
    "last",
    { insurance: true, agree: false },
    crypto.randomUUID(),
  );
  expect(result).toMatchObject({
    ok: false,
    errors: [{ questionId: "agree", message: "Please tick this box to go on" }],
  });
});

it("unticking clears a tick saved earlier", async () => {
  const { responseId } = await startResponse(admin, formId);
  await saveResponseAnswers(admin, responseId, 1, "agree", { agree: true });
  expect((await stored(responseId)).agree).toMatchObject({ value: true });
  await saveResponseAnswers(admin, responseId, 2, "agree", { agree: false });
  expect((await stored(responseId)).agree).toBeUndefined();
});
