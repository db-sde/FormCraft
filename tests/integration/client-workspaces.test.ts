import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";

/**
 * Migration 116 (P1 spec 1) against the real database: an agency starts
 * when its workspace goes onto Agency, makes client workspaces up to its
 * slots (never past them, however quick the clicks), keeps its team in
 * them, shares one set of limits, archives, hands over and ends. A client
 * user of one client sees nothing of another.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const admin: SupabaseClient<Database> = createClient<Database>(
  url,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
const DB_URL = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const sql = (q: string) =>
  execFileSync("psql", [DB_URL, "-tAq", "-v", "ON_ERROR_STOP=1", "-c", q], {
    encoding: "utf8",
  }).trim();
let psqlAvailable = true;
try {
  execFileSync("psql", ["--version"]);
} catch {
  psqlAvailable = false;
}
const local = /127\.0\.0\.1|localhost/.test(url);
const describeLocal = local && psqlAvailable ? describe : describe.skip;

const runId = crypto.randomUUID().replace(/-/g, "").slice(0, 8);
type Person = { id: string; email: string; client: SupabaseClient<Database> };
const people: Person[] = [];
const workspaces: string[] = [];

async function person(name: string): Promise<Person> {
  const email = `${name}-${runId}@agency.example.com`;
  const password = `Pw-${crypto.randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) throw error;
  const client = createClient<Database>(url, anonKey, {
    auth: { persistSession: false },
  });
  await client.auth.signInWithPassword({ email, password });
  const p = { id: data.user!.id, email, client };
  people.push(p);
  return p;
}

async function ownWorkspace(p: Person, name: string): Promise<string> {
  const { data, error } = await p.client.rpc("create_workspace_with_owner", {
    workspace_name: name,
    workspace_slug: `${name.toLowerCase().replace(/\W+/g, "-")}-${runId}`,
  });
  if (error) throw error;
  workspaces.push(data.id);
  return data.id;
}

const schema = {
  schemaVersion: 1,
  meta: { title: "Site visit" },
  theme: {},
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  questions: [
    {
      id: "q1",
      type: "short_text",
      order: 0,
      label: "Name",
      required: false,
      settings: {},
    },
  ],
  logic: [],
} as unknown as Json;

function subscribe(
  workspaceId: string,
  planId: string,
  status: string,
  extraSlots: number | null = null,
  sub = `sub_${workspaceId.slice(0, 8)}_${planId}`,
) {
  return admin.rpc("billing_apply_subscription", {
    p_workspace_id: workspaceId,
    p_provider: "stripe",
    p_subscription_id: sub,
    p_customer_id: "cus_test",
    p_plan_id: planId,
    p_interval: "month",
    p_currency: "usd",
    p_status: status,
    p_current_period_end: new Date(Date.now() + 20 * 86_400_000).toISOString(),
    p_cancel_at_period_end: false,
    ...(extraSlots === null ? {} : { p_extra_slots: extraSlots }),
  });
}

async function makeClient(agencyId: string, actor: string, name: string) {
  const res = await admin.rpc("agency_create_client", {
    p_agency_id: agencyId,
    p_actor: actor,
    p_name: name,
    p_slug: `${name.toLowerCase().replace(/\W+/g, "-")}-${runId}-${crypto.randomUUID().slice(0, 4)}`,
  });
  if (res.data) workspaces.push(res.data);
  return res;
}

async function role(workspaceId: string, userId: string) {
  const { data } = await admin
    .from("workspace_members")
    .select("role, via_agency_id")
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .maybeSingle();
  return data;
}

/** Every public table, from the generated types. */
function publicTables(): string[] {
  const types = readFileSync("src/lib/supabase/database.types.ts", "utf8");
  // The public schema's tables (the first Tables block is graphql's).
  const start = types.indexOf("  public: {");
  const tables = types.slice(
    types.indexOf("    Tables: {", start),
    types.indexOf("    Views: {", start),
  );
  const names = [...tables.matchAll(/^ {6}([a-z_0-9]+): \{$/gm)].map((m) => m[1]);
  if (names.length < 50) throw new Error(`only ${names.length} tables found`);
  return names;
}

describeLocal("client workspaces and the Agency plan (migration 116)", () => {
  let owner: Person;
  let teammate: Person;
  let lotusUser: Person;
  let home = "";
  let agencyId = "";
  const clients: Record<string, string> = {};

  beforeAll(async () => {
    owner = await person("acme-owner");
    teammate = await person("acme-designer");
    lotusUser = await person("lotus-admin");
    home = await ownWorkspace(owner, "Acme Digital");
    await admin
      .from("workspace_members")
      .insert({ workspace_id: home, user_id: teammate.id, role: "editor" });
  });

  afterAll(async () => {
    for (const id of workspaces.reverse()) {
      sql(`delete from public.workspaces where id = '${id}'`);
    }
    sql(
      `delete from public.agencies where home_workspace_id in (${[home].map((h) => `'${h}'`).join(",")})`,
    );
    for (const p of people) await admin.auth.admin.deleteUser(p.id);
  });

  it("starts the agency when its workspace goes onto Agency", async () => {
    const { error } = await subscribe(home, "agency", "active", 0);
    expect(error).toBeNull();
    const { data: agency } = await admin
      .from("agencies")
      .select("id, name, status, owner_user_id")
      .eq("home_workspace_id", home)
      .single();
    expect(agency).toMatchObject({
      name: "Acme Digital",
      status: "active",
      owner_user_id: owner.id,
    });
    agencyId = agency!.id;
    const { data: ws } = await admin
      .from("workspaces")
      .select("kind, agency_id, plan_id")
      .eq("id", home)
      .single();
    expect(ws).toEqual({ kind: "agency_home", agency_id: agencyId, plan_id: "agency" });
  });

  it("makes client workspaces up to its slots, and two quick clicks never overshoot", async () => {
    // Only the agency's owners and admins.
    expect((await makeClient(agencyId, teammate.id, "Not allowed")).error?.message).toBe(
      "not_agency_admin",
    );
    for (const name of ["Lotus Dental", "Kiran Realty"]) {
      const { data, error } = await makeClient(agencyId, owner.id, name);
      expect(error).toBeNull();
      clients[name] = data!;
    }
    for (let i = 3; i <= 9; i += 1) {
      expect((await makeClient(agencyId, owner.id, `Client ${i}`)).error).toBeNull();
    }
    const both = await Promise.all([
      makeClient(agencyId, owner.id, "Quick one"),
      makeClient(agencyId, owner.id, "Quick two"),
    ]);
    expect(both.filter((r) => !r.error)).toHaveLength(1);
    expect(both.find((r) => r.error)?.error?.message).toBe("no_free_slot");
    const { data: slots } = await admin.rpc("agency_slots", { p_agency_id: agencyId });
    expect(slots?.[0]).toEqual({ used: 10, allowed: 10, extra: 0 });
    expect((await makeClient(agencyId, owner.id, "Eleventh")).error?.message).toBe(
      "no_free_slot",
    );
    // The provider confirms a bought slot: the 11th fits.
    await subscribe(home, "agency", "active", 1);
    expect((await makeClient(agencyId, owner.id, "Eleventh")).error).toBeNull();
    const { data: ws } = await admin
      .from("workspaces")
      .select("plan_id, kind, owner_id")
      .eq("id", clients["Lotus Dental"])
      .single();
    expect(ws).toEqual({ plan_id: "agency", kind: "client", owner_id: owner.id });
  });

  it("keeps the agency team in each client workspace, as chosen", async () => {
    expect(await role(clients["Kiran Realty"], owner.id)).toEqual({
      role: "owner",
      via_agency_id: agencyId,
    });
    expect(await role(clients["Kiran Realty"], teammate.id)).toEqual({
      role: "editor",
      via_agency_id: agencyId,
    });
    // Chosen clients only: a viewer in Lotus, nothing elsewhere.
    await admin.from("agency_members").insert({
      agency_id: agencyId,
      user_id: teammate.id,
      all_clients: false,
    });
    await admin.from("agency_member_workspaces").insert({
      agency_id: agencyId,
      user_id: teammate.id,
      workspace_id: clients["Lotus Dental"],
      role: "viewer",
    });
    expect(await role(clients["Kiran Realty"], teammate.id)).toBeNull();
    expect((await role(clients["Lotus Dental"], teammate.id))?.role).toBe("viewer");
    // Made an admin of the agency: an admin everywhere.
    await admin
      .from("workspace_members")
      .update({ role: "admin" })
      .eq("workspace_id", home)
      .eq("user_id", teammate.id);
    expect((await role(clients["Kiran Realty"], teammate.id))?.role).toBe("admin");
    await admin
      .from("workspace_members")
      .update({ role: "editor" })
      .eq("workspace_id", home)
      .eq("user_id", teammate.id);
    expect(await role(clients["Kiran Realty"], teammate.id)).toBeNull();
  });

  it("shows a client user nothing of another client, from any table", async () => {
    await admin.from("workspace_members").insert({
      workspace_id: clients["Lotus Dental"],
      user_id: lotusUser.id,
      role: "admin",
    });
    // Kiran Realty has a form, a version, a response and an answer.
    const { data: form } = await admin
      .from("forms")
      .insert({
        workspace_id: clients["Kiran Realty"],
        title: "Site visit",
        slug: `kiran-visit-${runId}`,
        created_by: owner.id,
      })
      .select("id")
      .single();
    const { data: version } = await admin
      .from("form_versions")
      .insert({ form_id: form!.id, version_number: 1, schema, status: "published" })
      .select("id")
      .single();
    const { data: response } = await admin
      .from("responses")
      .insert({ form_id: form!.id, form_version_id: version!.id })
      .select("id")
      .single();
    const answer = await admin
      .from("answers")
      .insert({ response_id: response!.id, question_id: "q1", value: "Asha" as Json });
    expect(answer.error).toBeNull();

    const kiran = clients["Kiran Realty"];
    const scan = async (who: Person) => {
      const seen = new Set<string>();
      for (const table of publicTables()) {
        const { data } = await who.client
          .from(table as "forms")
          .select("*")
          .limit(1000);
        for (const row of (data ?? []) as Record<string, unknown>[]) {
          if (
            row.workspace_id === kiran ||
            row.form_id === form!.id ||
            row.response_id === response!.id ||
            (table === "workspaces" && row.id === kiran) ||
            (table === "workspaces" && row.id === home) ||
            table === "agencies"
          ) {
            seen.add(table);
          }
        }
      }
      return [...seen].sort();
    };
    // The check can see a leak: the agency owner sees Kiran's rows.
    expect(await scan(owner)).toEqual(
      expect.arrayContaining([
        "agencies",
        "answers",
        "forms",
        "form_versions",
        "responses",
        "workspaces",
      ]),
    );
    expect(await scan(lotusUser)).toEqual([]);
    // Who manages Lotus, for its Plan page; nothing for Kiran.
    const { data: manager } = await lotusUser.client.rpc("workspace_manager", {
      p_workspace_id: clients["Lotus Dental"],
    });
    expect(manager?.[0]?.agency_name).toBe("Acme Digital");
    const { data: none } = await lotusUser.client.rpc("workspace_manager", {
      p_workspace_id: kiran,
    });
    expect(none).toEqual([]);
    // The agency's rows in Lotus aren't theirs to change.
    const { error } = await lotusUser.client
      .from("workspace_members")
      .delete()
      .eq("workspace_id", clients["Lotus Dental"])
      .eq("user_id", teammate.id);
    expect(error?.message).toMatch(/agency manages/);
    expect((await role(clients["Lotus Dental"], teammate.id))?.role).toBe("viewer");
  });

  it("shares one set of limits across the agency, counted per workspace", async () => {
    const take = (ws: string, amount: number) =>
      admin.rpc("spend_usage", {
        p_workspace_id: ws,
        p_metric: "emails",
        p_limit: 5,
        p_amount: amount,
      });
    expect((await take(clients["Lotus Dental"], 3)).data).toBe(3);
    expect((await take(clients["Kiran Realty"], 2)).data).toBe(5);
    expect((await take(home, 1)).data).toBeNull();
    const { data: pooled } = await admin.rpc("pooled_usage", {
      p_workspace_id: home,
      p_metric: "emails",
    });
    expect(pooled).toBe(5);
    const { data: usage } = await admin.rpc("agency_usage", { p_agency_id: agencyId });
    const lotus = usage!.find((u) => u.workspace_id === clients["Lotus Dental"]);
    expect(lotus).toMatchObject({ emails: 3, name: "Lotus Dental", kind: "client" });
    expect(usage![0].kind).toBe("agency_home");
  });

  it("archives a client read-only, frees its slot, and restores into a free slot", async () => {
    const archive = (ws: string, archived: boolean) =>
      admin.rpc("agency_set_archived", {
        p_agency_id: agencyId,
        p_actor: owner.id,
        p_workspace_id: ws,
        p_archived: archived,
      });
    expect((await archive(clients["Lotus Dental"], true)).error).toBeNull();
    const { data: status } = await admin.rpc("workspace_status", {
      p_workspace_id: clients["Lotus Dental"],
    });
    expect(status).toBe("suspended");
    // Read-only for its members.
    const { error } = await lotusUser.client.from("forms").insert({
      workspace_id: clients["Lotus Dental"],
      title: "New",
      slug: `lotus-new-${runId}`,
      created_by: lotusUser.id,
    });
    expect(error).not.toBeNull();
    const { data: slots } = await admin.rpc("agency_slots", { p_agency_id: agencyId });
    expect(slots?.[0].used).toBe(10);
    // Another client takes the free slot; restoring then needs one.
    expect((await makeClient(agencyId, owner.id, "Twelfth")).error).toBeNull();
    expect((await archive(clients["Lotus Dental"], false)).error?.message).toBe(
      "no_free_slot",
    );
    await subscribe(home, "agency", "active", 2);
    expect((await archive(clients["Lotus Dental"], false)).error).toBeNull();
  });

  it("hands a client over: its own plan, the slot freed, the agency out", async () => {
    const kiran = clients["Kiran Realty"];
    const kiranOwner = await person("kiran-owner");
    const { data: h } = await admin
      .from("workspace_handovers")
      .insert({
        workspace_id: kiran,
        agency_id: agencyId,
        to_email: kiranOwner.email,
        token_hash: "a".repeat(64).replace(/^a{8}/, runId),
        claimed_by: kiranOwner.id,
        expires_at: new Date(Date.now() + 14 * 86_400_000).toISOString(),
        created_by: owner.id,
      })
      .select("id")
      .single();
    // Pending: nothing changes, the slot is still used.
    const before = await admin.rpc("agency_slots", { p_agency_id: agencyId });
    // Their payment for Pro is confirmed.
    const { data: applied, error } = await subscribe(kiran, "pro", "active");
    expect(error).toBeNull();
    expect(applied).toMatchObject({ plan_changed: true, to: "pro", handover: h!.id });
    const { data: ws } = await admin
      .from("workspaces")
      .select("plan_id, kind, agency_id, owner_id")
      .eq("id", kiran)
      .single();
    expect(ws).toEqual({
      plan_id: "pro",
      kind: "standard",
      agency_id: null,
      owner_id: kiranOwner.id,
    });
    expect(await role(kiran, kiranOwner.id)).toEqual({
      role: "owner",
      via_agency_id: null,
    });
    expect(await role(kiran, owner.id)).toBeNull();
    const after = await admin.rpc("agency_slots", { p_agency_id: agencyId });
    expect(after.data![0].used).toBe(before.data![0].used - 1);
    const { data: done } = await admin
      .from("workspace_handovers")
      .select("status")
      .eq("id", h!.id)
      .single();
    expect(done?.status).toBe("accepted");
    // A client workspace's stray subscription never moves its plan.
    const { data: stray } = await subscribe(clients["Lotus Dental"], "starter", "active");
    expect(stray).toMatchObject({ plan_changed: false });
  });

  it("shares templates with clients through the brand kit, and only the agency's own", async () => {
    const insert = (workspaceId: string, visibility: string, by: Person) =>
      by.client
        .from("workspace_templates")
        .insert({
          workspace_id: workspaceId,
          created_by: by.id,
          title: `Intake ${visibility}`,
          visibility,
          schema,
        })
        .select("id")
        .single();
    const shared = await insert(home, "workspace", owner);
    expect(shared.error).toBeNull();
    expect((await insert(home, "workspace", owner)).error).toBeNull();
    // "clients" is gone (P1 spec 12): sharing is the brand kit's job.
    expect((await insert(home, "clients", owner)).error).not.toBeNull();
    // A brand item names the agency's own workspace only.
    const { data: lotusTemplate } = await insert(
      clients["Lotus Dental"],
      "workspace",
      lotusUser,
    );
    expect(
      (
        await admin.from("brand_items").insert({
          agency_id: clients["Lotus Dental"],
          kind: "template",
          ref_id: lotusTemplate!.id,
        })
      ).error,
    ).not.toBeNull();
    // Members can't write brand items themselves.
    expect(
      (
        await owner.client
          .from("brand_items")
          .insert({ agency_id: home, kind: "template", ref_id: shared.data!.id })
      ).error,
    ).not.toBeNull();
    expect(
      (
        await admin
          .from("brand_items")
          .insert({ agency_id: home, kind: "template", ref_id: shared.data!.id })
      ).error,
    ).toBeNull();
    // Lotus's people see the shared one only, and can't change it.
    const { data: seen } = await lotusUser.client
      .from("workspace_templates")
      .select("id")
      .eq("workspace_id", home);
    expect(seen).toEqual([{ id: shared.data!.id }]);
    const { data: changed } = await lotusUser.client
      .from("workspace_templates")
      .update({ title: "Mine now" })
      .eq("id", shared.data!.id)
      .select("id");
    expect(changed).toEqual([]);
    // Made private, it leaves the kit and the clients' view.
    await owner.client
      .from("workspace_templates")
      .update({ visibility: "private" })
      .eq("id", shared.data!.id);
    const { data: gone } = await lotusUser.client
      .from("workspace_templates")
      .select("id")
      .eq("workspace_id", home);
    expect(gone).toEqual([]);
  });

  it("deletes a client only 30 days after archiving, with its exact name", async () => {
    await subscribe(home, "agency", "active", 4);
    const { data: ws } = await makeClient(agencyId, owner.id, "Short Lived");
    const del = (name: string) =>
      admin.rpc("agency_delete_client", {
        p_agency_id: agencyId,
        p_actor: owner.id,
        p_workspace_id: ws!,
        p_typed_name: name,
      });
    expect((await del("Short Lived")).error?.message).toBe("not_archived_long_enough");
    await admin.rpc("agency_set_archived", {
      p_agency_id: agencyId,
      p_actor: owner.id,
      p_workspace_id: ws!,
      p_archived: true,
    });
    sql(
      `update public.workspaces set archived_at = now() - interval '31 days' where id = '${ws}'`,
    );
    expect((await del("Short lived")).error?.message).toBe("name_mismatch");
    // Not by a teammate who isn't an admin.
    const byTeammate = await admin.rpc("agency_delete_client", {
      p_agency_id: agencyId,
      p_actor: teammate.id,
      p_workspace_id: ws!,
      p_typed_name: "Short Lived",
    });
    expect(byTeammate.error?.message).toBe("not_agency_admin");
    expect((await del("Short Lived")).error).toBeNull();
    const { data: gone } = await admin.from("workspaces").select("id").eq("id", ws!);
    expect(gone).toEqual([]);
  });

  it("finds an agency whose plan ends within 14 days, once", async () => {
    await admin.rpc("billing_apply_subscription", {
      p_workspace_id: home,
      p_provider: "stripe",
      p_subscription_id: `sub_${home.slice(0, 8)}_agency`,
      p_customer_id: "cus_test",
      p_plan_id: "agency",
      p_interval: "month",
      p_currency: "usd",
      p_status: "active",
      p_current_period_end: new Date(Date.now() + 10 * 86_400_000).toISOString(),
      p_cancel_at_period_end: true,
      p_extra_slots: 4,
    });
    const { data: ending } = await admin.rpc("ops_agencies_ending");
    const ours = ending?.find((e) => e.agency_id === agencyId);
    expect(ours?.owner_email).toBe(owner.email);
    expect(ours?.clients).toContain("Lotus Dental");
    await admin.rpc("agency_ending_noticed", {
      p_agency_id: agencyId,
      p_ends_at: ours!.ends_at,
    });
    const { data: again } = await admin.rpc("ops_agencies_ending");
    expect(again?.find((e) => e.agency_id === agencyId)).toBeUndefined();
  });

  it("ends with the plan: every client becomes a Free workspace, data kept", async () => {
    await subscribe(home, "agency", "ended");
    const { data: agency } = await admin
      .from("agencies")
      .select("status")
      .eq("id", agencyId)
      .single();
    expect(agency?.status).toBe("ended");
    const { data: lotus } = await admin
      .from("workspaces")
      .select("plan_id, kind, agency_id, owner_id")
      .eq("id", clients["Lotus Dental"])
      .single();
    // Its first client admin owns it now; the agency stays in as editors.
    expect(lotus).toEqual({
      plan_id: "free",
      kind: "standard",
      agency_id: null,
      owner_id: lotusUser.id,
    });
    expect(await role(clients["Lotus Dental"], owner.id)).toEqual({
      role: "editor",
      via_agency_id: null,
    });
    const { data: homeWs } = await admin
      .from("workspaces")
      .select("plan_id, kind")
      .eq("id", home)
      .single();
    expect(homeWs).toEqual({ plan_id: "free", kind: "standard" });
    // A client with no client admin: the agency owner owns it.
    const { data: other } = await admin
      .from("workspaces")
      .select("owner_id, plan_id")
      .eq("name", "Client 3")
      .like("slug", `%${runId}%`)
      .single();
    expect(other).toEqual({ owner_id: owner.id, plan_id: "free" });
  });
});
