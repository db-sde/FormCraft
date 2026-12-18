import { buildImportedSchema } from "@/domains/forms/import/build";
import type { ImportReport } from "@/domains/forms/import/report";
import { compileFormSchema } from "@/domains/forms/schema/compile";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { EXTRAS_FIELD } from "./answers";
import type { LoadedForm } from "./adapters/types";
import type { ImportCounts, ReviewItem } from "./rules";
import type { ImportTool } from "./tools";

/**
 * What one imported form becomes (P3 spec 60): its draft, the snapshot
 * its past responses point at, the report on the form, the review's
 * items and the totals. Pure: the job writes it in one transaction.
 */

export type FormPlan = {
  title: string;
  draft: FormSchemaV1;
  /** The snapshot version (only when responses come). */
  compiled: unknown | null;
  report: ImportReport;
  items: ReviewItem[];
  counts: ImportCounts;
  questionIds: Record<string, string>;
  hiddenNames: Record<string, string>;
};

export function planForm(
  loaded: LoadedForm,
  tool: ImportTool,
  sourceUrl: string,
  options: { responses: boolean },
  now: Date = new Date(),
): FormPlan {
  const form = { ...loaded.form, hiddenFields: [...(loaded.form.hiddenFields ?? [])] };
  // Unmapped answers go to one hidden field, so it must exist.
  if (options.responses && !form.hiddenFields.includes(EXTRAS_FIELD)) {
    form.hiddenFields.push(EXTRAS_FIELD);
  }
  const built = buildImportedSchema(form, { kind: tool, url: sourceUrl }, now);
  const items: ReviewItem[] = [];
  const q = { imported: 0, changed: 0, skipped: 0 };
  built.report.fields.forEach((f, i) => {
    const result =
      f.status === "imported"
        ? "imported"
        : f.status === "converted"
          ? "changed"
          : "skipped";
    q[result] += 1;
    items.push({
      kind: "question",
      source_ref: f.questionId ?? `field_${i + 1}`,
      result,
      label: f.label || "Untitled",
      note: f.note ?? (result === "imported" ? "Imported as it was." : null),
      question_id: f.questionId ?? null,
    });
  });
  const logicSkipped =
    built.report.logic.notes.length +
    loaded.items.filter((i) => i.kind === "logic").length;
  if (built.report.logic.imported > 0) {
    const n = built.report.logic.imported;
    items.push({
      kind: "logic",
      source_ref: "jumps",
      result: "imported",
      label: n === 1 ? "1 jump" : `${n} jumps`,
      note: `Became “Go to” rules.`,
      question_id: null,
    });
  }
  built.report.logic.notes.forEach((note, i) =>
    items.push({
      kind: "logic",
      source_ref: `logic_note_${i + 1}`,
      result: "skipped",
      label: "Logic",
      note,
      question_id: null,
    }),
  );
  for (const extra of loaded.items) {
    items.push({
      kind: extra.kind,
      source_ref: extra.ref,
      result: extra.result,
      label: extra.label,
      note: extra.note,
      question_id: null,
    });
  }
  const hidden = Object.keys(built.hiddenNames).filter((h) => h !== EXTRAS_FIELD);
  if (hidden.length > 0) {
    items.push({
      kind: "setting",
      source_ref: "hidden_fields",
      result: "imported",
      label: hidden.join(", "),
      note: "Imported as hidden fields.",
      question_id: null,
    });
  }
  built.report.notes.forEach((note, i) =>
    items.push({
      kind: "setting",
      source_ref: `note_${i + 1}`,
      result: /isn't copied|weren't copied|can't be imported/i.test(note)
        ? "skipped"
        : "changed",
      label: "Form setting",
      note,
      question_id: null,
    }),
  );

  let compiled: unknown = null;
  if (options.responses) {
    try {
      compiled = compileFormSchema(built.schema).schema;
    } catch {
      compiled = built.schema;
    }
  }
  return {
    title: built.schema.meta.title,
    draft: built.schema,
    compiled,
    report: built.report,
    items,
    counts: {
      questions: q,
      logic: { imported: built.report.logic.imported, skipped: logicSkipped },
      responses: 0,
      files: 0,
      extras: 0,
      sourceResponses: loaded.responseCount ?? null,
    },
    questionIds: built.questionIds,
    hiddenNames: built.hiddenNames,
  };
}
