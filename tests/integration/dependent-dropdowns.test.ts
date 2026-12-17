import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { completeResponse, startResponse } from "@/domains/responses";
import { parseFormSchema } from "@/domains/forms/schema";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { createQuestion } from "@/domains/forms/builder";
import { chainQuestions } from "@/domains/choice-lists/builder";
import { parseList } from "@/domains/choice-lists/model";
import {
  checkDependentAnswers,
  choicesFor,
  copyListsTo,
  listUsage,
  resolveList,
  saveItems,
  withDependentChoices,
} from "@/domains/choice-lists/queries";
import { deleteList, saveOwnList } from "@/domains/choice-lists/manage";
import { loadPlaces } from "@/domains/choice-lists/geonames";
import { NO_MINIMUM, PLACES_FIXTURE } from "../fixtures/places";

/** Dependent dropdowns (P3 spec 57) against the database. */
const admin = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
const runId = crypto.randomUUID().slice(0, 8);
const make = (order: number) => createQuestion("dropdown", order);

let userId: string;
let workspaceId: string;
let otherWorkspaceId: string;
let listId: string;
let formId: string;
let schema: FormSchemaV1;

function form(questions: unknown[]): FormSchemaV1 {
  return parseFormSchema({
    schemaVersion: 1,
    meta: { title: "Where?" },
    theme: {},
    endings: [{ id: "end", title: "Thanks", isDefault: true }],
    questions,
    logic: [],
  });
}

function placesChain() {
  const [c, s, t] = chainQuestions({ source: "places", levels: 3 }, make, 0);
  const ids = ["country", "state", "city"];
  return [c, s, t].map((q, i) => {
    if (q.type !== "dropdown") throw new Error();
    return {
      ...q,
      id: ids[i],
      required: true,
      settings: {
        ...q.settings,
        dependent: {
          ...q.settings.dependent!,
          ...(i ? { parentQuestionId: ids[i - 1] } : {}),
          ...(i === 2 ? { notListed: true } : {}),
        },
      },
    };
  });
}

async function submit(answers: Record<string, unknown>) {
  const { responseId } = await startResponse(admin, formId);
  const result = await completeResponse(
    admin,
    responseId,
    0,
    "city",
    answers,
    crypto.randomUUID(),
  );
  return Object.assign(result, { responseId });
}

beforeAll(async () => {
  await loadPlaces(admin, PLACES_FIXTURE, { minimum: NO_MINIMUM });
  const { data: user } = await admin.auth.admin.createUser({
    email: `dependent-${runId}@example.com`,
    password: crypto.randomUUID(),
    email_confirm: true,
  });
  userId = user!.user!.id;
  const make = async (slug: string) => {
    const { data } = await admin
      .from("workspaces")
      .insert({ name: "Lists", slug, owner_id: userId, plan_id: "starter" })
      .select("id")
      .single();
    return data!.id;
  };
  workspaceId = await make(`dependent-${runId}`);
  otherWorkspaceId = await make(`dependent-other-${runId}`);

  const parsed = parseList(
    ["Bikes, Kestrel MX 7", "Bikes, Osprey 3", "Scooters, Wren 1"].join("\n"),
    ["Product", "Model"],
    "paste",
  );
  const saved = await saveOwnList(admin, {
    workspaceId,
    userId,
    name: "Products",
    levels: ["Product", "Model"],
    items: parsed.items,
  });
  if (!saved.ok) throw new Error(saved.message);
  listId = saved.id;

  schema = form(placesChain());
  const { data: f } = await admin
    .from("forms")
    .insert({
      workspace_id: workspaceId,
      title: "Where",
      slug: `dependent-${runId}`,
      created_by: userId,
    })
    .select("id")
    .single();
  formId = f!.id;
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
  for (const id of [workspaceId, otherWorkspaceId])
    if (id) await admin.from("workspaces").delete().eq("id", id);
  if (userId) await admin.auth.admin.deleteUser(userId);
});

describe("Places", () => {
  it("India → Maharashtra lists Pune, biggest first (acceptance 2)", async () => {
    const states = await choicesFor(admin, workspaceId, schema, "state", ["IN"]);
    expect(states?.places).toBe(true);
    expect(states?.choices.map((c) => c.label)).toEqual(["Delhi", "Maharashtra"]);
    const cities = await choicesFor(admin, workspaceId, schema, "city", ["IN", "IN.16"]);
    // 15,000 people and up by default: the village is left out.
    expect(cities?.choices.map((c) => c.label)).toEqual([
      "Mumbai",
      "Pune",
      "Thāne",
      "Pimpri-Chinchwad",
      "Lonavala",
    ]);
    expect(cities?.choices.find((c) => c.label === "Pune")?.value).toBe("1259229");
  });

  it("a country with no regions gets one named after it", async () => {
    const states = await choicesFor(admin, workspaceId, schema, "state", ["SG"]);
    expect(states?.choices).toEqual([{ value: "SG.00", label: "Singapore" }]);
  });

  it("city size, countries, hiding and renaming come from the first level", async () => {
    const tuned = form(
      placesChain().map((q) =>
        q.id === "country"
          ? {
              ...q,
              settings: {
                ...q.settings,
                dependent: {
                  ...q.settings.dependent,
                  places: {
                    cities: 1000,
                    countries: ["IN"],
                    hidden: ["1259652"],
                    renamed: { "IN.16": "Maharashtra State" },
                  },
                },
              },
            }
          : q,
      ),
    );
    const countries = await choicesFor(admin, workspaceId, tuned, "country", []);
    expect(countries?.choices).toEqual([{ value: "IN", label: "India" }]);
    const states = await choicesFor(admin, workspaceId, tuned, "state", ["IN"]);
    expect(states?.choices.map((c) => c.label)).toContain("Maharashtra State");
    const cities = await choicesFor(admin, workspaceId, tuned, "city", ["IN", "IN.16"]);
    const names = cities!.choices.map((c) => c.label);
    expect(names).toContain("Small Village");
    expect(names).not.toContain("Pimpri-Chinchwad");
  });

  it("the form carries the countries inline, not the cities", async () => {
    const served = await withDependentChoices(admin, workspaceId, schema);
    const dep = (id: string) => {
      const q = served.questions.find((x) => x.id === id);
      return q?.type === "dropdown" ? q.settings.dependent : undefined;
    };
    expect(dep("country")?.inline?.map((c) => c.v)).toEqual(["IN", "SG", "US"]);
    expect(dep("city")?.inline).toBeUndefined();
  });

  it("refuses a city that isn't in the state, with its message (acceptance 7)", async () => {
    const result = await submit({
      country: { value: "IN", label: "India" },
      state: { value: "IN.16", label: "Maharashtra" },
      city: { value: "1261481", label: "New Delhi" },
    });
    expect(result).toMatchObject({
      ok: false,
      code: "invalid_answer",
      errors: [
        { questionId: "city", message: "That city isn't in Maharashtra. Pick it again." },
      ],
    });
  });

  it("saves labels from the data, not from the browser", async () => {
    const result = await submit({
      country: { value: "IN", label: "India" },
      state: { value: "IN.16", label: "Anything" },
      city: { value: "1259229", label: "Not Pune" },
    });
    expect(result.ok).toBe(true);
    const { data } = await admin
      .from("answers")
      .select("question_id, value")
      .eq("response_id", result.responseId);
    expect(data?.find((a) => a.question_id === "state")?.value).toEqual({
      value: "IN.16",
      label: "Maharashtra",
    });
    expect(data?.find((a) => a.question_id === "city")?.value).toEqual({
      value: "1259229",
      label: "Pune",
    });
  });

  it("keeps a typed-in city, 200 characters at most", async () => {
    const check = await checkDependentAnswers(admin, workspaceId, schema, {
      country: { value: "IN", label: "India" },
      state: { value: "IN.16", label: "Maharashtra" },
      city: { value: "x", label: `${"Lonavla ".repeat(40)}`, notListed: true },
    });
    expect(check.ok).toBe(true);
    const city = check.ok ? (check.answers.city as { label: string }) : null;
    expect(city?.label.length).toBeLessThanOrEqual(200);
  });

  it("drops a level whose parent has no answer", async () => {
    const check = await checkDependentAnswers(admin, workspaceId, schema, {
      country: { value: "IN", label: "India" },
      city: { value: "1259229", label: "Pune" },
    });
    expect(check.ok && check.answers.city).toBeUndefined();
  });
});

describe("lists", () => {
  it("serves a list's levels and checks answers against it", async () => {
    const [p, m] = chainQuestions(
      { source: "list", listId, levels: ["Product", "Model"] },
      make,
      0,
    );
    const s = form([p, m]);
    const models = await choicesFor(admin, workspaceId, s, m.id, ["Bikes"]);
    expect(models?.choices.map((c) => c.label)).toEqual(["Kestrel MX 7", "Osprey 3"]);
    const bad = await checkDependentAnswers(admin, workspaceId, s, {
      [p.id]: { value: "Scooters", label: "Scooters" },
      [m.id]: { value: "Osprey 3", label: "Osprey 3" },
    });
    expect(bad).toMatchObject({
      ok: false,
      message: "That model isn't in Scooters. Pick it again.",
    });
    // Small lists go in the page whole.
    const served = await withDependentChoices(admin, workspaceId, s);
    const q = served.questions.find((x) => x.id === m.id);
    expect(q?.type === "dropdown" && q.settings.dependent?.inline?.length).toBe(3);
  });

  it("a save replaces every item; a shared list updates every form (acceptance 6)", async () => {
    const next = parseList("Bikes, Falcon 1\nBoats, Gull", ["Product", "Model"], "paste");
    await saveItems(admin, listId, next.items);
    const [p, m] = chainQuestions(
      { source: "list", listId, levels: ["Product", "Model"] },
      make,
      0,
    );
    const models = await choicesFor(admin, workspaceId, form([p, m]), m.id, ["Bikes"]);
    expect(models?.choices.map((c) => c.label)).toEqual(["Falcon 1"]);
    const { data } = await admin
      .from("choice_lists")
      .select("item_count")
      .eq("id", listId)
      .single();
    expect(data?.item_count).toBe(4);
  });

  it("counts the forms that use a list and won't delete a used one", async () => {
    const [p, m] = chainQuestions(
      { source: "list", listId, levels: ["Product", "Model"] },
      make,
      0,
    );
    const { data: f } = await admin
      .from("forms")
      .insert({
        workspace_id: workspaceId,
        title: "Bikes",
        slug: `bikes-${runId}`,
        created_by: userId,
      })
      .select("id")
      .single();
    await admin.from("form_versions").insert({
      form_id: f!.id,
      status: "draft",
      version_number: 1,
      schema: form([p, m]) as unknown as Json,
    });
    expect((await listUsage(admin, workspaceId)).get(listId)).toBe(1);
    const refused = await deleteList(admin, admin, workspaceId, listId);
    expect(refused).toMatchObject({ ok: false });
  });

  it("copies a list into another workspace once, found by its old id", async () => {
    expect(
      await copyListsTo(admin, workspaceId, otherWorkspaceId, [listId], userId),
    ).toBe(1);
    expect(
      await copyListsTo(admin, workspaceId, otherWorkspaceId, [listId], userId),
    ).toBe(0);
    const copy = await resolveList(admin, otherWorkspaceId, listId);
    expect(copy?.copied_from).toBe(listId);
    expect(copy?.item_count).toBe(4);
    // Not visible from the first workspace's side.
    expect(await resolveList(admin, workspaceId, copy!.id)).toBeNull();
  });

  it("stops at 200 lists", async () => {
    const rows = Array.from({ length: 199 }, (_, i) => ({
      workspace_id: otherWorkspaceId,
      name: `List ${i}`,
      levels: ["A", "B"],
      source: "own",
    }));
    const { error: fill } = await admin.from("choice_lists").insert(rows);
    expect(fill).toBeNull();
    const { error } = await admin.from("choice_lists").insert({
      workspace_id: otherWorkspaceId,
      name: "One more",
      levels: ["A", "B"],
      source: "own",
    });
    expect(error?.message).toContain("list_limit");
  });
});

describe("who reads lists", () => {
  async function signedIn(email: string, password: string) {
    const client = createClient<Database>(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { persistSession: false } },
    );
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw error;
    return client;
  }

  it("members read their workspace's lists; others and visitors don't", async () => {
    const password = `pw-${crypto.randomUUID()}`;
    const memberEmail = `dependent-member-${runId}@example.com`;
    const outsiderEmail = `dependent-outsider-${runId}@example.com`;
    const { data: m } = await admin.auth.admin.createUser({
      email: memberEmail,
      password,
      email_confirm: true,
    });
    const { data: o } = await admin.auth.admin.createUser({
      email: outsiderEmail,
      password,
      email_confirm: true,
    });
    try {
      await admin
        .from("workspace_members")
        .insert({ workspace_id: workspaceId, user_id: m!.user!.id, role: "viewer" });
      const member = await signedIn(memberEmail, password);
      const { data: lists } = await member
        .from("choice_lists")
        .select("id")
        .eq("workspace_id", workspaceId);
      expect(lists?.map((l) => l.id)).toContain(listId);
      const { count } = await member
        .from("choice_list_items")
        .select("id", { count: "exact", head: true })
        .eq("list_id", listId);
      expect(count).toBeGreaterThan(0);
      // Members can't write; the service role does after an editor check.
      const { error: write } = await member
        .from("choice_lists")
        .update({ name: "Mine now" })
        .eq("id", listId);
      const { data: still } = await admin
        .from("choice_lists")
        .select("name")
        .eq("id", listId)
        .single();
      expect(write !== null || still?.name !== "Mine now").toBe(true);
      expect(still?.name).not.toBe("Mine now");

      const outsider = await signedIn(outsiderEmail, password);
      const { data: none } = await outsider
        .from("choice_lists")
        .select("id")
        .eq("id", listId);
      expect(none).toEqual([]);
      const visitor = createClient<Database>(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
        { auth: { persistSession: false } },
      );
      const { data: anon } = await visitor
        .from("choice_lists")
        .select("id")
        .eq("id", listId);
      expect(anon ?? []).toEqual([]);
      // Place names are public.
      const { data: india } = await visitor
        .from("geo_countries")
        .select("name")
        .eq("iso2", "IN");
      expect(india).toEqual([{ name: "India" }]);
    } finally {
      if (m?.user) await admin.auth.admin.deleteUser(m.user.id);
      if (o?.user) await admin.auth.admin.deleteUser(o.user.id);
    }
  });
});

describe("the place reload", () => {
  it("removes places the new files don't have", async () => {
    await loadPlaces(
      admin,
      {
        ...PLACES_FIXTURE,
        cities: PLACES_FIXTURE.cities.split("\n").slice(0, -1).join("\n"),
      },
      { minimum: NO_MINIMUM },
    );
    const { count } = await admin
      .from("geo_cities")
      .select("geoname_id", { count: "exact", head: true })
      .eq("geoname_id", 1880252);
    expect(count).toBe(0);
    await loadPlaces(admin, PLACES_FIXTURE, { minimum: NO_MINIMUM });
  });

  it("refuses files that look cut short", async () => {
    await expect(loadPlaces(admin, PLACES_FIXTURE)).rejects.toThrow(/look incomplete/);
  });
});
