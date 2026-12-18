import { optionId, plainText, type ImportedForm } from "@/domains/forms/import/build";
import type { SourceAnswer, SourceResponse } from "../answers";
import {
  list,
  num,
  obj,
  str,
  type ApiAdapter,
  type ExtraItem,
  type LoadedForm,
  type Obj,
} from "./types";

/**
 * SurveyMonkey with a private app's access token (P3 spec 60):
 * `/surveys`, `/surveys/{id}/details` and `/surveys/{id}/responses/bulk`,
 * 100 a page. Its API doesn't return skip logic in a form we can
 * rebuild, so that's listed once as not imported.
 */

export const SURVEYMONKEY_LOGIC_NOTE =
  "SurveyMonkey's API doesn't share skip logic, so any skip logic wasn't imported. Add it again in Logic.";

export function parseSurveyMonkey(details: Obj): LoadedForm {
  const form: ImportedForm = {
    title: plainText(details.title, 200) || "Imported survey",
    layout: "classic",
    items: [],
    endings: [],
    jumps: [],
    logicNotes: [],
    notes: ["SurveyMonkey's theme isn't copied; pick colours and fonts in Design."],
    hiddenFields: Object.keys(obj(details.custom_variables)),
  };
  const lookup: Record<string, string> = {};
  const items: ExtraItem[] = [
    {
      kind: "logic",
      ref: "skip_logic",
      result: "skipped",
      label: "Skip logic",
      note: SURVEYMONKEY_LOGIC_NOTE,
    },
  ];
  list(details.pages).forEach((rawPage, pageIndex) => {
    const page = obj(rawPage);
    if (pageIndex > 0) {
      form.items.push({
        sourceId: `page_${str(page.id)}`,
        type: "page_break",
        label: plainText(page.title, 1000) || "Next page",
        status: "imported",
      });
    }
    for (const rawQ of list(page.questions)) {
      const q = obj(rawQ);
      const family = str(q.family);
      const subtype = str(q.subtype);
      const sourceId = str(q.id);
      const label = plainText(obj(list(q.headings)[0]).heading, 1000);
      const named = label || "Untitled";
      const required =
        q.required !== null && q.required !== undefined && q.required !== false;
      const answers = obj(q.answers);
      const choices = list(answers.choices).map(obj);
      const rows = list(answers.rows).map(obj);
      for (const c of [...choices, ...rows]) lookup[str(c.id)] = plainText(c.text, 500);
      const other = obj(answers.other);
      if (str(other.id)) lookup[str(other.id)] = "__other__";
      const base = { sourceId, label, required };
      const validation = str(obj(q.validation).type);
      if (family === "open_ended") {
        if (subtype === "essay") {
          form.items.push({ ...base, type: "long_text", status: "imported" });
        } else if (
          subtype === "numerical" ||
          validation === "integer" ||
          validation === "decimal"
        ) {
          form.items.push({ ...base, type: "number", status: "imported" });
        } else if (validation === "email") {
          form.items.push({ ...base, type: "email", status: "imported" });
        } else if (subtype === "multi") {
          form.items.push({
            ...base,
            type: "long_text",
            status: "converted",
            note: "Several text boxes became one long text; each answer is kept as “box: answer”.",
          });
        } else {
          form.items.push({ ...base, type: "short_text", status: "imported" });
        }
        continue;
      }
      if (family === "single_choice" || family === "multiple_choice") {
        if (choices.length === 0) {
          form.items.push({ unknown: true, label: named, note: "It has no options." });
          continue;
        }
        const options = choices.map((c) => ({
          id: optionId(),
          label: plainText(c.text, 500),
        }));
        const menu = subtype === "menu";
        form.items.push({
          ...base,
          type:
            family === "multiple_choice"
              ? "multi_select"
              : menu
                ? "dropdown"
                : "single_select",
          settings: {
            options,
            ...(str(other.id) && !menu ? { allowOther: true } : {}),
          },
          status: "imported",
        });
        continue;
      }
      if (family === "matrix") {
        if (subtype === "ranking") {
          form.items.push({
            unknown: true,
            label: named,
            note: "Ranking grids aren't imported. Add a Ranking question if you need one.",
          });
          continue;
        }
        if (rows.length === 0 || choices.length < 2) {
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
            rows: rows
              .slice(0, 30)
              .map((r) => ({ id: optionId(), label: plainText(r.text, 300) })),
            columns: choices
              .slice(0, 10)
              .map((c) => ({ id: optionId(), label: plainText(c.text, 300) })),
            multiple: subtype === "multi",
          },
          status:
            subtype === "single" || subtype === "rating" || subtype === "multi"
              ? "imported"
              : "converted",
          ...(subtype === "single" || subtype === "rating" || subtype === "multi"
            ? {}
            : { note: "Its cells became one choice per row." }),
        });
        continue;
      }
      if (family === "datetime") {
        form.items.push({
          ...base,
          type: "date",
          status: subtype === "date_only" ? "imported" : "converted",
          ...(subtype === "date_only"
            ? {}
            : { note: "Only the date is asked; times aren't." }),
        });
        continue;
      }
      if (family === "demographic") {
        if (subtype === "phone" || rows.every((r) => /phone/i.test(str(r.type)))) {
          form.items.push({ ...base, type: "phone", status: "imported" });
        } else {
          form.items.push({
            ...base,
            type: "address",
            settings: {
              fields: ["line1", "line2", "city", "state", "postalCode", "country"],
              requiredFields: [],
            },
            status: "converted",
            note: "Contact details became an Address question; name, email and phone answers are kept in Imported extras.",
          });
        }
        continue;
      }
      if (family === "presentation") {
        if (subtype === "descriptive_text" && label) {
          form.items.push({
            ...base,
            required: false,
            type: "statement",
            status: "imported",
          });
        } else if (label) {
          form.items.push({
            unknown: true,
            label: named,
            note: "Images and other content blocks aren't imported.",
          });
        }
        continue;
      }
      form.items.push({
        unknown: true,
        label: named,
        note:
          family === "file_upload"
            ? "File upload questions aren't imported from SurveyMonkey."
            : `“${family || "unknown"}” questions aren't imported.`,
      });
    }
  });
  return { form, items, lookup, responseCount: num(details.response_count) };
}

export function readSurveyMonkeyResponse(
  r: Obj,
  lookup: Record<string, string>,
): SourceResponse {
  const answers: SourceAnswer[] = [];
  for (const page of list(r.pages).map(obj)) {
    for (const q of list(page.questions).map(obj)) {
      const ref = str(q.id);
      const parts = list(q.answers).map(obj);
      if (parts.length === 0) continue;
      const labels: string[] = [];
      let other: string | undefined;
      const texts: string[] = [];
      const grid: Record<string, string[]> = {};
      for (const a of parts) {
        const choice = str(a.choice_id);
        const row = str(a.row_id);
        if (str(a.other_id) || lookup[choice] === "__other__") {
          other = str(a.text) || other;
          continue;
        }
        if (row && choice) {
          const rowLabel = lookup[row] ?? row;
          grid[rowLabel] = [...(grid[rowLabel] ?? []), lookup[choice] ?? choice];
          continue;
        }
        if (choice) {
          labels.push(lookup[choice] ?? choice);
          continue;
        }
        if (row && str(a.text)) {
          texts.push(`${lookup[row] ?? row}: ${str(a.text)}`);
          continue;
        }
        if (str(a.text)) texts.push(str(a.text));
      }
      if (Object.keys(grid).length > 0)
        answers.push({ ref, value: { kind: "grid", rows: grid } });
      else if (labels.length > 0 || other)
        answers.push({
          ref,
          value: { kind: "choices", labels, ...(other ? { other } : {}) },
        });
      else if (texts.length > 0)
        answers.push({ ref, value: { kind: "text", text: texts.join("\n") } });
    }
  }
  const hidden: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj(r.custom_variables))) {
    if (typeof v === "string") hidden[k] = v;
  }
  return {
    id: str(r.id),
    submittedAt: str(r.date_modified) || str(r.date_created) || null,
    startedAt: str(r.date_created) || null,
    answers,
    hidden,
  };
}

const PAGE = 100;

export const surveyMonkeyAdapter: ApiAdapter = {
  async listForms(http) {
    const out = [];
    for (let page = 1; page <= 2; page++) {
      const data = await http.get<Obj>("/surveys", {
        per_page: 100,
        page,
        include: "question_count,response_count",
      });
      const rows = list(data.data).map(obj);
      out.push(
        ...rows.map((s) => ({
          id: str(s.id),
          name: str(s.title) || "Untitled",
          questions: num(s.question_count),
          responses: num(s.response_count),
        })),
      );
      if (rows.length < 100) break;
    }
    return out.filter((s) => s.id);
  },
  async loadForm(http, formId) {
    const details = await http.get<Obj>(`/surveys/${encodeURIComponent(formId)}/details`);
    return parseSurveyMonkey(details);
  },
  async responses(http, formId, cursor, lookup, since) {
    const page = Number(cursor?.page ?? 1);
    const query: Record<string, string | number> = {
      per_page: PAGE,
      page,
      status: "completed",
      sort_order: "ASC",
    };
    if (since) query.start_modified_at = since.slice(0, 19);
    const data = await http.get<Obj>(
      `/surveys/${encodeURIComponent(formId)}/responses/bulk`,
      query,
    );
    const rows = list(data.data).map(obj);
    return {
      rows: rows.map((r) => readSurveyMonkeyResponse(r, lookup)),
      next: rows.length >= PAGE ? { page: page + 1 } : null,
    };
  },
};
