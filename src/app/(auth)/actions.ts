"use server";

import { rateLimit } from "@/domains/abuse/limit";
import { trackAccountEvent } from "@/lib/analytics/account-events";

import { redirect, RedirectType } from "next/navigation";
import { isRedirectError } from "next/dist/client/components/redirect-error";
import {
  SignupInput,
  LoginInput,
  ForgotPasswordInput,
  ResetPasswordInput,
  mapAuthError,
} from "@/domains/identity";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { getClientIpFromHeaders } from "@/lib/http/client-ip";
import { safeNextPath } from "@/lib/http/safe-next-path";
import { needsSecondFactor } from "@/domains/identity/mfa";
import { emailDomain } from "@/domains/identity/sso";
import { appHostAuthEmail } from "@/lib/white-label/app-host-auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { auditSignIn } from "@/domains/audit/user";
import {
  HEARD_FROM,
  recordSignupSource,
  type HeardFrom,
} from "@/domains/flywheel/server";
import { currentSource } from "@/lib/flywheel/source-cookie";

export type ActionResult = {
  error?: string;
  /** "warn" for rate limits (amber banner), otherwise a red error. */
  errorTone?: "error" | "warn";
  fieldErrors?: Record<string, string>;
  /** Non-secret values echoed back so the form can refill them — React
   * resets uncontrolled fields after a form action, which would
   * otherwise wipe the email someone typed on every failed attempt. */
  values?: Record<string, string>;
};

const RATE_LIMITED_MESSAGE = "Too many attempts. Wait a minute, then try again.";
const SIGNUP_RATE_LIMITED_MESSAGE =
  "Too many sign-up attempts from this network. Try again in a few minutes.";

function echo(formData: FormData, keys: string[]): Record<string, string> {
  return Object.fromEntries(
    keys.map((k) => [
      k,
      typeof formData.get(k) === "string" ? String(formData.get(k)) : "",
    ]),
  );
}

/** Where to go after login. Only same-site relative paths are allowed —
 * never "//evil.com" or an absolute URL, or `?next=` becomes an open
 * redirect for phishing. */
function firstFieldErrors(issues: { path: PropertyKey[]; message: string }[]) {
  const out: Record<string, string> = {};
  for (const issue of issues) {
    const key = String(issue.path[0] ?? "form");
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

export async function signUpAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = SignupInput.safeParse({
    fullName: formData.get("fullName"),
    email: formData.get("email"),
    password: formData.get("password"),
  });
  const values = echo(formData, ["fullName", "email", "heardFrom"]);
  if (!parsed.success) {
    return { fieldErrors: firstFieldErrors(parsed.error.issues), values };
  }

  const ip = await getClientIpFromHeaders();
  // Per-IP, not per-email — an attacker enumerating emails shouldn't
  // get a fresh budget for every address they try.
  if (!(await rateLimit(`signup:${ip}`, 10, 60 * 60 * 1000)).allowed) {
    return { error: SIGNUP_RATE_LIMITED_MESSAGE, errorTone: "warn", values };
  }

  // On an agency's own sign-in address (white-label phase C): the
  // confirmation comes from the agency and links back to its address.
  const next = safeNextPath(formData.get("next"));
  try {
    const onAppHost = await appHostAuthEmail({
      kind: "signup",
      email: parsed.data.email,
      password: parsed.data.password,
      fullName: parsed.data.fullName,
      next,
    });
    if (onAppHost) redirect("/signup/check-email");
  } catch (error) {
    if (isRedirectError(error)) throw error;
    const message = error instanceof Error ? error.message : String(error);
    return { error: mapAuthError(message).message, values };
  }

  const supabase = await createServerSupabaseClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.fullName },
      emailRedirectTo: `${process.env.NEXT_PUBLIC_APP_URL}/auth/confirm?next=${encodeURIComponent(safeNextPath(formData.get("next")))}`,
    },
  });

  if (!error && data.user) {
    // Where the account came from (growth flywheel v1): a form's badge or
    // card, and what they said they heard of us through.
    const source = await currentSource();
    const heard = formData.get("heardFrom");
    await recordSignupSource(createAdminClient(), {
      userId: data.user.id,
      userCreatedAt: data.user.created_at,
      source,
      heardFrom: (HEARD_FROM as readonly unknown[]).includes(heard)
        ? (heard as HeardFrom)
        : null,
    }).catch(() => {});
    // Foundations §2: one definition of signup, sent once.
    void trackAccountEvent({
      event: "signup_completed",
      distinctId: data.user.id,
      properties: {
        method: "password",
        src: source?.src ?? null,
        sourceFormId: source?.formId ?? null,
        template: source?.templateSlug ?? null,
      },
    });
  }
  if (error) {
    const mapped = mapAuthError(error.message);
    // The message shown is deliberately generic; the host's logs get the cause.
    if (mapped.code !== "duplicate_email") {
      console.error(
        "signUp failed:",
        error.name,
        error.status,
        error.code,
        error.message,
      );
    }
    return { error: mapped.message, values };
  }

  // With email confirmation switched off, Supabase signs them in right
  // away: no inbox step, straight into the app.
  if (data.session) redirect(safeNextPath(formData.get("next")), RedirectType.replace);

  redirect("/signup/check-email");
}

export async function logInAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = LoginInput.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  const values = echo(formData, ["email", "next"]);
  if (!parsed.success) {
    return { fieldErrors: firstFieldErrors(parsed.error.issues), values };
  }

  const ip = await getClientIpFromHeaders();
  // Keyed on IP+email together: bounds credential-stuffing against one
  // account without letting a single shared IP (office NAT, a campus)
  // lock every account behind it out from a few failed guesses on
  // someone else's login.
  const rateLimitKey = `login:${ip}:${parsed.data.email.toLowerCase()}`;
  if (!(await rateLimit(rateLimitKey, 10, 10 * 60 * 1000)).allowed) {
    return { error: RATE_LIMITED_MESSAGE, errorTone: "warn", values };
  }

  const supabase = await createServerSupabaseClient();
  const { data: signedIn, error } = await supabase.auth.signInWithPassword(parsed.data);

  if (error) {
    await auditSignIn(createAdminClient(), parsed.data.email, "auth.sign_in_failed");
    const mapped = mapAuthError(error.message);
    return {
      error: mapped.message,
      errorTone: mapped.code === "rate_limited" ? "warn" : "error",
      values,
    };
  }

  // Back to the page that sent them to login (the middleware passes it
  // as ?next=), not always the dashboard — after the second factor, for
  // accounts that have one (P3.13).
  // Replacing the login page in the history, so Back from the dashboard
  // doesn't show the login form to someone signed in (QA FC24-09).
  const next = safeNextPath(formData.get("next"));
  await auditSignIn(
    createAdminClient(),
    parsed.data.email,
    "auth.signed_in",
    signedIn.user?.id,
  );
  if (await needsSecondFactor(supabase)) {
    redirect(`/two-factor?next=${encodeURIComponent(next)}`, RedirectType.replace);
  }
  redirect(next, RedirectType.replace);
}

export async function logOutAction(): Promise<void> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user?.email) {
    await auditSignIn(createAdminClient(), user.email, "auth.signed_out", user.id);
  }
  await supabase.auth.signOut();
  redirect("/login");
}

export async function requestPasswordResetAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = ForgotPasswordInput.safeParse({ email: formData.get("email") });
  if (!parsed.success) {
    return { fieldErrors: firstFieldErrors(parsed.error.issues) };
  }

  const ip = await getClientIpFromHeaders();
  if (!(await rateLimit(`forgot-password:${ip}`, 5, 60 * 60 * 1000)).allowed) {
    // Same "always redirect to check-email" behavior as success —
    // rate-limit state must not leak account-enumeration signal
    // either (see the no-op-on-purpose comment below).
    redirect("/forgot-password/check-email");
  }

  // An agency's own sign-in address: the agency's email, its address.
  if (
    await appHostAuthEmail({
      kind: "recovery",
      email: parsed.data.email,
      next: "/reset-password",
    }).catch(() => ({ sent: false }))
  ) {
    redirect("/forgot-password/check-email");
  }

  const supabase = await createServerSupabaseClient();
  // Intentionally ignore the result shape beyond errors: never reveal
  // whether an email is registered (avoid account enumeration).
  await supabase.auth.resetPasswordForEmail(parsed.data.email, {
    redirectTo: `${process.env.NEXT_PUBLIC_APP_URL}/auth/confirm?next=/reset-password`,
  });

  redirect("/forgot-password/check-email");
}

export async function resetPasswordAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = ResetPasswordInput.safeParse({
    password: formData.get("password"),
    confirmPassword: formData.get("confirmPassword"),
  });
  if (!parsed.success) {
    return { fieldErrors: firstFieldErrors(parsed.error.issues) };
  }

  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });

  if (error) {
    return { error: mapAuthError(error.message).message };
  }

  redirect("/dashboard");
}

/** Whether the reset link's sign-in landed (it's exchanged on the server
 * by /auth/confirm). The page asks the server, since the session cookie
 * isn't readable by page scripts (QA FC17-19). */
export async function recoverySessionAction(): Promise<boolean> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return Boolean(user);
}

/** The reset page's new password, set on the server. */
export async function setNewPasswordAction(
  values: ResetPasswordInput,
): Promise<{ ok: true } | { ok: false; message: string }> {
  const parsed = ResetPasswordInput.safeParse(values);
  if (!parsed.success) {
    return {
      ok: false,
      message: parsed.error.issues[0]?.message ?? "Check the password.",
    };
  }
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (!error) return { ok: true };
  const mapped = mapAuthError(error.message);
  return {
    ok: false,
    message:
      mapped.code === "weak_password"
        ? mapped.message
        : "We couldn't save your password. Nothing changed. Please try again.",
  };
}

/**
 * "Log in with SSO" (P3.12): the work email's domain picks the identity
 * provider registered with Supabase Auth, which sends the browser there.
 * Coming back lands on /auth/confirm, which signs them in and adds them
 * to their company's workspace.
 */
export async function ssoLogInAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const email = String(formData.get("email") ?? "").trim();
  const values = { email };
  const domain = emailDomain(email);
  if (!domain) return { fieldErrors: { email: "Enter your work email." }, values };

  const ip = await getClientIpFromHeaders();
  if (!(await rateLimit(`sso:${ip}`, 20, 10 * 60 * 1000)).allowed) {
    return { error: RATE_LIMITED_MESSAGE, errorTone: "warn", values };
  }

  const supabase = await createServerSupabaseClient();
  const next = safeNextPath(formData.get("next"));
  const { data, error } = await supabase.auth.signInWithSSO({
    domain,
    options: {
      redirectTo: `${process.env.NEXT_PUBLIC_APP_URL}/auth/confirm?next=${encodeURIComponent(next)}`,
    },
  });
  if (error || !data?.url) {
    return {
      error: `Single sign-on isn't set up for ${domain}. Log in with your password, or ask your workspace admin.`,
      values,
    };
  }
  redirect(data.url);
}

/**
 * "Continue with Google" (phone fixes P2-13): Supabase sends the browser
 * to Google and back to /auth/confirm, which signs them in. Only offered
 * where the provider is switched on (domains/identity/providers.ts).
 */
export async function googleSignInAction(formData: FormData): Promise<void> {
  const ip = await getClientIpFromHeaders();
  if (!(await rateLimit(`google:${ip}`, 20, 10 * 60 * 1000)).allowed) {
    redirect("/login?notice=google_failed");
  }
  const supabase = await createServerSupabaseClient();
  const next = safeNextPath(formData.get("next"));
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${process.env.NEXT_PUBLIC_APP_URL}/auth/confirm?next=${encodeURIComponent(next)}`,
    },
  });
  if (error || !data?.url) redirect("/login?notice=google_failed");
  redirect(data.url);
}

/**
 * A sign-in link by email instead of a password (phone fixes P2-13). For
 * existing accounts only, and the answer is the same whether or not the
 * address has one, so it can't be used to find out who has an account.
 */
export async function magicLinkAction(
  _prev: ActionResult,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = ForgotPasswordInput.safeParse({ email: formData.get("email") });
  if (!parsed.success) {
    return {
      fieldErrors: firstFieldErrors(parsed.error.issues),
      values: echo(formData, ["email"]),
    };
  }
  const next = safeNextPath(formData.get("next"));
  const sent = `/login/link?sent=1${next !== "/dashboard" ? `&next=${encodeURIComponent(next)}` : ""}`;
  const ip = await getClientIpFromHeaders();
  if (!(await rateLimit(`magic-link:${ip}`, 5, 60 * 60 * 1000)).allowed) redirect(sent);

  // An agency's own sign-in address: the agency's email, its address.
  if (
    await appHostAuthEmail({ kind: "magiclink", email: parsed.data.email, next }).catch(
      () => ({ sent: false }),
    )
  ) {
    redirect(sent);
  }

  const supabase = await createServerSupabaseClient();
  await supabase.auth.signInWithOtp({
    email: parsed.data.email,
    options: {
      shouldCreateUser: false,
      emailRedirectTo: `${process.env.NEXT_PUBLIC_APP_URL}/auth/confirm?next=${encodeURIComponent(next)}`,
    },
  });
  redirect(sent);
}
