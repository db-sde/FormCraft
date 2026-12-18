import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { readState } from "./engine";
import { readChatAgent } from "./settings";

/**
 * AI chat-agent forms (P3 spec 51): what owners see of a chat, read with
 * the member's own client (RLS: members who may see the response).
 */

type Client = SupabaseClient<Database>;

export type TranscriptMessage = {
  seq: number;
  role: "agent" | "respondent";
  body: string;
};

export type Transcript = {
  agentName: string;
  creditsUsed: number;
  replies: number;
  switchedToClassic: boolean;
  messages: TranscriptMessage[];
  /** For each question the chat filled: the message it came from (0: a
   * tapped chip or card before message numbers were kept). */
  sources: Record<string, number>;
};

/** A response's chat, read with the member's own client (RLS: members
 * who may see the response). Null: the response wasn't a chat. */
export async function loadTranscript(
  supabase: Client,
  responseId: string,
): Promise<Transcript | null> {
  const { data: session } = await supabase
    .from("chat_sessions")
    .select(
      "id, state, credits_used, replies, switched_to_classic, forms!inner(chat_agent)",
    )
    .eq("response_id", responseId)
    .eq("is_test", false)
    .maybeSingle();
  if (!session) return null;
  const { data: rows } = await supabase
    .from("chat_messages")
    .select("seq, role, body")
    .eq("session_id", session.id)
    .order("seq");
  const settings = readChatAgent(
    (session.forms as { chat_agent: Json | null }).chat_agent,
  );
  return {
    agentName: settings?.agentName ?? "Agent",
    creditsUsed: session.credits_used,
    replies: session.replies,
    switchedToClassic: session.switched_to_classic,
    messages: (rows ?? []).map((m) => ({
      seq: m.seq,
      role: m.role as TranscriptMessage["role"],
      body: m.body,
    })),
    sources: readState(session.state).sources,
  };
}

export type ChatColumns = {
  form_style: "chat" | "classic";
  chat_credits: number;
  chat_switched_to_classic: boolean;
};

/** The columns of a response that didn't begin as a chat, on a form
 * that has the chat columns. */
export const CLASSIC_COLUMNS: ChatColumns = {
  form_style: "classic",
  chat_credits: 0,
  chat_switched_to_classic: false,
};

/**
 * Whether a form's exports and webhooks carry the chat columns: it is set
 * to chat style, or any of its responses began as a chat. Then every
 * response has them (a classic one: "classic", 0, false), so the columns
 * don't come and go with a filter or a date range.
 */
export async function formUsesChat(supabase: Client, formId: string): Promise<boolean> {
  const [{ data: form, error }, { data: sessions, error: sessionsError }] =
    await Promise.all([
      supabase.from("forms").select("chat_agent").eq("id", formId).maybeSingle(),
      supabase
        .from("chat_sessions")
        .select("id")
        .eq("form_id", formId)
        .eq("is_test", false)
        .not("response_id", "is", null)
        .limit(1),
    ]);
  if (error) throw error;
  if (sessionsError) throw sessionsError;
  return form?.chat_agent != null || (sessions ?? []).length > 0;
}

/** form_style, chat_credits and chat_switched_to_classic for each
 * response that began as a chat (exports, webhooks, the list's tag). */
export async function chatColumnsFor(
  supabase: Client,
  responseIds: string[],
): Promise<Map<string, ChatColumns>> {
  const out = new Map<string, ChatColumns>();
  for (let i = 0; i < responseIds.length; i += 200) {
    const ids = responseIds.slice(i, i + 200);
    const { data, error } = await supabase
      .from("chat_sessions")
      .select("response_id, credits_used, switched_to_classic")
      .in("response_id", ids)
      .eq("is_test", false);
    if (error) throw error;
    for (const row of data ?? []) {
      if (!row.response_id) continue;
      out.set(row.response_id, {
        form_style: "chat",
        chat_credits: row.credits_used,
        chat_switched_to_classic: row.switched_to_classic,
      });
    }
  }
  return out;
}
