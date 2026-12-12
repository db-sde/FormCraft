import { afterAll, beforeAll, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import {
  completeResponse,
  saveResponseAnswers,
  startResponse,
} from "@/domains/responses";
import { parseFormSchema } from "@/domains/forms/schema";

/** Logic that requires a question or shows a page (P1 spec 9), on the
 * real submit path: the server works the rules out from the answers. */
const admin = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
const runId = crypto.randomUUID().slice(0, 8);
const schema = parseFormSchema({
  schemaVersion: 1,
  meta: { title: "Property enquiry" },
  theme: {},
  endings: [{ id: "end", title: "Thanks!", isDefault: true }],
  logic: [],
  questions: [
    {
      id: "kind",
      type: "single_select",
      order: 0,
      label: "Property type",
      required: true,
      settings: {
        options: [
          { id: "home", label: "Home" },
          { id: "commercial", label: "Commercial" },
        ],
      },
    },
    { id: "budget", type: "number", order: 1, label: "Budget", settings: {} },
    { id: "phone", type: "short_text", order: 2, label: "Phone", settings: {} },
    { id: "p2", type: "page_break", order: 3, label: "Office details", settings: {} },
    {
      id: "office",
      type: "short_text",
      order: 4,
      label: "Office size",
      required: true,
      settings: {},
    },
  ],
  rules: [
    {
      id: "r_phone",
      on: { event: "question_answered", questionId: "budget" },
      when: {
        type: "compare",
        left: { type: "answer", questionId: "budget" },
        op: "gt",
        right: { type: "literal", value: 2_000_000 },
      },
      then: [{ type: "require_question", questionId: "phone" }],
    },
    {
      id: "r_office",
      on: { event: "question_answered", questionId: "kind" },
      when: {
        type: "compare",
        left: { type: "answer", questionId: "kind" },
        op: "eq",
        right: { type: "literal", value: "commercial" },
      },
      then: [{ type: "show_page", pageId: "p2" }],
    },
  ],
});

let userId: string;
let workspaceId: string;
let formId: string;

async function send(answers: Record<string, unknown>) {
  const { responseId } = await startResponse(admin, formId);
  const result = await completeResponse(
    admin,
    responseId,
    1,
    "phone",
    answers,
    crypto.randomUUID(),
  );
  return { responseId, result };
}

beforeAll(async () => {
  const { data: user } = await admin.auth.admin.createUser({
    email: `logic9-${runId}@example.com`,
    password: crypto.randomUUID(),
    email_confirm: true,
  });
  userId = user!.user!.id;
  const { data: ws } = await admin
    .from("workspaces")
    .insert({ name: "Logic 9", slug: `logic9-${runId}`, owner_id: userId })
    .select("id")
    .single();
  workspaceId = ws!.id;
  const { data: form } = await admin
    .from("forms")
    .insert({
      workspace_id: workspaceId,
      title: "Logic 9",
      slug: `logic9-${runId}`,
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

it("refuses a submit without an answer a rule requires", async () => {
  const { result } = await send({ kind: "home", budget: 2_500_000 });
  expect(result).toMatchObject({
    ok: false,
    code: "missing_required",
    missingQuestionIds: ["phone"],
  });
});

it("accepts it once the rule's conditions don't hold", async () => {
  const { result } = await send({ kind: "home", budget: 1_000_000 });
  expect(result).toMatchObject({ ok: true });
});

it("skips a required question on a page that's hidden", async () => {
  const { result } = await send({ kind: "home", budget: 0 });
  expect(result).toMatchObject({ ok: true });
});

it("needs it when a rule shows the page", async () => {
  const { result } = await send({ kind: "commercial", budget: 0 });
  expect(result).toMatchObject({ ok: false, missingQuestionIds: ["office"] });
});

it("keeps nothing from a page hidden at submit, even if saved earlier", async () => {
  const { responseId } = await startResponse(admin, formId);
  await saveResponseAnswers(admin, responseId, 1, "office", {
    kind: "commercial",
    budget: 0,
    office: "40 seats",
  });
  const result = await completeResponse(
    admin,
    responseId,
    2,
    "phone",
    { kind: "home", budget: 0, office: "40 seats" },
    crypto.randomUUID(),
  );
  expect(result).toMatchObject({ ok: true });
  const { data } = await admin
    .from("answers")
    .select("question_id")
    .eq("response_id", responseId);
  expect((data ?? []).map((a) => a.question_id).sort()).toEqual(["budget", "kind"]);
});
