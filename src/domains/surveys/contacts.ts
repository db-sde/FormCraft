import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import type { Database } from "@/lib/supabase/database.types";
import { readableTitle } from "@/domains/logic/recall-pattern";
import type { QuestionV1 } from "@/domains/forms/schema/v1";
import { getPublishedSchema } from "@/domains/forms/queries";
import { consentParts } from "@/domains/forms/range-consent";
import { isTicked } from "@/domains/forms/toggles";
import { readTable, SourceError } from "@/domains/sources/read";
import "@/domains/connectors/registry";
import {
  cleanEmail,
  CONTACTS_PAGE_SIZE,
  fieldKey,
  MAX_CSV_ROWS,
  MAX_CUSTOM_FIELDS,
  type ContactRow,
} from "./model";

type Client = SupabaseClient<Database>;

/**
 * Contacts and their lists (P3 spec 40). A contact belongs to the
 * workspace (one per email) and can be on many lists. Lists come from a
 * CSV, from past responses or from a connected Google Sheet; the last
 * two are read again before each send (and Sheets once a day). Every
 * write here uses the service role, after the caller checked the member
 * may edit.
 */

const CHUNK = 5_000;

export type ListLimits = { maxPerList: number | null; maxLists: number | null };

export class ContactsError extends Error {}

const listFull = (max: number) =>
  `That's more than ${max.toLocaleString("en-US")} contacts, the most a list can have on your plan.`;

/** Adds contacts to a list in chunks; a list over the plan's size stops
 * with a message (what went in before stays). */
export async function addToList(
  admin: Client,
  workspaceId: string,
  listId: string,
  rows: ContactRow[],
  maxPerList: number | null,
): Promise<{ added: number; already: number }> {
  let added = 0;
  let already = 0;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const { data, error } = await admin.rpc("contacts_import", {
      p_workspace_id: workspaceId,
      p_list_id: listId,
      p_rows: rows.slice(i, i + CHUNK) as never,
      p_max: maxPerList as number,
    });
    if (error) {
      if (error.message.includes("list_full"))
        throw new ContactsError(listFull(maxPerList ?? 0));
      throw error;
    }
    const r = data as { added: number; already: number };
    added += r.added;
    already += r.already;
  }
  return { added, already };
}

/** A new list, if the plan has room for one. */
export async function createList(
  admin: Client,
  input: {
    workspaceId: string;
    userId: string;
    name: string;
    source: "csv" | "responses" | "sheet";
    sourceRef?: unknown;
    fieldNames?: string[];
    maxLists: number | null;
  },
): Promise<string> {
  if (input.maxLists !== null) {
    const { count } = await admin
      .from("contact_lists")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", input.workspaceId);
    if ((count ?? 0) >= input.maxLists) {
      throw new ContactsError(
        `Your plan has ${input.maxLists} lists. Delete one or upgrade for more.`,
      );
    }
  }
  const { data, error } = await admin
    .from("contact_lists")
    .insert({
      workspace_id: input.workspaceId,
      name: input.name.trim().slice(0, 80),
      source: input.source,
      source_ref: (input.sourceRef ?? null) as never,
      field_names: (input.fieldNames ?? []).slice(0, MAX_CUSTOM_FIELDS),
      created_by: input.userId,
      last_synced_at: new Date().toISOString(),
    })
    .select("id")
    .single();
  if (error) throw error;
  return data.id;
}

// ---- From past responses ---------------------------------------------------

export const ResponsesSource = z.object({
  forms: z
    .array(
      z.object({
        formId: z.string().uuid(),
        email: z.string().min(1).max(64),
        name: z.string().min(1).max(64).nullable().optional(),
        consent: z.string().min(1).max(64).nullable().optional(),
      }),
    )
    .min(1)
    .max(10),
});
export type ResponsesSource = z.infer<typeof ResponsesSource>;

/** Questions a list can read: emails, names and consent. */
export function questionChoices(questions: QuestionV1[]) {
  const pick = (types: string[]) =>
    questions
      .filter((q) => types.includes(q.type))
      .map((q) => ({
        id: q.id,
        label: readableTitle(q.label, questions, "Untitled question"),
        type: q.type,
      }));
  return {
    email: pick(["email", "contact_info"]),
    name: pick(["short_text", "contact_info"]),
    consent: pick(["consent", "checkbox", "yes_no"]),
  };
}

function consentGiven(type: string | undefined, value: unknown): boolean {
  if (type === "consent") {
    const parts = consentParts(value);
    if (!parts) return false;
    return typeof parts.optIn === "boolean" ? parts.optIn : parts.acknowledged === true;
  }
  if (type === "yes_no") return value === true;
  return isTicked(value);
}

function emailOf(type: string | undefined, value: unknown): string | null {
  if (type === "contact_info" && value && typeof value === "object")
    return cleanEmail((value as Record<string, unknown>).email);
  return cleanEmail(value);
}

function nameOf(
  type: string | undefined,
  value: unknown,
): { first?: string; last?: string } {
  const text =
    type === "contact_info" && value && typeof value === "object"
      ? (value as Record<string, unknown>).name
      : value;
  if (typeof text !== "string" || !text.trim()) return {};
  const [first, ...rest] = text.trim().split(/\s+/);
  return { first: first?.slice(0, 100), last: rest.join(" ").slice(0, 100) || undefined };
}

/** The contacts a responses source gives now: completed responses with
 * an email (and, with a consent question picked, a tick). */
export async function contactsFromResponses(
  admin: Client,
  workspaceId: string,
  source: ResponsesSource,
): Promise<ContactRow[]> {
  const byEmail = new Map<string, ContactRow>();
  for (const f of source.forms) {
    const { data: form } = await admin
      .from("forms")
      .select("id, workspace_id")
      .eq("id", f.formId)
      .maybeSingle();
    if (!form || form.workspace_id !== workspaceId) continue;
    let questions: QuestionV1[] = [];
    try {
      questions = (await getPublishedSchema(admin, f.formId))?.questions ?? [];
    } catch {
      questions = [];
    }
    const typeOf = (id: string | null | undefined) =>
      id ? questions.find((q) => q.id === id)?.type : undefined;
    const ids = [f.email, f.name, f.consent].filter((x): x is string => Boolean(x));
    // Newest first, so a later answer's name wins.
    let from = 0;
    while (byEmail.size <= MAX_CSV_ROWS) {
      const { data: responses } = await admin
        .from("responses")
        .select("id, answers(question_id, value)")
        .eq("form_id", f.formId)
        .eq("status", "completed")
        .eq("is_preview", false)
        .eq("is_test", false)
        .eq("spam_suspected", false)
        .in("answers.question_id", ids)
        .order("completed_at", { ascending: false })
        .range(from, from + 999);
      if (!responses?.length) break;
      for (const r of responses) {
        const answers = new Map(
          ((r.answers ?? []) as { question_id: string; value: unknown }[]).map((a) => [
            a.question_id,
            a.value,
          ]),
        );
        const email = emailOf(typeOf(f.email), answers.get(f.email));
        if (!email || byEmail.has(email)) continue;
        if (f.consent && !consentGiven(typeOf(f.consent), answers.get(f.consent)))
          continue;
        const name = f.name ? nameOf(typeOf(f.name), answers.get(f.name)) : {};
        byEmail.set(email, {
          email,
          first_name: name.first,
          last_name: name.last,
          fields: {},
        });
      }
      if (responses.length < 1000) break;
      from += 1000;
    }
  }
  return [...byEmail.values()];
}

// ---- From a Google Sheet ---------------------------------------------------

export const SheetSource = z.object({
  connectionId: z.string().uuid(),
  spreadsheetId: z.string().regex(/^[A-Za-z0-9_-]{20,100}$/),
  tab: z.string().min(1).max(100),
  email: z.string().min(1).max(200),
  firstName: z.string().max(200).nullable().optional(),
  lastName: z.string().max(200).nullable().optional(),
  fields: z.array(z.string().min(1).max(200)).max(MAX_CUSTOM_FIELDS).default([]),
});
export type SheetSource = z.infer<typeof SheetSource>;

/** The Sheet's rows as contacts (its header row names the columns). */
export async function contactsFromSheet(
  admin: Client,
  source: SheetSource,
  fetcher?: typeof fetch,
): Promise<ContactRow[]> {
  const table = await readTable(
    admin,
    {
      provider: "google_sheets",
      connection_id: source.connectionId,
      locator: { spreadsheetId: source.spreadsheetId, sheetTitle: source.tab },
    },
    { max: MAX_CSV_ROWS + 1, fetcher },
  );
  const rows: ContactRow[] = [];
  const seen = new Set<string>();
  for (const row of table.rows.slice(0, MAX_CSV_ROWS)) {
    const email = cleanEmail(row[source.email]);
    if (!email || seen.has(email)) continue;
    seen.add(email);
    const text = (key?: string | null) =>
      key ? (row[key] ?? "").trim().slice(0, 100) || undefined : undefined;
    const fields: Record<string, string> = {};
    for (const name of source.fields) {
      const v = (row[name] ?? "").trim().slice(0, 500);
      if (v) fields[fieldKey(name)] = v;
    }
    rows.push({
      email,
      first_name: text(source.firstName),
      last_name: text(source.lastName),
      fields,
    });
  }
  return rows;
}

// ---- Syncing ---------------------------------------------------------------

type ListRow = Pick<
  Database["public"]["Tables"]["contact_lists"]["Row"],
  "id" | "workspace_id" | "source" | "source_ref"
>;

/**
 * Reads a responses or Sheet list's source again: new people join, and
 * people the source no longer has leave the list (not the workspace).
 * A CSV list has nothing to read. A failed read keeps the list as it is.
 */
export async function syncList(
  admin: Client,
  list: ListRow,
  options: { maxPerList: number | null; fetcher?: typeof fetch },
): Promise<
  { ok: true; added: number; removed: number } | { ok: false; message: string }
> {
  if (list.source === "csv") return { ok: true, added: 0, removed: 0 };
  let rows: ContactRow[];
  try {
    if (list.source === "responses") {
      const src = ResponsesSource.safeParse(list.source_ref);
      if (!src.success) throw new ContactsError("This list's forms are missing.");
      rows = await contactsFromResponses(admin, list.workspace_id, src.data);
    } else {
      const src = SheetSource.safeParse(list.source_ref);
      if (!src.success)
        throw new ContactsError("This list's Sheet settings are missing.");
      rows = await contactsFromSheet(admin, src.data, options.fetcher);
    }
  } catch (error) {
    const message =
      error instanceof ContactsError || error instanceof SourceError
        ? error.message
        : "Couldn't read the list's source.";
    await admin
      .from("contact_lists")
      .update({ last_error: message.slice(0, 300) })
      .eq("id", list.id);
    return { ok: false, message };
  }
  try {
    const { added } = await addToList(
      admin,
      list.workspace_id,
      list.id,
      rows,
      options.maxPerList,
    );
    const { data: removed } = await admin.rpc("contacts_list_keep", {
      p_list_id: list.id,
      p_emails: rows.map((r) => r.email),
    });
    await admin
      .from("contact_lists")
      .update({ last_synced_at: new Date().toISOString(), last_error: null })
      .eq("id", list.id);
    return { ok: true, added, removed: removed ?? 0 };
  } catch (error) {
    const message =
      error instanceof ContactsError ? error.message : "Couldn't update the list.";
    await admin
      .from("contact_lists")
      .update({ last_error: message.slice(0, 300) })
      .eq("id", list.id);
    return { ok: false, message };
  }
}

/** Sheet lists, once a day (the cron's share). */
export async function syncDailySheets(
  admin: Client,
  limits: (workspaceId: string) => Promise<number | null>,
  now = Date.now(),
): Promise<number> {
  const { data } = await admin
    .from("contact_lists")
    .select("id, workspace_id, source, source_ref")
    .eq("source", "sheet")
    .or(
      `last_synced_at.is.null,last_synced_at.lt.${new Date(now - 24 * 3600_000).toISOString()}`,
    )
    .limit(10);
  let done = 0;
  for (const list of data ?? []) {
    await syncList(admin, list, { maxPerList: await limits(list.workspace_id) });
    done += 1;
  }
  return done;
}

// ---- Reading -------------------------------------------------------------

export type ListSummary = {
  id: string;
  name: string;
  source: "csv" | "responses" | "sheet";
  size: number;
  fieldNames: string[];
  lastSyncedAt: string | null;
  lastError: string | null;
  createdAt: string;
};

export async function listSummaries(
  db: Client,
  workspaceId: string,
): Promise<ListSummary[]> {
  const { data, error } = await db
    .from("contact_lists")
    .select(
      "id, name, source, field_names, last_synced_at, last_error, created_at, contact_list_members(count)",
    )
    .eq("workspace_id", workspaceId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((l) => ({
    id: l.id,
    name: l.name,
    source: l.source as ListSummary["source"],
    size: (l.contact_list_members as unknown as { count: number }[])[0]?.count ?? 0,
    fieldNames: l.field_names,
    lastSyncedAt: l.last_synced_at,
    lastError: l.last_error,
    createdAt: l.created_at,
  }));
}

export type ContactItem = {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  fields: Record<string, string>;
  status: "active" | "unsubscribed" | "bounced" | "complained";
  statusAt: string | null;
};

export async function listContacts(
  db: Client,
  workspaceId: string,
  options: { listId?: string | null; q?: string; page?: number },
): Promise<{ contacts: ContactItem[]; total: number }> {
  const page = Math.max(1, options.page ?? 1);
  let query = db
    .from("contacts")
    .select(
      options.listId
        ? "id, email, first_name, last_name, fields, status, status_at, contact_list_members!inner(list_id)"
        : "id, email, first_name, last_name, fields, status, status_at",
      { count: "exact" },
    )
    .eq("workspace_id", workspaceId);
  if (options.listId) query = query.eq("contact_list_members.list_id", options.listId);
  const q = options.q?.trim().replace(/[%,()*]/g, "");
  if (q) {
    query = query.or(`email.ilike.%${q}%,first_name.ilike.%${q}%,last_name.ilike.%${q}%`);
  }
  const { data, count, error } = await query
    .order("email")
    .range((page - 1) * CONTACTS_PAGE_SIZE, page * CONTACTS_PAGE_SIZE - 1);
  if (error) throw error;
  return {
    total: count ?? 0,
    contacts: (
      (data ?? []) as unknown as Database["public"]["Tables"]["contacts"]["Row"][]
    ).map((c) => ({
      id: c.id,
      email: c.email,
      firstName: c.first_name,
      lastName: c.last_name,
      fields: (c.fields ?? {}) as Record<string, string>,
      status: c.status as ContactItem["status"],
      statusAt: c.status_at,
    })),
  };
}

/** A hand edit: the field is marked, so imports never overwrite it. */
export async function editContact(
  admin: Client,
  workspaceId: string,
  contactId: string,
  values: { firstName: string | null; lastName: string | null },
): Promise<boolean> {
  const { data: c } = await admin
    .from("contacts")
    .select("first_name, last_name, edited")
    .eq("id", contactId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (!c) return false;
  const edited = new Set(c.edited);
  const first = values.firstName?.trim().slice(0, 100) || null;
  const last = values.lastName?.trim().slice(0, 100) || null;
  if (first !== c.first_name) edited.add("first_name");
  if (last !== c.last_name) edited.add("last_name");
  const { error } = await admin
    .from("contacts")
    .update({ first_name: first, last_name: last, edited: [...edited] })
    .eq("id", contactId)
    .eq("workspace_id", workspaceId);
  return !error;
}

/** All of a list's (or the workspace's) contacts as a CSV. */
export async function contactsCsv(
  admin: Client,
  workspaceId: string,
  listId: string | null,
): Promise<{ csv: string; count: number }> {
  const cell = (v: unknown) => {
    const s = v === null || v === undefined ? "" : String(v);
    const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  const rows: Database["public"]["Tables"]["contacts"]["Row"][] = [];
  for (let from = 0; rows.length < 200_000; from += 1000) {
    let query = admin
      .from("contacts")
      .select(listId ? "*, contact_list_members!inner(list_id)" : "*")
      .eq("workspace_id", workspaceId);
    if (listId) query = query.eq("contact_list_members.list_id", listId);
    const { data } = await query.order("email").range(from, from + 999);
    rows.push(...((data ?? []) as unknown as typeof rows));
    if (!data || data.length < 1000) break;
  }
  const keys = [
    ...new Set(rows.flatMap((r) => Object.keys((r.fields ?? {}) as object))),
  ].sort();
  const lines = [
    ["Email", "First name", "Last name", "Status", ...keys].map(cell).join(","),
    ...rows.map((r) =>
      [
        r.email,
        r.first_name,
        r.last_name,
        r.status,
        ...keys.map((k) => (r.fields as Record<string, unknown>)[k]),
      ]
        .map(cell)
        .join(","),
    ),
  ];
  return { csv: `${lines.join("\n")}\n`, count: rows.length };
}
