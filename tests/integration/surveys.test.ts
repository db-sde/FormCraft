import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import type { OutgoingEmail, Send, SendBatch } from "@/domains/notifications/mailer";
import { completeResponse, startResponse } from "@/domains/responses";
import {
  addToList,
  contactsFromResponses,
  createList,
  listSummaries,
} from "@/domains/surveys/contacts";
import {
  audienceOf,
  confirmSend,
  createDraft,
  saveDraft,
  sendStats,
} from "@/domains/surveys/sends";
import { runSurveySends } from "@/domains/surveys/worker";
import { applySurveyEvent, emailHash, unsubscribe } from "@/domains/surveys/events";
import { inviteForStart, linkResponse, resolveInvite } from "@/domains/surveys/invite";
import {
  hashToken,
  inviteToken,
  readSignedRecipient,
  signedRecipient,
} from "@/domains/surveys/tokens";
import {
  addDays,
  audienceLine,
  contactsFromTable,
  csvTable,
  defaultEmail,
  importReport,
  localParts,
  zonedInstant,
  type ContactRow,
  type SendEmail,
} from "@/domains/surveys/model";

vi.mock("server-only", () => ({}));

/**
 * Sending surveys to a contact list (P3 spec 40) against the real
 * database (migration 152), with fake batch and email senders: the
 * spec's acceptance checks — the CSV report, a consent-only list from
 * responses, Pro's 1,000 a day, a link that fills in and completes,
 * one-click unsubscribe, a hard bounce, the 6% auto-pause, reminders to
 * non-completers only, and webhook events applied once.
 */
const admin: SupabaseClient<Database> = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
const runId = crypto.randomUUID().slice(0, 8);
let ownerId: string;
let workspaceId: string;
let formId: string;

const batches: OutgoingEmail[][] = [];
let messageNo = 0;
const sendBatch: SendBatch = async (emails) => {
  batches.push(emails);
  return { ok: true, ids: emails.map(() => `msg-${runId}-${(messageNo += 1)}`) };
};
const ownerEmails: OutgoingEmail[] = [];
const send: Send = async (email) => {
  ownerEmails.push(email);
  return { ok: true };
};

const schema = {
  schemaVersion: 1,
  meta: { title: "December NPS" },
  theme: {
    primaryColor: "#0f172a",
    backgroundColor: "#ffffff",
    fontFamily: "inter",
    buttonStyle: "rounded",
  },
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  logic: [],
  hiddenFields: [{ name: "email" }, { name: "name" }],
  questions: [
    {
      id: "q_email",
      type: "email",
      order: 0,
      label: "Email",
      required: true,
      settings: {},
    },
    {
      id: "q_name",
      type: "short_text",
      order: 1,
      label: "Name",
      required: false,
      settings: {},
    },
    {
      id: "q_ok",
      type: "yes_no",
      order: 2,
      label: "Can we email you surveys?",
      required: false,
      settings: {},
    },
  ],
} as unknown as FormSchemaV1;

async function newForm(slug: string) {
  const { data: form, error } = await admin
    .from("forms")
    .insert({
      workspace_id: workspaceId,
      title: "December NPS",
      slug: `${slug}-${runId}`,
      created_by: ownerId,
    })
    .select("id")
    .single();
  if (error) throw error;
  await admin.from("form_versions").insert({
    form_id: form.id,
    status: "draft",
    version_number: 1,
    schema: schema as unknown as Json,
  });
  const { error: pubError } = await admin.rpc("publish_form_version", {
    target_form_id: form.id,
    compiled_schema: schema as unknown as Json,
  });
  if (pubError) throw pubError;
  return form.id;
}

async function respond(id: string, answers: Record<string, unknown>) {
  const { responseId } = await startResponse(admin, id);
  const done = await completeResponse(
    admin,
    responseId,
    0,
    "q_ok",
    answers as never,
    crypto.randomUUID(),
  );
  expect(done.ok).toBe(true);
  return responseId;
}

/** A time zone where it's now around noon, so the 9-to-7 window is open. */
function noonZone(): string {
  const utcHour = new Date().getUTCHours();
  let k = 12 - utcHour;
  if (k > 14) k -= 24;
  if (k < -12) k += 24;
  return k >= 0 ? `Etc/GMT-${k}` : `Etc/GMT+${-k}`;
}

const people = (n: number, prefix: string): ContactRow[] =>
  Array.from({ length: n }, (_, i) => ({
    email: `${prefix}${i}-${runId}@example.com`,
    first_name: `P${i}`,
    fields: {},
  }));

async function newList(name: string, rows: ContactRow[]) {
  const id = await createList(admin, {
    workspaceId,
    userId: ownerId,
    name,
    source: "csv",
    maxLists: null,
  });
  await addToList(admin, workspaceId, id, rows, null);
  return id;
}

async function startSend(
  listId: string,
  options: { email?: Partial<SendEmail>; timeZone?: string } = {},
) {
  const email = {
    ...defaultEmail("Lotus Fibre", `survey-owner-${runId}@example.com`),
    ...options.email,
  };
  const id = await createDraft(admin, {
    workspaceId,
    formId,
    userId: ownerId,
    name: "December NPS",
    email,
    timeZone: options.timeZone ?? noonZone(),
  });
  const problem = await saveDraft(admin, workspaceId, id, {
    name: "December NPS",
    listId,
    email,
    timeZone: options.timeZone ?? noonZone(),
    windowStart: 9 * 60,
    windowEnd: 19 * 60,
  });
  expect(problem).toBeNull();
  const confirmed = await confirmSend(admin, { workspaceId, sendId: id, when: "now" });
  expect(confirmed).toMatchObject({ ok: true });
  return id;
}

async function recipients(sendId: string) {
  const { data } = await admin
    .from("survey_send_recipients")
    .select("*, contacts(email, first_name, status)")
    .eq("send_id", sendId);
  return data ?? [];
}

beforeAll(async () => {
  const { data, error } = await admin.auth.admin.createUser({
    email: `survey-owner-${runId}@example.com`,
    password: crypto.randomUUID(),
    email_confirm: true,
  });
  if (error) throw error;
  ownerId = data.user.id;
  const { data: ws } = await admin
    .from("workspaces")
    .insert({
      name: "Lotus Fibre",
      slug: `survey-${runId}`,
      owner_id: ownerId,
      plan_id: "pro",
    })
    .select("id")
    .single();
  workspaceId = ws!.id;
  await admin.from("workspace_members").upsert({
    workspace_id: workspaceId,
    user_id: ownerId,
    role: "owner",
    permissions: {},
  });
  formId = await newForm("nps");
}, 60_000);

afterAll(async () => {
  // The workspace takes its sends and the lists they used with it.
  const { error } = await admin.from("workspaces").delete().eq("id", workspaceId);
  expect(error).toBeNull();
  await admin.auth.admin.deleteUser(ownerId);
});

describe("contact lists", () => {
  it("imports 1,240 of 1,243 CSV rows and reports the 3 bad ones", async () => {
    const lines = ["Email,First name"];
    for (let i = 0; i < 1243; i += 1) {
      const row = i + 2;
      const bad = row === 18 || row === 140 || row === 977;
      lines.push(`${bad ? "nope" : `csv${i}-${runId}@example.com`},C${i}`);
    }
    const { rows, skipped } = contactsFromTable(csvTable(lines.join("\n")), {
      email: 0,
      firstName: 1,
      fields: [],
    });
    const id = await createList(admin, {
      workspaceId,
      userId: ownerId,
      name: "Active customers",
      source: "csv",
      maxLists: 25,
    });
    const r = await addToList(admin, workspaceId, id, rows, 10_000);
    expect(importReport(r.added, skipped)).toBe(
      "1,240 added, 3 skipped: not an email address (rows 17, 139, 976).",
    );
    // Importing again adds nobody: contacts merge by email.
    const again = await addToList(admin, workspaceId, id, rows.slice(0, 10), 10_000);
    expect(again).toMatchObject({ added: 0, already: 10 });
    const lists = await listSummaries(admin, workspaceId);
    expect(lists.find((l) => l.id === id)?.size).toBe(1240);
  }, 60_000);

  it("takes only people who ticked consent from past responses", async () => {
    const consentForm = await newForm("consent");
    await respond(consentForm, { q_email: `yes1-${runId}@example.com`, q_ok: true });
    await respond(consentForm, { q_email: `no-${runId}@example.com`, q_ok: false });
    await respond(consentForm, {
      q_email: `yes2-${runId}@example.com`,
      q_name: "Meera Shah",
      q_ok: true,
    });
    const rows = await contactsFromResponses(admin, workspaceId, {
      forms: [{ formId: consentForm, email: "q_email", name: "q_name", consent: "q_ok" }],
    });
    expect(rows.map((r) => r.email).sort()).toEqual([
      `yes1-${runId}@example.com`,
      `yes2-${runId}@example.com`,
    ]);
    expect(rows.find((r) => r.email.startsWith("yes2"))).toMatchObject({
      first_name: "Meera",
      last_name: "Shah",
    });
  }, 30_000);
});

describe("sending", () => {
  it("sends Pro's 1,000 on day one and the other 226 the next day from 9 AM", async () => {
    const all = people(1240, "pro");
    const listId = await newList("Pro split", all);
    // 11 unsubscribed and 3 bounced earlier: skipped.
    await admin
      .from("contacts")
      .update({ status: "unsubscribed", status_at: new Date().toISOString() })
      .in(
        "email",
        all.slice(0, 11).map((c) => c.email),
      );
    await admin
      .from("contacts")
      .update({ status: "bounced", status_at: new Date().toISOString() })
      .in(
        "email",
        all.slice(11, 14).map((c) => c.email),
      );
    const audience = await audienceOf(admin, listId);
    expect(audienceLine(audience)).toBe(
      "1,226 will get it. 14 skipped: 11 unsubscribed, 3 bounced before.",
    );

    const tz = noonZone();
    const sendId = await startSend(listId, { timeZone: tz });
    const count = async (status: string) =>
      (
        await admin
          .from("survey_send_recipients")
          .select("id", { count: "exact", head: true })
          .eq("send_id", sendId)
          .eq("status", status)
      ).count;
    expect(await count("skipped")).toBe(14);

    await runSurveySends(admin, { sendBatch, send, batches: 20 });
    expect(await count("sent")).toBe(1000);
    // The day's cap is used: another run sends nothing more.
    await runSurveySends(admin, { sendBatch, send, batches: 20 });
    expect(await count("sent")).toBe(1000);
    expect(await count("queued")).toBe(226);

    const today = localParts(Date.now(), tz).date;
    const tomorrow = addDays(today, 1);
    // Before 9 AM tomorrow, still nothing.
    await runSurveySends(admin, {
      sendBatch,
      send,
      batches: 20,
      now: zonedInstant(tomorrow, 9 * 60 - 1, tz),
    });
    expect(await count("queued")).toBe(226);
    await runSurveySends(admin, {
      sendBatch,
      send,
      batches: 20,
      now: zonedInstant(tomorrow, 9 * 60, tz),
    });
    expect(await count("sent")).toBe(1226);
    const { data: row } = await admin
      .from("survey_sends")
      .select("status, time_zone")
      .eq("id", sendId)
      .single();
    expect(row?.status).toBe("sent");
    const stats = await sendStats(admin, { id: sendId, time_zone: tz });
    expect(stats.days).toEqual([
      { day: today, sent: 1000 },
      { day: tomorrow, sent: 226 },
    ]);
    // The workspace's time zone was set by its first send.
    const { data: ws } = await admin
      .from("workspaces")
      .select("time_zone")
      .eq("id", workspaceId)
      .single();
    expect(ws?.time_zone).toBe(tz);
    // Done with this send; the checks below start with a fresh day's cap.
    await admin.from("survey_sends").update({ status: "cancelled" }).eq("id", sendId);
    await admin.from("send_daily_usage").delete().eq("workspace_id", workspaceId);
  }, 120_000);
});

describe("a recipient's link", () => {
  let sendId: string;
  let ananya: { id: string; contactId: string };
  let rahul: { id: string; contactId: string };

  beforeAll(async () => {
    // A send in the workspace's time zone (set by the send above).
    const { data: ws } = await admin
      .from("workspaces")
      .select("time_zone")
      .eq("id", workspaceId)
      .single();
    const listId = await newList("Link checks", [
      {
        email: `ananya-${runId}@example.com`,
        first_name: "Ananya",
        last_name: "Rao",
        fields: {},
      },
      { email: `rahul-${runId}@example.com`, first_name: "Rahul", fields: {} },
      { email: `farah-${runId}@example.com`, first_name: "Farah", fields: {} },
    ]);
    sendId = await startSend(listId, {
      timeZone: ws?.time_zone ?? noonZone(),
      email: {
        prefill: [
          { field: "email", target: { kind: "hidden", name: "email" } },
          { field: "first_name", target: { kind: "hidden", name: "name" } },
          {
            field: "first_name",
            target: { kind: "question", id: "q_name", locked: false },
          },
        ],
        reminders: [{ days: 2, subject: "Still time to tell us" }],
      },
    });
    batches.length = 0;
    await runSurveySends(admin, { sendBatch, send });
    const rows = await recipients(sendId);
    const by = (prefix: string) => {
      const r = rows.find((x) =>
        (x.contacts as unknown as { email: string }).email.startsWith(prefix),
      )!;
      return { id: r.id, contactId: r.contact_id };
    };
    ananya = by("ananya");
    rahul = by("rahul");
    expect(rows.every((r) => r.status === "sent" && r.token_hash)).toBe(true);
  }, 60_000);

  it("emails a personal link with one-click unsubscribe", () => {
    const email = batches.flat().find((e) => e.to[0] === `ananya-${runId}@example.com`)!;
    expect(email.subject).toBe("We'd like your feedback");
    expect(email.html).toContain(`/i/${inviteToken(ananya.id)}`);
    expect(email.headers?.["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    // Only the token's hash is stored.
    expect(JSON.stringify(email)).not.toContain(hashToken(inviteToken(ananya.id)));
  });

  it("fills in Ananya's email and first name, and shows her as Completed", async () => {
    const token = inviteToken(ananya.id);
    const invite = await resolveInvite(admin, token);
    expect(invite.kind).toBe("form");
    if (invite.kind !== "form") return;
    expect(invite.fill.hidden).toEqual({
      email: `ananya-${runId}@example.com`,
      name: "Ananya",
    });
    expect(invite.fill.answers).toEqual({ q_name: "Ananya" });
    expect((await recipients(sendId)).find((r) => r.id === ananya.id)?.status).toBe(
      "opened",
    );

    const start = await inviteForStart(admin, token, formId);
    expect(start).toMatchObject({ recipientId: ananya.id });
    const { responseId } = await startResponse(admin, formId);
    await linkResponse(admin, ananya.id, responseId);
    const done = await completeResponse(
      admin,
      responseId,
      0,
      "q_ok",
      { q_email: `ananya-${runId}@example.com`, q_name: "Ananya" } as never,
      crypto.randomUUID(),
    );
    expect(done.ok).toBe(true);
    const row = (await recipients(sendId)).find((r) => r.id === ananya.id)!;
    expect(row).toMatchObject({ status: "completed", response_id: responseId });
    // Opening it again says she's answered; starting again is refused.
    expect((await resolveInvite(admin, token)).kind).toBe("answered");
    expect(await inviteForStart(admin, token, formId)).toBe("answered");
    // A made-up token reaches nothing.
    expect((await resolveInvite(admin, "x".repeat(43))).kind).toBe("invalid");
  }, 30_000);

  it("reminds only people who haven't completed, 2 days after their own invite", async () => {
    // Rahul's and Farah's invites went 2 days ago; Ananya completed.
    const twoDaysAgo = new Date(Date.now() - 2 * 86_400_000 - 60_000).toISOString();
    await admin
      .from("survey_send_recipients")
      .update({ sent_at: twoDaysAgo })
      .eq("send_id", sendId);
    // Farah's went only yesterday.
    const farah = (await recipients(sendId)).find((r) =>
      (r.contacts as unknown as { email: string }).email.startsWith("farah"),
    )!;
    await admin
      .from("survey_send_recipients")
      .update({ sent_at: new Date(Date.now() - 86_400_000).toISOString() })
      .eq("id", farah.id);
    batches.length = 0;
    await runSurveySends(admin, { sendBatch, send });
    const reminded = batches.flat().filter((e) => e.subject === "Still time to tell us");
    expect(reminded.map((e) => e.to[0])).toEqual([`rahul-${runId}@example.com`]);
    // Not twice.
    batches.length = 0;
    await runSurveySends(admin, { sendBatch, send });
    expect(batches.flat().filter((e) => e.to[0].startsWith("rahul"))).toEqual([]);
  }, 30_000);

  it("unsubscribes in one click, from every survey this workspace sends", async () => {
    const link = signedRecipient("unsubscribe", rahul.id);
    const id = readSignedRecipient("unsubscribe", link);
    expect(id).toBe(rahul.id);
    expect(await unsubscribe(admin, id!)).toEqual({ workspaceName: "Lotus Fibre" });
    const { data: contact } = await admin
      .from("contacts")
      .select("status")
      .eq("id", rahul.contactId)
      .single();
    expect(contact?.status).toBe("unsubscribed");
    expect((await recipients(sendId)).find((r) => r.id === rahul.id)?.status).toBe(
      "unsubscribed",
    );
    // Ananya, who completed, stays Completed if she unsubscribes too.
    await unsubscribe(admin, ananya.id);
    expect((await recipients(sendId)).find((r) => r.id === ananya.id)?.status).toBe(
      "completed",
    );
  });

  it("marks a hard bounce once, however often the webhook repeats it", async () => {
    const farah = (await recipients(sendId)).find((r) =>
      (r.contacts as unknown as { email: string }).email.startsWith("farah"),
    )!;
    const event = {
      kind: "hard_bounce" as const,
      messageId: farah.provider_message_id!,
      message: "Mailbox does not exist",
    };
    expect(await applySurveyEvent(admin, `evt-${runId}-1`, event)).toBe(true);
    expect(await applySurveyEvent(admin, `evt-${runId}-1`, event)).toBe(false);
    const row = (await recipients(sendId)).find((r) => r.id === farah.id)!;
    expect(row.status).toBe("bounced");
    expect((row.contacts as unknown as { status: string }).status).toBe("bounced");
    const { data: suppressed } = await admin
      .from("survey_suppressions")
      .select("reason")
      .eq("email_hash", emailHash(`farah-${runId}@example.com`))
      .maybeSingle();
    expect(suppressed?.reason).toBe("bounced");
  });
});

describe("protecting the sending domain", () => {
  it("pauses a send after 6% of its first 200 bounce, and emails the owner", async () => {
    const { data: ws } = await admin
      .from("workspaces")
      .select("time_zone")
      .eq("id", workspaceId)
      .single();
    const listId = await newList("Bouncy", people(200, "bounce"));
    const sendId = await startSend(listId, { timeZone: ws?.time_zone ?? noonZone() });
    await runSurveySends(admin, { sendBatch, send, batches: 5 });
    const rows = await recipients(sendId);
    expect(rows.filter((r) => r.status === "sent")).toHaveLength(200);
    for (const r of rows.slice(0, 12)) {
      await applySurveyEvent(admin, `evt-${runId}-${r.id}`, {
        kind: "hard_bounce",
        messageId: r.provider_message_id!,
        message: null,
      });
    }
    ownerEmails.length = 0;
    await runSurveySends(admin, { sendBatch, send });
    const { data: paused } = await admin
      .from("survey_sends")
      .select("status, paused_reason")
      .eq("id", sendId)
      .single();
    expect(paused).toEqual({
      status: "paused",
      paused_reason:
        "We paused 'December NPS' because 6% of emails bounced. Check the list before resuming.",
    });
    expect(ownerEmails.map((e) => e.subject)).toEqual(["Paused: December NPS"]);
    expect(ownerEmails[0]!.to).toEqual([`survey-owner-${runId}@example.com`]);
  }, 60_000);
});
