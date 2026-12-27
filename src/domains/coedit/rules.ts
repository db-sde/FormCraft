import { parseFormSchema } from "@/domains/forms/schema/validate";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { questionNumbers } from "@/domains/forms/question-numbers";
import { readableRecall, readableTitle } from "@/domains/logic/recall-pattern";
import { endingTitleFor } from "@/domains/quiz/outcomes";
import { sameJson } from "./commands";

/** Co-editing rules (P3 spec 50) that don't need a server. */

/** A lock lasts 30 seconds and is renewed every 10 while in use. */
export const LOCK_LEASE_MS = 30_000;
export const LOCK_RENEW_MS = 10_000;
/** "Ask to edit": the lock moves after 15 seconds without an answer. */
export const HANDOVER_AFTER_MS = 15_000;
/** People who can edit a form at once (Pro and up); 1 below Pro. */
export const MAX_EDITORS = 10;
/** Commands are sent at most every 400 ms while typing. */
export const COMMAND_INTERVAL_MS = 400;
/** Rate limits: commands a second, comments a minute (per person). */
export const COMMANDS_PER_SECOND = 10;
export const COMMENTS_PER_MINUTE = 30;
/** Live cursors: 10 a second at most, faded after 5 idle seconds. */
export const CURSOR_INTERVAL_MS = 100;
export const CURSOR_FADE_MS = 5_000;
/** One mention email per person per form every 10 minutes at most. */
export const MENTION_EMAIL_GAP_MS = 10 * 60_000;
/** Faces in the pill bar before "+3". */
export const MAX_FACES = 4;
export const COMMENT_MAX = 2000;

/** People who may edit at once on a plan with or without co-editing. */
export function editorLimit(coEditing: boolean): number {
  return coEditing ? MAX_EDITORS : 1;
}

/** 8 colours, in join order; never the brand vermilion. */
export const PRESENCE_COLOURS = [
  "#2F6FB2",
  "#7A4BC4",
  "#1F8A70",
  "#B26B00",
  "#C23B7A",
  "#0E7C86",
  "#5A6B1F",
  "#8A4F2F",
] as const;

export type PresenceEntry = {
  userId: string;
  sessionId: string;
  name: string;
  /** When this tab joined (ms): colours go in join order. */
  joinedAt: number;
  /** A question id, "design", "settings:{section}" or "ending:{id}". */
  selected: string | null;
  /** "view": the 11th person (or anyone without a seat). */
  mode: "edit" | "view";
};

export type Person = {
  userId: string;
  name: string;
  initials: string;
  colour: string;
  sessions: string[];
  selected: string[];
  mode: "edit" | "view";
};

/** "Ravi Kumar" → "RK"; one word → its first two letters. */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] || name;
}

/**
 * Presence entries (one per tab) as people: one face per person, with a
 * colour by the order they first joined. Two tabs of one person are one
 * face (spec edge case).
 */
export function peopleFrom(entries: PresenceEntry[]): Person[] {
  const sorted = [...entries].sort(
    (a, b) => a.joinedAt - b.joinedAt || a.sessionId.localeCompare(b.sessionId),
  );
  const people = new Map<string, Person>();
  for (const e of sorted) {
    const existing = people.get(e.userId);
    if (existing) {
      existing.sessions.push(e.sessionId);
      if (e.selected && !existing.selected.includes(e.selected)) {
        existing.selected.push(e.selected);
      }
      if (e.mode === "edit") existing.mode = "edit";
      continue;
    }
    people.set(e.userId, {
      userId: e.userId,
      name: e.name,
      initials: initialsOf(e.name),
      colour: PRESENCE_COLOURS[people.size % PRESENCE_COLOURS.length],
      sessions: [e.sessionId],
      selected: e.selected ? [e.selected] : [],
      mode: e.mode,
    });
  }
  return [...people.values()];
}

/** The faces shown and how many more ("+3"). */
export function faceStack<T>(people: T[], max = MAX_FACES): { shown: T[]; more: number } {
  if (people.length <= max) return { shown: people, more: 0 };
  return { shown: people.slice(0, max), more: people.length - max };
}

/** Whether this tab may edit: fewer than `limit` other people already
 * hold a seat (the server has the last word). */
export function seatFree(
  others: { userId: string; mode: "edit" | "view" }[],
  me: string,
  limit: number,
): boolean {
  const editing = new Set(others.filter((o) => o.mode === "edit").map((o) => o.userId));
  if (editing.has(me)) return true;
  return editing.size < limit;
}

export const fullMessage = (limit: number) =>
  limit === 1
    ? "Someone else is editing this form. You can view it. Editing together is on Pro and up."
    : `${limit} people are editing this form. You can view it and comment.`;

/** How a part reads in words: "Question 4", "Design", "the welcome screen". */
export function targetLabel(target: string, schema: FormSchemaV1 | null): string {
  if (target === "design") return "Design";
  if (target === "*") return "the whole form";
  if (target.startsWith("settings:")) {
    const key = target.slice("settings:".length);
    const names: Record<string, string> = {
      meta: "Settings",
      rules: "Logic",
      logic: "Logic",
      translations: "Translations",
      calculations: "Calculations",
      outcomes: "Outcomes",
      variables: "Variables",
      hiddenFields: "Hidden fields",
    };
    return names[key] ?? "Settings";
  }
  if (target.startsWith("ending:")) {
    const id = target.slice("ending:".length);
    const ending = schema?.endings.find((e) => e.id === id);
    return ending
      ? `Ending · ${readableTitle(ending.title, schema?.questions ?? [], "")}`
      : "An ending";
  }
  if (target.startsWith("q:")) {
    const id = target.slice(2);
    const q = schema?.questions.find((x) => x.id === id);
    if (!q) return "A question";
    if (q.type === "welcome_screen") return "the welcome screen";
    const n = questionNumbers(schema?.questions ?? []).get(id);
    return n ? `Question ${n}` : "A question";
  }
  return "this part";
}

export const editingMessage = (holder: string, what = "this question") =>
  `${holder} is editing ${what}`;

export const deleteRefusedMessage = (holder: string) =>
  `${holder} is editing this question. Try again when they're done.`;

export const conflictMessage = (holder: string) =>
  `${holder} changed this question while you were offline. Your text is below so you can copy it.`;

/** The text someone had typed in a part, for the conflict message. */
export function typedText(schema: FormSchemaV1, target: string): string {
  if (target.startsWith("q:")) {
    const q = schema.questions.find((x) => x.id === target.slice(2));
    return [q?.label, q?.description].filter(Boolean).join("\n\n");
  }
  if (target.startsWith("ending:")) {
    const e = schema.endings.find((x) => x.id === target.slice("ending:".length));
    return [e?.title, e?.description].filter(Boolean).join("\n\n");
  }
  if (target === "settings:meta") {
    return [schema.meta.title, schema.meta.description].filter(Boolean).join("\n\n");
  }
  return "";
}

// --- comments ---------------------------------------------------------------

export type Mentionable = { userId: string; name: string };

/**
 * Who a comment mentions: "@Priya Nair" for each member whose full name
 * follows an @ (longest names first, so "@Ana Fernandes" isn't "@Ana").
 */
export function mentionsIn(body: string, members: Mentionable[]): string[] {
  const found = new Set<string>();
  const lower = body.toLowerCase();
  const byLength = [...members]
    .filter((m) => m.name.trim())
    .sort((a, b) => b.name.length - a.name.length);
  let i = lower.indexOf("@");
  while (i !== -1) {
    const rest = lower.slice(i + 1);
    const match = byLength.find((m) => {
      const name = m.name.trim().toLowerCase();
      if (!rest.startsWith(name)) return false;
      const after = rest.charAt(name.length);
      return after === "" || !/[\p{L}\p{N}]/u.test(after);
    });
    if (match) found.add(match.userId);
    i = lower.indexOf("@", i + 1);
  }
  return [...found];
}

/** Splits a comment into text and @mention pieces, for showing it. */
export function commentPieces(
  body: string,
  names: string[],
): { text: string; mention: boolean }[] {
  const sorted = [...names].filter(Boolean).sort((a, b) => b.length - a.length);
  const out: { text: string; mention: boolean }[] = [];
  let buffer = "";
  let i = 0;
  while (i < body.length) {
    if (body[i] === "@") {
      const name = sorted.find(
        (n) => body.slice(i + 1, i + 1 + n.length).toLowerCase() === n.toLowerCase(),
      );
      if (name) {
        if (buffer) out.push({ text: buffer, mention: false });
        buffer = "";
        out.push({ text: body.slice(i, i + 1 + name.length), mention: true });
        i += 1 + name.length;
        continue;
      }
    }
    buffer += body[i];
    i += 1;
  }
  if (buffer) out.push({ text: buffer, mention: false });
  return out;
}

/** The @word being typed at the end of a draft comment, if any. */
export function mentionQuery(draft: string): string | null {
  const m = /(^|\s)@([\p{L}\p{N}][\p{L}\p{N} .'-]{0,30})?$/u.exec(draft);
  if (!m) return null;
  return (m[2] ?? "").trimStart();
}

/** Whether a mention email may go now: none to this person for this form
 * in the last 10 minutes. */
export function mentionEmailDue(lastEmailedAt: number | null, now: number): boolean {
  return lastEmailedAt === null || now - lastEmailedAt >= MENTION_EMAIL_GAP_MS;
}

export const mentionSubject = (author: string, where: string, form: string) =>
  `${author} mentioned you on ${where} of ${form}`;

// --- version history ---------------------------------------------------------

export type SnapshotKind = "publish" | "auto" | "before_restore";

/** Days unnamed versions are kept, by plan limit (null = for ever). */
export function keptDaysText(days: number | null, planName: string): string {
  if (days === null) return `${planName} keeps every version.`;
  const span = days >= 365 ? "1 year" : `${days} days`;
  return `${planName} keeps ${span}. Named versions are kept until you delete them.`;
}

/** The label under a version: "Published · v14", "Before restore",
 * "Named: Before fee changes". */
export function snapshotLabel(s: {
  kind: SnapshotKind;
  publishedVersion: number | null;
  name: string | null;
}): string | null {
  if (s.name) return `Named: ${s.name}`;
  if (s.kind === "publish")
    return s.publishedVersion ? `Published · v${s.publishedVersion}` : "Published";
  if (s.kind === "before_restore") return "Before restore";
  return null;
}

export type DiffStatus = "same" | "added" | "changed" | "removed";
export type DiffRow = {
  id: string;
  kind: "question" | "ending";
  type: string;
  title: string;
  number: number | null;
  status: DiffStatus;
  /** "title was “Course”", "description changed", "settings changed". */
  note: string | null;
};

function changeNote(before: Record<string, unknown>, after: Record<string, unknown>) {
  const titleKey = "label" in after || "label" in before ? "label" : "title";
  if (before[titleKey] !== after[titleKey]) {
    return `title was “${String(before[titleKey] ?? "")}”`;
  }
  if ((before.description ?? "") !== (after.description ?? ""))
    return "description changed";
  return "settings changed";
}

/** A draft as it's stored. The builder's own copy of a question just added
 * leaves out the defaults that saving fills in ("Other" off, say), which
 * would read as a change nobody made (round-four retest). */
function asStored(schema: FormSchemaV1): FormSchemaV1 {
  try {
    return parseFormSchema(schema);
  } catch {
    // Not ready to save yet: compared as it is.
    return schema;
  }
}

/**
 * A version compared with the current draft: each question and ending
 * in draft order, Added (only in the draft), Changed, or Removed (only
 * in the version; responses to it stay). Question ids are stable, so
 * this is by id, never by position.
 */
export function compareWithDraft(
  versionSchema: FormSchemaV1,
  draftSchema: FormSchemaV1,
): DiffRow[] {
  const version = asStored(versionSchema);
  const draft = asStored(draftSchema);
  const numbers = questionNumbers(draft.questions);
  const oldNumbers = questionNumbers(version.questions);
  const rows: DiffRow[] = [];
  const oldQ = new Map(version.questions.map((q) => [q.id, q]));
  const newIds = new Set(draft.questions.map((q) => q.id));
  const strip = (q: object) => ({ ...q, order: 0 });
  // Removed questions go where they were, after the one before them.
  const removedAfter = new Map<string | null, DiffRow[]>();
  version.questions.forEach((q, i) => {
    if (newIds.has(q.id)) return;
    let prev: string | null = null;
    for (let j = i - 1; j >= 0; j -= 1) {
      if (newIds.has(version.questions[j].id)) {
        prev = version.questions[j].id;
        break;
      }
    }
    const list = removedAfter.get(prev) ?? [];
    list.push({
      id: q.id,
      kind: "question",
      type: q.type,
      title: readableRecall(q.label.trim(), version.questions),
      number: oldNumbers.get(q.id) ?? null,
      status: "removed",
      note: null,
    });
    removedAfter.set(prev, list);
  });
  rows.push(...(removedAfter.get(null) ?? []));
  for (const q of draft.questions) {
    const before = oldQ.get(q.id);
    const status: DiffStatus = !before
      ? "added"
      : sameJson(strip(before), strip(q))
        ? "same"
        : "changed";
    rows.push({
      id: q.id,
      kind: "question",
      type: q.type,
      title: readableRecall(q.label.trim(), draft.questions),
      number: numbers.get(q.id) ?? null,
      status,
      note:
        status === "changed" && before
          ? changeNote(
              before as unknown as Record<string, unknown>,
              q as unknown as Record<string, unknown>,
            )
          : null,
    });
    rows.push(...(removedAfter.get(q.id) ?? []));
  }
  const oldE = new Map(version.endings.map((e) => [e.id, e]));
  const newE = new Set(draft.endings.map((e) => e.id));
  for (const e of draft.endings) {
    const before = oldE.get(e.id);
    const status: DiffStatus = !before
      ? "added"
      : sameJson(before, e)
        ? "same"
        : "changed";
    rows.push({
      id: e.id,
      kind: "ending",
      type: "ending",
      title: readableRecall(endingTitleFor(draft, e).trim(), draft.questions),
      number: null,
      status,
      note:
        status === "changed" && before
          ? changeNote(
              before as unknown as Record<string, unknown>,
              e as unknown as Record<string, unknown>,
            )
          : null,
    });
  }
  for (const e of version.endings) {
    if (newE.has(e.id)) continue;
    rows.push({
      id: e.id,
      kind: "ending",
      type: "ending",
      title: readableRecall(endingTitleFor(version, e).trim(), version.questions),
      number: null,
      status: "removed",
      note: null,
    });
  }
  return rows;
}

export function diffCounts(rows: DiffRow[]): Record<Exclude<DiffStatus, "same">, number> {
  return {
    added: rows.filter((r) => r.status === "added").length,
    changed: rows.filter((r) => r.status === "changed").length,
    removed: rows.filter((r) => r.status === "removed").length,
  };
}

/** "Today", "Yesterday" or "12 Dec", for grouping versions by day. */
export function dayLabel(iso: string, now: number, timeZone?: string): string {
  const fmt = (t: number) =>
    new Intl.DateTimeFormat("en-CA", { timeZone, dateStyle: "short" }).format(t);
  const day = fmt(Date.parse(iso));
  if (day === fmt(now)) return "Today";
  if (day === fmt(now - 86_400_000)) return "Yesterday";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    day: "numeric",
    month: "short",
  }).format(Date.parse(iso));
}

/** "12 Dec, 4:10 PM" (or "Today, 11:20 AM"). */
export function versionTime(iso: string, now: number, timeZone?: string): string {
  const time = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  }).format(Date.parse(iso));
  return `${dayLabel(iso, now, timeZone)}, ${time}`;
}

export const restoredMessage = (who: string, when: string) =>
  `${who} restored the version from ${when}`;
