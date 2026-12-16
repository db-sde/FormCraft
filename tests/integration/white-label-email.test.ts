import { execFileSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { DomainError } from "@/domains/domains/custom-domains";
import {
  ProviderError,
  SENDING_DOMAINS_OFF,
  addEmailDomain,
  checkDueEmailDomains,
  checkEmailDomain,
  recordDomainEvent,
  removeEmailDomain,
  type DomainProvider,
  type ProviderDomain,
} from "@/domains/white-label/email-domains";
import { reportError } from "@/lib/observability/report";
import { workspaceEmailBrand } from "@/domains/notifications/branding";
import { ownFromAddress, type OutgoingEmail } from "@/domains/notifications/mailer";

vi.mock("@/lib/observability/report", () => ({ reportError: vi.fn() }));

/**
 * White-label phase B (P1 spec 3, migration 118) against the real
 * database, with a stand-in for the email provider: a domain is added
 * pending, emails switch to it once it's verified, one domain belongs to
 * one agency, too many bounces pause it (and email the agency owner),
 * and members can't read the table.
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
const domain = `mail-${runId}.acme.example.com`;
const noDns = async () => [] as string[][];

/** The provider, in memory: a test flips `verified`. */
function fakeProvider() {
  const domains = new Map<string, { name: string; verified: boolean }>();
  const removed: string[] = [];
  const body = (id: string): ProviderDomain => {
    const d = domains.get(id)!;
    const status = d.verified ? "verified" : "pending";
    return {
      id,
      status,
      records: [
        { record: "SPF", name: "send", type: "TXT", value: "v=spf1 ~all", status },
        { record: "DKIM", name: "resend._domainkey", type: "TXT", value: "p=x", status },
      ],
    };
  };
  const provider: DomainProvider = {
    create: async (name) => {
      const id = `dom_${domains.size + 1}`;
      domains.set(id, { name, verified: false });
      return { ...body(id), status: "not_started" };
    },
    verify: async () => undefined,
    get: async (id) => body(id),
    remove: async (id) => {
      removed.push(id);
      domains.delete(id);
    },
  };
  return { provider, domains, removed };
}

describeLocal("emails from the agency's domain (migration 118)", () => {
  let userId = "";
  let ownerEmail = "";
  let member: SupabaseClient<Database>;
  let workspaceId = "";
  let agencyId = "";
  let domainId = "";
  const fake = fakeProvider();

  beforeAll(async () => {
    ownerEmail = `wle-${runId}@agency.example.com`;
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
      workspace_name: "White-label email test",
      workspace_slug: `wle-${runId}`,
    });
    if (wsError) throw wsError;
    workspaceId = ws.id;
    const { error: planError } = await admin.rpc("billing_apply_subscription", {
      p_workspace_id: workspaceId,
      p_provider: "stripe",
      p_subscription_id: `sub_wle_${runId}`,
      p_customer_id: `cus_wle_${runId}`,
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
      .eq("id", workspaceId);
    const { data: row } = await admin
      .from("workspaces")
      .select("agency_id")
      .eq("id", workspaceId)
      .single();
    agencyId = row!.agency_id!;
  });

  afterAll(async () => {
    if (workspaceId) {
      sql(`delete from public.workspaces where id = '${workspaceId}'`);
      sql(`delete from public.agencies where home_workspace_id = '${workspaceId}'`);
    }
    if (userId) await admin.auth.admin.deleteUser(userId);
  });

  it("adds the domain pending; emails keep Haikuform's address, without 'via'", async () => {
    const added = await addEmailDomain(
      admin,
      fake.provider,
      { agencyId, workspaceId: null, domain: domain.toUpperCase() },
      noDns,
    );
    domainId = added.id;
    expect(added).toMatchObject({
      domain,
      fromAddress: `forms@${domain}`,
      status: "pending",
      workspaceId: null,
    });
    expect(added.records.map((r) => r.purpose)).toEqual(["SPF", "DKIM", "DMARC"]);
    const sender = await workspaceEmailBrand(admin, workspaceId);
    expect(sender.whiteLabel).toBe(true);
    expect(sender.from).toBe(`Acme Forms <${ownFromAddress()}>`);
    expect(sender.brand).toMatchObject({ name: "Acme Forms", accent: "#0F6E6A" });
  });

  it("sends from the domain once the provider has verified it", async () => {
    let checked = await checkEmailDomain(admin, fake.provider, domainId, noDns);
    expect(checked.status).toBe("pending");
    expect(checked.lastError).toMatch(/SPF TXT send/);
    [...fake.domains.values()][0]!.verified = true;
    // The scheduled check picks it up once it's due.
    sql(
      `update public.email_domains set next_check_at = now() - interval '1 minute' where id = '${domainId}'`,
    );
    const due = await checkDueEmailDomains(admin, fake.provider, noDns);
    expect(due.verified).toBeGreaterThanOrEqual(1);
    checked = await checkEmailDomain(admin, fake.provider, domainId, noDns);
    expect(checked.status).toBe("verified");
    expect(checked.verifiedAt).toBeTruthy();
    const sender = await workspaceEmailBrand(admin, workspaceId);
    expect(sender.from).toBe(`Acme Forms <forms@${domain}>`);
  });

  it("belongs to one agency only", async () => {
    await expect(
      addEmailDomain(
        admin,
        fake.provider,
        { agencyId: crypto.randomUUID(), workspaceId: null, domain },
        noDns,
      ),
    ).rejects.toThrow(/another account/);
    await expect(
      addEmailDomain(
        admin,
        fake.provider,
        { agencyId, workspaceId: null, domain: `other-${domain}` },
        noDns,
      ),
    ).rejects.toBeInstanceOf(DomainError);
  });

  it("says plainly when the site's key can't add domains, and reports it (QA BUG-55)", async () => {
    const sendOnly: DomainProvider = {
      ...fake.provider,
      create: async () => {
        throw new ProviderError("This API key is restricted to only send emails", 401);
      },
    };
    const agency = crypto.randomUUID();
    await expect(
      addEmailDomain(
        admin,
        sendOnly,
        { agencyId: agency, workspaceId: null, domain: `keyless-${domain}` },
        noDns,
      ),
    ).rejects.toThrow(SENDING_DOMAINS_OFF);
    expect(vi.mocked(reportError)).toHaveBeenCalledWith(
      expect.any(ProviderError),
      expect.objectContaining({ operation: "white_label.email_domain_add" }),
    );
    const { data } = await admin
      .from("email_domains")
      .select("id")
      .eq("domain", `keyless-${domain}`);
    expect(data).toEqual([]);
  });

  it("pauses after more than 5% bounce in a day, and tells the owner", async () => {
    const sent: OutgoingEmail[] = [];
    const send = async (email: OutgoingEmail) => {
      sent.push(email);
      return { ok: true as const };
    };
    const from = `Acme Forms <forms@${domain}>`;
    for (let i = 0; i < 40; i++) await recordDomainEvent(admin, send, from, "delivered");
    await recordDomainEvent(admin, send, from, "bounced");
    await recordDomainEvent(admin, send, from, "bounced");
    await recordDomainEvent(admin, send, from, "complained");
    // 2 of 42: under the minimum of 3 bounces.
    expect(
      sql(`select paused_at is null from public.email_domains where id = '${domainId}'`),
    ).toBe("t");
    const third = await recordDomainEvent(admin, send, from, "bounced");
    expect(third.paused).toBe(true);
    // Only the event that paused it emails the owner.
    expect((await recordDomainEvent(admin, send, from, "bounced")).paused).toBe(false);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toEqual([ownerEmail]);
    expect(sent[0]!.subject).toBe(`Sending from ${domain} is paused`);
    expect(
      sql(
        `select delivered || '/' || bounced || '/' || complained from public.email_domain_days where domain_id = '${domainId}'`,
      ),
    ).toBe("40/4/1");
    // Paused: back to Haikuform's address, with the agency's name.
    expect((await workspaceEmailBrand(admin, workspaceId)).from).toBe(
      `Acme Forms <${ownFromAddress()}>`,
    );
    // Events from Haikuform's own address, or unknown domains, count nowhere.
    expect(
      (await recordDomainEvent(admin, send, "x@unknown.example.org", "bounced")).paused,
    ).toBe(false);
  });

  it("is never readable by members, even the owner", async () => {
    const { data } = await member.from("email_domains").select("id");
    expect(data ?? []).toEqual([]);
    const { error } = await member.rpc("email_domain_event", {
      p_domain: domain,
      p_kind: "bounced",
    });
    expect(error).not.toBeNull();
  });

  it("stops when white-label is off, and is removed at the provider", async () => {
    sql(`update public.email_domains set paused_at = null where id = '${domainId}'`);
    await admin
      .from("workspaces")
      .update({
        white_label: {
          enabled: false,
          productName: "Acme Forms",
          colours: { primary: "#0F6E6A", primaryText: "#FFFFFF" },
        },
      })
      .eq("id", workspaceId);
    const sender = await workspaceEmailBrand(admin, workspaceId);
    expect(sender.from).toBeUndefined();
    expect(sender.whiteLabel).toBeUndefined();
    await removeEmailDomain(admin, fake.provider, domainId);
    expect(fake.removed).toEqual(["dom_1"]);
    expect(
      sql(`select count(*) from public.email_domains where id = '${domainId}'`),
    ).toBe("0");
  });
});
