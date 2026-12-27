import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  FormSchemaError,
  parseFormSchema,
  schemaErrorMessage,
  validateSemantics,
} from "@/domains/forms/schema/validate";
import { assertBlockLocks } from "@/domains/blocks/queries";
import { hitRateLimit } from "@/domains/abuse";
import { renderEmailHtml } from "@/domains/notifications/email-layout";
import { defaultSender, type Send } from "@/domains/notifications/mailer";
import { workspaceEmailBrand } from "@/domains/notifications/branding";
import { appBaseUrlFor } from "@/domains/white-label/app-host";
import { takeQuota } from "@/domains/billing/quotas";
import { applyCommands, commandTargets, type Command } from "./commands";
import {
  COMMANDS_PER_SECOND,
  COMMENTS_PER_MINUTE,
  COMMENT_MAX,
  MENTION_EMAIL_GAP_MS,
  editorLimit,
  mentionSubject,
  mentionsIn,
  targetLabel,
  type SnapshotKind,
} from "./rules";

type Client = SupabaseClient<Database>;

/** Names to show for people: full name, else the email's first part. */
export async function namesFor(
  admin: Client,
  ids: string[],
): Promise<Map<string, string>> {
  const unique = [...new Set(ids.filter(Boolean))];
  const names = new Map<string, string>();
  if (unique.length === 0) return names;
  const { data } = await admin
    .from("profiles")
    .select("id, full_name, email")
    .in("id", unique);
  for (const p of data ?? []) {
    names.set(p.id, p.full_name?.trim() || p.email?.split("@")[0] || "A teammate");
  }
  return names;
}

async function nameOf(admin: Client, id: string | null | undefined): Promise<string> {
  if (!id) return "Someone";
  return (await namesFor(admin, [id])).get(id) ?? "A teammate";
}

// --- seats and locks ---------------------------------------------------------

export type SeatResult =
  | { ok: true }
  | { ok: false; code: "full" | "forbidden"; editors: string[]; limit: number };

/** Takes or renews this tab's seat (10 people at once on Pro and up, 1
 * below), or gives it up. */
export async function takeSeat(
  admin: Client,
  input: {
    formId: string;
    userId: string;
    sessionId: string;
    coEditing: boolean;
    release?: boolean;
  },
): Promise<SeatResult> {
  const limit = editorLimit(input.coEditing);
  const { data, error } = await admin.rpc("coedit_seat", {
    p_form: input.formId,
    p_user: input.userId,
    p_session: input.sessionId,
    p_limit: limit,
    p_release: input.release ?? false,
  });
  if (error) throw error;
  const r = data as { ok: boolean; code?: "full" | "forbidden"; editors?: string[] };
  if (r.ok) return { ok: true };
  const names = await namesFor(admin, r.editors ?? []);
  return {
    ok: false,
    code: r.code ?? "forbidden",
    editors: (r.editors ?? []).map((id) => names.get(id) ?? "A teammate"),
    limit,
  };
}

export type LockAction = "take" | "renew" | "release" | "ask" | "handover" | "keep";
export type LockResult =
  | { ok: true; expiresAt?: string }
  | {
      ok: false;
      code: "held" | "asked" | "not_held" | "forbidden" | "bad_target";
      holder?: string;
      holderId?: string;
      handoverAt?: string;
    };

/** A part's lock (spec rule 1): taken by the first change, renewed every
 * 10 seconds while in use, released on leaving; Ask to edit, Hand over. */
export async function lockPart(
  admin: Client,
  input: {
    formId: string;
    userId: string;
    sessionId: string;
    target: string;
    action: LockAction;
  },
): Promise<LockResult> {
  const { data, error } = await admin.rpc("coedit_lock", {
    p_form: input.formId,
    p_user: input.userId,
    p_session: input.sessionId,
    p_target: input.target,
    p_action: input.action,
  });
  if (error) throw error;
  const r = data as {
    ok: boolean;
    code?: Exclude<LockResult, { ok: true }>["code"];
    holder?: string;
    expires_at?: string;
    handover_at?: string;
  };
  if (r.ok) return { ok: true, expiresAt: r.expires_at };
  return {
    ok: false,
    code: r.code ?? "held",
    holderId: r.holder,
    holder: r.holder ? await nameOf(admin, r.holder) : undefined,
    handoverAt: r.handover_at,
  };
}

export type LockView = {
  target: string;
  userId: string;
  name: string;
  sessionId: string;
  expiresAt: string;
};

/** Locks held now, with who holds them (seats left out). */
export async function currentLocks(admin: Client, formId: string): Promise<LockView[]> {
  const { data } = await admin
    .from("form_edit_locks")
    .select("target, user_id, session_id, expires_at")
    .eq("form_id", formId)
    .gte("expires_at", new Date().toISOString())
    .not("target", "like", "seat:%");
  const rows = data ?? [];
  const names = await namesFor(
    admin,
    rows.map((r) => r.user_id),
  );
  return rows.map((r) => ({
    target: r.target,
    userId: r.user_id,
    name: names.get(r.user_id) ?? "A teammate",
    sessionId: r.session_id,
    expiresAt: r.expires_at,
  }));
}

// --- commands ----------------------------------------------------------------

export type CommitResult =
  /** `schema`: the stored draft, when other people's changes were merged
   * in (the browser takes it and keeps its own later edits on top). */
  | { ok: true; revision: number; schema?: FormSchemaV1 }
  /** Someone else holds a part this batch changes (or deletes), or
   * changed it after the copy this tab worked on (`conflict`: a lock
   * that lapsed while it was offline): nothing was written. The browser
   * keeps the server's version of `targets` ('*': a restore, all of it)
   * and sends the rest again. */
  | {
      ok: false;
      code: "held";
      target: string;
      targets: string[];
      conflict: boolean;
      holder: string;
      deleting: boolean;
      revision: number;
      schema: FormSchemaV1;
    }
  | {
      ok: false;
      code:
        "no_seat" | "invalid" | "rate_limited" | "not_found" | "forbidden" | "unknown";
      message: string;
    };

/**
 * Applies a batch of commands to the stored draft (spec "How a change is
 * saved"). The merge and the normal save's validation run here; the
 * write, the lock checks and the broadcast happen in one transaction in
 * coedit_commit, which refuses if the draft moved meanwhile, so the
 * merge runs again on the newer draft.
 */
export async function commitCommands(
  admin: Client,
  supabase: Client,
  input: {
    formId: string;
    workspaceId: string;
    draftVersionId: string;
    userId: string;
    sessionId: string;
    baseRevision: number;
    commands: Command[];
  },
): Promise<CommitResult> {
  const limited = await hitRateLimit(
    admin,
    `coedit:cmd:${input.userId}:${input.formId}`,
    COMMANDS_PER_SECOND,
    1000,
  );
  if (!limited.allowed) {
    return { ok: false, code: "rate_limited", message: "Saving too fast. Trying again." };
  }
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const { data: draft } = await admin
      .from("form_versions")
      .select("schema, revision")
      .eq("id", input.draftVersionId)
      .eq("form_id", input.formId)
      .eq("status", "draft")
      .maybeSingle();
    if (!draft) return { ok: false, code: "not_found", message: "Form not found." };
    let merged: FormSchemaV1;
    let stored: FormSchemaV1;
    try {
      stored = parseFormSchema(draft.schema);
      merged = parseFormSchema(applyCommands(stored, input.commands));
      validateSemantics(merged);
      if (merged.questions.some((q) => q.block)) {
        await assertBlockLocks(supabase, input.workspaceId, merged);
      }
    } catch (error) {
      if (error instanceof FormSchemaError) {
        return { ok: false, code: "invalid", message: schemaErrorMessage(error) };
      }
      throw error;
    }
    // A rule's lock is its question's, as stored and as sent.
    const { targets, deleted } = commandTargets(input.commands, stored);
    const { data, error } = await admin.rpc("coedit_commit", {
      p_form: input.formId,
      p_draft: input.draftVersionId,
      p_user: input.userId,
      p_session: input.sessionId,
      p_base: input.baseRevision,
      p_expected_rev: draft.revision,
      p_schema: merged as unknown as Json,
      p_targets: targets,
      p_deleted: deleted,
      p_ops: input.commands as unknown as Json,
    });
    if (error) throw error;
    const r = data as {
      code: string;
      revision?: number;
      target?: string;
      targets?: string[];
      conflict?: boolean;
      holder?: string;
      deleting?: boolean;
    };
    if (r.code === "retry") continue;
    if (r.code === "ok") {
      return {
        ok: true,
        revision: r.revision!,
        // Others changed the draft since this browser's copy.
        ...(draft.revision !== input.baseRevision ? { schema: merged } : {}),
      };
    }
    if (r.code === "held") {
      return {
        ok: false,
        code: "held",
        target: r.target ?? "*",
        targets: r.targets?.length ? r.targets : [r.target ?? "*"],
        conflict: Boolean(r.conflict),
        holder: await nameOf(admin, r.holder),
        deleting: Boolean(r.deleting),
        revision: draft.revision,
        schema: parseFormSchema(draft.schema),
      };
    }
    if (r.code === "no_seat") {
      return {
        ok: false,
        code: "no_seat",
        message: "You're viewing this form. Open it again to edit.",
      };
    }
    if (r.code === "forbidden") {
      return { ok: false, code: "forbidden", message: "You can't edit this form." };
    }
    return { ok: false, code: "not_found", message: "Form not found." };
  }
  return { ok: false, code: "unknown", message: "Busy saving. Trying again." };
}

// --- version history ---------------------------------------------------------

export type SnapshotItem = {
  id: string;
  createdAt: string;
  kind: SnapshotKind;
  publishedVersion: number | null;
  name: string | null;
  editors: string[];
  draftRev: number;
};

/** A version this soon after the form was made is the form as made. */
const NEW_FORM_MS = 10 * 60_000;

export async function listSnapshots(
  supabase: Client,
  admin: Client,
  formId: string,
): Promise<SnapshotItem[]> {
  const { data, error } = await supabase
    .from("form_snapshots")
    .select("id, created_at, kind, published_version, name, editors, draft_rev")
    .eq("form_id", formId)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) throw error;
  const rows = data ?? [];
  const [{ data: published }, { data: form }] = await Promise.all([
    supabase
      .from("form_versions")
      .select("version_number, published_by")
      .eq("form_id", formId)
      .in("status", ["published", "archived"])
      .not("published_at", "is", null)
      .order("version_number", { ascending: true }),
    supabase
      .from("forms")
      .select("created_by, created_at")
      .eq("id", formId)
      .maybeSingle(),
  ]);
  // The first publish is v1, as everywhere else: the stored number also
  // counts the draft's row (QA FC15-24; round-three retest).
  const publishes = new Map(
    (published ?? []).map((v, i) => [
      v.version_number,
      { place: i + 1, by: v.published_by },
    ]),
  );
  // Nobody's edits in it (a new form, or one published as it came): who
  // published it, or who made the form. Otherwise it stays unknown.
  const madeAt = form ? Date.parse(form.created_at) : NaN;
  const editorsOf = (r: (typeof rows)[number]): string[] => {
    if (r.editors?.length) return r.editors;
    const by = r.published_version
      ? publishes.get(r.published_version)?.by
      : Date.parse(r.created_at) - madeAt < NEW_FORM_MS
        ? form?.created_by
        : null;
    return by ? [by] : [];
  };
  const names = await namesFor(admin, rows.flatMap(editorsOf));
  return rows.map((r) => ({
    id: r.id,
    createdAt: r.created_at,
    kind: r.kind as SnapshotKind,
    publishedVersion: r.published_version
      ? (publishes.get(r.published_version)?.place ?? null)
      : null,
    name: r.name,
    // Each person once (round-two retest: the author twice on a
    // "Before restore" entry, whose editors carry the restorer again).
    editors: [
      ...new Set([...new Set(editorsOf(r))].map((id) => names.get(id) ?? "A teammate")),
    ],
    draftRev: r.draft_rev,
  }));
}

/** One version's draft, read with the member's own client (RLS). */
export async function readSnapshot(
  supabase: Client,
  formId: string,
  snapshotId: string,
): Promise<FormSchemaV1 | null> {
  const { data } = await supabase
    .from("form_snapshots")
    .select("draft")
    .eq("id", snapshotId)
    .eq("form_id", formId)
    .maybeSingle();
  if (!data) return null;
  try {
    return parseFormSchema(data.draft);
  } catch {
    return null;
  }
}

export async function nameSnapshot(
  admin: Client,
  input: { formId: string; snapshotId: string; name: string | null; userId: string },
): Promise<boolean> {
  const name = input.name?.trim().slice(0, 80) || null;
  const { data } = await admin
    .from("form_snapshots")
    .update({ name, named_by: name ? input.userId : null })
    .eq("id", input.snapshotId)
    .eq("form_id", input.formId)
    .select("id");
  return Boolean(data?.length);
}

export async function deleteSnapshot(
  admin: Client,
  input: { formId: string; snapshotId: string },
): Promise<boolean> {
  const { data } = await admin
    .from("form_snapshots")
    .delete()
    .eq("id", input.snapshotId)
    .eq("form_id", input.formId)
    .select("id");
  return Boolean(data?.length);
}

export type RestoreResult =
  | { ok: true; revision: number; beforeId: string; snapshotAt: string }
  | { ok: false; message: string };

/** "Restore this version": copied into the draft, not published; the
 * current draft is kept first as "Before restore", so it can be undone. */
export async function restoreSnapshot(
  admin: Client,
  supabase: Client,
  input: {
    formId: string;
    workspaceId: string;
    draftVersionId: string;
    snapshotId: string;
    userId: string;
    sessionId: string;
  },
): Promise<RestoreResult> {
  const { data: snap } = await admin
    .from("form_snapshots")
    .select("draft, created_at")
    .eq("id", input.snapshotId)
    .eq("form_id", input.formId)
    .maybeSingle();
  if (!snap) return { ok: false, message: "That version is gone." };
  let parsed: FormSchemaV1;
  try {
    parsed = parseFormSchema(snap.draft);
    validateSemantics(parsed);
  } catch {
    return {
      ok: false,
      message: "This version can't be restored: it no longer passes the form's checks.",
    };
  }
  // The same shared-block check as every save: an old copy of a locked
  // library block can't come back through a restore.
  if (parsed.questions.some((q) => q.block)) {
    try {
      await assertBlockLocks(supabase, input.workspaceId, parsed);
    } catch (error) {
      if (!(error instanceof FormSchemaError)) throw error;
      return {
        ok: false,
        message: `This version can't be restored: ${schemaErrorMessage(error)}`,
      };
    }
  }
  const { data, error } = await admin.rpc("coedit_restore", {
    p_form: input.formId,
    p_draft: input.draftVersionId,
    p_snapshot: input.snapshotId,
    p_user: input.userId,
    p_session: input.sessionId,
  });
  if (error) throw error;
  const r = data as { code: string; revision?: number; before?: string };
  if (r.code === "ok") {
    return {
      ok: true,
      revision: r.revision!,
      beforeId: r.before!,
      snapshotAt: snap.created_at,
    };
  }
  if (r.code === "held") {
    return {
      ok: false,
      message: "Someone is restoring a version. Try again in a moment.",
    };
  }
  if (r.code === "no_seat") {
    return { ok: false, message: "You're viewing this form. Open it again to edit." };
  }
  return { ok: false, message: "That version couldn't be restored." };
}

// --- comments ----------------------------------------------------------------

export type CommentItem = {
  id: string;
  target: string;
  targetLabel: string | null;
  parentId: string | null;
  authorId: string | null;
  author: string;
  body: string;
  mentions: string[];
  resolvedAt: string | null;
  resolvedBy: string | null;
  targetGoneAt: string | null;
  createdAt: string;
};

export async function listComments(
  supabase: Client,
  admin: Client,
  formId: string,
): Promise<CommentItem[]> {
  const { data, error } = await supabase
    .from("form_comments")
    .select(
      "id, target, target_label, parent_id, author_id, body, mentions, resolved_at, resolved_by, target_gone_at, created_at",
    )
    .eq("form_id", formId)
    .order("created_at", { ascending: true })
    .limit(1000);
  if (error) throw error;
  const rows = data ?? [];
  const names = await namesFor(admin, [
    ...rows.map((r) => r.author_id ?? ""),
    ...rows.map((r) => r.resolved_by ?? ""),
  ]);
  return rows.map((r) => ({
    id: r.id,
    target: r.target,
    targetLabel: r.target_label,
    parentId: r.parent_id,
    authorId: r.author_id,
    author: r.author_id ? (names.get(r.author_id) ?? "A teammate") : "A former teammate",
    body: r.body,
    mentions: r.mentions ?? [],
    resolvedAt: r.resolved_at,
    resolvedBy: r.resolved_by ? (names.get(r.resolved_by) ?? null) : null,
    targetGoneAt: r.target_gone_at,
    createdAt: r.created_at,
  }));
}

export type Member = { userId: string; name: string; email: string };

/** The workspace's members, for @mentions. */
export async function workspaceMembers(
  admin: Client,
  workspaceId: string,
): Promise<Member[]> {
  const { data } = await admin
    .from("workspace_members")
    .select("user_id, profiles(full_name, email)")
    .eq("workspace_id", workspaceId);
  return (data ?? []).map((m) => {
    const p = Array.isArray(m.profiles) ? m.profiles[0] : m.profiles;
    return {
      userId: m.user_id,
      name: p?.full_name?.trim() || p?.email?.split("@")[0] || "A teammate",
      email: p?.email ?? "",
    };
  });
}

export type AddCommentResult =
  { ok: true; id: string; mentioned: number } | { ok: false; message: string };

/** A new thread or a reply, with its @mentions: a bell entry each and an
 * email (at most one per person per form every 10 minutes). */
export async function addComment(
  admin: Client,
  input: {
    workspaceId: string;
    formId: string;
    userId: string;
    target: string;
    parentId: string | null;
    body: string;
    send?: Send | null;
    now?: number;
  },
): Promise<AddCommentResult> {
  const body = input.body.trim();
  if (!body) return { ok: false, message: "Write something first." };
  if (body.length > COMMENT_MAX) {
    return { ok: false, message: `Keep comments under ${COMMENT_MAX} characters.` };
  }
  if (
    !/^(q:|ending:|design$|settings:)/.test(input.target) ||
    input.target.length > 120
  ) {
    return { ok: false, message: "Comments go on a question, an ending or Design." };
  }
  const limited = await hitRateLimit(
    admin,
    `coedit:comment:${input.userId}`,
    COMMENTS_PER_MINUTE,
    60_000,
  );
  if (!limited.allowed) {
    return {
      ok: false,
      message: "That's a lot of comments. Wait a minute and try again.",
    };
  }
  let target = input.target;
  if (input.parentId) {
    const { data: parent } = await admin
      .from("form_comments")
      .select("id, target, parent_id")
      .eq("id", input.parentId)
      .eq("form_id", input.formId)
      .maybeSingle();
    if (!parent || parent.parent_id)
      return { ok: false, message: "That thread is gone." };
    target = parent.target;
  }
  const [{ data: draft }, members] = await Promise.all([
    admin
      .from("form_versions")
      .select("schema")
      .eq("form_id", input.formId)
      .eq("status", "draft")
      .maybeSingle(),
    workspaceMembers(admin, input.workspaceId),
  ]);
  let label: string | null = null;
  try {
    const schema = draft ? parseFormSchema(draft.schema) : null;
    label = describePart(schema, target);
  } catch {
    label = null;
  }
  const mentioned = mentionsIn(body, members).filter((id) => id !== input.userId);
  const { data: row, error } = await admin
    .from("form_comments")
    .insert({
      workspace_id: input.workspaceId,
      form_id: input.formId,
      target,
      target_label: label,
      parent_id: input.parentId,
      author_id: input.userId,
      body,
      mentions: mentioned,
    })
    .select("id")
    .single();
  if (error) throw error;
  if (mentioned.length > 0) {
    await admin.from("form_comment_mentions").insert(
      mentioned.map((userId) => ({
        workspace_id: input.workspaceId,
        form_id: input.formId,
        comment_id: row.id,
        user_id: userId,
      })),
    );
    await sendMentionEmails(admin, {
      formId: input.formId,
      send: input.send,
      now: input.now,
    }).catch(() => 0);
  }
  return { ok: true, id: row.id, mentioned: mentioned.length };
}

/** "Question 4 · Which branch suits you?" */
function describePart(schema: FormSchemaV1 | null, target: string): string | null {
  const where = targetLabel(target, schema);
  if (target.startsWith("q:")) {
    const q = schema?.questions.find((x) => x.id === target.slice(2));
    return q ? `${where} · ${q.label}`.slice(0, 300) : where;
  }
  return where.slice(0, 300);
}

/** Resolve (or reopen) a thread: it's hidden from the panel. */
export async function resolveThread(
  admin: Client,
  input: { formId: string; commentId: string; userId: string; resolved: boolean },
): Promise<boolean> {
  const { data } = await admin
    .from("form_comments")
    .update(
      input.resolved
        ? { resolved_at: new Date().toISOString(), resolved_by: input.userId }
        : { resolved_at: null, resolved_by: null },
    )
    .eq("id", input.commentId)
    .eq("form_id", input.formId)
    .is("parent_id", null)
    .select("id");
  return Boolean(data?.length);
}

/** Deletes one's own comment (a thread goes with its replies). */
export async function deleteComment(
  admin: Client,
  input: { formId: string; commentId: string; userId: string },
): Promise<boolean> {
  const { data } = await admin
    .from("form_comments")
    .delete()
    .eq("id", input.commentId)
    .eq("form_id", input.formId)
    .eq("author_id", input.userId)
    .select("id");
  return Boolean(data?.length);
}

/**
 * Mention emails: for each person and form with mentions not yet
 * emailed, one email if none went to them for that form in the last 10
 * minutes; otherwise they wait for the once-a-minute job. Returns how
 * many emails went.
 */
export async function sendMentionEmails(
  admin: Client,
  options: { formId?: string; send?: Send | null; now?: number } = {},
): Promise<number> {
  const send = options.send === undefined ? defaultSender() : options.send;
  const now = options.now ?? Date.now();
  let query = admin
    .from("form_comment_mentions")
    .select("id, form_id, user_id, workspace_id, comment_id, created_at")
    .is("emailed_at", null)
    .gte("created_at", new Date(now - 7 * 86_400_000).toISOString())
    .order("created_at", { ascending: true })
    .limit(500);
  if (options.formId) query = query.eq("form_id", options.formId);
  const { data: pending } = await query;
  const groups = new Map<string, NonNullable<typeof pending>>();
  for (const m of pending ?? []) {
    const key = `${m.user_id}:${m.form_id}`;
    groups.set(key, [...(groups.get(key) ?? []), m]);
  }
  let sent = 0;
  for (const list of groups.values()) {
    const { user_id: userId, form_id: formId, workspace_id: workspaceId } = list[0];
    const { data: last } = await admin
      .from("form_comment_mentions")
      .select("emailed_at")
      .eq("user_id", userId)
      .eq("form_id", formId)
      .not("emailed_at", "is", null)
      .order("emailed_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (last?.emailed_at && now - Date.parse(last.emailed_at) < MENTION_EMAIL_GAP_MS)
      continue;
    // Claim them, so two runs don't both send.
    const stamp = new Date(now).toISOString();
    const { data: claimed } = await admin
      .from("form_comment_mentions")
      .update({ emailed_at: stamp })
      .in(
        "id",
        list.map((m) => m.id),
      )
      .is("emailed_at", null)
      .select("id, comment_id");
    if (!claimed?.length || !send) continue;
    const [{ data: person }, { data: form }, { data: comments }] = await Promise.all([
      admin.from("profiles").select("email").eq("id", userId).maybeSingle(),
      admin.from("forms").select("title").eq("id", formId).maybeSingle(),
      admin
        .from("form_comments")
        .select("author_id, body, target_label, target, parent_id")
        .in(
          "id",
          claimed.map((c) => c.comment_id),
        ),
    ]);
    if (!person?.email || !comments?.length) continue;
    if (!(await takeQuota(admin, workspaceId, "emails", 1))) continue;
    const names = await namesFor(
      admin,
      comments.map((c) => c.author_id ?? ""),
    );
    const first = comments[0];
    const author = (first.author_id && names.get(first.author_id)) || "A teammate";
    const where = (first.target_label ?? "a question").split(" · ")[0];
    const title = form?.title || "Untitled form";
    const subject =
      comments.length === 1
        ? mentionSubject(author, where, title)
        : `${comments.length} new mentions on ${title}`;
    const body = comments
      .map(
        (c) =>
          `${(c.author_id && names.get(c.author_id)) || "A teammate"} on ${
            (c.target_label ?? "a question").split(" · ")[0]
          }: “${c.body.slice(0, 300)}”`,
      )
      .join("\n\n");
    const base = await appBaseUrlFor(admin, workspaceId);
    const url = `${base}/forms/${formId}/comments?target=${encodeURIComponent(first.target)}`;
    const { brand, fromName, from } = await workspaceEmailBrand(admin, workspaceId);
    const result = await send({
      to: [person.email],
      subject,
      html: renderEmailHtml({
        tag: "Mentioned",
        tagColor: "#e3eaf3",
        title: subject,
        body,
        button: { label: "Open the comments", href: url },
        fine: "You're getting this because a teammate @mentioned you in the form builder. Comments never show on the live form.",
        brand,
      }),
      text: [subject, "", body, "", `Open the comments: ${url}`].join("\n"),
      fromName,
      from,
      idempotencyKey: `mention-${userId}-${formId}-${stamp}`,
    });
    if (result.ok) sent += 1;
  }
  return sent;
}

export type MentionItem = {
  id: string;
  formId: string;
  formTitle: string;
  commentId: string;
  target: string;
  where: string;
  author: string;
  body: string;
  createdAt: string;
  read: boolean;
};

/** The bell: this person's mentions in a workspace, newest first. */
export async function listMyMentions(
  supabase: Client,
  admin: Client,
  workspaceId: string,
  userId: string,
): Promise<MentionItem[]> {
  const { data } = await supabase
    .from("form_comment_mentions")
    .select(
      "id, form_id, comment_id, created_at, read_at, forms(title), form_comments(author_id, body, target, target_label)",
    )
    .eq("workspace_id", workspaceId)
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(30);
  const rows = data ?? [];
  const one = <T>(v: T | T[] | null): T | null => (Array.isArray(v) ? (v[0] ?? null) : v);
  const names = await namesFor(
    admin,
    rows.map((r) => one(r.form_comments)?.author_id ?? ""),
  );
  return rows.map((r) => {
    const c = one(r.form_comments);
    return {
      id: r.id,
      formId: r.form_id,
      formTitle: one(r.forms)?.title ?? "A form",
      commentId: r.comment_id,
      target: c?.target ?? "",
      where: (c?.target_label ?? "a question").split(" · ")[0],
      author: (c?.author_id && names.get(c.author_id)) || "A teammate",
      body: c?.body ?? "",
      createdAt: r.created_at,
      read: r.read_at !== null,
    };
  });
}

export async function markMentionsRead(
  admin: Client,
  userId: string,
  ids: string[],
): Promise<void> {
  if (ids.length === 0) return;
  await admin
    .from("form_comment_mentions")
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", userId)
    .in("id", ids)
    .is("read_at", null);
}

/** Nightly (retention cron). */
export async function pruneCoediting(admin: Client): Promise<Record<string, unknown>> {
  const { data, error } = await admin.rpc("coedit_prune");
  if (error) throw error;
  return (data ?? {}) as Record<string, unknown>;
}
