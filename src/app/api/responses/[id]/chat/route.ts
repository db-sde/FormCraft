import { z } from "zod";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { hitRateLimit } from "@/domains/abuse";
import {
  answerChatQuestion,
  readChat,
  resumeChat,
  sendChatMessage,
  startChat,
  switchChatToClassic,
  type ChatFailure,
  type ChatResult,
  type StartedChat,
} from "@/domains/chat-forms/service";
import { MESSAGE_MAX } from "@/domains/chat-forms/settings";
import { createAdminClient } from "@/lib/supabase/admin";
import { apiError, getClientIp, readJsonBody, writeDenied } from "../../shared";

/**
 * AI chat-agent forms (P3 spec 51): one respondent's chat. The response
 * id and its write secret (cookie) say whose response it is; the chat's
 * own token (from "start") says which chat. The server decides every
 * step: the browser only sends what the respondent typed or tapped.
 */
const Session = { sessionId: z.string().uuid(), token: z.string().min(20).max(100) };
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("start") }),
  z.object({ action: z.literal("read"), ...Session }),
  z.object({
    action: z.literal("message"),
    ...Session,
    text: z.string().trim().min(1).max(MESSAGE_MAX),
  }),
  z.object({
    action: z.literal("answer"),
    ...Session,
    questionId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
    value: z.unknown(),
  }),
  z.object({ action: z.literal("classic"), ...Session }),
  z.object({
    action: z.literal("resume"),
    ...Session,
    answers: z.record(z.string(), z.unknown()),
  }),
]);

const STATUS: Record<ChatFailure["code"], number> = {
  not_found: 404,
  busy: 409,
  closed: 409,
  classic: 409,
  exists: 409,
  invalid: 400,
  not_now: 409,
  unavailable: 409,
};

function reply(result: ChatResult | StartedChat | ChatFailure) {
  if (!result.ok) {
    return NextResponse.json(
      { error: { code: result.code, message: result.message } },
      { status: STATUS[result.code] },
    );
  }
  return NextResponse.json(result);
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const parsed = Body.safeParse(await readJsonBody(request, 300_000));
  if (!z.string().uuid().safeParse(id).success || !parsed.success)
    return apiError("invalid_body", "Invalid request.", 400);
  const body = parsed.data;
  const admin = createAdminClient();
  const ip = getClientIp(request);
  // Only the browser that started the response may chat on it.
  const denied = await writeDenied(request, admin, id);
  if (denied) return denied;

  switch (body.action) {
    case "start": {
      const { data: response } = await admin
        .from("responses")
        .select("form_id")
        .eq("id", id)
        .maybeSingle();
      if (!response) return apiError("not_found", "Response not found.", 404);
      // 20 new chats per address per form an hour.
      const limit = await hitRateLimit(
        admin,
        `chat-start:${ip}:${response.form_id}`,
        20,
        3_600_000,
      );
      if (!limit.allowed)
        return apiError("unavailable", "Chat isn't available right now.", 409);
      return reply(await startChat(admin, { responseId: id }));
    }
    case "read":
      return reply(await readChat(admin, body));
    case "message": {
      // One message a second per chat (the browser waits for each reply
      // anyway); 80 a chat is checked with the chat's own count.
      const limit = await hitRateLimit(admin, `chat-msg:${body.sessionId}`, 1, 1000);
      if (!limit.allowed)
        return apiError("busy", "One moment, the agent is still replying.", 409);
      return reply(await sendChatMessage(admin, body));
    }
    case "answer":
      return reply(await answerChatQuestion(admin, body));
    case "classic":
      return reply(await switchChatToClassic(admin, body));
    case "resume":
      return reply(await resumeChat(admin, body));
  }
}
