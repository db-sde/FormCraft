"use server";

import { z } from "zod";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getClientIpFromHeaders } from "@/lib/http/client-ip";
import { rateLimit, rateLimitUsedUp } from "@/domains/abuse/limit";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { canEdit } from "@/domains/workspaces";
import { createFormWithDraft } from "@/domains/forms";
import { FormSchemaError, parseFormSchema } from "@/domains/forms/schema/validate";
import { getPublicTemplateBySlug } from "@/domains/templates";
import { sendSignInCode } from "@/domains/flywheel/sign-in-code";
import { recordSignupSource, trackFlywheel } from "@/domains/flywheel/server";
import { readSource } from "@/domains/flywheel/source";
import { currentSource, rememberSource } from "@/lib/flywheel/source-cookie";
import { trackAccountEvent } from "@/lib/analytics/account-events";
import { currentAppHost } from "@/lib/white-label/current-app-host";
import { VISITOR_COOKIE, VISITOR_ID_PATTERN } from "@/domains/experiments/visitor";
import { publishAction } from "@/app/(form)/forms/[id]/actions";

/**
 * The no-account builder at /make/{template} (growth flywheel v1, part 2).
 * Nothing is stored on the server until Publish: the draft lives in the
 * visitor's browser. Publish signs them up (Google, or a code by email),
 * then saves the draft to their new account and publishes it, through
 * the same checks as any form.
 */

const SLUG = z
  .string()
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
  .max(60);

async function distinctId(): Promise<string> {
  const visitor = (await cookies()).get(VISITOR_COOKIE)?.value;
  return visitor && VISITOR_ID_PATTERN.test(visitor) ? visitor : "anonymous";
}

/** /make opened: keeps where they came from (the card's form and link)
 * and which template, for sign-up. */
export async function noteMakeOpenAction(input: {
  templateSlug: string;
  from?: string | null;
  src?: string | null;
}): Promise<void> {
  const slug = SLUG.safeParse(input.templateSlug);
  if (!slug.success) return;
  const source = readSource({
    from: input.from ?? undefined,
    src: input.src ?? undefined,
    tpl: slug.data,
  });
  await rememberSource(source);
  await trackFlywheel("make_open", await distinctId(), {
    template: slug.data,
    formId: source?.formId ?? null,
    src: source?.src ?? null,
  });
}

/** Publish pressed without an account: the sign-up step showed. */
export async function notePublishPromptAction(templateSlug: string): Promise<void> {
  const slug = SLUG.safeParse(templateSlug);
  if (!slug.success) return;
  await trackFlywheel("make_publish_prompt", await distinctId(), {
    template: slug.data,
  });
}

const Email = z.string().trim().toLowerCase().email().max(254);

export type CodeResult = { ok: true } | { ok: false; message: string };

/** "Email me a code": makes the account if there isn't one. */
export async function sendMakeCodeAction(email: string): Promise<CodeResult> {
  const parsed = Email.safeParse(email);
  if (!parsed.success) return { ok: false, message: "Enter a valid email address." };
  if ((await currentAppHost()).brand) {
    return { ok: false, message: "This isn't available here." };
  }
  const ip = await getClientIpFromHeaders();
  if (
    !(await rateLimit(`make-code:${ip}`, 6, 60 * 60 * 1000)).allowed ||
    !(await rateLimit(`make-code-email:${parsed.data}`, 3, 10 * 60 * 1000)).allowed
  ) {
    return {
      ok: false,
      message: "Too many codes asked for. Wait a few minutes, then try again.",
    };
  }
  return sendSignInCode(createAdminClient(), parsed.data);
}

export type VerifyResult =
  { ok: true; next: string | null } | { ok: false; message: string };

/** The code they typed: signs them in (a new account or their own), and
 * copies where they came from onto a new account. */
export async function verifyMakeCodeAction(
  email: string,
  code: string,
): Promise<VerifyResult> {
  const parsed = Email.safeParse(email);
  const token = code.replace(/\s/g, "");
  if (!parsed.success || !/^\d{6}$/.test(token)) {
    return { ok: false, message: "Enter the 6-digit code from the email." };
  }
  // Wrong codes are limited per address; right ones always get through.
  const budget = `make-verify:${parsed.data}`;
  if (await rateLimitUsedUp(budget, 5, 10 * 60 * 1000)) {
    return { ok: false, message: "Too many wrong codes. Ask for a new one." };
  }
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.verifyOtp({
    email: parsed.data,
    token,
    type: "email",
  });
  if (error || !data.user) {
    await rateLimit(budget, 5, 10 * 60 * 1000);
    return {
      ok: false,
      message: "That code didn't work. Check it, or ask for a new one.",
    };
  }
  const user = data.user;
  const source = await currentSource();
  await recordSignupSource(createAdminClient(), {
    userId: user.id,
    userCreatedAt: user.created_at,
    source,
  }).catch(() => {});
  if (Date.now() - Date.parse(user.created_at) < 15 * 60 * 1000) {
    void trackAccountEvent({
      event: "signup_completed",
      distinctId: user.id,
      properties: {
        method: "make_code",
        src: source?.src ?? null,
        sourceFormId: source?.formId ?? null,
        template: source?.templateSlug ?? null,
      },
    });
  }
  // An account with a second factor finishes signing in first.
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.nextLevel === "aal2" && aal.currentLevel !== "aal2") {
    return { ok: true, next: "/two-factor?next=%2Fmake%2Ffinish" };
  }
  return { ok: true, next: null };
}

export type PublishMadeResult =
  | { ok: true; formId: string }
  | { ok: false; message: string; formId?: string; code?: "duplicate" };

/**
 * Saves the browser's draft to the signed-in person's workspace as a new
 * form and publishes it. The schema is the visitor's and is checked like
 * any draft; the template only gives the form its kind.
 */
export async function publishMadeFormAction(input: {
  templateSlug: string;
  draftId: string;
  schema: unknown;
}): Promise<PublishMadeResult> {
  const slug = SLUG.safeParse(input.templateSlug);
  const draftId = z.string().uuid().safeParse(input.draftId);
  if (!slug.success || !draftId.success) {
    return { ok: false, message: "This draft can't be published. Start again." };
  }
  const { supabase, user, workspace } = await getCurrentWorkspace();
  if (!canEdit(workspace.role)) {
    return { ok: false, message: "You can't create forms in this workspace." };
  }
  let schema;
  try {
    schema = parseFormSchema(input.schema);
  } catch (error) {
    return {
      ok: false,
      message:
        error instanceof FormSchemaError
          ? "Something in this form needs fixing before it can go live."
          : "This draft can't be published. Start again.",
    };
  }
  // The same draft once: a second tab or a double tap doesn't make two.
  if (
    !(await rateLimit(`make-publish:${user.id}:${draftId.data}`, 1, 24 * 60 * 60 * 1000))
      .allowed
  ) {
    return { ok: false, code: "duplicate", message: "This form was already saved." };
  }
  const template = await getPublicTemplateBySlug(supabase, slug.data).catch(() => null);
  const title = schema.meta.title.trim() || template?.title || "Untitled form";
  const { id } = await createFormWithDraft(supabase, workspace.id, user.id, title, {
    ...schema,
    meta: { ...schema.meta, title },
  });
  await supabase
    .from("forms")
    .update({
      category:
        template?.category && /^[a-z0-9-]+$/.test(template.category)
          ? template.category
          : null,
      source_template_slug: template ? slug.data : null,
    })
    .eq("id", id)
    .eq("workspace_id", workspace.id);
  const published = await publishAction(id);
  if (!published.ok) return { ok: false, formId: id, message: published.message };
  return { ok: true, formId: id };
}
