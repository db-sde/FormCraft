import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import {
  completeResponse,
  saveResponseAnswers,
  startResponse,
} from "@/domains/responses";
import { checkRepeatEarly } from "@/domains/responses/queries";
import { backfillAnswerFingerprints } from "@/domains/responses/repeats";
import { parseFormSchema } from "@/domains/forms/schema";
import type { DuplicateBlocking } from "@/domains/forms/duplicate-blocking";

/** Duplicate response blocking (P1 spec 8), on the real submit path and
 * the database's own check. */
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
  endings: [{ id: "end", title: "Done", isDefault: true }],
  questions: [
    {
      id: "phone",
      type: "phone",
      order: 0,
      label: "WhatsApp number",
      required: true,
      settings: { defaultCountry: "IN" },
    },
    {
      id: "email",
      type: "email",
      order: 1,
      label: "Email",
      required: true,
      settings: {},
    },
  ],
  logic: [],
});

let userId: string;
let workspaceId: string;
let formId: string;

async function setBlocking(settings: DuplicateBlocking | null) {
  const { error } = await admin
    .from("forms")
    .update({ duplicate_blocking: settings as unknown as Json })
    .eq("id", formId);
  if (error) throw error;
}

async function send(
  answers: { phone: string; email: string },
  options: Parameters<typeof completeResponse>[6] = {},
) {
  const { responseId } = await startResponse(admin, formId);
  const result = await completeResponse(
    admin,
    responseId,
    1,
    "email",
    answers,
    crypto.randomUUID(),
    options,
  );
  return { responseId, result };
}

async function completedCount() {
  const { count } = await admin
    .from("responses")
    .select("id", { count: "exact", head: true })
    .eq("form_id", formId)
    .eq("status", "completed");
  return count ?? 0;
}

beforeAll(async () => {
  const { data: user } = await admin.auth.admin.createUser({
    email: `dup-${runId}@example.com`,
    password: crypto.randomUUID(),
    email_confirm: true,
  });
  userId = user!.user!.id;
  const { data: ws } = await admin
    .from("workspaces")
    .insert({ name: "Dup", slug: `dup-${runId}`, owner_id: userId })
    .select("id")
    .single();
  workspaceId = ws!.id;
  const { data: form } = await admin
    .from("forms")
    .insert({
      workspace_id: workspaceId,
      title: "Dup",
      slug: `dup-${runId}`,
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

beforeEach(async () => {
  await admin.from("responses").delete().eq("form_id", formId);
  await admin.from("blocked_repeats").delete().eq("form_id", formId);
  await setBlocking(null);
});

afterAll(async () => {
  if (workspaceId) await admin.from("workspaces").delete().eq("id", workspaceId);
  if (userId) await admin.auth.admin.deleteUser(userId);
});

it("blocks the same phone number written another way, keeping nothing of it", async () => {
  await setBlocking({ method: "answer", questionId: "phone", window: "all" });
  const first = await send({ phone: "+91 98220 12345", email: "a@example.com" });
  expect(first.result).toMatchObject({ ok: true });

  const second = await send({ phone: "98220 12345", email: "b@example.com" });
  expect(second.result).toMatchObject({
    ok: false,
    code: "duplicate",
    message: "We already have your response. Thank you!",
  });
  const { data: gone } = await admin
    .from("responses")
    .select("id")
    .eq("id", second.responseId);
  expect(gone).toEqual([]);
  const { data: blocked } = await admin
    .from("blocked_repeats")
    .select("method, masked")
    .eq("form_id", formId);
  expect(blocked).toEqual([{ method: "answer", masked: "+91 98•••••345" }]);
  // Only a keyed hash is stored for the first, never the number.
  const { data: prints } = await admin
    .from("response_fingerprints")
    .select("kind, fingerprint")
    .eq("form_id", formId);
  expect(prints).toHaveLength(1);
  expect(prints![0].kind).toBe("q:phone");
  expect(prints![0].fingerprint).not.toContain("9822012345");
});

it("saves only one of two submits 50 ms apart with the same email", async () => {
  await setBlocking({ method: "answer", questionId: "email", window: "all" });
  const [a, b] = await Promise.all([
    startResponse(admin, formId),
    startResponse(admin, formId),
  ]);
  const submit = (responseId: string, phone: string) =>
    completeResponse(
      admin,
      responseId,
      1,
      "email",
      { phone, email: "Same@Example.com" },
      crypto.randomUUID(),
    );
  const results = await Promise.all([
    submit(a.responseId, "9000000001"),
    new Promise((r) => setTimeout(r, 50)).then(() => submit(b.responseId, "9000000002")),
  ]);
  expect(results.filter((r) => r.ok)).toHaveLength(1);
  expect(results.filter((r) => !r.ok && r.code === "duplicate")).toHaveLength(1);
  expect(await completedCount()).toBe(1);
});

it("lets the same email through once it's outside the look-back", async () => {
  await setBlocking({ method: "answer", questionId: "email", window: "24h" });
  const first = await send({ phone: "9000000003", email: "late@example.com" });
  expect(first.result.ok).toBe(true);
  expect(
    (await send({ phone: "9000000004", email: "late@example.com" })).result,
  ).toMatchObject({ code: "duplicate" });
  // A day and an hour later.
  await admin
    .from("responses")
    .update({ completed_at: new Date(Date.now() - 25 * 3_600_000).toISOString() })
    .eq("id", first.responseId);
  expect((await send({ phone: "9000000005", email: "late@example.com" })).result.ok).toBe(
    true,
  );
});

it("lets the person answer again once their response is deleted", async () => {
  await setBlocking({ method: "answer", questionId: "email", window: "all" });
  const first = await send({ phone: "9000000006", email: "again@example.com" });
  await admin.from("responses").delete().eq("id", first.responseId);
  expect(
    (await send({ phone: "9000000007", email: "again@example.com" })).result.ok,
  ).toBe(true);
});

it("never blocks a member testing, and their tests block nobody", async () => {
  await setBlocking({ method: "answer", questionId: "email", window: "all" });
  const member = { isMember: async () => true };
  expect(
    (await send({ phone: "9000000008", email: "me@example.com" }, member)).result.ok,
  ).toBe(true);
  expect(
    (await send({ phone: "9000000009", email: "me@example.com" }, member)).result.ok,
  ).toBe(true);
  // A respondent with that address isn't held back by the tests.
  expect((await send({ phone: "9000000010", email: "me@example.com" })).result.ok).toBe(
    true,
  );
});

it("covers earlier responses once a question is chosen", async () => {
  const first = await send({ phone: "9000000011", email: "before@example.com" });
  expect(first.result.ok).toBe(true);
  await setBlocking({ method: "answer", questionId: "email", window: "all" });
  await backfillAnswerFingerprints(admin, formId, schema.questions[1]);
  expect(
    (await send({ phone: "9000000012", email: "BEFORE@example.com" })).result,
  ).toMatchObject({ code: "duplicate" });
});

it("counts a saved partial answer when the form says so, and tells early", async () => {
  await setBlocking({
    method: "answer",
    questionId: "email",
    window: "all",
    countPartial: true,
    message: "Thanks, we have {{answer:email}} already.",
  });
  const partial = await startResponse(admin, formId);
  await saveResponseAnswers(admin, partial.responseId, 1, "email", {
    email: "half@example.com",
  });
  const next = await startResponse(admin, formId);
  const early = await checkRepeatEarly(admin, next.responseId, "half@example.com");
  expect(early).toEqual({
    duplicate: true,
    message: "Thanks, we have half@example.com already.",
  });
  // Without partials counted, an unfinished one doesn't block.
  await setBlocking({ method: "answer", questionId: "email", window: "all" });
  const other = await startResponse(admin, formId);
  expect(await checkRepeatEarly(admin, other.responseId, "half@example.com")).toEqual({
    duplicate: false,
  });
});

it("blocks a second start from the same address with Same IP", async () => {
  await setBlocking({ method: "ip", window: "all" });
  const first = await startResponse(admin, formId, { ip: "203.0.113.9" });
  await completeResponse(
    admin,
    first.responseId,
    1,
    "email",
    { phone: "9000000013", email: "ip@example.com" },
    crypto.randomUUID(),
    { ip: "203.0.113.9" },
  );
  await expect(startResponse(admin, formId, { ip: "203.0.113.9" })).rejects.toMatchObject(
    {
      name: "RepeatResponseError",
    },
  );
  // Another address, and a member on the same one, get in.
  await expect(
    startResponse(admin, formId, { ip: "198.51.100.4" }),
  ).resolves.toBeTruthy();
  await expect(
    startResponse(admin, formId, { ip: "203.0.113.9", isMember: async () => true }),
  ).resolves.toBeTruthy();
});
