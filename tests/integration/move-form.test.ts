import { execFileSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";

/**
 * Migration 124 (P1 spec 12, part B) against the real database: a form
 * moves to another of the agency's workspaces with its responses, its
 * link and its id; what belonged to the old workspace is turned off; the
 * old custom domain redirects; "leave the responses behind" makes a
 * read-only archive; only an admin of both workspaces may move it.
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
  const email = `${name}-${runId}@move.example.com`;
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

const schema = (title: string) =>
  ({
    schemaVersion: 1,
    meta: { title },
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
  }) as unknown as Json;

describeLocal("moving forms between an agency's workspaces (migration 124)", () => {
  let owner: Person;
  let lotusEditor: Person;
  let home = "";
  let agencyId = "";
  let elsewhere = "";
  const clients: Record<string, string> = {};

  beforeAll(async () => {
    owner = await person("acme-owner");
    lotusEditor = await person("lotus-editor");
    const { data: ws } = await owner.client.rpc("create_workspace_with_owner", {
      workspace_name: "Acme Digital",
      workspace_slug: `acme-${runId}`,
    });
    home = ws!.id;
    workspaces.push(home);
    const { data: other } = await owner.client.rpc("create_workspace_with_owner", {
      workspace_name: "Side project",
      workspace_slug: `side-${runId}`,
    });
    elsewhere = other!.id;
    workspaces.push(elsewhere);
    const { error } = await admin.rpc("billing_apply_subscription", {
      p_workspace_id: home,
      p_provider: "stripe",
      p_subscription_id: `sub_${home.slice(0, 8)}_move`,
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
    for (const name of ["Kiran Realty", "Kiran Land"]) {
      const { data, error: e } = await admin.rpc("agency_create_client", {
        p_agency_id: agencyId,
        p_actor: owner.id,
        p_name: name,
        p_slug: `${name.toLowerCase().replace(/\W+/g, "-")}-${runId}`,
      });
      if (e) throw e;
      clients[name] = data!;
      workspaces.push(data!);
    }
    // An editor in Kiran Realty, admin in Kiran Land: not enough.
    await admin.from("workspace_members").insert([
      { workspace_id: clients["Kiran Realty"], user_id: lotusEditor.id, role: "editor" },
      { workspace_id: clients["Kiran Land"], user_id: lotusEditor.id, role: "admin" },
    ]);
    // Kiran Realty's custom domain; Kiran Land has its own.
    await admin.from("custom_domains").insert([
      {
        workspace_id: clients["Kiran Realty"],
        hostname: `visit-${runId}.kiranrealty.test`,
        status: "verified",
        verified_at: new Date().toISOString(),
        verification_token: "0".repeat(32),
      },
      {
        workspace_id: clients["Kiran Land"],
        hostname: `forms-${runId}.kiranland.test`,
        status: "verified",
        verified_at: new Date().toISOString(),
        verification_token: "1".repeat(32),
      },
    ]);
  });

  afterAll(async () => {
    for (const id of workspaces.reverse()) {
      sql(`delete from public.workspaces where id = '${id}'`);
    }
    sql(`delete from public.agencies where home_workspace_id = '${home}'`);
    for (const p of people) await admin.auth.admin.deleteUser(p.id);
  });

  /** A live form in a workspace, with responses and integrations. */
  async function liveForm(workspaceId: string, title: string) {
    const slug = `${title.toLowerCase().replace(/\W+/g, "-")}-${crypto.randomUUID().slice(0, 6)}`;
    const { data: form, error } = await admin
      .from("forms")
      .insert({
        workspace_id: workspaceId,
        title,
        slug,
        created_by: owner.id,
        payment_config: {
          provider: "razorpay",
          amount: 500,
          amountVariableId: null,
          fromOrder: false,
          currency: "inr",
          description: "Visit fee",
        },
      })
      .select("id")
      .single();
    if (error) throw error;
    await admin.from("form_versions").insert({
      form_id: form.id,
      status: "draft",
      version_number: 1,
      schema: schema(title),
    });
    // Two publishes: version 1 is archived, version 2 is live.
    for (let i = 0; i < 2; i++) {
      const { error: e } = await admin.rpc("publish_form_version", {
        target_form_id: form.id,
        compiled_schema: schema(title),
      });
      if (e) throw e;
    }
    const versions = (
      await admin.from("form_versions").select("id, status").eq("form_id", form.id)
    ).data!;
    const v1 = versions.find((v) => v.status === "archived")!.id;
    const v2 = versions.find((v) => v.status === "published")!.id;
    const { data: responses } = await admin
      .from("responses")
      .insert([
        { form_id: form.id, form_version_id: v1, status: "completed" },
        { form_id: form.id, form_version_id: v2, status: "completed" },
        { form_id: form.id, form_version_id: v2, status: "in_progress" },
      ])
      .select("id, status, form_version_id");
    await admin.from("payments").insert({
      response_id: responses![1].id,
      form_id: form.id,
      amount: 500,
      currency: "inr",
      provider: "razorpay",
      status: "paid",
    });
    await admin.from("webhook_endpoints").insert({
      form_id: form.id,
      url: "https://hooks.example.com/kiran",
      signing_secret: "s".repeat(32),
    });
    await admin
      .from("connector_links")
      .insert({ form_id: form.id, provider: "airtable" });
    await admin.from("sheets_connections").insert({
      workspace_id: workspaceId,
      form_id: form.id,
      encrypted_tokens: "x",
    });
    return { id: form.id, slug, v1, v2, responses: responses! };
  }

  const move = (formId: string, target: string, actor: string, leave = false) =>
    admin.rpc("move_form", {
      p_form: formId,
      p_target: target,
      p_actor: actor,
      p_leave_responses: leave,
      p_app_url: "https://app.haikuform.test",
      p_archive_slug: `archive-${crypto.randomUUID().slice(0, 8)}`,
      p_archive_title: "Site visit RSVP (moved 13 Dec)",
    });

  it("only an admin of both workspaces of one agency moves a form", async () => {
    const form = await liveForm(clients["Kiran Realty"], "Refused");
    expect(
      (await move(form.id, clients["Kiran Land"], lotusEditor.id)).error?.message,
    ).toBe("not_admin_in_both");
    expect((await move(form.id, elsewhere, owner.id)).error?.message).toBe("bad_target");
    expect((await move(form.id, clients["Kiran Realty"], owner.id)).error?.message).toBe(
      "bad_target",
    );
    // Members can't call it at all.
    expect(
      (
        await owner.client.rpc("move_form", {
          p_form: form.id,
          p_target: clients["Kiran Land"],
          p_actor: owner.id,
          p_leave_responses: false,
          p_app_url: "https://x.test",
          p_archive_slug: "a-b",
          p_archive_title: "A",
        })
      ).error,
    ).not.toBeNull();
  });

  it("moves the form with its responses, link and id; turns off the old workspace's parts", async () => {
    const form = await liveForm(clients["Kiran Realty"], "Site visit RSVP");
    const { data, error } = await move(form.id, clients["Kiran Land"], owner.id);
    expect(error).toBeNull();
    expect(data).toMatchObject({
      archive_form_id: null,
      sheets: true,
      meta_capi: false,
      connectors: ["airtable"],
      payment_provider: "razorpay",
      redirects: 1,
      redirect_to: `https://forms-${runId}.kiranland.test/${form.slug}`,
    });
    const { data: moved } = await admin
      .from("forms")
      .select("workspace_id, slug, payment_config, moved_from")
      .eq("id", form.id)
      .single();
    expect(moved).toMatchObject({
      workspace_id: clients["Kiran Land"],
      slug: form.slug,
      payment_config: null,
      moved_from: { workspace_name: "Kiran Realty" },
    });
    expect(
      (moved!.moved_from as { payment_config: { provider: string } }).payment_config,
    ).toMatchObject({ provider: "razorpay" });
    // Every response is still the form's.
    const { count } = await admin
      .from("responses")
      .select("id", { count: "exact", head: true })
      .eq("form_id", form.id);
    expect(count).toBe(3);
    // Webhooks moved, paused; apps off; Sheets gone.
    const { data: hooks } = await admin
      .from("webhook_endpoints")
      .select("enabled, paused_at")
      .eq("form_id", form.id);
    expect(hooks).toEqual([{ enabled: false, paused_at: expect.any(String) }]);
    expect(
      (await admin.from("connector_links").select("enabled").eq("form_id", form.id)).data,
    ).toEqual([{ enabled: false }]);
    expect(
      (await admin.from("sheets_connections").select("id").eq("form_id", form.id)).data,
    ).toEqual([]);
    // The old domain's path redirects for 12 months.
    const { data: redirect } = await admin
      .from("form_redirects")
      .select("from_host, from_path, to_url, expires_at")
      .eq("form_id", form.id)
      .single();
    expect(redirect).toMatchObject({
      from_host: `visit-${runId}.kiranrealty.test`,
      from_path: `/${form.slug}`,
      to_url: `https://forms-${runId}.kiranland.test/${form.slug}`,
    });
    const months = (Date.parse(redirect!.expires_at) - Date.now()) / (30 * 86_400_000);
    expect(months).toBeGreaterThan(11.5);
    // Moving back home needs no redirect to itself.
    expect((await move(form.id, clients["Kiran Realty"], owner.id)).error).toBeNull();
    const { data: after } = await admin
      .from("form_redirects")
      .select("from_host")
      .eq("form_id", form.id);
    expect(after).toEqual([{ from_host: `forms-${runId}.kiranland.test` }]);
  });

  it("leaves the finished responses behind in a read-only archive", async () => {
    const form = await liveForm(clients["Kiran Realty"], "Site visit RSVP");
    const { data, error } = await move(form.id, home, owner.id, true);
    expect(error).toBeNull();
    const archiveId = (data as { archive_form_id: string }).archive_form_id;
    expect(archiveId).toBeTruthy();
    const { data: archive } = await admin
      .from("forms")
      .select("workspace_id, title, archived_at, slug")
      .eq("id", archiveId)
      .single();
    expect(archive).toMatchObject({
      workspace_id: clients["Kiran Realty"],
      title: "Site visit RSVP (moved 13 Dec)",
    });
    expect(archive!.archived_at).not.toBeNull();
    expect(archive!.slug).not.toBe(form.slug);
    // The two finished responses and the one on the old version stayed;
    // the unfinished one on the live version goes with the form.
    const { data: left } = await admin
      .from("responses")
      .select("id, form_version_id")
      .eq("form_id", archiveId);
    expect(left!.map((r) => r.id).sort()).toEqual(
      [form.responses[0].id, form.responses[1].id].sort(),
    );
    const { data: stays } = await admin
      .from("responses")
      .select("id, form_version_id")
      .eq("form_id", form.id);
    expect(stays).toEqual([{ id: form.responses[2].id, form_version_id: form.v2 }]);
    // Every archived response points at a version the archive owns.
    const { data: archiveVersions } = await admin
      .from("form_versions")
      .select("id, status, version_number")
      .eq("form_id", archiveId);
    const owned = new Set(archiveVersions!.map((v) => v.id));
    expect(left!.every((r) => owned.has(r.form_version_id))).toBe(true);
    expect(archiveVersions!.every((v) => v.status === "archived")).toBe(true);
    // The form keeps its live version and its draft.
    const { data: kept } = await admin
      .from("form_versions")
      .select("id, status")
      .eq("form_id", form.id)
      .order("status");
    expect(kept!.map((v) => v.status).sort()).toEqual(["draft", "published"]);
    expect(kept!.find((v) => v.status === "published")!.id).toBe(form.v2);
    // The payment went with its response; the archive takes no answers.
    expect(
      (
        await admin
          .from("payments")
          .select("form_id")
          .eq("response_id", form.responses[1].id)
      ).data,
    ).toEqual([{ form_id: archiveId }]);
    expect(
      (
        await admin
          .from("responses")
          .insert({ form_id: archiveId, form_version_id: left![0].form_version_id })
      ).error,
    ).not.toBeNull();
    // No custom domain in the agency's own workspace: the Haikuform link.
    expect(data).toMatchObject({
      redirect_to: `https://app.haikuform.test/f/${form.slug}`,
    });
  });

  it("won't split a running A/B test across workspaces", async () => {
    const form = await liveForm(clients["Kiran Realty"], "Tested");
    const variant = await liveForm(clients["Kiran Realty"], "Tested B");
    await admin.from("experiments").insert({
      workspace_id: clients["Kiran Realty"],
      form_id: form.id,
      variant_form_id: variant.id,
      name: "Headline",
      split: 50,
      status: "running",
      created_by: owner.id,
    });
    expect((await move(variant.id, home, owner.id)).error?.message).toBe("in_experiment");
  });
});
