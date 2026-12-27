import type { CompiledFormV1 } from "@/domains/forms/schema/compile";
import type { QuestionV1 } from "@/domains/forms/schema/v1";
import {
  CONTACT_FIELDS,
  NON_ANSWERABLE_TYPES,
  type ContactField,
} from "@/domains/forms/schema/question-types";
import {
  firstQuestionId,
  nextStepFor,
  questionLogicError,
  ruleStatesAt,
  stateAt,
  walkForm,
  withRuleRequired,
  type AnswerMap,
  type EngineOptions,
} from "@/domains/logic/engine";
import {
  OTHER_PREFIX,
  hasAnswer,
  validateAnswer,
  validateContactField,
} from "@/domains/logic/validate-answer";
import { renderRecall } from "@/domains/logic/recall";
import { formProgress } from "@/domains/logic/progress";
import { answerZoneTitle, formatAnswerValue } from "@/domains/responses/format";
import type { ChatAgentSettings } from "./settings";
import { REPLY_MAX } from "./settings";

/**
 * AI chat-agent forms (P3 spec 51): the rules of a chat, without the
 * model or the database. The server, not the model, decides which
 * question comes next (the form's logic, required questions, hidden
 * fields and piping, exactly as the classic form); the model only words
 * the questions and reads the answers, and every value it reads is
 * checked here before it's kept.
 */

export type ChatPhase = "asking" | "review" | "ended";

export type ChatState = {
  /** Questions shown so far, in order, the current one last. */
  path: string[];
  current: string | null;
  answers: AnswerMap;
  /** Where each value came from: the respondent's message number, or 0
   * for a tapped chip or an answer typed into a card. */
  sources: Record<string, number>;
  followUps: Record<string, number>;
  /** Off-topic messages in a row. */
  offTopic: number;
  /** Failed model calls in a row. */
  failures: number;
  /** A question whose classic input shows inside the chat (after its
   * follow-ups ran out). */
  inline: string | null;
  phase: ChatPhase;
};

export const MODEL_STATUSES = [
  "answered",
  "needs_followup",
  "off_topic",
  "wants_classic",
  "wants_to_stop",
  "abusive",
] as const;
export type ModelStatus = (typeof MODEL_STATUSES)[number];

/** What the model returns each turn (checked against a schema first). */
export type ModelOutput = {
  /** A short acknowledgement of what they said; may be empty. */
  ack: string;
  /** What the agent asks next, in its own words. */
  question: string;
  /** The field that question is about. */
  asks: string;
  values: { field: string; value: string; evidence: string }[];
  status: ModelStatus;
};

/** How a question is asked in a chat. */
export type ChatMode = "text" | "chips" | "card" | "skip";

export const OFF_TOPIC_LIMIT = 3;
export const FAILURE_LIMIT = 2;
export const SWITCH_MESSAGE = "Let's switch to the regular form to finish.";
export const AVOID_REPLY =
  "I can't help with that here, but the team will get back to you.";
export const STOP_MESSAGE =
  "No problem, I'll stop here. You can still finish with the regular form whenever you like.";
export const ABUSE_MESSAGE =
  "I'll stop the chat here. You can still finish with the regular form if you'd like.";
export const REVIEW_MESSAGE = "Here's what I have. Shall I submit it?";
export const INLINE_MESSAGE = "Let's use the regular answer box for this one.";
export const AI_NOTICE =
  "I'm an AI assistant. Your answers are read by AI to fill in this form.";

/**
 * The chat's first message (bug list HF-119): the greeting, then the
 * first question asked as a question, not the bare title run on after
 * the notice ("…fill in this form. Full name").
 */
export function greetingText(
  agentName: string,
  ask: string,
  asking: boolean,
  type?: QuestionV1["type"],
): string {
  const hello = `Hi, I'm ${agentName}. ${AI_NOTICE}`;
  const text = ask.trim();
  if (!text) return hello;
  if (!asking) return `${hello} ${text}`;
  return `${hello} ${askedAsQuestion(text, type)}`;
}

/** Titles that already ask, only without the question mark. */
const ASKS =
  /^(who|whose|what|what's|when|where|which|why|how|do|does|did|is|are|was|were|can|could|would|will|have|has|should|any)\s/i;
/** Titles that say what to do, not what a thing is called. */
const TELLS =
  /^(pick|choose|select|enter|tell|upload|attach|describe|rate|rank|share|give|write|provide|explain|sign|schedule|please|leave|add|draw|confirm|let)\s/i;
/** Titles in the respondent's own voice ("I agree to the terms"). */
const SAYS = /^(i|i'm|i've|i'd|my|we|we're|our|yes|no|a|an|this)\s/i;

/** "Country" → "country"; "PAN number", "MBA program" keep their case. */
const lowerFirst = (text: string) =>
  /^[A-Z][a-z]/.test(text) ? text[0].toLowerCase() + text.slice(1) : text;

/** "Hobbies", "Years of experience": more than one thing. */
function isPlural(noun: string): boolean {
  const head = noun.split(/\s+(?:of|for|in|on|at|to|with|from)\s+/i)[0] ?? noun;
  const last = head.split(/\s+/).pop() ?? "";
  return /[a-z]{2}s$/.test(last) && !/(ss|us|is|news)$/.test(last);
}

/** "what's your country" for a short title that names a thing. */
function whatsYour(title: string): string {
  const noun = title.replace(/^(your|the)\s+/i, "");
  return `what${isPlural(noun) ? " are" : "'s"} your ${lowerFirst(noun)}`;
}

/**
 * A title asked in a sentence: "What's your name?" stays as it is, and a
 * short title such as "Country" or "Full name" becomes "First, what's
 * your country?" rather than "Let's start. Country?" (round-two retest
 * HF-119). One that says what to do keeps its own words: "First, pick a
 * date and time.", never "what's your pick a date and time?" (round
 * three). A longer one that isn't a question is said as it is.
 */
export function askedAsQuestion(text: string, type?: QuestionV1["type"]): string {
  if (/[?.!:]$/.test(text)) return `Let's start. ${text}`;
  const words = text.split(/\s+/);
  if (words.length <= 5) {
    if (ASKS.test(text) || type === "yes_no") return `Let's start. ${text}?`;
    if (TELLS.test(text)) return `First, ${lowerFirst(text)}.`;
    if (!SAYS.test(text)) return `First, ${whatsYour(text)}?`;
  }
  return `Let's start: ${text}.`;
}

/** Words an English title that names a thing usually ends in. */
const NAMES_A_THING =
  /\b(name|names|email|e-mail|address|phone|number|mobile|country|city|state|town|region|age|gender|birthday|birth|company|organisation|organization|role|title|job|occupation|course|class|school|college|university|subject|exam|batch|budget|language|website|industry|department|hobbies|availability|timing|code|size|colour|color)$/i;

/**
 * A later question asked with no words from the model (after a tapped
 * chip or a card): "Country" is asked as "What's your country?", so the
 * chat doesn't turn from questions to bare titles (round-three retest).
 * Anything we can't be sure of is said as the creator wrote it.
 */
export function laterAsQuestion(text: string, type?: QuestionV1["type"]): string {
  if (/[?.!:]$/.test(text)) return text;
  if (ASKS.test(text) || type === "yes_no") return `${text}?`;
  if (TELLS.test(text)) return `${text}.`;
  if (
    text.split(/\s+/).length <= 5 &&
    !SAYS.test(text) &&
    NAMES_A_THING.test(text) &&
    /^[\x20-\x7e’]+$/.test(text)
  ) {
    const asked = whatsYour(text);
    return `${asked[0].toUpperCase()}${asked.slice(1)}?`;
  }
  return text;
}

/** Text types whose values must be in the respondent's own words. */
const EVIDENCE_TYPES = new Set([
  "short_text",
  "long_text",
  "email",
  "phone",
  "url",
  "number",
  "contact_info",
]);

const TEXT_TYPES = new Set([
  "short_text",
  "long_text",
  "email",
  "phone",
  "url",
  "number",
  "contact_info",
  "date",
]);

const CHIP_TYPES = new Set([
  "single_select",
  "multi_select",
  "dropdown",
  "yes_no",
  "rating",
  "opinion_scale",
]);

/** How the chat asks this question: typed, typed or tapped, as its
 * normal input in a card (uploads, signatures, payments, matrices,
 * rankings, restricted dates and the like), or not at all (screens). */
export function chatModeOf(question: QuestionV1): ChatMode {
  if (NON_ANSWERABLE_TYPES.has(question.type)) return "skip";
  if (question.type === "date") {
    // Date pickers with blocked days show the normal picker.
    return question.settings.allowedDays && question.settings.allowedDays.length < 7
      ? "card"
      : "text";
  }
  if (TEXT_TYPES.has(question.type)) return "text";
  if (CHIP_TYPES.has(question.type)) {
    const s = question.settings as {
      dependent?: unknown;
      fromSheet?: boolean;
      optionsFrom?: unknown;
      limits?: unknown;
    };
    // Choices that change per respondent (earlier answers, a sheet,
    // places left, a dependent list) use the normal input.
    if (s.dependent || s.fromSheet || s.optionsFrom || s.limits) return "card";
    return "chips";
  }
  return "card";
}

/** Questions the model may fill from free text. */
export function takesText(question: QuestionV1): boolean {
  const mode = chatModeOf(question);
  return mode === "text" || mode === "chips";
}

export type Chip = { id: string; label: string };

/** The tappable answers under the agent's message. */
export function chipsFor(question: QuestionV1): Chip[] {
  if (chatModeOf(question) !== "chips") return [];
  switch (question.type) {
    case "single_select":
    case "multi_select":
    case "dropdown":
      return question.settings.options.map((o) => ({ id: o.id, label: o.label }));
    case "yes_no":
      return [
        { id: "yes", label: question.settings.yesLabel?.trim() || "Yes" },
        { id: "no", label: question.settings.noLabel?.trim() || "No" },
      ];
    case "rating":
      return Array.from({ length: question.settings.scale }, (_, i) => ({
        id: String(i + 1),
        label: String(i + 1),
      }));
    case "opinion_scale": {
      const { min, max } = question.settings;
      const out: Chip[] = [];
      for (let n = min; n <= max && out.length < 11; n++)
        out.push({ id: String(n), label: String(n) });
      return out;
    }
    default:
      return [];
  }
}

/** A tapped chip as the question's answer (ids, never labels). */
export function chipValue(question: QuestionV1, chipIds: string[]): unknown {
  const ids = chipIds.filter((id) => chipsFor(question).some((c) => c.id === id));
  if (ids.length === 0) return undefined;
  switch (question.type) {
    case "multi_select":
      return [...new Set(ids)];
    case "yes_no":
      return ids[0] === "yes";
    case "rating":
    case "opinion_scale":
      return Number(ids[0]);
    default:
      return ids[0];
  }
}

// --- values from text --------------------------------------------------------

const norm = (s: string) =>
  s.normalize("NFKC").toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim();
const digits = (s: string) => s.replace(/\D/g, "");

/** "q_email" or "q_contact.email" → the question and contact field. */
export function parseField(
  field: string,
  byId: ReadonlyMap<string, QuestionV1>,
): { question: QuestionV1; sub?: ContactField } | null {
  const direct = byId.get(field);
  if (direct) return { question: direct };
  const dot = field.lastIndexOf(".");
  if (dot <= 0) return null;
  const question = byId.get(field.slice(0, dot));
  const sub = field.slice(dot + 1) as ContactField;
  if (question?.type !== "contact_info" || !CONTACT_FIELDS.includes(sub)) return null;
  if (!question.settings.fields.includes(sub)) return null;
  return { question, sub };
}

function matchOption(
  options: { id: string; label: string }[],
  raw: string,
): { id: string } | undefined {
  const n = norm(raw);
  return options.find((o) => o.id === raw.trim() || norm(o.label) === n);
}

/**
 * The model's text value as the question's stored value, or undefined
 * when it isn't one: a choice must be one of the options (by label or
 * id), yes/no must say yes or no, numbers must be numbers, dates
 * YYYY-MM-DD.
 */
export function coerceValue(
  question: QuestionV1,
  raw: string,
  existing?: unknown,
): unknown {
  const text = raw.trim();
  if (!text) return undefined;
  switch (question.type) {
    case "short_text":
    case "long_text":
    case "email":
    case "phone":
    case "url":
      return text;
    case "number": {
      const cleaned = text.replace(/[,\s]/g, "");
      if (!/^-?\d+(\.\d+)?$/.test(cleaned)) return undefined;
      return Number(cleaned);
    }
    case "single_select":
    case "dropdown": {
      const match = matchOption(question.settings.options, text);
      if (match) return match.id;
      if (question.type === "single_select" && question.settings.allowOther)
        return `${OTHER_PREFIX}${text}`;
      return undefined;
    }
    case "multi_select": {
      const match = matchOption(question.settings.options, text);
      const value = match
        ? match.id
        : question.settings.allowOther
          ? `${OTHER_PREFIX}${text}`
          : undefined;
      if (value === undefined) return undefined;
      const before = Array.isArray(existing) ? (existing as string[]) : [];
      return before.includes(value) ? before : [...before, value];
    }
    case "yes_no": {
      const n = norm(text);
      if (/^(yes|y|yeah|yep|true|haan|ha|ho)$/.test(n)) return true;
      if (/^(no|n|nope|false|nahi|nako)$/.test(n)) return false;
      const yes = norm(question.settings.yesLabel ?? "");
      const no = norm(question.settings.noLabel ?? "");
      if (yes && n === yes) return true;
      if (no && n === no) return false;
      return undefined;
    }
    case "rating":
    case "opinion_scale":
      return /^-?\d+$/.test(text) ? Number(text) : undefined;
    case "date":
      return /^\d{4}-\d{2}-\d{2}$/.test(text) ? text : undefined;
    default:
      return undefined;
  }
}

/** Letters and digits: a word's own characters. */
const WORD_CHAR = /[\p{L}\p{N}]/u;
/** What an email or web address is made of (a "." or "/" only inside it). */
const ADDRESS_CHAR = /[\p{L}\p{N}_%+\-@]/u;

/**
 * Whether `needle` is in `hay` as whole words: never the inside of a
 * longer word ("Pun" is not in "Pune", "5" is not in "15").
 */
function containsWhole(hay: string, needle: string): boolean {
  if (!needle) return false;
  const startsWord = WORD_CHAR.test(needle[0]!);
  const endsWord = WORD_CHAR.test(needle.at(-1)!);
  for (let at = hay.indexOf(needle); at !== -1; at = hay.indexOf(needle, at + 1)) {
    const before = hay[at - 1];
    const after = hay[at + needle.length];
    if (startsWord && before !== undefined && WORD_CHAR.test(before)) continue;
    if (endsWord && after !== undefined && WORD_CHAR.test(after)) continue;
    return true;
  }
  return false;
}

/** An email or web address in `hay`, not a piece of a longer one: what
 * comes before or after it can't be part of an address ("a@mail.co" is
 * not in "priya@mail.com"). A trailing "." or "/" ends a sentence or a
 * path only when nothing address-like follows it. */
function containsAddress(hay: string, address: string): boolean {
  if (!address) return false;
  for (let at = hay.indexOf(address); at !== -1; at = hay.indexOf(address, at + 1)) {
    const before = hay[at - 1];
    const after = hay[at + address.length];
    if (before !== undefined && ADDRESS_CHAR.test(before)) continue;
    if (after !== undefined) {
      if (ADDRESS_CHAR.test(after)) continue;
      const next = hay[at + address.length + 1];
      if ((after === "." || after === "/") && next !== undefined && WORD_CHAR.test(next))
        continue;
    }
    return true;
  }
  return false;
}

/** The phone numbers in a text: runs of digits with the usual spacing
 * ("+91 98765-43210", "(022) 1234 5678"), as digits only. */
const phoneRuns = (s: string) => (s.match(/\d(?:[\s\-.()]*\d)*/g) ?? []).map(digits);

/** The numbers in a text ("1,500", "2.5", "-3"), as numbers. */
const numberTokens = (s: string) =>
  (s.match(/(?<![\p{L}\p{N}])-?\d[\d,]*(?:\.\d+)?(?![\p{L}\p{N}])/gu) ?? []).map((t) =>
    Number(t.replace(/,/g, "")),
  );

const wordTokens = (s: string) => s.match(/[\p{L}\p{N}]+/gu) ?? [];

/**
 * Evidence check: a typed value (free text, email, phone, number, a
 * contact detail, an "Other" choice) is kept only when the respondent
 * really said it. `evidence` must appear in their own messages as whole
 * words, and the value must be in the evidence as a whole: every word of
 * a text value as a word, the email or web address itself (not a piece
 * of a longer one), the digits of one phone number or one number exactly.
 */
export function evidenceHolds(
  question: QuestionV1,
  value: unknown,
  evidence: string,
  respondentText: string,
): boolean {
  const needs =
    EVIDENCE_TYPES.has(question.type) ||
    (typeof value === "string" && value.startsWith(OTHER_PREFIX)) ||
    (Array.isArray(value) && value.some((v) => String(v).startsWith(OTHER_PREFIX)));
  if (!needs) return true;
  const said = norm(respondentText);
  const ev = norm(evidence);
  if (!ev || !containsWhole(said, ev)) return false;
  const raw =
    typeof value === "string"
      ? value.startsWith(OTHER_PREFIX)
        ? value.slice(OTHER_PREFIX.length)
        : value
      : typeof value === "number"
        ? String(value)
        : Array.isArray(value)
          ? value
              .map(String)
              .filter((v) => v.startsWith(OTHER_PREFIX))
              .map((v) => v.slice(OTHER_PREFIX.length))
              .join(" ")
          : "";
  const text = norm(raw);
  // A contact detail is checked as what it is: an email, a phone number
  // or words.
  const kind =
    question.type === "contact_info"
      ? text.includes("@")
        ? "email"
        : /^\+?[\d\s\-.()]{6,}$/.test(text)
          ? "phone"
          : "text"
      : question.type;
  if (kind === "phone") {
    const d = digits(raw);
    return d.length > 0 && phoneRuns(ev).includes(d);
  }
  if (kind === "number") {
    const n = Number(raw);
    return (
      raw.trim() !== "" &&
      Number.isFinite(n) &&
      numberTokens(ev).some((t) => Math.abs(t) === Math.abs(n))
    );
  }
  if (kind === "email" || kind === "url") return containsAddress(ev, text);
  const words = wordTokens(text);
  const evWords = new Set(wordTokens(ev));
  return words.length > 0 && words.every((w) => evWords.has(w));
}

// --- the form's path ------------------------------------------------------------

export type ChatContext = {
  compiled: CompiledFormV1;
  options: EngineOptions;
  settings: ChatAgentSettings;
  /** The language the form is asked in (default English): only English
   * titles are reworded. */
  language?: string;
};

function questionMap(compiled: CompiledFormV1): Map<string, QuestionV1> {
  return new Map(compiled.schema.questions.map((q) => [q.id, q]));
}

/** The question as it stands now: required as the rules say. */
export function effectiveQuestion(
  ctx: ChatContext,
  state: Pick<ChatState, "answers" | "path">,
  question: QuestionV1,
): QuestionV1 {
  const path = state.path.includes(question.id)
    ? state.path
    : [...state.path, question.id];
  const { required } = ruleStatesAt(ctx.compiled, state.answers, path, ctx.options);
  return withRuleRequired(question, required);
}

/** Answered well enough to move on (contact details: every required one). */
export function isAnswered(question: QuestionV1, value: unknown): boolean {
  return hasAnswer(question, value) && validateAnswer(question, value).ok;
}

export function initialState(): ChatState {
  return {
    path: [],
    current: null,
    answers: {},
    sources: {},
    followUps: {},
    offTopic: 0,
    failures: 0,
    inline: null,
    phase: "asking",
  };
}

/**
 * Moves to the next question the respondent still has to answer. Logic
 * decides the order; screens are passed (a statement's text is said);
 * questions already answered (several answers in one message, a link's
 * prefill) are skipped. Reaching an ending opens the review.
 */
export function advance(
  ctx: ChatContext,
  state: ChatState,
): { state: ChatState; said: string[] } {
  const byId = questionMap(ctx.compiled);
  const path = [...state.path];
  let current = state.current;
  const said: string[] = [];
  const limit = ctx.compiled.orderedQuestionIds.length * 2 + 2;
  for (let i = 0; i < limit; i++) {
    let next: string | null;
    if (current === null) {
      next = firstQuestionId(ctx.compiled, state.answers, ctx.options);
    } else {
      const step = nextStepFor(ctx.compiled, state.answers, path, ctx.options).next;
      next = step.type === "question" ? step.questionId : null;
    }
    if (next === null || path.includes(next)) {
      return {
        state: { ...state, path, current: null, inline: null, phase: "review" },
        said,
      };
    }
    path.push(next);
    current = next;
    const question = byId.get(next);
    if (!question) continue;
    if (chatModeOf(question) === "skip") {
      if (question.type === "statement" && question.label.trim()) {
        said.push(questionText(ctx, { ...state, path }, question));
      }
      continue;
    }
    if (isAnswered(question, state.answers[next])) continue;
    return {
      state: { ...state, path, current: next, inline: null, phase: "asking" },
      said,
    };
  }
  return {
    state: { ...state, path, current: null, inline: null, phase: "review" },
    said,
  };
}

/** The question in the respondent's words: its title with earlier
 * answers piped in. Card questions add their description. */
export function questionText(
  ctx: ChatContext,
  state: Pick<ChatState, "answers" | "path">,
  question: QuestionV1,
): string {
  const variables = state.path.length
    ? stateAt(ctx.compiled, state.answers, state.path, ctx.options).variables
    : {};
  const source = {
    schema: ctx.compiled.schema,
    answers: state.answers,
    variables,
    hidden: Object.fromEntries(
      Object.entries(ctx.options.hidden ?? {}).filter(
        (e): e is [string, string] => typeof e[1] === "string",
      ),
    ),
  };
  const label = renderRecall(question.label, source).trim();
  const description =
    chatModeOf(question) === "card" && question.description
      ? renderRecall(question.description, source).trim()
      : "";
  return [label, description].filter(Boolean).join(" ");
}

/** Respondent text never reaches the reply: links the form's own text
 * doesn't have are taken out, and a reply is at most 300 characters. */
export function cleanReply(text: string, formText: string): string {
  const allowed = new Set(
    (formText.match(/https?:\/\/[^\s)>\]]+|www\.[^\s)>\]]+/gi) ?? []).map((u) =>
      u.toLowerCase().replace(/[.,;:!?]+$/, ""),
    ),
  );
  let out = text.replace(/https?:\/\/[^\s)>\]]+|www\.[^\s)>\]]+/gi, (url) =>
    allowed.has(url.toLowerCase().replace(/[.,;:!?]+$/, "")) ? url : "",
  );
  out = out.replace(/[ \t]{2,}/g, " ").trim();
  if (out.length > REPLY_MAX) {
    const cut = out.slice(0, REPLY_MAX - 1);
    const space = cut.lastIndexOf(" ");
    out = `${(space > REPLY_MAX * 0.6 ? cut.slice(0, space) : cut).trimEnd()}…`;
  }
  return out;
}

/** Every bit of the form's own text, for the link check. */
export function formTextOf(compiled: CompiledFormV1, about: string): string {
  const s = compiled.schema;
  return [
    s.meta.title,
    s.meta.description ?? "",
    about,
    ...s.questions.flatMap((q) => [q.label, q.description ?? ""]),
    ...s.endings.flatMap((e) => [e.title ?? "", e.description ?? ""]),
  ].join("\n");
}

function join(...parts: (string | undefined)[]): string {
  return parts
    .map((p) => (p ?? "").trim())
    .filter(Boolean)
    .join(" ");
}

export type TurnOutcome = {
  state: ChatState;
  /** The agent's message. */
  reply: string;
  /** Values kept from this message: field, question and value. */
  accepted: { field: string; questionId: string; value: unknown }[];
  dropped: { field: string; reason: "unknown" | "not_now" | "invalid" | "evidence" }[];
  /** open: the chat goes on; classic: open the classic form; ended. */
  status: "open" | "classic" | "ended";
  classicReason?: "off_topic" | "asked" | "stopped" | "abuse";
};

/** What the agent says when a question comes up: the model's words when
 * it asked about that very question (and rephrasing is on), otherwise
 * the question's own title. */
function askFor(
  ctx: ChatContext,
  state: ChatState,
  output: Pick<ModelOutput, "question" | "asks"> | null,
): string {
  if (state.phase === "review") return REVIEW_MESSAGE;
  const byId = questionMap(ctx.compiled);
  const question = state.current ? byId.get(state.current) : undefined;
  if (!question) return REVIEW_MESSAGE;
  if (
    output &&
    ctx.settings.rephrase &&
    output.asks === question.id &&
    output.question.trim() &&
    chatModeOf(question) !== "card"
  ) {
    return output.question.trim();
  }
  return askedPlainly(ctx, state, question);
}

/** The question's own title, asked as a question when the chat may
 * reword (never in another language, or with rewording off). */
function askedPlainly(ctx: ChatContext, state: ChatState, question: QuestionV1): string {
  const text = questionText(ctx, state, question);
  if (
    !ctx.settings.rephrase ||
    !(ctx.language ?? "en").startsWith("en") ||
    // A card says its title and description together.
    (chatModeOf(question) === "card" && question.description)
  )
    return text;
  return laterAsQuestion(text, question.type);
}

/** Moves on after the current question is answered or skipped, with
 * any cross-field check the form has. */
function moveOn(
  ctx: ChatContext,
  state: ChatState,
): { state: ChatState; said: string[]; blocked: string | null } {
  if (state.current) {
    const problem = questionLogicError(
      ctx.compiled,
      state.answers,
      state.path,
      ctx.options,
    );
    if (problem) return { state, said: [], blocked: problem };
  }
  const moved = advance(ctx, state);
  return { ...moved, blocked: null };
}

/**
 * One typed message, after the model read it. `respondentText` is
 * everything the respondent has said in this chat (this message
 * included), for the evidence check; `seq` is this message's number.
 */
export function applyModelTurn(
  ctx: ChatContext,
  state: ChatState,
  output: ModelOutput,
  input: { respondentText: string; seq: number },
): TurnOutcome {
  const byId = questionMap(ctx.compiled);
  const current = state.current ? byId.get(state.current) : undefined;
  const answers: AnswerMap = { ...state.answers };
  const sources = { ...state.sources };
  const accepted: TurnOutcome["accepted"] = [];
  const dropped: TurnOutcome["dropped"] = [];

  // Off-path questions can't be filled; earlier ones are already asked.
  const asked = new Set(state.path.slice(0, -1));
  for (const item of output.values) {
    const found = parseField(item.field, byId);
    if (!found) {
      dropped.push({ field: item.field, reason: "unknown" });
      continue;
    }
    const { question, sub } = found;
    const isCurrent = question.id === current?.id;
    if (
      !takesText(question) ||
      (!isCurrent && (!ctx.settings.multiFill || asked.has(question.id))) ||
      (!isCurrent && isAnswered(question, answers[question.id]))
    ) {
      dropped.push({ field: item.field, reason: "not_now" });
      continue;
    }
    let value: unknown;
    if (sub) {
      const before =
        answers[question.id] && typeof answers[question.id] === "object"
          ? (answers[question.id] as Record<string, unknown>)
          : {};
      const part = item.value.trim();
      if (!part) {
        dropped.push({ field: item.field, reason: "invalid" });
        continue;
      }
      value = { ...before, [sub]: part };
      if (!evidenceHolds(question, part, item.evidence, input.respondentText)) {
        dropped.push({ field: item.field, reason: "evidence" });
        continue;
      }
      if (
        question.type === "contact_info" &&
        !validateContactField(question, sub, value).ok
      ) {
        dropped.push({ field: item.field, reason: "invalid" });
        continue;
      }
    } else {
      value = coerceValue(question, item.value, answers[question.id]);
      if (value === undefined) {
        dropped.push({ field: item.field, reason: "invalid" });
        continue;
      }
      const checked =
        question.type === "number" ||
        question.type === "email" ||
        question.type === "phone"
          ? value
          : Array.isArray(value)
            ? value.filter(
                (v) =>
                  !Array.isArray(answers[question.id]) ||
                  !(answers[question.id] as unknown[]).includes(v),
              )
            : value;
      if (!evidenceHolds(question, checked, item.evidence, input.respondentText)) {
        dropped.push({ field: item.field, reason: "evidence" });
        continue;
      }
      // An optional question still checks the format of what was given.
      const strict = {
        ...effectiveQuestion(ctx, { answers, path: state.path }, question),
      };
      if (!validateAnswer(strict, value).ok) {
        dropped.push({ field: item.field, reason: "invalid" });
        continue;
      }
    }
    answers[question.id] = value;
    sources[question.id] = input.seq;
    accepted.push({ field: item.field, questionId: question.id, value });
  }

  let next: ChatState = { ...state, answers, sources };
  const ack = output.ack;

  if (output.status === "wants_classic") {
    return {
      state: next,
      reply: "",
      accepted,
      dropped,
      status: "classic",
      classicReason: "asked",
    };
  }
  if (output.status === "wants_to_stop") {
    return {
      state: { ...next, phase: "ended" },
      reply: STOP_MESSAGE,
      accepted,
      dropped,
      status: "ended",
      classicReason: "stopped",
    };
  }
  if (output.status === "abusive") {
    return {
      state: { ...next, phase: "ended" },
      reply: ABUSE_MESSAGE,
      accepted,
      dropped,
      status: "ended",
      classicReason: "abuse",
    };
  }
  if (output.status === "off_topic") {
    const offTopic = state.offTopic + 1;
    next = { ...next, offTopic };
    if (offTopic >= OFF_TOPIC_LIMIT) {
      return {
        state: next,
        reply: SWITCH_MESSAGE,
        accepted,
        dropped,
        status: "classic",
        classicReason: "off_topic",
      };
    }
    // One short reply and the question again.
    const again = current ? questionText(ctx, next, current) : REVIEW_MESSAGE;
    return {
      state: next,
      reply: join(ack, again),
      accepted,
      dropped,
      status: "open",
    };
  }
  next = { ...next, offTopic: 0 };

  if (!current) {
    return {
      state: next,
      reply: join(ack, REVIEW_MESSAGE),
      accepted,
      dropped,
      status: "open",
    };
  }
  const shown = effectiveQuestion(ctx, next, current);
  const answered = isAnswered(shown, answers[current.id]);
  const gaveValue = accepted.some((a) => a.questionId === current.id);
  const skipped =
    !answered &&
    !shown.required &&
    output.status === "answered" &&
    !gaveValue &&
    !dropped.some((d) => parseField(d.field, byId)?.question.id === current.id);

  if (answered || skipped) {
    const moved = moveOn(ctx, next);
    if (!moved.blocked) {
      const asked = askFor(ctx, moved.state, output);
      return {
        state: moved.state,
        reply: join(ack, ...moved.said, asked),
        accepted,
        dropped,
        status: "open",
      };
    }
    // A cross-field check failed: a follow-up with its message.
    return followUp(ctx, next, current, moved.blocked, accepted, dropped);
  }
  return followUp(
    ctx,
    next,
    current,
    join(
      ack,
      output.asks === current.id ? output.question : questionText(ctx, next, current),
    ),
    accepted,
    dropped,
  );
}

function followUp(
  ctx: ChatContext,
  state: ChatState,
  current: QuestionV1,
  reply: string,
  accepted: TurnOutcome["accepted"],
  dropped: TurnOutcome["dropped"],
): TurnOutcome {
  const used = (state.followUps[current.id] ?? 0) + 1;
  const followUps = { ...state.followUps, [current.id]: used };
  if (used > ctx.settings.followUps) {
    // Out of follow-ups: the classic input for this question, in the chat.
    return {
      state: { ...state, followUps, inline: current.id },
      reply: join(INLINE_MESSAGE, questionText(ctx, state, current)),
      accepted,
      dropped,
      status: "open",
    };
  }
  return {
    state: { ...state, followUps },
    reply: reply || questionText(ctx, state, current),
    accepted,
    dropped,
    status: "open",
  };
}

/**
 * A tapped chip, a card's answer, or an Edit from the review: used as
 * the answer directly, with no model call. Null when the value isn't a
 * valid answer to a question that may be answered now.
 */
export function applyDirectAnswer(
  ctx: ChatContext,
  state: ChatState,
  questionId: string,
  value: unknown,
): { state: ChatState; reply: string } | { error: string } {
  const byId = questionMap(ctx.compiled);
  const question = byId.get(questionId);
  if (!question || chatModeOf(question) === "skip") return { error: "unknown" };
  const isCurrent = state.phase === "asking" && state.current === questionId;
  const editing = state.phase === "review" && state.path.includes(questionId);
  if (!isCurrent && !editing) return { error: "not_now" };
  const shown = effectiveQuestion(ctx, state, question);
  const check = validateAnswer(shown, value);
  if (!check.ok) return { error: check.message };
  const answers = { ...state.answers, [questionId]: value };
  const sources = { ...state.sources, [questionId]: 0 };
  let next: ChatState = { ...state, answers, sources, offTopic: 0 };
  if (editing) {
    // An edit can change the path: go back to the first question on the
    // new path that still needs an answer, or stay on the review.
    const walk = walkForm(ctx.compiled, answers, ctx.options);
    const missing = walk.visitedQuestionIds.find((id) => {
      const q = byId.get(id);
      if (!q || chatModeOf(q) === "skip") return false;
      const eff = withRuleRequired(q, walk.required);
      return eff.required && !isAnswered(eff, answers[id]);
    });
    if (!missing) return { state: next, reply: REVIEW_MESSAGE };
    const at = walk.visitedQuestionIds.indexOf(missing);
    next = {
      ...next,
      path: walk.visitedQuestionIds.slice(0, at + 1),
      current: missing,
      phase: "asking",
      inline: null,
    };
    return { state: next, reply: askedPlainly(ctx, next, byId.get(missing)!) };
  }
  if (!isAnswered(shown, value) && shown.required) return { error: "required" };
  const moved = moveOn(ctx, next);
  if (moved.blocked) return { error: moved.blocked };
  return {
    state: moved.state,
    reply: join(...moved.said, askFor(ctx, moved.state, null)),
  };
}

/**
 * Answers the respondent gave in the classic form, taken back into the
 * chat ("Switch back to the chat"): each one checked as a classic
 * submission would, then the chat goes on at the first question on the
 * path that still needs an answer.
 */
export function resumeWith(
  ctx: ChatContext,
  state: ChatState,
  classicAnswers: AnswerMap,
): ChatState {
  const byId = questionMap(ctx.compiled);
  const answers: AnswerMap = { ...state.answers };
  const sources = { ...state.sources };
  for (const [id, value] of Object.entries(classicAnswers)) {
    const q = byId.get(id);
    if (!q || chatModeOf(q) === "skip") continue;
    if (value === undefined || value === null) continue;
    if (!validateAnswer({ ...q, required: false } as QuestionV1, value).ok) continue;
    if (JSON.stringify(answers[id]) !== JSON.stringify(value)) {
      answers[id] = value;
      sources[id] = 0;
    }
  }
  const fresh: ChatState = {
    ...state,
    answers,
    sources,
    path: [],
    current: null,
    inline: null,
    phase: "asking",
    offTopic: 0,
    failures: 0,
  };
  return advance(ctx, fresh).state;
}

export type SummaryItem = {
  id: string;
  label: string;
  value: string;
  /** Hover text: a date and time answer with its zone. */
  title?: string;
};

/** The review card: every answered question on the path, in order. */
export function summaryOf(ctx: ChatContext, state: ChatState): SummaryItem[] {
  const byId = questionMap(ctx.compiled);
  const walk = walkForm(ctx.compiled, state.answers, ctx.options);
  return walk.visitedQuestionIds.flatMap((id) => {
    const q = byId.get(id);
    if (!q || chatModeOf(q) === "skip") return [];
    const value = state.answers[id];
    if (!hasAnswer(q, value)) return [];
    return [
      {
        id,
        label: questionText(ctx, state, q),
        value: formatAnswerValue(q, value, { dateWords: true }) || "—",
        title: answerZoneTitle(q, value),
      },
    ];
  });
}

/** Hover text for the messages a date and time answer came from, by
 * their number: the answer with its zone (round-four list HF-38). */
export function messageTitles(ctx: ChatContext, state: ChatState): Map<number, string> {
  const byId = questionMap(ctx.compiled);
  const titles = new Map<number, string>();
  for (const [id, seq] of Object.entries(state.sources)) {
    const question = byId.get(id);
    const title = question && answerZoneTitle(question, state.answers[id]);
    if (title) titles.set(seq, title);
  }
  return titles;
}

/** "4 of 10": answered questions on the path, of every question asked. */
export function progressOf(
  ctx: ChatContext,
  state: ChatState,
): { done: number; total: number } {
  const byId = questionMap(ctx.compiled);
  const counted = new Set(
    ctx.compiled.orderedQuestionIds.filter((id) => {
      const q = byId.get(id);
      return q && chatModeOf(q) !== "skip";
    }),
  );
  // Asking: the questions behind, and those the logic will still show
  // from here, as the classic form counts them. Not every answerable
  // question in the form: one that logic hides or skips isn't one to go
  // (round-two retest: "1 of 5" with 3 to answer).
  if (state.phase === "asking" && state.current) {
    const history = state.path.filter((id) => id !== state.current);
    const progress = formProgress(
      ctx.compiled,
      { currentId: state.current, answers: state.answers, history, counted },
      ctx.options,
    );
    const done = history.filter(
      (id) => counted.has(id) && hasAnswer(byId.get(id)!, state.answers[id]),
    ).length;
    return { done: Math.min(done, progress.total), total: progress.total };
  }
  const walk = walkForm(ctx.compiled, state.answers, ctx.options);
  const visited = walk.visitedQuestionIds.filter((id) => counted.has(id));
  const done = visited.filter((id) => hasAnswer(byId.get(id)!, state.answers[id])).length;
  return { done, total: Math.max(visited.length, 1) };
}

/** The current question and the next few, for the model. */
export function upcoming(ctx: ChatContext, state: ChatState, count = 3): QuestionV1[] {
  const byId = questionMap(ctx.compiled);
  const order = ctx.compiled.orderedQuestionIds;
  const at = state.current ? order.indexOf(state.current) : -1;
  const out: QuestionV1[] = [];
  for (let i = at + 1; i < order.length && out.length < count; i++) {
    const q = byId.get(order[i]);
    if (!q || !takesText(q) || isAnswered(q, state.answers[q.id])) continue;
    out.push(q);
  }
  return out;
}

/** Reads a stored state; anything missing gets its default. */
export function readState(raw: unknown): ChatState {
  const base = initialState();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return base;
  const r = raw as Partial<ChatState>;
  return {
    path: Array.isArray(r.path) ? r.path.filter((x) => typeof x === "string") : [],
    current: typeof r.current === "string" ? r.current : null,
    answers: r.answers && typeof r.answers === "object" ? r.answers : {},
    sources: r.sources && typeof r.sources === "object" ? r.sources : {},
    followUps: r.followUps && typeof r.followUps === "object" ? r.followUps : {},
    offTopic: typeof r.offTopic === "number" ? r.offTopic : 0,
    failures: typeof r.failures === "number" ? r.failures : 0,
    inline: typeof r.inline === "string" ? r.inline : null,
    phase: r.phase === "review" || r.phase === "ended" ? r.phase : "asking",
  };
}
