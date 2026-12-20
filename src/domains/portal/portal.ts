import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { resolveEntitlements } from "@/domains/billing/entitlements";
import { effectiveWhiteLabel } from "@/domains/white-label";
import { readEmailBranding, workspaceEmailBrand } from "@/domains/notifications/branding";
import { renderEmailHtml } from "@/domains/notifications/email-layout";
import { type Send } from "@/domains/notifications/mailer";
import { routedSender } from "@/domains/smtp/queue";
import { emailLabel } from "@/domains/smtp/settings";
import { hitRateLimit } from "@/domains/abuse/shared-rate-limit";
import { DEFAULT_WELCOME, normaliseEmail } from "./settings";
import {
  CODE_MINUTES,
  RESEND_SECONDS,
  SHARED_IDLE_MS,
  emailHash,
  newCode,
  sha256,
} from "./tokens";

type Client = SupabaseClient<Database>;

/**
 * The respondent portal (P3 spec 31): which workspace's portal a request
 * is for, whether it's open, signing in with an emailed code, and the
 * session behind the cookie. Every query takes the workspace and the
 * email from here (the portal and the session), never from the URL.
 */

/** `/portal/{slug}` on the app, or `/portal` on a form's own domain. */
export type PortalRef = { slug: string } | { domainId: string };

export const GRACE_DAYS = 14;

export type Portal = {
  workspaceId: string;
  slug: string;
  name: string;
  welcome: string;
  helpEmail: string | null;
  sessionDays: number;
  sharedComputers: boolean;
  /** Turned on, on a plan with it (or inside the 14 days after a drop). */
  open: boolean;
  /** The address's path: `/portal/{slug}`, or `/portal` on a domain. */
  basePath: string;
  whiteLabel: boolean;
  logoUrl: string | null;
  accent: string | null;
  initials: string;
};

const initialsOf = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join("") || "P";

export async function loadPortal(
  admin: Client,
  ref: PortalRef,
  now = new Date(),
): Promise<Portal | null> {
  let workspaceId: string | null = null;
  if ("domainId" in ref) {
    const { data } = await admin
      .from("custom_domains")
      .select("workspace_id")
      .eq("id", ref.domainId)
      .eq("status", "verified")
      .maybeSingle();
    workspaceId = data?.workspace_id ?? null;
  }
  const query = admin
    .from("workspaces")
    .select(
      "id, slug, name, email_branding, entitlement_overrides, plans!workspaces_plan_id_fkey(entitlements), portal_settings(*)",
    );
  const { data: ws } = await (
    workspaceId
      ? query.eq("id", workspaceId)
      : query.eq("slug", (ref as { slug: string }).slug)
  ).maybeSingle();
  if (!ws) return null;
  const settings = ws.portal_settings as unknown as
    | Database["public"]["Tables"]["portal_settings"]["Row"]
    | Database["public"]["Tables"]["portal_settings"]["Row"][]
    | null;
  // Never set up: the same "This portal is closed." as one turned off,
  // on every plan (HF-114), not "Page not found".
  const row = (Array.isArray(settings) ? settings[0] : settings) ?? {
    name: (ws.name ?? "Our portal").slice(0, 60),
    welcome: null,
    help_email: null,
    session_days: 7,
    shared_computers: false,
    enabled: false,
    downgrade_warned_at: null,
  };
  const entitlements = resolveEntitlements(
    (ws.plans as unknown as { entitlements: unknown } | null)?.entitlements,
    ws.entitlement_overrides as never,
  );
  const warned = row.downgrade_warned_at ? new Date(row.downgrade_warned_at) : null;
  const inGrace = !warned || now.getTime() < warned.getTime() + GRACE_DAYS * 86_400_000;
  const white = await effectiveWhiteLabel(admin, ws.id);
  const branding = readEmailBranding(ws.email_branding);
  return {
    workspaceId: ws.id,
    slug: ws.slug,
    name: row.name,
    welcome: row.welcome ?? DEFAULT_WELCOME,
    helpEmail: row.help_email,
    sessionDays: row.session_days,
    sharedComputers: row.shared_computers,
    open: row.enabled && (entitlements.respondent_portal || inGrace),
    basePath: "domainId" in ref ? "/portal" : `/portal/${ws.slug}`,
    whiteLabel: white !== null,
    logoUrl: white?.logoUrl ?? branding.logoUrl ?? null,
    accent: white?.colours.primary ?? branding.accentColor ?? null,
    initials: initialsOf(row.name),
  };
}

// --- signing in ------------------------------------------------------------------

export type PortalDeps = { send?: Send | null; now?: Date; padMs?: number };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** True when the email has a completed response on one of the portal's forms. */
export async function hasResponses(
  admin: Client,
  workspaceId: string,
  email: string,
): Promise<boolean> {
  const forms = await portalFormIds(admin, workspaceId);
  if (forms.length === 0) return false;
  const { data } = await admin
    .from("responses")
    .select("id")
    .in("form_id", forms)
    .eq("identity_email", normaliseEmail(email))
    .eq("status", "completed")
    .eq("is_preview", false)
    .limit(1);
  return (data ?? []).length > 0;
}

/** The portal's forms that are live: not deleted or in Trash. */
export async function portalFormIds(
  admin: Client,
  workspaceId: string,
): Promise<string[]> {
  const { data } = await admin
    .from("portal_forms")
    .select("form_id, forms!inner(deleted_at)")
    .eq("workspace_id", workspaceId)
    .is("forms.deleted_at", null);
  return (data ?? []).map((r) => r.form_id);
}

export type CodeRequest = { ok: true } | { ok: false; status: number; message: string };

/**
 * "Email me a code". The page says the same whatever happens, and the
 * reply takes 600 ms either way, so it never says who has sent forms. A
 * code goes only to an email with responses here; a new one cancels the
 * last, and one a minute at most.
 */
export async function requestCode(
  admin: Client,
  portal: Portal,
  rawEmail: string,
  ip: string,
  deps: PortalDeps = {},
): Promise<CodeRequest> {
  const started = Date.now();
  const pad = async <T>(value: T): Promise<T> => {
    const wait = (deps.padMs ?? 600) - (Date.now() - started);
    if (wait > 0) await sleep(wait);
    return value;
  };
  const email = normaliseEmail(rawEmail);
  const hash = emailHash(email);
  const [byEmail, byIp, byWorkspace] = await Promise.all([
    hitRateLimit(
      admin,
      `portal-code:${portal.workspaceId}:${hash.slice(0, 24)}`,
      5,
      3_600_000,
    ),
    hitRateLimit(admin, `portal-code-ip:${ip}`, 20, 3_600_000),
    hitRateLimit(admin, `portal-code-ws:${portal.workspaceId}`, 200, 3_600_000),
  ]);
  if (!byEmail.allowed || !byIp.allowed || !byWorkspace.allowed) {
    return pad({
      ok: false,
      status: 429,
      message: "Too many codes asked for. Try again in 15 minutes.",
    });
  }
  if (!portal.open) return pad({ ok: true });
  if (!(await hasResponses(admin, portal.workspaceId, email))) return pad({ ok: true });
  const now = deps.now ?? new Date();
  const { data: last } = await admin
    .from("portal_codes")
    .select("created_at")
    .eq("workspace_id", portal.workspaceId)
    .eq("email_hash", hash)
    .is("used_at", null)
    .is("cancelled_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (
    last &&
    now.getTime() - new Date(last.created_at).getTime() < RESEND_SECONDS * 1000
  ) {
    return pad({ ok: true });
  }
  await admin
    .from("portal_codes")
    .update({ cancelled_at: now.toISOString() })
    .eq("workspace_id", portal.workspaceId)
    .eq("email_hash", hash)
    .is("used_at", null)
    .is("cancelled_at", null);
  const code = newCode();
  const { error } = await admin.from("portal_codes").insert({
    workspace_id: portal.workspaceId,
    email_hash: hash,
    code_hash: code.hash,
    salt: code.salt,
    expires_at: new Date(now.getTime() + CODE_MINUTES * 60_000).toISOString(),
  });
  if (error) throw error;
  // The workspace's own mail server when it has one on (P3 spec 39), and
  // Haikuform's email whenever that server fails, so nobody is locked out.
  const send = deps.send === undefined ? routedSender(admin) : deps.send;
  if (send) {
    const { brand, fromName, from } = await workspaceEmailBrand(
      admin,
      portal.workspaceId,
    );
    await send({
      smtp: {
        workspaceId: portal.workspaceId,
        label: emailLabel("portal_code", [email]),
        alwaysDeliver: true,
      },
      to: [email],
      subject: `Your sign-in code for ${portal.name}`,
      html: renderEmailHtml({
        tag: "Code",
        tagColor: "#fde9e2",
        title: `Your code is ${code.code}`,
        body: `Enter it on ${portal.name}'s portal to see the forms you've sent. It works for ${CODE_MINUTES} minutes, once.`,
        fine: "If you didn't ask for this code, ignore this email. Nobody can sign in without it.",
        brand: brand ?? { name: portal.name },
      }),
      text: `Your sign-in code for ${portal.name} is ${code.code}. It works for ${CODE_MINUTES} minutes, once.\n\nIf you didn't ask for it, ignore this email.`,
      fromName: fromName ?? portal.name,
      from,
    });
  }
  return pad({ ok: true });
}

export type CodeCheck =
  | { ok: true; token: string; persistent: boolean; maxAgeSeconds: number }
  | { ok: false; status: number; message: string };

/** Checks a code; on a match opens a session and returns its cookie value. */
export async function checkCode(
  admin: Client,
  portal: Portal,
  input: {
    email: string;
    code: string;
    keep: boolean;
    token: { token: string; hash: string };
    ip: string | null;
    userAgent: string | null;
  },
): Promise<CodeCheck> {
  if (!portal.open) return { ok: false, status: 403, message: "This portal is closed." };
  // "Keep me signed in" off (or a shared computer): the browser forgets
  // the cookie when it closes, and the session lasts a day at most.
  const persistent = input.keep && !portal.sharedComputers;
  const days = persistent ? portal.sessionDays : 1;
  const { data, error } = await admin.rpc("portal_check_code", {
    p_workspace_id: portal.workspaceId,
    p_email: input.email,
    p_code: input.code,
    p_token_hash: input.token.hash,
    p_session_days: days,
    p_ip: input.ip ?? undefined,
    p_user_agent: input.userAgent?.slice(0, 400) ?? undefined,
  });
  if (error) throw error;
  const result = (data ?? [])[0];
  switch (result?.result) {
    case "ok":
      return {
        ok: true,
        token: input.token.token,
        persistent,
        maxAgeSeconds: days * 86_400,
      };
    case "wrong": {
      const left = result.tries_left;
      return {
        ok: false,
        status: 400,
        message: `That code isn't right. ${left} ${left === 1 ? "try" : "tries"} left.`,
      };
    }
    case "locked":
      return {
        ok: false,
        status: 400,
        message: "Too many wrong codes. Ask for a new one.",
      };
    case "expired":
      return {
        ok: false,
        status: 400,
        message: "That code has expired. We can send you a new one.",
      };
    default:
      return { ok: false, status: 400, message: "That code isn't right." };
  }
}

// --- sessions ------------------------------------------------------------------------

export type PortalSession = { id: string; email: string };

/**
 * The session behind a cookie, for this portal only: not expired, not
 * revoked, and on shared computers not idle for 24 hours. Touches
 * last_seen_at at most once a minute.
 */
export async function sessionFor(
  admin: Client,
  portal: Portal,
  token: string | undefined,
  now = new Date(),
): Promise<PortalSession | null> {
  if (!portal.open || !token || token.length < 20 || token.length > 100) return null;
  const { data: s } = await admin
    .from("portal_sessions")
    .select("id, email, expires_at, revoked_at, last_seen_at, workspace_id")
    .eq("token_hash", sha256(token))
    .maybeSingle();
  if (!s || s.workspace_id !== portal.workspaceId || s.revoked_at) return null;
  if (new Date(s.expires_at) <= now) return null;
  const idle = now.getTime() - new Date(s.last_seen_at).getTime();
  if (portal.sharedComputers && idle > SHARED_IDLE_MS) {
    await admin
      .from("portal_sessions")
      .update({ revoked_at: now.toISOString() })
      .eq("id", s.id);
    return null;
  }
  if (idle > 60_000) {
    await admin
      .from("portal_sessions")
      .update({ last_seen_at: now.toISOString() })
      .eq("id", s.id);
  }
  return { id: s.id, email: s.email };
}

/** Sign out here, or on every device for this email. */
export async function signOut(
  admin: Client,
  portal: Portal,
  session: PortalSession,
  everywhere: boolean,
): Promise<void> {
  const now = new Date().toISOString();
  const query = admin
    .from("portal_sessions")
    .update({ revoked_at: now })
    .eq("workspace_id", portal.workspaceId)
    .is("revoked_at", null);
  await (everywhere ? query.eq("email", session.email) : query.eq("id", session.id));
}
