import { isChoicePick } from "@/domains/choice-lists/model";
import type { CompiledFormV1 } from "@/domains/forms/schema/compile";
import type {
  ActionV1,
  CompareOperator,
  QuestionPoolV1,
  RuleV1,
  Value,
  VariableV1,
} from "@/domains/forms/schema/logic-model";
import type { FormSchemaV1, LogicRuleV1, QuestionV1 } from "@/domains/forms/schema/v1";
import { questionsLeftOut } from "./random";
import { adaptiveSequence } from "./adaptive";
import { availableOptionIds } from "@/domains/forms/options";
import { evaluateCondition } from "./conditions";
import { asDate, asNumber, evaluateExpr, todayIn, type ExprContext } from "./expressions";
import { evaluateCalculations, type CalcValues } from "./calculations";
import {
  hiddenQuestionIds,
  readsAnswerOf,
  withoutHiddenAnswers,
} from "@/domains/forms/hidden-ids";
import { STATE_ACTIONS as STATE_ACTION_TYPES } from "@/domains/forms/schema/logic-model";
import type { OutcomesV1 } from "@/domains/forms/schema/v1";
import {
  addToTally,
  decideOutcome,
  emptyTally,
  outcomesOf,
  type OutcomeResult,
  type OutcomeTally,
} from "@/domains/quiz/outcomes";

/**
 * The logic engine (docs/logic-engine.md §2). One deterministic,
 * side-effect-free interpreter used by the builder's Preview and
 * simulator, the public form, and the server at submission — so what a
 * creator tests is exactly what respondents get and what the server
 * enforces.
 */

export type AnswerMap = Record<string, unknown>;

export type NextStep =
  { type: "question"; questionId: string } | { type: "ending"; endingId: string };

export type TraceEntry =
  | { kind: "question_shown"; questionId: string }
  | {
      kind: "question_skipped";
      questionId: string;
      reason?: "condition" | "pool" | "hidden" | "page";
    }
  | { kind: "rule_matched"; ruleId: string }
  | { kind: "rule_not_matched"; ruleId: string }
  | {
      kind: "variable_changed";
      variableId: string;
      from: Value;
      to: Value;
      ruleId?: string;
      questionId?: string;
      optionId?: string;
    }
  | { kind: "jump"; ruleId: string; to: NextStep }
  | {
      kind: "ending";
      endingId: string;
      ruleId?: string;
      reason: "rule" | "highest" | "outcome" | "default";
    }
  | { kind: "warning"; message: string; ruleId?: string };

export type EngineOptions = {
  /** Values from the form's URL; only declared hidden fields are read. */
  hidden?: Record<string, string | undefined>;
  /** The clock for date logic; pin it to replay a past evaluation. */
  now?: Date;
  /** The response's random seed: which pool questions it's asked. */
  seed?: string;
};

export type EngineState = {
  variables: Record<string, Value>;
  trace: TraceEntry[];
  /** An ending chosen by the rules of a question that was skipped (left
   * out of a random pool, or hidden) — it stands in for the question's
   * own rules, where it would have been. */
  skippedEnding?: NextStep & { ruleId: string };
  /** Outcome quizzes (P3 spec 56): points so far, and the outcome once
   * the form ends. */
  tally?: OutcomeTally;
  outcome?: OutcomeResult | null;
};

const MAX_TRACE = 2000;

/** Engine rules = legacy `logic` (translated) then `rules`, in order. */
type NormalizedRule = RuleV1;

type Run = {
  compiled: CompiledFormV1;
  schema: FormSchemaV1;
  answers: AnswerMap;
  ctxBase: Omit<ExprContext, "variables">;
  /** Pool questions this response isn't asked. */
  leftOut: Set<string>;
  /** Hidden on the live form (P1 spec 10): never shown, answers unread. */
  hidden: ReadonlySet<string>;
  /** Adaptive groups: for each member question, its group and where the
   * group starts in the form's order. */
  adaptive: Map<string, AdaptiveGroup>;
  seed: string;
  /** The outcome quiz's scoring, when it's on (P3 spec 56). */
  outcomes: OutcomesV1 | null;
  rules: NormalizedRule[];
  variables: Map<string, VariableV1>;
  questions: Map<string, QuestionV1>;
  /** Calculation values for a set of variable values (they change by
   * replacement, so the object identifies the moment). */
  calcCache: WeakMap<object, CalcValues>;
  /** P1 spec 9: each question's page (its page break's id; none on the
   * first page), the rules with require / optional / show page / hide
   * page actions, the pages that start hidden, and what those rules say
   * for a set of variable values. */
  pageOf: Map<string, string>;
  stateRules: NormalizedRule[];
  startsHidden: ReadonlySet<string>;
  stateCache: WeakMap<object, RuleStates>;
};

/** What the state rules (P1 spec 9) say right now: pages skipped, and
 * questions whose "required" a rule changes. */
export type RuleStates = {
  hiddenPages: ReadonlySet<string>;
  required: ReadonlyMap<string, boolean>;
};

type AdaptiveGroup = {
  pool: QuestionPoolV1;
  firstIndex: number;
  /** Worked out once per run: the answers don't change during one. */
  sequence?: { asked: string[]; complete: boolean };
};

// --- rule normalisation ------------------------------------------------------

const LEGACY_OPERATOR: Record<LogicRuleV1["operator"], CompareOperator> = {
  equals: "eq",
  not_equals: "neq",
  contains: "contains",
  gt: "gt",
  lt: "lt",
  is_answered: "is_not_empty",
  is_not_answered: "is_empty",
};

/** A legacy single-question rule, expressed in the rule model. */
export function legacyToRule(rule: LogicRuleV1): NormalizedRule {
  const op = LEGACY_OPERATOR[rule.operator];
  const needsValue =
    rule.operator !== "is_answered" && rule.operator !== "is_not_answered";
  return {
    id: rule.id,
    on: { event: "question_answered", questionId: rule.questionId },
    when: {
      type: "compare",
      left: { type: "answer", questionId: rule.questionId },
      op,
      right: needsValue
        ? { type: "literal", value: (rule.value ?? null) as Value }
        : undefined,
    },
    then: [rule.action],
  };
}

const ruleCache = new WeakMap<FormSchemaV1, NormalizedRule[]>();

export function normalizedRules(schema: FormSchemaV1): NormalizedRule[] {
  const cached = ruleCache.get(schema);
  if (cached) return cached;
  const rules = [
    ...schema.logic.map(legacyToRule),
    ...(schema.rules ?? []).filter((r) => !r.disabled),
  ];
  ruleCache.set(schema, rules);
  return rules;
}

// --- context -------------------------------------------------------------------

function resolveHidden(
  schema: FormSchemaV1,
  provided: Record<string, string | undefined> = {},
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const field of schema.hiddenFields ?? []) {
    const raw = provided[field.name];
    const value = typeof raw === "string" && raw !== "" ? raw : field.default;
    if (value !== undefined) out[field.name] = value.slice(0, 500);
  }
  return out;
}

function createRun(
  compiled: CompiledFormV1,
  answers: AnswerMap,
  options: EngineOptions,
): Run {
  const schema = compiled.schema;
  // A hidden question's answer (a link value may still be saved) is
  // read by nothing: rules, calculations and checks see it as empty.
  answers = withoutHiddenAnswers(schema, answers);
  const adaptive = new Map<string, AdaptiveGroup>();
  for (const pool of schema.pools ?? []) {
    if (!pool.adaptive) continue;
    const indexes = pool.questionIds
      .map((id) => compiled.orderedQuestionIds.indexOf(id))
      .filter((i) => i >= 0);
    const group: AdaptiveGroup = { pool, firstIndex: Math.min(...indexes) };
    for (const id of pool.questionIds) adaptive.set(id, group);
  }
  return {
    compiled,
    schema,
    answers,
    adaptive,
    seed: options.seed ?? "",
    outcomes: outcomesOf(schema),
    ctxBase: {
      answers,
      hidden: resolveHidden(schema, options.hidden),
      today: todayIn(options.now ?? new Date(), schema.meta.timezone),
    },
    rules: normalizedRules(schema),
    leftOut: schema.pools?.length
      ? questionsLeftOut(schema, options.seed ?? "")
      : new Set(),
    hidden: hiddenQuestionIds(schema),
    variables: new Map((schema.variables ?? []).map((v) => [v.id, v])),
    questions: new Map(schema.questions.map((q) => [q.id, q])),
    calcCache: new WeakMap(),
    ...stateSetup(compiled),
    stateCache: new WeakMap(),
  };
}

const setupCache = new WeakMap<
  CompiledFormV1,
  Pick<Run, "pageOf" | "stateRules" | "startsHidden">
>();

function stateSetup(compiled: CompiledFormV1) {
  const cached = setupCache.get(compiled);
  if (cached) return cached;
  const pageOf = new Map<string, string>();
  const byId = new Map(compiled.schema.questions.map((q) => [q.id, q]));
  let page: string | null = null;
  for (const id of compiled.orderedQuestionIds) {
    if (byId.get(id)?.type === "page_break") page = id;
    else if (page) pageOf.set(id, page);
  }
  const stateRules = normalizedRules(compiled.schema).filter((r) =>
    r.then.some((a) => STATE_ACTION_TYPES.has(a.type)),
  );
  const shown = new Set<string>();
  const hidable = new Set<string>();
  for (const rule of stateRules) {
    for (const a of rule.then) {
      if (a.type === "show_page") shown.add(a.pageId);
      if (a.type === "hide_page") hidable.add(a.pageId);
    }
  }
  // A page some rule shows starts hidden, unless a rule can also hide
  // it: then it's shown until that rule says otherwise.
  const startsHidden = new Set([...shown].filter((id) => !hidable.has(id)));
  const setup = { pageOf, stateRules, startsHidden };
  setupCache.set(compiled, setup);
  return setup;
}

/** Every state rule, top to bottom, with the answers as they are now:
 * the later rule wins. Rules read answers, never each other's results,
 * so there are no loops. */
function ruleStates(run: Run, state: EngineState): RuleStates {
  const cached = run.stateCache.get(state.variables);
  if (cached) return cached;
  const shown = new Map<string, boolean>();
  for (const id of run.startsHidden) shown.set(id, false);
  const required = new Map<string, boolean>();
  for (const rule of run.stateRules) {
    const matched =
      !rule.when ||
      (!readsAnswerOf(rule.when, run.hidden) &&
        evaluateCondition(rule.when, ctxOf(run, state)));
    if (!matched) continue;
    for (const a of rule.then) {
      if (a.type === "require_question") required.set(a.questionId, true);
      else if (a.type === "optional_question") required.set(a.questionId, false);
      else if (a.type === "show_page") shown.set(a.pageId, true);
      else if (a.type === "hide_page") shown.set(a.pageId, false);
    }
  }
  const states: RuleStates = {
    hiddenPages: new Set([...shown].filter(([, on]) => !on).map(([id]) => id)),
    required,
  };
  run.stateCache.set(state.variables, states);
  return states;
}

function onHiddenPage(run: Run, state: EngineState, questionId: string): boolean {
  if (run.stateRules.length === 0) return false;
  const page = run.pageOf.get(questionId);
  return page !== undefined && ruleStates(run, state).hiddenPages.has(page);
}

function ctxOf(run: Run, state: EngineState): ExprContext {
  const base = state.outcome
    ? { ...run.ctxBase, outcome: state.outcome.outcomeId }
    : run.ctxBase;
  if (!run.schema.calculations?.length) {
    return { ...base, variables: state.variables };
  }
  let calcs = run.calcCache.get(state.variables);
  if (!calcs) {
    calcs = evaluateCalculations(run.schema, {
      answers: run.answers,
      variables: state.variables,
      hidden: run.ctxBase.hidden,
      today: run.ctxBase.today,
    });
    run.calcCache.set(state.variables, calcs);
  }
  return { ...base, variables: state.variables, calcs };
}

function trace(state: EngineState, entry: TraceEntry) {
  if (state.trace.length < MAX_TRACE) state.trace.push(entry);
}

// --- variables -------------------------------------------------------------------

function defaultFor(variable: VariableV1): Value {
  if (variable.initial !== undefined) return coerce(variable, variable.initial) ?? null;
  switch (variable.type) {
    case "number":
      return 0;
    case "list":
      return [];
    case "string":
      return "";
    case "boolean":
      return false;
    case "date":
      return null;
  }
}

/** A value made fit for a variable's type, or undefined if it can't be. */
function coerce(variable: VariableV1, v: Value): Value | undefined {
  if (v === null) return variable.type === "list" ? [] : null;
  switch (variable.type) {
    case "number":
      return asNumber(v) ?? undefined;
    case "string":
      return Array.isArray(v) ? v.join(", ") : String(v);
    case "boolean":
      return typeof v === "boolean" ? v : undefined;
    case "date":
      return asDate(v) ?? undefined;
    case "list":
      return Array.isArray(v) ? v : typeof v === "boolean" ? [String(v)] : [v];
  }
}

function setVariable(
  run: Run,
  state: EngineState,
  action: Extract<ActionV1, { type: "set_variable" }>,
  cause: { ruleId?: string },
) {
  const variable = run.variables.get(action.variableId);
  if (!variable) {
    trace(state, {
      kind: "warning",
      message: `Unknown variable ${action.variableId}`,
      ...cause,
    });
    return;
  }
  const current = state.variables[variable.id] ?? defaultFor(variable);
  const value = evaluateExpr(action.value, ctxOf(run, state));
  let next: Value | undefined;

  switch (action.op) {
    case "set":
      next = coerce(variable, value);
      break;
    case "add":
    case "subtract":
    case "multiply":
    case "divide": {
      if (variable.type === "string" && action.op === "add") {
        next = `${current ?? ""}${value ?? ""}`;
        break;
      }
      const a = asNumber(current) ?? 0;
      const b = asNumber(value);
      if (b === null || variable.type !== "number") break;
      if (action.op === "divide" && b === 0) {
        trace(state, {
          kind: "warning",
          message: `Skipped dividing ${variable.name} by zero`,
          ...cause,
        });
        return;
      }
      const result =
        action.op === "add"
          ? a + b
          : action.op === "subtract"
            ? a - b
            : action.op === "multiply"
              ? a * b
              : a / b;
      next = Number.isFinite(result) ? result : undefined;
      break;
    }
    case "append":
    case "remove": {
      const list = Array.isArray(current) ? current : [];
      const items = value === null ? [] : Array.isArray(value) ? value : [String(value)];
      next =
        action.op === "append"
          ? [...list, ...items]
          : list.filter((x) => !items.some((i) => String(i) === String(x)));
      break;
    }
  }

  if (next === undefined) {
    trace(state, {
      kind: "warning",
      message: `Couldn't ${action.op} ${variable.name}: the value doesn't fit a ${variable.type}`,
      ...cause,
    });
    return;
  }
  state.variables = { ...state.variables, [variable.id]: next };
  trace(state, {
    kind: "variable_changed",
    variableId: variable.id,
    from: current,
    to: next,
    ...cause,
  });
}

/** Points from the chosen options (and the question's weight). */
function applyOptionScores(run: Run, state: EngineState, question: QuestionV1) {
  const options = (question.settings as { options?: QuestionOption[] }).options;
  if (!options?.some((o) => o.scores?.length)) return;
  const answer = run.answers[question.id];
  const chosen = new Set(
    (Array.isArray(answer) ? answer : [answer]).filter((v) => typeof v === "string"),
  );
  const weight = question.weight ?? 1;
  for (const option of options) {
    if (!chosen.has(option.id)) continue;
    for (const score of option.scores ?? []) {
      setVariable(
        run,
        state,
        {
          type: "set_variable",
          variableId: score.variableId,
          op: "add",
          value: { type: "literal", value: score.points * weight },
        },
        {},
      );
      const last = state.trace[state.trace.length - 1];
      if (last?.kind === "variable_changed") {
        last.questionId = question.id;
        last.optionId = option.id;
      }
    }
  }
}

type QuestionOption = { id: string; scores?: { variableId: string; points: number }[] };

// --- rules -------------------------------------------------------------------------

/** Runs every matching rule's variable actions; returns the first
 * navigation any of them asks for (legacy-compatible "first match wins").
 * `navigationOnly` (a skipped question's rules) leaves variables alone. */
function runRules(
  run: Run,
  state: EngineState,
  rules: NormalizedRule[],
  visited: ReadonlySet<string>,
  allowQuestionJumps: boolean,
  navigationOnly = false,
): (NextStep & { ruleId: string }) | null {
  let navigation: (NextStep & { ruleId: string }) | null = null;
  for (const rule of rules) {
    // A rule that reads a hidden question is skipped while it's hidden:
    // its conditions count as not met (P1 spec 10).
    const matched =
      !rule.when ||
      (!readsAnswerOf(rule.when, run.hidden) &&
        evaluateCondition(rule.when, ctxOf(run, state)));
    if (!matched) {
      trace(state, { kind: "rule_not_matched", ruleId: rule.id });
      continue;
    }
    trace(state, { kind: "rule_matched", ruleId: rule.id });
    for (const action of rule.then) {
      if (action.type === "set_variable") {
        if (!navigationOnly) setVariable(run, state, action, { ruleId: rule.id });
        continue;
      }
      if (navigation) continue;
      if (action.type === "jump_to_ending") {
        navigation = { type: "ending", endingId: action.endingId, ruleId: rule.id };
      } else if (action.type === "go_to_highest") {
        navigation = {
          type: "ending",
          endingId: highest(run, state, action),
          ruleId: rule.id,
        };
      } else if (action.type === "jump_to_question") {
        if (!allowQuestionJumps) {
          trace(state, {
            kind: "warning",
            message: "A question jump can't run after the last question",
            ruleId: rule.id,
          });
        } else if (visited.has(action.questionId)) {
          // Jumps only go forward; one that would revisit is ignored so a
          // legacy backward rule can never loop a respondent.
          trace(state, {
            kind: "warning",
            message: "Ignored a jump back to a question already shown",
            ruleId: rule.id,
          });
        } else {
          navigation = {
            type: "question",
            questionId: action.questionId,
            ruleId: rule.id,
          };
        }
      }
    }
  }
  return navigation;
}

function highest(
  run: Run,
  state: EngineState,
  action: Extract<ActionV1, { type: "go_to_highest" }>,
): string {
  let best = action.candidates[0];
  let bestScore = -Infinity;
  for (const candidate of action.candidates) {
    const score = asNumber(state.variables[candidate.variableId] ?? null) ?? -Infinity;
    // Strictly greater: a tie keeps the earlier candidate (list order = priority).
    if (score > bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  return best.endingId;
}

function rulesFor(run: Run, trigger: RuleV1["on"]): NormalizedRule[] {
  return run.rules.filter((r) =>
    trigger.event === "question_answered"
      ? r.on.event === "question_answered" && r.on.questionId === trigger.questionId
      : r.on.event === trigger.event,
  );
}

// --- visibility & order ---------------------------------------------------------------

/** The questions an adaptive group asks, as far as the answers say. */
function sequenceOf(run: Run, group: AdaptiveGroup) {
  group.sequence ??= adaptiveSequence(group.pool, run.questions, run.answers, run.seed);
  return group.sequence;
}

function isQuestionVisible(run: Run, state: EngineState, question: QuestionV1): boolean {
  if (run.leftOut.has(question.id) || run.hidden.has(question.id)) return false;
  // A page a rule hides right now (P1 spec 9) is skipped, and a jump
  // into it lands on the next question that's shown.
  if (onHiddenPage(run, state, question.id)) return false;
  const group = run.adaptive.get(question.id);
  if (group && !sequenceOf(run, group).asked.includes(question.id)) return false;
  // Carried-forward options with nothing left to choose from: skip it.
  if (availableOptionIds(question, run.answers)?.size === 0) return false;
  // Dependent dropdowns (P3 spec 57): a level goes with the level above
  // it (hidden by logic: hidden too), and under a typed-in answer only a
  // level that takes typed text is asked.
  if (question.type === "dropdown" && question.settings.dependent?.parentQuestionId) {
    const parent = run.questions.get(question.settings.dependent.parentQuestionId);
    if (!parent || parent.id === question.id) return false;
    const above = run.answers[parent.id];
    if (isChoicePick(above) && above.notListed && !question.settings.dependent.notListed)
      return false;
    if (!isQuestionVisible(run, state, parent)) return false;
  }
  return !question.visibleIf || evaluateCondition(question.visibleIf, ctxOf(run, state));
}

/** The first question at or after `fromIndex` that hasn't been shown and
 * is visible now; hidden ones on the way are recorded as skipped. */
function nextVisible(
  run: Run,
  state: EngineState,
  fromIndex: number,
  visited: ReadonlySet<string>,
  /** When looking back over an adaptive group: ordinary questions at or
   * before this index have been passed and aren't offered again. */
  passedIndex = -1,
): string | null {
  const ordered = run.compiled.orderedQuestionIds;
  for (let i = Math.max(0, fromIndex); i < ordered.length; i += 1) {
    const id = ordered[i];
    if (visited.has(id)) continue;
    const question = run.questions.get(id);
    if (!question) continue;
    // Page breaks only divide the classic layout into pages: nobody is
    // ever shown one as a step, in either layout.
    if (question.type === "page_break") continue;
    if (i <= passedIndex && !run.adaptive.has(id)) continue;
    // Reaching any question of an adaptive group means "ask the group's
    // next question" — wherever that one sits in the form's order.
    const group = run.adaptive.get(id);
    if (group) {
      const due = sequenceOf(run, group).asked.find((member) => !visited.has(member));
      const dueQuestion = due ? run.questions.get(due) : undefined;
      if (dueQuestion && isQuestionVisible(run, state, dueQuestion)) return due!;
    }
    if (!group && isQuestionVisible(run, state, question)) return id;
    // Looking back over an adaptive group re-reads questions already
    // recorded as skipped.
    if (i <= passedIndex) continue;
    trace(state, {
      kind: "question_skipped",
      questionId: id,
      reason: run.hidden.has(id)
        ? "hidden"
        : onHiddenPage(run, state, id)
          ? "page"
          : run.leftOut.has(id) || group
            ? "pool"
            : "condition",
    });
    // Its "after this question" rules still decide where to go, as if
    // the respondent had passed it (FC4-07: an ending rule on a pool
    // question that wasn't drawn). Only their navigation: a skipped
    // question's variable actions don't run, so every replay of the
    // path agrees on the variables.
    const navigation = runRules(
      run,
      state,
      rulesFor(run, { event: "question_answered", questionId: id }),
      visited,
      true,
      true,
    );
    if (navigation?.type === "ending") {
      state.skippedEnding = navigation;
      return null;
    }
    if (navigation?.type === "question") {
      const target = ordered.indexOf(navigation.questionId);
      if (target > i) {
        trace(state, { kind: "jump", ruleId: navigation.ruleId, to: navigation });
        i = target - 1;
      }
    }
  }
  return null;
}

// --- lifecycle ---------------------------------------------------------------------------

function startState(run: Run): EngineState {
  const state: EngineState = {
    variables: {},
    trace: [],
    ...(run.outcomes ? { tally: emptyTally() } : {}),
  };
  for (const variable of run.variables.values()) {
    state.variables[variable.id] = defaultFor(variable);
  }
  runRules(run, state, rulesFor(run, { event: "form_started" }), new Set(), false);
  return state;
}

/** Leaving a question: its option scores, then its rules. */
function leave(
  run: Run,
  state: EngineState,
  questionId: string,
  visited: ReadonlySet<string>,
): (NextStep & { ruleId: string }) | null {
  const question = run.questions.get(questionId);
  if (question) applyOptionScores(run, state, question);
  if (question && run.outcomes && state.tally) {
    addToTally(state.tally, run.outcomes, question, run.answers[question.id]);
  }
  return runRules(
    run,
    state,
    rulesFor(run, { event: "question_answered", questionId }),
    visited,
    true,
  );
}

/** Where to go after leaving `questionId`, given any rule navigation. */
function resolveNext(
  run: Run,
  state: EngineState,
  questionId: string,
  navigation: (NextStep & { ruleId: string }) | null,
  visited: ReadonlySet<string>,
): NextStep {
  if (navigation?.type === "ending") {
    return { type: "ending", endingId: finish(run, state, navigation) };
  }
  const ordered = run.compiled.orderedQuestionIds;
  if (navigation?.type === "question") {
    trace(state, { kind: "jump", ruleId: navigation.ruleId, to: navigation });
    // A jump to a question that's hidden right now lands on the next
    // visible one after it.
    const target = nextVisible(
      run,
      state,
      ordered.indexOf(navigation.questionId),
      visited,
    );
    if (target) return { type: "question", questionId: target };
    return { type: "ending", endingId: finish(run, state, null) };
  }
  // After a question of an adaptive group, look again from the group's
  // start: its next question may sit earlier in the form's order.
  const group = run.adaptive.get(questionId);
  const index = ordered.indexOf(questionId);
  const lookBack =
    group && sequenceOf(run, group).asked.some((member) => !visited.has(member));
  const next = nextVisible(
    run,
    state,
    lookBack ? group.firstIndex : index + 1,
    visited,
    lookBack ? index : -1,
  );
  if (next) return { type: "question", questionId: next };
  return { type: "ending", endingId: finish(run, state, null) };
}

/** Completion rules always run their variable actions; their navigation
 * only picks the ending if a question rule didn't already. */
function finish(
  run: Run,
  state: EngineState,
  chosen: (NextStep & { ruleId: string }) | null,
): string {
  // The outcome is known now, before the ending rules, which can route
  // on it (P3 spec 56).
  if (run.outcomes && state.tally) {
    state.outcome = decideOutcome(run.outcomes, state.tally, run.seed);
  }
  const completion = runRules(
    run,
    state,
    rulesFor(run, { event: "form_completed" }),
    new Set(),
    false,
  );
  const pick = chosen ?? state.skippedEnding ?? completion;
  const endings = run.schema.endings;
  if (pick?.type === "ending" && endings.some((e) => e.id === pick.endingId)) {
    const reason = run.rules
      .find((r) => r.id === pick.ruleId)
      ?.then.some((a) => a.type === "go_to_highest")
      ? "highest"
      : "rule";
    trace(state, {
      kind: "ending",
      endingId: pick.endingId,
      ruleId: pick.ruleId,
      reason,
    });
    return pick.endingId;
  }
  const outcomeEnding = state.outcome?.endingId;
  if (outcomeEnding && endings.some((e) => e.id === outcomeEnding)) {
    trace(state, { kind: "ending", endingId: outcomeEnding, reason: "outcome" });
    return outcomeEnding;
  }
  trace(state, {
    kind: "ending",
    endingId: run.compiled.defaultEndingId,
    reason: "default",
  });
  return run.compiled.defaultEndingId;
}

// --- public API ----------------------------------------------------------------------------

export type WalkResult = {
  visitedQuestionIds: string[];
  endingId: string;
  variables: Record<string, Value>;
  /** Calculation values by id, from the answers on the path taken only. */
  calculations: CalcValues;
  trace: TraceEntry[];
  /** Conditional / cross-field checks that failed, on the path taken. */
  validationErrors: { questionId: string; message: string }[];
  /** P1 spec 9, with the final answers: questions a rule makes required
   * (true) or optional (false), and the pages rules hide. */
  required: Record<string, boolean>;
  hiddenPages: string[];
  /** Outcome quizzes (P3 spec 56): the outcome, with every outcome's
   * points. Null on other forms. */
  outcome: OutcomeResult | null;
};

/** The first question a respondent sees (hidden ones are skipped). */
export function firstQuestionId(
  compiled: CompiledFormV1,
  answers: AnswerMap = {},
  options: EngineOptions = {},
): string | null {
  const run = createRun(compiled, answers, options);
  return nextVisible(run, startState(run), 0, new Set());
}

/**
 * Walks the form from the start to an ending with a full set of answers.
 * The server's authority at submission: which questions were on the path
 * (only those are validated and stored), which ending was reached, and
 * the final variables — never trusted from the client.
 */
export function walkForm(
  compiled: CompiledFormV1,
  answers: AnswerMap,
  options: EngineOptions = {},
): WalkResult {
  const run = createRun(compiled, answers, options);
  const state = startState(run);
  const visited: string[] = [];
  const seen = new Set<string>();
  const validationErrors: WalkResult["validationErrors"] = [];

  let current = nextVisible(run, state, 0, seen);
  let endingId: string | null = null;
  // Each step visits a new question, so this always terminates.
  for (
    let guard = 0;
    current && guard <= compiled.orderedQuestionIds.length;
    guard += 1
  ) {
    seen.add(current);
    visited.push(current);
    trace(state, { kind: "question_shown", questionId: current });
    const message = failedValidation(run, state, current);
    if (message) validationErrors.push({ questionId: current, message });

    const next = resolveNext(run, state, current, leave(run, state, current, seen), seen);
    if (next.type === "ending") {
      endingId = next.endingId;
      break;
    }
    current = next.questionId;
  }
  if (!endingId) endingId = finish(run, state, null);
  const states = ruleStates(run, state);

  return {
    visitedQuestionIds: visited,
    endingId,
    variables: state.variables,
    calculations: evaluateCalculations(run.schema, {
      answers: Object.fromEntries(visited.map((id) => [id, answers[id]])),
      variables: state.variables,
      hidden: run.ctxBase.hidden,
      today: run.ctxBase.today,
    }),
    trace: state.trace,
    validationErrors,
    required: Object.fromEntries(states.required),
    hiddenPages: [...states.hiddenPages],
    outcome: state.outcome ?? null,
  };
}

/** What the state rules say with the answers so far, as the last
 * question in `path` sees it (the public form, Preview): which pages
 * are skipped and which questions a rule makes required or optional. */
export function ruleStatesAt(
  compiled: CompiledFormV1,
  answers: AnswerMap,
  path: readonly string[],
  options: EngineOptions = {},
): RuleStates {
  if (stateSetup(compiled).stateRules.length === 0) return NO_STATES;
  const run = createRun(compiled, answers, options);
  return ruleStates(
    run,
    path.length ? stateAt(compiled, answers, path, options) : startState(run),
  );
}

/** Answers without those on pages the rules hide at submit (P1 spec 9):
 * kept in the browser, in case the page shows again, but not sent. */
export function withoutHiddenPageAnswers(
  compiled: CompiledFormV1,
  answers: AnswerMap,
  options: EngineOptions = {},
): AnswerMap {
  const setup = stateSetup(compiled);
  if (setup.stateRules.length === 0) return answers;
  const hiddenPages = new Set(walkForm(compiled, answers, options).hiddenPages);
  if (hiddenPages.size === 0) return answers;
  return Object.fromEntries(
    Object.entries(answers).filter(
      ([id]) => !hiddenPages.has(setup.pageOf.get(id) ?? ""),
    ),
  );
}

const NO_STATES: RuleStates = { hiddenPages: new Set(), required: new Map() };

/** A question with "required" as the rules say right now. The same
 * object when no rule changes it. */
export function withRuleRequired<Q extends { id: string; required: boolean }>(
  question: Q,
  required: ReadonlyMap<string, boolean> | Record<string, boolean>,
): Q {
  const value =
    required instanceof Map
      ? required.get(question.id)
      : (required as Record<string, boolean>)[question.id];
  return value === undefined || value === question.required
    ? question
    : { ...question, required: value };
}

/** Replays `path` (questions shown so far, in order) and returns the
 * state before leaving its last question — what that question's recall
 * and checks see. */
export function stateAt(
  compiled: CompiledFormV1,
  answers: AnswerMap,
  path: readonly string[],
  options: EngineOptions = {},
): EngineState {
  const run = createRun(compiled, answers, options);
  const state = startState(run);
  const seen = new Set<string>();
  for (const id of path.slice(0, -1)) {
    seen.add(id);
    leave(run, state, id, seen);
  }
  return state;
}

/**
 * Where to go after the last question in `path`. The runtime calls this
 * on every step; it replays the earlier questions so variables and
 * scores are always derived from the answers, never accumulated.
 */
export function nextStepFor(
  compiled: CompiledFormV1,
  answers: AnswerMap,
  path: readonly string[],
  options: EngineOptions = {},
): { next: NextStep; state: EngineState } {
  const run = createRun(compiled, answers, options);
  const state = startState(run);
  const seen = new Set<string>();
  for (const id of path.slice(0, -1)) {
    seen.add(id);
    leave(run, state, id, seen);
  }
  const current = path[path.length - 1];
  seen.add(current);
  const next = resolveNext(run, state, current, leave(run, state, current, seen), seen);
  return { next, state };
}

/** The current question's conditional / cross-field validation message,
 * or null if it passes. */
export function questionLogicError(
  compiled: CompiledFormV1,
  answers: AnswerMap,
  path: readonly string[],
  options: EngineOptions = {},
): string | null {
  const run = createRun(compiled, answers, options);
  const state = stateAt(compiled, answers, path, options);
  return failedValidation(run, state, path[path.length - 1]);
}

function failedValidation(
  run: Run,
  state: EngineState,
  questionId: string,
): string | null {
  const question = run.questions.get(questionId);
  for (const check of question?.validations ?? []) {
    const ctx = ctxOf(run, state);
    if (check.when && !evaluateCondition(check.when, ctx)) continue;
    if (!evaluateCondition(check.check, ctx)) return check.message;
  }
  return null;
}

/** For the simulator and analysis: the run context's resolved inputs. */
export function engineInputs(compiled: CompiledFormV1, options: EngineOptions = {}) {
  const run = createRun(compiled, {}, options);
  return { hidden: run.ctxBase.hidden, today: run.ctxBase.today };
}
