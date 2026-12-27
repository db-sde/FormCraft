import { endingTitleFor, outcomeOfEnding } from "@/domains/quiz/outcomes";
import type { ActionV1, Condition, RuleV1 } from "@/domains/forms/schema/logic-model";
import { readableRecall, readableTitle } from "@/domains/logic/recall-pattern";
import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";
import { allRules } from "@/domains/forms/references";
import { OTHER_PREFIX } from "@/domains/logic/validate-answer";
import { describeCondition, formPages, numberedQuestions } from "../logic/logic-ui";

/**
 * The Build tab's flow map (Formflow features, stage 4), drawn from the
 * form itself: question order, rules and endings, exactly what the list
 * builder saves. Nothing here is a second copy of the logic, so the map
 * and the list can never disagree.
 */

export type MapNode =
  | { kind: "start"; id: typeof START_ID }
  | {
      kind: "question";
      id: string;
      number: number;
      type: QuestionV1["type"];
      title: string;
      /** Enabled rules that run after this question. */
      ruleCount: number;
      /** It has a "show only if" condition. */
      shownSometimes: boolean;
      shownWhen: string | null;
      /** On a page a rule shows or hides (P1 spec 9): "Page 4 · rule 3". */
      pageRule: string | null;
      unreachable: boolean;
      /** Rules after it that jump nowhere. */
      broken: number;
    }
  | { kind: "ending"; id: string; title: string; isDefault: boolean; unused: boolean }
  /** Where a broken rule's line ends: a small ✕. */
  | { kind: "nowhere"; id: string; ruleId: string };

export type MapEdge =
  | { kind: "next"; id: string; from: string; to: string }
  | {
      kind: "rule";
      id: string;
      from: string;
      to: string;
      ruleId: string;
      label: string;
      /** No condition: everyone goes this way, so it's drawn solid. */
      always: boolean;
      broken: boolean;
    };

export type MapIssue =
  | {
      kind: "unreachable";
      questionId: string;
      number: number;
      title: string;
      /** A reachable question it could follow instead. */
      moveAfter: { questionId: string; number: number } | null;
    }
  | {
      kind: "broken";
      ruleId: string;
      questionId: string | null;
      number: number | null;
      label: string;
      was: string | null;
      /** Where people go meanwhile: "5" or an ending's title. */
      fallsTo: string;
    }
  | { kind: "unused_ending"; endingId: string; title: string };

export type FlowGraph = {
  nodes: MapNode[];
  edges: MapEdge[];
  issues: MapIssue[];
  /** Changes only when the graph's shape does (a node added or removed, a
   * line moved), never on text edits: the layout re-runs on this. */
  shapeKey: string;
};

export const START_ID = "__start";
export const nowhereId = (ruleId: string) => `__nowhere:${ruleId}`;

const LABEL_MAX = 28;
const NAVIGATION = new Set<ActionV1["type"]>([
  "jump_to_question",
  "jump_to_ending",
  "go_to_highest",
]);
/** Choice questions where one rule per answer can cover every answer. */
const SINGLE_ANSWER_TYPES = new Set(["single_select", "dropdown", "yes_no"]);

function clip(text: string, max = LABEL_MAX): string {
  const t = text.replace(/\s+/g, " ").trim();
  return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

function questionTitle(q: QuestionV1, schema: FormSchemaV1): string {
  return (
    readableRecall(q.label.replace(/\s+/g, " ").trim(), schema.questions) ||
    "Untitled question"
  );
}

function options(q: QuestionV1 | undefined): { id: string; label: string }[] {
  return (q?.settings as { options?: { id: string; label: string }[] })?.options ?? [];
}

function literal(value: unknown, q: QuestionV1 | undefined): string {
  if (typeof value === "boolean" && q?.type === "yes_no") {
    const s = q.settings as { yesLabel?: string; noLabel?: string };
    return value ? s.yesLabel || "Yes" : s.noLabel || "No";
  }
  const option = options(q).find((o) => o.id === value);
  if (option) return option.label.trim() || "this answer";
  if (typeof value === "string" && value.startsWith(OTHER_PREFIX)) return "Other";
  if (typeof value === "number") return String(value);
  if (typeof value === "string") return value;
  return String(value);
}

/**
 * A rule's condition in short form, for the label on its line: the answer
 * itself ("Online MBA"), or "Less than 2" for a number. Anything more
 * involved falls back to the rule's sentence, clipped.
 */
export function shortCondition(
  when: Condition | undefined,
  schema: FormSchemaV1,
  questionId: string | null,
): string {
  if (!when) return "Any answer";
  // The rule panel saves even one comparison as a group of one (QA
  // NF26-13): look through it. An empty "all" group always matches.
  if (when.type === "all" || when.type === "any") {
    if (when.conditions.length === 0)
      return when.type === "all" ? "Any answer" : clip(describeCondition(when, schema));
    if (when.conditions.length === 1)
      return shortCondition(when.conditions[0], schema, questionId);
    const parts = when.conditions.map((c) => compareShort(c, schema, questionId));
    if (parts.every((p): p is string => p !== null))
      return clip(parts.join(when.type === "all" ? " and " : " or "));
    return clip(describeCondition(when, schema));
  }
  return clip(compareShort(when, schema, questionId) ?? describeCondition(when, schema));
}

/** One comparison of an answer in short form, or null when it needs the
 * full sentence. */
function compareShort(
  when: Condition,
  schema: FormSchemaV1,
  questionId: string | null,
): string | null {
  if (when.type === "compare" && when.left.type === "answer" && !when.left.field) {
    const leftId = when.left.questionId;
    const own = leftId === questionId;
    const q = schema.questions.find((x) => x.id === leftId);
    const right = when.right?.type === "literal" ? when.right.value : undefined;
    const right2 = when.right2?.type === "literal" ? when.right2.value : undefined;
    const values = Array.isArray(right) ? right : right === undefined ? [] : [right];
    const list = values.map((v) => literal(v, q)).join(" or ");
    const short = (() => {
      switch (when.op) {
        case "eq":
        case "any_of":
        case "on":
          return values.length ? list : null;
        case "contains":
          return q && options(q).length ? list : `Contains “${list}”`;
        case "all_of":
          return values.length ? values.map((v) => literal(v, q)).join(" and ") : null;
        case "neq":
        case "none_of":
          return values.length ? `Not ${list}` : null;
        case "not_contains":
          return q && options(q).length ? `Not ${list}` : `Doesn't contain “${list}”`;
        case "lt":
          return `Less than ${list}`;
        case "lte":
          return `${list} or less`;
        case "gt":
          return `More than ${list}`;
        case "gte":
          return `${list} or more`;
        case "between":
          return `${list} to ${literal(right2, q)}`;
        case "not_between":
          return `Not ${list} to ${literal(right2, q)}`;
        case "before":
          return `Before ${list}`;
        case "after":
          return `After ${list}`;
        case "starts_with":
          return `Starts with “${list}”`;
        case "ends_with":
          return `Ends with “${list}”`;
        case "is_empty":
          return "No answer";
        case "is_not_empty":
          return "Any answer";
        case "is_true":
          return "Yes";
        case "is_false":
          return "No";
        default:
          return null;
      }
    })();
    // Another question's answer needs its number to make sense.
    if (short && own) return short;
    if (short) {
      const n = numberedQuestions(schema).find((e) => e.question.id === q?.id)?.number;
      return n ? `${n}: ${short}` : short;
    }
  }
  return null;
}

/** The answers of a single-answer question this rule's condition matches,
 * when it checks only that question's answer against fixed values. */
function matchedAnswers(rule: RuleV1, q: QuestionV1): string[] | null {
  let when = rule.when;
  // A group of one, as the rule panel saves it.
  while (
    when &&
    (when.type === "all" || when.type === "any") &&
    when.conditions.length === 1
  )
    when = when.conditions[0];
  if (!when || when.type !== "compare") return null;
  if (when.left.type !== "answer" || when.left.questionId !== q.id || when.left.field)
    return null;
  if (when.right?.type !== "literal") return null;
  const value = when.right.value;
  const values = Array.isArray(value) ? value : [value];
  if (when.op === "eq" || when.op === "any_of" || when.op === "contains")
    return values.map(String);
  return null;
}

/** Every answer this question can get, as matchedAnswers names them. */
function allAnswers(q: QuestionV1): string[] | null {
  if (q.type === "yes_no") return ["true", "false"];
  const s = q.settings as { allowOther?: boolean };
  if (s.allowOther) return null;
  const list = options(q).map((o) => o.id);
  return list.length ? list : null;
}

/** Rules always send people elsewhere from here: one with no condition,
 * or, on a required single-answer question, one for every answer. Then
 * there's no "next question" line. */
function alwaysLeaves(q: QuestionV1 | null, rules: RuleV1[]): boolean {
  const navigating = rules.filter((r) => r.then.some((a) => NAVIGATION.has(a.type)));
  if (
    navigating.some(
      (r) => !r.when || (r.when.type === "all" && r.when.conditions.length === 0),
    )
  )
    return true;
  if (!q || !q.required || !SINGLE_ANSWER_TYPES.has(q.type)) return false;
  const every = allAnswers(q);
  if (!every) return false;
  const covered = new Set(navigating.flatMap((r) => matchedAnswers(r, q) ?? []));
  return every.every((a) => covered.has(a));
}

export function buildFlowGraph(schema: FormSchemaV1): FlowGraph {
  const steps = numberedQuestions(schema).filter(
    ({ question: q }) => q.type !== "welcome_screen" && q.type !== "page_break",
  );
  const ordered = [...schema.questions].sort((a, b) => a.order - b.order);
  const stepIds = new Set(steps.map((s) => s.question.id));
  const numberOf = new Map(steps.map((s) => [s.question.id, s.number]));
  const endingIds = new Set(schema.endings.map((e) => e.id));
  const defaultEnding = schema.endings.find((e) => e.isDefault) ?? schema.endings[0];
  const rules = allRules(schema).filter((r) => !r.disabled);
  const after = (id: string) =>
    rules.filter((r) => r.on.event === "question_answered" && r.on.questionId === id);
  const started = rules.filter((r) => r.on.event === "form_started");
  const completed = rules.filter((r) => r.on.event === "form_completed");

  /** A jump to a welcome screen or page break lands on the next step. */
  function landing(questionId: string): string | null {
    if (stepIds.has(questionId)) return questionId;
    const at = ordered.findIndex((q) => q.id === questionId);
    if (at === -1) return null;
    return ordered.slice(at + 1).find((q) => stepIds.has(q.id))?.id ?? null;
  }

  const edges: MapEdge[] = [];
  const nowhere: MapNode[] = [];
  const brokenRules: { rule: RuleV1; from: string; was: string | null }[] = [];

  function ruleEdges(rule: RuleV1, from: string, labelFor: string | null) {
    const label = shortCondition(rule.when, schema, labelFor);
    rule.then.forEach((action, i) => {
      const id = `rule:${rule.id}:${i}`;
      const base = {
        kind: "rule" as const,
        id,
        from,
        ruleId: rule.id,
        always: !rule.when,
      };
      if (action.type === "jump_to_question") {
        const to = landing(action.questionId);
        if (to) edges.push({ ...base, to, label, broken: false });
        else broken(action.type, null);
      } else if (action.type === "jump_to_ending") {
        if (endingIds.has(action.endingId))
          edges.push({ ...base, to: action.endingId, label, broken: false });
        else broken(action.type, null);
      } else if (action.type === "jump_unset") {
        broken(action.type, action.was ?? null);
      } else if (action.type === "go_to_highest") {
        const names = new Map((schema.variables ?? []).map((v) => [v.id, v.name]));
        action.candidates.forEach((c, j) => {
          if (!endingIds.has(c.endingId)) return;
          edges.push({
            ...base,
            id: `${id}:${j}`,
            to: c.endingId,
            label: clip(`Highest: ${names.get(c.variableId) ?? "score"}`),
            always: false,
            broken: false,
          });
        });
      }
      function broken(_type: string, was: string | null) {
        if (brokenRules.some((b) => b.rule.id === rule.id)) return;
        const target = nowhereId(rule.id);
        nowhere.push({ kind: "nowhere", id: target, ruleId: rule.id });
        edges.push({ ...base, to: target, label, broken: true });
        brokenRules.push({ rule, from, was });
      }
    });
  }

  // Start: straight to the first question, unless a rule at the start
  // always ends the form.
  const first = steps[0]?.question.id ?? defaultEnding.id;
  if (!alwaysLeaves(null, started))
    edges.push({ kind: "next", id: `next:${START_ID}`, from: START_ID, to: first });
  for (const rule of started) ruleEdges(rule, START_ID, null);

  steps.forEach(({ question: q }, i) => {
    const own = after(q.id);
    const last = i === steps.length - 1;
    if (!alwaysLeaves(q, own)) {
      // Off the end of the form, the end-of-form rules pick the ending;
      // the default one only when none always does.
      const to = steps[i + 1]?.question.id ?? defaultEnding.id;
      if (!last || !alwaysLeaves(null, completed))
        edges.push({ kind: "next", id: `next:${q.id}`, from: q.id, to });
      if (last) for (const rule of completed) ruleEdges(rule, q.id, null);
    }
    for (const rule of own) ruleEdges(rule, q.id, q.id);
  });
  if (steps.length === 0) for (const rule of completed) ruleEdges(rule, START_ID, null);

  // Who can get where: breadth-first from Start.
  const out = new Map<string, string[]>();
  for (const e of edges) {
    if (e.kind === "rule" && e.broken) continue;
    out.set(e.from, [...(out.get(e.from) ?? []), e.to]);
  }
  const reached = new Set<string>([START_ID]);
  const queue = [START_ID];
  while (queue.length) {
    for (const to of out.get(queue.shift()!) ?? []) {
      if (reached.has(to)) continue;
      reached.add(to);
      queue.push(to);
    }
  }
  const incoming = new Set(
    edges.filter((e) => !(e.kind === "rule" && e.broken)).map((e) => e.to),
  );
  const hasNext = new Set(edges.filter((e) => e.kind === "next").map((e) => e.from));

  // Pages rules show or hide (P1 spec 9), drawn dashed with the rules.
  const allOrdered = allRules(schema);
  const pageRules = new Map<string, number[]>();
  for (const rule of rules) {
    for (const a of rule.then) {
      if (a.type !== "show_page" && a.type !== "hide_page") continue;
      const list = pageRules.get(a.pageId) ?? [];
      const n = allOrdered.indexOf(rule) + 1;
      if (!list.includes(n)) list.push(n);
      pageRules.set(a.pageId, list);
    }
  }
  const pageNumber = new Map(formPages(schema).map((p) => [p.id, p.number]));
  const pageOf = new Map<string, string>();
  {
    let page: string | null = null;
    for (const q of ordered) {
      if (q.type === "page_break") page = q.id;
      else if (page) pageOf.set(q.id, page);
    }
  }
  const pageRuleOf = (id: string) => {
    const page = pageOf.get(id);
    const numbers = page ? pageRules.get(page) : undefined;
    if (!page || !numbers) return null;
    return `Page ${pageNumber.get(page)} · rule${numbers.length === 1 ? "" : "s"} ${numbers.join(", ")}`;
  };

  const nodes: MapNode[] = [{ kind: "start", id: START_ID }];
  for (const { question: q, number } of steps) {
    const pageRule = pageRuleOf(q.id);
    nodes.push({
      kind: "question",
      id: q.id,
      number,
      type: q.type,
      title: questionTitle(q, schema),
      ruleCount: after(q.id).length,
      shownSometimes: !!q.visibleIf || pageRule !== null,
      shownWhen: q.visibleIf ? describeCondition(q.visibleIf, schema) : null,
      pageRule,
      unreachable: !reached.has(q.id),
      broken: brokenRules.filter((b) => b.from === q.id).length,
    });
  }
  for (const e of schema.endings) {
    nodes.push({
      kind: "ending",
      id: e.id,
      title:
        readableRecall(
          endingTitleFor(schema, e).replace(/\s+/g, " ").trim(),
          schema.questions,
        ) || "Untitled ending",
      isDefault: e.id === defaultEnding.id,
      // An outcome's ending is reached by the scoring, not by a rule
      // (round-two retest: Logic check called it never used).
      unused:
        e.id !== defaultEnding.id &&
        !incoming.has(e.id) &&
        !outcomeOfEnding(schema, e.id),
    });
  }
  nodes.push(...nowhere);

  const issues: MapIssue[] = [];
  steps.forEach(({ question: q, number }, i) => {
    if (reached.has(q.id)) return;
    // The nearest reachable question before it whose next line it could
    // take over; failing that, the nearest after it.
    const fits = (s: (typeof steps)[number]) =>
      reached.has(s.question.id) && hasNext.has(s.question.id);
    const before = steps.slice(0, i).reverse().find(fits);
    const later = steps.slice(i + 1).find(fits);
    const target = before ?? later;
    issues.push({
      kind: "unreachable",
      questionId: q.id,
      number,
      title: questionTitle(q, schema),
      moveAfter: target
        ? { questionId: target.question.id, number: target.number }
        : null,
    });
  });
  for (const { rule, from, was } of brokenRules) {
    const questionId = from === START_ID ? null : from;
    const at = steps.findIndex((s) => s.question.id === questionId);
    const next = at === -1 ? undefined : steps[at + 1];
    issues.push({
      kind: "broken",
      ruleId: rule.id,
      questionId,
      number: questionId ? (numberOf.get(questionId) ?? null) : null,
      label: shortCondition(rule.when, schema, questionId),
      was: was && readableTitle(was, schema.questions),
      fallsTo: next
        ? String(next.number)
        : `“${readableTitle(defaultEnding.title, schema.questions, "the ending")}”`,
    });
  }
  for (const n of nodes) {
    if (n.kind === "ending" && n.unused)
      issues.push({ kind: "unused_ending", endingId: n.id, title: n.title });
  }

  const shapeKey = [
    nodes.map((n) => n.id).join(","),
    edges.map((e) => `${e.from}>${e.to}`).join(","),
  ].join("|");

  return { nodes, edges, issues, shapeKey };
}

/** Is `to` later than `from` in the form, so a jump there goes forward? */
export function isForward(schema: FormSchemaV1, from: string, to: string): boolean {
  const ordered = [...schema.questions].sort((a, b) => a.order - b.order);
  const a = ordered.findIndex((q) => q.id === from);
  const b = ordered.findIndex((q) => q.id === to);
  return a !== -1 && b > a;
}

/** The answers of a choice question with no rule of their own yet, for
 * the drag-to-connect popover. */
export function answersWithoutRule(
  schema: FormSchemaV1,
  questionId: string,
): { id: string; label: string; value: string | boolean }[] {
  const q = schema.questions.find((x) => x.id === questionId);
  if (!q) return [];
  const taken = new Set(
    allRules(schema)
      .filter(
        (r) =>
          !r.disabled &&
          r.on.event === "question_answered" &&
          r.on.questionId === questionId &&
          r.then.some((a) => NAVIGATION.has(a.type) || a.type === "jump_unset"),
      )
      .flatMap((r) => matchedAnswers(r, q) ?? []),
  );
  if (q.type === "yes_no") {
    return ([true, false] as const)
      .filter((v) => !taken.has(String(v)))
      .map((v) => ({ id: String(v), label: literal(v, q), value: v }));
  }
  return options(q)
    .filter((o) => !taken.has(o.id))
    .map((o) => ({ id: o.id, label: o.label.trim() || "Untitled answer", value: o.id }));
}

/** Question types the drag-to-connect popover asks "which answer?" for. */
export const ASKS_WHICH_ANSWER = new Set([
  "single_select",
  "dropdown",
  "yes_no",
  "multi_select",
]);
