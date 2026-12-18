"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { recordAudit } from "@/domains/audit/record";
import { EntitlementError, requireFeature } from "@/domains/billing/entitlements";
import { ChatAgentSettings } from "@/domains/chat-forms/settings";
import {
  answerChatQuestion,
  finishTestChat,
  readChat,
  resumeChat,
  sendChatMessage,
  startTestChat,
  switchChatToClassic,
  type ChatFailure,
  type ChatResult,
  type StartedChat,
} from "@/domains/chat-forms/service";
import { MESSAGE_MAX } from "@/domains/chat-forms/settings";
import { canEdit } from "@/domains/workspaces";
import { hasPermission } from "@/domains/workspaces/permissions";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";

/**
 * Form → Settings → Form style (P3 spec 51): saving the chat agent, and
 * the live preview's test chat. Publishers only; chat style needs Pro
 * and up, and never on an encrypted form.
 */

type Result = { ok: true } | { ok: false; message: string };

async function publisher(formId: string) {
  const { supabase, workspace } = await getCurrentWorkspace();
  if (!canEdit(workspace.role)) return null;
  if (!(await hasPermission(supabase, workspace.id, "publish"))) return null;
  const { data: form } = await supabase
    .from("forms")
    .select("id")
    .eq("id", formId)
    .eq("workspace_id", workspace.id)
    .is("deleted_at", null)
    .maybeSingle();
  const { data: auth } = await supabase.auth.getUser();
  return form && auth.user ? { supabase, workspace, userId: auth.user.id } : null;
}

/** Classic (null) or the chat agent's settings. */
export async function saveChatAgentAction(
  formId: string,
  input: unknown,
): Promise<Result> {
  const ctx = await publisher(formId);
  if (!ctx) return { ok: false, message: "You don't have permission to change this." };
  let settings: ChatAgentSettings | null = null;
  if (input !== null) {
    const parsed = ChatAgentSettings.safeParse(input);
    if (!parsed.success)
      return {
        ok: false,
        message: parsed.error.issues[0]?.message ?? "Check the settings.",
      };
    settings = parsed.data;
    try {
      await requireFeature(ctx.supabase, ctx.workspace.id, "ai_chat_forms");
    } catch (error) {
      if (error instanceof EntitlementError) return { ok: false, message: error.message };
      throw error;
    }
    const { data: encrypted } = await createAdminClient().rpc("chat_form_encrypted", {
      p_form_id: formId,
    });
    if (encrypted)
      return {
        ok: false,
        message:
          "Encrypted forms can't use chat style, because the server can't read the answers.",
      };
  }
  const { data, error } = await ctx.supabase
    .from("forms")
    .update({ chat_agent: settings as unknown as Json })
    .eq("id", formId)
    .eq("workspace_id", ctx.workspace.id)
    .is("deleted_at", null)
    .select("id");
  if (error || !data?.length) return { ok: false, message: "Couldn't save that." };
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.userId,
    action: "form.chat_style_changed",
    target: { type: "form", id: formId },
    metadata: settings
      ? {
          style: "chat",
          agent: settings.agentName,
          tone: settings.tone,
          followUps: settings.followUps,
          maxReplies: settings.maxReplies,
          creditsPerChat: settings.creditsPerChat,
          monthlyCap: settings.monthlyCap,
          keepTranscripts: settings.keepTranscripts,
        }
      : { style: "classic" },
  });
  revalidatePath(`/forms/${formId}`, "layout");
  return { ok: true };
}

/** Starts a test chat with the settings as they are on screen. */
export async function startTestChatAction(
  formId: string,
  settings: unknown,
): Promise<StartedChat | ChatFailure> {
  const ctx = await publisher(formId);
  if (!ctx) return { ok: false, code: "not_found", message: "You can't test this form." };
  return startTestChat(createAdminClient(), {
    formId,
    workspaceId: ctx.workspace.id,
    userId: ctx.userId,
    settings,
  });
}

const TestAction = z.discriminatedUnion("action", [
  z.object({ action: z.literal("read") }),
  z.object({
    action: z.literal("message"),
    text: z.string().trim().min(1).max(MESSAGE_MAX),
  }),
  z.object({
    action: z.literal("answer"),
    questionId: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/),
    value: z.unknown(),
  }),
  z.object({ action: z.literal("classic") }),
  z.object({ action: z.literal("resume"), answers: z.record(z.string(), z.unknown()) }),
  z.object({ action: z.literal("finish") }),
]);

/** One step of a test chat: only its own member's, on this form. */
export async function testChatAction(
  formId: string,
  session: { sessionId: string; token: string },
  input: unknown,
): Promise<ChatResult> {
  const ctx = await publisher(formId);
  const parsed = TestAction.safeParse(input);
  const ids = z
    .object({ sessionId: z.string().uuid(), token: z.string().min(20).max(100) })
    .safeParse(session);
  if (!ctx || !parsed.success || !ids.success)
    return { ok: false, code: "invalid", message: "Invalid request." };
  const admin = createAdminClient();
  const { data: row } = await admin
    .from("chat_sessions")
    .select("id")
    .eq("id", ids.data.sessionId)
    .eq("form_id", formId)
    .eq("workspace_id", ctx.workspace.id)
    .eq("created_by", ctx.userId)
    .eq("is_test", true)
    .maybeSingle();
  if (!row) return { ok: false, code: "not_found", message: "Restart the test chat." };
  const s = ids.data;
  const body = parsed.data;
  switch (body.action) {
    case "read":
      return readChat(admin, s);
    case "message":
      return sendChatMessage(admin, { ...s, text: body.text });
    case "answer":
      return answerChatQuestion(admin, {
        ...s,
        questionId: body.questionId,
        value: body.value,
      });
    case "classic":
      return switchChatToClassic(admin, s);
    case "resume":
      return resumeChat(admin, { ...s, answers: body.answers });
    case "finish": {
      await finishTestChat(admin, s);
      return readChat(admin, s);
    }
  }
}
