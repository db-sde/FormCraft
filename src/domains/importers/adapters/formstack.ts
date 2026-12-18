import { optionId, plainText, type ImportedForm } from "@/domains/forms/import/build";
import type { QuestionType } from "@/domains/forms/schema/question-types";
import type { SourceAnswer, SourceResponse, SourceValue } from "../answers";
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
 * Formstack with a personal access token (P3 spec 60): `form.json`,
 * `form/{id}.json` and `form/{id}/submission.json?data=true`, 100 a page.
 * An encrypted form's responses can't be read.
 */

export const FORMSTACK_ENCRYPTED =
  "This form is encrypted in Formstack, so its responses can't be imported.";

const SIMPLE: Record<string, QuestionType> = {
  text: "short_text",
  textarea: "long_text",
  email: "email",
  phone: "phone",
  number: "number",
  datetime: "date",
  file: "file_upload",
};

const NOT_IMPORTED: Record<string, string> = {
  signature: "Signatures aren't imported. Add a Signature question if you need one.",
  creditcard:
    "Card fields aren't imported. Add a payment question and connect Stripe or Razorpay.",
  product: "Products aren't imported. Add a Products question if you need one.",
};

const options = (raw: unknown) =>
  list(raw)
    .map((o) => (typeof o === "string" ? o : str(obj(o).label) || str(obj(o).value)))
    .map((l) => plainText(l, 500))
    .filter(Boolean)
    .map((label) => ({ id: optionId(), label }));

export function parseFormstack(def: Obj): LoadedForm {
  const form: ImportedForm = {
    title: plainText(def.name, 200) || "Imported form",
    layout: "classic",
    items: [],
    endings: [],
    jumps: [],
    logicNotes: [],
    notes: ["Formstack's theme isn't copied; pick colours and fonts in Design."],
  };
  const items: ExtraItem[] = [];
  const encrypted = truthy(def.encrypted);
  for (const f of list(def.fields).map(obj)) {
    const type = str(f.type);
    const id = str(f.id);
    const label = plainText(f.label, 1000);
    const named = label || "Untitled";
    const base = {
      sourceId: id,
      label,
      required: truthy(f.required),
      description: plainText(f.description, 2000) || undefined,
    };
    if (obj(f.logic).action || list(obj(f.logic).checks).length > 0) {
      const logic = obj(f.logic);
      items.push({
        kind: "logic",
        ref: `logic_${id}`,
        result: "skipped",
        label: `${str(logic.action) === "hide" ? "Hide" : "Show"} “${named}” (${str(logic.conditional) === "any" ? "any" : "all"} conditions)`,
        note: "Show or hide rules from Formstack aren't rebuilt yet. Add it again in Logic.",
      });
    }
    if (SIMPLE[type]) {
      form.items.push({
        ...base,
        type: SIMPLE[type],
        status: type === "file" ? "converted" : "imported",
        ...(type === "file"
          ? {
              note: "Check the accepted file types and size; Formstack's weren't copied.",
            }
          : {}),
      });
      continue;
    }
    switch (type) {
      case "radio":
      case "checkbox":
      case "select": {
        const opts = options(f.options);
        if (opts.length === 0) {
          form.items.push({ unknown: true, label: named, note: "It has no options." });
          continue;
        }
        form.items.push({
          ...base,
          type:
            type === "radio"
              ? "single_select"
              : type === "checkbox"
                ? "multi_select"
                : "dropdown",
          settings: {
            options: opts,
            ...(truthy(f.option_other) && type !== "select" ? { allowOther: true } : {}),
          },
          status: "imported",
        });
        continue;
      }
      case "rating": {
        const max = num(f.max_value) ?? 5;
        form.items.push({
          ...base,
          type: "rating",
          settings: { scale: max > 5 ? 10 : 5 },
          status: max === 5 || max === 10 ? "imported" : "converted",
          ...(max === 5 || max === 10
            ? {}
            : { note: `Ratings here are out of 5 or 10 (it was out of ${max}).` }),
        });
        continue;
      }
      case "matrix": {
        const rows = options(str(f.row_choices).split("\n").filter(Boolean));
        const cols = options(str(f.column_choices).split("\n").filter(Boolean));
        if (rows.length === 0 || cols.length < 2) {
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
            columns: cols.slice(0, 10),
            multiple: str(f.matrix_type) === "checkbox",
          },
          status: "imported",
        });
        continue;
      }
      case "name":
        form.items.push({
          ...base,
          type: "short_text",
          status: "converted",
          note: "The name parts became one short text.",
        });
        continue;
      case "address":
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
        if (truthy(f.section_break) || truthy(f.page_break)) {
          form.items.push({
            ...base,
            required: false,
            type: "page_break",
            label: label || "Next page",
            status: "imported",
          });
        } else if (label || base.description) {
          form.items.push({
            ...base,
            required: false,
            label: label || "Section",
            type: "statement",
            status: "imported",
          });
        }
        continue;
      case "richtext":
        if (label || base.description) {
          form.items.push({
            ...base,
            required: false,
            label: label || plainText(f.section_text, 1000) || "Text",
            type: "statement",
            status: "imported",
          });
        }
        continue;
      default:
        form.items.push({
          unknown: true,
          label: named,
          note: NOT_IMPORTED[type] ?? `“${type || "unknown"}” fields aren't imported.`,
        });
    }
  }
  if (encrypted) {
    items.push({
      kind: "response",
      ref: "encrypted",
      result: "skipped",
      label: "Past responses",
      note: FORMSTACK_ENCRYPTED,
    });
  }
  const types: Record<string, string> = {};
  for (const f of list(def.fields).map(obj)) types[`type:${str(f.id)}`] = str(f.type);
  return { form, items, lookup: types, encrypted, responseCount: num(def.submissions) };
}

function fsValue(type: string, raw: unknown): SourceValue | null {
  if (raw === null || raw === undefined || raw === "") return null;
  if (type === "file") return { kind: "files", urls: [str(raw)].filter(Boolean) };
  if (type === "checkbox") {
    const labels = Array.isArray(raw) ? raw.map(str) : str(raw).split("\n");
    return { kind: "choices", labels: labels.map((s) => s.trim()).filter(Boolean) };
  }
  if (type === "radio" || type === "select")
    return { kind: "choices", labels: [str(raw)] };
  if (type === "name" && typeof raw === "object") {
    const n = obj(raw);
    return {
      kind: "text",
      text: [n.prefix, n.first, n.middle, n.last, n.suffix]
        .map(str)
        .filter(Boolean)
        .join(" "),
    };
  }
  if (type === "address" && typeof raw === "object") {
    const a = obj(raw);
    return {
      kind: "parts",
      parts: {
        line1: str(a.address),
        line2: str(a.address2),
        city: str(a.city),
        state: str(a.state),
        postalCode: str(a.zip),
        country: str(a.country),
      },
    };
  }
  if (type === "matrix" && typeof raw === "object") {
    const rows: Record<string, string[]> = {};
    for (const [row, col] of Object.entries(obj(raw)))
      rows[row] = (Array.isArray(col) ? col : [col]).map(str);
    return { kind: "grid", rows };
  }
  if (typeof raw === "number") return { kind: "number", value: raw };
  if (typeof raw === "object")
    return {
      kind: "text",
      text: Object.values(obj(raw)).map(str).filter(Boolean).join(", "),
    };
  return { kind: "text", text: str(raw) };
}

export function readFormstackSubmission(
  s: Obj,
  lookup: Record<string, string>,
): SourceResponse {
  const answers: SourceAnswer[] = [];
  const data = Array.isArray(s.data)
    ? Object.fromEntries(list(s.data).map((d) => [str(obj(d).field), obj(d)]))
    : obj(s.data);
  for (const [fieldId, raw] of Object.entries(data)) {
    const cell = obj(raw);
    const value = fsValue(
      lookup[`type:${fieldId}`] ?? "",
      "value" in cell ? cell.value : raw,
    );
    if (value)
      answers.push({ ref: str(cell.field) || fieldId, label: str(cell.label), value });
  }
  return { id: str(s.id), submittedAt: str(s.timestamp) || null, answers };
}

const PAGE = 100;

export const formstackAdapter: ApiAdapter = {
  async listForms(http) {
    const out = [];
    for (let page = 1; page <= 2; page++) {
      const data = await http.get<Obj>("/form.json", { per_page: 100, page });
      const rows = list(data.forms).map(obj);
      out.push(
        ...rows.map((f) => ({
          id: str(f.id),
          name: str(f.name) || "Untitled",
          questions: null,
          responses: num(f.submissions),
        })),
      );
      if (rows.length < 100) break;
    }
    return out.filter((f) => f.id);
  },
  async loadForm(http, formId) {
    return parseFormstack(
      await http.get<Obj>(`/form/${encodeURIComponent(formId)}.json`),
    );
  },
  async responses(http, formId, cursor, lookup, since) {
    const page = Number(cursor?.page ?? 1);
    const query: Record<string, string | number> = {
      data: "true",
      expand_data: "false",
      per_page: PAGE,
      page,
      sort: "ASC",
    };
    if (since) query.min_time = zonelessSince(since);
    const data = await http.get<Obj>(
      `/form/${encodeURIComponent(formId)}/submission.json`,
      query,
    );
    const rows = list(data.submissions).map(obj);
    const pages = num(data.pages);
    return {
      rows: rows.map((s) => readFormstackSubmission(s, lookup)),
      next: (pages !== null ? page < pages : rows.length >= PAGE)
        ? { page: page + 1 }
        : null,
    };
  },
};
