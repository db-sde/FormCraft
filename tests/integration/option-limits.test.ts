import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { completeResponse, startResponse } from "@/domains/responses";
import {
  holdOptionPlaces,
  limitCounts,
  optionsOverLimit,
  placesBeforePaying,
  releaseUnpaidPlaces,
  settleOptionPlaces,
  syncOptionLimits,
} from "@/domains/limits/server";
import { restoreTrashItem, trashResponses } from "@/domains/trash";

vi.mock("server-only", () => ({}));

/**
 * Limits per option (P2 spec 12) against the real database (migration
 * 126): the last place under a 50-way race, quantities, holds that
 * expire, a payment after its hold lapsed, Trash and restore, limits
 * added to a form with responses, and the nightly check.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const admin: SupabaseClient<Database> = createClient<Database>(
  url,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
const runId = crypto.randomUUID().slice(0, 8);

let ownerId: string;
let workspaceId: string;

const schema = (max: Record<string, number>, extra: Record<string, unknown> = {}) =>
  ({
    schemaVersion: 1,
    meta: { title: "Workshop" },
    theme: {
      primaryColor: "#0f172a",
      backgroundColor: "#ffffff",
      fontFamily: "inter",
      buttonStyle: "rounded",
    },
    endings: [{ id: "end", title: "Thanks", isDefault: true }],
    logic: [],
    questions: [
      {
        id: "q_people",
        type: "number",
        order: 0,
        label: "How many people?",
        required: false,
        settings: {},
      },
      {
        id: "q_slot",
        type: "single_select",
        order: 1,
        label: "Pick a session",
        required: true,
        settings: {
          options: [
            { id: "opt_am", label: "Morning" },
            { id: "opt_pm", label: "Evening" },
          ],
          limits: { enabled: true, max, ...extra },
        },
      },
    ],
  }) as unknown as FormSchemaV1;

async function newForm(s: FormSchemaV1): Promise<string> {
  const { data: form, error } = await admin
    .from("forms")
    .insert({
      workspace_id: workspaceId,
      title: "Workshop",
      slug: `lim-${runId}-${crypto.randomUUID().slice(0, 6)}`,
      created_by: ownerId,
    })
    .select("id")
    .single();
  if (error) throw error;
  await admin.from("form_versions").insert({
    form_id: form.id,
    status: "draft",
    version_number: 1,
    schema: s as unknown as Json,
  });
  await publish(form.id, s);
  return form.id;
}

async function publish(formId: string, s: FormSchemaV1) {
  const { error } = await admin.rpc("publish_form_version", {
    target_form_id: formId,
    compiled_schema: s as unknown as Json,
  });
  if (error) throw error;
  await syncOptionLimits(admin, formId, s);
}

/** A completed response that picked the option, through the submit's
 * hold → complete → settle. */
async function submit(
  formId: string,
  answers: Record<string, unknown>,
): Promise<{ ok: boolean; id: string }> {
  const { responseId } = await startResponse(admin, formId);
  const held = await holdOptionPlaces(admin, responseId, answers, {
    takesPayment: false,
  });
  if (!held.ok) return { ok: false, id: responseId };
  const done = await completeResponse(
    admin,
    responseId,
    0,
    "q_slot",
    answers as never,
    crypto.randomUUID(),
  );
  await settleOptionPlaces(admin, responseId, done.ok ? "completed" : "failed");
  return { ok: done.ok, id: responseId };
}

async function row(formId: string, option = "opt_am") {
  const { data } = await admin
    .from("option_limits")
    .select("max_count, taken, held, filled_at")
    .eq("form_id", formId)
    .eq("option_id", option)
    .single();
  return data!;
}

beforeAll(async () => {
  const email = `lim-${runId}@example.com`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: crypto.randomUUID(),
    email_confirm: true,
  });
  if (error) throw error;
  ownerId = data.user.id;
  const { data: ws } = await admin
    .from("workspaces")
    .insert({ name: "Limits", slug: `lim-${runId}`, owner_id: ownerId, plan_id: "free" })
    .select("id")
    .single();
  workspaceId = ws!.id;
  await admin.from("workspace_members").insert({
    workspace_id: workspaceId,
    user_id: ownerId,
    role: "owner",
    permissions: {},
  });
}, 60_000);

afterAll(async () => {
  await admin.from("workspaces").delete().eq("id", workspaceId);
  await admin.auth.admin.deleteUser(ownerId);
});

describe("limits per option", () => {
  it("gives the last place to exactly one of 50 at once", async () => {
    const formId = await newForm(schema({ opt_am: 20 }));
    // 19 taken already.
    for (let i = 0; i < 19; i++) {
      const r = await submit(formId, { q_slot: "opt_am" });
      expect(r.ok).toBe(true);
    }
    expect((await row(formId)).taken).toBe(19);

    const starts = await Promise.all(
      Array.from({ length: 50 }, () => startResponse(admin, formId)),
    );
    const results = await Promise.all(
      starts.map((s) =>
        holdOptionPlaces(
          admin,
          s.responseId,
          { q_slot: "opt_am" },
          { takesPayment: false },
        ),
      ),
    );
    const winners = results.filter((r) => r.ok);
    expect(winners).toHaveLength(1);
    const losers = results.filter((r) => !r.ok);
    expect(losers).toHaveLength(49);
    expect(losers[0]).toMatchObject({
      ok: false,
      filled: [{ questionId: "q_slot", optionId: "opt_am", left: 0 }],
    });
    const now = await row(formId);
    expect(now.taken + now.held).toBe(20);
    expect(now.filled_at).toBeNull(); // Held, not yet taken.
    expect((await limitCounts(admin, formId)).q_slot.opt_am).toBe(0);
  }, 120_000);

  it("takes the number answer's places, and refuses more than are left", async () => {
    const formId = await newForm(schema({ opt_am: 5 }, { countFrom: "q_people" }));
    expect((await submit(formId, { q_people: 3, q_slot: "opt_am" })).ok).toBe(true);
    expect((await row(formId)).taken).toBe(3);
    const { responseId } = await startResponse(admin, formId);
    const tooMany = await holdOptionPlaces(
      admin,
      responseId,
      { q_people: 3, q_slot: "opt_am" },
      { takesPayment: false },
    );
    expect(tooMany).toMatchObject({ ok: false });
    if (!tooMany.ok) expect(tooMany.errors[0].message).toContain("Only 2 places left");
    // Skipped: counts 1.
    expect((await submit(formId, { q_slot: "opt_am" })).ok).toBe(true);
    expect((await row(formId)).taken).toBe(4);
  });

  it("a limit of 0 closes an option for now (retest HF-89)", async () => {
    const formId = await newForm(schema({ opt_am: 0, opt_pm: 2 }));
    expect(await row(formId)).toMatchObject({ max_count: 0, taken: 0 });
    expect((await limitCounts(admin, formId)).q_slot).toMatchObject({
      opt_am: 0,
      opt_pm: 2,
    });
    const { responseId } = await startResponse(admin, formId);
    const refused = await holdOptionPlaces(
      admin,
      responseId,
      { q_slot: "opt_am" },
      { takesPayment: false },
    );
    expect(refused.ok).toBe(false);
    expect((await submit(formId, { q_slot: "opt_pm" })).ok).toBe(true);
  });

  it("closes when every option is full, unless set to stay open", async () => {
    const formId = await newForm(schema({ opt_am: 1, opt_pm: 1 }));
    await submit(formId, { q_slot: "opt_am" });
    const { responseId } = await startResponse(admin, formId);
    // Evening is the last place; Morning is already full.
    const last = await holdOptionPlaces(
      admin,
      responseId,
      { q_slot: "opt_pm" },
      { takesPayment: false },
    );
    expect(last.ok).toBe(true);
    const { responseId: late } = await startResponse(admin, formId);
    const refused = await holdOptionPlaces(
      admin,
      late,
      { q_slot: "opt_pm" },
      { takesPayment: false },
    );
    expect(refused).toMatchObject({ ok: false, closed: true });
  });

  it("gives places back when holds expire, and a lapsed payment takes them again if there's room", async () => {
    const formId = await newForm(schema({ opt_am: 1 }));
    const { responseId: a } = await startResponse(admin, formId);
    expect(
      (await holdOptionPlaces(admin, a, { q_slot: "opt_am" }, { takesPayment: true })).ok,
    ).toBe(true);
    // The hold runs out.
    await admin
      .from("option_places")
      .update({ expires_at: new Date(Date.now() - 1000).toISOString() })
      .eq("response_id", a);
    const { error } = await admin.rpc("expire_option_holds");
    expect(error).toBeNull();
    expect((await row(formId)).held).toBe(0);
    // Nobody took it: paying now holds it again, then the payment takes it.
    expect(await placesBeforePaying(admin, a)).toEqual({ ok: true });
    const { data: paid } = await admin.rpc("pay_option_places", { p_response: a });
    expect(paid).toBe("ok");
    expect((await row(formId)).taken).toBe(1);
  });

  it("says 'full' when a lapsed hold's place went to someone else", async () => {
    const formId = await newForm(schema({ opt_am: 1 }));
    const { responseId: slow } = await startResponse(admin, formId);
    await holdOptionPlaces(admin, slow, { q_slot: "opt_am" }, { takesPayment: true });
    await admin
      .from("option_places")
      .update({ expires_at: new Date(Date.now() - 1000).toISOString() })
      .eq("response_id", slow);
    // Someone else gets the place (their take lapses the old hold itself).
    expect((await submit(formId, { q_slot: "opt_am" })).ok).toBe(true);
    expect((await placesBeforePaying(admin, slow)).ok).toBe(false);
    const { data: late } = await admin.rpc("pay_option_places", { p_response: slow });
    expect(late).toBe("full");
    expect((await row(formId)).taken).toBe(1);
  });

  it("releases a failed payment's places", async () => {
    const formId = await newForm(schema({ opt_am: 2 }));
    const { responseId } = await startResponse(admin, formId);
    await holdOptionPlaces(
      admin,
      responseId,
      { q_slot: "opt_am" },
      { takesPayment: true },
    );
    expect((await row(formId)).held).toBe(1);
    await releaseUnpaidPlaces(admin, responseId);
    expect((await row(formId)).held).toBe(0);
  });

  it("gives places back on Trash and delete, and takes them on restore, over the limit if need be", async () => {
    const formId = await newForm(schema({ opt_am: 1 }));
    const first = await submit(formId, { q_slot: "opt_am" });
    expect((await row(formId)).filled_at).not.toBeNull();
    const trashed = await trashResponses(admin, {
      workspaceId,
      formId,
      responseIds: [first.id],
      actor: { userId: ownerId, name: "Owner" },
    });
    expect(trashed.ok).toBe(true);
    expect((await row(formId)).taken).toBe(0);
    expect((await row(formId)).filled_at).toBeNull();
    // Someone else takes the place meanwhile.
    const second = await submit(formId, { q_slot: "opt_am" });
    expect(second.ok).toBe(true);
    if (!trashed.ok) return;
    const restored = await restoreTrashItem(admin, trashed.itemId, { withForm: false });
    expect(restored.ok).toBe(true);
    expect((await row(formId)).taken).toBe(2);
    expect(await optionsOverLimit(admin, formId)).toEqual([
      { label: "Morning", over: 1 },
    ]);
    // Deleted for good: the place comes back.
    await admin.from("responses").delete().eq("id", second.id);
    expect((await row(formId)).taken).toBe(1);
    expect(await optionsOverLimit(admin, formId)).toEqual([]);
  });

  it("counts existing responses when a limit is added, and drops it with the option", async () => {
    const formId = await newForm(schema({ opt_pm: 10 }));
    await submit(formId, { q_people: 2, q_slot: "opt_am" });
    await submit(formId, { q_slot: "opt_am" });
    // Limit Morning, counting people: 2 + 1 already taken.
    const next = schema({ opt_am: 3, opt_pm: 10 }, { countFrom: "q_people" });
    await publish(formId, next);
    expect(await row(formId)).toMatchObject({ taken: 3, max_count: 3 });
    expect((await row(formId)).filled_at).not.toBeNull();
    // Raising it opens it again.
    await publish(formId, schema({ opt_am: 4, opt_pm: 10 }, { countFrom: "q_people" }));
    expect((await row(formId)).filled_at).toBeNull();
    // Limit removed: the row goes.
    await publish(formId, schema({ opt_pm: 10 }));
    const { data } = await admin
      .from("option_limits")
      .select("option_id")
      .eq("form_id", formId);
    expect(data?.map((r) => r.option_id)).toEqual(["opt_pm"]);
  });

  it("finds no difference between counters and places in the nightly check", async () => {
    const { data, error } = await admin.rpc("reconcile_option_limits");
    expect(error).toBeNull();
    expect(data).toBe(0);
  });

  it("never lets anonymous visitors read limits or places", async () => {
    const anon = createClient<Database>(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
      auth: { persistSession: false },
    });
    const { data: limits } = await anon.from("option_limits").select("form_id").limit(1);
    expect(limits ?? []).toEqual([]);
    const { error } = await anon.from("option_places").select("response_id").limit(1);
    expect(error).not.toBeNull();
    const { error: rpc } = await anon.rpc("take_option_places", {
      p_response: crypto.randomUUID(),
      p_items: [] as Json,
      p_hold_until: new Date().toISOString(),
    });
    expect(rpc).not.toBeNull();
  });
});
