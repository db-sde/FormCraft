import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import {
  defaultBatchSender,
  defaultSender,
  type OutgoingEmail,
  type Send,
  type SendBatch,
} from "@/domains/notifications/mailer";
import { renderEmailHtml } from "@/domains/notifications/email-layout";
import { adminEmails } from "@/domains/connectors/upkeep";
import { syncList } from "./contacts";
import { questionFor, surveyEmail } from "./emails";
import {
  AUTO_PAUSE_AFTER,
  BATCH_SIZE,
  BOUNCE_LIMIT,
  COMPLAINT_LIMIT,
  inWindow,
  localParts,
  remindersUntil,
  RETRY_MINUTES,
  SendEmail,
} from "./model";
import {
  fromFor,
  linkBase,
  linksFor,
  reminderSubject,
  sendingContext,
  sendStats,
  type SendingContext,
} from "./sends";
import { hashToken, inviteToken } from "./tokens";

type Client = SupabaseClient<Database>;
type SendRow = Database["public"]["Tables"]["survey_sends"]["Row"];
type RecipientRow = Database["public"]["Tables"]["survey_send_recipients"]["Row"];

/**
 * The every-minute run (P3 spec 40): starts scheduled sends, then for
 * each send inside its window takes queued invites (and due reminders)
 * 100 at a time, reserves them against the day's cap, and sends them
 * with the provider's batch endpoint. A 429 or 5xx retries after 1, 5
 * and 30 minutes, then the email fails; any other refusal fails it at
 * once. A send that bounces or draws complaints too much pauses itself.
 */

export type WorkerDeps = {
  sendBatch?: SendBatch | null;
  send?: Send | null;
  now?: number;
  /** Batches per send per run. */
  batches?: number;
};

export type WorkerResult = {
  started: number;
  sent: number;
  reminded: number;
  failed: number;
  paused: number;
};

const MAX_SENDS_PER_RUN = 50;

export async function runSurveySends(
  admin: Client,
  deps: WorkerDeps = {},
): Promise<WorkerResult> {
  const now = deps.now ?? Date.now();
  const batch = deps.sendBatch === undefined ? defaultBatchSender() : deps.sendBatch;
  const result: WorkerResult = { started: 0, sent: 0, reminded: 0, failed: 0, paused: 0 };
  if (!batch) return result;
  const contexts = new Map<string, SendingContext>();
  const ctxFor = async (ws: string) => {
    if (!contexts.has(ws)) contexts.set(ws, await sendingContext(admin, ws));
    return contexts.get(ws)!;
  };

  // Scheduled sends whose time has come: the list is read again, and
  // anyone who joined since is added.
  const { data: due } = await admin
    .from("survey_sends")
    .select("*")
    .eq("status", "scheduled")
    .lte("scheduled_at", new Date(now).toISOString())
    .limit(20);
  for (const send of due ?? []) {
    const ctx = await ctxFor(send.workspace_id);
    if (send.list_id) {
      const { data: list } = await admin
        .from("contact_lists")
        .select("id, workspace_id, source, source_ref")
        .eq("id", send.list_id)
        .single();
      if (list) await syncList(admin, list, { maxPerList: ctx.maxPerList });
    }
    await admin.rpc("survey_add_recipients", { p_send_id: send.id });
    await admin
      .from("survey_sends")
      .update({ status: "sending", started_at: new Date(now).toISOString() })
      .eq("id", send.id)
      .eq("status", "scheduled");
    result.started += 1;
  }

  // Sending, or sent and still reminding (a send's reminders stop when
  // its links close: after LINK_DAYS, or when a recurring survey's next
  // wave starts, P3 spec 42).
  const nowIso = new Date(now).toISOString();
  const { data: active } = await admin
    .from("survey_sends")
    .select("*")
    .or(`status.eq.sending,and(status.eq.sent,reminders_until.gt.${nowIso})`)
    .order("started_at", { ascending: true })
    .limit(MAX_SENDS_PER_RUN);
  for (const send of active ?? []) {
    const ctx = await ctxFor(send.workspace_id);
    if (!ctx.entitled || ctx.stopped) continue;
    if (await autoPause(admin, send, deps.send, now)) {
      result.paused += 1;
      continue;
    }
    const window = { start: send.window_start, end: send.window_end };
    if (!inWindow(now, send.time_zone, window)) continue;
    const email = SendEmail.safeParse(send.email);
    if (!email.success) continue;
    const base = await linkBase(admin, send.workspace_id);
    const from = await fromFor(admin, send.workspace_id, email.data.fromName);
    const day = localParts(now, ctx.timeZone ?? send.time_zone).date;
    const agencyDay = localParts(now, "UTC").date;
    const go = (kind: "invite" | "reminder") =>
      sendBatches(admin, {
        send,
        kind,
        email: email.data,
        ctx,
        base,
        from,
        day,
        agencyDay,
        batch,
        now,
        batches: deps.batches ?? 5,
      });
    if (send.status === "sending") {
      const r = await go("invite");
      result.sent += r.sent;
      result.failed += r.failed;
      const { count } = await admin
        .from("survey_send_recipients")
        .select("id", { count: "exact", head: true })
        .eq("send_id", send.id)
        .eq("status", "queued");
      if (!count) {
        await admin
          .from("survey_sends")
          .update({
            status: "sent",
            finished_at: new Date(now).toISOString(),
            reminders_until: remindersUntil(send, now),
          })
          .eq("id", send.id)
          .eq("status", "sending");
      }
    }
    if (email.data.reminders.length || send.manual_reminder_at) {
      const r = await go("reminder");
      result.reminded += r.sent;
      result.failed += r.failed;
    }
  }
  return result;
}

async function sendBatches(
  admin: Client,
  input: {
    send: SendRow;
    kind: "invite" | "reminder";
    email: SendEmail;
    ctx: SendingContext;
    base: string;
    from: string;
    day: string;
    agencyDay: string;
    batch: SendBatch;
    now: number;
    batches: number;
  },
): Promise<{ sent: number; failed: number }> {
  const { send, kind } = input;
  let sent = 0;
  let failed = 0;
  for (let round = 0; round < input.batches; round += 1) {
    const { data: claimed, error } = await admin.rpc("survey_claim", {
      p_send_id: send.id,
      p_kind: kind,
      p_limit: BATCH_SIZE,
      p_delays: input.email.reminders.map((r) => r.days),
      p_manual_at: send.manual_reminder_at ?? undefined,
    });
    if (error) throw error;
    const rows = (claimed ?? []) as RecipientRow[];
    if (!rows.length) break;
    const { data: granted } = await admin.rpc("survey_reserve", {
      p_workspace_id: send.workspace_id,
      p_day: input.day,
      p_n: rows.length,
      p_cap: input.ctx.cap as number,
      p_agency_id: input.ctx.agencyId as string,
      p_agency_day: input.agencyDay,
      p_agency_cap: input.ctx.agencyCap as number,
    });
    const allowed = granted ?? 0;
    const go = rows.slice(0, allowed);
    const wait = rows.slice(allowed);
    // Over today's cap: the rest wait for tomorrow's window.
    if (wait.length) {
      await admin
        .from("survey_send_recipients")
        .update({ locked_until: null })
        .in(
          "id",
          wait.map((r) => r.id),
        );
    }
    if (!go.length) break;
    const r = await deliver(admin, { ...input, rows: go });
    sent += r.sent;
    failed += r.failed;
    if (wait.length) break;
  }
  return { sent, failed };
}

async function deliver(
  admin: Client,
  input: {
    send: SendRow;
    kind: "invite" | "reminder";
    email: SendEmail;
    ctx: SendingContext;
    base: string;
    from: string;
    day: string;
    agencyDay: string;
    batch: SendBatch;
    now: number;
    rows: RecipientRow[];
  },
): Promise<{ sent: number; failed: number }> {
  const { send, kind, rows, now } = input;
  const nowIso = new Date(now).toISOString();
  const { data: contacts } = await admin
    .from("contacts")
    .select("id, email, first_name, last_name, fields, status")
    .in(
      "id",
      rows.map((r) => r.contact_id),
    );
  const byId = new Map((contacts ?? []).map((c) => [c.id, c]));
  const question = await questionFor(admin, send.form_id, input.email);
  const emails: OutgoingEmail[] = [];
  const going: RecipientRow[] = [];
  const dropped: RecipientRow[] = [];
  for (const row of rows) {
    const contact = byId.get(row.contact_id);
    // Unsubscribed (or bounced) since the send was set up.
    if (!contact || contact.status !== "active") {
      dropped.push(row);
      continue;
    }
    going.push(row);
    emails.push(
      surveyEmail({
        email: input.email,
        contact: {
          email: contact.email,
          first_name: contact.first_name,
          last_name: contact.last_name,
          fields: contact.fields as Record<string, unknown>,
        },
        subject:
          kind === "invite"
            ? input.email.subject
            : reminderSubject(input.email, row.reminders_sent),
        links: linksFor(input.base, row.id),
        from: input.from,
        question,
      }),
    );
  }
  if (dropped.length) {
    for (const row of dropped) {
      const contact = byId.get(row.contact_id);
      await admin
        .from("survey_send_recipients")
        .update(
          kind === "invite"
            ? {
                status: "skipped",
                skip_reason: contact?.status ?? "unsubscribed",
                locked_until: null,
                last_change_at: nowIso,
              }
            : // No more reminders to someone who left the list's reach.
              { locked_until: null, reminders_sent: 10, last_reminder_at: nowIso },
        )
        .eq("id", row.id);
    }
    await release(admin, input, dropped.length);
  }
  if (!going.length) return { sent: 0, failed: 0 };

  const key = `survey-${kind}-${send.id}-${going[0]!.id}-${kind === "invite" ? going[0]!.attempts : going[0]!.reminders_sent}`;
  const outcome = await input.batch(emails, key);
  if (!outcome.ok) {
    await release(admin, input, going.length);
    let failed = 0;
    for (const row of going) {
      const attempt = row.attempts + 1;
      const giveUp = !outcome.retry || attempt > RETRY_MINUTES.length;
      if (giveUp) failed += 1;
      await admin
        .from("survey_send_recipients")
        .update(
          giveUp
            ? kind === "invite"
              ? {
                  status: "failed",
                  skip_reason: outcome.error.slice(0, 300),
                  attempts: attempt,
                  locked_until: null,
                  last_change_at: nowIso,
                }
              : // A reminder that can't go is skipped, not the invite.
                {
                  attempts: 0,
                  locked_until: null,
                  reminders_sent: row.reminders_sent + 1,
                }
            : {
                attempts: attempt,
                next_attempt_at: new Date(
                  now + RETRY_MINUTES[attempt - 1]! * 60_000,
                ).toISOString(),
                locked_until: null,
              },
        )
        .eq("id", row.id);
    }
    return { sent: 0, failed };
  }
  await Promise.all(
    going.map((row, i) =>
      admin
        .from("survey_send_recipients")
        .update(
          kind === "invite"
            ? {
                status: "sent",
                token_hash: hashToken(inviteToken(row.id)),
                provider_message_id: outcome.ids[i],
                sent_at: nowIso,
                attempts: 0,
                locked_until: null,
                last_change_at: nowIso,
              }
            : {
                reminders_sent: row.reminders_sent + 1,
                last_reminder_at: nowIso,
                attempts: 0,
                locked_until: null,
              },
        )
        .eq("id", row.id),
    ),
  );
  await admin.from("survey_messages").upsert(
    going.map((row, i) => ({
      message_id: outcome.ids[i]!,
      recipient_id: row.id,
      workspace_id: send.workspace_id,
      kind,
    })),
    { onConflict: "message_id", ignoreDuplicates: true },
  );
  return { sent: going.length, failed: 0 };
}

async function release(
  admin: Client,
  input: { send: SendRow; ctx: SendingContext; day: string; agencyDay: string },
  n: number,
) {
  await admin.rpc("survey_release", {
    p_workspace_id: input.send.workspace_id,
    p_day: input.day,
    p_n: n,
    p_agency_id: input.ctx.agencyId as string,
    p_agency_day: input.agencyDay,
  });
}

/**
 * Protects the shared sending subdomain: after 200 emails, a send with
 * more than 5% bounces or 0.3% complaints pauses itself and the owners
 * get an email. Returns true when it paused.
 */
export async function autoPause(
  admin: Client,
  send: SendRow,
  sendOverride?: Send | null,
  now = Date.now(),
): Promise<boolean> {
  const stats = await sendStats(admin, send);
  if (stats.reached < AUTO_PAUSE_AFTER) return false;
  const bounced = stats.counts.bounced ?? 0;
  const bounceRate = bounced / stats.reached;
  const complaintRate = stats.complained / stats.reached;
  if (bounceRate <= BOUNCE_LIMIT && complaintRate <= COMPLAINT_LIMIT) return false;
  const reason =
    bounceRate > BOUNCE_LIMIT
      ? `We paused '${send.name}' because ${Math.round(bounceRate * 100)}% of emails bounced. Check the list before resuming.`
      : `We paused '${send.name}' because ${(complaintRate * 100).toFixed(1)}% of people marked it as spam. Check the list before resuming.`;
  const { count } = await admin
    .from("survey_sends")
    .update(
      {
        status: "paused",
        paused_reason: reason,
        auto_paused_at: new Date(now).toISOString(),
      },
      { count: "exact" },
    )
    .eq("id", send.id)
    .in("status", ["sending", "sent"]);
  if (!count) return false;
  const sender = sendOverride === undefined ? defaultSender() : sendOverride;
  const to = await adminEmails(admin, send.workspace_id);
  if (sender && to.length) {
    const base = (process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/+$/, "");
    await sender({
      to,
      subject: `Paused: ${send.name}`,
      html: renderEmailHtml({
        tag: "Survey paused",
        tagColor: "#c2410c",
        title: `${send.name} is paused`,
        body: reason,
        button: {
          label: "Check the send",
          href: `${base}/forms/${send.form_id}/share/email/${send.id}`,
        },
        fine: "Sends pause themselves above 5% bounces or 0.3% complaints, to keep emails reaching inboxes.",
      }),
      text: `${reason}\n\n${base}/forms/${send.form_id}/share/email/${send.id}`,
      idempotencyKey: `survey-paused-${send.id}-${now}`,
    }).catch(() => undefined);
  }
  return true;
}
