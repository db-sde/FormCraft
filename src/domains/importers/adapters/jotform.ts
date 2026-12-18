import { optionId, plainText, type ImportedForm } from "@/domains/forms/import/build";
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
 * Jotform with an API key (P3 spec 60): `/user/forms`,
 * `/form/{id}/questions`, `/form/{id}/properties` (its conditions) and
 * `/form/{id}/submissions`, 1,000 a page by offset, oldest first so a
 * paused import resumes at the same offset.
 */

const opts = (v: unknown) =>
  str(v)
    .split("|")
    .map((s) => s.trim())
    .filter(Boolean)
    .map((label) => ({ id: optionId(), label: label.slice(0, 500) }));

const NOT_IMPORTED: Record<string, string> = {
  control_signature:
    "Signatures aren't imported. Add a Signature question if you need one.",
  control_appointment: "Appointments aren't imported. Use a Booking question instead.",
  control_widget: "Jotform widgets aren't imported.",
  control_payment:
    "Payments aren't imported. Add a payment question and connect Stripe or Razorpay.",
  control_stripe:
    "Payments aren't imported. Add a payment question and connect Stripe or Razorpay.",
  control_paypal:
    "Payments aren't imported. Add a payment question and connect Stripe or Razorpay.",
  control_square:
    "Payments aren't imported. Add a payment question and connect Stripe or Razorpay.",
};

export function parseJotform(title: string, questions: Obj, properties: Obj): LoadedForm {
  const form: ImportedForm = {
    title: plainText(title, 200) || "Imported form",
    layout: "classic",
    items: [],
    endings: [],
    jumps: [],
    logicNotes: [],
    notes: ["Jotform's theme isn't copied; pick colours and fonts in Design."],
  };
  const items: ExtraItem[] = [];
  const sorted = Object.values(questions)
    .map(obj)
    .sort((a, b) => (num(a.order) ?? 0) - (num(b.order) ?? 0));
  for (const q of sorted) {
    const type = str(q.type);
    const sourceId = str(q.qid);
    const label = plainText(q.text, 1000);
    const named = label || "Untitled";
    const required = truthy(q.required);
    const base = {
      sourceId,
      label,
      required,
      description: plainText(q.subLabel, 2000) || undefined,
    };
    switch (type) {
      case "control_button":
        continue;
      case "control_textbox":
        form.items.push({
          ...base,
          type: str(q.validation) === "Email" ? "email" : "short_text",
          status: "imported",
        });
        continue;
      case "control_fullname":
        form.items.push({
          ...base,
          type: "short_text",
          status: "converted",
          note: "Full name became one short text; first and last name are joined.",
        });
        continue;
      case "control_textarea":
        form.items.push({ ...base, type: "long_text", status: "imported" });
        continue;
      case "control_email":
        form.items.push({ ...base, type: "email", status: "imported" });
        continue;
      case "control_phone":
        form.items.push({ ...base, type: "phone", status: "imported" });
        continue;
      case "control_number":
      case "control_spinner":
        form.items.push({ ...base, type: "number", status: "imported" });
        continue;
      case "control_radio":
      case "control_checkbox":
      case "control_dropdown": {
        const options = opts(q.options);
        if (options.length === 0) {
          form.items.push({ unknown: true, label: named, note: "It has no options." });
          continue;
        }
        form.items.push({
          ...base,
          type:
            type === "control_radio"
              ? "single_select"
              : type === "control_checkbox"
                ? "multi_select"
                : "dropdown",
          settings: {
            options,
            ...(type !== "control_dropdown" && truthy(q.allowOther)
              ? { allowOther: true }
              : {}),
          },
          status: "imported",
        });
        continue;
      }
      case "control_rating": {
        const stars = num(q.stars) ?? 5;
        form.items.push({
          ...base,
          type: "rating",
          settings: { scale: stars > 5 ? 10 : 5 },
          status: stars === 5 || stars === 10 ? "imported" : "converted",
          ...(stars === 5 || stars === 10
            ? {}
            : { note: `Ratings here are out of 5 or 10 (it was out of ${stars}).` }),
        });
        continue;
      }
      case "control_scale": {
        const amount = Math.min(10, Math.max(2, num(q.scaleAmount) ?? 5));
        form.items.push({
          ...base,
          type: "opinion_scale",
          settings: {
            min: 1,
            max: amount,
            leftLabel: str(q.scaleFrom).slice(0, 100) || undefined,
            rightLabel: str(q.scaleTo).slice(0, 100) || undefined,
          },
          status: "imported",
        });
        continue;
      }
      case "control_datetime":
        form.items.push({ ...base, type: "date", status: "imported" });
        continue;
      case "control_fileupload":
        form.items.push({
          ...base,
          type: "file_upload",
          status: "converted",
          note: "Check the accepted file types and size; Jotform's weren't copied.",
        });
        continue;
      case "control_matrix": {
        const rows = opts(q.mrows);
        const columns = opts(q.mcolumns);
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
            multiple: str(q.inputType) === "Check Box",
          },
          status:
            str(q.inputType) && !["Radio Button", "Check Box"].includes(str(q.inputType))
              ? "converted"
              : "imported",
          ...(str(q.inputType) &&
          !["Radio Button", "Check Box"].includes(str(q.inputType))
            ? { note: "Its cells became one choice per row." }
            : {}),
        });
        continue;
      }
      case "control_address":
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
      case "control_head":
      case "control_text":
        if (!label) continue;
        form.items.push({
          ...base,
          required: false,
          type: "statement",
          status: "imported",
        });
        continue;
      case "control_pagebreak":
        form.items.push({
          ...base,
          required: false,
          type: "page_break",
          label: label || "Next page",
          status: "imported",
        });
        continue;
      default:
        form.items.push({
          unknown: true,
          label: named,
          note:
            NOT_IMPORTED[type] ??
            `“${type.replace(/^control_/, "")}” fields aren't imported.`,
        });
    }
  }
  // Jotform's conditions: listed one by one. Show/hide, skip and require
  // rules aren't rebuilt by this version of the importer.
  list(obj(properties).conditions).forEach((raw, i) => {
    const c = obj(raw);
    const type = str(c.type) || "field";
    const what =
      type === "calculation"
        ? "Calculations aren't imported."
        : type === "email"
          ? "Email routing isn't imported."
          : "Show or hide, skip and require rules from Jotform aren't rebuilt yet. Add it again in Logic.";
    items.push({
      kind: "logic",
      ref: `condition_${i + 1}`,
      result: "skipped",
      label: `Jotform ${type} condition ${i + 1}`,
      note: what,
    });
  });
  return { form, items, lookup: {} };
}

function jotValue(type: string, answer: unknown): SourceValue | null {
  if (answer === undefined || answer === null || answer === "") return null;
  const a = obj(answer);
  switch (type) {
    case "control_fullname":
      return {
        kind: "text",
        text: [a.prefix, a.first, a.middle, a.last, a.suffix]
          .map(str)
          .filter(Boolean)
          .join(" "),
      };
    case "control_phone":
      return {
        kind: "text",
        text:
          str(a.full) ||
          [a.area, a.phone].map(str).filter(Boolean).join(" ") ||
          str(answer),
      };
    case "control_checkbox":
      return {
        kind: "choices",
        labels: Array.isArray(answer) ? answer.map(str).filter(Boolean) : [str(answer)],
      };
    case "control_radio":
    case "control_dropdown":
      return { kind: "choices", labels: [str(answer)].filter(Boolean) };
    case "control_datetime":
      if (str(a.datetime)) return { kind: "date", value: str(a.datetime) };
      if (a.year && a.month && a.day) {
        return {
          kind: "date",
          value: `${str(a.year)}-${str(a.month).padStart(2, "0")}-${str(a.day).padStart(2, "0")}`,
        };
      }
      return { kind: "text", text: str(answer) };
    case "control_address":
      return {
        kind: "parts",
        parts: {
          line1: str(a.addr_line1),
          line2: str(a.addr_line2),
          city: str(a.city),
          state: str(a.state),
          postalCode: str(a.postal),
          country: str(a.country),
        },
      };
    case "control_matrix": {
      const rows: Record<string, string[]> = {};
      for (const [row, col] of Object.entries(a)) {
        rows[row] = Array.isArray(col) ? col.map(str) : [str(col)];
      }
      return { kind: "grid", rows };
    }
    case "control_fileupload":
      return {
        kind: "files",
        urls: (Array.isArray(answer) ? answer : [answer]).map(str).filter(Boolean),
      };
    case "control_number":
    case "control_spinner":
    case "control_rating":
    case "control_scale":
      return num(answer) === null
        ? { kind: "text", text: str(answer) }
        : { kind: "number", value: num(answer)! };
    default:
      if (typeof answer === "string") return { kind: "text", text: answer };
      if (Array.isArray(answer))
        return { kind: "text", text: answer.map(str).join(", ") };
      return { kind: "text", text: Object.values(a).map(str).filter(Boolean).join(", ") };
  }
}

export function readJotformSubmission(s: Obj): SourceResponse {
  const answers: SourceAnswer[] = [];
  for (const [qid, raw] of Object.entries(obj(s.answers))) {
    const a = obj(raw);
    const value = jotValue(str(a.type), a.answer);
    if (value) answers.push({ ref: qid, label: plainText(a.text, 200), value });
  }
  return {
    id: str(s.id),
    submittedAt: str(s.created_at) || null,
    answers,
  };
}

const PAGE = 1000;

export const jotformAdapter: ApiAdapter = {
  async listForms(http) {
    const data = await http.get<Obj>("/user/forms", {
      limit: 200,
      orderby: "created_at",
    });
    return list(data.content)
      .map(obj)
      .filter((f) => str(f.status) !== "DELETED")
      .map((f) => ({
        id: str(f.id),
        name: str(f.title) || "Untitled",
        questions: null,
        responses: num(f.count),
      }))
      .filter((f) => f.id);
  },
  async loadForm(http, formId) {
    const id = encodeURIComponent(formId);
    const [questions, properties] = [
      await http.get<Obj>(`/form/${id}/questions`),
      await http.get<Obj>(`/form/${id}/properties`),
    ];
    const props = obj(properties.content);
    return {
      ...parseJotform(str(props.title), obj(questions.content), props),
      responseCount: null,
    };
  },
  async responses(http, formId, cursor, _lookup, since) {
    const offset = Number(cursor?.offset ?? 0);
    const filter: Record<string, string> = { "status:ne": "DELETED" };
    if (since) filter["created_at:gt"] = zonelessSince(since);
    const data = await http.get<Obj>(`/form/${encodeURIComponent(formId)}/submissions`, {
      limit: PAGE,
      offset,
      orderby: "created_at,ASC",
      filter: JSON.stringify(filter),
    });
    const content = list(data.content).map(obj);
    return {
      rows: content.map(readJotformSubmission),
      next: content.length >= PAGE ? { offset: offset + content.length } : null,
    };
  },
};
