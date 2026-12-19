"use server";

import * as Sentry from "@sentry/nextjs";
import { createHash, randomBytes } from "node:crypto";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { rateLimit, rateLimitUsedUp } from "@/domains/abuse/limit";
import { getClientIpFromHeaders } from "@/lib/http/client-ip";
import { adminSurfaceEnabled } from "@/lib/admin/surface";
import { toCsv } from "@/lib/admin/csv";
import { sentence, type AuditEntry } from "@/lib/admin/events";
import { adminCall, type AdminResult } from "@/lib/admin/staff";
import { isActiveStaffEmail, logStaffAuth } from "@/lib/admin/auth-log";
import {
  ENTITLEMENTS,
  changedKeys,
  LIMIT_MAX,
  overridesFor,
  type Values,
} from "@/lib/admin/entitlements";

/**
 * Super Admin portal actions. Each one is a thin call: the database
 * function behind it decides who may do what (private.check_staff), so
 * nothing here is the security boundary — it only shapes the messages.
 */

export type FormState = { error?: string; ok?: string };

const NOT_HERE = "Not available.";
const TOO_MANY = "Too many attempts. Wait a few minutes and try again.";
/** The password budget is 8 an hour per address (QA RT-01 note: say how long). */
const PASSWORD_LOCKED =
  "Too many attempts for this account. Wait up to an hour, then try again.";

const SignIn = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(200),
});

/** Step one: email and password (staff-only accounts). */
export async function staffSignInAction(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  if (!adminSurfaceEnabled()) return { error: NOT_HERE };
  const parsed = SignIn.safeParse({
    email: form.get("email"),
    password: form.get("password"),
  });
  // One message for every failure: nothing says whether an account exists.
  const wrong = { error: "That email and password don't match a staff account." };
  if (!parsed.success) return wrong;
  const email = parsed.data.email;
  const ip = await getClientIpFromHeaders();
  if (
    !(await rateLimit(`admin-login:${ip}`, 20, 60 * 60 * 1000)).allowed ||
    !(await rateLimit(`admin-login:${email}`, 8, 60 * 60 * 1000)).allowed
  ) {
    // A lock-out is recorded once an hour per address and IP, so a flood
    // can't fill the audit trail.
    if (
      (await rateLimit(`admin-login-lock-log:${email}:${ip}`, 1, 60 * 60 * 1000)).allowed
    )
      await logStaffAuth("staff.locked_out", "denied", email, {
        step: "password",
        why: "too_many",
      });
    return { error: PASSWORD_LOCKED };
  }
  const supabase = await createServerSupabaseClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    await logStaffAuth("staff.sign_in", "failed", email, { step: "password" });
    return wrong;
  }
  // Only active staff get past the password (QA AR1-03): a customer or a
  // disabled staff account is signed out again and told the same as a
  // wrong password, so the answer never says the account exists.
  if (!(await isActiveStaffEmail(email))) {
    await supabase.auth.signOut();
    await logStaffAuth("staff.sign_in", "denied", email, {
      step: "password",
      why: "not_active_staff",
    });
    return wrong;
  }
  await logStaffAuth("staff.sign_in", "succeeded", email, { step: "password" });
  redirect("/admin/two-factor");
}

/** Code attempts per account and per address, in 10 minutes. */
const ATTEMPTS = { user: 10, ip: 30, windowMs: 10 * 60 * 1000 };

/** The signed-in staff session, and whether another code may be tried.
 * Sign-in and set-up spend an attempt every time. A code in a confirm
 * dialog (`spend: false`) only reads the limits, and spends one only
 * when it's wrong: every decision now takes a code, so an owner working
 * through a queue of approvals must not run out of right ones. */
async function signedIn({ spend = true }: { spend?: boolean } = {}) {
  if (!adminSurfaceEnabled()) redirect("/admin/login");
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/admin/login");
  const ip = await getClientIpFromHeaders();
  const userKey = `admin-mfa:${user.id}`;
  const ipKey = `admin-mfa-ip:${ip}`;
  const allowed = spend
    ? (await rateLimit(userKey, ATTEMPTS.user, ATTEMPTS.windowMs)).allowed &&
      (await rateLimit(ipKey, ATTEMPTS.ip, ATTEMPTS.windowMs)).allowed
    : !(await rateLimitUsedUp(userKey, ATTEMPTS.user, ATTEMPTS.windowMs)) &&
      !(await rateLimitUsedUp(ipKey, ATTEMPTS.ip, ATTEMPTS.windowMs));
  /** Spends an attempt after a wrong code (dialog checks only). */
  const spendAttempt = async () => {
    await rateLimit(userKey, ATTEMPTS.user, ATTEMPTS.windowMs);
    await rateLimit(ipKey, ATTEMPTS.ip, ATTEMPTS.windowMs);
  };
  return { supabase, user, allowed, spendAttempt };
}

/** Sets up an authenticator for a staff account that has none yet. */
export async function startAuthenticatorAction(): Promise<
  | { ok: true; factorId: string; qr: string; secret: string }
  | { ok: false; error: string }
> {
  const { supabase, allowed } = await signedIn();
  if (!allowed) return { ok: false, error: TOO_MANY };
  const { data: factors } = await supabase.auth.mfa.listFactors();
  if (factors?.totp?.some((f) => f.status === "verified")) {
    return { ok: false, error: "This account already has an authenticator." };
  }
  for (const f of factors?.all ?? []) {
    if (f.factor_type === "totp" && f.status === "unverified") {
      await supabase.auth.mfa.unenroll({ factorId: f.id });
    }
  }
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: "Haikuform staff",
  });
  if (error || !data) return { ok: false, error: "Couldn't start. Try again." };
  return { ok: true, factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
}

/** The code from the authenticator: completes sign-in, set-up, or a
 * fresh check before a high-risk action. */
export async function verifyCodeAction(
  _prev: FormState,
  form: FormData,
): Promise<FormState> {
  const code = String(form.get("code") ?? "").replace(/\s/g, "");
  if (!/^\d{6}$/.test(code)) return { error: "Enter the 6-digit code from your app." };
  const { supabase, user, allowed } = await signedIn();
  const failures = `admin-mfa-fail:${user.id}`;
  // Five wrong codes in 15 minutes stop this sign-in (QA RT-01): signed
  // out, and no code is checked for this account until the window ends.
  if (!allowed || (await rateLimitUsedUp(failures, CODE_FAILURES, CODE_LOCK_MS))) {
    return lockOut(supabase, user.email, allowed ? "wrong_codes" : "too_many");
  }
  const { data: factors } = await supabase.auth.mfa.listFactors();
  const requested = String(form.get("factorId") ?? "");
  const factor =
    factors?.totp?.find((f) => f.status === "verified") ??
    factors?.all?.find((f) => f.id === requested && f.factor_type === "totp");
  if (!factor) return { error: "Set up an authenticator first." };
  // Finishing a sign-in, or a fresh code in a signed-in session.
  const { data: level } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  const event = level?.currentLevel === "aal2" ? "staff.step_up" : "staff.sign_in";
  const { error } = await supabase.auth.mfa.challengeAndVerify({
    factorId: factor.id,
    code,
  });
  if (error) {
    await logStaffAuth(event, "failed", user.email, { step: "code" });
    // Counted where every check reads it, then the fifth locks.
    await rateLimit(failures, CODE_FAILURES, CODE_LOCK_MS);
    if (await rateLimitUsedUp(failures, CODE_FAILURES, CODE_LOCK_MS)) {
      return lockOut(supabase, user.email, "wrong_codes");
    }
    return { error: "That code didn't work. Codes change every 30 seconds." };
  }
  await logStaffAuth(event, "succeeded", user.email, { step: "code" });
  const next = String(form.get("next") ?? "");
  redirect(/^\/admin(\/[\w\-/]*)?$/.test(next) ? next : "/admin");
}

/**
 * The sidebar's counts now (bug list AD-4). The portal's layout stays
 * mounted while staff move between pages, so its counts went stale and
 * a badge showed on some pages but not others; the menu asks again on
 * each page change. The database decides what this staff member sees.
 */
export async function portalCountsAction(): Promise<Record<string, number> | null> {
  const result = await adminCall<Record<string, unknown>>("admin_portal_counts");
  if (!result.ok) return null;
  const out: Record<string, number> = {};
  for (const key of ["approvals", "alerts", "privacy"])
    if (typeof result[key] === "number") out[key] = result[key] as number;
  return out;
}

/** Signs out everywhere: every window and device of this staff account
 * (decided 4 Dec 2026, QA RT-03), and says so on the sign-in page. */
export async function staffSignOutAction(): Promise<void> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  // Both at once: the wait before the sign-in page was most of the
  // "nothing happened" in QA AD24-09.
  await Promise.all([
    user
      ? logStaffAuth("staff.sign_out", "succeeded", user.email, { sessions: "all" })
      : null,
    supabase.auth.signOut({ scope: "global" }),
  ]);
  redirect("/admin/login?signed_out=1");
}

/** Drops a half-finished sign-in (password done, no code yet) to start
 * again, maybe as someone else (QA RT-04). Only this browser. */
export async function cancelSignInAction(): Promise<void> {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user)
    await logStaffAuth("staff.sign_out", "succeeded", user.email, {
      sessions: "this one",
      why: "cancelled_sign_in",
    });
  await supabase.auth.signOut({ scope: "local" });
  redirect("/admin/login");
}

const CODE_FAILURES = 5;
const CODE_LOCK_MS = 15 * 60 * 1000;

/** Ends a sign-in after too many wrong codes, logged once per window. */
async function lockOut(
  supabase: Awaited<ReturnType<typeof createServerSupabaseClient>>,
  email: string | undefined,
  why: string,
): Promise<never> {
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user && (await rateLimit(`admin-mfa-lock-log:${user.id}`, 1, CODE_LOCK_MS)).allowed)
    await logStaffAuth("staff.locked_out", "denied", email, { step: "code", why });
  await supabase.auth.signOut({ scope: "local" });
  redirect("/admin/login?locked=1");
}

/**
 * A fresh code typed into a confirm dialog (admin handoff §4), checked
 * inside the action instead of on the code page. Same limits, lock-out
 * and logging as verifyCodeAction. Returns the client whose session the
 * check refreshed (so the database sees the fresh code), or a problem.
 */
async function freshCode(
  code: string,
): Promise<
  | { ok: true; client: Awaited<ReturnType<typeof createServerSupabaseClient>> }
  | { ok: false; error: string; why?: string }
> {
  const clean = code.replace(/\s/g, "");
  if (!/^\d{6}$/.test(clean))
    return {
      ok: false,
      error: "Enter the 6-digit code from your authenticator.",
      why: "bad_code",
    };
  const { supabase, user, allowed, spendAttempt } = await signedIn({ spend: false });
  const failures = `admin-mfa-fail:${user.id}`;
  if (!allowed || (await rateLimitUsedUp(failures, CODE_FAILURES, CODE_LOCK_MS))) {
    return lockOut(supabase, user.email, allowed ? "wrong_codes" : "too_many");
  }
  const { data: factors } = await supabase.auth.mfa.listFactors();
  const factor = factors?.totp?.find((f) => f.status === "verified");
  if (!factor) return { ok: false, error: "Set up an authenticator first." };
  const { error } = await supabase.auth.mfa.challengeAndVerify({
    factorId: factor.id,
    code: clean,
  });
  if (error) {
    await logStaffAuth("staff.step_up", "failed", user.email, { step: "code" });
    await spendAttempt();
    await rateLimit(failures, CODE_FAILURES, CODE_LOCK_MS);
    if (await rateLimitUsedUp(failures, CODE_FAILURES, CODE_LOCK_MS)) {
      return lockOut(supabase, user.email, "wrong_codes");
    }
    return {
      ok: false,
      error: "That code didn't work. Codes change every 30 seconds.",
      why: "bad_code",
    };
  }
  await logStaffAuth("staff.step_up", "succeeded", user.email, { step: "code" });
  return { ok: true, client: supabase };
}

// --- approvals and staff changes ------------------------------------------

export type ActionResult =
  { ok: true; message?: string } | { ok: false; error: string; why?: string };

function explain(result: AdminResult, fallback: string): ActionResult {
  if (result.ok) return { ok: true };
  const messages: Record<string, string> = {
    step_up_required: "Enter a fresh code from your authenticator first.",
    session_idle: "Your session timed out. Sign in again.",
    session_expired: "Your session ended. Sign in again.",
    no_second_factor: "Sign in with your authenticator first.",
    own_request: "Someone else has to approve your own request.",
    approval_required: "This needs an approved request first.",
    expired: "This request expired. Ask again.",
    not_pending: "This request was already decided.",
    reason_required: "Give a reason.",
    not_found: "That request no longer exists.",
    not_verified: "Record how you checked the person's identity first.",
    daily_limit: "Five notices started in the last day. Wait before sending another.",
    "request does not match": "The approved request doesn't match this one any more.",
    "notice does not match": "The approved wording doesn't match this notice any more.",
    // Checked when a request is made (QA admin-run1).
    request_open:
      "There's already an open request for this. Wait for its decision, or withdraw it on Approvals.",
    self: "You can't ask to change your own account. Another owner or admin does that.",
    last_owner: "That would leave no active owner.",
    staff_disabled:
      "That account is disabled. Ask to re-enable it first (Change: Re-enable).",
    already_staff: "They're already staff.",
    not_staff: "They aren't staff.",
    already_disabled: "That account is already disabled.",
    already_active: "That account is already active.",
    customer_account:
      "That account uses Haikuform as a customer. Use a staff-only account.",
    no_change: "That's already how it is, so there's nothing to approve.",
    bad_overrides:
      "Overrides must be known settings: true or false for features, and whole numbers from 0 to 10,000,000 (or null for unlimited) for limits.",
    bad_plan: "Choose an existing plan.",
    bad_status: "Choose a valid status.",
    bad_role: "Choose a valid role.",
    not_an_approver:
      "Your role can't approve this kind of request. It needs one of the roles shown on it.",
    already_paused: "That form is already paused.",
    not_paused: "That form isn't paused.",
    bad_trial_days: "A trial lasts from 1 to 30 days.",
    trial_of_free: "Choose a paid plan for the trial.",
    already_paying:
      "This workspace already pays for a plan, so it can't start a trial. Change the plan instead.",
  };
  const key = result.why && result.why !== "not_permitted" ? result.why : result.code;
  return {
    ok: false,
    error: messages[key] ?? (result.code === "denied" ? "You can't do this." : fallback),
    why: result.why,
  };
}

const StaffChange = z.object({
  action: z.enum(["staff.add", "staff.set_role", "staff.disable", "staff.enable"]),
  email: z.string().trim().toLowerCase().email().max(254),
  role: z
    .enum([
      "owner",
      "admin",
      "support",
      "support_responses",
      "engineer",
      "billing",
      "privacy",
      "read_only",
    ])
    .optional(),
  displayName: z.string().trim().min(1).max(80).optional(),
  reason: z.string().trim().min(5).max(500),
});

export async function requestStaffChangeAction(input: unknown): Promise<ActionResult> {
  const parsed = StaffChange.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: "Fill in every field (a reason of 5+ characters)." };
  const { action, email, role, displayName, reason } = parsed.data;
  const found = await adminCall<{ user_id: string; customer: boolean; staff: boolean }>(
    "admin_find_account",
    { p_email: email },
  );
  if (!found.ok && found.code === "not_found") {
    // QA AR1-28: say why, and where to go instead.
    return {
      ok: false,
      error:
        action === "staff.add"
          ? "No account has that email. For someone new, use Invite staff above."
          : "No account has that email.",
    };
  }
  if (!found.ok) return explain(found, "Couldn't look that account up.");
  // The database checks the rest (already staff, disabled, a customer,
  // your own account, the last owner) when the request is made.
  if ((action === "staff.add" || action === "staff.set_role") && !role)
    return { ok: false, error: "Choose a role." };
  const payload =
    action === "staff.add"
      ? { role, display_name: displayName ?? email.split("@")[0] }
      : action === "staff.set_role"
        ? { role }
        : {};
  const result = await adminCall("admin_request_change", {
    p_action: action,
    p_target_type: "staff",
    p_target_id: found.user_id,
    p_payload: payload,
    p_reason: reason,
  });
  revalidatePath("/admin/approvals");
  return explain(result, "Couldn't file the request.");
}

// --- staff invite links ----------------------------------------------------

const Invite = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  displayName: z.string().trim().min(1).max(80),
  role: z.enum([
    "owner",
    "admin",
    "support",
    "support_responses",
    "engineer",
    "billing",
    "privacy",
    "read_only",
  ]),
  reason: z.string().trim().max(500).optional(),
  /** The inviter's authenticator code (bug list HF-93). */
  code: z.string().max(12),
});

/** This portal's own address, for the link (the app or the admin
 * deployment, whichever is serving it). */
async function portalOrigin(): Promise<string> {
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  const proto =
    h.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${proto}://${host}`;
}

/**
 * Invites someone to the staff portal (decided 1 Dec 2026). The link's
 * secret is made here and shown once; the database keeps only its hash.
 * Every invite waits for a second person's approval, and takes the
 * inviter's authenticator code (bug list HF-93, decided D-6).
 */
export async function createStaffInviteAction(
  input: unknown,
): Promise<
  | { ok: true; link: string; needsApproval: boolean; expiresAt: string }
  | { ok: false; error: string; why?: string }
> {
  const parsed = Invite.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Check the email, name and role." };
  const checked = await freshCode(parsed.data.code);
  if (!checked.ok) return checked;
  const token = randomBytes(32).toString("base64url");
  const result = await adminCall<{ needs_approval: boolean; expires_at: string }>(
    "admin_create_staff_invite",
    {
      p_email: parsed.data.email,
      p_role: parsed.data.role,
      p_display_name: parsed.data.displayName,
      p_token_hash: createHash("sha256").update(token).digest("hex"),
      p_reason: parsed.data.reason ?? "",
    },
    checked.client,
  );
  if (!result.ok) {
    const messages: Record<string, string> = {
      account_exists:
        "That email already has a Haikuform account. Use a separate, staff-only email.",
      invite_open: "There's already an open invite for that email. Revoke it first.",
      reason_required: "Say why they need access (5 characters or more).",
      bad_email: "Enter a valid email.",
      bad_name: "Enter their name.",
    };
    const explained = explain(result, "Couldn't create the invite.");
    return {
      ok: false,
      error: messages[result.code] ?? (explained.ok ? "" : explained.error),
      why: result.why,
    };
  }
  revalidatePath("/admin/staff");
  revalidatePath("/admin/approvals");
  return {
    ok: true,
    link: `${await portalOrigin()}/admin/join/${token}`,
    needsApproval: result.needs_approval,
    expiresAt: result.expires_at,
  };
}

export async function revokeStaffInviteAction(input: unknown): Promise<ActionResult> {
  const parsed = z.object({ id: z.string().uuid() }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "That invite no longer exists." };
  const result = await adminCall("admin_revoke_staff_invite", { p_id: parsed.data.id });
  revalidatePath("/admin/staff");
  revalidatePath("/admin/approvals");
  if (!result.ok && result.code === "not_open") {
    return { ok: false, error: "That invite was already used or revoked." };
  }
  return explain(result, "Couldn't revoke the invite.");
}

const Decision = z.object({
  id: z.string().uuid(),
  decision: z.enum(["approve", "reject", "apply", "emergency", "withdraw"]),
  /** Which kind of change (shown in messages; the database picks the
   * function that carries it out from the request itself). */
  action: z.string().max(40).optional(),
  note: z.string().trim().max(500).optional(),
  /** The authenticator code from the dialog; checked first when given. */
  code: z.string().max(12).optional(),
});

/** Approve (or decline) a request; an approval is then carried out in
 * the same step, with the same code (decided D-6). A staff invite needs
 * nothing more once approved. When the approver can't carry it out
 * (their role can't ask for it), it stays approved for the person who
 * asked. */
async function approveAndApply(
  id: string,
  action: string | undefined,
  approve: boolean,
  note: string,
  client?: Awaited<ReturnType<typeof createServerSupabaseClient>>,
) {
  const decided = await adminCall(
    "admin_decide_change",
    { p_id: id, p_approve: approve, p_note: note },
    client,
  );
  if (!approve || !decided.ok || action === "staff.invite") return decided;
  const applied = await adminCall(
    "admin_apply",
    { p_request_id: id, p_note: "" },
    client,
  );
  if (applied.ok) return { ...applied, applied: true };
  return { ...decided, applied: false };
}

export async function decideAction(input: unknown): Promise<ActionResult> {
  const parsed = Decision.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const { id, decision, note, code } = parsed.data;
  if (decision === "reject" && (note ?? "").length < 5)
    return { ok: false, error: "Say why you're declining it (5 characters or more)." };
  if (decision === "emergency" && (note ?? "").length < 10)
    return { ok: false, error: "Say why it can't wait (10 characters or more)." };
  let client: Awaited<ReturnType<typeof createServerSupabaseClient>> | undefined;
  if (code !== undefined) {
    const checked = await freshCode(code);
    if (!checked.ok) return checked;
    client = checked.client;
  }
  const result =
    decision === "withdraw"
      ? await adminCall("admin_withdraw_change", { p_id: id }, client)
      : decision === "apply"
        ? // One call picks the function for the request's kind, and keeps
          // the note with it (QA AR1-04).
          await adminCall("admin_apply", { p_request_id: id, p_note: note ?? "" }, client)
        : decision === "emergency"
          ? await adminCall(
              "admin_emergency_approve",
              { p_id: id, p_reason: note ?? "" },
              client,
            )
          : await approveAndApply(
              id,
              parsed.data.action,
              decision === "approve",
              note ?? "",
              client,
            );
  revalidatePath("/admin/approvals");
  revalidatePath("/admin/staff");
  revalidatePath("/admin/customers", "layout");
  revalidatePath("/admin/plans");
  revalidatePath("/admin/ai");
  revalidatePath("/admin/privacy", "layout");
  revalidatePath("/admin/messages");
  // An erasure says what it removed (QA AR1-10), not just "Done".
  if (result.ok && "evidence" in result) {
    const e = result.evidence as Record<string, number>;
    const others = Number(e.other_requests_closed ?? 0);
    return {
      ok: true,
      message: `Erased ${e.responses ?? 0} response(s), ${e.files_queued ?? 0} file(s) queued for removal and ${e.bookings_anonymised ?? 0} booking(s) anonymised.${others ? ` Their ${others} other open request(s) were closed with it.` : ""} The request page has the details.`,
    };
  }
  // One code approves and applies (decided D-6).
  if (decision === "approve" && result.ok) {
    if (parsed.data.action === "staff.invite")
      return { ok: true, message: "Approved. Their invite link works now." };
    return {
      ok: true,
      message:
        (result as { applied?: boolean }).applied === false
          ? "Approved. Your role can't carry this kind out, so the person who asked can apply it now."
          : "Approved and applied. The change is live.",
    };
  }
  return explain(result, "That didn't work. Try again.");
}

// --- customers and plans (Phase 1) --------------------------------------------

/** A typed limit or feature value: a whole number, null (unlimited) or on/off. */
const EntitlementValue = z.union([
  z.number().int().min(0).max(LIMIT_MAX),
  z.null(),
  z.boolean(),
]);

/** Only known keys, each with the kind of value it takes (handoff §9:
 * the plan-change API takes typed fields, never JSON from the browser). */
const Limits = z.record(z.string(), EntitlementValue).refine(
  (values) =>
    Object.entries(values).every(([key, value]) => {
      const e = ENTITLEMENTS[key];
      if (!e) return false;
      return e.kind === "feature"
        ? typeof value === "boolean"
        : typeof value !== "boolean";
    }),
  "Unknown limit",
);

const WorkspaceChange = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("workspace.status"),
    workspaceId: z.string().uuid(),
    status: z.enum(["active", "restricted", "suspended"]),
    message: z.string().trim().max(500).optional(),
    reason: z.string().trim().min(5).max(500),
  }),
  z.object({
    action: z.literal("workspace.plan"),
    workspaceId: z.string().uuid(),
    planId: z.string().regex(/^[a-z][a-z0-9_]{0,31}$/),
    /** Every value the workspace should have after the change. */
    limits: Limits,
    /** A trial of the plan for this many days (1 to 30), then back to
     * the plan it's on now (migration 102). */
    trialDays: z.number().int().min(1).max(30).optional(),
    reason: z.string().trim().min(5).max(500),
  }),
]);

/** Asks for a status or plan change for one workspace (approved by
 * someone else on Approvals). */
export async function requestWorkspaceChangeAction(
  input: unknown,
): Promise<ActionResult> {
  const parsed = WorkspaceChange.safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      error:
        "Check the values (whole numbers of 0 or more) and give a reason of 5+ characters.",
    };
  const v = parsed.data;
  let payload: Record<string, unknown>;
  if (v.action === "workspace.status") {
    payload = { status: v.status, ...(v.message ? { message: v.message } : {}) };
  } else {
    // The overrides are only what differs from the chosen plan, worked
    // out here from typed values; the database checks them again.
    const plans = await adminCall<{ plans: { id: string; entitlements: Values }[] }>(
      "admin_list_plans",
    );
    if (!plans.ok) return explain(plans, "Couldn't load the plans.");
    const plan = plans.plans.find((p) => p.id === v.planId);
    if (!plan) return { ok: false, error: "Choose an existing plan." };
    payload = {
      plan_id: v.planId,
      overrides: overridesFor(plan.entitlements, v.limits),
      ...(v.trialDays ? { trial_days: v.trialDays } : {}),
    };
  }
  const result = await adminCall("admin_request_change", {
    p_action: v.action,
    p_target_type: "workspace",
    p_target_id: v.workspaceId,
    p_payload: payload,
    p_reason: v.reason,
  });
  revalidatePath(`/admin/customers/${v.workspaceId}`);
  revalidatePath("/admin/approvals");
  return explain(result, "Couldn't file the request.");
}

/**
 * Asks to end a workspace's trial now (bug list PL-11): a plan change
 * back to the plan and limits it had before the trial, approved like any
 * other plan change. The database ends the trial when the plan changes.
 * What it goes back to is read here, never taken from the browser.
 */
export async function requestEndTrialAction(input: unknown): Promise<ActionResult> {
  const parsed = z
    .object({
      workspaceId: z.string().uuid(),
      reason: z.string().trim().min(5).max(500),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: "Give a reason of 5+ characters." };
  const v = parsed.data;
  const trial = await adminCall<{
    paying: boolean;
    trial: { return_plan_id: string; return_overrides?: Values } | null;
  }>("admin_workspace_trial", { p_workspace_id: v.workspaceId });
  if (!trial.ok) return explain(trial, "Couldn't read the trial.");
  if (!trial.trial) return { ok: false, error: "This workspace isn't on a trial." };
  if (trial.paying)
    return {
      ok: false,
      error: "They've started paying, so the trial ends on its own and the plan stays.",
    };
  const result = await adminCall("admin_request_change", {
    p_action: "workspace.plan",
    p_target_type: "workspace",
    p_target_id: v.workspaceId,
    p_payload: {
      plan_id: trial.trial.return_plan_id,
      overrides: trial.trial.return_overrides ?? {},
    },
    p_reason: v.reason,
  });
  revalidatePath(`/admin/customers/${v.workspaceId}`);
  revalidatePath("/admin/approvals");
  return explain(result, "Couldn't file the request.");
}

const CustomerFilter = z.object({
  q: z.string().max(120).optional(),
  view: z.enum(["all", "paying", "trial", "payment_failed", "held"]).optional(),
  plan: z
    .string()
    .regex(/^[a-z][a-z0-9_]{0,31}$/)
    .optional(),
  since: z.enum(["7d", "30d", "90d", "365d"]).optional(),
});

/** The current customer filter as CSV (recorded in the audit trail). */
export async function exportCustomersAction(
  input: unknown,
): Promise<{ ok: true; csv: string; rows: number } | { ok: false; error: string }> {
  const parsed = CustomerFilter.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid filter." };
  const f = parsed.data;
  const result = await adminCall<{ customers: Record<string, unknown>[] }>(
    "admin_export_customers",
    {
      p_query: f.q ?? null,
      p_view: f.view ?? "all",
      p_plan: f.plan ?? null,
      p_since: f.since ?? null,
    },
  );
  if (!result.ok) {
    const e = explain(result, "Couldn't export.");
    return { ok: false, error: e.ok ? "Couldn't export." : e.error };
  }
  const columns = [
    ["id", "Workspace id"],
    ["name", "Workspace"],
    ["owner_email", "Owner email"],
    ["plan_name", "Plan"],
    ["status", "Status"],
    ["billing_status", "Billing"],
    ["forms", "Forms"],
    ["members", "Members"],
    ["responses_30d", "Responses (30 days)"],
    ["monthly_usd", "List price (USD a month)"],
    ["created_at", "Signed up (UTC)"],
  ] as const;
  const csv = toCsv(
    columns.map(
      ([key, title]) => [title, (row: Record<string, unknown>) => row[key]] as const,
    ),
    result.customers,
  );
  return { ok: true, csv, rows: result.customers.length };
}

const AuditFilter = z.object({
  q: z.string().max(120).optional(),
  staff: z.string().uuid().optional(),
  changesOnly: z.boolean(),
  since: z.string().datetime().optional(),
  workspace: z.string().uuid().optional(),
});

/** The audit trail as filtered, as CSV with each entry in words and the
 * raw code beside it (the export is itself recorded). */
export async function exportAuditAction(
  input: unknown,
): Promise<{ ok: true; csv: string; rows: number } | { ok: false; error: string }> {
  const parsed = AuditFilter.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid filter." };
  const f = parsed.data;
  const result = await adminCall<{ entries: AuditEntry[] }>("admin_export_audit", {
    p_query: f.q ?? null,
    p_staff: f.staff ?? null,
    p_changes_only: f.changesOnly,
    p_since: f.since ?? null,
    p_workspace: f.workspace ?? null,
  });
  if (!result.ok) {
    const e = explain(result, "Couldn't export.");
    return { ok: false, error: e.ok ? "Couldn't export." : e.error };
  }
  const csv = toCsv<AuditEntry>(
    [
      ["Entry", (e) => e.id],
      ["When (UTC)", (e) => e.at],
      ["What happened", (e) => sentence(e)],
      ["Reason", (e) => e.reason],
      ["Outcome", (e) => e.outcome],
      ["Code", (e) => e.action],
      ["Workspace id", (e) => e.workspace_id],
      ["Target", (e) => (e.target_type ? `${e.target_type}:${e.target_id ?? ""}` : "")],
      [
        "Details",
        (e) =>
          e.details && Object.keys(e.details).length ? JSON.stringify(e.details) : "",
      ],
    ],
    result.entries,
  );
  return { ok: true, csv, rows: result.entries.length };
}

/** "It was me": closes a one-off alert, with who and why in the trail. */
export async function acknowledgeAlertAction(input: unknown): Promise<ActionResult> {
  const parsed = z
    .object({ id: z.number().int().positive(), note: z.string().trim().min(2).max(500) })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: "Say what it was (2+ characters)." };
  const result = await adminCall("admin_ack_alert", {
    p_id: parsed.data.id,
    p_note: parsed.data.note,
  });
  revalidatePath("/admin/operations");
  revalidatePath("/admin");
  if (!result.ok && result.code === "not_one_off")
    return {
      ok: false,
      error: "This alert closes on its own once the problem is fixed.",
    };
  return explain(result, "Couldn't close the alert.");
}

const PlanChange = z.object({
  planId: z.string().regex(/^[a-z][a-z0-9_]{0,31}$/),
  /** Only the values that change, typed. */
  entitlements: Limits,
  reason: z.string().trim().min(5).max(500),
});

const RestoreTest = z.object({
  backupTime: z.string().max(40).nullable(),
  restoredTo: z.string().trim().min(2).max(200),
  checks: z.string().trim().min(5).max(2000),
  evidenceUrl: z.string().trim().url().startsWith("https://").max(500).nullable(),
  succeeded: z.boolean(),
});

/** Records a restore drill (ADM-077). */
export async function recordRestoreTestAction(input: unknown): Promise<ActionResult> {
  const parsed = RestoreTest.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Say where it was restored and what was checked (links must be https).",
    };
  }
  const v = parsed.data;
  const backupTime = v.backupTime ? new Date(v.backupTime) : null;
  const result = await adminCall("admin_record_restore_test", {
    p_backup_time:
      backupTime && !Number.isNaN(backupTime.getTime()) ? backupTime.toISOString() : null,
    p_restored_to: v.restoredTo,
    p_checks: v.checks,
    p_evidence_url: v.evidenceUrl,
    p_succeeded: v.succeeded,
  });
  revalidatePath("/admin/operations");
  return explain(result, "Couldn't record it.");
}

/**
 * Sends a test error to Sentry, to check that reporting works end to end.
 * The database decides who may and logs it first (admin_log_sentry_test),
 * with the event id, so the trail and Sentry can be matched. Returns that
 * id for searching in Sentry.
 */
export async function sendSentryTestAction(): Promise<
  { ok: true; eventId: string } | { ok: false; error: string }
> {
  if (!process.env.NEXT_PUBLIC_SENTRY_DSN) {
    return {
      ok: false,
      error: "Sentry isn't set up here (NEXT_PUBLIC_SENTRY_DSN is empty).",
    };
  }
  const eventId = crypto.randomUUID().replace(/-/g, "");
  const logged = await adminCall("admin_log_sentry_test", { p_event_id: eventId });
  if (!logged.ok) {
    const result = explain(logged, "Couldn't send the test error.");
    return {
      ok: false,
      error: result.ok ? "Couldn't send the test error." : result.error,
    };
  }
  const error = new Error("Haikuform Sentry test error (sent from the staff portal)");
  error.name = "SentryTestError";
  Sentry.withScope((scope) => {
    scope.setLevel("warning");
    scope.setTags({ operation: "sentry_test", source: "staff_portal" });
    Sentry.captureException(error, { event_id: eventId });
  });
  // Serverless functions can stop once the response is sent: wait for it.
  if (!(await Sentry.flush(5000))) {
    return { ok: false, error: "Sentry didn't accept the event in time. Try again." };
  }
  return { ok: true, eventId };
}

/** Asks for a change to a plan's entitlements (every workspace on it). */
export async function requestPlanChangeAction(input: unknown): Promise<ActionResult> {
  const parsed = PlanChange.safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      error:
        "Check the values (whole numbers of 0 or more) and give a reason of 5+ characters.",
    };
  // Applying replaces the plan's whole set, so the request carries the
  // plan as it is now with the typed changes on top.
  const plans = await adminCall<{ plans: { id: string; entitlements: Values }[] }>(
    "admin_list_plans",
  );
  const plan = plans.ok
    ? plans.plans.find((p) => p.id === parsed.data.planId)
    : undefined;
  if (!plan)
    return { ok: false, error: "That plan wasn't found. Refresh and try again." };
  const entitlements = { ...plan.entitlements, ...parsed.data.entitlements };
  if (changedKeys(plan.entitlements, parsed.data.entitlements).length === 0)
    return { ok: false, error: "Change at least one value first." };
  const result = await adminCall("admin_request_change", {
    p_action: "plan.update",
    p_target_type: "plan",
    p_target_id: parsed.data.planId,
    p_payload: { entitlements },
    p_reason: parsed.data.reason,
  });
  revalidatePath("/admin/plans");
  return explain(result, "Couldn't file the request.");
}

// --- AI (Phase 3) -------------------------------------------------------------

const AI_SETTING_TARGETS = [
  "*",
  "form_generate",
  "form_edit",
  "logic_rule",
  "form_review",
  "response_analysis",
  "response_summary",
  "follow_up",
] as const;

const AiChange = z.object({
  feature: z.enum(AI_SETTING_TARGETS),
  /** "keep" leaves a setting as it is. */
  enabled: z.enum(["keep", "on", "off"]),
  model: z.enum([
    "keep",
    "default",
    "claude-opus-5-5",
    "claude-sonnet-5-5",
    "claude-haiku-5-5",
  ]),
  maxTokens: z.string().trim().max(10),
  ceilingUsd: z.string().trim().max(10),
  reason: z.string().trim().min(5).max(500),
});

/** Asks for a change to an AI setting (approved by someone else). The
 * database checks the values again when the change is carried out. */
export async function requestAiChangeAction(input: unknown): Promise<ActionResult> {
  const parsed = AiChange.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: "Fill in every field (a reason of 5+ characters)." };
  const v = parsed.data;
  const payload: Record<string, unknown> = {};
  if (v.enabled !== "keep") payload.enabled = v.enabled === "on";
  if (v.model === "default") {
    if (v.feature === "*")
      return { ok: false, error: "The platform needs a default model." };
    payload.model = null;
  } else if (v.model !== "keep") payload.model = v.model;
  if (v.maxTokens === "none") payload.max_tokens = null;
  else if (v.maxTokens) {
    const n = Number(v.maxTokens);
    if (!Number.isInteger(n) || n < 256 || n > 32000)
      return { ok: false, error: "Max tokens must be a whole number from 256 to 32000." };
    payload.max_tokens = n;
  }
  if (v.ceilingUsd) {
    if (v.feature !== "*")
      return { ok: false, error: "The ceiling is a platform setting." };
    const n = Number(v.ceilingUsd);
    if (!Number.isFinite(n) || n < 1 || n > 100_000)
      return { ok: false, error: "The ceiling must be between $1 and $100,000 a day." };
    payload.daily_ceiling_usd = n;
  }
  if (Object.keys(payload).length === 0) return { ok: false, error: "Change something." };
  const result = await adminCall("admin_request_change", {
    p_action: "ai.settings",
    p_target_type: "ai_setting",
    p_target_id: v.feature,
    p_payload: payload,
    p_reason: v.reason,
  });
  revalidatePath("/admin/ai");
  revalidatePath("/admin/approvals");
  return explain(result, "Couldn't file the request.");
}

/** Turns AI off for every customer at once. */
export async function pauseAiAction(input: unknown): Promise<ActionResult> {
  const parsed = z
    .object({ reason: z.string().trim().min(5).max(500), code: z.string().max(12) })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: "Give a reason (5+ characters)." };
  const checked = await freshCode(parsed.data.code);
  if (!checked.ok) return checked;
  const result = await adminCall(
    "admin_ai_pause",
    { p_reason: parsed.data.reason },
    checked.client,
  );
  revalidatePath("/admin/ai");
  return explain(result, "Couldn't pause AI.");
}

// --- privacy requests (Phase 4) ----------------------------------------------

const PrivacyOpen = z.object({
  type: z.enum(["access", "erasure", "rectification"]),
  email: z.string().trim().toLowerCase().email().max(254),
  receivedAt: z.string().max(40).nullable(),
  note: z.string().trim().max(2000),
});

/** Logs a request as it arrived; the 30-day deadline runs from then. */
export async function openPrivacyRequestAction(
  input: unknown,
): Promise<ActionResult & { id?: string }> {
  const parsed = PrivacyOpen.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: "Choose a type and enter a valid email." };
  const v = parsed.data;
  const received = v.receivedAt ? new Date(v.receivedAt) : null;
  const result = await adminCall<{ id: string }>("admin_privacy_open", {
    p_type: v.type,
    p_email: v.email,
    p_received_at:
      received && !Number.isNaN(received.getTime()) ? received.toISOString() : null,
    p_note: v.note,
  });
  revalidatePath("/admin/privacy");
  if (result.ok) return { ok: true, id: result.id };
  return explain(result, "Couldn't log the request.");
}

const Id = z.object({ id: z.string().uuid() });

export async function verifyPrivacyAction(input: unknown): Promise<ActionResult> {
  const parsed = Id.extend({ note: z.string().trim().min(5).max(500) }).safeParse(input);
  if (!parsed.success)
    return { ok: false, error: "Say how you checked (5+ characters)." };
  const result = await adminCall("admin_privacy_verify", {
    p_id: parsed.data.id,
    p_note: parsed.data.note,
  });
  revalidatePath(`/admin/privacy/${parsed.data.id}`);
  return explain(result, "Couldn't record it.");
}

export async function findPrivacyAction(input: unknown): Promise<ActionResult> {
  const parsed = Id.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const result = await adminCall("admin_privacy_find", { p_id: parsed.data.id });
  revalidatePath(`/admin/privacy/${parsed.data.id}`);
  return explain(result, "Couldn't search.");
}

/** The person's data as JSON, for the staff member to send them. */
export async function exportPrivacyAction(
  input: unknown,
): Promise<{ ok: true; json: string } | { ok: false; error: string; why?: string }> {
  const parsed = Id.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const result = await adminCall<{ export: unknown }>("admin_privacy_export", {
    p_id: parsed.data.id,
  });
  if (!result.ok) {
    const e = explain(result, "Couldn't export.");
    return e.ok ? { ok: false, error: "Couldn't export." } : e;
  }
  return { ok: true, json: JSON.stringify(result.export, null, 2) };
}

/** Asks for the erasure; someone else approves it on Approvals. */
export async function requestErasureAction(input: unknown): Promise<ActionResult> {
  const parsed = Id.extend({
    email: z.string().trim().toLowerCase().email().max(254),
    reason: z.string().trim().min(5).max(500),
  }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Give a reason (5+ characters)." };
  const result = await adminCall("admin_request_change", {
    p_action: "privacy.erase",
    p_target_type: "privacy_request",
    p_target_id: parsed.data.id,
    p_payload: { email: parsed.data.email },
    p_reason: parsed.data.reason,
  });
  revalidatePath(`/admin/privacy/${parsed.data.id}`);
  revalidatePath("/admin/approvals");
  return explain(result, "Couldn't file the request.");
}

export async function closePrivacyAction(input: unknown): Promise<ActionResult> {
  const parsed = Id.extend({
    status: z.enum(["completed", "rejected"]),
    note: z.string().trim().min(5).max(2000),
  }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Say what was done (5+ characters)." };
  const result = await adminCall("admin_privacy_close", {
    p_id: parsed.data.id,
    p_status: parsed.data.status,
    p_note: parsed.data.note,
  });
  revalidatePath("/admin/privacy", "layout");
  return explain(result, "Couldn't close it.");
}

// --- customer notices (Phase 4) ----------------------------------------------

const Draft = z.object({
  kind: z.enum(["incident", "billing", "policy", "service"]),
  subject: z.string().trim().min(3).max(150),
  body: z.string().trim().min(10).max(5000),
  audience: z.enum(["all", "plans", "workspaces"]),
  plans: z.string().max(500),
  workspaceIds: z.string().max(20_000),
});

function noticeAudience(v: {
  audience: "all" | "plans" | "workspaces";
  plans: string;
  workspaceIds: string;
}) {
  const list = (text: string) =>
    text
      .split(/[\s,]+/)
      .map((t) => t.trim())
      .filter(Boolean);
  return v.audience === "all"
    ? { type: "all" }
    : v.audience === "plans"
      ? { type: "plans", plans: list(v.plans) }
      : { type: "workspaces", ids: list(v.workspaceIds) };
}

/** Writes a notice and says how many owners it would reach. */
export async function draftNoticeAction(
  input: unknown,
): Promise<ActionResult & { recipients?: number }> {
  const parsed = Draft.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: "A subject (3–150 characters) and a message (10+)." };
  const v = parsed.data;
  if (/[\r\n]/.test(v.subject)) return { ok: false, error: "The subject is one line." };
  const audience = noticeAudience(v);
  const result = await adminCall<{ id: string; recipients: number }>(
    "admin_message_draft",
    {
      p_kind: v.kind,
      p_subject: v.subject,
      p_body: v.body,
      p_audience: audience,
    },
  );
  revalidatePath("/admin/messages");
  if (result.ok) return { ok: true, recipients: result.recipients };
  if (result.code === "invalid" && result.why)
    return { ok: false, error: `Check the audience: ${result.why}.` };
  return explain(result, "Couldn't save the notice.");
}

/** How many owners an audience would reach, before saving (QA AR1-24). */
export async function countNoticeAudienceAction(
  input: unknown,
): Promise<{ ok: true; recipients: number } | { ok: false; error: string }> {
  const parsed = Draft.pick({
    audience: true,
    plans: true,
    workspaceIds: true,
  }).safeParse(input);
  if (!parsed.success) return { ok: false, error: "Choose who gets it." };
  const result = await adminCall<{ recipients: number }>("admin_message_audience_count", {
    p_audience: noticeAudience(parsed.data),
  });
  if (result.ok) return { ok: true, recipients: result.recipients };
  return {
    ok: false,
    error:
      result.code === "invalid" && result.why ? `Check the audience: ${result.why}.` : "",
  };
}

type Notice = {
  id: string;
  kind: string;
  subject: string;
  body: string;
  audience: unknown;
  status: string;
};

/** Asks to send a notice exactly as written; the approval binds the
 * wording and the audience. */
export async function requestNoticeSendAction(input: unknown): Promise<ActionResult> {
  const parsed = Id.extend({ reason: z.string().trim().min(5).max(500) }).safeParse(
    input,
  );
  if (!parsed.success) return { ok: false, error: "Give a reason (5+ characters)." };
  const list = await adminCall<{ messages: Notice[] }>("admin_message_list");
  if (!list.ok) return explain(list, "Couldn't load the notice.");
  const m = list.messages.find((x) => x.id === parsed.data.id);
  if (!m || m.status !== "draft")
    return { ok: false, error: "Only a draft can be sent." };
  const result = await adminCall("admin_request_change", {
    p_action: "message.send",
    p_target_type: "message",
    p_target_id: m.id,
    p_payload: { kind: m.kind, subject: m.subject, body: m.body, audience: m.audience },
    p_reason: parsed.data.reason,
  });
  revalidatePath("/admin/messages");
  revalidatePath("/admin/approvals");
  return explain(result, "Couldn't file the request.");
}

export async function cancelNoticeAction(input: unknown): Promise<ActionResult> {
  const parsed = Id.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid request." };
  const result = await adminCall("admin_message_cancel", { p_id: parsed.data.id });
  revalidatePath("/admin/messages");
  return explain(result, "Couldn't cancel it.");
}

// --- hardening (Phase 5) -----------------------------------------------------

/** Records the monthly access review: every active staff member looked at. */
export async function recordAccessReviewAction(input: unknown): Promise<ActionResult> {
  const parsed = z
    .object({
      reviewed: z.array(z.string().uuid()).max(200),
      notes: z.string().trim().max(2000),
      /** A practice run: kept, but the schedule stays (bug list HF-95). */
      practice: z.boolean().default(false),
    })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid review." };
  const result = await adminCall("admin_record_access_review", {
    p_reviewed: parsed.data.reviewed,
    p_notes: parsed.data.notes,
    p_practice: parsed.data.practice,
  });
  revalidatePath("/admin/staff", "layout");
  if (!result.ok && result.why === "review_incomplete")
    return {
      ok: false,
      error: "Tick every active staff member to confirm you reviewed them.",
    };
  return explain(result, "Couldn't record the review.");
}

const Drill = z.object({
  kind: z.enum([
    "webhook_outage",
    "email_outage",
    "scheduler_outage",
    "ai_outage",
    "staff_lockout",
    "secret_rotation",
    "incident_exercise",
  ]),
  scenario: z.string().trim().min(5).max(1000),
  outcome: z.string().trim().min(5).max(2000),
  succeeded: z.boolean(),
  followUps: z.string().trim().max(2000),
  evidenceUrl: z.string().trim().url().startsWith("https://").max(500).nullable(),
});

/** Records an outage, lockout or incident drill. */
export async function recordDrillAction(input: unknown): Promise<ActionResult> {
  const parsed = Drill.safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      error: "Say what was tried and what happened (links must be https).",
    };
  const v = parsed.data;
  const result = await adminCall("admin_record_drill", {
    p_kind: v.kind,
    p_scenario: v.scenario,
    p_outcome: v.outcome,
    p_succeeded: v.succeeded,
    p_follow_ups: v.followUps,
    p_evidence_url: v.evidenceUrl,
  });
  revalidatePath("/admin/operations");
  return explain(result, "Couldn't record the drill.");
}

const FormPause = z.object({
  formId: z.string().uuid(),
  pause: z.boolean(),
  reason: z.string().trim().min(5).max(500),
  message: z.string().trim().max(500).optional(),
  code: z.string().max(12),
});

/** Pauses or resumes one form (handoff §5.5): one staff member, with a
 * reason and a fresh code typed into the dialog, like a feature switch.
 * Quick containment, undone as quickly (DECISIONS.md, 5 Dec 2026). */
export async function pauseFormAction(input: unknown): Promise<ActionResult> {
  const parsed = FormPause.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: "Give a reason (5 characters or more) and the code." };
  const v = parsed.data;
  const checked = await freshCode(v.code);
  if (!checked.ok) return checked;
  const result = await adminCall(
    "admin_pause_form",
    {
      p_form_id: v.formId,
      p_pause: v.pause,
      p_reason: v.reason,
      p_message: v.pause ? v.message || null : null,
    },
    checked.client,
  );
  revalidatePath("/admin/forms");
  return explain(
    result,
    v.pause ? "Couldn't pause the form." : "Couldn't resume the form.",
  );
}

const FormCode = z.object({
  formId: z.string().uuid(),
  off: z.boolean(),
  reason: z.string().trim().min(5).max(500),
  code: z.string().max(12),
});

/** Turns a form's custom code and HTML blocks off or back on (P2 spec
 * 7): one staff member, with a reason and the code. Its owners see it. */
export async function setFormCustomCodeAction(input: unknown): Promise<ActionResult> {
  const parsed = FormCode.safeParse(input);
  if (!parsed.success)
    return { ok: false, error: "Give a reason (5 characters or more) and the code." };
  const v = parsed.data;
  const checked = await freshCode(v.code);
  if (!checked.ok) return checked;
  const result = await adminCall(
    "admin_set_form_custom_code",
    { p_form_id: v.formId, p_off: v.off, p_reason: v.reason },
    checked.client,
  );
  revalidatePath("/admin/forms");
  return explain(
    result,
    v.off ? "Couldn't turn the code off." : "Couldn't turn the code back on.",
  );
}

/** Marks flagged code looked at (P2 spec 7), with what was found. */
export async function reviewCodeFlagAction(input: unknown): Promise<ActionResult> {
  const parsed = z
    .object({ flagId: z.string().uuid(), note: z.string().trim().min(5).max(500) })
    .safeParse(input);
  if (!parsed.success)
    return { ok: false, error: "Say what you found (5 characters or more)." };
  const result = await adminCall("admin_review_code_flag", {
    p_flag_id: parsed.data.flagId,
    p_note: parsed.data.note,
  });
  revalidatePath("/admin/forms");
  return explain(result, "Couldn't mark it reviewed.");
}

const FlagChange = z.object({
  key: z.enum([
    "form_archiving",
    "link_preview_seo",
    "api_free",
    "font_library",
    "email_templates",
    "checkout",
    "custom_code",
  ]),
  enabled: z.boolean().nullable(),
  workspaceId: z.string().uuid().nullable(),
  reason: z.string().trim().min(5).max(500),
  code: z.string().max(12),
});

/** Turns a feature on or off for everyone or one workspace (kill
 * switch; one staff member, with a reason and a fresh authenticator code
 * typed into the confirm dialog). */
export async function setFeatureFlagAction(input: unknown): Promise<ActionResult> {
  const parsed = FlagChange.safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      error: "Give a reason (5 characters or more), the code and a valid workspace.",
    };
  const v = parsed.data;
  const checked = await freshCode(v.code);
  if (!checked.ok) return checked;
  const result = await adminCall(
    "admin_set_feature_flag",
    {
      p_key: v.key,
      p_enabled: v.enabled,
      p_workspace_id: v.workspaceId,
      p_reason: v.reason,
    },
    checked.client,
  );
  revalidatePath("/admin/operations");
  return explain(result, "Couldn't change the switch.");
}

const OpenResponses = z.object({
  workspaceId: z.string().uuid(),
  reason: z.string().trim().min(5).max(300),
});

/** Staff with response access open a customer's responses for an hour
 * (P2 spec 13). The reason is shown to the customer in their audit log. */
export async function openResponsesAction(input: unknown): Promise<ActionResult> {
  const parsed = OpenResponses.safeParse(input);
  if (!parsed.success)
    return {
      ok: false,
      error: "Give a reason with the ticket number (5 characters or more).",
    };
  const result = await adminCall("admin_open_responses", {
    p_workspace_id: parsed.data.workspaceId,
    p_reason: parsed.data.reason,
  });
  revalidatePath(`/admin/customers/${parsed.data.workspaceId}/responses`);
  return explain(result, "Couldn't open the responses.");
}

/** Website inbox: marks a message from the website handled, or open again. */
export async function handleSiteSubmissionAction(input: unknown): Promise<ActionResult> {
  const parsed = z
    .object({ id: z.string().uuid(), handled: z.boolean() })
    .safeParse(input);
  if (!parsed.success) return { ok: false, error: "That message wasn't found." };
  const result = await adminCall("admin_handle_site_submission", {
    p_id: parsed.data.id,
    p_handled: parsed.data.handled,
  });
  revalidatePath("/admin/website");
  return explain(result, "Couldn't update the message.");
}
