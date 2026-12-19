import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { analyzeLogic, type LogicIssue } from "@/domains/forms/schema/analyze";
import { buildFlowGraph, type MapIssue } from "../flow/graph";

/**
 * Every logic problem in one list (bug list HF-73): the rule checks and
 * the path checks (a question nobody reaches, a jump to nowhere, an
 * ending never used). The header's count, the Check tab and the flow map
 * all read this, so they can't disagree.
 */
export function checkLogic(
  schema: FormSchemaV1,
  paths: MapIssue[] = buildFlowGraph(schema).issues,
): { rules: LogicIssue[]; paths: MapIssue[]; count: number } {
  const rules = analyzeLogic(schema);
  return { rules, paths, count: rules.length + paths.length };
}

/** A path problem in a sentence, for lists outside the map. */
export function pathIssueText(issue: MapIssue): string {
  switch (issue.kind) {
    case "unreachable":
      return `Nobody can reach ${issue.number}, “${issue.title}”: no path leads to it.`;
    case "broken":
      return `“${issue.label}” jumps nowhere. People who get there go to ${issue.fallsTo}.`;
    case "unused_ending":
      return `The ending “${issue.title}” is never used: no rule ends the form with it.`;
  }
}

/** Every name recall reads: variables, URL fields and calculations. */
function takenNames(schema: FormSchemaV1): string[] {
  return [
    ...(schema.variables ?? []).map((v) => v.name),
    ...(schema.hiddenFields ?? []).map((h) => h.name),
    ...(schema.calculations ?? []).map((c) => c.name),
  ];
}

/** `base` if it's free, else `base_2`, `base_3`… (bug list HF-73: a new
 * score was called "score" when that name was taken). */
export function freeName(schema: FormSchemaV1, base: string): string {
  const taken = new Set(takenNames(schema));
  let name = base;
  for (let i = 2; taken.has(name); i += 1) name = `${base}_${i}`;
  return name;
}

/** The Fix for a name used twice: one keeps it and the others get the
 * next free name. URL fields keep theirs where they can (rules and links
 * use their names); variables and calculations are pointed at by id, so
 * renaming them breaks nothing. */
export function renameDuplicateNames(schema: FormSchemaV1): Partial<FormSchemaV1> {
  const all = new Set(takenNames(schema));
  const seen = new Set<string>();
  const rename = (name: string): string => {
    if (!seen.has(name)) {
      seen.add(name);
      return name;
    }
    let next = name;
    for (let i = 2; all.has(next) || seen.has(next); i += 1) next = `${name}_${i}`;
    seen.add(next);
    all.add(next);
    return next;
  };
  const patch: Partial<FormSchemaV1> = {};
  if (schema.hiddenFields)
    patch.hiddenFields = schema.hiddenFields.map((h) => ({ ...h, name: rename(h.name) }));
  if (schema.variables)
    patch.variables = schema.variables.map((v) => ({ ...v, name: rename(v.name) }));
  if (schema.calculations)
    patch.calculations = schema.calculations.map((c) => ({ ...c, name: rename(c.name) }));
  return patch;
}
