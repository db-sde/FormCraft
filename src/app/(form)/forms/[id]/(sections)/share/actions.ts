"use server";

import { revalidatePath } from "next/cache";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { canEdit } from "@/domains/workspaces";
import { parseEmbedOrigins } from "@/domains/forms/embed-origins";
import {
  ExitConfig,
  EXIT_INTENT_LOCKED,
  newRuleError,
  readExitConfig,
} from "@/domains/forms/exit-intent";
import { planBlocks } from "@/domains/billing/entitlements";
import { createExtraTimeLink, revokeExtraTimeLink } from "@/domains/quiz/links";
import { EXTRA_LINKS_LOCKED } from "@/domains/quiz/timer";
import { createApiKeyAction } from "@/app/(dashboard)/settings/api-key-actions";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { recordAudit } from "@/domains/audit/record";
import {
  builderDraftLink,
  createTestLink,
  revokeTestLink,
  TEST_EXPIRY,
  TestLinkSettings,
} from "@/domains/testing/links";

type Result = { ok: true; origins: string[] | null } | { ok: false; message: string };

/** Exit-intent settings (P3 spec 52), saved on the form: the embed
 * script reads them, so sites need no new code. Starter and up. */
export async function saveExitIntentAction(
  formId: string,
  input: unknown,
): Promise<{ ok: true; config: ExitConfig } | { ok: false; message: string }> {
  if (!z.string().uuid().safeParse(formId).success)
    return { ok: false, message: "Form not found." };
  const parsed = ExitConfig.safeParse(input);
  if (!parsed.success)
    return { ok: false, message: "Check the settings: one of them isn't allowed." };
  const config: ExitConfig = {
    ...parsed.data,
    include: [...new Set(parsed.data.include)],
    exclude: [...new Set(parsed.data.exclude)],
  };
  const { supabase, workspace } = await getCurrentWorkspace();
  if (!canEdit(workspace.role))
    return { ok: false, message: "You have view-only access." };
  if (await planBlocks(supabase, workspace.id, "exit_intent"))
    return { ok: false, message: EXIT_INTENT_LOCKED };
  const { data: form } = await supabase
    .from("forms")
    .select("embed_config")
    .eq("id", formId)
    .eq("workspace_id", workspace.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!form) return { ok: false, message: "Form not found." };
  const current =
    form.embed_config &&
    typeof form.embed_config === "object" &&
    !Array.isArray(form.embed_config)
      ? form.embed_config
      : {};
  // A new rule written like a regular expression is refused; one saved
  // before that check keeps working (round-two retest).
  const saved = readExitConfig(current);
  const before = new Set([...saved.include, ...saved.exclude]);
  for (const rule of [...config.include, ...config.exclude]) {
    if (before.has(rule)) continue;
    const problem = newRuleError(rule);
    if (problem) return { ok: false, message: `${rule}: ${problem}` };
  }
  const { data, error } = await supabase
    .from("forms")
    .update({ embed_config: { ...current, exit: config } })
    .eq("id", formId)
    .eq("workspace_id", workspace.id)
    .is("deleted_at", null)
    .select("id");
  if (error || !data?.length)
    return { ok: false, message: "Couldn't save. Please try again." };
  revalidatePath(`/forms/${formId}/share`);
  return { ok: true, config };
}

/** Which sites may embed this form (hardening, 2026-11-03). Null: any. */
export async function saveEmbedOriginsAction(
  formId: string,
  input: string | null,
): Promise<Result> {
  const parsed =
    input === null ? { ok: true as const, origins: null } : parseEmbedOrigins(input);
  if (!parsed.ok) return parsed;
  const { supabase, workspace } = await getCurrentWorkspace();
  if (parsed.origins !== null) {
    const blocked = await planBlocks(supabase, workspace.id, "embed_controls");
    if (blocked) return { ok: false, message: blocked };
  }
  if (!canEdit(workspace.role))
    return { ok: false, message: "You have view-only access." };
  const { data, error } = await supabase
    .from("forms")
    .update({ embed_origins: parsed.origins })
    .eq("id", formId)
    .eq("workspace_id", workspace.id)
    .is("deleted_at", null)
    .select("id");
  if (error || !data?.length)
    return { ok: false, message: "Couldn't save. Please try again." };
  revalidatePath(`/forms/${formId}/share`);
  return { ok: true, origins: parsed.origins };
}

/** A key for the WordPress plugin (P1 spec 6): read forms only, named
 * "WordPress – {site}", shown once. Owners and admins, as every key. */
export async function makeWordPressKeyAction(
  site: string,
): Promise<{ ok: true; key: string; name: string } | { ok: false; message: string }> {
  const host = siteHost(site);
  const name = host ? `WordPress – ${host}` : "WordPress";
  const result = await createApiKeyAction(name, ["forms:read"]);
  if (!result.ok) return result;
  if (!result.key)
    return { ok: false, message: "Couldn't create the key. Please try again." };
  return { ok: true, key: result.key, name };
}

/** "https://www.kiranrealty.com/blog" → "kiranrealty.com"; junk → "". */
function siteHost(input: string): string {
  const raw = input.trim().slice(0, 200);
  if (!raw) return "";
  try {
    const host = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`).hostname;
    return /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(host)
      ? host.replace(/^www\./, "").toLowerCase()
      : "";
  } catch {
    return "";
  }
}

const NewTestLinkInput = z.object({
  name: z.string().trim().min(1).max(60),
  target: z.enum(["live", "draft"]),
  expiry: z.enum(TEST_EXPIRY),
  settings: TestLinkSettings,
});

type TestLinkResult =
  { ok: true; token: string; id?: string } | { ok: false; message: string };

/** The form, read through the member's own session, and whether it's
 * ever been published. Owners and editors only (P3 spec 55). */
async function editableForm(formId: string) {
  const { supabase, user, workspace } = await getCurrentWorkspace();
  if (!z.string().uuid().safeParse(formId).success) return null;
  if (!canEdit(workspace.role) || workspace.status === "suspended") return null;
  const { data: form } = await supabase
    .from("forms")
    .select("id, form_versions(status)")
    .eq("id", formId)
    .eq("workspace_id", workspace.id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!form) return null;
  const published = (form.form_versions as { status: string }[]).some(
    (v) => v.status === "published",
  );
  return { user, workspace, published };
}

/** A new test link (P3 spec 55). Its token is shown this once. */
export async function createTestLinkAction(
  formId: string,
  input: unknown,
): Promise<TestLinkResult> {
  const parsed = NewTestLinkInput.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Check the link's settings." };
  const form = await editableForm(formId);
  if (!form)
    return { ok: false, message: "Only owners and editors can make test links." };
  if (parsed.data.target === "live" && !form.published)
    return {
      ok: false,
      message: "This form isn't published yet, so only the draft can be tested.",
    };
  const made = await createTestLink(createAdminClient(), {
    workspaceId: form.workspace.id,
    formId,
    name: parsed.data.name,
    target: parsed.data.target,
    expiry: parsed.data.expiry,
    settings: parsed.data.settings,
    createdBy: form.user.id,
  });
  if (!made.ok) return made;
  await recordAudit({
    workspaceId: form.workspace.id,
    actorId: form.user.id,
    action: "form.test_link_created",
    target: { type: "form", id: formId },
    metadata: { linkId: made.id, target: parsed.data.target, expiry: parsed.data.expiry },
    outcome: "succeeded",
  });
  revalidatePath(`/forms/${formId}/share`);
  return { ok: true, token: made.token, id: made.id };
}

export async function revokeTestLinkAction(
  formId: string,
  linkId: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const form = await editableForm(formId);
  if (!form || !z.string().uuid().safeParse(linkId).success)
    return { ok: false, message: "Only owners and editors can revoke test links." };
  if (!(await revokeTestLink(createAdminClient(), form.workspace.id, linkId)))
    return { ok: false, message: "That link is already revoked." };
  await recordAudit({
    workspaceId: form.workspace.id,
    actorId: form.user.id,
    action: "form.test_link_revoked",
    target: { type: "form", id: formId },
    metadata: { linkId },
    outcome: "succeeded",
  });
  revalidatePath(`/forms/${formId}/share`);
  return { ok: true };
}

/** A new extra-time link (P3 spec 49, Pro): for one person, one
 * attempt. Its token is shown this once. */
export async function createExtraTimeLinkAction(
  formId: string,
  input: unknown,
): Promise<TestLinkResult> {
  const parsed = z
    .object({
      label: z.string().trim().min(1).max(80),
      factor: z.union([z.literal(1.25), z.literal(1.5), z.literal(2)]),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, message: "Add the person's name." };
  const form = await editableForm(formId);
  if (!form)
    return { ok: false, message: "Only owners and editors can make extra-time links." };
  const admin = createAdminClient();
  if (await planBlocks(admin, form.workspace.id, "quiz_extra_time_links"))
    return { ok: false, message: EXTRA_LINKS_LOCKED };
  const made = await createExtraTimeLink(admin, {
    workspaceId: form.workspace.id,
    formId,
    label: parsed.data.label,
    factor: parsed.data.factor,
    createdBy: form.user.id,
  });
  if (!made.ok) return made;
  await recordAudit({
    workspaceId: form.workspace.id,
    actorId: form.user.id,
    action: "form.extra_time_link_created",
    target: { type: "form", id: formId },
    metadata: { linkId: made.id, factor: parsed.data.factor },
    outcome: "succeeded",
  });
  revalidatePath(`/forms/${formId}/share`);
  return { ok: true, token: made.token, id: made.id };
}

export async function revokeExtraTimeLinkAction(
  formId: string,
  linkId: string,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const form = await editableForm(formId);
  if (!form || !z.string().uuid().safeParse(linkId).success)
    return { ok: false, message: "Only owners and editors can revoke extra-time links." };
  if (
    !(await revokeExtraTimeLink(createAdminClient(), form.workspace.id, formId, linkId))
  )
    return { ok: false, message: "That link is already revoked." };
  await recordAudit({
    workspaceId: form.workspace.id,
    actorId: form.user.id,
    action: "form.extra_time_link_revoked",
    target: { type: "form", id: formId },
    metadata: { linkId },
    outcome: "succeeded",
  });
  revalidatePath(`/forms/${formId}/share`);
  return { ok: true };
}

/** "Test the draft" in the builder: a 24-hour draft link. */
export async function testDraftAction(formId: string): Promise<TestLinkResult> {
  const form = await editableForm(formId);
  if (!form) return { ok: false, message: "Only owners and editors can test the draft." };
  const made = await builderDraftLink(createAdminClient(), {
    workspaceId: form.workspace.id,
    formId,
    userId: form.user.id,
  });
  if (made.ok) revalidatePath(`/forms/${formId}/share`);
  return made;
}
