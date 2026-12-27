import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { aiConfigured } from "@/domains/ai/config";
import { AI_OUT_OF_CREDITS } from "@/domains/ai/errors";
import { beginAi, refundAiCredits } from "@/domains/ai/gateway";
import { askStructured } from "@/domains/ai/structured";
import { getWorkspacePlan, type Entitlements } from "@/domains/billing/entitlements";
import { LANGUAGES, formLanguages, translateSchema } from "@/domains/forms/i18n";
import { compileFormSchema, parseFormSchema } from "@/domains/forms/schema";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { applyVariant, ORIGINAL } from "@/domains/forms/variants";
import type { AnswerMap } from "@/domains/logic/engine";
import { formatAnswerValue } from "@/domains/responses/format";
import { saveResponseAnswers } from "@/domains/responses/queries";
import { timerOf } from "@/domains/quiz/timer";
import { creditsInfo } from "@/domains/translation/jobs";
import {
  greetingText,
  FAILURE_LIMIT,
  SWITCH_MESSAGE,
  applyDirectAnswer,
  applyModelTurn,
  chatModeOf,
  chipsFor,
  cleanReply,
  formTextOf,
  initialState,
  progressOf,
  questionText,
  readState,
  resumeWith,
  messageTitles,
  summaryOf,
  upcoming,
  type ChatContext,
  type ChatMode,
  type ChatPhase,
  type ChatState,
  type Chip,
  type ModelOutput,
  type SummaryItem,
} from "./engine";
import {
  ModelReply,
  systemPrompt,
  toModelOutput,
  userPrompt,
  type PromptInput,
} from "./prompt";
import {
  ChatAgentSettings,
  agentInitials,
  answerableCount,
  chatOffReason,
  readChatAgent,
  turnLimitReason,
  type ChatOffReason,
} from "./settings";

/**
 * AI chat-agent forms (P3 spec 51): the server side of a chat. Each
 * chat belongs to one response (or, for the settings' live preview, to
 * no response: a test). The browser holds a random token; the database
 * keeps only its hash. One turn at a time: chat_claim_turn takes the
 * session, chat_save_turn saves both messages, the state and the cost
 * and lets it go. Answers the chat takes are saved to the response as
 * the classic form saves them, so switching to the classic form keeps
 * every one and an abandoned chat is a partial response like any other.
 */

type Client = SupabaseClient<Database>;

export type ChatMessage = {
  seq: number;
  role: "agent" | "respondent";
  body: string;
  /** Hover text: a date and time answer with its zone (HF-38). */
  title?: string;
};
export type ChatStatus = "open" | "classic" | "ended" | "submitted";
export type ClassicReason =
  | "asked"
  | "model"
  | "replies"
  | "credits"
  | "form_cap"
  | "workspace_credits"
  | "off_topic"
  | "stopped"
  | "abuse";

/** What the browser gets after every step. */
export type ChatView = {
  status: ChatStatus;
  classicReason: ClassicReason | null;
  messages: ChatMessage[];
  phase: ChatPhase;
  /** The question being asked: how, and its chips. */
  question: { id: string; mode: ChatMode; chips: Chip[]; multi: boolean } | null;
  /** A question whose normal input shows in the chat as a card. */
  inline: string | null;
  summary: SummaryItem[];
  progress: { done: number; total: number };
  answers: AnswerMap;
  /** Questions asked so far, the current one last (the classic form's
   * back history). */
  path: string[];
  current: string | null;
  /** The response's revision after the chat saved its answers. */
  revision: number | null;
  creditsUsed: number;
  /** "Check answers before submitting": the summary card with Edit links. */
  reviewBeforeSubmit: boolean;
};

export type ChatFailure = {
  ok: false;
  code:
    | "not_found"
    | "busy"
    | "closed"
    | "classic"
    | "exists"
    | "invalid"
    | "not_now"
    | "unavailable";
  message: string;
};
export type ChatResult = { ok: true; view: ChatView } | ChatFailure;

const FAIL: Record<ChatFailure["code"], string> = {
  not_found: "This chat has ended. Please reload the page.",
  busy: "One moment, the agent is still replying.",
  closed: "This chat has ended.",
  classic: "This chat moved to the regular form.",
  exists: "This response already has a chat.",
  invalid: "That answer doesn't fit. Please check it.",
  not_now: "That question isn't being asked right now.",
  unavailable: "Chat isn't available on this form right now.",
};
const fail = (code: ChatFailure["code"], message?: string): ChatFailure => ({
  ok: false,
  code,
  message: message ?? FAIL[code],
});

export const RETRY_MESSAGE = "Sorry, I didn't catch that. Could you say it again?";
export const CLASSIC_ASKED_MESSAGE = "Sure, here's the regular form.";
export const WELCOME_BACK = "Welcome back!";

export function hashChatToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

// --- the model -------------------------------------------------------------------

export type ModelCall = (input: {
  admin: Client;
  workspaceId: string;
  entitlements: Entitlements;
  prompt: PromptInput;
}) => Promise<
  { ok: true; output: ModelOutput } | { ok: false; code: "credits" | "failed" }
>;

/** One credit per agent reply, given back when the model fails. */
export const anthropicChatModel: ModelCall = async ({
  admin,
  workspaceId,
  entitlements,
  prompt,
}) => {
  const begun = await beginAi(admin, {
    feature: "form_chat",
    workspaceId,
    entitlements,
    credits: 1,
  });
  if (!begun.ok)
    return { ok: false, code: begun === AI_OUT_OF_CREDITS ? "credits" : "failed" };
  try {
    const result = await askStructured(begun.ai, {
      system: systemPrompt(prompt),
      prompt: userPrompt(prompt),
      schema: ModelReply,
      maxTokens: 1500,
      effort: "low",
      timeoutMs: 8000,
    });
    if (result.ok) return { ok: true, output: toModelOutput(result.data) };
  } catch {
    // Falls through to the refund: a failed call costs nothing.
  }
  await refundAiCredits(admin, workspaceId, 1);
  return { ok: false, code: "failed" };
};

// --- loading ---------------------------------------------------------------------

type SessionRow = Database["public"]["Tables"]["chat_sessions"]["Row"];

type Loaded = {
  session: SessionRow;
  ctx: ChatContext;
  formText: string;
  languages: string[];
  formTitle: string;
  messages: ChatMessage[];
  state: ChatState;
  /** The live preview's own settings (a test chat). */
  testSettings: ChatAgentSettings | null;
};

function schemaFor(
  raw: Json,
  response: { variant?: string | null; language?: string | null } | null,
): FormSchemaV1 {
  let schema = parseFormSchema(raw);
  if (response?.variant && response.variant !== ORIGINAL)
    schema = applyVariant(schema, response.variant);
  if (response?.language) schema = translateSchema(schema, response.language);
  return schema;
}

async function loadSession(admin: Client, session: SessionRow): Promise<Loaded | null> {
  const [{ data: form }, { data: version }, { data: messageRows }, responseRow] =
    await Promise.all([
      admin.from("forms").select("chat_agent").eq("id", session.form_id).maybeSingle(),
      session.form_version_id
        ? admin
            .from("form_versions")
            .select("schema")
            .eq("id", session.form_version_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      admin
        .from("chat_messages")
        .select("seq, role, body")
        .eq("session_id", session.id)
        .order("seq"),
      session.response_id
        ? admin
            .from("responses")
            .select("hidden_fields, random_seed, variant, language")
            .eq("id", session.response_id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
    ]);
  if (!form || !version) return null;
  const raw = (session.state ?? {}) as Record<string, unknown>;
  const testSettings = session.is_test ? readChatAgent(raw.testSettings) : null;
  const settings = testSettings ?? readChatAgent(form.chat_agent);
  if (!settings) return null;
  const response = responseRow.data;
  const schema = schemaFor(version.schema, response);
  const compiled = compileFormSchema(schema);
  const hidden =
    response?.hidden_fields && typeof response.hidden_fields === "object"
      ? Object.fromEntries(
          Object.entries(response.hidden_fields as Record<string, unknown>).filter(
            (e): e is [string, string] => typeof e[1] === "string",
          ),
        )
      : {};
  const ctx: ChatContext = {
    compiled,
    settings,
    options: {
      hidden,
      seed:
        response?.random_seed ?? (typeof raw.seed === "string" ? raw.seed : undefined),
    },
    language: response?.language ?? formLanguages(schema)[0],
  };
  const languages = (
    settings.language === "main"
      ? formLanguages(schema).slice(0, 1)
      : formLanguages(schema)
  ).map((code) => (LANGUAGES as Record<string, string>)[code] ?? code);
  return {
    session,
    ctx,
    formText: formTextOf(compiled, settings.about),
    languages,
    formTitle: schema.meta.title,
    messages: (messageRows ?? []).map((m) => ({
      seq: m.seq,
      role: m.role as ChatMessage["role"],
      body: m.body,
    })),
    state: readState(raw),
    testSettings,
  };
}

function viewOf(
  loaded: Loaded,
  state: ChatState,
  extra: Partial<ChatView> = {},
): ChatView {
  const { ctx, session } = loaded;
  const byId = new Map(ctx.compiled.schema.questions.map((q) => [q.id, q]));
  const current = state.current ? byId.get(state.current) : undefined;
  const titles = messageTitles(ctx, state);
  return {
    status: session.status as ChatStatus,
    classicReason: (session.classic_reason as ClassicReason | null) ?? null,
    messages: loaded.messages.map((m) =>
      titles.has(m.seq) ? { ...m, title: titles.get(m.seq) } : m,
    ),
    phase: state.phase,
    question:
      current && state.phase === "asking"
        ? {
            id: current.id,
            mode: chatModeOf(current),
            chips: chipsFor(current),
            multi: current.type === "multi_select",
          }
        : null,
    inline: state.inline,
    summary: state.phase === "review" ? summaryOf(ctx, state) : [],
    progress: progressOf(ctx, state),
    answers: state.answers,
    path: state.path,
    current: state.current,
    revision: null,
    creditsUsed: session.credits_used,
    reviewBeforeSubmit: ctx.settings.reviewBeforeSubmit,
    ...extra,
  };
}

async function claim(
  admin: Client,
  sessionId: string,
  token: string,
): Promise<{ ok: true; session: SessionRow } | ChatFailure> {
  const { data, error } = await admin.rpc("chat_claim_turn", {
    p_session_id: sessionId,
    p_token_hash: hashChatToken(token),
  });
  if (error) throw error;
  const result = data as unknown as
    | { ok: true; session: SessionRow }
    | { ok: false; code: "not_found" | "busy" | "closed" };
  return result.ok ? result : fail(result.code);
}

/** Lets the session go, if this turn still holds it. */
async function release(admin: Client, session: SessionRow) {
  if (!session.turn_id) return;
  await admin
    .from("chat_sessions")
    .update({ busy_until: null, turn_id: null })
    .eq("id", session.id)
    .eq("turn_id", session.turn_id);
}

/** Why a turn's save was refused: the chat moved to the classic form
 * during the turn, or was submitted, or a newer turn holds it. */
async function refused(admin: Client, sessionId: string): Promise<ChatFailure> {
  const { data } = await admin
    .from("chat_sessions")
    .select("status")
    .eq("id", sessionId)
    .maybeSingle();
  if (!data) return fail("not_found");
  if (data.status === "classic") return fail("classic");
  if (data.status === "open") return fail("busy");
  return fail("closed");
}

type Outgoing = {
  role: "agent" | "respondent";
  body: string;
  extracted?: { field: string; value: unknown }[];
};

/** Saves a turn and returns the session as it now is, or null when the
 * turn no longer holds the session (nothing was saved but its cost). */
async function saveTurn(
  admin: Client,
  loaded: Loaded,
  input: {
    messages: Outgoing[];
    state: ChatState;
    replies: number;
    credits: number;
    status: "open" | "classic" | "ended";
    classicReason?: ClassicReason;
  },
): Promise<Loaded | null> {
  const stateJson = {
    ...input.state,
    ...(loaded.testSettings
      ? {
          testSettings: loaded.testSettings,
          seed: (loaded.session.state as Record<string, unknown>)?.seed,
        }
      : {}),
  };
  const { data: first, error } = await admin.rpc("chat_save_turn", {
    p_session_id: loaded.session.id,
    p_messages: input.messages as unknown as Json,
    p_state: stateJson as unknown as Json,
    p_replies: input.replies,
    p_credits: input.credits,
    p_status: input.status,
    ...(input.classicReason ? { p_classic_reason: input.classicReason } : {}),
    ...(loaded.session.turn_id ? { p_turn_id: loaded.session.turn_id } : {}),
  });
  if (error) throw error;
  if (first === null) return null;
  const firstSeq = first;
  const added = input.messages.map((m, i) => ({
    seq: firstSeq + i,
    role: m.role,
    body: m.body.slice(0, 2000),
  }));
  return {
    ...loaded,
    session: {
      ...loaded.session,
      replies: loaded.session.replies + input.replies,
      credits_used: loaded.session.credits_used + input.credits,
      status: input.status,
      switched_to_classic:
        loaded.session.switched_to_classic || input.status === "classic",
      classic_reason: input.classicReason ?? loaded.session.classic_reason,
      busy_until: null,
      turn_id: null,
    },
    messages: [...loaded.messages, ...added],
    state: input.state,
  };
}

/** The chat's answers onto its response, as a classic save would.
 * Returns the response's new revision (null: nothing saved). */
async function persistAnswers(
  admin: Client,
  loaded: Loaded,
  state: ChatState,
): Promise<number | null> {
  const responseId = loaded.session.response_id;
  if (!responseId || loaded.session.is_test) return null;
  const { data } = await admin
    .from("responses")
    .select("client_revision, status")
    .eq("id", responseId)
    .maybeSingle();
  if (!data || data.status === "completed") return null;
  const last =
    state.current ?? state.path.at(-1) ?? loaded.ctx.compiled.orderedQuestionIds[0] ?? "";
  try {
    const saved = await saveResponseAnswers(
      admin,
      responseId,
      Number(data.client_revision) + 1,
      last,
      state.answers,
    );
    return saved.revision;
  } catch (error) {
    // A save that loses a race with the classic form's own save, or a
    // form that just closed: the chat's state still has every answer.
    console.error(
      JSON.stringify({
        event: "chat_answers_not_saved",
        responseId,
        message: error instanceof Error ? error.message : String(error),
      }),
    );
    return null;
  }
}

async function formCreditsThisMonth(admin: Client, formId: string): Promise<number> {
  const { data, error } = await admin.rpc("chat_form_credits_this_month", {
    p_form_id: formId,
  });
  if (error) throw error;
  return Number(data ?? 0);
}

async function isEncrypted(admin: Client, formId: string): Promise<boolean> {
  const { data, error } = await admin.rpc("chat_form_encrypted", { p_form_id: formId });
  if (error) throw error;
  return data === true;
}

// --- availability ----------------------------------------------------------------

/**
 * Whether a new visitor to this form gets the chat: the form is set to
 * chat, the plan has it, AI is set up, the form isn't encrypted, the
 * workspace has the credits a chat needs and the form's monthly credits
 * aren't used up. The public page asks this; /start asks again.
 */
export async function chatAvailability(
  admin: Client,
  input: {
    formId: string;
    workspaceId: string;
    chatAgent: unknown;
    schema: Pick<FormSchemaV1, "questions">;
    entitlements?: Entitlements;
  },
): Promise<
  { ok: true; settings: ChatAgentSettings } | { ok: false; reason: ChatOffReason }
> {
  const settings = readChatAgent(input.chatAgent);
  if (!settings) return { ok: false, reason: "off" };
  const entitlements =
    input.entitlements ?? (await getWorkspacePlan(admin, input.workspaceId)).entitlements;
  const [encrypted, credits, used] = await Promise.all([
    isEncrypted(admin, input.formId),
    entitlements.ai_chat_forms
      ? creditsInfo(admin, input.workspaceId, entitlements)
      : Promise.resolve({ left: 0 }),
    settings.monthlyCap !== null ? formCreditsThisMonth(admin, input.formId) : 0,
  ]);
  const reason = chatOffReason({
    settings,
    allowed: entitlements.ai_chat_forms,
    aiConfigured: aiConfigured(),
    encrypted,
    questions: answerableCount(input.schema),
    creditsLeft: credits.left,
    formCreditsThisMonth: used,
  });
  return reason ? { ok: false, reason } : { ok: true, settings };
}

/** For the public page: the agent to show, or null for the classic form. */
export async function chatForVisit(
  admin: Client,
  input: {
    formId: string;
    workspaceId: string;
    schema: Pick<FormSchemaV1, "questions">;
    entitlements: Entitlements;
  },
): Promise<{ agentName: string; initials: string } | null> {
  const { data } = await admin
    .from("forms")
    .select("chat_agent")
    .eq("id", input.formId)
    .maybeSingle();
  if (!data?.chat_agent) return null;
  const available = await chatAvailability(admin, {
    ...input,
    chatAgent: data.chat_agent,
  });
  if (!available.ok) return null;
  return {
    agentName: available.settings.agentName,
    initials: agentInitials(available.settings.agentName),
  };
}

// --- starting --------------------------------------------------------------------

function greeting(loaded: Pick<Loaded, "ctx">, state: ChatState): string {
  const name = loaded.ctx.settings.agentName;
  const ask = askNow(loaded, state);
  const type = loaded.ctx.compiled.schema.questions.find(
    (q) => q.id === state.current,
  )?.type;
  return greetingText(name, ask, state.phase === "asking" && !!state.current, type);
}

function askNow(loaded: Pick<Loaded, "ctx">, state: ChatState): string {
  if (state.phase !== "asking" || !state.current)
    return "Here's what I have. Shall I submit it?";
  const q = loaded.ctx.compiled.schema.questions.find((x) => x.id === state.current);
  return q ? questionText(loaded.ctx, state, q) : "";
}

export type StartedChat = { ok: true; sessionId: string; token: string; view: ChatView };

async function createSession(
  admin: Client,
  row: Database["public"]["Tables"]["chat_sessions"]["Insert"],
  answers: AnswerMap,
): Promise<StartedChat | ChatFailure> {
  const token = randomBytes(32).toString("base64url");
  const { data: session, error } = await admin
    .from("chat_sessions")
    .insert({ ...row, token_hash: hashChatToken(token) })
    .select("*")
    .single();
  if (error) {
    if (error.code === "23505") return fail("exists");
    throw error;
  }
  const loaded = await loadSession(admin, session);
  if (!loaded) return fail("unavailable");
  const state = resumeWith(loaded.ctx, initialState(), answers);
  const saved = await saveTurn(admin, loaded, {
    messages: [{ role: "agent", body: greeting(loaded, state) }],
    state,
    replies: 0,
    credits: 0,
    status: "open",
  });
  if (!saved) return fail("closed");
  return { ok: true, sessionId: session.id, token, view: viewOf(saved, state) };
}

/** A chat for a response the classic runtime just started (or resumed:
 * answers it already has are kept and skipped). The server decides, as
 * the page does, which visits keep the classic form: a preview, a test
 * link, a personal survey link, an answer tapped in an email and a timed
 * quiz never get a chat, whatever the browser asks. */
export async function startChat(
  admin: Client,
  input: { responseId: string },
): Promise<StartedChat | ChatFailure> {
  const { data: response } = await admin
    .from("responses")
    .select(
      "id, form_id, form_version_id, status, is_preview, is_test, test_link_id, started_in_email, forms!inner(workspace_id, chat_agent)",
    )
    .eq("id", input.responseId)
    .maybeSingle();
  if (!response) return fail("not_found");
  if (response.status === "completed") return fail("closed");
  if (
    response.is_preview ||
    response.is_test ||
    response.test_link_id !== null ||
    response.started_in_email
  )
    return fail("unavailable");
  const form = response.forms as { workspace_id: string; chat_agent: Json | null };
  const [{ data: version }, { data: invited }, { entitlements }] = await Promise.all([
    admin
      .from("form_versions")
      .select("schema")
      .eq("id", response.form_version_id)
      .single(),
    admin
      .from("survey_send_recipients")
      .select("id")
      .eq("response_id", response.id)
      .limit(1),
    getWorkspacePlan(admin, form.workspace_id),
  ]);
  if (!version) return fail("not_found");
  if ((invited ?? []).length > 0) return fail("unavailable");
  const schema = parseFormSchema(version.schema);
  if (entitlements.quiz_timer && timerOf(schema)) return fail("unavailable");
  const available = await chatAvailability(admin, {
    formId: response.form_id,
    workspaceId: form.workspace_id,
    chatAgent: form.chat_agent,
    schema,
    entitlements,
  });
  if (!available.ok) return fail("unavailable");
  const { data: answerRows } = await admin
    .from("answers")
    .select("question_id, value")
    .eq("response_id", response.id);
  return createSession(
    admin,
    {
      workspace_id: form.workspace_id,
      form_id: response.form_id,
      form_version_id: response.form_version_id,
      response_id: response.id,
      token_hash: "",
    },
    Object.fromEntries((answerRows ?? []).map((a) => [a.question_id, a.value])),
  );
}

/** The settings' live preview: the draft form with the settings being
 * edited. It uses credits like a real chat but saves no response. */
export async function startTestChat(
  admin: Client,
  input: { formId: string; workspaceId: string; userId: string; settings: unknown },
): Promise<StartedChat | ChatFailure> {
  const parsed = ChatAgentSettings.safeParse(input.settings);
  if (!parsed.success) return fail("invalid", "Check the chat settings.");
  const { data: draft } = await admin
    .from("form_versions")
    .select("id, schema")
    .eq("form_id", input.formId)
    .eq("status", "draft")
    .maybeSingle();
  if (!draft) return fail("not_found");
  const available = await chatAvailability(admin, {
    formId: input.formId,
    workspaceId: input.workspaceId,
    chatAgent: { ...parsed.data, monthlyCap: null },
    schema: parseFormSchema(draft.schema),
  });
  if (!available.ok) return fail("unavailable", previewOffMessage(available.reason));
  return createSession(
    admin,
    {
      workspace_id: input.workspaceId,
      form_id: input.formId,
      form_version_id: draft.id,
      is_test: true,
      created_by: input.userId,
      token_hash: "",
      state: {
        testSettings: parsed.data,
        seed: randomBytes(8).toString("hex"),
      } as unknown as Json,
    },
    {},
  );
}

export function previewOffMessage(reason: ChatOffReason): string {
  switch (reason) {
    case "plan":
      return "Chat with an AI agent is available on Pro and up.";
    case "ai":
      return "AI isn't set up on this server.";
    case "encrypted":
      return "Encrypted forms can't use chat style.";
    case "workspace_credits":
      return "There aren't enough AI credits left this month for a test chat.";
    case "no_questions":
      return "Add a question to the form first.";
    default:
      return "Chat isn't available on this form.";
  }
}

// --- turns -----------------------------------------------------------------------

async function withClaim(
  admin: Client,
  sessionId: string,
  token: string,
  run: (loaded: Loaded) => Promise<ChatResult>,
): Promise<ChatResult> {
  const claimed = await claim(admin, sessionId, token);
  if (!claimed.ok) return claimed;
  let done = false;
  try {
    const loaded = await loadSession(admin, claimed.session);
    if (!loaded) return fail("unavailable");
    const result = await run(loaded);
    done = result.ok;
    return result;
  } finally {
    // A saved turn has let the session go already.
    if (!done) await release(admin, claimed.session);
  }
}

async function goClassic(
  admin: Client,
  loaded: Loaded,
  respondent: string | null,
  reason: ClassicReason,
): Promise<ChatResult> {
  const saved = await saveTurn(admin, loaded, {
    messages: [
      ...(respondent !== null ? [{ role: "respondent" as const, body: respondent }] : []),
      { role: "agent", body: SWITCH_MESSAGE },
    ],
    state: loaded.state,
    replies: 0,
    credits: 0,
    status: "classic",
    classicReason: reason,
  });
  if (!saved) return refused(admin, loaded.session.id);
  return { ok: true, view: viewOf(saved, saved.state) };
}

/**
 * A typed message. The model reads it and words the next question; the
 * server checks every value (validation and the evidence check), decides
 * what's next and charges 1 credit for the reply. A failed model call
 * charges nothing; two in a row open the classic form.
 */
export async function sendChatMessage(
  admin: Client,
  input: { sessionId: string; token: string; text: string; model?: ModelCall },
): Promise<ChatResult> {
  const text = input.text.trim();
  if (!text) return fail("invalid", "Type a message first.");
  return withClaim(admin, input.sessionId, input.token, async (loaded) => {
    const { session, ctx, state } = loaded;
    if (session.status !== "open")
      return fail(session.status === "classic" ? "classic" : "closed");
    if (state.phase !== "asking" || state.inline) return fail("not_now");

    const respondentCount = loaded.messages.filter((m) => m.role === "respondent").length;
    const formUsed =
      !session.is_test && ctx.settings.monthlyCap !== null
        ? await formCreditsThisMonth(admin, session.form_id)
        : 0;
    const limit = turnLimitReason({
      settings: ctx.settings,
      replies: session.replies,
      creditsUsed: session.credits_used,
      messages: respondentCount,
      formCreditsThisMonth: formUsed,
    });
    if (limit) return goClassic(admin, loaded, text, limit);

    const byId = new Map(ctx.compiled.schema.questions.map((q) => [q.id, q]));
    const current = state.current ? byId.get(state.current) : undefined;
    const { entitlements } = await getWorkspacePlan(admin, session.workspace_id);
    const model = input.model ?? anthropicChatModel;
    const result = await model({
      admin,
      workspaceId: session.workspace_id,
      entitlements,
      prompt: {
        settings: ctx.settings,
        formTitle: loaded.formTitle,
        languages: loaded.languages,
        current: current
          ? {
              question: current,
              label: questionText(ctx, state, current),
              followUpsUsed: state.followUps[current.id] ?? 0,
            }
          : null,
        next: upcoming(ctx, state).map((q) => ({
          question: q,
          label: questionText(ctx, state, q),
        })),
        history: loaded.messages,
        message: text,
        multiFill: ctx.settings.multiFill,
      },
    });
    if (!result.ok) {
      if (result.code === "credits")
        return goClassic(admin, loaded, text, "workspace_credits");
      const failures = state.failures + 1;
      if (failures >= FAILURE_LIMIT) {
        return goClassic(
          admin,
          { ...loaded, state: { ...state, failures } },
          text,
          "model",
        );
      }
      const saved = await saveTurn(admin, loaded, {
        messages: [
          { role: "respondent", body: text },
          { role: "agent", body: RETRY_MESSAGE },
        ],
        state: { ...state, failures },
        replies: 0,
        credits: 0,
        status: "open",
      });
      if (!saved) return refused(admin, session.id);
      return { ok: true, view: viewOf(saved, saved.state) };
    }

    const seq = (loaded.messages.at(-1)?.seq ?? 0) + 1;
    const respondentText = [
      ...loaded.messages.filter((m) => m.role === "respondent").map((m) => m.body),
      text,
    ].join("\n");
    const outcome = applyModelTurn(ctx, { ...state, failures: 0 }, result.output, {
      respondentText,
      seq,
    });
    const reply =
      cleanReply(outcome.reply, loaded.formText) ||
      (outcome.status === "classic" ? CLASSIC_ASKED_MESSAGE : RETRY_MESSAGE);
    const saved = await saveTurn(admin, loaded, {
      messages: [
        {
          role: "respondent",
          body: text,
          extracted: outcome.accepted.map((a) => ({ field: a.field, value: a.value })),
        },
        { role: "agent", body: reply },
      ],
      state: outcome.state,
      replies: 1,
      credits: 1,
      status: outcome.status,
      classicReason: outcome.classicReason,
    });
    // Switched to the classic form while the agent was replying: the
    // classic form owns the response now, so nothing of this turn is saved.
    if (!saved) return refused(admin, session.id);
    const revision = outcome.accepted.length
      ? await persistAnswers(admin, saved, outcome.state)
      : null;
    return { ok: true, view: viewOf(saved, saved.state, { revision }) };
  });
}

/**
 * A tapped chip, an answer typed into a card, or an Edit from the review
 * card: used as the answer directly. No model call and no credit.
 */
export async function answerChatQuestion(
  admin: Client,
  input: { sessionId: string; token: string; questionId: string; value: unknown },
): Promise<ChatResult> {
  return withClaim(admin, input.sessionId, input.token, async (loaded) => {
    const { session, ctx, state } = loaded;
    if (session.status !== "open")
      return fail(session.status === "classic" ? "classic" : "closed");
    const applied = applyDirectAnswer(ctx, state, input.questionId, input.value);
    if ("error" in applied) {
      return applied.error === "not_now" || applied.error === "unknown"
        ? fail("not_now")
        : fail("invalid", applied.error === "required" ? FAIL.invalid : applied.error);
    }
    const question = ctx.compiled.schema.questions.find(
      (q) => q.id === input.questionId,
    )!;
    const seq = (loaded.messages.at(-1)?.seq ?? 0) + 1;
    const chips = chipsFor(question);
    const answer = formatAnswerValue(question, input.value, { dateWords: true });
    const body =
      chips.length > 0 && chatModeOf(question) === "chips"
        ? `Tapped: ${answer || "—"}`
        : answer || "(answered)";
    const next: ChatState = {
      ...applied.state,
      sources: { ...applied.state.sources, [input.questionId]: seq },
    };
    const saved = await saveTurn(admin, loaded, {
      messages: [
        {
          role: "respondent",
          body,
          extracted: [{ field: input.questionId, value: input.value }],
        },
        { role: "agent", body: cleanReply(applied.reply, loaded.formText) },
      ],
      state: next,
      replies: 0,
      credits: 0,
      status: "open",
    });
    if (!saved) return refused(admin, session.id);
    const revision = await persistAnswers(admin, saved, next);
    return { ok: true, view: viewOf(saved, saved.state, { revision }) };
  });
}

/** "Switch to the classic form": every answer kept. Works on any
 * message (even while the agent is replying: that reply is then
 * dropped), and from an ended chat. */
export async function switchChatToClassic(
  admin: Client,
  input: { sessionId: string; token: string },
): Promise<ChatResult> {
  const { data: session } = await admin
    .from("chat_sessions")
    .select("*")
    .eq("id", input.sessionId)
    .eq("token_hash", hashChatToken(input.token))
    .maybeSingle();
  if (!session) return fail("not_found");
  if (session.status === "submitted") return fail("closed");
  const { data: updated } = await admin
    .from("chat_sessions")
    .update({
      status: "classic",
      switched_to_classic: true,
      classic_reason: session.classic_reason ?? "asked",
      // A turn still running loses the session: its reply is not saved.
      busy_until: null,
      turn_id: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", session.id)
    .in("status", ["open", "classic", "ended"])
    .select("*")
    .maybeSingle();
  if (!updated) return fail("closed");
  const loaded = await loadSession(admin, updated);
  if (!loaded) return fail("unavailable");
  return { ok: true, view: viewOf(loaded, loaded.state) };
}

/** Back to the chat from the classic form's header: what they answered
 * there is taken in, and the chat goes on at the first question that
 * still needs an answer. Limits still apply. */
export async function resumeChat(
  admin: Client,
  input: { sessionId: string; token: string; answers: AnswerMap },
): Promise<ChatResult> {
  return withClaim(admin, input.sessionId, input.token, async (loaded) => {
    const { session, ctx } = loaded;
    if (session.status !== "classic") return fail("not_now");
    const formUsed =
      !session.is_test && ctx.settings.monthlyCap !== null
        ? await formCreditsThisMonth(admin, session.form_id)
        : 0;
    const limit = turnLimitReason({
      settings: ctx.settings,
      replies: session.replies,
      creditsUsed: session.credits_used,
      messages: loaded.messages.filter((m) => m.role === "respondent").length,
      formCreditsThisMonth: formUsed,
    });
    if (limit) return fail("unavailable", "The chat can't go on, so please finish here.");
    const state = resumeWith(ctx, loaded.state, input.answers);
    const saved = await saveTurn(admin, loaded, {
      messages: [
        { role: "agent", body: `${WELCOME_BACK} ${askNow(loaded, state)}`.trim() },
      ],
      state,
      replies: 0,
      credits: 0,
      status: "open",
    });
    if (!saved) return refused(admin, session.id);
    return { ok: true, view: viewOf(saved, saved.state) };
  });
}

/** The chat as it stands (a reload). */
export async function readChat(
  admin: Client,
  input: { sessionId: string; token: string },
): Promise<ChatResult> {
  const { data: session } = await admin
    .from("chat_sessions")
    .select("*")
    .eq("id", input.sessionId)
    .eq("token_hash", hashChatToken(input.token))
    .maybeSingle();
  if (!session) return fail("not_found");
  const loaded = await loadSession(admin, session);
  if (!loaded) return fail("unavailable");
  return { ok: true, view: viewOf(loaded, loaded.state) };
}

/** A test chat's Submit: nothing is saved but the transcript is closed. */
export async function finishTestChat(
  admin: Client,
  input: { sessionId: string; token: string },
): Promise<boolean> {
  const { data } = await admin
    .from("chat_sessions")
    .update({
      status: "submitted",
      busy_until: null,
      turn_id: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.sessionId)
    .eq("token_hash", hashChatToken(input.token))
    .eq("is_test", true)
    .select("id");
  return (data?.length ?? 0) > 0;
}

/**
 * The retention cron's sweep (see chat_forget_idle): unfinished chats
 * idle for a day on forms that keep nothing unfinished ("Save partial
 * responses" off) lose their messages and answers; on forms with "Don't
 * keep transcripts" they lose their messages. Either way the chat ends.
 */
export async function forgetIdleChats(admin: Client): Promise<{ cleared: number }> {
  const { data, error } = await admin.rpc("chat_forget_idle", {});
  if (error) throw error;
  return { cleared: Number(data ?? 0) };
}
