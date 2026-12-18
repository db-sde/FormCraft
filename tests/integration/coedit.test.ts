import { execFileSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  createClient,
  type RealtimeChannel,
  type SupabaseClient,
} from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import type { OutgoingEmail, Send } from "@/domains/notifications/mailer";
import { diffCommands } from "@/domains/coedit/commands";
import {
  addComment,
  commitCommands,
  currentLocks,
  listSnapshots,
  lockPart,
  pruneCoediting,
  restoreSnapshot,
  takeSeat,
} from "@/domains/coedit/server";
import { mintChannelToken } from "@/domains/coedit/token";

vi.mock("server-only", () => ({}));

const DB_URL = "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const sql = (q: string) =>
  execFileSync("psql", [DB_URL, "-tAq", "-v", "ON_ERROR_STOP=1", "-c", q], {
    encoding: "utf8",
  }).trim();
let psqlAvailable = /127\.0\.0\.1|localhost/.test(
  process.env.NEXT_PUBLIC_SUPABASE_URL ?? "",
);
try {
  execFileSync("psql", ["--version"]);
} catch {
  psqlAvailable = false;
}

/**
 * Co-editing in the builder (P3 spec 50) against the real database
 * (migration 157): seats (the eleventh person views), part locks and
 * Ask to edit, two people's commands merged, a held question that can't
 * be deleted, restore and its undo, the snapshot on publish, @mentions
 * with one email, and the private channel's check.
 */
const admin: SupabaseClient<Database> = createClient<Database>(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } },
);
const runId = crypto.randomUUID().slice(0, 8);
// The local stack's default JWT secret, unless one is set.
const JWT_SECRET =
  process.env.SUPABASE_JWT_SECRET ??
  "super-secret-jwt-token-with-at-least-32-characters-long";

const users: string[] = [];
let ana: string;
let ravi: string;
let priya: string;
let outsider: string;
let workspaceId: string;
let otherWorkspaceId: string;
let formId: string;
let draftId: string;

const q = (id: string, order: number, label: string) => ({
  id,
  type: "short_text",
  order,
  label,
  required: false,
  settings: {},
});
const schema = {
  schemaVersion: 1,
  meta: { title: "Admissions enquiry 2027" },
  theme: {},
  logic: [],
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  questions: [
    q("q_name", 0, "Your name"),
    q("q_course", 1, "Course"),
    q("q_phone", 2, "Phone"),
    q("q_branch", 3, "Which branch suits you?"),
  ],
} as unknown as FormSchemaV1;

async function newUser(name: string): Promise<string> {
  const { data, error } = await admin.auth.admin.createUser({
    email: `coedit-${name.toLowerCase().replace(/\s+/g, "-")}-${runId}@example.com`,
    password: crypto.randomUUID(),
    email_confirm: true,
  });
  if (error) throw error;
  users.push(data.user.id);
  await admin.from("profiles").update({ full_name: name }).eq("id", data.user.id);
  return data.user.id;
}

async function draft(): Promise<{ schema: FormSchemaV1; revision: number }> {
  const { data } = await admin
    .from("form_versions")
    .select("schema, revision")
    .eq("id", draftId)
    .single();
  return { schema: data!.schema as unknown as FormSchemaV1, revision: data!.revision };
}

function withLabel(s: FormSchemaV1, id: string, label: string): FormSchemaV1 {
  return {
    ...s,
    questions: s.questions.map((x) => (x.id === id ? { ...x, label } : x)),
  };
}

const sid = (name: string) => `${name}-${runId}`;

async function commit(
  userId: string,
  session: string,
  baseRevision: number,
  from: FormSchemaV1,
  to: FormSchemaV1,
) {
  // A tab saves only while it holds a seat.
  await takeSeat(admin, { formId, userId, sessionId: session, coEditing: true });
  return commitCommands(admin, admin, {
    formId,
    workspaceId,
    draftVersionId: draftId,
    userId,
    sessionId: session,
    baseRevision,
    commands: diffCommands(from, to),
  });
}

beforeAll(async () => {
  ana = await newUser("Ana Fernandes");
  ravi = await newUser("Ravi Kumar");
  priya = await newUser("Priya Nair");
  outsider = await newUser("Olga Outsider");
  const { data: ws, error } = await admin
    .from("workspaces")
    .insert({
      name: "Lotus College",
      slug: `coedit-${runId}`,
      owner_id: ana,
      plan_id: "pro",
    })
    .select("id")
    .single();
  if (error) throw error;
  workspaceId = ws.id;
  const { data: other } = await admin
    .from("workspaces")
    .insert({
      name: "Elsewhere",
      slug: `coedit-x-${runId}`,
      owner_id: outsider,
      plan_id: "pro",
    })
    .select("id")
    .single();
  otherWorkspaceId = other!.id;
  await admin.from("workspace_members").upsert([
    { workspace_id: workspaceId, user_id: ana, role: "owner", permissions: {} },
    { workspace_id: workspaceId, user_id: ravi, role: "editor", permissions: {} },
    { workspace_id: workspaceId, user_id: priya, role: "editor", permissions: {} },
    { workspace_id: otherWorkspaceId, user_id: outsider, role: "owner", permissions: {} },
  ]);
  const { data: form } = await admin
    .from("forms")
    .insert({
      workspace_id: workspaceId,
      title: "Admissions enquiry 2027",
      slug: `admissions-${runId}`,
      created_by: ana,
    })
    .select("id")
    .single();
  formId = form!.id;
  const { data: v } = await admin
    .from("form_versions")
    .insert({
      form_id: formId,
      status: "draft",
      version_number: 1,
      schema: schema as unknown as Json,
    })
    .select("id")
    .single();
  draftId = v!.id;
}, 60_000);

afterAll(async () => {
  await admin.from("workspaces").delete().in("id", [workspaceId, otherWorkspaceId]);
  for (const id of users) await admin.auth.admin.deleteUser(id);
});

describe("seats (P3 spec 50)", () => {
  it("one editor below Pro; the next person views", async () => {
    const s = `seat-${runId}`;
    expect(
      await takeSeat(admin, {
        formId,
        userId: ana,
        sessionId: `${s}-a`,
        coEditing: false,
      }),
    ).toEqual({ ok: true });
    // A second tab of the same person isn't a second editor.
    expect(
      await takeSeat(admin, {
        formId,
        userId: ana,
        sessionId: `${s}-a2`,
        coEditing: false,
      }),
    ).toEqual({ ok: true });
    const ravis = await takeSeat(admin, {
      formId,
      userId: ravi,
      sessionId: `${s}-r`,
      coEditing: false,
    });
    expect(ravis).toMatchObject({ ok: false, code: "full", limit: 1 });
    // On Pro and up, ten at once.
    expect(
      await takeSeat(admin, {
        formId,
        userId: ravi,
        sessionId: `${s}-r`,
        coEditing: true,
      }),
    ).toEqual({ ok: true });
    expect(
      await takeSeat(admin, {
        formId,
        userId: outsider,
        sessionId: `${s}-o`,
        coEditing: true,
      }),
    ).toMatchObject({ ok: false, code: "forbidden" });
    for (const id of [`${s}-a`, `${s}-a2`, `${s}-r`]) {
      await takeSeat(admin, {
        formId,
        userId: ana,
        sessionId: id,
        coEditing: true,
        release: true,
      });
    }
  });

  it("the eleventh person can view but not edit", async () => {
    const extra: string[] = [];
    for (let i = 0; i < 8; i += 1) {
      const id = await newUser(`Editor ${i}`);
      extra.push(id);
      await admin.from("workspace_members").upsert({
        workspace_id: workspaceId,
        user_id: id,
        role: "editor",
        permissions: {},
      });
    }
    const ten = [ana, ravi, ...extra];
    for (const [i, id] of ten.entries()) {
      expect(
        await takeSeat(admin, {
          formId,
          userId: id,
          sessionId: `ten-${runId}-${i}`,
          coEditing: true,
        }),
      ).toEqual({ ok: true });
    }
    const eleventh = await takeSeat(admin, {
      formId,
      userId: priya,
      sessionId: `ten-${runId}-p`,
      coEditing: true,
    });
    expect(eleventh).toMatchObject({ ok: false, code: "full", limit: 10 });
    expect(eleventh.ok === false && eleventh.editors).toHaveLength(10);
    // A seat is a lock row; once it lapses the next person gets in.
    await admin
      .from("form_edit_locks")
      .update({ expires_at: new Date(Date.now() - 1000).toISOString() })
      .eq("form_id", formId)
      .eq("session_id", `ten-${runId}-9`);
    expect(
      await takeSeat(admin, {
        formId,
        userId: priya,
        sessionId: `ten-${runId}-p`,
        coEditing: true,
      }),
    ).toEqual({ ok: true });
    await admin.from("form_edit_locks").delete().eq("form_id", formId);
  }, 60_000);
});

describe("part locks and merged commands (P3 spec 50)", () => {
  it("one person per question; Ask to edit moves it after 15 seconds", async () => {
    const take = (userId: string, sessionId: string, action: "take" | "ask") =>
      lockPart(admin, { formId, userId, sessionId, target: "q:q_branch", action });
    // Locks are taken by tabs that hold a seat.
    for (const [userId, sessionId] of [
      [ravi, sid("ravi-1")],
      [ana, sid("ana-1")],
    ]) {
      await takeSeat(admin, { formId, userId, sessionId, coEditing: true });
    }
    expect(await take(ravi, sid("ravi-1"), "take")).toMatchObject({ ok: true });
    const anas = await take(ana, sid("ana-1"), "take");
    expect(anas).toMatchObject({ ok: false, code: "held", holder: "Ravi Kumar" });
    expect(await take(ana, sid("ana-1"), "ask")).toMatchObject({ ok: false });
    // No answer for 15 seconds: the next take moves it.
    await admin
      .from("form_edit_locks")
      .update({ asked_at: new Date(Date.now() - 16_000).toISOString() })
      .eq("form_id", formId)
      .eq("target", "q:q_branch");
    expect(await take(ana, sid("ana-1"), "take")).toMatchObject({ ok: true });
    const locks = await currentLocks(admin, formId);
    expect(locks.find((l) => l.target === "q:q_branch")).toMatchObject({
      userId: ana,
      name: "Ana Fernandes",
    });
    await lockPart(admin, {
      formId,
      userId: ana,
      sessionId: sid("ana-1"),
      target: "q:q_branch",
      action: "release",
    });
  });

  it("Ana's move and Ravi's edit both land", async () => {
    const start = await draft();
    const moved = {
      ...start.schema,
      questions: [
        start.schema.questions[2],
        start.schema.questions[0],
        start.schema.questions[1],
        start.schema.questions[3],
      ].map((x, i) => ({ ...x, order: i })),
    };
    const first = await commit(ana, sid("ana-2"), start.revision, start.schema, moved);
    expect(first).toMatchObject({ ok: true, revision: start.revision + 1 });
    // Ravi's copy is still the old draft.
    const second = await commit(
      ravi,
      sid("ravi-2"),
      start.revision,
      start.schema,
      withLabel(start.schema, "q_course", "Programme"),
    );
    expect(second.ok).toBe(true);
    // He gets the merged draft back, with Ana's move in it.
    expect(second.ok && second.schema?.questions.map((x) => x.id)).toEqual([
      "q_phone",
      "q_name",
      "q_course",
      "q_branch",
    ]);
    const now = await draft();
    expect(now.revision).toBe(start.revision + 2);
    expect(now.schema.questions.find((x) => x.id === "q_course")?.label).toBe(
      "Programme",
    );
    const { data: ops } = await admin
      .from("form_draft_ops")
      .select("rev, user_id, targets")
      .eq("form_id", formId)
      .order("rev");
    expect(ops?.slice(-2).map((o) => o.user_id)).toEqual([ana, ravi]);
    expect(ops?.at(-1)?.targets).toEqual(["q:q_course"]);
    // The commit took Ravi's lock and told the other tabs (the builder
    // shows "Ravi Kumar is editing this question" from this event).
    if (psqlAvailable) {
      const event = sql(
        `select payload::text from realtime.messages
          where topic = 'form-server:${formId}' and event = 'locks'
            and payload ->> 'session' = '${sid("ravi-2")}'
            and payload ->> 'target' = 'q:q_course'
          order by inserted_at desc limit 1`,
      );
      expect(JSON.parse(event)).toMatchObject({
        user: ravi,
        expires_at: expect.any(String),
      });
    }
  });

  it("someone else's part keeps their version; deleting it is refused", async () => {
    const start = await draft();
    // Ravi is editing Course (his save above took the lock).
    const anas = await commit(
      ana,
      sid("ana-3"),
      start.revision,
      start.schema,
      withLabel(start.schema, "q_course", "Course name"),
    );
    expect(anas).toMatchObject({
      ok: false,
      code: "held",
      holder: "Ravi Kumar",
      deleting: false,
    });
    const deleted = {
      ...start.schema,
      questions: start.schema.questions.filter((x) => x.id !== "q_course"),
    };
    const del = await commit(ana, sid("ana-3"), start.revision, start.schema, deleted);
    expect(del).toMatchObject({ ok: false, code: "held", deleting: true });
    expect((await draft()).schema.questions.some((x) => x.id === "q_course")).toBe(true);
    await lockPart(admin, {
      formId,
      userId: ravi,
      sessionId: sid("ravi-2"),
      target: "q:q_course",
      action: "release",
    });
  });

  it("a tab id alone proves nothing: another person can't act for it", async () => {
    const ravis = sid("ravi-own");
    await takeSeat(admin, { formId, userId: ravi, sessionId: ravis, coEditing: true });
    expect(
      await lockPart(admin, {
        formId,
        userId: ravi,
        sessionId: ravis,
        target: "q:q_phone",
        action: "take",
      }),
    ).toMatchObject({ ok: true });
    const start = await draft();
    // Ana copies Ravi's tab id from presence.
    const asRavi = await commitCommands(admin, admin, {
      formId,
      workspaceId,
      draftVersionId: draftId,
      userId: ana,
      sessionId: ravis,
      baseRevision: start.revision,
      commands: diffCommands(
        start.schema,
        withLabel(start.schema, "q_phone", "Hijacked"),
      ),
    });
    expect(asRavi).toMatchObject({ ok: false, code: "no_seat" });
    expect(
      await lockPart(admin, {
        formId,
        userId: ana,
        sessionId: ravis,
        target: "q:q_phone",
        action: "release",
      }),
    ).toMatchObject({ ok: true });
    expect(
      await lockPart(admin, {
        formId,
        userId: ana,
        sessionId: ravis,
        target: "q:q_name",
        action: "take",
      }),
    ).toMatchObject({ ok: false, code: "forbidden" });
    // Her seat can't take over his tab id either, and "leave" leaves his
    // seat and lock where they are.
    expect(
      await takeSeat(admin, { formId, userId: ana, sessionId: ravis, coEditing: true }),
    ).toMatchObject({ ok: false, code: "forbidden" });
    await takeSeat(admin, {
      formId,
      userId: ana,
      sessionId: ravis,
      coEditing: true,
      release: true,
    });
    const { data: still } = await admin
      .from("form_edit_locks")
      .select("target, user_id")
      .eq("form_id", formId)
      .eq("session_id", ravis);
    expect(still?.map((r) => r.target).sort()).toEqual(["q:q_phone", `seat:${ravis}`]);
    expect(still?.every((r) => r.user_id === ravi)).toBe(true);
    await takeSeat(admin, {
      formId,
      userId: ravi,
      sessionId: ravis,
      coEditing: true,
      release: true,
    });
  });

  it("a part someone changed while this tab was offline keeps their version", async () => {
    const start = await draft();
    // Ravi changes Phone, then his lock lapses.
    const ravis = await commit(
      ravi,
      sid("ravi-off"),
      start.revision,
      start.schema,
      withLabel(start.schema, "q_phone", "Mobile number"),
    );
    expect(ravis.ok).toBe(true);
    await admin
      .from("form_edit_locks")
      .delete()
      .eq("form_id", formId)
      .eq("target", "q:q_phone");
    // Ana comes back with a change to Phone made on the older copy.
    const stale = await commit(
      ana,
      sid("ana-off"),
      start.revision,
      start.schema,
      withLabel(withLabel(start.schema, "q_phone", "Phone (old)"), "q_name", "Name"),
    );
    expect(stale).toMatchObject({
      ok: false,
      code: "held",
      conflict: true,
      targets: ["q:q_phone"],
      holder: "Ravi Kumar",
    });
    expect((await draft()).schema.questions.find((x) => x.id === "q_phone")?.label).toBe(
      "Mobile number",
    );
    // A part nobody else touched still goes on the old copy.
    const fine = await commit(
      ana,
      sid("ana-off"),
      start.revision,
      start.schema,
      withLabel(start.schema, "q_name", "Name"),
    );
    expect(fine.ok).toBe(true);
    // Put things back for the tests below.
    const now = await draft();
    await commit(
      ana,
      sid("ana-off"),
      now.revision,
      now.schema,
      withLabel(withLabel(now.schema, "q_name", "Your name"), "q_phone", "Phone"),
    );
    await admin.from("form_edit_locks").delete().eq("form_id", formId);
  });
});

describe("version history (P3 spec 50)", () => {
  it("publishing keeps the draft as a version", async () => {
    const { schema: current } = await draft();
    const { error } = await admin.rpc("publish_form_version", {
      target_form_id: formId,
      compiled_schema: current as unknown as Json,
    });
    expect(error).toBeNull();
    const versions = await listSnapshots(admin, admin, formId);
    expect(versions[0]).toMatchObject({
      kind: "publish",
      publishedVersion: expect.any(Number),
    });
  });

  it("restore copies a version into the draft, and can be undone", async () => {
    const versions = await listSnapshots(admin, admin, formId);
    const published = versions.find((v) => v.kind === "publish")!;
    // A change after publishing.
    const start = await draft();
    const edited = withLabel(start.schema, "q_name", "Full name");
    expect(
      (await commit(priya, sid("priya-1"), start.revision, start.schema, edited)).ok,
    ).toBe(true);
    await lockPart(admin, {
      formId,
      userId: priya,
      sessionId: sid("priya-1"),
      target: "q:q_name",
      action: "release",
    });

    // Restoring, like saving, needs this tab's seat.
    const noSeat = await restoreSnapshot(admin, admin, {
      formId,
      workspaceId,
      draftVersionId: draftId,
      snapshotId: published.id,
      userId: ana,
      sessionId: sid("ana-4"),
    });
    expect(noSeat.ok).toBe(false);
    await takeSeat(admin, {
      formId,
      userId: ana,
      sessionId: sid("ana-4"),
      coEditing: true,
    });
    const restored = await restoreSnapshot(admin, admin, {
      formId,
      workspaceId,
      draftVersionId: draftId,
      snapshotId: published.id,
      userId: ana,
      sessionId: sid("ana-4"),
    });
    expect(restored.ok).toBe(true);
    expect((await draft()).schema.questions.find((x) => x.id === "q_name")?.label).toBe(
      "Your name",
    );
    // Everyone's locks dropped; the restorer holds the form for a moment.
    const locks = await currentLocks(admin, formId);
    expect(locks.map((l) => l.target)).toEqual(["*"]);
    const mid = await draft();
    const blocked = await commit(
      ravi,
      sid("ravi-5"),
      mid.revision,
      mid.schema,
      withLabel(mid.schema, "q_phone", "Mobile"),
    );
    expect(blocked).toMatchObject({ ok: false, code: "held", target: "*" });
    // Undo: the draft from just before is a version of its own.
    const after = await listSnapshots(admin, admin, formId);
    const before = after.find((v) => v.kind === "before_restore")!;
    expect(before).toBeTruthy();
    await admin.from("form_edit_locks").delete().eq("form_id", formId);
    await takeSeat(admin, {
      formId,
      userId: ana,
      sessionId: sid("ana-4"),
      coEditing: true,
    });
    const undone = await restoreSnapshot(admin, admin, {
      formId,
      workspaceId,
      draftVersionId: draftId,
      snapshotId: before.id,
      userId: ana,
      sessionId: sid("ana-4"),
    });
    expect(undone.ok).toBe(true);
    expect((await draft()).schema.questions.find((x) => x.id === "q_name")?.label).toBe(
      "Full name",
    );
    await admin.from("form_edit_locks").delete().eq("form_id", formId);
  });
});

describe("comments and mentions (P3 spec 50)", () => {
  it("a mention is a bell entry and one email per 10 minutes", async () => {
    const sent: OutgoingEmail[] = [];
    const send: Send = async (email) => {
      sent.push(email);
      return { ok: true };
    };
    const first = await addComment(admin, {
      workspaceId,
      formId,
      userId: ana,
      target: "q:q_branch",
      parentId: null,
      body: "@Priya Nair can we add Hinjewadi? It opens in June.",
      send,
    });
    expect(first).toMatchObject({ ok: true, mentioned: 1 });
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toContain(`coedit-priya-nair-${runId}@example.com`);
    expect(sent[0].subject).toContain("Ana Fernandes mentioned you");
    // A reply that mentions her again: a bell entry, no second email yet.
    const reply = await addComment(admin, {
      workspaceId,
      formId,
      userId: ravi,
      target: "q:q_branch",
      parentId: first.ok ? first.id : null,
      body: "@Priya Nair adding it now.",
      send,
    });
    expect(reply).toMatchObject({ ok: true, mentioned: 1 });
    expect(sent).toHaveLength(1);
    const { data: bell } = await admin
      .from("form_comment_mentions")
      .select("id, emailed_at")
      .eq("user_id", priya)
      .eq("form_id", formId);
    expect(bell).toHaveLength(2);
    expect(bell?.filter((m) => m.emailed_at)).toHaveLength(1);
    // Outsiders' names aren't members: no mention.
    const none = await addComment(admin, {
      workspaceId,
      formId,
      userId: ana,
      target: "design",
      parentId: null,
      body: "@Olga Outsider thoughts?",
      send,
    });
    expect(none).toMatchObject({ ok: true, mentioned: 0 });
  });

  it("a deleted question's threads are marked, then pruned after 30 days", async () => {
    const start = await draft();
    const deleted = {
      ...start.schema,
      questions: start.schema.questions.filter((x) => x.id !== "q_branch"),
    };
    expect(
      (await commit(ana, sid("ana-6"), start.revision, start.schema, deleted)).ok,
    ).toBe(true);
    const { data: gone } = await admin
      .from("form_comments")
      .select("id, target_gone_at")
      .eq("form_id", formId)
      .eq("target", "q:q_branch");
    expect(gone?.length).toBeGreaterThan(0);
    expect(gone?.every((c) => c.target_gone_at)).toBe(true);
    await admin
      .from("form_comments")
      .update({ target_gone_at: new Date(Date.now() - 31 * 86_400_000).toISOString() })
      .eq("form_id", formId)
      .eq("target", "q:q_branch");
    await pruneCoediting(admin);
    const { count } = await admin
      .from("form_comments")
      .select("id", { count: "exact", head: true })
      .eq("form_id", formId)
      .eq("target", "q:q_branch");
    expect(count).toBe(0);
  });
});

describe("the form's private channel (P3 spec 50)", () => {
  async function channelOk(userId: string, form: string, topic: string) {
    const minted = mintChannelToken(form, userId, Date.now(), JWT_SECRET)!;
    const client = createClient<Database>(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        auth: { persistSession: false },
        global: { headers: { Authorization: `Bearer ${minted.token}` } },
      },
    );
    const { data, error } = await client.rpc("coedit_channel_ok", { p_topic: topic });
    expect(error).toBeNull();
    return data;
  }

  it("lets the workspace's editors in, and no one else", async () => {
    expect(await channelOk(ravi, formId, `form:${formId}`)).toBe(true);
    expect(await channelOk(outsider, formId, `form:${formId}`)).toBe(false);
    // A token for one form doesn't open another.
    expect(await channelOk(ravi, formId, `form:${crypto.randomUUID()}`)).toBe(false);
  });

  /** Joins through Realtime itself (its policies on realtime.messages). */
  async function join(
    token: string,
    topic: string,
    onEvent?: (event: string) => void,
  ): Promise<{ status: string; channel: RealtimeChannel; leave: () => Promise<void> }> {
    const client = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      { auth: { persistSession: false } },
    );
    await client.realtime.setAuth(token);
    const channel = client.channel(topic, { config: { private: true } });
    if (onEvent) {
      channel.on("broadcast", { event: "*" }, ({ event }) => onEvent(event));
    }
    const status = await new Promise<string>((resolve) => {
      const timer = setTimeout(() => resolve("TIMED_OUT"), 10_000);
      channel.subscribe((s) => {
        if (s === "SUBSCRIBED" || s === "CHANNEL_ERROR" || s === "TIMED_OUT") {
          clearTimeout(timer);
          resolve(s);
        }
      });
    });
    return {
      status,
      channel,
      leave: async () => {
        await client.removeAllChannels();
        client.realtime.disconnect();
      },
    };
  }

  it("Realtime lets members join and refuses outsiders", async () => {
    const token = (user: string, form = formId) =>
      mintChannelToken(form, user, Date.now(), JWT_SECRET)!.token;
    const events: string[] = [];
    const member = await join(token(ravi), `form:${formId}`);
    const server = await join(token(ravi), `form-server:${formId}`, (e) =>
      events.push(e),
    );
    const outsiders = await join(token(outsider), `form:${formId}`);
    const otherForm = await join(token(ravi, crypto.randomUUID()), `form:${formId}`);
    try {
      expect(member.status).toBe("SUBSCRIBED");
      expect(server.status).toBe("SUBSCRIBED");
      expect(outsiders.status).not.toBe("SUBSCRIBED");
      expect(otherForm.status).not.toBe("SUBSCRIBED");
      // The server's lock events come on the listen-only topic.
      await takeSeat(admin, {
        formId,
        userId: ana,
        sessionId: sid("rt"),
        coEditing: true,
      });
      await lockPart(admin, {
        formId,
        userId: ana,
        sessionId: sid("rt"),
        target: "q:q_course",
        action: "take",
      });
      for (let i = 0; i < 50 && !events.includes("locks"); i += 1) {
        await new Promise((r) => setTimeout(r, 100));
      }
      expect(events).toContain("locks");
    } finally {
      await Promise.all([member, server, outsiders, otherForm].map((c) => c.leave()));
      await admin.from("form_edit_locks").delete().eq("form_id", formId);
    }
  }, 30_000);

  it("browsers post cursors, but can't forge the server's events", async () => {
    const token = (user: string) =>
      mintChannelToken(formId, user, Date.now(), JWT_SECRET)!.token;
    const onForm: string[] = [];
    const onServer: string[] = [];
    const listen = await join(token(ravi), `form:${formId}`, (e) => onForm.push(e));
    const listenServer = await join(token(ravi), `form-server:${formId}`, (e) =>
      onServer.push(e),
    );
    const sender = await join(token(ana), `form:${formId}`);
    const forger = await join(token(ana), `form-server:${formId}`);
    try {
      await sender.channel.send({
        type: "broadcast",
        event: "cursor",
        payload: { x: 1 },
      });
      await forger.channel.send({
        type: "broadcast",
        event: "restored",
        payload: { rev: 999999 },
      });
      for (let i = 0; i < 30 && !onForm.includes("cursor"); i += 1) {
        await new Promise((r) => setTimeout(r, 100));
      }
      await new Promise((r) => setTimeout(r, 1000));
      expect(onForm).toContain("cursor");
      expect(onServer).not.toContain("restored");
    } finally {
      await Promise.all([listen, listenServer, sender, forger].map((c) => c.leave()));
    }
  }, 30_000);
});

describe("moving the form to another workspace (P3 spec 50)", () => {
  it("history, comments and ops follow it; locks and outsiders' mentions go", async () => {
    await takeSeat(admin, { formId, userId: ana, sessionId: sid("mv"), coEditing: true });
    await admin.from("forms").update({ workspace_id: otherWorkspaceId }).eq("id", formId);
    for (const table of ["form_snapshots", "form_comments", "form_draft_ops"] as const) {
      const { data } = await admin
        .from(table)
        .select("workspace_id")
        .eq("form_id", formId);
      expect(data?.length).toBeGreaterThan(0);
      expect(data?.every((r) => r.workspace_id === otherWorkspaceId)).toBe(true);
    }
    // Priya isn't in the new workspace: her mentions go.
    const { count: mentions } = await admin
      .from("form_comment_mentions")
      .select("id", { count: "exact", head: true })
      .eq("form_id", formId);
    expect(mentions).toBe(0);
    const { count: locks } = await admin
      .from("form_edit_locks")
      .select("form_id", { count: "exact", head: true })
      .eq("form_id", formId);
    expect(locks).toBe(0);
  });
});
