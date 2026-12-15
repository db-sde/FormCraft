"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { Json } from "@/lib/supabase/database.types";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { canEdit } from "@/domains/workspaces";
import { hasPermission } from "@/domains/workspaces/permissions";
import { EntitlementError, requireFeature } from "@/domains/billing";
import { recordAudit } from "@/domains/audit/record";
import { trackEvent } from "@/lib/analytics/track";
import { encryptJson } from "@/lib/crypto/encryption";
import { parseFormSchema } from "@/domains/forms/schema";
import { Condition } from "@/domains/forms/schema/logic-model";
import { chatUrlContext, createWebhookEndpoint } from "@/domains/webhooks/queries";
import {
  alertable,
  CHAT_LABEL,
  chatUrlProblem,
  maskChatUrl,
  MAX_ALERT_QUESTIONS,
  MAX_ALERTS_PER_FORM,
  QuietHours,
  type ChatKind,
} from "@/domains/webhooks/chat-alerts";

/**
 * Teams and Discord alerts (P2 spec 3): add, change and remove them. The
 * owner's link is checked (Teams Workflows or a Discord channel webhook),
 * encrypted for this form, and shown only by its last 6 characters.
 * Every plan has them, like Slack. Turning on and off, testing and
 * removing use the webhook actions every endpoint shares.
 */

type Result = { ok: true } | { ok: false; message: string };

const Input = z.object({
  kind: z.enum(["teams", "discord"]),
  /** Required when adding; empty keeps the saved link. */
  url: z.string().max(2000).default(""),
  name: z.string().trim().max(80).default(""),
  questionIds: z
    .array(z.string().regex(/^[A-Za-z0-9_-]{1,64}$/))
    .max(MAX_ALERT_QUESTIONS)
    .default([]),
  includeLink: z.boolean().default(true),
  condition: Condition.nullable().default(null),
  quietHours: QuietHours.nullable().default(null),
});
export type ChatAlertInput = z.input<typeof Input>;

async function access(formId: string) {
  const { supabase, workspace, user } = await getCurrentWorkspace();
  if (!canEdit(workspace.role)) return { error: "You have view-only access." } as const;
  if (!(await hasPermission(supabase, workspace.id, "manage_integrations")))
    return { error: "You don't have permission to manage integrations." } as const;
  const { data: form } = await supabase
    .from("forms")
    .select("id")
    .eq("id", formId)
    .eq("workspace_id", workspace.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!form) return { error: "Form not found." } as const;
  try {
    // Chat alerts are on every plan, with Slack.
    await requireFeature(supabase, workspace.id, "slack");
  } catch (error) {
    if (error instanceof EntitlementError) return { error: error.message } as const;
    throw error;
  }
  return { supabase, workspace, user } as const;
}

export async function saveChatAlertAction(
  formId: string,
  endpointId: string | null,
  input: ChatAlertInput,
): Promise<Result> {
  const parsed = Input.safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      message:
        parsed.error.issues[0]?.path[0] === "quietHours"
          ? "Quiet hours need a start and an end time."
          : `Choose up to ${MAX_ALERT_QUESTIONS} answers.`,
    };
  const ctx = await access(formId);
  if ("error" in ctx) return { ok: false, message: ctx.error ?? "Not allowed." };
  const data = parsed.data;
  const url = data.url.trim();
  if (!endpointId || url) {
    const problem = chatUrlProblem(data.kind, url);
    if (problem) return { ok: false, message: problem };
  }

  // Only answers that may leave Haikuform (no files, signatures, payments).
  const { data: draft } = await ctx.supabase
    .from("form_versions")
    .select("schema")
    .eq("form_id", formId)
    .eq("status", "draft")
    .maybeSingle();
  const questions = draft ? parseFormSchema(draft.schema).questions : [];
  if (
    data.questionIds.some((id) => {
      const q = questions.find((x) => x.id === id);
      return !q || !alertable(q);
    })
  )
    return { ok: false, message: "Some of those answers can't be sent to a chat." };

  const config = {
    events: ["response.completed"],
    name: data.name,
    questionIds: data.questionIds,
    includeLink: data.includeLink,
    condition: data.condition,
    quietHours: data.quietHours,
  } as unknown as Json;
  const secret = url
    ? {
        url: maskChatUrl(url),
        secret_url: encryptJson(url, chatUrlContext(formId)) as unknown as Json,
      }
    : {};

  if (!endpointId) {
    const { count } = await ctx.supabase
      .from("webhook_endpoints")
      .select("id", { count: "exact", head: true })
      .eq("form_id", formId)
      .in("kind", ["teams", "discord"]);
    if ((count ?? 0) >= MAX_ALERTS_PER_FORM)
      return {
        ok: false,
        message: `A form can alert up to ${MAX_ALERTS_PER_FORM} Teams or Discord channels.`,
      };
    try {
      await createWebhookEndpoint(ctx.supabase, formId, secret.url!, {
        kind: data.kind,
        config,
        secretUrl: secret.secret_url,
      });
    } catch {
      return { ok: false, message: `Couldn't add ${CHAT_LABEL[data.kind]}. Try again.` };
    }
    trackEvent({
      formId,
      eventType: "integration_connected",
      metadata: { provider: data.kind },
    });
    await recordAudit({
      workspaceId: ctx.workspace.id,
      actorId: ctx.user.id,
      action: "integration.connected",
      target: { type: "form", id: formId },
      metadata: { provider: data.kind },
    });
  } else {
    const { data: updated, error } = await ctx.supabase
      .from("webhook_endpoints")
      .update({ config, ...secret, updated_at: new Date().toISOString() })
      .eq("id", endpointId)
      .eq("form_id", formId)
      .eq("kind", data.kind satisfies ChatKind)
      .select("id");
    if (error || !updated?.length) return { ok: false, message: "Couldn't save that." };
  }
  revalidatePath(`/forms/${formId}/integrations`);
  return { ok: true };
}
