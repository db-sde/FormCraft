import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { resolveEntitlements, minimumPlan } from "@/domains/billing/entitlements";
import { checkDns, type TxtResolver } from "./dns";
import { openTransport, resolveServer, smtpFrom, type ConnectDeps } from "./connect";
import { SmtpInput, domainOf, inputProblem, type DnsChecks } from "./settings";

/**
 * Settings → Email → Sending (P3 spec 39): what the page shows, the test
 * send, "Test and save", turning it off, the DNS checks and resending
 * held emails. Callers check the member's role first.
 */

type Client = SupabaseClient<Database>;

export type SmtpEvent = {
  id: number;
  at: string;
  kind: string;
  label: string | null;
  reply: string | null;
  emailId: string | null;
};

export type SmtpOverview = {
  entitled: boolean;
  lockedPlan: string | null;
  workspaceName: string;
  settings: {
    enabled: boolean;
    host: string;
    port: number;
    username: string;
    passwordSaved: boolean;
    fromName: string;
    fromAddress: string;
    replyTo: string;
    dkimSelector: string;
    hourlyLimit: number;
    fallback: "haikuform" | "hold";
  };
  saved: boolean;
  state: "working" | "failing";
  failingSince: string | null;
  lastError: string | null;
  lastTestedAt: string | null;
  lastTestedBy: string | null;
  dns: DnsChecks | null;
  dnsCheckedAt: string | null;
  events: SmtpEvent[];
  held: number;
};

export async function smtpOverview(
  admin: Client,
  workspaceId: string,
): Promise<SmtpOverview> {
  const [{ data: ws }, { data: row }, { data: events }, { count: held }] =
    await Promise.all([
      admin
        .from("workspaces")
        .select(
          "name, entitlement_overrides, plans!workspaces_plan_id_fkey(entitlements)",
        )
        .eq("id", workspaceId)
        .single(),
      admin
        .from("smtp_settings")
        .select("*")
        .eq("workspace_id", workspaceId)
        .maybeSingle(),
      admin
        .from("smtp_events")
        .select("id, at, kind, label, reply, email_id")
        .eq("workspace_id", workspaceId)
        .order("at", { ascending: false })
        .limit(50),
      admin
        .from("outgoing_emails")
        .select("id", { count: "exact", head: true })
        .eq("workspace_id", workspaceId)
        .eq("status", "held"),
    ]);
  const entitlements = resolveEntitlements(
    (ws?.plans as unknown as { entitlements: unknown } | null)?.entitlements,
    ws?.entitlement_overrides as never,
  );
  let testedBy: string | null = null;
  if (row?.last_tested_by) {
    const { data: p } = await admin
      .from("profiles")
      .select("full_name, email")
      .eq("id", row.last_tested_by)
      .maybeSingle();
    testedBy = p?.full_name || p?.email || null;
  }
  return {
    entitled: entitlements.custom_smtp,
    lockedPlan: entitlements.custom_smtp ? null : minimumPlan("custom_smtp"),
    workspaceName: ws?.name ?? "",
    settings: {
      enabled: row?.enabled ?? false,
      host: row?.host ?? "",
      port: row?.port ?? 587,
      username: row?.username ?? "",
      passwordSaved: Boolean(row?.password_secret_id),
      fromName: row?.from_name ?? ws?.name ?? "",
      fromAddress: row?.from_address ?? "",
      replyTo: row?.reply_to ?? "",
      dkimSelector: row?.dkim_selector ?? "",
      hourlyLimit: row?.hourly_limit ?? 200,
      fallback: (row?.fallback as "haikuform" | "hold") ?? "haikuform",
    },
    saved: Boolean(row),
    state: (row?.state as "working" | "failing") ?? "working",
    failingSince: row?.failing_since ?? null,
    lastError: row?.last_error ?? null,
    lastTestedAt: row?.last_tested_at ?? null,
    lastTestedBy: testedBy,
    dns: (row?.dns_checks as unknown as DnsChecks | null) ?? null,
    dnsCheckedAt: row?.dns_checked_at ?? null,
    events: (events ?? []).map((e) => ({
      id: e.id,
      at: e.at,
      kind: e.kind,
      label: e.label,
      reply: e.reply,
      emailId: e.email_id,
    })),
    held: held ?? 0,
  };
}

export type TestResult =
  | { ok: true; message: string; reply: string | null }
  | { ok: false; message: string; reply: string | null };

export type SmtpDeps = ConnectDeps & { resolver?: TxtResolver };

/** Sends one test email through the server with these values. */
export async function sendTestEmail(
  input: SmtpInput,
  password: string,
  to: string,
  workspaceName: string,
  deps: SmtpDeps = {},
): Promise<TestResult> {
  const resolved = await resolveServer(input.host, deps);
  if (!resolved.ok) return { ok: false, message: resolved.message, reply: null };
  const transport = openTransport(
    {
      host: input.host,
      port: input.port,
      username: input.username,
      fromName: input.fromName,
      fromAddress: input.fromAddress,
      replyTo: input.replyTo || null,
    },
    password,
    resolved.address,
    deps,
  );
  try {
    const name = input.fromName || workspaceName;
    const outcome = await transport.send(
      {
        to: [to],
        subject: `Test email from ${name}`,
        text: `This test came through ${input.host}. Your forms' emails can now go through your own mail server.`,
        html: `<p>This test came through <strong>${escape(input.host)}</strong>. Your forms' emails can now go through your own mail server.</p>`,
      },
      smtpFrom(name, input.fromAddress),
      input.replyTo || null,
    );
    if (outcome.ok) {
      return {
        ok: true,
        message: `Test email sent. ${input.host} replied: ${outcome.reply ?? "OK"}. Check the inbox of ${to}.`,
        reply: outcome.reply,
      };
    }
    return { ok: false, message: outcome.message, reply: outcome.reply };
  } finally {
    transport.close();
  }
}

function escape(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export type SaveResult =
  | {
      ok: true;
      message: string;
      reply: string | null;
      changed: string[];
      dns: DnsChecks | null;
    }
  | { ok: false; message: string; reply: string | null };

/**
 * "Test and save": parses, sends a test with the values on screen (the
 * saved password unless a new one is typed), and only then saves the
 * settings and password together. Nothing changes when the test fails.
 */
export async function testAndSave(
  admin: Client,
  ctx: {
    workspaceId: string;
    userId: string;
    to: string;
    entitled: boolean;
    /** "Send a test email": test only, save nothing. */
    testOnly?: boolean;
  },
  raw: unknown,
  deps: SmtpDeps = {},
): Promise<SaveResult> {
  if (!ctx.entitled) {
    return {
      ok: false,
      message: "Your own SMTP server is available on Pro and up.",
      reply: null,
    };
  }
  const parsed = SmtpInput.safeParse(raw);
  if (!parsed.success)
    return { ok: false, message: inputProblem(parsed.error), reply: null };
  const input = parsed.data;
  const { data: before } = await admin
    .from("smtp_settings")
    .select("*")
    .eq("workspace_id", ctx.workspaceId)
    .maybeSingle();
  let password = input.password;
  if (!password) {
    const { data } = await admin.rpc("smtp_password", {
      p_workspace_id: ctx.workspaceId,
    });
    password = (data as unknown as string | null) ?? null;
  }
  if (!password) return { ok: false, message: "Enter the password.", reply: null };
  const { data: ws } = await admin
    .from("workspaces")
    .select("name")
    .eq("id", ctx.workspaceId)
    .single();
  const test = await sendTestEmail(input, password, ctx.to, ws?.name ?? "", deps);
  await admin.from("smtp_events").insert({
    workspace_id: ctx.workspaceId,
    kind: "test",
    label: test.ok ? "Test email" : "Test email failed",
    reply: test.reply ?? (test.ok ? null : test.message.slice(0, 300)),
  });
  if (!test.ok) return test;
  if (ctx.testOnly) {
    return { ok: true, message: test.message, reply: test.reply, changed: [], dns: null };
  }

  const { error } = await admin.rpc("smtp_save_settings", {
    p_workspace_id: ctx.workspaceId,
    p_settings: {
      host: input.host,
      port: input.port,
      username: input.username,
      fromName: input.fromName ?? "",
      fromAddress: input.fromAddress,
      replyTo: input.replyTo ?? "",
      dkimSelector: input.dkimSelector ?? "",
      hourlyLimit: input.hourlyLimit,
      fallback: input.fallback,
    } as unknown as Json,
    // Only a newly typed password replaces the saved one.
    p_password: input.password || (null as unknown as string),
    p_user_id: ctx.userId,
  });
  if (error) return { ok: false, message: "That didn't save. Try again.", reply: null };

  const changed: string[] = [];
  if (!before?.enabled) changed.push("turned on");
  if (before && before.host !== input.host) changed.push(`host to ${input.host}`);
  if (before && before.port !== input.port) changed.push(`port to ${input.port}`);
  if (before && before.username !== input.username) changed.push("username");
  if (input.password && before) changed.push("password");
  if (before && before.from_address !== input.fromAddress)
    changed.push(`From address to ${input.fromAddress}`);
  if (before && before.fallback !== input.fallback) changed.push("fallback");
  if (before && before.hourly_limit !== input.hourlyLimit)
    changed.push(`limit to ${input.hourlyLimit} an hour`);

  const dns = await refreshDns(
    admin,
    ctx.workspaceId,
    input.fromAddress,
    input.dkimSelector || null,
    deps,
  );
  return { ok: true, message: test.message, reply: test.reply, changed, dns };
}

/** Looks the From domain up again and stores what it found. */
export async function refreshDns(
  admin: Client,
  workspaceId: string,
  fromAddress: string,
  selector: string | null,
  deps: SmtpDeps = {},
): Promise<DnsChecks | null> {
  const domain = domainOf(fromAddress);
  if (!domain) return null;
  const dns = await checkDns(domain, selector, deps.resolver);
  await admin
    .from("smtp_settings")
    .update({
      dns_checks: dns as unknown as Json,
      dns_checked_at: new Date().toISOString(),
    })
    .eq("workspace_id", workspaceId);
  return dns;
}

/**
 * "Due now" for an email the next run should take at once. The run picks
 * what is due by the database's clock, which can be a little behind this
 * server's; a few seconds back means a tiny difference never makes it
 * wait a minute for the run after.
 */
export function dueNow(at: number = Date.now()): string {
  return new Date(at - 5_000).toISOString();
}

/** Back to Haikuform's email at once. */
export async function turnOffSmtp(admin: Client, workspaceId: string, userId: string) {
  const { data } = await admin.rpc("smtp_turn_off", {
    p_workspace_id: workspaceId,
    p_user_id: userId,
  });
  if (data) {
    // Anything still waiting goes through Haikuform on the next run.
    await admin
      .from("outgoing_emails")
      .update({ next_attempt_at: dueNow() })
      .eq("workspace_id", workspaceId)
      .eq("status", "queued");
  }
  return Boolean(data);
}

/** Puts held emails (all, or one) back in the queue. */
export async function resendHeld(
  admin: Client,
  workspaceId: string,
  emailId: string | null,
): Promise<number> {
  let query = admin
    .from("outgoing_emails")
    .update({
      status: "queued",
      attempts: 0,
      next_attempt_at: dueNow(),
      queued_at: new Date().toISOString(),
    })
    .eq("workspace_id", workspaceId)
    .eq("status", "held");
  if (emailId) query = query.eq("id", emailId);
  const { data } = await query.select("id");
  return data?.length ?? 0;
}

/** The daily DNS re-check for servers that are on. */
export async function recheckDns(admin: Client, now: Date, deps: SmtpDeps = {}) {
  const { data } = await admin
    .from("smtp_settings")
    .select("workspace_id, from_address, dkim_selector")
    .eq("enabled", true)
    .or(
      `dns_checked_at.is.null,dns_checked_at.lt.${new Date(now.getTime() - 86_400_000).toISOString()}`,
    )
    .limit(20);
  for (const row of data ?? []) {
    await refreshDns(admin, row.workspace_id, row.from_address, row.dkim_selector, deps);
  }
  return data?.length ?? 0;
}
