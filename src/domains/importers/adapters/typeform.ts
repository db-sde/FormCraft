import { parseTypeform } from "@/domains/forms/import/typeform";
import type { SourceAnswer, SourceResponse, SourceValue } from "../answers";
import { list, num, obj, str, type ApiAdapter, type LoadedForm, type Obj } from "./types";

/**
 * Typeform with a personal access token (P3 spec 60): `GET /forms`,
 * `GET /forms/{id}` (the same definition the public-link import reads,
 * so the same parser) and `GET /forms/{id}/responses`, 1,000 a page,
 * paged back with `before`.
 */

const SEP = "\u0001";

/** Nested fields (contact info, address, matrix rows) answer one by one:
 * which question and part each belongs to. */
export function typeformLookup(definition: Obj): Record<string, string> {
  const lookup: Record<string, string> = {};
  const walk = (fields: unknown[]) => {
    for (const raw of fields) {
      const f = obj(raw);
      const type = str(f.type);
      const ref = str(f.ref ?? f.id);
      const children = list(obj(f.properties).fields).map(obj);
      if (type === "group") walk(children);
      if (type === "contact_info" || type === "address") {
        for (const c of children) {
          const key = str(c.subfield_key ?? c.type);
          lookup[str(c.ref ?? c.id)] = [ref, "part", key].join(SEP);
          if (str(c.id)) lookup[str(c.id)] = [ref, "part", key].join(SEP);
        }
      }
      if (type === "matrix") {
        for (const c of children) {
          const row = str(c.title)
            .replace(/<[^>]*>/g, "")
            .trim();
          lookup[str(c.ref ?? c.id)] = [ref, "row", row].join(SEP);
          if (str(c.id)) lookup[str(c.id)] = [ref, "row", row].join(SEP);
        }
      }
    }
  };
  walk(list(definition.fields));
  return lookup;
}

function answerValue(a: Obj): SourceValue | null {
  switch (str(a.type)) {
    case "text":
    case "email":
    case "url":
    case "phone_number":
      return { kind: "text", text: str(a[str(a.type)]) };
    case "number":
      return num(a.number) === null ? null : { kind: "number", value: num(a.number)! };
    case "boolean":
      return { kind: "bool", value: a.boolean === true };
    case "date":
      return { kind: "date", value: str(a.date) };
    case "choice": {
      const c = obj(a.choice);
      return {
        kind: "choices",
        labels: str(c.label) ? [str(c.label)] : [],
        ...(str(c.other) ? { other: str(c.other) } : {}),
      };
    }
    case "choices": {
      const c = obj(a.choices);
      return {
        kind: "choices",
        labels: list(c.labels).map(str).filter(Boolean),
        ...(str(c.other) ? { other: str(c.other) } : {}),
      };
    }
    case "file_url":
      return { kind: "files", urls: [str(a.file_url)].filter(Boolean) };
    case "payment":
      return { kind: "text", text: `Payment: ${str(obj(a.payment).amount)}` };
    default:
      return null;
  }
}

/** One response item as the importer's shape. */
export function readTypeformResponse(
  item: Obj,
  lookup: Record<string, string>,
): SourceResponse {
  const answers: SourceAnswer[] = [];
  const parts = new Map<string, Record<string, string>>();
  const grids = new Map<string, Record<string, string[]>>();
  for (const raw of list(item.answers)) {
    const a = obj(raw);
    const field = obj(a.field);
    const ref = str(field.ref || field.id);
    const value = answerValue(a);
    if (!value) continue;
    const nested = lookup[ref] ?? lookup[str(field.id)];
    if (nested) {
      const [parent, kind, key] = nested.split(SEP);
      if (kind === "part") {
        const p = parts.get(parent) ?? {};
        p[key] = str(value.kind === "text" ? value.text : "");
        parts.set(parent, p);
      } else {
        const g = grids.get(parent) ?? {};
        g[key] = value.kind === "choices" ? value.labels : [];
        grids.set(parent, g);
      }
      continue;
    }
    answers.push({ ref, value });
  }
  for (const [ref, p] of parts) answers.push({ ref, value: { kind: "parts", parts: p } });
  for (const [ref, rows] of grids) answers.push({ ref, value: { kind: "grid", rows } });
  const hidden: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj(item.hidden))) {
    if (typeof v === "string") hidden[k] = v;
  }
  return {
    id: str(item.response_id || item.token),
    submittedAt: str(item.submitted_at) || null,
    startedAt: str(item.landed_at) || null,
    answers,
    hidden,
  };
}

export function loadTypeformDefinition(definition: Obj): LoadedForm {
  const form = parseTypeform(definition);
  form.notes = form.notes.filter((n) => !n.startsWith("Responses already collected"));
  form.hiddenFields = list(definition.hidden).map(str).filter(Boolean);
  return { form, items: [], lookup: typeformLookup(definition) };
}

const PAGE = 1000;

export const typeformAdapter: ApiAdapter = {
  async listForms(http) {
    const data = await http.get<Obj>("/forms", { page_size: 200 });
    return list(data.items)
      .map(obj)
      .map((f) => ({
        id: str(f.id),
        name: str(f.title) || "Untitled",
        questions: null,
        responses: null,
      }))
      .filter((f) => f.id);
  },
  async loadForm(http, formId) {
    const definition = await http.get<Obj>(`/forms/${encodeURIComponent(formId)}`);
    return loadTypeformDefinition(definition);
  },
  async responses(http, formId, cursor, lookup, since) {
    const query: Record<string, string | number> = {
      page_size: PAGE,
      completed: "true",
    };
    if (cursor?.before) query.before = String(cursor.before);
    if (since) query.since = since;
    const data = await http.get<Obj>(
      `/forms/${encodeURIComponent(formId)}/responses`,
      query,
    );
    const items = list(data.items).map(obj);
    const rows = items
      .filter((i) => str(i.submitted_at))
      .map((i) => readTypeformResponse(i, lookup));
    const last = items[items.length - 1];
    return {
      rows,
      next: items.length >= PAGE && last ? { before: str(last.token) } : null,
    };
  },
};
