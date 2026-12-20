"use server";

import { createHash } from "node:crypto";
import { z } from "zod";
import { cookies } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getClientIpFromHeaders } from "@/lib/http/client-ip";
import { rateLimit, rateLimitUsedUp } from "@/domains/abuse/limit";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import { needsSecondFactor } from "@/lib/auth/second-factor";
import { canEdit } from "@/domains/workspaces";
import { createFormWithDraft } from "@/domains/forms";
import { FormSchemaError, parseFormSchema } from "@/domains/forms/schema/validate";
import { getPublicTemplateBySlug } from "@/domains/templates";
import {
  EMAIL_CODE,
  EMAIL_CODE_TTL_MS,
  sendSignInCode,
} from "@/domains/flywheel/sign-in-code";
import {
  HEARD_FROM,
  recordSignupSource,
  trackFlywheel,
  type HeardFrom,
} from "@/domains/flywheel/server";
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

/** Which code is current in this browser: the address's hash and when it
 * was sent. Each code gets its own 10 minutes and its own 5 tries (bug
 * list HF-02), so asking for a new one after a lock-out works at once. */
const CODE_COOKIE = "hf_make_code";

const TOO_MANY_TRIES = "Too many tries. Ask for a new code.";

function addressTag(email: string): string {
  return createHash("sha256").update(email).digest("hex").slice(0, 16);
}

/** "Email me a code": makes the account if there isn't one. */
export async function sendMakeCodeAction(email: string): Promise<CodeResult> {
  const parsed = Email.safeParse(email);
  if (!parsed.success) return { ok: false, message: "Enter a valid email address." };
  if ((await currentAppHost()).brand) {
    return { ok: false, message: "This isn't available here." };
  }
  const ip = await getClientIpFromHeaders();
  // Per address, and a looser one per network (an office shares one).
  if (!(await rateLimit(`make-code-email:${parsed.data}`, 3, 10 * 60 * 1000)).allowed) {
    return { ok: false, message: "Too many codes. Try again in 10 minutes." };
  }
  if (!(await rateLimit(`make-code:${ip}`, 20, 60 * 60 * 1000)).allowed) {
    return {
      ok: false,
      message: "Too many codes from this network. Try again in an hour.",
    };
  }
  const result = await sendSignInCode(createAdminClient(), parsed.data);
  if (result.ok) {
    (await cookies()).set(CODE_COOKIE, `${addressTag(parsed.data)}.${Date.now()}`, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: Math.ceil(EMAIL_CODE_TTL_MS / 1000),
    });
  }
  return result;
}

export type VerifyResult =
  { ok: true; next: string | null } | { ok: false; message: string };

/** The code they typed: signs them in (a new account or their own), and
 * copies where they came from onto a new account. */
export async function verifyMakeCodeAction(
  email: string,
  code: string,
  heardFrom: string | null = null,
): Promise<VerifyResult> {
  const parsed = Email.safeParse(email);
  const token = code.replace(/\s/g, "");
  if (!parsed.success || !EMAIL_CODE.test(token)) {
    return { ok: false, message: "Enter the code from the email." };
  }
  const jar = await cookies();
  const [tag, sentAt] = (jar.get(CODE_COOKIE)?.value ?? "").split(".");
  if (tag !== addressTag(parsed.data) || !sentAt) {
    return { ok: false, message: "Ask for a new code: that one isn't for this address." };
  }
  if (Date.now() - Number(sentAt) > EMAIL_CODE_TTL_MS) {
    return { ok: false, message: "That code has expired. Ask for a new one." };
  }
  // Five wrong tries per code; right ones always get through.
  const budget = `make-verify:${parsed.data}:${sentAt}`;
  if (await rateLimitUsedUp(budget, 5, EMAIL_CODE_TTL_MS)) {
    return { ok: false, message: TOO_MANY_TRIES };
  }
  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.verifyOtp({
    email: parsed.data,
    token,
    type: "email",
  });
  if (error || !data.user) {
    await rateLimit(budget, 5, EMAIL_CODE_TTL_MS);
    // The fifth wrong one says so, not only the sixth (retest HF-02:
    // five wrong codes never showed the lock).
    if (await rateLimitUsedUp(budget, 5, EMAIL_CODE_TTL_MS)) {
      return { ok: false, message: TOO_MANY_TRIES };
    }
    return {
      ok: false,
      message: "That code didn't work. Check it, or ask for a new one.",
    };
  }
  jar.delete(CODE_COOKIE);
  const user = data.user;
  const source = await currentSource();
  await recordSignupSource(createAdminClient(), {
    userId: user.id,
    userCreatedAt: user.created_at,
    source,
    // Asked in the sign-up box, as on /signup (bug list HF-04).
    heardFrom: (HEARD_FROM as readonly unknown[]).includes(heardFrom)
      ? (heardFrom as HeardFrom)
      : null,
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
  if (await needsSecondFactor(supabase)) {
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
