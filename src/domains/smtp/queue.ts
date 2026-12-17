import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import {
  defaultSender,
  type OutgoingEmail,
  type Send,
} from "@/domains/notifications/mailer";
import { renderEmailHtml } from "@/domains/notifications/email-layout";
import { workspaceEmailBrand } from "@/domains/notifications/branding";
import { resolveEntitlements } from "@/domains/billing/entitlements";
import { adminEmails } from "@/domains/connectors/upkeep";
import { audit } from "@/domains/audit/log";
import {
  openTransport,
  resolveServer,
  smtpFrom,
  type ConnectDeps,
  type Transport,
} from "./connect";
import {
  ALERT_EVERY_MS,
  FAILURES_TO_FAIL,
  MAX_WAIT_MS,
  RETRY_MINUTES,
  RETRY_SERVER_MS,
  cleanReply,
} from "./settings";

/**
 * The outgoing queue for emails that go through a workspace's own mail
 * server (P3 spec 39). Senders mark an email with `smtp` (whose it is,
 * how the log names it); when that workspace's server is on, the email
 * waits in `outgoing_emails` and the every-minute worker sends it. Every
 * other email goes straight to Haikuform's email as before.
 */

type Client = SupabaseClient<Database>;
type QueueRow = Database["public"]["Tables"]["outgoing_emails"]["Row"];

type Payload = {
  to: string[];
  subject: string;
  html: string;
  text: string;
  fromName?: string | null;
  from?: string | null;
  replyTo?: string | null;
  attachments?: { filename: string; content: string }[];
};

/** Attachments over this stay on Haikuform's email (the queue is a table). */
const MAX_QUEUED_ATTACHMENTS = 15 * 1024 * 1024;

function toPayload(email: OutgoingEmail): Payload {
  return {
    to: email.to,
    subject: email.subject,
    html: email.html,
    text: email.text,
    fromName: email.fromName ?? null,
    from: email.from ?? null,
    replyTo: email.replyTo ?? null,
    attachments: email.attachments?.map((a) => ({
      filename: a.filename,
      content: Buffer.from(a.content).toString("base64"),
    })),
  };
}

function fromPayload(p: Payload): OutgoingEmail {
  return {
    to: p.to,
    subject: p.subject,
    html: p.html,
    text: p.text,
    ...(p.fromName ? { fromName: p.fromName } : {}),
    ...(p.from ? { from: p.from } : {}),
    ...(p.replyTo ? { replyTo: p.replyTo } : {}),
    ...(p.attachments?.length
      ? {
          attachments: p.attachments.map((a) => ({
            filename: a.filename,
            content: new Uint8Array(Buffer.from(a.content, "base64")),
          })),
        }
      : {}),
  };
}

/**
 * Haikuform's email, except for emails marked `smtp` whose workspace has
 * its own server on: those wait in the queue. Null when Haikuform's email
 * isn't configured (as `defaultSender`).
 */
export function routedSender(
  admin: Client,
  base: Send | null = defaultSender(),
): Send | null {
  if (!base) return null;
  const enabled = new Map<string, boolean>();
  return async (email) => {
    const meta = email.smtp;
    if (!meta) return base(email);
    let on = enabled.get(meta.workspaceId);
    if (on === undefined) {
      const { data } = await admin
        .from("smtp_settings")
        .select("enabled")
        .eq("workspace_id", meta.workspaceId)
        .maybeSingle();
      on = data?.enabled === true;
      enabled.set(meta.workspaceId, on);
    }
    const size = (email.attachments ?? []).reduce((n, a) => n + a.content.byteLength, 0);
    if (!on || size > MAX_QUEUED_ATTACHMENTS) return base(email);
    const { data, error } = await admin
      .from("outgoing_emails")
      .upsert(
        {
          workspace_id: meta.workspaceId,
          label: meta.label.slice(0, 160),
          idempotency_key: email.idempotencyKey ?? null,
          payload: toPayload(email) as unknown as Json,
          always_deliver: meta.alwaysDeliver === true,
        },
        { onConflict: "workspace_id,idempotency_key", ignoreDuplicates: true },
      )
      .select("id")
      .maybeSingle();
    if (error) return base(email);
    // A sign-in code can't wait for the next minute's run: send this
    // workspace's queue right after the response.
    if (meta.alwaysDeliver) await kick(admin, meta.workspaceId);
    return { ok: true, id: data?.id ? `queued:${data.id}` : "queued" };
  };
}

async function kick(admin: Client, workspaceId: string) {
  try {
    const { after } = await import("next/server");
    after(() =>
      runSmtpQueue(admin, { workspaceId }).then(
        () => undefined,
        () => undefined,
      ),
    );
  } catch {
    // Outside a request (a job, a test): the every-minute run sends it.
  }
}

export type QueueDeps = ConnectDeps & {
  /** Haikuform's own email, for fallback and alerts. */
  send?: Send | null;
  now?: () => Date;
  /** Emails claimed per run. */
  limit?: number;
  /** Only this workspace's emails. */
  workspaceId?: string;
};

export type QueueResult = {
  sent: number;
  fallback: number;
  held: number;
  failed: number;
  retrying: number;
  waiting: number;
};

async function event(
  admin: Client,
  workspaceId: string,
  kind: Database["public"]["Tables"]["smtp_events"]["Insert"]["kind"],
  label: string | null,
  reply: string | null,
  emailId: string | null = null,
) {
  await admin.from("smtp_events").insert({
    workspace_id: workspaceId,
    kind,
    label: label?.slice(0, 160) ?? null,
    reply: reply?.slice(0, 300) ?? null,
    email_id: emailId,
  });
}

async function finish(
  admin: Client,
  row: QueueRow,
  patch: Database["public"]["Tables"]["outgoing_emails"]["Update"],
) {
  await admin
    .from("outgoing_emails")
    .update({ locked_until: null, ...patch })
    .eq("id", row.id);
}

/** The worker: sends what's queued, retries, falls back, alerts. */
export async function runSmtpQueue(
  admin: Client,
  deps: QueueDeps = {},
): Promise<QueueResult> {
  const result: QueueResult = {
    sent: 0,
    fallback: 0,
    held: 0,
    failed: 0,
    retrying: 0,
    waiting: 0,
  };
  const provider = deps.send === undefined ? defaultSender() : deps.send;
  const { data: claimed, error } = await admin.rpc("outgoing_email_claim", {
    p_limit: deps.limit ?? 200,
    ...(deps.workspaceId ? { p_workspace_id: deps.workspaceId } : {}),
  });
  if (error) throw new Error(`outgoing email claim failed: ${error.message}`);
  const byWorkspace = new Map<string, QueueRow[]>();
  for (const row of (claimed ?? []) as QueueRow[]) {
    byWorkspace.set(row.workspace_id, [
      ...(byWorkspace.get(row.workspace_id) ?? []),
      row,
    ]);
  }
  for (const [workspaceId, rows] of byWorkspace) {
    await runWorkspace(admin, workspaceId, rows, provider, deps, result);
  }
  return result;
}

async function runWorkspace(
  admin: Client,
  workspaceId: string,
  rows: QueueRow[],
  provider: Send | null,
  deps: QueueDeps,
  result: QueueResult,
) {
  const now = () => (deps.now ? deps.now() : new Date());
  const [{ data: settings }, { data: ws }] = await Promise.all([
    admin.from("smtp_settings").select("*").eq("workspace_id", workspaceId).maybeSingle(),
    admin
      .from("workspaces")
      .select("name, entitlement_overrides, plans!workspaces_plan_id_fkey(entitlements)")
      .eq("id", workspaceId)
      .maybeSingle(),
  ]);
  const entitled = resolveEntitlements(
    (ws?.plans as unknown as { entitlements: unknown } | null)?.entitlements,
    ws?.entitlement_overrides as never,
  ).custom_smtp;

  /** Haikuform's email, with the owner's From name and reply-to. */
  const viaProvider = async (row: QueueRow, via: "provider" | "fallback") => {
    const email = fromPayload(row.payload as unknown as Payload);
    if (settings) {
      email.fromName = email.fromName ?? settings.from_name ?? undefined;
      email.replyTo = email.replyTo ?? settings.reply_to ?? undefined;
    }
    const outcome = provider
      ? await provider({ ...email, idempotencyKey: `outgoing-${row.id}` })
      : { ok: false as const, error: "Haikuform's email isn't configured." };
    await finish(admin, row, {
      status: outcome.ok ? "sent" : "failed",
      via,
      sent_at: outcome.ok ? now().toISOString() : null,
      last_reply: outcome.ok ? null : cleanReply(outcome.error ?? "Send failed"),
    });
    if (outcome.ok) result.fallback += via === "fallback" ? 1 : 0;
    if (outcome.ok && via === "provider") result.sent += 1;
    if (!outcome.ok) result.failed += 1;
    return outcome.ok;
  };

  // Off, or no longer on the plan: everything through Haikuform at once.
  if (!settings?.enabled || !entitled || !settings.password_secret_id) {
    for (const row of rows) await viaProvider(row, "provider");
    return;
  }

  let state = settings.state;
  let tempFailures = settings.temp_failures;
  let affectedFallback = settings.affected_fallback;
  let affectedHeld = settings.affected_held;
  let lastError = settings.last_error;
  let failingSince = settings.failing_since;
  let lastTry = settings.last_try_at;
  let recovered = false;

  const fallBack = async (row: QueueRow) => {
    if (settings.fallback === "haikuform" || row.always_deliver) {
      const ok = await viaProvider(row, "fallback");
      if (ok && state === "failing") affectedFallback += 1;
      await event(admin, workspaceId, "fallback", row.label, lastError, row.id);
    } else {
      await finish(admin, row, { status: "held", last_reply: lastError });
      if (state === "failing") affectedHeld += 1;
      result.held += 1;
      await event(admin, workspaceId, "held", row.label, lastError, row.id);
    }
  };

  const markFailing = async (message: string, reply: string | null) => {
    if (state !== "failing") {
      state = "failing";
      failingSince = now().toISOString();
      affectedFallback = 0;
      affectedHeld = 0;
      await event(admin, workspaceId, "state_change", "Server marked Failing", reply);
      await audit(admin, {
        workspaceId,
        actorId: null,
        action: "smtp.failing",
        metadata: { host: settings.host, reason: message.slice(0, 200) },
      });
    }
    lastError = message;
    tempFailures = 0;
  };

  const canTry = () =>
    state !== "failing" ||
    !lastTry ||
    now().getTime() - new Date(lastTry).getTime() >= RETRY_SERVER_MS;

  let transport: Transport | null = null;
  let transportError: string | null = null;
  const connect = async (): Promise<Transport | null> => {
    if (transport || transportError) return transport;
    const { data: password } = await admin.rpc("smtp_password", {
      p_workspace_id: workspaceId,
    });
    if (!password) {
      transportError = "The saved password is missing. Enter it again and test.";
      return null;
    }
    const resolved = await resolveServer(settings.host, deps);
    if (!resolved.ok) {
      transportError = resolved.message;
      return null;
    }
    transport = openTransport(
      {
        host: settings.host,
        port: settings.port,
        username: settings.username,
        fromName: settings.from_name,
        fromAddress: settings.from_address,
        replyTo: settings.reply_to,
      },
      password as unknown as string,
      resolved.address,
      deps,
    );
    return transport;
  };

  try {
    for (const row of rows) {
      const waited = now().getTime() - new Date(row.queued_at).getTime();
      if (!canTry()) {
        await fallBack(row);
        continue;
      }
      if (waited > MAX_WAIT_MS) {
        await fallBack(row);
        continue;
      }
      const { data: slot } = await admin.rpc("smtp_take_slot", {
        p_workspace_id: workspaceId,
        p_limit: settings.hourly_limit,
      });
      if (!slot) {
        // Over the hourly limit: wait for the next hour.
        const next = new Date(now());
        next.setUTCMinutes(60, 0, 0);
        await finish(admin, row, {
          status: "queued",
          next_attempt_at: next.toISOString(),
        });
        result.waiting += 1;
        continue;
      }
      const t = await connect();
      lastTry = now().toISOString();
      if (!t) {
        await markFailing(transportError!, null);
        await fallBack(row);
        continue;
      }
      const email = fromPayload(row.payload as unknown as Payload);
      const from = smtpFrom(
        email.fromName ?? settings.from_name ?? ws?.name,
        settings.from_address,
      );
      const outcome = await t.send(email, from, email.replyTo ?? settings.reply_to);
      if (outcome.ok) {
        await finish(admin, row, {
          status: "sent",
          via: "smtp",
          sent_at: now().toISOString(),
          last_reply: outcome.reply,
          attempts: row.attempts + 1,
        });
        await event(admin, workspaceId, "sent", row.label, outcome.reply, row.id);
        result.sent += 1;
        tempFailures = 0;
        if (state === "failing") {
          state = "working";
          recovered = true;
          await event(
            admin,
            workspaceId,
            "state_change",
            "Server marked Working",
            outcome.reply,
          );
          await audit(admin, {
            workspaceId,
            actorId: null,
            action: "smtp.working",
            metadata: { host: settings.host },
          });
        }
        continue;
      }
      if (outcome.kind === "perm") {
        await finish(admin, row, {
          status: "failed",
          via: "smtp",
          last_reply: outcome.reply ?? outcome.message,
          attempts: row.attempts + 1,
        });
        await event(
          admin,
          workspaceId,
          "perm_fail",
          row.label,
          outcome.reply ?? outcome.message,
          row.id,
        );
        result.failed += 1;
        continue;
      }
      if (outcome.kind === "server") {
        await markFailing(outcome.message, outcome.reply);
        await fallBack(row);
        continue;
      }
      // Temporary: retry after 1, 5 and 15 minutes, then the fallback rule.
      tempFailures += 1;
      lastError = outcome.message;
      await event(
        admin,
        workspaceId,
        "temp_fail",
        row.label,
        outcome.reply ?? outcome.message,
        row.id,
      );
      if (tempFailures >= FAILURES_TO_FAIL)
        await markFailing(outcome.message, outcome.reply);
      if (row.attempts < RETRY_MINUTES.length && state !== "failing") {
        await finish(admin, row, {
          status: "queued",
          attempts: row.attempts + 1,
          next_attempt_at: new Date(
            now().getTime() + RETRY_MINUTES[row.attempts] * 60_000,
          ).toISOString(),
          last_reply: outcome.reply ?? outcome.message,
        });
        result.retrying += 1;
      } else {
        await fallBack(row);
      }
      // A connection that broke isn't reused.
      (transport as Transport | null)?.close();
      transport = null;
    }
  } finally {
    (transport as Transport | null)?.close();
  }

  await admin
    .from("smtp_settings")
    .update({
      state,
      temp_failures: tempFailures,
      failing_since: state === "failing" ? failingSince : null,
      last_try_at: lastTry,
      affected_fallback: affectedFallback,
      affected_held: affectedHeld,
      last_error: lastError,
      last_error_at:
        lastError !== settings.last_error ? now().toISOString() : settings.last_error_at,
    })
    .eq("workspace_id", workspaceId)
    .eq("enabled", true);

  // At most one failure alert per 6 hours, and one when it works again.
  const alertDue =
    state === "failing" &&
    (!settings.alerted_at ||
      now().getTime() - new Date(settings.alerted_at).getTime() >= ALERT_EVERY_MS);
  if (alertDue || recovered) {
    await alertAdmins(admin, workspaceId, provider, {
      kind: recovered ? "working" : "failing",
      host: settings.host,
      workspaceName: ws?.name ?? "your workspace",
      message: lastError ?? "",
      failingSince,
      fallback: settings.fallback,
      sentInstead: affectedFallback,
      held: affectedHeld,
      now: now(),
    });
    if (alertDue) {
      await admin
        .from("smtp_settings")
        .update({ alerted_at: now().toISOString() })
        .eq("workspace_id", workspaceId);
    }
    if (recovered) {
      await admin
        .from("smtp_settings")
        .update({ affected_fallback: 0, affected_held: 0, last_error: null })
        .eq("workspace_id", workspaceId);
    }
  }
}

const longDate = (d: Date) =>
  new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  }).format(d);

/** "Your mail server isn't sending" and "… is sending again", to the owner
 * and admins, always through Haikuform's own email. */
async function alertAdmins(
  admin: Client,
  workspaceId: string,
  send: Send | null,
  a: {
    kind: "failing" | "working";
    host: string;
    workspaceName: string;
    message: string;
    failingSince: string | null;
    fallback: string;
    sentInstead: number;
    held: number;
    now: Date;
  },
) {
  if (!send) return;
  const to = await adminEmails(admin, workspaceId);
  if (to.length === 0) return;
  const { brand, fromName, from } = await workspaceEmailBrand(admin, workspaceId);
  const fixUrl = `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/settings?tab=email`;
  const affected = a.sentInstead + a.held;
  const what =
    a.held > 0 && a.sentInstead > 0
      ? `${a.sentInstead} sent through our email instead, ${a.held} held`
      : a.held > 0
        ? `${a.held} held. Resend them from Email settings once it works.`
        : `${a.sentInstead} sent through our email instead`;
  const subject =
    a.kind === "failing"
      ? `Your mail server isn't sending: ${a.workspaceName}`
      : `Your mail server is sending again: ${a.workspaceName}`;
  const body =
    a.kind === "failing"
      ? `${a.message} We'll keep trying your server every 15 minutes and email you once more when it's working again.`
      : `${a.host} is sending your emails again.`;
  const meta =
    a.kind === "failing"
      ? [
          {
            label: "Failing since",
            value: a.failingSince ? longDate(new Date(a.failingSince)) : longDate(a.now),
          },
          { label: "Emails affected", value: String(affected) },
          ...(affected > 0 ? [{ label: "What happened to them", value: what }] : []),
        ]
      : [];
  await send({
    to,
    subject,
    html: renderEmailHtml({
      tag: a.kind === "failing" ? "Mail server" : "Working again",
      tagColor: a.kind === "failing" ? "#c0392b" : "#2e7d32",
      title: subject,
      body,
      meta,
      button: { label: "Fix SMTP settings", href: fixUrl },
      fine: `You get this because you're an admin of ${a.workspaceName}. At most one alert every 6 hours.`,
      brand,
    }),
    text: [
      subject,
      "",
      body,
      ...meta.map((m) => `${m.label}: ${m.value}`),
      "",
      `Fix SMTP settings: ${fixUrl}`,
    ].join("\n"),
    fromName,
    ...(from ? { from } : {}),
    idempotencyKey: `smtp-${a.kind}-${workspaceId}-${Math.floor(a.now.getTime() / ALERT_EVERY_MS)}`,
  });
}
