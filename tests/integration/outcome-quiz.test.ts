import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { completeResponse, startResponse } from "@/domains/responses";
import { parseFormSchema } from "@/domains/forms/schema";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { scoringFingerprint } from "@/domains/quiz/outcomes";
import {
  outcomeScoringStatus,
  recalculateOutcomes,
  usedOutcomeKeys,
} from "@/domains/quiz/outcome-results";
import {
  buildResponsesTable,
  getResponseDetail,
  listResponses,
} from "@/domains/responses/dashboard";
import { getResponseSummary } from "@/domains/responses/summary";
import { enqueueWebhookDeliveries } from "@/domains/webhooks/queries";
import { loadResponseContext } from "@/domains/responses/context";
import { resolveSource } from "@/domains/connectors/mapping";
import { mergeContextFromResponse } from "@/domains/email-templates/queries";
import { publishForm } from "@/domains/forms/queries";

/** Outcome quizzes (P3 spec 56) on the real submit path. */
const admin = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
const runId = crypto.randomUUID().slice(0, 8);

const choice = (
  id: string,
  order: number,
  points: Record<string, Record<string, number>>,
) => ({
  id,
  type: "single_select",
  order,
  label: `Question ${id}`,
  outcomePoints: points,
  settings: {
    options: ["a", "b", "c"].map((o) => ({ id: `${id}${o}`, label: o.toUpperCase() })),
  },
});

function traveller(
  q2: Record<string, Record<string, number>>,
  tie = "deciding",
): FormSchemaV1 {
  return parseFormSchema({
    schemaVersion: 1,
    meta: { title: "What kind of traveller are you?" },
    theme: {},
    endings: [
      { id: "end", title: "Thanks", isDefault: true },
      {
        id: "e_exp",
        title: "You're {{outcome}}",
        description: "{{outcome.description}}",
      },
      { id: "e_food", title: "You're {{outcome}}" },
    ],
    questions: [
      choice("q1", 1, { q1a: { exp: 3 }, q1b: { food: 3 }, q1c: { exp: 1, food: 1 } }),
      choice("q2", 2, q2),
    ],
    logic: [],
    outcomes: {
      on: true,
      tie,
      decidingQuestionId: "q2",
      list: [
        {
          id: "exp",
          key: "explorer",
          label: "The Explorer",
          description: "You'd rather get lost than follow a plan.",
          endingId: "e_exp",
        },
        { id: "food", key: "foodie", label: "The Foodie", endingId: "e_food" },
      ],
    },
  });
}

const FIRST = traveller({ q2a: { exp: 2 }, q2b: { food: 2 } });

let userId: string;
let workspaceId: string;
let formId: string;
let schema: FormSchemaV1;

async function publish(next: FormSchemaV1) {
  schema = next;
  const { error } = await admin.rpc("publish_form_version", {
    target_form_id: formId,
    compiled_schema: next as unknown as Json,
  });
  if (error) throw error;
}

async function submit(answers: Record<string, unknown>) {
  const { responseId } = await startResponse(admin, formId);
  const result = await completeResponse(
    admin,
    responseId,
    0,
    "q2",
    answers,
    crypto.randomUUID(),
  );
  if (!result.ok) throw new Error(`submit: ${JSON.stringify(result)}`);
  return { responseId, result };
}

async function row(responseId: string) {
  const { data } = await admin
    .from("responses")
    .select("outcome_key, outcome_points, outcome_scored_with, ending_id")
    .eq("id", responseId)
    .single();
  return data!;
}

beforeAll(async () => {
  const { data: user } = await admin.auth.admin.createUser({
    email: `outcome-quiz-${runId}@example.com`,
    password: crypto.randomUUID(),
    email_confirm: true,
  });
  userId = user!.user!.id;
  const { data: ws } = await admin
    .from("workspaces")
    .insert({
      name: "Quiz",
      slug: `outcome-${runId}`,
      owner_id: userId,
      plan_id: "starter",
    })
    .select("id")
    .single();
  workspaceId = ws!.id;
  const { data: form } = await admin
    .from("forms")
    .insert({
      workspace_id: workspaceId,
      title: "Traveller",
      slug: `outcome-${runId}`,
      created_by: userId,
    })
    .select("id")
    .single();
  formId = form!.id;
  await admin.from("form_versions").insert({
    form_id: formId,
    status: "draft",
    version_number: 1,
    schema: FIRST as unknown as Json,
  });
  await publish(FIRST);
});

afterAll(async () => {
  if (workspaceId) await admin.from("workspaces").delete().eq("id", workspaceId);
  if (userId) await admin.auth.admin.deleteUser(userId);
});

describe("submitting", () => {
  it("saves the outcome with the response and opens its ending", async () => {
    const { responseId, result } = await submit({ q1: "q1a", q2: "q2a" });
    expect(result.ok && result.endingId).toBe("e_exp");
    expect(result.ok && result.outcome).toMatchObject({
      key: "explorer",
      label: "The Explorer",
      points: { explorer: 5, foodie: 0 },
      tie: false,
      alsoKeys: [],
    });
    expect(await row(responseId)).toEqual({
      outcome_key: "explorer",
      outcome_points: { explorer: 5, foodie: 0 },
      outcome_scored_with: scoringFingerprint(FIRST),
      ending_id: "e_exp",
    });
  });

  it("settles a tie with the deciding question", async () => {
    // q1c: 1 each; q2b: foodie 2 → no tie. q1a + q2b: explorer 3, foodie 2.
    // A tie: q1c alone gives 1 and 1; q2 (deciding) unanswered → list order.
    const { responseId } = await submit({ q1: "q1c" });
    expect(await row(responseId)).toMatchObject({ outcome_key: "explorer" });
  });

  it("refuses a bad outcome in the database", async () => {
    const { responseId } = await submit({ q1: "q1b" });
    const { error } = await admin
      .from("responses")
      .update({ outcome_key: "Not A Key" })
      .eq("id", responseId);
    expect(error?.message).toMatch(/check/);
  });
});

describe("outputs", () => {
  it("lists, filters, exports and shows the outcome", async () => {
    const { responseId } = await submit({ q1: "q1b", q2: "q2b" });
    const list = await listResponses(admin, formId, {
      view: "completed",
      outcome: "foodie",
    });
    expect(list.items.map((i) => i.id)).toContain(responseId);
    expect(list.items.every((i) => i.outcome?.key === "foodie")).toBe(true);
    const detail = await getResponseDetail(admin, responseId);
    expect(detail?.outcome).toEqual({
      key: "foodie",
      label: "The Foodie",
      points: { explorer: 0, foodie: 5 },
    });
    const table = await buildResponsesTable(admin, formId, "completed", {
      outcome: "foodie",
    });
    expect(table.columns).toEqual(
      expect.arrayContaining([
        "Outcome",
        "Outcome key",
        "Points: The Explorer",
        "Points: The Foodie",
      ]),
    );
    const csvRow = table.rows.find((r) => r["Points: The Foodie"] === 5)!;
    expect(csvRow).toMatchObject({ Outcome: "The Foodie", "Points: The Explorer": 0 });
    expect(table.rows.every((r) => r["Outcome key"] === "foodie")).toBe(true);
  });

  it("sends the outcome in the webhook", async () => {
    const { data: endpoint } = await admin
      .from("webhook_endpoints")
      .insert({
        form_id: formId,
        url: "https://example.com/hook",
        signing_secret: "whsec_t",
      })
      .select("id")
      .single();
    const { responseId } = await submit({ q1: "q1a", q2: "q2a" });
    await enqueueWebhookDeliveries(admin, responseId, [endpoint!.id]);
    const { data: delivery } = await admin
      .from("webhook_deliveries")
      .select("payload")
      .eq("response_id", responseId)
      .single();
    expect((delivery!.payload as { outcome: unknown }).outcome).toEqual({
      key: "explorer",
      label: "The Explorer",
      points: { explorer: 5, foodie: 0 },
      tie: false,
    });
    await admin.from("webhook_endpoints").delete().eq("id", endpoint!.id);
  });

  it("gives connected apps and email templates the outcome", async () => {
    const { responseId } = await submit({ q1: "q1a", q2: "q2a" });
    const ctx = (await loadResponseContext(admin, responseId))!;
    expect(resolveSource(ctx, "meta:outcome")).toBe("The Explorer");
    expect(resolveSource(ctx, "meta:outcome_key")).toBe("explorer");
    expect(resolveSource(ctx, "meta:outcome_points:explorer")).toBe(5);
    expect(mergeContextFromResponse(ctx).outcome).toEqual({
      label: "The Explorer",
      description: "You'd rather get lost than follow a plan.",
      points: { explorer: 5, foodie: 0 },
    });
  });

  it("charts outcomes without test responses", async () => {
    const { responseId } = await submit({ q1: "q1b", q2: "q2b" });
    await admin
      .from("responses")
      .update({ is_preview: true, is_test: true })
      .eq("id", responseId);
    const summary = await getResponseSummary(admin, formId, {});
    const chart = summary.outcomeChart!;
    const { count } = await admin
      .from("responses")
      .select("id", { count: "exact", head: true })
      .eq("form_id", formId)
      .eq("status", "completed")
      .eq("is_test", false)
      .not("outcome_points", "is", null);
    expect(chart.total).toBe(count);
    expect(chart.bars.map((b) => b.label).sort()).toEqual(["The Explorer", "The Foodie"]);
  });
});

describe("changing the points", () => {
  it("says how many were scored with older points, and recalculates them", async () => {
    // Every earlier response was scored with FIRST.
    expect((await outcomeScoringStatus(admin, formId))?.staleCount).toBe(0);
    const changed = traveller({ q2a: { food: 4 }, q2b: { exp: 4 } });
    await publish(changed);
    const status = (await outcomeScoringStatus(admin, formId))!;
    expect(status.staleCount).toBeGreaterThan(0);
    expect(status.changedAt).not.toBeNull();

    const { responseId } = await submit({ q1: "q1a", q2: "q2a" });
    const before = await row(responseId);
    expect(before.outcome_key).toBe("foodie");

    const { data: old } = await admin
      .from("responses")
      .select("id, outcome_key, ending_id")
      .eq("form_id", formId)
      .eq("outcome_scored_with", scoringFingerprint(FIRST))
      .limit(1)
      .single();

    const { updated } = await recalculateOutcomes(admin, formId);
    expect(updated).toBe(status.staleCount);
    expect((await outcomeScoringStatus(admin, formId))?.staleCount).toBe(0);
    // Rescored with the new points; the ending they saw stays.
    const after = await row(old!.id);
    expect(after.outcome_scored_with).toBe(scoringFingerprint(changed));
    expect(after.ending_id).toBe(old!.ending_id);
  });

  it("gives the same random pick when rescored", async () => {
    const random = traveller({ q2a: { exp: 1 }, q2b: { food: 1 } }, "random");
    await publish(random);
    const picks: Record<string, string | null> = {};
    for (let i = 0; i < 6; i += 1) {
      const { responseId } = await submit({ q1: "q1c" });
      picks[responseId] = (await row(responseId)).outcome_key;
    }
    // Change something that isn't the tie, so every response is rescored.
    const tweaked = traveller({ q2a: { exp: 2 }, q2b: { food: 2 } }, "random");
    await publish(tweaked);
    await recalculateOutcomes(admin, formId);
    for (const [id, key] of Object.entries(picks)) {
      expect((await row(id)).outcome_key).toBe(key);
    }
  });
});

describe("publishing", () => {
  it("keeps outcomes that responses have", async () => {
    expect(await usedOutcomeKeys(admin, formId)).toEqual(
      expect.arrayContaining(["explorer", "foodie"]),
    );
    const withoutFoodie = {
      ...schema,
      outcomes: {
        ...schema.outcomes!,
        list: [
          ...schema.outcomes!.list.filter((o) => o.key !== "foodie"),
          { id: "relax", key: "relaxer", label: "The Relaxer" },
        ],
      },
    };
    await admin
      .from("form_versions")
      .update({ schema: withoutFoodie as unknown as Json })
      .eq("form_id", formId)
      .eq("status", "draft");
    await expect(publishForm(admin, formId, admin)).rejects.toMatchObject({
      code: "outcome_in_use",
    });
  });

  it("can't be published on Free", async () => {
    await admin.from("workspaces").update({ plan_id: "free" }).eq("id", workspaceId);
    await admin
      .from("form_versions")
      .update({ schema: FIRST as unknown as Json })
      .eq("form_id", formId)
      .eq("status", "draft");
    await expect(publishForm(admin, formId, admin)).rejects.toMatchObject({
      code: "not_on_plan",
      message: expect.stringContaining("Outcome quizzes"),
    });
    await admin.from("workspaces").update({ plan_id: "starter" }).eq("id", workspaceId);
  });
});
