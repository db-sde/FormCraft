import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SMTPServer } from "smtp-server";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { OutgoingEmail, Send } from "@/domains/notifications/mailer";
import { routedSender, runSmtpQueue } from "@/domains/smtp/queue";
import { resolveServer } from "@/domains/smtp/connect";
import { checkDns } from "@/domains/smtp/dns";
import {
  resendHeld,
  smtpOverview,
  testAndSave,
  turnOffSmtp,
} from "@/domains/smtp/manage";

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({
  after: () => {
    throw new Error("outside a request");
  },
}));

/**
 * Custom SMTP (P3 spec 39) against the real database (migration 151) and
 * a real SMTP server on this machine, with its own certificate
 * authority: Test and save, the wrong password, a private address, the
 * queue, fallback and holding, alerts, the hourly limit and DNS checks.
 */
const admin: SupabaseClient<Database> = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
const runId = crypto.randomUUID().slice(0, 8);
const HOST = "smtp.lotusfibre.test";
const PASSWORD = `app-pass-${runId}`;
const FROM = "support@lotusfibre.test";
let ownerId: string;
let ownerEmail: string;
let workspaceId: string;
let dir: string;
let ca: string;
let server: SMTPServer;
let port: number;
let serverMode: "ok" | "down" | "busy" = "ok";
const received: { from: string; to: string[]; raw: string }[] = [];

/** Haikuform's own email, faked. */
const provider: OutgoingEmail[] = [];
const send: Send = async (email) => {
  provider.push(email);
  return { ok: true, id: `p-${provider.length}` };
};

const deps = () => ({
  lookup: async (h: string) =>
    h === HOST
      ? [{ address: "127.0.0.1", family: 4 }]
      : [{ address: "10.0.0.5", family: 4 }],
  allowLoopback: true,
  testPort: port,
  tls: { ca },
});

function certificates() {
  dir = mkdtempSync(join(tmpdir(), "smtp-test-"));
  const run = (args: string[]) =>
    execFileSync("openssl", args, { cwd: dir, stdio: "ignore" });
  run([
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-keyout",
    "ca.key",
    "-out",
    "ca.crt",
    "-days",
    "2",
    "-subj",
    "/CN=Test CA",
  ]);
  run([
    "req",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-keyout",
    "srv.key",
    "-out",
    "srv.csr",
    "-subj",
    `/CN=${HOST}`,
  ]);
  writeFileSync(join(dir, "ext.cnf"), `subjectAltName=DNS:${HOST}\n`);
  run([
    "x509",
    "-req",
    "-in",
    "srv.csr",
    "-CA",
    "ca.crt",
    "-CAkey",
    "ca.key",
    "-CAcreateserial",
    "-out",
    "srv.crt",
    "-days",
    "2",
    "-extfile",
    "ext.cnf",
  ]);
  ca = readFileSync(join(dir, "ca.crt"), "utf8");
  return {
    key: readFileSync(join(dir, "srv.key")),
    cert: readFileSync(join(dir, "srv.crt")),
  };
}

const settings = (extra: Record<string, unknown> = {}) => ({
  host: HOST,
  port: 587,
  username: FROM,
  password: PASSWORD,
  fromName: "Lotus Fibre",
  fromAddress: FROM,
  replyTo: "care@lotusfibre.test",
  dkimSelector: "",
  hourlyLimit: 200,
  fallback: "haikuform",
  ...extra,
});

const ctx = () => ({ workspaceId, userId: ownerId, to: ownerEmail, entitled: true });

async function queue(
  label: string,
  extra: Partial<OutgoingEmail> = {},
  alwaysDeliver = false,
) {
  const routed = routedSender(admin, send)!;
  const result = await routed({
    to: [`meera-${runId}@outlook.test`],
    subject: `Thanks for applying ${label}`,
    html: "<p>Thanks</p>",
    text: "Thanks",
    idempotencyKey: `test-${label}-${runId}`,
    smtp: { workspaceId, label, alwaysDeliver },
    ...extra,
  });
  expect(result.ok).toBe(true);
  return result.ok ? result.id : undefined;
}

async function rows() {
  const { data } = await admin
    .from("outgoing_emails")
    .select("label, status, via, attempts")
    .eq("workspace_id", workspaceId)
    .order("created_at");
  return data ?? [];
}

beforeAll(async () => {
  const { key, cert } = certificates();
  server = new SMTPServer({
    key,
    cert,
    authMethods: ["PLAIN", "LOGIN"],
    disabledCommands: [],
    logger: false,
    onAuth(auth, _session, cb) {
      if (serverMode === "down" || auth.password !== PASSWORD) {
        return cb(
          Object.assign(new Error("5.7.8 Authentication failed"), { responseCode: 535 }),
        );
      }
      cb(null, { user: auth.username });
    },
    onMailFrom(address, _session, cb) {
      if (address.address !== FROM) {
        return cb(
          Object.assign(new Error("5.7.1 Sender address rejected"), {
            responseCode: 553,
          }),
        );
      }
      cb();
    },
    onRcptTo(address, _session, cb) {
      if (serverMode === "busy") {
        return cb(
          Object.assign(new Error("4.7.0 Try again later"), { responseCode: 451 }),
        );
      }
      if (address.address.startsWith("nobody")) {
        return cb(
          Object.assign(new Error("5.1.1 Mailbox not found"), { responseCode: 550 }),
        );
      }
      cb();
    },
    onData(stream, session, cb) {
      let raw = "";
      stream.on("data", (c: Buffer) => (raw += c.toString()));
      stream.on("end", () => {
        received.push({
          from: (session.envelope.mailFrom as { address: string }).address,
          to: session.envelope.rcptTo.map((r) => r.address),
          raw,
        });
        cb();
      });
    },
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = (server.server.address() as { port: number }).port;

  ownerEmail = `smtp-owner-${runId}@example.com`;
  const { data, error } = await admin.auth.admin.createUser({
    email: ownerEmail,
    password: crypto.randomUUID(),
    email_confirm: true,
  });
  if (error) throw error;
  ownerId = data.user.id;
  const { data: ws } = await admin
    .from("workspaces")
    .insert({
      name: "Lotus Fibre",
      slug: `lotus-${runId}`,
      owner_id: ownerId,
      plan_id: "pro",
    })
    .select("id")
    .single();
  workspaceId = ws!.id;
  await admin
    .from("workspace_members")
    .upsert([
      { workspace_id: workspaceId, user_id: ownerId, role: "owner", permissions: {} },
    ]);
}, 60_000);

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  await admin.from("workspaces").delete().eq("id", workspaceId);
  await admin.auth.admin.deleteUser(ownerId);
  rmSync(dir, { recursive: true, force: true });
});

describe("custom SMTP", () => {
  it("refuses a wrong password with the 535 message and saves nothing", async () => {
    const result = await testAndSave(
      admin,
      ctx(),
      settings({ password: "wrong" }),
      deps(),
    );
    expect(result).toMatchObject({ ok: false });
    expect(result.message).toBe(
      `${HOST} refused the username or password (535). For Google Workspace and Zoho with two-step sign-in, use an app password.`,
    );
    expect(result.reply).toContain("Authentication failed");
    const { data } = await admin
      .from("smtp_settings")
      .select("workspace_id")
      .eq("workspace_id", workspaceId);
    expect(data).toEqual([]);
  });

  it("refuses a host that points to a private address before connecting", async () => {
    expect(await resolveServer("mail.intranet.test", deps())).toEqual({
      ok: false,
      message: "This host points to a private address, which we can't connect to.",
    });
    // Loopback too, outside tests.
    expect(await resolveServer(HOST, { lookup: deps().lookup })).toMatchObject({
      ok: false,
    });
    expect(await resolveServer("10.0.0.5")).toEqual({
      ok: false,
      message: "Use the server's host name, not an IP address.",
    });
    const result = await testAndSave(
      admin,
      ctx(),
      settings({ host: "mail.intranet.test" }),
      deps(),
    );
    expect(result.message).toBe(
      "This host points to a private address, which we can't connect to.",
    );
  });

  it("checks the certificate, and says when the server can't be reached", async () => {
    const other = "mail.other.test";
    const lookup = async () => [{ address: "127.0.0.1", family: 4 }];
    const bad = await testAndSave(admin, ctx(), settings({ host: other }), {
      ...deps(),
      lookup,
    });
    expect(bad.message).toBe(`The certificate for ${other} isn't valid.`);
    const closed = await testAndSave(admin, ctx(), settings(), {
      ...deps(),
      testPort: 1,
    });
    expect(closed.message).toBe(
      `Couldn't reach ${HOST} on port 587 within 10 seconds. Check the host and port.`,
    );
  });

  it("won't send as an address the account doesn't own", async () => {
    const result = await testAndSave(
      admin,
      ctx(),
      settings({ fromAddress: "ceo@lotusfibre.test" }),
      deps(),
    );
    expect(result.message).toBe(
      `${HOST} won't let this username send as ceo@lotusfibre.test (553). Use the address the account owns.`,
    );
  });

  it("Test and save sends a test, saves, and never gives the password back", async () => {
    received.length = 0;
    const result = await testAndSave(admin, ctx(), settings(), deps());
    expect(result).toMatchObject({ ok: true });
    expect(result.message).toMatch(
      new RegExp(
        `^Test email sent\\. ${HOST.replace(/\./g, "\\.")} replied: 250 .*\\. Check the inbox of ${ownerEmail}\\.$`,
      ),
    );
    expect(received).toHaveLength(1);
    expect(received[0].to).toEqual([ownerEmail]);
    const overview = await smtpOverview(admin, workspaceId);
    expect(overview.settings).toMatchObject({
      enabled: true,
      host: HOST,
      passwordSaved: true,
    });
    expect(JSON.stringify(overview)).not.toContain(PASSWORD);
    const { data: row } = await admin
      .from("smtp_settings")
      .select("*")
      .eq("workspace_id", workspaceId)
      .single();
    expect(JSON.stringify(row)).not.toContain(PASSWORD);
    // Saving again without a new password keeps the saved one.
    const again = await testAndSave(
      admin,
      ctx(),
      settings({ password: null, hourlyLimit: 300 }),
      deps(),
    );
    expect(again).toMatchObject({ ok: true, changed: ["limit to 300 an hour"] });
  });

  it("queues a confirmation for the owner's server and sends it with via = smtp", async () => {
    received.length = 0;
    const id = await queue("Confirmation to meera");
    expect(id).toMatch(/^queued:/);
    // The same key twice queues once.
    await queue("Confirmation to meera");
    expect(await rows()).toHaveLength(1);
    const result = await runSmtpQueue(admin, { ...deps(), send });
    expect(result.sent).toBe(1);
    expect(await rows()).toEqual([
      { label: "Confirmation to meera", status: "sent", via: "smtp", attempts: 1 },
    ]);
    expect(received[0].from).toBe(FROM);
    expect(received[0].raw).toContain("Reply-To: care@lotusfibre.test");
    expect(received[0].raw).toContain("From: Lotus Fibre <support@lotusfibre.test>");
    const { data: events } = await admin
      .from("smtp_events")
      .select("kind, label, reply")
      .eq("workspace_id", workspaceId)
      .eq("kind", "sent");
    expect(events?.[0]).toMatchObject({ label: "Confirmation to meera" });
    expect(events?.[0].reply).toMatch(/^250 /);
  });

  it("a mailbox that doesn't exist fails that email only", async () => {
    await queue("Bounce", { to: [`nobody-${runId}@outlook.test`] });
    await runSmtpQueue(admin, { ...deps(), send });
    const bounce = (await rows()).find((r) => r.label === "Bounce");
    expect(bounce).toMatchObject({ status: "failed", via: "smtp" });
    expect((await smtpOverview(admin, workspaceId)).state).toBe("working");
  });

  it("a busy server is retried later", async () => {
    serverMode = "busy";
    await queue("Busy");
    const result = await runSmtpQueue(admin, { ...deps(), send });
    expect(result.retrying).toBe(1);
    expect((await rows()).find((r) => r.label === "Busy")).toMatchObject({
      status: "queued",
      attempts: 1,
    });
    serverMode = "ok";
    await admin
      .from("outgoing_emails")
      .update({ next_attempt_at: new Date(Date.now() - 60_000).toISOString() })
      .eq("workspace_id", workspaceId)
      .eq("label", "Busy");
    await runSmtpQueue(admin, { ...deps(), send });
    expect((await rows()).find((r) => r.label === "Busy")).toMatchObject({
      status: "sent",
    });
  });

  it("a stopped server falls back to Haikuform, alerts once, and says when it works again", async () => {
    serverMode = "down";
    provider.length = 0;
    await queue("Down 1");
    await queue("Down 2");
    await runSmtpQueue(admin, { ...deps(), send });
    const after = await rows();
    expect(after.find((r) => r.label === "Down 1")).toMatchObject({
      status: "sent",
      via: "fallback",
    });
    expect(after.find((r) => r.label === "Down 2")).toMatchObject({
      status: "sent",
      via: "fallback",
    });
    const overview = await smtpOverview(admin, workspaceId);
    expect(overview.state).toBe("failing");
    const fallbacks = provider.filter((m) => m.subject.startsWith("Thanks for applying"));
    expect(fallbacks).toHaveLength(2);
    // Haikuform's email, with the owner's From name and reply-to.
    expect(fallbacks[0]).toMatchObject({
      fromName: "Lotus Fibre",
      replyTo: "care@lotusfibre.test",
    });
    const alerts = provider.filter(
      (m) => m.subject === "Your mail server isn't sending: Lotus Fibre",
    );
    expect(alerts).toHaveLength(1);
    expect(alerts[0].to).toEqual([ownerEmail]);
    expect(alerts[0].text).toContain("Emails affected: 2");
    expect(alerts[0].text).toContain("2 sent through our email instead");

    // Within 15 minutes the server isn't tried; no second alert.
    await queue("Down 3");
    await runSmtpQueue(admin, { ...deps(), send });
    expect(
      provider.filter((m) => m.subject.startsWith("Your mail server isn't")),
    ).toHaveLength(1);

    // Fixed, and 15 minutes later: Working again, and one email says so.
    serverMode = "ok";
    await admin
      .from("smtp_settings")
      .update({ last_try_at: new Date(Date.now() - 16 * 60_000).toISOString() })
      .eq("workspace_id", workspaceId);
    await queue("Back");
    await runSmtpQueue(admin, { ...deps(), send });
    expect((await rows()).find((r) => r.label === "Back")).toMatchObject({
      status: "sent",
      via: "smtp",
    });
    expect((await smtpOverview(admin, workspaceId)).state).toBe("working");
    expect(
      provider.filter(
        (m) => m.subject === "Your mail server is sending again: Lotus Fibre",
      ),
    ).toHaveLength(1);
  });

  it("with Don't send, failed emails are held, but a portal code still arrives", async () => {
    await testAndSave(
      admin,
      ctx(),
      settings({ password: null, fallback: "hold" }),
      deps(),
    );
    serverMode = "down";
    provider.length = 0;
    await queue("Held one");
    await queue("Portal sign-in code", {}, true);
    const result = await runSmtpQueue(admin, { ...deps(), send });
    expect(result.held).toBe(1);
    const now = await rows();
    expect(now.find((r) => r.label === "Held one")).toMatchObject({ status: "held" });
    expect(now.find((r) => r.label === "Portal sign-in code")).toMatchObject({
      status: "sent",
      via: "fallback",
    });
    expect(provider.some((m) => m.subject.startsWith("Thanks for applying"))).toBe(true);

    // Fixed: resend the held one.
    serverMode = "ok";
    await admin
      .from("smtp_settings")
      .update({ last_try_at: new Date(Date.now() - 16 * 60_000).toISOString() })
      .eq("workspace_id", workspaceId);
    expect(await resendHeld(admin, workspaceId, null)).toBe(1);
    await runSmtpQueue(admin, { ...deps(), send });
    expect((await rows()).find((r) => r.label === "Held one")).toMatchObject({
      status: "sent",
      via: "smtp",
    });
  });

  it("waits at the hourly limit", async () => {
    await admin
      .from("smtp_settings")
      .update({ hourly_limit: 10 })
      .eq("workspace_id", workspaceId);
    await admin.from("smtp_hourly").upsert({
      workspace_id: workspaceId,
      hour: new Date(new Date().setUTCMinutes(0, 0, 0)).toISOString(),
      sent: 10,
    });
    await queue("Over the limit");
    const result = await runSmtpQueue(admin, { ...deps(), send });
    expect(result.waiting).toBe(1);
    expect((await rows()).find((r) => r.label === "Over the limit")).toMatchObject({
      status: "queued",
    });
  });

  it("turning it off sends everything through Haikuform at once", async () => {
    provider.length = 0;
    expect(await turnOffSmtp(admin, workspaceId, ownerId)).toBe(true);
    await runSmtpQueue(admin, { ...deps(), send });
    expect((await rows()).find((r) => r.label === "Over the limit")).toMatchObject({
      status: "sent",
      via: "provider",
    });
    // New emails don't queue at all.
    const routed = routedSender(admin, send)!;
    await routed({
      to: ["x@example.com"],
      subject: "Straight",
      html: "",
      text: "",
      smtp: { workspaceId, label: "Straight" },
    });
    expect(provider.some((m) => m.subject === "Straight")).toBe(true);
    const { count } = await admin
      .from("smtp_retired_secrets")
      .select("secret_id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId);
    expect(count).toBe(1);
    // Turned on again within the 7 days: the saved password still works.
    const again = await testAndSave(admin, ctx(), settings({ password: null }), deps());
    expect(again).toMatchObject({ ok: true });
    expect((await smtpOverview(admin, workspaceId)).settings.passwordSaved).toBe(true);
  });

  it("deleting the settings deletes the password from Vault", async () => {
    const { data } = await admin.rpc("smtp_password", { p_workspace_id: workspaceId });
    expect(data).toBe(PASSWORD);
    await admin.from("smtp_settings").delete().eq("workspace_id", workspaceId);
    const { data: gone } = await admin.rpc("smtp_password", {
      p_workspace_id: workspaceId,
    });
    expect(gone).toBeNull();
  });
});

describe("DNS checks", () => {
  const zone: Record<string, string[][]> = {
    "lotusfibre.test": [["v=spf1 include:zoho.test ~all"]],
    "zoho.test": [["v=spf1 ip4:1.2.3.4 include:spf2.zoho.test -all"]],
    "spf2.zoho.test": [["v=spf1 ip4:5.6.7.8 -all"]],
    "zmail._domainkey.lotusfibre.test": [["v=DKIM1; k=rsa; p=MIGf"]],
    "many.test": [
      [
        `v=spf1 ${Array.from({ length: 11 }, (_, i) => `include:i${i}.test`).join(" ")} -all`,
      ],
    ],
  };
  const resolver = async (name: string) => {
    if (zone[name]) return zone[name];
    throw Object.assign(new Error("not found"), { code: "ENOTFOUND" });
  };

  it("SPF found, DMARC missing, DKIM can't tell without a selector", async () => {
    const dns = await checkDns("lotusfibre.test", null, resolver);
    expect(dns.spf).toMatchObject({
      state: "found",
      value: "v=spf1 include:zoho.test ~all",
      advice: null,
    });
    expect(dns.dmarc).toMatchObject({
      state: "missing",
      advice:
        "Add a DMARC record. Start with v=DMARC1; p=none; rua=mailto:dmarc@lotusfibre.test",
    });
    expect(dns.dkim).toMatchObject({
      state: "unknown",
      advice: "Tell us your DKIM selector to check it.",
    });
    expect((await checkDns("lotusfibre.test", "zmail", resolver)).dkim.state).toBe(
      "found",
    );
  });

  it("warns about too many SPF lookups, and can't tell when DNS doesn't answer", async () => {
    expect((await checkDns("many.test", null, resolver)).spf.advice).toBe(
      "Your SPF record has too many lookups and may fail.",
    );
    const dns = await checkDns("x.test", null, async () => {
      throw Object.assign(new Error("timeout"), { code: "ETIMEOUT" });
    });
    expect(dns.spf.state).toBe("unknown");
    expect(dns.dmarc.state).toBe("unknown");
  });
});
