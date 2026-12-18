import {
  optionId,
  plainText,
  type ImportedForm,
  type ImportedJump,
} from "@/domains/forms/import/build";
import { list, num, obj, str, type ExtraItem, type LoadedForm, type Obj } from "./types";

/**
 * Microsoft Forms from its public link (P3 spec 60). The response page
 * names the form JSON it loads itself (`prefetchFormUrl`); that JSON
 * holds the questions, each with a `questionInfo` string of settings.
 * Neither is documented, so the parser is pinned by saved fixtures and
 * fails with a clear message rather than building half a form.
 */

/** The form JSON's address from the response page, or null. */
export function microsoftFormDataUrl(html: string, pageUrl: string): string | null {
  const m =
    /"prefetchFormUrl"\s*:\s*"((?:[^"\\]|\\.)+)"/.exec(html) ??
    /prefetchFormUrl\s*[:=]\s*'([^']+)'/.exec(html);
  if (!m) return null;
  let raw = m[1];
  try {
    raw = JSON.parse(`"${m[1]}"`) as string;
  } catch {
    raw = m[1].replace(/\\\//g, "/").replace(/\\u0026/gi, "&");
  }
  try {
    return new URL(raw, pageUrl).toString();
  } catch {
    return null;
  }
}

/** The form object (with its questions) in the loaded JSON, or null. */
export function findMicrosoftForm(payload: unknown): Obj | null {
  const seen = new Set<unknown>();
  const visit = (node: unknown, depth: number): Obj | null => {
    if (depth > 5 || !node || typeof node !== "object" || seen.has(node)) return null;
    seen.add(node);
    const o = obj(node);
    if (Array.isArray(o.questions) && typeof o.title === "string") return o;
    for (const key of ["form", "data", "value", "Form"]) {
      const found = visit(o[key], depth + 1);
      if (found) return found;
    }
    return null;
  };
  return visit(payload, 0);
}

function info(q: Obj): Obj {
  if (typeof q.questionInfo === "string") {
    try {
      return obj(JSON.parse(q.questionInfo));
    } catch {
      return {};
    }
  }
  return obj(q.questionInfo);
}

export function parseMicrosoftForm(form: Obj): LoadedForm {
  const out: ImportedForm = {
    title: plainText(form.title, 200) || "Imported form",
    description: plainText(form.description, 2000) || undefined,
    layout: "classic",
    items: [],
    endings: [],
    jumps: [],
    logicNotes: [],
    notes: [
      "Microsoft Forms' theme isn't copied; pick colours and fonts in Design.",
      "Past responses can't be imported from a public link. Export them from Microsoft Forms as a spreadsheet if you need them.",
    ],
  };
  const items: ExtraItem[] = [];
  const questions = list(form.questions)
    .map(obj)
    .sort((a, b) => (num(a.order) ?? 0) - (num(b.order) ?? 0));
  const children = new Map<string, Obj[]>();
  for (const q of questions) {
    const group = str(q.groupId);
    if (group && str(q.type) === "Question.MatrixChoice") {
      children.set(group, [...(children.get(group) ?? []), q]);
    }
  }
  const branches: { from: string; label: string; target: string }[] = [];
  for (const q of questions) {
    const type = str(q.type);
    const id = str(q.id);
    const label = plainText(q.title, 1000);
    const named = label || "Untitled";
    const i = info(q);
    const base = {
      sourceId: id,
      label,
      required: q.required === true,
      description: plainText(q.subtitle, 2000) || undefined,
    };
    switch (type) {
      case "Question.MatrixChoice":
        continue; // read with its group
      case "Question.TextField": {
        const numeric =
          str(obj(i.Restriction).type) === "number" || i.IsMathQuiz === true;
        out.items.push({
          ...base,
          type: numeric ? "number" : i.Multiline === true ? "long_text" : "short_text",
          status: "imported",
        });
        continue;
      }
      case "Question.Choice": {
        const choices = list(i.Choices).map(obj);
        const options = choices
          .filter((c) => c.IsGenerated !== true)
          .map((c) => ({ id: optionId(), label: plainText(c.Description, 500) }))
          .filter((o) => o.label);
        if (options.length === 0) {
          out.items.push({ unknown: true, label: named, note: "It has no options." });
          continue;
        }
        const multiple = num(i.ChoiceType) === 2;
        const dropdown = i.ShowDropdown === true || num(i.ChoiceType) === 3;
        out.items.push({
          ...base,
          type: multiple ? "multi_select" : dropdown ? "dropdown" : "single_select",
          settings: {
            options,
            ...(i.AllowOtherAnswer === true && !dropdown ? { allowOther: true } : {}),
          },
          status: "imported",
        });
        for (const c of choices) {
          const target = str(obj(c.BranchInfo).TargetQuestionId);
          if (target)
            branches.push({ from: id, label: plainText(c.Description, 500), target });
        }
        continue;
      }
      case "Question.Rating": {
        const length = num(i.Length) ?? 5;
        out.items.push({
          ...base,
          type: "rating",
          settings: { scale: length > 5 ? 10 : 5 },
          status: length === 5 || length === 10 ? "imported" : "converted",
          ...(length === 5 || length === 10
            ? {}
            : { note: `Ratings here are out of 5 or 10 (it was out of ${length}).` }),
        });
        continue;
      }
      case "Question.NPS":
        out.items.push({
          ...base,
          type: "opinion_scale",
          settings: { min: 0, max: 10 },
          status: "converted",
          note: "Net Promoter Score became a 0–10 scale.",
        });
        continue;
      case "Question.DateTime":
        out.items.push({ ...base, type: "date", status: "imported" });
        continue;
      case "Question.MatrixChoiceGroup": {
        const columns = list(i.Choices)
          .map(obj)
          .map((c) => ({ id: optionId(), label: plainText(c.Description, 300) }))
          .filter((c) => c.label);
        const rows = (children.get(id) ?? []).map((r) => ({
          id: optionId(),
          label: plainText(r.title, 300),
        }));
        if (rows.length === 0 || columns.length < 2) {
          out.items.push({
            unknown: true,
            label: named,
            note: "Its grid couldn't be read.",
          });
          continue;
        }
        out.items.push({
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
      case "Question.ColumnGroup":
      case "Question.Section":
        out.items.push({
          ...base,
          required: false,
          type: "page_break",
          label: label || "Next section",
          status: "imported",
        });
        continue;
      case "Question.Ranking":
        out.items.push({
          unknown: true,
          label: named,
          note: "Ranking questions aren't imported from Microsoft Forms. Add a Ranking question if you need one.",
        });
        continue;
      case "Question.FileUpload":
        out.items.push({
          unknown: true,
          label: named,
          note: "File uploads in Microsoft Forms need an organisation sign-in, so they aren't imported.",
        });
        continue;
      default:
        out.items.push({
          unknown: true,
          label: named,
          note: `“${type.replace(/^Question\./, "") || "unknown"}” questions aren't imported.`,
        });
    }
  }
  const ids = new Set(questions.map((q) => str(q.id)));
  for (const b of branches) {
    let to: ImportedJump["to"] | null = null;
    if (b.target === "-1" || /end|submit/i.test(b.target)) to = { kind: "end" };
    else if (ids.has(b.target)) to = { kind: "question", sourceId: b.target };
    if (!to) {
      items.push({
        kind: "logic",
        ref: `branch_${b.from}`,
        result: "skipped",
        label: `Branch from “${b.label}”`,
        note: "It goes to something that wasn't imported, so it was left out.",
      });
      continue;
    }
    out.jumps.push({ fromSourceId: b.from, optionLabel: b.label || null, to });
  }
  return { form: out, items, lookup: {} };
}
