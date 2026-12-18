import { optionId, plainText, type ImportedForm } from "@/domains/forms/import/build";
import type { QuestionType } from "@/domains/forms/schema/question-types";
import type { SourceAnswer, SourceResponse } from "../answers";
import {
  list,
  num,
  obj,
  str,
  truthy,
  zonelessSince,
  type ApiAdapter,
  type ExtraItem,
  type LoadedForm,
  type Obj,
} from "./types";

/**
 * Wufoo with an API key and account subdomain (P3 spec 60):
 * `forms.json`, `forms/{hash}/fields.json` and `forms/{hash}/entries.json`,
 * 100 a page. Field and page rules aren't in Wufoo's API, so they're
 * listed once as not imported.
 */

export const WUFOO_LOGIC_NOTE =
  "Wufoo's field and page rules aren't in its API, so any rules weren't imported. Add them again in Logic.";

const SIMPLE: Record<string, QuestionType> = {
  text: "short_text",
  textarea: "long_text",
  email: "email",
  phone: "phone",
  number: "number",
  money: "number",
  date: "date",
  url: "url",
  file: "file_upload",
};

/** Field ids that carry a part of an answer: `Field4` → `Field4`,
 * subfields `Field5`, `Field6` → their parent and label. */
export function parseWufoo(name: string, fields: Obj[]): LoadedForm {
  const form: ImportedForm = {
    title: plainText(name, 200) || "Imported form",
    layout: "classic",
    items: [],
    endings: [],
    jumps: [],
    logicNotes: [],
    notes: ["Wufoo's theme isn't copied; pick colours and fonts in Design."],
  };
  const items: ExtraItem[] = [
    {
      kind: "logic",
      ref: "rules",
      result: "skipped",
      label: "Field and page rules",
      note: WUFOO_LOGIC_NOTE,
    },
  ];
  // lookup: subfield id → "parent\u0001kind\u0001label"
  const lookup: Record<string, string> = {};
  let page = 1;
  for (const f of fields) {
    const id = str(f.ID);
    if (!/^Field\d+$/.test(id)) continue; // EntryId, DateCreated and the like
    const type = str(f.Type);
    const label = plainText(f.Title, 1000);
    const named = label || "Untitled";
    const fieldPage = num(f.Page) ?? page;
    if (fieldPage > page) {
      form.items.push({
        sourceId: `page_${fieldPage}`,
        type: "page_break",
        label: "Next page",
        status: "imported",
      });
      page = fieldPage;
    }
    const base = {
      sourceId: id,
      label,
      required: truthy(f.IsRequired),
      description: plainText(f.Instructions, 2000) || undefined,
    };
    const choices = list(f.Choices).map(obj);
    const subs = list(f.SubFields).map(obj);
    if (SIMPLE[type]) {
      form.items.push({
        ...base,
        type: SIMPLE[type],
        status: type === "money" || type === "file" ? "converted" : "imported",
        ...(type === "money"
          ? { note: "Money became a number; the currency sign isn't kept." }
          : type === "file"
            ? { note: "Check the accepted file types and size; Wufoo's weren't copied." }
            : {}),
      });
      continue;
    }
    switch (type) {
      case "radio":
      case "select":
      case "checkbox": {
        const options = (
          type === "checkbox" ? subs.map((s) => s.Label) : choices.map((c) => c.Label)
        )
          .map((l) => plainText(l, 500))
          .filter(Boolean)
          .map((l) => ({ id: optionId(), label: l }));
        if (type === "checkbox") {
          for (const s of subs)
            lookup[str(s.ID)] = [id, "tick", plainText(s.Label, 500)].join("\u0001");
        }
        if (options.length === 0) {
          form.items.push({ unknown: true, label: named, note: "It has no options." });
          continue;
        }
        form.items.push({
          ...base,
          type:
            type === "radio"
              ? "single_select"
              : type === "select"
                ? "dropdown"
                : "multi_select",
          settings: {
            options,
            ...(truthy(f.HasOtherField) && type === "radio" ? { allowOther: true } : {}),
          },
          status: "imported",
        });
        continue;
      }
      case "rating":
        form.items.push({
          ...base,
          type: "rating",
          settings: { scale: 5 },
          status: "imported",
        });
        continue;
      case "likert": {
        const columns = choices.map((c) => ({
          id: optionId(),
          label: plainText(c.Label, 300),
        }));
        const rows = subs.map((s) => {
          lookup[str(s.ID)] = [id, "row", plainText(s.Label, 300)].join("\u0001");
          return { id: optionId(), label: plainText(s.Label, 300) };
        });
        if (rows.length === 0 || columns.length < 2) {
          form.items.push({
            unknown: true,
            label: named,
            note: "Its grid couldn't be read.",
          });
          continue;
        }
        form.items.push({
          ...base,
          type: "matrix",
          settings: {
            rows: rows.slice(0, 30),
            columns: columns.slice(0, 10),
            multiple: false,
          },
          status: "imported",
        });
        continue;
      }
      case "shortname":
        for (const s of subs)
          lookup[str(s.ID)] = [id, "join", plainText(s.Label, 100)].join("\u0001");
        form.items.push({
          ...base,
          type: "short_text",
          status: "converted",
          note: "First and last name became one short text.",
        });
        continue;
      case "address":
        for (const s of subs)
          lookup[str(s.ID)] = [id, "part", plainText(s.Label, 100)].join("\u0001");
        form.items.push({
          ...base,
          type: "address",
          settings: {
            fields: ["line1", "line2", "city", "state", "postalCode", "country"],
            requiredFields: [],
          },
          status: "imported",
        });
        continue;
      case "section":
        if (label || base.description) {
          form.items.push({
            ...base,
            required: false,
            label: label || "Section",
            type: "statement",
            status: "imported",
          });
        }
        continue;
      default:
        form.items.push({
          unknown: true,
          label: named,
          note:
            type === "time"
              ? "Time fields from Wufoo aren't imported."
              : `“${type || "unknown"}” fields aren't imported.`,
        });
    }
  }
  return { form, items, lookup };
}

export function readWufooEntry(
  e: Obj,
  lookup: Record<string, string>,
  fileFields: Set<string>,
): SourceResponse {
  const answers = new Map<string, SourceAnswer>();
  const add = (ref: string, a: SourceAnswer["value"]) =>
    answers.set(ref, { ref, value: a });
  for (const [key, raw] of Object.entries(e)) {
    if (!/^Field\d+$/.test(key)) continue;
    const text = str(raw).trim();
    if (!text) continue;
    const sub = lookup[key];
    if (sub) {
      const [parent, kind, label] = sub.split("\u0001");
      const prev = answers.get(parent)?.value;
      if (kind === "tick") {
        const labels = prev?.kind === "choices" ? prev.labels : [];
        add(parent, { kind: "choices", labels: [...labels, label || text] });
      } else if (kind === "row") {
        const rows = prev?.kind === "grid" ? prev.rows : {};
        add(parent, { kind: "grid", rows: { ...rows, [label]: [text] } });
      } else if (kind === "join") {
        add(parent, {
          kind: "text",
          text: prev?.kind === "text" ? `${prev.text} ${text}` : text,
        });
      } else {
        const parts = prev?.kind === "parts" ? prev.parts : {};
        add(parent, { kind: "parts", parts: { ...parts, [label]: text } });
      }
      continue;
    }
    add(
      key,
      fileFields.has(key) ? { kind: "files", urls: [text] } : { kind: "text", text },
    );
  }
  return {
    id: str(e.EntryId),
    submittedAt: str(e.DateCreated) || null,
    answers: [...answers.values()],
  };
}

const PAGE = 100;

export const wufooAdapter: ApiAdapter = {
  async listForms(http) {
    const data = await http.get<Obj>("/forms.json");
    return list(data.Forms)
      .map(obj)
      .slice(0, 200)
      .map((f) => ({
        id: str(f.Hash),
        name: str(f.Name) || "Untitled",
        questions: null,
        responses: null,
      }))
      .filter((f) => f.id);
  },
  async loadForm(http, formId) {
    const id = encodeURIComponent(formId);
    const [meta, fields] = [
      await http.get<Obj>(`/forms/${id}.json`),
      await http.get<Obj>(`/forms/${id}/fields.json`),
    ];
    const loaded = parseWufoo(
      str(obj(list(meta.Forms)[0]).Name),
      list(fields.Fields).map(obj),
    );
    for (const f of list(fields.Fields).map(obj)) {
      if (str(f.Type) === "file") loaded.lookup[`file:${str(f.ID)}`] = "1";
    }
    return loaded;
  },
  async responses(http, formId, cursor, lookup, since) {
    const start = Number(cursor?.pageStart ?? 0);
    const query: Record<string, string | number> = {
      pageStart: start,
      pageSize: PAGE,
      sort: "EntryId",
      sortDirection: "ASC",
    };
    if (since) {
      query["Filter1"] = `DateCreated Is_after ${zonelessSince(since)}`;
    }
    const data = await http.get<Obj>(
      `/forms/${encodeURIComponent(formId)}/entries.json`,
      query,
    );
    const entries = list(data.Entries).map(obj);
    const files = new Set(
      Object.keys(lookup)
        .filter((k) => k.startsWith("file:"))
        .map((k) => k.slice(5)),
    );
    return {
      rows: entries.map((e) => readWufooEntry(e, lookup, files)),
      next: entries.length >= PAGE ? { pageStart: start + entries.length } : null,
    };
  },
};
