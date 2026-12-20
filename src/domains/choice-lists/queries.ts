import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import type {
  DependentV1,
  FormSchemaV1,
  PlacesOptionsV1,
  QuestionV1,
} from "@/domains/forms/schema/v1";
import {
  ancestorsOf,
  applyPlaceOverrides,
  DEFAULT_CITY_SIZE,
  dependentOf,
  INLINE_MAX,
  isChoicePick,
  levelWord,
  MAX_CHOICES_PER_CALL,
  parentNotListed,
  parentPathFor,
  placesOptionsOf,
  type Choice,
  type ChoicePick,
  type ListItem,
} from "./model";

type Client = SupabaseClient<Database>;
export type ListRow = Database["public"]["Tables"]["choice_lists"]["Row"];

/**
 * Dependent dropdowns (P3 spec 57) on the server: a list's choices under
 * the values above them, Places from GeoNames, the submit check, and the
 * small lists that go into the served form whole. The service role reads
 * here; callers have already decided the form may be served.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The workspace's list a form names: by its id, or the id it was copied
 * from (a moved form, a template). */
export async function resolveList(
  admin: Client,
  workspaceId: string,
  listId: string,
): Promise<ListRow | null> {
  if (!UUID.test(listId)) return null;
  const { data } = await admin
    .from("choice_lists")
    .select("*")
    .eq("workspace_id", workspaceId)
    .or(`id.eq.${listId},copied_from.eq.${listId}`)
    .order("created_at", { ascending: false })
    .limit(10);
  return data?.find((l) => l.id === listId) ?? data?.[0] ?? null;
}

/** A Postgres text[] literal for PostgREST: {"a","b"}. */
export function pgTextArray(values: string[]): string {
  return `{${values.map((v) => `"${v.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`).join(",")}}`;
}

/** A list's choices under these values, in the list's order. */
export async function listChildren(
  admin: Client,
  listId: string,
  path: string[],
  limit = MAX_CHOICES_PER_CALL,
): Promise<Choice[]> {
  const { data, error } = await admin
    .from("choice_list_items")
    .select("value, label")
    .eq("list_id", listId)
    .eq("level", path.length + 1)
    .filter("parent_path", "eq", pgTextArray(path))
    .order("position")
    .limit(limit);
  if (error) throw error;
  return data ?? [];
}

/** Every item of a list, in order (exports, the editor, small lists). */
export async function listItems(admin: Client, listId: string): Promise<ListItem[]> {
  const out: ListItem[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await admin
      .from("choice_list_items")
      .select("level, parent_path, value, label, position")
      .eq("list_id", listId)
      .order("position")
      .range(from, from + 999);
    if (error) throw error;
    for (const r of data ?? [])
      out.push({
        level: r.level,
        parentPath: r.parent_path,
        value: r.value,
        label: r.label,
        position: r.position,
      });
    if (!data || data.length < 1000) return out;
  }
}

const cityFilter = (size: number) => `population.gte.${size},feature_code.in.(PPLC,PPLA)`;

/** Places under these values: countries, a country's states or regions,
 * or a region's cities (largest first), with the form's overrides. */
export async function placeChildren(
  admin: Client,
  path: string[],
  options: PlacesOptionsV1,
): Promise<Choice[]> {
  const allowed = options.countries?.length ? options.countries : null;
  let choices: Choice[] = [];
  if (path.length === 0) {
    let query = admin.from("geo_countries").select("iso2, name").order("name");
    if (allowed) query = query.in("iso2", allowed);
    const { data, error } = await query.limit(MAX_CHOICES_PER_CALL);
    if (error) throw error;
    choices = (data ?? []).map((c) => ({ value: c.iso2, label: c.name }));
  } else if (path.length === 1) {
    if (allowed && !allowed.includes(path[0])) return [];
    const { data, error } = await admin
      .from("geo_admin1")
      .select("code, name")
      .eq("country_iso2", path[0])
      .order("name")
      .limit(MAX_CHOICES_PER_CALL);
    if (error) throw error;
    choices = (data ?? []).map((r) => ({ value: r.code, label: r.name }));
  } else if (path.length === 2) {
    if (allowed && !allowed.includes(path[0])) return [];
    if (!path[1].startsWith(`${path[0]}.`)) return [];
    const { data, error } = await admin
      .from("geo_cities")
      .select("geoname_id, name")
      .eq("admin1_code", path[1])
      .eq("country_iso2", path[0])
      .or(cityFilter(options.cities ?? DEFAULT_CITY_SIZE))
      .order("population", { ascending: false })
      .limit(MAX_CHOICES_PER_CALL);
    if (error) throw error;
    choices = (data ?? []).map((c) => ({ value: String(c.geoname_id), label: c.name }));
  }
  return applyPlaceOverrides(choices, options);
}

/** One place, checked against the values above it and the form's
 * settings; null when it isn't there (or is hidden on this form). */
async function findPlace(
  admin: Client,
  path: string[],
  value: string,
  options: PlacesOptionsV1,
): Promise<Choice | null> {
  if ((options.hidden ?? []).includes(value)) return null;
  const allowed = options.countries?.length ? options.countries : null;
  let found: Choice | null = null;
  if (path.length === 0) {
    if (allowed && !allowed.includes(value)) return null;
    const { data } = await admin
      .from("geo_countries")
      .select("iso2, name")
      .eq("iso2", value)
      .maybeSingle();
    found = data ? { value: data.iso2, label: data.name } : null;
  } else if (path.length === 1) {
    if (allowed && !allowed.includes(path[0])) return null;
    const { data } = await admin
      .from("geo_admin1")
      .select("code, name")
      .eq("code", value)
      .eq("country_iso2", path[0])
      .maybeSingle();
    found = data ? { value: data.code, label: data.name } : null;
  } else if (path.length === 2 && /^\d{1,10}$/.test(value)) {
    if (allowed && !allowed.includes(path[0])) return null;
    const { data } = await admin
      .from("geo_cities")
      .select("geoname_id, name")
      .eq("geoname_id", Number(value))
      .eq("admin1_code", path[1])
      .eq("country_iso2", path[0])
      .or(cityFilter(options.cities ?? DEFAULT_CITY_SIZE))
      .maybeSingle();
    found = data ? { value: String(data.geoname_id), label: data.name } : null;
  }
  if (!found) return null;
  return applyPlaceOverrides([found], options)[0] ?? null;
}

async function findListItem(
  admin: Client,
  listId: string,
  path: string[],
  value: string,
): Promise<Choice | null> {
  const { data } = await admin
    .from("choice_list_items")
    .select("value, label")
    .eq("list_id", listId)
    .eq("level", path.length + 1)
    .filter("parent_path", "eq", pgTextArray(path))
    .eq("value", value)
    .maybeSingle();
  return data ?? null;
}

type Lists = Map<string, ListRow | null>;

async function listFor(
  admin: Client,
  workspaceId: string,
  dep: DependentV1,
  cache: Lists,
): Promise<ListRow | null> {
  if (dep.source !== "list" || !dep.listId) return null;
  if (!cache.has(dep.listId))
    cache.set(dep.listId, await resolveList(admin, workspaceId, dep.listId));
  return cache.get(dep.listId) ?? null;
}

/** A question's choices under the values above it (the choices route). */
export async function choicesFor(
  admin: Client,
  workspaceId: string,
  schema: Pick<FormSchemaV1, "questions">,
  questionId: string,
  path: string[],
): Promise<{ choices: Choice[]; places: boolean } | null> {
  const q = schema.questions.find((x) => x.id === questionId);
  const dep = dependentOf(q);
  if (!dep || path.length !== dep.level - 1) return null;
  if (path.some((v) => !v || v.length > 200)) return null;
  if (dep.source === "places") {
    return {
      choices: await placeChildren(admin, path, placesOptionsOf(schema, questionId)),
      places: true,
    };
  }
  const list = await listFor(admin, workspaceId, dep, new Map());
  if (!list) return { choices: [], places: false };
  return { choices: await listChildren(admin, list.id, path), places: false };
}

/**
 * Required levels left blank that have nothing to choose under the pick
 * above (HF-118: Antarctica has no states). They may stay blank; the
 * server looks, never the browser's word.
 */
export async function emptyDependentLevels(
  admin: Client,
  workspaceId: string,
  schema: Pick<FormSchemaV1, "questions">,
  answers: Record<string, unknown>,
): Promise<Set<string>> {
  const out = new Set<string>();
  for (const q of schema.questions) {
    const dep = dependentOf(q);
    if (!dep || dep.level === 1 || !q.required || isChoicePick(answers[q.id])) continue;
    const path = parentPathFor(schema, q.id, answers);
    if (!path || path.length !== dep.level - 1) continue;
    const found = await choicesFor(admin, workspaceId, schema, q.id, path).catch(
      () => null,
    );
    if (found && found.choices.length === 0) out.add(q.id);
  }
  return out;
}

export type DependentCheck =
  | { ok: true; answers: Record<string, unknown> }
  | { ok: false; questionId: string; message: string };

/**
 * The submit check (server rule 1): every level from the top must be a
 * choice under the values saved above it; labels are rewritten from the
 * list (or the form's renamed place). A level whose parent has no answer
 * (hidden by logic, skipped) loses its answer; under a typed-in parent
 * only a typed answer stays. "Not listed" is free text, 200 characters.
 */
export async function checkDependentAnswers(
  admin: Client,
  workspaceId: string,
  schema: Pick<FormSchemaV1, "questions">,
  input: Record<string, unknown>,
): Promise<DependentCheck> {
  const answers = { ...input };
  const lists: Lists = new Map();
  // Parents come before their children in the form (the analyzer says so),
  // so one pass in order sees each parent's checked answer first.
  for (const q of [...schema.questions].sort((a, b) => a.order - b.order)) {
    const dep = dependentOf(q);
    if (!dep || answers[q.id] === undefined) continue;
    const raw = answers[q.id];
    if (!isChoicePick(raw)) {
      delete answers[q.id];
      continue;
    }
    const ancestors = ancestorsOf(schema, q.id);
    if (dep.level > 1 && ancestors.length !== dep.level - 1) {
      delete answers[q.id];
      continue;
    }
    if (ancestors.some((a) => answers[a.id] === undefined)) {
      delete answers[q.id];
      continue;
    }
    if (raw.notListed || parentNotListed(schema, q.id, answers)) {
      if (!raw.notListed || !dep.notListed) {
        delete answers[q.id];
        continue;
      }
      const text = raw.label.trim().slice(0, 200);
      if (!text) {
        delete answers[q.id];
        continue;
      }
      answers[q.id] = { value: text, label: text, notListed: true } satisfies ChoicePick;
      continue;
    }
    const path = parentPathFor(schema, q.id, answers) ?? [];
    let found: Choice | null = null;
    if (dep.source === "places") {
      found = await findPlace(admin, path, raw.value, placesOptionsOf(schema, q.id));
    } else {
      const list = await listFor(admin, workspaceId, dep, lists);
      found = list ? await findListItem(admin, list.id, path, raw.value) : null;
    }
    if (!found) {
      const parent = ancestors[ancestors.length - 1];
      const parentAnswer = parent ? answers[parent.id] : undefined;
      return {
        ok: false,
        questionId: q.id,
        message:
          parent && isChoicePick(parentAnswer)
            ? `That ${levelWord(q, "choice")} isn't in ${parentAnswer.label}. Pick it again.`
            : `Pick a ${levelWord(q, "choice")} from the list.`,
      };
    }
    answers[q.id] = { value: found.value, label: found.label } satisfies ChoicePick;
  }
  return { ok: true, answers };
}

/**
 * The form as respondents get it: small lists (2,000 choices or fewer)
 * and a Places chain's countries go in whole, so most levels open with
 * no wait. Anything a draft carried in `inline` is replaced.
 */
export async function withDependentChoices(
  admin: Client,
  workspaceId: string,
  schema: FormSchemaV1,
): Promise<FormSchemaV1> {
  if (!schema.questions.some((q) => dependentOf(q))) return schema;
  const lists: Lists = new Map();
  const items = new Map<string, ListItem[]>();
  const questions: QuestionV1[] = [];
  for (const q of schema.questions) {
    const dep = dependentOf(q);
    if (!dep || q.type !== "dropdown") {
      questions.push(q);
      continue;
    }
    let inline: { p: string[]; v: string; l: string }[] | undefined;
    try {
      if (dep.source === "places" && dep.level === 1) {
        inline = (await placeChildren(admin, [], placesOptionsOf(schema, q.id))).map(
          (c) => ({
            p: [],
            v: c.value,
            l: c.label,
          }),
        );
      } else if (dep.source === "list") {
        const list = await listFor(admin, workspaceId, dep, lists);
        if (list && list.item_count <= INLINE_MAX) {
          if (!items.has(list.id)) items.set(list.id, await listItems(admin, list.id));
          inline = items
            .get(list.id)!
            .filter((it) => it.level === dep.level)
            .map((it) => ({ p: it.parentPath, v: it.value, l: it.label }));
        }
      }
    } catch {
      inline = undefined;
    }
    const { inline: _drop, ...rest } = dep;
    void _drop;
    questions.push({
      ...q,
      settings: { ...q.settings, dependent: inline ? { ...rest, inline } : rest },
    });
  }
  return { ...schema, questions };
}

/** The lists a form's questions name. */
export function listIdsIn(schema: Pick<FormSchemaV1, "questions">): string[] {
  const ids = new Set<string>();
  for (const q of schema.questions) {
    const dep = dependentOf(q);
    if (dep?.source === "list" && dep.listId) ids.add(dep.listId);
  }
  return [...ids];
}

/**
 * A moved form's lists go with it (P1 spec 12): copied into the new
 * workspace, unless it already has a copy. The copy remembers the list
 * it came from, so the form's saved ids still find it. Sheet lists come
 * paused, with their last choices, until the owner confirms the sheet.
 */
export async function copyListsTo(
  admin: Client,
  fromWorkspaceId: string,
  toWorkspaceId: string,
  listIds: string[],
  userId: string | null,
  /** A moved form's sheet lists wait for a confirm; a template's become
   * the new workspace's own lists (the sheet stays behind). */
  sheets: "pause" | "own" = "pause",
): Promise<number> {
  let copied = 0;
  for (const listId of listIds) {
    const source = await resolveList(admin, fromWorkspaceId, listId);
    if (!source) continue;
    const root = source.copied_from ?? source.id;
    const there = await resolveList(admin, toWorkspaceId, root);
    if (there) continue;
    const { data: copy, error } = await admin
      .from("choice_lists")
      .insert({
        workspace_id: toWorkspaceId,
        name: source.name,
        levels: source.levels,
        copied_from: root,
        ...(source.source === "sheet" && sheets === "pause"
          ? {
              source: "sheet",
              locator: source.locator,
              columns: source.columns,
              refreshed_at: source.refreshed_at,
              paused: true,
            }
          : { source: "own" }),
        created_by: userId,
      })
      .select("id")
      .single();
    if (error || !copy) continue;
    const items = await listItems(admin, source.id);
    await saveItems(admin, copy.id, items);
    copied += 1;
  }
  return copied;
}

/** Replaces a list's items in one transaction. */
export async function saveItems(admin: Client, listId: string, items: ListItem[]) {
  const { data, error } = await admin.rpc("replace_choice_list_items", {
    p_list_id: listId,
    p_items: items.map((it) => ({
      level: it.level,
      parent_path: it.parentPath,
      value: it.value,
      label: it.label,
      position: it.position,
    })),
  });
  if (error) throw error;
  return data ?? 0;
}

/** "Used by 3 forms", per list. */
export async function listUsage(
  supabase: Client,
  workspaceId: string,
): Promise<Map<string, number>> {
  const { data } = await supabase.rpc("choice_list_usage", {
    p_workspace_id: workspaceId,
  });
  return new Map((data ?? []).map((r) => [r.list_id, r.forms]));
}

/** A form moved to another workspace takes its lists along: those its
 * draft and published versions use (P3 spec 57). */
export async function carryListsAcross(
  admin: Client,
  formId: string,
  fromWorkspaceId: string,
  toWorkspaceId: string,
  userId: string | null,
): Promise<number> {
  const { data } = await admin
    .from("form_versions")
    .select("schema")
    .eq("form_id", formId)
    .in("status", ["draft", "published"]);
  const ids = new Set<string>();
  for (const v of data ?? []) {
    const schema = v.schema as Pick<FormSchemaV1, "questions"> | null;
    if (schema?.questions) for (const id of listIdsIn(schema)) ids.add(id);
  }
  if (!ids.size) return 0;
  return copyListsTo(admin, fromWorkspaceId, toWorkspaceId, [...ids], userId);
}
