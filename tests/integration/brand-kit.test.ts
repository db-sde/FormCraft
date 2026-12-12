import { execFileSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";

/**
 * Migration 123 (P1 spec 12) against the real database: an agency's
 * brand kit shows in the client workspaces it's shared with and nowhere
 * else, only the server writes it, its files count toward storage once,
 * and Replace file everywhere swaps an address in drafts, themes and
 * templates but never in a published version.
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
type Person = { id: string; client: SupabaseClient<Database> };
const people: Person[] = [];
const workspaces: string[] = [];

async function person(name: string): Promise<Person> {
  const email = `${name}-${runId}@kit.example.com`;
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
  const p = { id: data.user!.id, client };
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

const LOGO = (ws: string, n: number) =>
  `http://127.0.0.1:54321/storage/v1/object/public/theme-assets/${ws}/library/0000000${n}-0000-4000-8000-000000000000.png`;

const schema = (logoUrl: string, themeId?: string) =>
  ({
    schemaVersion: 1,
    meta: { title: "Visit" },
    theme: { logoUrl, ...(themeId ? { brandThemeId: themeId } : {}) },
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
  }) as unknown as Json;

describeLocal("the shared brand kit (migration 123)", () => {
  let owner: Person;
  let lotusUser: Person;
  let kiranUser: Person;
  let outsider: Person;
  let home = "";
  let agencyId = "";
  let other = "";
  const clients: Record<string, string> = {};

  beforeAll(async () => {
    owner = await person("acme-owner");
    lotusUser = await person("lotus-editor");
    kiranUser = await person("kiran-editor");
    outsider = await person("outsider");
    home = await ownWorkspace(owner, "Acme Digital");
    other = await ownWorkspace(outsider, "Elsewhere");
    const { error } = await admin.rpc("billing_apply_subscription", {
      p_workspace_id: home,
      p_provider: "stripe",
      p_subscription_id: `sub_${home.slice(0, 8)}_kit`,
      p_customer_id: "cus_test",
      p_plan_id: "agency",
      p_interval: "month",
      p_currency: "usd",
      p_status: "active",
      p_current_period_end: new Date(Date.now() + 20 * 86_400_000).toISOString(),
      p_cancel_at_period_end: false,
      p_extra_slots: 0,
    });
    if (error) throw error;
    const { data: agency } = await admin
      .from("agencies")
      .select("id")
      .eq("home_workspace_id", home)
      .single();
    agencyId = agency!.id;
    for (const [name, user] of [
      ["Lotus Dental", lotusUser],
      ["Kiran Realty", kiranUser],
    ] as const) {
      const { data, error: e } = await admin.rpc("agency_create_client", {
        p_agency_id: agencyId,
        p_actor: owner.id,
        p_name: name,
        p_slug: `${name.toLowerCase().replace(/\W+/g, "-")}-${runId}`,
      });
      if (e) throw e;
      clients[name] = data!;
      workspaces.push(data!);
      await admin
        .from("workspace_members")
        .insert({ workspace_id: data!, user_id: user.id, role: "editor" });
    }
  });

  afterAll(async () => {
    for (const id of workspaces.reverse()) {
      sql(`delete from public.workspaces where id = '${id}'`);
    }
    sql(`delete from public.agencies where home_workspace_id = '${home}'`);
    for (const p of people) await admin.auth.admin.deleteUser(p.id);
  });

  const addFile = (workspaceId: string, n: number, by: string) =>
    admin
      .from("media_files")
      .insert({
        workspace_id: workspaceId,
        name: `Logo ${n}`,
        storage_path: LOGO(workspaceId, n).split("/theme-assets/")[1],
        url: LOGO(workspaceId, n),
        mime_type: "image/png",
        size_bytes: 1000 * n,
        width: 120,
        height: 40,
        created_by: by,
      })
      .select("id")
      .single();

  const itemFor = async (kind: string, refId: string) =>
    (
      await admin
        .from("brand_items")
        .select("id, share_scope, agency_id")
        .eq("kind", kind)
        .eq("ref_id", refId)
        .maybeSingle()
    ).data;

  const filesSeen = async (p: Person) =>
    ((await p.client.from("media_files").select("id")).data ?? []).map((f) => f.id);

  it("adds library uploads in the agency's workspace to the kit, shared with all", async () => {
    const { data: file, error } = await addFile(home, 1, owner.id);
    expect(error).toBeNull();
    expect(await itemFor("file", file!.id)).toMatchObject({
      share_scope: "all",
      agency_id: home,
    });
    // Both clients see it; a stranger doesn't.
    expect(await filesSeen(lotusUser)).toContain(file!.id);
    expect(await filesSeen(kiranUser)).toContain(file!.id);
    expect(await filesSeen(outsider)).not.toContain(file!.id);
    // A client's own upload stays its own.
    const { data: own } = await addFile(clients["Lotus Dental"], 2, lotusUser.id);
    expect(await itemFor("file", own!.id)).toBeNull();
    expect(await filesSeen(kiranUser)).not.toContain(own!.id);
    // Members can't write files or items themselves.
    expect(
      (
        await lotusUser.client
          .from("media_files")
          .update({ name: "Mine now" })
          .eq("id", file!.id)
          .select("id")
      ).data ?? [],
    ).toEqual([]);
    expect(
      (
        await owner.client
          .from("brand_items")
          .delete()
          .eq("ref_id", file!.id)
          .select("id")
      ).data ?? [],
    ).toEqual([]);
  });

  it("chosen clients see it, others don't; only this workspace hides it", async () => {
    const { data: file } = await addFile(home, 3, owner.id);
    const item = await itemFor("file", file!.id);
    await admin.from("brand_items").update({ share_scope: "chosen" }).eq("id", item!.id);
    expect(
      (
        await admin
          .from("brand_item_shares")
          .insert({ brand_item_id: item!.id, workspace_id: clients["Kiran Realty"] })
      ).error,
    ).toBeNull();
    // Only the agency's own clients can be chosen.
    expect(
      (
        await admin
          .from("brand_item_shares")
          .insert({ brand_item_id: item!.id, workspace_id: other })
      ).error,
    ).not.toBeNull();
    expect(await filesSeen(kiranUser)).toContain(file!.id);
    expect(await filesSeen(lotusUser)).not.toContain(file!.id);
    const { data: inLotus } = await lotusUser.client.rpc("brand_items_in", {
      p_workspace: clients["Lotus Dental"],
    });
    expect((inLotus ?? []).map((i) => i.ref_id)).not.toContain(file!.id);
    // Not a member: nothing.
    const { data: peek } = await outsider.client.rpc("brand_items_in", {
      p_workspace: clients["Kiran Realty"],
    });
    expect(peek).toEqual([]);

    await admin.from("brand_items").update({ share_scope: "none" }).eq("id", item!.id);
    expect(await filesSeen(kiranUser)).not.toContain(file!.id);
    expect(await filesSeen(owner)).toContain(file!.id);
  });

  it("an archived client stops seeing shared items", async () => {
    const { data: file } = await addFile(home, 4, owner.id);
    sql(
      `update public.workspaces set archived_at = now() where id = '${clients["Kiran Realty"]}'`,
    );
    expect(await filesSeen(kiranUser)).not.toContain(file!.id);
    sql(
      `update public.workspaces set archived_at = null where id = '${clients["Kiran Realty"]}'`,
    );
    expect(await filesSeen(kiranUser)).toContain(file!.id);
  });

  it("shares brand themes saved in the agency's workspace", async () => {
    const { data: theme, error: themeError } = await owner.client
      .from("brand_themes")
      .insert({
        workspace_id: home,
        name: "Acme house",
        theme: { primaryColor: "#123456" },
        created_by: owner.id,
      })
      .select("id")
      .single();
    expect(themeError).toBeNull();
    expect(await itemFor("theme", theme!.id)).toMatchObject({ share_scope: "all" });
    const { data: seen } = await lotusUser.client
      .from("brand_themes")
      .select("id")
      .eq("id", theme!.id);
    expect(seen).toHaveLength(1);
    // Read, not change.
    const { data: changed } = await lotusUser.client
      .from("brand_themes")
      .update({ name: "Ours" })
      .eq("id", theme!.id)
      .select("id");
    expect(changed).toEqual([]);
    // Deleted, it leaves the kit.
    await owner.client.from("brand_themes").delete().eq("id", theme!.id);
    expect(await itemFor("theme", theme!.id)).toBeNull();
  });

  it("counts library files toward storage, once", async () => {
    const before = Number(
      (
        await admin.rpc("pooled_storage_bytes", {
          p_workspace_id: clients["Lotus Dental"],
        })
      ).data,
    );
    await addFile(home, 5, owner.id);
    const after = Number(
      (
        await admin.rpc("pooled_storage_bytes", {
          p_workspace_id: clients["Lotus Dental"],
        })
      ).data,
    );
    expect(after - before).toBe(5000);
    const own = Number(
      (await admin.rpc("workspace_storage_bytes", { p_workspace_id: home })).data,
    );
    expect(own).toBe(1000 + 3000 + 4000 + 5000);
  });

  it("counts uses and replaces a file in drafts, never in live versions", async () => {
    const old = LOGO(home, 1);
    const { data: form } = await admin
      .from("forms")
      .insert({
        workspace_id: clients["Lotus Dental"],
        title: "Visit",
        slug: `kit-visit-${runId}`,
        created_by: owner.id,
      })
      .select("id")
      .single();
    await admin.from("form_versions").insert({
      form_id: form!.id,
      status: "draft",
      version_number: 1,
      schema: schema(old),
    });
    await admin.rpc("publish_form_version", {
      target_form_id: form!.id,
      compiled_schema: schema(old),
    });
    const { data: tpl } = await admin
      .from("workspace_templates")
      .insert({
        workspace_id: home,
        created_by: owner.id,
        title: "Intake",
        visibility: "workspace",
        schema: schema(old),
      })
      .select("id")
      .single();

    const { data: file } = await admin
      .from("media_files")
      .select("id")
      .eq("url", old)
      .single();
    const item = await itemFor("file", file!.id);
    // The agency's team reads the counts; a client user doesn't.
    const { data: usage } = await owner.client.rpc("brand_kit_usage", { p_home: home });
    expect(usage?.find((u) => u.item_id === item!.id)).toMatchObject({
      form_count: 1,
      workspace_names: ["Lotus Dental"],
    });
    expect(
      (await lotusUser.client.rpc("brand_kit_usage", { p_home: home })).data,
    ).toEqual([]);
    // Only the server replaces.
    expect(
      (
        await owner.client.rpc("brand_replace_url", {
          p_home: home,
          p_old: old,
          p_new: LOGO(home, 9),
        })
      ).error,
    ).not.toBeNull();
    const { data: changed } = await admin.rpc("brand_replace_url", {
      p_home: home,
      p_old: old,
      p_new: LOGO(home, 9),
    });
    expect(changed).toBe(1);
    const { data: rows } = await admin
      .from("form_versions")
      .select("status, schema")
      .eq("form_id", form!.id);
    const logo = (s: string) =>
      (rows?.find((r) => r.status === s)?.schema as { theme: { logoUrl: string } }).theme
        .logoUrl;
    expect(logo("draft")).toBe(LOGO(home, 9));
    expect(logo("published")).toBe(old);
    const { data: t } = await admin
      .from("workspace_templates")
      .select("schema")
      .eq("id", tpl!.id)
      .single();
    expect((t!.schema as { theme: { logoUrl: string } }).theme.logoUrl).toBe(
      LOGO(home, 9),
    );
    // Not an address: refused.
    expect(
      (await admin.rpc("brand_replace_url", { p_home: home, p_old: old, p_new: 'x"}' }))
        .error,
    ).not.toBeNull();
  });
});
