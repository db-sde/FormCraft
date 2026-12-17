"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { recordAudit } from "@/domains/audit/record";
import { getWorkspacePlan } from "@/domains/billing/entitlements";
import { canEdit } from "@/domains/workspaces";
import { hasPermission } from "@/domains/workspaces/permissions";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  addCodes,
  saveRewardSettings,
  savePromoter,
  setLegalTick,
  startGame,
  stopGame,
  type AddCodesResult,
} from "@/domains/gamification/game";

/**
 * Settings → Rewards (P3 spec 58). Editors who may publish the form
 * change it (a game changes what the live form does); the server checks
 * the plan, the payment rule and, for a live game, every publish check
 * again whatever the page sent.
 */

export type RewardResult =
  { ok: true; message?: string } | { ok: false; message: string };

async function publisherOrFail(formId: string) {
  const { supabase, workspace, user } = await getCurrentWorkspace();
  if (!canEdit(workspace.role)) return null;
  const { data: form } = await supabase
    .from("forms")
    .select("id")
    .eq("id", formId)
    .eq("workspace_id", workspace.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!form) return null;
  if (!(await hasPermission(supabase, workspace.id, "publish"))) return null;
  const { entitlements } = await getWorkspacePlan(supabase, workspace.id);
  return { supabase, workspace, user, entitlements };
}

const NOT_ALLOWED = {
  ok: false,
  message: "You don't have permission to change this.",
} as const;

export async function saveRewardsAction(
  formId: string,
  input: { points: unknown; game: unknown },
): Promise<RewardResult & { prizeIds?: string[] }> {
  const ctx = await publisherOrFail(formId);
  if (!ctx) return NOT_ALLOWED;
  const result = await saveRewardSettings(
    createAdminClient(),
    {
      workspaceId: ctx.workspace.id,
      formId,
      userId: ctx.user.id,
      entitlements: ctx.entitlements,
    },
    input,
  );
  if (!result.ok) return result;
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "reward.settings_saved",
    target: { type: "form", id: formId },
  });
  // Changing chances or stock while live applies to new plays only, and
  // says who did it.
  if (result.oddsChanged) {
    const game = z
      .object({
        prizes: z.array(
          z.object({
            label: z.string(),
            chanceBp: z.number(),
            stock: z.number().nullable(),
          }),
        ),
      })
      .safeParse(input.game);
    await recordAudit({
      workspaceId: ctx.workspace.id,
      actorId: ctx.user.id,
      action: "reward.odds_changed",
      target: { type: "form", id: formId },
      metadata: game.success
        ? {
            odds: game.data.prizes
              .map(
                (p) =>
                  `${p.label.slice(0, 40)}: ${p.chanceBp / 100}%${p.stock === null ? "" : ` (stock ${p.stock})`}`,
              )
              .join("; ")
              .slice(0, 900),
          }
        : undefined,
    });
  }
  revalidatePath(`/forms/${formId}/settings`);
  return { ok: true, prizeIds: result.prizeIds };
}

export async function startGameAction(formId: string): Promise<RewardResult> {
  const ctx = await publisherOrFail(formId);
  if (!ctx) return NOT_ALLOWED;
  const result = await startGame(createAdminClient(), formId, ctx.entitlements);
  if (!result.ok) return result;
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "reward.game_started",
    target: { type: "form", id: formId },
  });
  revalidatePath(`/forms/${formId}/settings`);
  return { ok: true };
}

export async function stopGameAction(formId: string): Promise<RewardResult> {
  const ctx = await publisherOrFail(formId);
  if (!ctx) return NOT_ALLOWED;
  await stopGame(createAdminClient(), formId);
  await recordAudit({
    workspaceId: ctx.workspace.id,
    actorId: ctx.user.id,
    action: "reward.game_stopped",
    target: { type: "form", id: formId },
  });
  revalidatePath(`/forms/${formId}/settings`);
  return { ok: true };
}

/** The prize promotion check: owners and admins only. */
export async function setLegalTickAction(
  formId: string,
  ticked: boolean,
): Promise<RewardResult> {
  const ctx = await publisherOrFail(formId);
  if (!ctx) return NOT_ALLOWED;
  const { data: profile } = await ctx.supabase
    .from("profiles")
    .select("full_name, email")
    .eq("id", ctx.user.id)
    .maybeSingle();
  const result = await setLegalTick(
    createAdminClient(),
    {
      workspaceId: ctx.workspace.id,
      formId,
      userId: ctx.user.id,
      name: profile?.full_name || profile?.email || ctx.user.email || "A member",
    },
    ctx.workspace.role,
    ticked,
  );
  if (!result.ok) return result;
  if (ticked) {
    await recordAudit({
      workspaceId: ctx.workspace.id,
      actorId: ctx.user.id,
      action: "reward.legal_ticked",
      target: { type: "form", id: formId },
    });
  }
  revalidatePath(`/forms/${formId}/settings`);
  return { ok: true };
}

export async function savePromoterAction(
  formId: string,
  input: { name: string; address: string },
): Promise<RewardResult> {
  const ctx = await publisherOrFail(formId);
  if (!ctx) return NOT_ALLOWED;
  const parsed = z
    .object({ name: z.string().max(500), address: z.string().max(1000) })
    .safeParse(input);
  if (!parsed.success) return { ok: false, message: "Check the name and address." };
  const result = await savePromoter(
    createAdminClient(),
    { workspaceId: ctx.workspace.id, formId },
    parsed.data,
  );
  if (!result.ok) return result;
  revalidatePath(`/forms/${formId}/settings`);
  return { ok: true };
}

/** Codes pasted or from a CSV (read in the browser), up to 10,000 per
 * prize. */
export async function addCodesAction(
  formId: string,
  prizeId: string,
  text: string,
): Promise<AddCodesResult> {
  const ctx = await publisherOrFail(formId);
  if (!ctx) return NOT_ALLOWED;
  if (!z.string().uuid().safeParse(prizeId).success || text.length > 600_000) {
    return { ok: false, message: "That's too much at once: up to 10,000 codes." };
  }
  const result = await addCodes(createAdminClient(), formId, prizeId, text);
  if (result.ok) {
    await recordAudit({
      workspaceId: ctx.workspace.id,
      actorId: ctx.user.id,
      action: "reward.codes_added",
      target: { type: "form", id: formId },
      metadata: { prize: prizeId, added: result.added, duplicates: result.duplicates },
    });
    revalidatePath(`/forms/${formId}/settings`);
  }
  return result;
}
