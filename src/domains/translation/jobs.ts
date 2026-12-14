import "server-only";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type { Entitlements } from "@/domains/billing/entitlements";
import { AI_OUT_OF_CREDITS } from "@/domains/ai/errors";
import { beginAi, refundAiCredits } from "@/domains/ai/gateway";
import { getDraftForEdit } from "@/domains/forms/queries";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  charactersOf,
  creditsFor,
  currentTranslation,
  isEmailKey,
  linesToFill,
  refillLabel,
  rowKey,
  translationUnits,
  type ConfirmationEmailText,
  type TranslationRow,
  type TranslationUnit,
} from "@/domains/forms/translation-units";
import { getConfirmationSettings } from "@/domains/notifications/confirmation";
import {
  BATCH_CHARACTERS,
  BATCH_LINES,
  translateLines,
  type GlossaryEntry,
  type Tone,
} from "./translate";

/**
 * AI translation runs (P2 spec 10). A run is a translation_jobs row: the
 * lines to do, in order, and how far it got. The builder asks for one
 * batch at a time while it's open; each batch is charged for what it
 * translated, after the fact in effect (credits taken for a batch the
 * model then fails are given back). Lines go to form_translations; the
 * builder copies them into the draft, which goes live on Publish.
 *
 * `supabase` is the signed-in user's client (row-level security decides
 * who may read and write translations); `admin` charges credits and keeps
 * the job row.
 */
type Client = SupabaseClient<Database>;

export const GLOSSARY_MAX = 50;

export const TranslationOptions = z.object({
  tone: z.enum(["match", "formal", "friendly"]),
  fill: z.enum(["gaps", "all"]),
  glossary: z
    .array(
      z.object({ term: z.string().trim().max(100), say: z.string().trim().max(100) }),
    )
    .max(GLOSSARY_MAX),
});
export type TranslationOptions = z.infer<typeof TranslationOptions>;

export type JobView = {
  id: string;
  status: "queued" | "running" | "done" | "failed" | "cancelled";
  stopReason: "credits" | "ai" | null;
  langs: string[];
  total: number;
  done: number;
  perLang: Record<string, { total: number; done: number }>;
  creditsUsed: number;
  creditsEstimated: number;
  /** Someone is running a batch right now. */
  busy: boolean;
};

type JobRow = Database["public"]["Tables"]["translation_jobs"]["Row"];
type Item = { lang: string; key: string };

export function jobView(row: JobRow): JobView {
  const items = (row.items as Item[]) ?? [];
  const perLang: JobView["perLang"] = {};
  items.forEach((item, i) => {
    const entry = (perLang[item.lang] ??= { total: 0, done: 0 });
    entry.total += 1;
    if (i < row.done) entry.done += 1;
  });
  return {
    id: row.id,
    status: row.status as JobView["status"],
    stopReason: (row.stop_reason as JobView["stopReason"]) ?? null,
    langs: row.langs,
    total: items.length,
    done: Math.min(row.done, items.length),
    perLang,
    creditsUsed: row.credits_used,
    creditsEstimated: row.credits_estimated,
    busy: !!row.lease_until && Date.parse(row.lease_until) > Date.now(),
  };
}

export type CreditsInfo = {
  /** Null: no monthly limit. */
  left: number | null;
  /** The first day of next month (UTC), when credits refill. */
  refillsOn: string;
};

export async function creditsInfo(
  admin: Client,
  workspaceId: string,
  entitlements: Entitlements,
  now = new Date(),
): Promise<CreditsInfo> {
  const refillsOn = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1))
    .toISOString()
    .slice(0, 10);
  const limit = entitlements.ai_credits_per_month;
  if (limit === null) return { left: null, refillsOn };
  const { data, error } = await admin.rpc("pooled_usage", {
    p_workspace_id: workspaceId,
    p_metric: "ai_credits",
  });
  if (error) throw error;
  return { left: Math.max(0, limit - Number(data ?? 0)), refillsOn };
}

type Loaded = {
  schema: FormSchemaV1;
  email: ConfirmationEmailText | null;
  units: TranslationUnit[];
  rows: TranslationRow[];
  rowMap: Map<string, TranslationRow>;
};

/** The saved draft, the confirmation email and what's on record. Null
 * when the form isn't this workspace's. */
async function load(
  supabase: Client,
  formId: string,
  workspaceId: string,
): Promise<Loaded | null> {
  const draft = await getDraftForEdit(supabase, formId, workspaceId);
  if (!draft) return null;
  const [settings, { data: rows, error }] = await Promise.all([
    getConfirmationSettings(supabase, formId),
    supabase
      .from("form_translations")
      .select("lang, key, text, source_text, origin, locked, needs_look, look_reason")
      .eq("form_id", formId),
  ]);
  if (error) throw error;
  const email = settings.enabled
    ? { subject: settings.subject, body: settings.body, ctaLabel: settings.ctaLabel }
    : null;
  const list = (rows ?? []) as TranslationRow[];
  return {
    schema: draft.schema,
    email,
    units: translationUnits(draft.schema, email),
    rows: list,
    rowMap: new Map(list.map((r) => [rowKey(r.lang, r.key), r])),
  };
}

function otherLanguages(schema: FormSchemaV1): string[] {
  const base = schema.languages?.default ?? "en";
  return (schema.languages?.others ?? []).filter((l) => l !== base);
}

export type TranslationState = {
  rows: TranslationRow[];
  job: JobView | null;
  credits: CreditsInfo;
  options: { tone: Tone; glossary: GlossaryEntry[] };
  email: ConfirmationEmailText | null;
};

/**
 * What the builder's Languages view needs. On the way, translations typed
 * before AI translation existed are put on record (as the owner's own,
 * locked, made from today's text), and lines whose question or ending is
 * gone are deleted.
 */
export async function loadTranslationState(
  supabase: Client,
  admin: Client,
  input: { formId: string; workspaceId: string; entitlements: Entitlements },
): Promise<TranslationState | null> {
  const loaded = await load(supabase, input.formId, input.workspaceId);
  if (!loaded) return null;
  const { schema, units, rowMap } = loaded;
  const now = new Date().toISOString();

  const adopt: Database["public"]["Tables"]["form_translations"]["Insert"][] = [];
  for (const lang of otherLanguages(schema)) {
    for (const unit of units) {
      if (isEmailKey(unit.key) || rowMap.has(rowKey(lang, unit.key))) continue;
      const value = currentTranslation(schema, lang, unit.key, undefined);
      if (!value.trim()) continue;
      adopt.push({
        form_id: input.formId,
        lang,
        key: unit.key,
        text: value,
        source_text: unit.text,
        origin: "human",
        locked: true,
        updated_at: now,
      });
    }
  }
  if (adopt.length) {
    const { error } = await supabase
      .from("form_translations")
      .upsert(adopt, { onConflict: "form_id,lang,key", ignoreDuplicates: true });
    if (error) throw error;
  }

  const known = new Set(units.map((u) => u.key));
  const gone = loaded.rows.filter((r) => !isEmailKey(r.key) && !known.has(r.key));
  if (gone.length) {
    const { error } = await supabase
      .from("form_translations")
      .delete()
      .eq("form_id", input.formId)
      .in("key", [...new Set(gone.map((r) => r.key))].slice(0, 500));
    if (error) throw error;
  }

  const [{ data: form }, { data: job }, credits] = await Promise.all([
    supabase.from("forms").select("translation_options").eq("id", input.formId).single(),
    supabase
      .from("translation_jobs")
      .select("*")
      .eq("form_id", input.formId)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    creditsInfo(admin, input.workspaceId, input.entitlements),
  ]);
  const saved = TranslationOptions.partial().safeParse(form?.translation_options ?? {});
  const rows = [
    ...loaded.rows.filter((r) => isEmailKey(r.key) || known.has(r.key)),
    ...adopt.map(
      (a) =>
        ({
          lang: a.lang,
          key: a.key,
          text: a.text,
          source_text: a.source_text,
          origin: "human",
          locked: true,
          needs_look: false,
          look_reason: null,
        }) satisfies TranslationRow,
    ),
  ];
  return {
    rows,
    job: job ? jobView(job) : null,
    credits,
    options: {
      tone: (saved.success && saved.data.tone) || "match",
      glossary: (saved.success && saved.data.glossary) || [],
    },
    email: loaded.email,
  };
}

export type StartResult = { ok: true; job: JobView } | { ok: false; message: string };

export async function startTranslationJob(
  supabase: Client,
  admin: Client,
  input: {
    formId: string;
    workspaceId: string;
    userId: string;
    entitlements: Entitlements;
    langs: string[];
    options: TranslationOptions;
  },
): Promise<StartResult> {
  const loaded = await load(supabase, input.formId, input.workspaceId);
  if (!loaded) return { ok: false, message: "Form not found." };
  const offered = otherLanguages(loaded.schema);
  const langs = [...new Set(input.langs)].filter((l) => offered.includes(l));
  if (langs.length === 0)
    return {
      ok: false,
      message: "Pick a language this form offers. Save your changes first.",
    };

  // One run at a time per form. A run nobody is carrying on (its builder
  // was closed) gives way to the new one.
  const { data: open } = await admin
    .from("translation_jobs")
    .select("*")
    .eq("form_id", input.formId)
    .in("status", ["queued", "running"]);
  for (const job of open ?? []) {
    if (jobView(job).busy)
      return { ok: false, message: "A translation is already running on this form." };
    await admin
      .from("translation_jobs")
      .update({
        status: "cancelled",
        finished_at: new Date().toISOString(),
        lease_until: null,
      })
      .eq("id", job.id);
  }

  const items: Item[] = [];
  let estimate = 0;
  for (const lang of langs) {
    const lines = linesToFill(
      loaded.schema,
      loaded.units,
      lang,
      loaded.rowMap,
      input.options.fill,
    );
    for (const unit of lines) items.push({ lang, key: unit.key });
    estimate += creditsFor(charactersOf(lines));
  }
  if (items.length === 0)
    return { ok: false, message: "Everything is translated already." };

  const credits = await creditsInfo(admin, input.workspaceId, input.entitlements);
  if (credits.left !== null && credits.left < estimate) {
    return {
      ok: false,
      message: `You need ${estimate} credits and have ${credits.left}. Credits refill on ${refillLabel(credits.refillsOn)}.`,
    };
  }

  // Tone and glossary are kept for next time.
  await supabase
    .from("forms")
    .update({
      translation_options: { tone: input.options.tone, glossary: input.options.glossary },
    })
    .eq("id", input.formId);

  const { data: job, error } = await admin
    .from("translation_jobs")
    .insert({
      workspace_id: input.workspaceId,
      form_id: input.formId,
      langs,
      options: input.options,
      items,
      credits_estimated: estimate,
      status: "queued",
      created_by: input.userId,
    })
    .select("*")
    .single();
  if (error) throw error;
  return { ok: true, job: jobView(job) };
}

export type BatchResult =
  { ok: true; job: JobView; rows: TranslationRow[] } | { ok: false; message: string };

/** Lease for one batch: long enough for its model call. */
const LEASE_MS = 4 * 60_000;

async function stopJob(
  admin: Client,
  jobId: string,
  reason: "credits" | "ai",
): Promise<JobRow> {
  const { data, error } = await admin
    .from("translation_jobs")
    .update({
      status: "failed",
      stop_reason: reason,
      lease_until: null,
      finished_at: new Date().toISOString(),
    })
    .eq("id", jobId)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

/** Translates the run's next batch: one language, up to 40 lines. */
export async function runTranslationBatch(
  supabase: Client,
  admin: Client,
  input: {
    formId: string;
    workspaceId: string;
    jobId: string;
    entitlements: Entitlements;
  },
): Promise<BatchResult> {
  const now = new Date();
  const { data: claimed, error: claimError } = await admin
    .from("translation_jobs")
    .update({
      status: "running",
      lease_until: new Date(now.getTime() + LEASE_MS).toISOString(),
    })
    .eq("id", input.jobId)
    .eq("form_id", input.formId)
    .eq("workspace_id", input.workspaceId)
    .in("status", ["queued", "running"])
    .or(`lease_until.is.null,lease_until.lt.${now.toISOString()}`)
    .select("*")
    .maybeSingle();
  if (claimError) throw claimError;
  if (!claimed) {
    // Finished, stopped, or another tab is on this batch.
    const { data: job } = await admin
      .from("translation_jobs")
      .select("*")
      .eq("id", input.jobId)
      .eq("form_id", input.formId)
      .maybeSingle();
    return job
      ? { ok: true, job: jobView(job), rows: [] }
      : { ok: false, message: "Not found." };
  }

  const release = async (patch: Partial<JobRow>) => {
    const { data, error } = await admin
      .from("translation_jobs")
      .update({ lease_until: null, ...patch })
      .eq("id", claimed.id)
      .select("*")
      .single();
    if (error) throw error;
    return data;
  };

  const loaded = await load(supabase, input.formId, input.workspaceId);
  if (!loaded) {
    await release({ status: "cancelled", finished_at: now.toISOString() });
    return { ok: false, message: "Form not found." };
  }
  const items = claimed.items as Item[];
  const byKey = new Map(loaded.units.map((u) => [u.key, u]));
  const options = TranslationOptions.parse(claimed.options);

  // The batch: the next lines of one language.
  const lang = items[claimed.done]?.lang;
  let consumed = 0;
  let characters = 0;
  const units: TranslationUnit[] = [];
  for (let i = claimed.done; i < items.length && items[i].lang === lang; i++) {
    const unit = byKey.get(items[i].key);
    const row = loaded.rowMap.get(rowKey(lang, items[i].key));
    if (unit && units.length >= BATCH_LINES) break;
    if (unit && units.length > 0 && characters + unit.text.length > BATCH_CHARACTERS)
      break;
    consumed += 1;
    // Gone since the run started, or edited by hand meanwhile: the hand
    // edit wins.
    if (!unit || row?.locked) continue;
    units.push(unit);
    characters += unit.text.length;
  }

  const finish = (done: number) =>
    done >= items.length
      ? { status: "done", finished_at: new Date().toISOString() }
      : { status: "running" };

  if (!lang || units.length === 0) {
    const done = claimed.done + consumed;
    const job = await release({ done, ...finish(done) });
    return { ok: true, job: jobView(job), rows: [] };
  }

  // Credits: per language, rounded up once (as the estimate is).
  const progress = (claimed.progress ?? {}) as Record<
    string,
    { chars: number; credits: number }
  >;
  const before = progress[lang] ?? { chars: 0, credits: 0 };
  const owe = creditsFor(before.chars + characters) - before.credits;

  const begun = await beginAi(admin, {
    feature: "form_translate",
    workspaceId: input.workspaceId,
    entitlements: input.entitlements,
    credits: owe,
  });
  if (!begun.ok) {
    const job = await stopJob(
      admin,
      claimed.id,
      begun === AI_OUT_OF_CREDITS ? "credits" : "ai",
    );
    return { ok: true, job: jobView(job), rows: [] };
  }

  let results;
  try {
    results = await translateLines(begun.ai, {
      from: loaded.schema.languages?.default ?? "en",
      to: lang,
      tone: options.tone,
      glossary: options.glossary,
      units,
    });
  } catch (error) {
    await refundAiCredits(admin, input.workspaceId, owe);
    console.error(
      JSON.stringify({
        event: "translation_batch_failed",
        jobId: claimed.id,
        message: error instanceof Error ? error.message : String(error),
      }),
    );
    const job = await stopJob(admin, claimed.id, "ai");
    return { ok: true, job: jobView(job), rows: [] };
  }

  // A line edited by hand while the model worked keeps the hand edit.
  const { data: lockedNow } = await supabase
    .from("form_translations")
    .select("key")
    .eq("form_id", input.formId)
    .eq("lang", lang)
    .eq("locked", true)
    .in(
      "key",
      units.map((u) => u.key),
    );
  const locked = new Set((lockedNow ?? []).map((r) => r.key));
  const stamp = new Date().toISOString();
  const written = results
    .filter((r) => !locked.has(r.key))
    .map((r) => ({
      form_id: input.formId,
      lang,
      key: r.key,
      text: r.text,
      source_text: byKey.get(r.key)!.text,
      origin: "machine" as const,
      locked: false,
      needs_look: r.needsLook,
      look_reason: r.reason,
      updated_at: stamp,
    }));
  if (written.length) {
    const { error } = await supabase
      .from("form_translations")
      .upsert(written, { onConflict: "form_id,lang,key" });
    if (error) throw error;
  }

  const done = claimed.done + consumed;
  const job = await release({
    done,
    progress: {
      ...progress,
      [lang]: { chars: before.chars + characters, credits: before.credits + owe },
    },
    credits_used: claimed.credits_used + owe,
    ...finish(done),
  });
  return {
    ok: true,
    job: jobView(job),
    rows: written.map(
      ({
        lang: l,
        key,
        text,
        source_text,
        origin,
        locked: lk,
        needs_look,
        look_reason,
      }) => ({
        lang: l,
        key,
        text,
        source_text,
        origin,
        locked: lk,
        needs_look,
        look_reason,
      }),
    ),
  };
}

export async function cancelTranslationJob(
  admin: Client,
  input: { formId: string; workspaceId: string; jobId: string },
): Promise<JobView | null> {
  const { data } = await admin
    .from("translation_jobs")
    .update({
      status: "cancelled",
      lease_until: null,
      finished_at: new Date().toISOString(),
    })
    .eq("id", input.jobId)
    .eq("form_id", input.formId)
    .eq("workspace_id", input.workspaceId)
    .in("status", ["queued", "running"])
    .select("*")
    .maybeSingle();
  return data ? jobView(data) : null;
}

export type LineResultView =
  { ok: true; row: TranslationRow | null } | { ok: false; message: string };

/** "Retranslate this line": 1 credit, and it replaces a hand edit too. */
export async function retranslateLine(
  supabase: Client,
  admin: Client,
  input: {
    formId: string;
    workspaceId: string;
    entitlements: Entitlements;
    lang: string;
    key: string;
  },
): Promise<LineResultView> {
  const loaded = await load(supabase, input.formId, input.workspaceId);
  if (!loaded) return { ok: false, message: "Form not found." };
  if (!otherLanguages(loaded.schema).includes(input.lang))
    return { ok: false, message: "This form doesn't offer that language." };
  const unit = loaded.units.find((u) => u.key === input.key);
  if (!unit) return { ok: false, message: "That line isn't in the form any more." };
  const { data: form } = await supabase
    .from("forms")
    .select("translation_options")
    .eq("id", input.formId)
    .single();
  const saved = TranslationOptions.partial().safeParse(form?.translation_options ?? {});

  const begun = await beginAi(admin, {
    feature: "form_translate",
    workspaceId: input.workspaceId,
    entitlements: input.entitlements,
    credits: 1,
  });
  if (!begun.ok) return { ok: false, message: begun.message };
  let result;
  try {
    [result] = await translateLines(begun.ai, {
      from: loaded.schema.languages?.default ?? "en",
      to: input.lang,
      tone: (saved.success && saved.data.tone) || "match",
      glossary: (saved.success && saved.data.glossary) || [],
      units: [unit],
    });
  } catch {
    await refundAiCredits(admin, input.workspaceId, 1);
    return { ok: false, message: "The AI couldn't be reached. Try again." };
  }
  const row: TranslationRow = {
    lang: input.lang,
    key: unit.key,
    text: result.text,
    source_text: unit.text,
    origin: "machine",
    locked: false,
    needs_look: result.needsLook,
    look_reason: result.reason,
  };
  const { error } = await supabase
    .from("form_translations")
    .upsert(
      { form_id: input.formId, ...row, updated_at: new Date().toISOString() },
      { onConflict: "form_id,lang,key" },
    );
  if (error) throw error;
  return { ok: true, row };
}

/** A line edited by hand: kept, locked, never overwritten by a run.
 * Emptied: back to untranslated. */
export async function saveLineByHand(
  supabase: Client,
  input: { formId: string; workspaceId: string; lang: string; key: string; text: string },
): Promise<LineResultView> {
  const loaded = await load(supabase, input.formId, input.workspaceId);
  if (!loaded) return { ok: false, message: "Form not found." };
  if (!otherLanguages(loaded.schema).includes(input.lang))
    return { ok: false, message: "This form doesn't offer that language." };
  const unit = loaded.units.find((u) => u.key === input.key);
  if (!unit) return { ok: false, message: "Save your form's changes first." };
  const text = input.text.trim();
  if (!text) {
    const { error } = await supabase
      .from("form_translations")
      .delete()
      .eq("form_id", input.formId)
      .eq("lang", input.lang)
      .eq("key", input.key);
    if (error) throw error;
    return { ok: true, row: null };
  }
  if (text.length > unit.hard)
    return { ok: false, message: `Keep it under ${unit.hard} characters.` };
  const row: TranslationRow = {
    lang: input.lang,
    key: unit.key,
    text,
    source_text: unit.text,
    origin: "human",
    locked: true,
    needs_look: false,
    look_reason: null,
  };
  const { error } = await supabase
    .from("form_translations")
    .upsert(
      { form_id: input.formId, ...row, updated_at: new Date().toISOString() },
      { onConflict: "form_id,lang,key" },
    );
  if (error) throw error;
  return { ok: true, row };
}

/** A language taken off the form: its lines go too (after the owner
 * confirms, in the builder). */
export async function deleteLanguageLines(
  supabase: Client,
  input: { formId: string; lang: string },
): Promise<void> {
  const { error } = await supabase
    .from("form_translations")
    .delete()
    .eq("form_id", input.formId)
    .eq("lang", input.lang);
  if (error) throw error;
}
