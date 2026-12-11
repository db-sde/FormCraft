import { execFileSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { effectiveWhiteLabel } from "@/domains/white-label";

/**
 * Migration 117 (P1 spec 3) against the real database: a workspace's
 * white-label settings are written only by the server, never by a
 * member through the API (even the owner, even when creating a
 * workspace), and they count only on a plan that includes white-label.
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
const settings = {
  enabled: true,
  productName: "Acme Forms",
  colours: { primary: "#0F6E6A", primaryText: "#FFFFFF" },
};

describeLocal("white-label settings (migration 117)", () => {
  let userId = "";
  let member: SupabaseClient<Database>;
  let workspaceId = "";

  beforeAll(async () => {
    const email = `wl-${runId}@agency.example.com`;
    const password = `Pw-${crypto.randomUUID()}`;
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    if (error) throw error;
    userId = data.user!.id;
    member = createClient<Database>(url, anonKey, { auth: { persistSession: false } });
    await member.auth.signInWithPassword({ email, password });
    const { data: ws, error: wsError } = await member.rpc("create_workspace_with_owner", {
      workspace_name: "White-label test",
      workspace_slug: `wl-${runId}`,
    });
    if (wsError) throw wsError;
    workspaceId = ws.id;
  });

  afterAll(async () => {
    if (workspaceId) {
      sql(`delete from public.workspaces where id = '${workspaceId}'`);
      sql(`delete from public.agencies where home_workspace_id = '${workspaceId}'`);
    }
    if (userId) await admin.auth.admin.deleteUser(userId);
  });

  it("ignores an owner's own write to the settings", async () => {
    await member
      .from("workspaces")
      .update({ white_label: settings, name: "Renamed" })
      .eq("id", workspaceId);
    const { data } = await admin
      .from("workspaces")
      .select("name, white_label")
      .eq("id", workspaceId)
      .single();
    // The rest of the update still applies; the settings don't.
    expect(data?.name).toBe("Renamed");
    expect(data?.white_label).toBeNull();
  });

  it("ignores settings in a new workspace made through the API", async () => {
    const { data } = await member
      .from("workspaces")
      .insert({
        name: "Sneaky",
        slug: `wl-sneaky-${runId}`,
        owner_id: userId,
        white_label: settings,
      })
      .select("id")
      .maybeSingle();
    if (data) {
      const { data: row } = await admin
        .from("workspaces")
        .select("white_label")
        .eq("id", data.id)
        .single();
      expect(row?.white_label).toBeNull();
      sql(`delete from public.workspaces where id = '${data.id}'`);
    }
  });

  it("takes the server's write, but only an object", async () => {
    const { error } = await admin
      .from("workspaces")
      .update({ white_label: settings })
      .eq("id", workspaceId);
    expect(error).toBeNull();
    const { error: notObject } = await admin
      .from("workspaces")
      .update({ white_label: "on" })
      .eq("id", workspaceId);
    expect(notObject).not.toBeNull();
  });

  it("counts only on a plan that includes white-label", async () => {
    // Free plan: stored, but not in effect.
    expect(await effectiveWhiteLabel(admin, workspaceId)).toBeNull();
    const { error } = await admin.rpc("billing_apply_subscription", {
      p_workspace_id: workspaceId,
      p_provider: "stripe",
      p_subscription_id: `sub_wl_${runId}`,
      p_customer_id: `cus_wl_${runId}`,
      p_plan_id: "agency",
      p_interval: "month",
      p_currency: "usd",
      p_status: "active",
      p_current_period_end: new Date(Date.now() + 20 * 86_400_000).toISOString(),
      p_cancel_at_period_end: false,
      p_extra_slots: 0,
    });
    expect(error).toBeNull();
    expect((await effectiveWhiteLabel(admin, workspaceId))?.productName).toBe(
      "Acme Forms",
    );
    // Switched off: Haikuform's branding is back.
    await admin
      .from("workspaces")
      .update({ white_label: { ...settings, enabled: false } })
      .eq("id", workspaceId);
    expect(await effectiveWhiteLabel(admin, workspaceId)).toBeNull();
  });
});
