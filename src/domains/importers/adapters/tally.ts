import { optionId, plainText, type ImportedForm } from "@/domains/forms/import/build";
import type { QuestionType } from "@/domains/forms/schema/question-types";
import type { SourceAnswer, SourceResponse, SourceValue } from "../answers";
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
 * Tally with an API key (P3 spec 60): `/forms`, `/forms/{id}` (its
 * blocks) and `/forms/{id}/submissions`, page by page. A Tally question
 * is a title block followed by its input block(s) sharing a group id;
 * choices are one block per option.
 */

/** A block's text: its title, plain text or HTML. */
function blockText(payload: Obj): string {
  if (str(payload.title)) return plainText(payload.title, 1000);
  if (str(payload.text)) return plainText(payload.text, 1000);
  if (str(payload.html)) return plainText(payload.html, 1000);
  const flat: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === "string") flat.push(v);
    else if (Array.isArray(v)) v.forEach(walk);
  };
  walk(payload.safeHTMLSchema);
  return plainText(flat.join(""), 1000);
}

const INPUTS: Record<string, QuestionType> = {
  INPUT_TEXT: "short_text",
  TEXTAREA: "long_text",
  INPUT_EMAIL: "email",
  INPUT_PHONE_NUMBER: "phone",
  INPUT_NUMBER: "number",
  INPUT_LINK: "url",
  INPUT_DATE: "date",
  FILE_UPLOAD: "file_upload",
};
const OPTION_BLOCKS: Record<string, QuestionType> = {
  MULTIPLE_CHOICE_OPTION: "single_select",
  CHECKBOX: "multi_select",
  DROPDOWN_OPTION: "dropdown",
  MULTI_SELECT_OPTION: "multi_select",
};
const TEXT_BLOCKS = new Set([
  "TEXT",
  "HEADING_1",
  "HEADING_2",
  "HEADING_3",
  "LABEL",
  "TITLE",
]);
const NOT_IMPORTED: Record<string, string> = {
  PAYMENT:
    "Payments aren't imported. Add a payment question and connect Stripe or Razorpay.",
  SIGNATURE: "Signatures aren't imported. Add a Signature question if you need one.",
  RANKING: "Rankings from Tally aren't imported. Add a Ranking question if you need one.",
  INPUT_TIME: "Time questions from Tally aren't imported.",
};

export function parseTally(def: Obj): LoadedForm {
  const blocks = list(def.blocks).map(obj);
  const form: ImportedForm = {
    title: plainText(def.name, 200) || "Imported form",
    layout: "classic",
    items: [],
    endings: [],
    jumps: [],
    logicNotes: [],
    notes: ["Tally's theme isn't copied; pick colours and fonts in Design."],
    hiddenFields: [],
  };
  const items: ExtraItem[] = [];
  const lookup: Record<string, string> = {};
  let pendingLabel = "";
  let thankYou: { title: string; description: string[] } | null = null;
  const seenGroups = new Set<string>();
  let logicCount = 0;

  const flushThankYou = () => {
    if (!thankYou) return;
    form.endings.push({
      sourceId: `ending_${form.endings.length + 1}`,
      title: thankYou.title || "Thank you!",
      description: thankYou.description.join("\n") || undefined,
    });
    thankYou = null;
  };

  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const type = str(b.type);
    const payload = obj(b.payload);
    const group = str(b.groupUuid) || str(b.uuid);
    lookup[`q:${str(b.uuid)}`] = group;
    if (type === "FORM_TITLE") {
      form.title = blockText(payload) || form.title;
      continue;
    }
    if (type === "THANK_YOU_PAGE") {
      flushThankYou();
      thankYou = { title: "", description: [] };
      continue;
    }
    if (thankYou) {
      if (type === "PAGE_BREAK") {
        flushThankYou();
      } else if (TEXT_BLOCKS.has(type)) {
        const text = blockText(payload);
        if (!thankYou.title) thankYou.title = text;
        else if (text) thankYou.description.push(text);
        continue;
      } else {
        continue;
      }
    }
    if (TEXT_BLOCKS.has(type)) {
      const next = blocks[i + 1];
      const nextType = str(next?.type);
      const asksNext =
        !!next &&
        (INPUTS[nextType] ||
          OPTION_BLOCKS[nextType] ||
          ["RATING", "LINEAR_SCALE", "MATRIX"].includes(nextType));
      if ((type === "TITLE" || type === "LABEL") && asksNext) {
        pendingLabel = blockText(payload);
        continue;
      }
      const text = blockText(payload);
      if (text) {
        form.items.push({
          sourceId: str(b.uuid),
          type: "statement",
          label: text,
          status: "imported",
        });
      }
      continue;
    }
    const label = pendingLabel;
    const base = {
      sourceId: group,
      label,
      required: payload.isRequired === true,
    };
    if (
      INPUTS[type] ||
      OPTION_BLOCKS[type] ||
      ["RATING", "LINEAR_SCALE", "MATRIX"].includes(type)
    ) {
      pendingLabel = "";
    }
    if (INPUTS[type]) {
      form.items.push({
        ...base,
        type: INPUTS[type],
        status: type === "FILE_UPLOAD" ? "converted" : "imported",
        ...(type === "FILE_UPLOAD"
          ? { note: "Check the accepted file types and size; Tally's weren't copied." }
          : {}),
      });
      continue;
    }
    if (OPTION_BLOCKS[type]) {
      if (seenGroups.has(group)) continue;
      seenGroups.add(group);
      const optionBlocks = blocks.filter(
        (o) => str(o.groupUuid) === group && str(o.type) === type,
      );
      let allowOther = false;
      const options = optionBlocks.flatMap((o) => {
        const p = obj(o.payload);
        const text = blockText(p);
        if (p.isOtherOption === true) {
          allowOther = true;
          return [];
        }
        lookup[str(o.uuid)] = text;
        return text ? [{ id: optionId(), label: text.slice(0, 500) }] : [];
      });
      const required = optionBlocks.some((o) => obj(o.payload).isRequired === true);
      if (options.length === 0) {
        form.items.push({
          unknown: true,
          label: label || "Untitled",
          note: "It has no options.",
        });
        continue;
      }
      form.items.push({
        ...base,
        required,
        type: OPTION_BLOCKS[type],
        settings: {
          options,
          ...(allowOther && OPTION_BLOCKS[type] !== "dropdown"
            ? { allowOther: true }
            : {}),
        },
        status: "imported",
      });
      continue;
    }
    switch (type) {
      case "RATING": {
        const stars = num(payload.stars) ?? 5;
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
      case "LINEAR_SCALE": {
        const start = num(payload.start) ?? 0;
        const end = num(payload.end) ?? 10;
        form.items.push({
          ...base,
          type: "opinion_scale",
          settings: {
            min: Math.max(0, Math.min(1, start)),
            max: Math.min(10, Math.max(start + 1, end)),
            leftLabel: str(payload.leftLabel).slice(0, 100) || undefined,
            rightLabel: str(payload.rightLabel).slice(0, 100) || undefined,
          },
          status: "imported",
        });
        continue;
      }
      case "MATRIX": {
        const rows = list(payload.rows).map(obj);
        const columns = list(payload.columns).map(obj);
        for (const r of [...rows, ...columns]) lookup[str(r.uuid)] = blockText(r);
        if (rows.length === 0 || columns.length < 2) {
          form.items.push({
            unknown: true,
            label: label || "Untitled",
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
              .map((r) => ({ id: optionId(), label: blockText(r) || "Row" })),
            columns: columns
              .slice(0, 10)
              .map((c) => ({ id: optionId(), label: blockText(c) || "Column" })),
            multiple: payload.allowMultiple === true,
          },
          status: "imported",
        });
        continue;
      }
      case "PAGE_BREAK":
        form.items.push({
          sourceId: str(b.uuid),
          type: "page_break",
          label: "Next page",
          status: "imported",
        });
        continue;
      case "HIDDEN_FIELDS":
        for (const h of list(payload.hiddenFields).map(obj)) {
          if (str(h.name)) form.hiddenFields!.push(str(h.name));
        }
        continue;
      case "CONDITIONAL_LOGIC":
        logicCount += 1;
        items.push({
          kind: "logic",
          ref: str(b.uuid) || `logic_${logicCount}`,
          result: "skipped",
          label: `Tally conditional logic ${logicCount}`,
          note: "Show or hide, jump and require rules from Tally aren't rebuilt yet. Add it again in Logic.",
        });
        continue;
      case "CALCULATED_FIELDS":
        items.push({
          kind: "logic",
          ref: str(b.uuid) || "calculated_fields",
          result: "skipped",
          label: "Calculated fields",
          note: "Tally's calculated fields aren't imported.",
        });
        continue;
      default:
        if (NOT_IMPORTED[type]) {
          form.items.push({
            unknown: true,
            label: label || type,
            note: NOT_IMPORTED[type],
          });
        }
    }
  }
  flushThankYou();
  return { form, items, lookup };
}

function tallyValue(answer: unknown, lookup: Record<string, string>): SourceValue | null {
  if (answer === null || answer === undefined || answer === "") return null;
  if (typeof answer === "number") return { kind: "number", value: answer };
  if (typeof answer === "boolean") return { kind: "bool", value: answer };
  if (typeof answer === "string") return { kind: "text", text: lookup[answer] ?? answer };
  if (Array.isArray(answer)) {
    if (answer.some((a) => a && typeof a === "object" && "url" in (a as Obj))) {
      return { kind: "files", urls: answer.map((a) => str(obj(a).url)).filter(Boolean) };
    }
    return {
      kind: "choices",
      labels: answer.map((a) => lookup[str(a)] ?? str(a)).filter(Boolean),
    };
  }
  const rows: Record<string, string[]> = {};
  for (const [row, cols] of Object.entries(obj(answer))) {
    rows[lookup[row] ?? row] = (Array.isArray(cols) ? cols : [cols]).map(
      (c) => lookup[str(c)] ?? str(c),
    );
  }
  return { kind: "grid", rows };
}

export function readTallySubmission(
  s: Obj,
  questions: Obj[],
  lookup: Record<string, string>,
): SourceResponse {
  const byId = new Map(questions.map((q) => [str(q.id), q]));
  const answers: SourceAnswer[] = [];
  const hidden: Record<string, string> = {};
  for (const raw of list(s.responses).map(obj)) {
    const qid = str(raw.questionId);
    const q = byId.get(qid);
    if (str(q?.type) === "HIDDEN_FIELDS") {
      if (typeof raw.answer === "string") hidden[str(q?.title)] = raw.answer;
      continue;
    }
    const value = tallyValue(raw.answer, lookup);
    if (!value) continue;
    answers.push({ ref: lookup[`q:${qid}`] ?? qid, label: str(q?.title), value });
  }
  return { id: str(s.id), submittedAt: str(s.submittedAt) || null, answers, hidden };
}

export const tallyAdapter: ApiAdapter = {
  async listForms(http) {
    const out = [];
    for (let page = 1; page <= 4 && out.length < 200; page++) {
      const data = await http.get<Obj>("/forms", { page, limit: 50 });
      const rows = list(data.items).map(obj);
      out.push(
        ...rows.map((f) => ({
          id: str(f.id),
          name: str(f.name) || "Untitled",
          questions: null,
          responses: num(f.numberOfSubmissions),
        })),
      );
      if (data.hasMore !== true) break;
    }
    return out.filter((f) => f.id);
  },
  async loadForm(http, formId) {
    return parseTally(await http.get<Obj>(`/forms/${encodeURIComponent(formId)}`));
  },
  async responses(http, formId, cursor, lookup, since) {
    const page = Number(cursor?.page ?? 1);
    const query: Record<string, string | number> = { page, filter: "completed" };
    if (since) query.startDate = since;
    const data = await http.get<Obj>(
      `/forms/${encodeURIComponent(formId)}/submissions`,
      query,
    );
    const questions = list(data.questions).map(obj);
    const rows = list(data.submissions)
      .map(obj)
      .filter((s) => s.isCompleted !== false)
      .map((s) => readTallySubmission(s, questions, lookup));
    return { rows, next: data.hasMore === true ? { page: page + 1 } : null };
  },
};
