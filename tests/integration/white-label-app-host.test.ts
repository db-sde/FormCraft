import { execFileSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import {
  addAppHost,
  appBaseUrlFor,
  appHostBrand,
  appHostForAgency,
  appHostRecords,
  removeAppHost,
  verifyAppHost,
} from "@/domains/white-label/app-host";
import { isAgencyPerson, sendAppHostAuthEmail } from "@/domains/white-label/auth-emails";
import type { OutgoingEmail } from "@/domains/notifications/mailer";

/**
 * White-label phase C (P1 spec 3, migration 119) against the real
 * database: an agency adds one client sign-in address, it's served only
 * once verified and while white-label is on, it can't also be a form
 * domain, invitations and sign-in links use it, sign-in emails go only to
 * the agency's people, and members can't read the table.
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
const host = `forms-${runId}.acme.example.com`;

describeLocal("client sign-in on the agency's address (migration 119)", () => {
  let userId = "";
  let ownerEmail = "";
  let member: SupabaseClient<Database>;
  let homeId = "";
  let clientId = "";
  let agencyId = "";
  let hostId = "";
  let txt: string[][] = [];
  const resolver = async () => txt;

  beforeAll(async () => {
    ownerEmail = `wla-${runId}@agency.example.com`;
    const password = `Pw-${crypto.randomUUID()}`;
    const { data, error } = await admin.auth.admin.createUser({
      email: ownerEmail,
      password,
      email_confirm: true,
    });
    if (error) throw error;
    userId = data.user!.id;
    member = createClient<Database>(url, anonKey, { auth: { persistSession: false } });
    await member.auth.signInWithPassword({ email: ownerEmail, password });
    const { data: ws, error: wsError } = await member.rpc("create_workspace_with_owner", {
      workspace_name: "Acme Digital",
      workspace_slug: `wla-${runId}`,
    });
    if (wsError) throw wsError;
    homeId = ws.id;
    const { error: planError } = await admin.rpc("billing_apply_subscription", {
      p_workspace_id: homeId,
      p_provider: "stripe",
      p_subscription_id: `sub_wla_${runId}`,
      p_customer_id: `cus_wla_${runId}`,
      p_plan_id: "agency",
      p_interval: "month",
      p_currency: "usd",
      p_status: "active",
      p_current_period_end: new Date(Date.now() + 20 * 86_400_000).toISOString(),
      p_cancel_at_period_end: false,
      p_extra_slots: 0,
    });
    if (planError) throw planError;
    await admin
      .from("workspaces")
      .update({
        white_label: {
          enabled: true,
          productName: "Acme Forms",
          colours: { primary: "#0F6E6A", primaryText: "#FFFFFF" },
        },
      })
      .eq("id", homeId);
    const { data: row } = await admin
      .from("workspaces")
      .select("agency_id")
      .eq("id", homeId)
      .single();
    agencyId = row!.agency_id!;
    const { data: client, error: clientError } = await admin.rpc("agency_create_client", {
      p_agency_id: agencyId,
      p_actor: userId,
      p_name: "Kiran Realty",
      p_slug: `wla-kr-${runId}`,
    });
    if (clientError) throw clientError;
    clientId = client!;
  });

  afterAll(async () => {
    sql(`delete from public.app_hosts where agency_id = '${agencyId}'`);
    for (const id of [clientId, homeId].filter(Boolean)) {
      sql(`delete from public.workspaces where id = '${id}'`);
    }
    if (homeId) sql(`delete from public.agencies where home_workspace_id = '${homeId}'`);
    if (userId) await admin.auth.admin.deleteUser(userId);
  });

  it("adds one address, pending; it isn't served yet", async () => {
    const added = await addAppHost(admin, agencyId, `https://${host.toUpperCase()}/`);
    hostId = added.id;
    expect(added).toMatchObject({ host, status: "pending" });
    expect(appHostRecords(added).txt.name).toBe(`_haikuform-challenge.${host}`);
    await expect(addAppHost(admin, agencyId, `other-${host}`)).rejects.toThrow(
      /Remove the current/,
    );
    expect(await appHostBrand(admin, agencyId)).toBeNull();
    const { data } = await admin.rpc("resolve_app_host", { p_host: host });
    expect(data ?? []).toEqual([]);
    expect(await appBaseUrlFor(admin, clientId)).toBe(
      process.env.NEXT_PUBLIC_APP_URL ?? "",
    );
  });

  it("verifies with the TXT record, then serves the agency's brand", async () => {
    let checked = await verifyAppHost(admin, hostId, resolver);
    expect(checked.status).toBe("pending");
    expect(checked.lastError).toMatch(/TXT/);
    txt = [[appHostRecords(checked).txt.value]];
    checked = await verifyAppHost(admin, hostId, resolver);
    expect(checked.status).toBe("verified");
    const { data } = await admin.rpc("resolve_app_host", { p_host: host });
    expect(data).toEqual([{ agency_id: agencyId, white_label_on: true }]);
    const brand = await appHostBrand(admin, agencyId);
    expect(brand).toMatchObject({
      agencyName: expect.any(String),
      homeWorkspaceId: homeId,
      host,
      whiteLabel: { productName: "Acme Forms" },
    });
    // Invitations and owner emails for any of the agency's workspaces.
    expect(await appBaseUrlFor(admin, clientId)).toMatch(new RegExp(`^https?://${host}`));
  });

  it("is off while white-label is off", async () => {
    await admin
      .from("workspaces")
      .update({
        white_label: {
          enabled: false,
          productName: "Acme Forms",
          colours: { primary: "#0F6E6A", primaryText: "#FFFFFF" },
        },
      })
      .eq("id", homeId);
    const { data } = await admin.rpc("resolve_app_host", { p_host: host });
    expect(data).toEqual([{ agency_id: agencyId, white_label_on: false }]);
    expect(await appHostBrand(admin, agencyId)).toBeNull();
    await admin
      .from("workspaces")
      .update({
        white_label: {
          enabled: true,
          productName: "Acme Forms",
          colours: { primary: "#0F6E6A", primaryText: "#FFFFFF" },
        },
      })
      .eq("id", homeId);
  });

  it("can't also be a form domain, either way round", async () => {
    const { error } = await admin.from("custom_domains").insert({
      workspace_id: clientId,
      hostname: host,
      verification_token: "a".repeat(32),
    });
    expect(error?.code).toBe("23505");
    const formHost = `leads-${runId}.kiran.example.com`;
    const { error: domainError } = await admin.from("custom_domains").insert({
      workspace_id: clientId,
      hostname: formHost,
      verification_token: "b".repeat(32),
    });
    expect(domainError).toBeNull();
    await expect(addAppHost(admin, crypto.randomUUID(), formHost)).rejects.toThrow(
      /already in use/,
    );
    sql(`delete from public.custom_domains where hostname = '${formHost}'`);
  });

  it("emails sign-in links only to the agency's people, linking to its address", async () => {
    const brand = (await appHostBrand(admin, agencyId))!;
    expect(await isAgencyPerson(admin, agencyId, ownerEmail.toUpperCase())).toBe(true);
    expect(await isAgencyPerson(admin, agencyId, `nobody-${runId}@example.com`)).toBe(
      false,
    );
    const sent: OutgoingEmail[] = [];
    const send = async (email: OutgoingEmail) => {
      sent.push(email);
      return { ok: true as const };
    };
    expect(
      await sendAppHostAuthEmail(
        admin,
        brand,
        { kind: "magiclink", email: `nobody-${runId}@example.com`, next: "/dashboard" },
        send,
      ),
    ).toEqual({ sent: false });
    expect(sent).toHaveLength(0);
    const result = await sendAppHostAuthEmail(
      admin,
      brand,
      { kind: "magiclink", email: ownerEmail, next: "/dashboard" },
      send,
    );
    expect(result.sent).toBe(true);
    expect(sent[0]!.subject).toBe("Sign in to Acme Forms");
    expect(sent[0]!.from).toMatch(/^Acme Forms </);
    expect(sent[0]!.html).not.toMatch(/Haikuform/);
    expect(sent[0]!.text).toMatch(
      new RegExp(
        `https?://${host}(:\\d+)?/auth/confirm\\?token_hash=[^&]+&type=magiclink`,
      ),
    );
  });

  it("members can't read the table; removing it stops serving", async () => {
    const { data } = await member.from("app_hosts").select("id");
    expect(data ?? []).toEqual([]);
    await removeAppHost(admin, hostId);
    expect(await appHostForAgency(admin, agencyId)).toBeNull();
    const { data: after } = await admin.rpc("resolve_app_host", { p_host: host });
    expect(after ?? []).toEqual([]);
  });
});
