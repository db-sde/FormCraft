import { z } from "zod";
import { NON_ANSWERABLE_TYPES } from "@/domains/forms/schema/question-types";
import type { FormSchemaV1 } from "@/domains/forms/schema";

/**
 * AI chat-agent forms (P3 spec 51): the settings under Form → Settings →
 * Form style, kept in forms.chat_agent (null: a classic form). Read with
 * readChatAgent, which fills defaults and clamps anything out of range,
 * so an old or hand-edited row never breaks a chat.
 */

export const TONES = ["friendly", "professional", "playful", "match"] as const;
export type Tone = (typeof TONES)[number];
export const TONE_LABEL: Record<Tone, string> = {
  friendly: "Friendly",
  professional: "Professional",
  playful: "Playful",
  match: "Match my form's wording",
};

export const LANGUAGE_MODES = ["form", "main"] as const;
export const LANGUAGE_LABEL: Record<(typeof LANGUAGE_MODES)[number], string> = {
  form: "The form's languages",
  main: "The main language only",
};

export const AGENT_NAME_MAX = 24;
export const ABOUT_MAX = 600;
export const AVOID_TOPICS_MAX = 10;
export const AVOID_TOPIC_LENGTH = 60;
/** Respondent messages, in characters. */
export const MESSAGE_MAX = 1000;
/** Agent replies, in characters. */
export const REPLY_MAX = 300;

export const ChatAgentSettings = z.object({
  agentName: z.string().trim().min(1).max(AGENT_NAME_MAX).default("Asha"),
  tone: z.enum(TONES).default("friendly"),
  about: z.string().trim().max(ABOUT_MAX).default(""),
  avoidTopics: z
    .array(z.string().trim().min(1).max(AVOID_TOPIC_LENGTH))
    .max(AVOID_TOPICS_MAX)
    .default([]),
  rephrase: z.boolean().default(true),
  followUps: z.number().int().min(0).max(3).default(2),
  multiFill: z.boolean().default(true),
  reviewBeforeSubmit: z.boolean().default(true),
  maxReplies: z.number().int().min(10).max(80).default(40),
  creditsPerChat: z.number().int().min(5).max(60).default(25),
  /** Credits this form's chats may use each month; null: no cap. */
  monthlyCap: z.number().int().min(1).max(1_000_000).nullable().default(null),
  language: z.enum(LANGUAGE_MODES).default("form"),
  /** "Don't keep transcripts": only the values are saved. */
  keepTranscripts: z.boolean().default(true),
});
export type ChatAgentSettings = z.infer<typeof ChatAgentSettings>;

export const DEFAULT_CHAT_AGENT: ChatAgentSettings = ChatAgentSettings.parse({});

/** The stored settings, or null for a classic form. Never throws. */
export function readChatAgent(raw: unknown): ChatAgentSettings | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const parsed = ChatAgentSettings.safeParse(raw);
  if (parsed.success) return parsed.data;
  // Keep what's valid, default the rest.
  const out: Record<string, unknown> = {};
  const shape = ChatAgentSettings.shape;
  for (const [key, field] of Object.entries(shape)) {
    const one = (field as z.ZodType).safeParse((raw as Record<string, unknown>)[key]);
    if (one.success) out[key] = one.data;
  }
  return ChatAgentSettings.parse(out);
}

/** The agent's initials tile: "Asha" → "AS", "Mr Bean" → "MB". */
export function agentInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
  return (words[0] ?? "AI").slice(0, 2).toUpperCase();
}

/** Questions a respondent answers (not screens or page breaks). */
export function answerableCount(schema: Pick<FormSchemaV1, "questions">): number {
  return schema.questions.filter((q) => !NON_ANSWERABLE_TYPES.has(q.type)).length;
}

/**
 * About how many credits one chat uses: one per agent reply. Chips and
 * cards cost nothing, but most people type, some answers need a
 * follow-up and the first and last messages are free, so a form of N
 * questions comes to about 1.4 × N (a 10-question form: about 14).
 * Never more than the per-chat cap.
 */
export function estimateCreditsPerChat(
  questions: number,
  settings: Pick<ChatAgentSettings, "creditsPerChat">,
): number {
  if (questions <= 0) return 0;
  return Math.min(settings.creditsPerChat, Math.max(1, Math.round(questions * 1.4)));
}

/** "About 14 credits per response. 2,410 credits left this month, about 170 chats." */
export function estimateLine(
  perChat: number,
  left: number | null,
  monthlyCap: number | null,
): string {
  const first = `About ${perChat.toLocaleString("en")} credit${perChat === 1 ? "" : "s"} per response.`;
  const cap = `Credits for this form each month: ${
    monthlyCap === null ? "no cap" : monthlyCap.toLocaleString("en")
  }.`;
  if (left === null) return `${first} Your plan has no monthly credit limit. ${cap}`;
  const chats = perChat > 0 ? Math.floor(left / perChat) : 0;
  return `${first} ${left.toLocaleString("en")} credits left this month, about ${chats.toLocaleString("en")} chats. ${cap}`;
}

/** Why a form can't use chat style, or null when it can. */
export function chatUnavailableReason(input: {
  allowed: boolean;
  encrypted: boolean;
  aiConfigured: boolean;
}): string | null {
  if (input.encrypted)
    return "Encrypted forms can't use chat style, because the server can't read the answers.";
  if (!input.aiConfigured) return "AI isn't set up on this server, so chat style is off.";
  if (!input.allowed) return "Chat with an AI agent is available on Pro and up.";
  return null;
}

/** The fewest workspace credits a new chat needs: the estimate for this
 * form, and never less than the smallest per-chat cap. Below it a new
 * visitor gets the classic form with no message. */
export const MIN_CREDITS_TO_START = 5;

export type ChatOffReason =
  "off" | "plan" | "ai" | "encrypted" | "workspace_credits" | "form_cap" | "no_questions";

/** Whether a new visitor gets the chat, or why not (null: they do). */
export function chatOffReason(input: {
  settings: ChatAgentSettings | null;
  allowed: boolean;
  aiConfigured: boolean;
  encrypted: boolean;
  questions: number;
  /** Workspace credits left this month; null: no limit. */
  creditsLeft: number | null;
  /** Credits this form's chats used this month. */
  formCreditsThisMonth: number;
}): ChatOffReason | null {
  if (!input.settings) return "off";
  if (input.encrypted) return "encrypted";
  if (!input.allowed) return "plan";
  if (!input.aiConfigured) return "ai";
  if (input.questions <= 0) return "no_questions";
  const needed = Math.max(
    MIN_CREDITS_TO_START,
    estimateCreditsPerChat(input.questions, input.settings),
  );
  if (input.creditsLeft !== null && input.creditsLeft < needed)
    return "workspace_credits";
  if (
    input.settings.monthlyCap !== null &&
    input.formCreditsThisMonth >= input.settings.monthlyCap
  )
    return "form_cap";
  return null;
}

export type ChatLimitReason = "replies" | "credits" | "form_cap";

/** Before an agent reply: the per-chat reply and credit limits and the
 * form's monthly credits. Null: the reply may go ahead. */
export function turnLimitReason(input: {
  settings: Pick<ChatAgentSettings, "maxReplies" | "creditsPerChat" | "monthlyCap">;
  replies: number;
  creditsUsed: number;
  /** Respondent messages so far, this one not included. */
  messages: number;
  formCreditsThisMonth: number;
}): ChatLimitReason | null {
  if (input.replies >= input.settings.maxReplies || input.messages >= MESSAGES_PER_CHAT)
    return "replies";
  if (input.creditsUsed + 1 > input.settings.creditsPerChat) return "credits";
  if (
    input.settings.monthlyCap !== null &&
    input.formCreditsThisMonth + 1 > input.settings.monthlyCap
  )
    return "form_cap";
  return null;
}

/** Respondent messages one chat may send. */
export const MESSAGES_PER_CHAT = 80;
