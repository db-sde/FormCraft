/**
 * The staff portal's one map from an activity code to a sentence (bug
 * list HF-96): a customer's own activity reads "ana@… (owner) published
 * the form “Spring waitlist”" or "Haikuform staff viewed the workspace",
 * never `form.published` or "Someone staff workspace viewed". The audit
 * trail (events.ts) uses the same readable fallback for codes it has no
 * sentence for.
 */
import { knownAuditLabel } from "@/domains/audit/labels";
import { permissionLabel } from "./permission-labels";
import { planName } from "./format";

export type CustomerEvent = {
  at: string;
  action: string;
  outcome: string | null;
  actor_email: string | null;
  actor_role: string | null;
  form_title: string | null;
  target_email: string | null;
  /** user, api_key, system or staff (migration 170). */
  actor_type?: string | null;
  /** Why staff did it, as the customer sees it. */
  reason?: string | null;
  /** Plans, statuses and days, for the sentence. */
  details?: Record<string, unknown> | null;
};

const STAFF = "Haikuform staff";
const HAIKUFORM = "Haikuform";

function text(v: unknown): string {
  return v === null || v === undefined ? "" : String(v);
}

/** A plan's name, or "another plan" when the record doesn't say (never
 * "No plan"). */
export function planWord(id: unknown): string {
  return text(id) ? planName(text(id)) : "another plan";
}

/**
 * Any code in words, for codes with no sentence yet: "form.chat_style_changed"
 * → "form: chat style changed". Never the raw code, underscores or dots.
 */
export function readableAction(code: string): string {
  const [area = "", ...rest] = code.split(".");
  const what = rest.join(" ").replace(/_/g, " ").replace(/\s+/g, " ").trim();
  const where = area.replace(/_/g, " ").trim();
  if (!what) return where || "something";
  return where ? `${where}: ${what}` : what;
}

/** "made a change (form: chat style changed)", or for a refused
 * permission check, what the permission is: "was refused: read the
 * audit trail". */
export function fallbackWords(code: string, outcome?: string | null): string {
  if (outcome === "denied") {
    const permission = permissionLabel(code);
    const what = permission !== code ? lowerFirst(permission) : readableAction(code);
    return `was refused: ${what}`;
  }
  return `made a change (${readableAction(code)})${outcome === "failed" ? ", it failed" : ""}`;
}

/** "Published a form" → "published a form"; "API key…" stays. */
function lowerFirst(s: string): string {
  return /^[A-Z][a-z]/.test(s) ? s.charAt(0).toLowerCase() + s.slice(1) : s;
}

type Ctx = { e: CustomerEvent; form: string; to: string };
type Words = string | ((c: Ctx) => string);

const FORM_VERBS: Record<string, string> = {
  "form.published": "published",
  "form.unpublished": "unpublished",
  "form.deleted": "moved to Trash",
  "form.restored_from_trash": "restored from Trash",
  "form.deleted_forever": "deleted forever",
  "form.restored": "restored",
  "form.archived": "archived",
  "form.version_restored": "restored an earlier version of",
  "form.availability_changed": "changed when people can answer",
  "form.kiosk_changed": "changed kiosk mode on",
  "form.duplicate_blocking_changed": "changed duplicate blocking on",
  "form.response_edits_changed": "changed respondent edits on",
  "form.consent_certificates_changed": "changed consent certificates on",
  "form.chat_style_changed": "changed the style or chat agent of",
  "form.password_set": "set a password on",
  "form.password_removed": "removed the password from",
  "form.test_responses_cleared": "cleared the test responses of",
  "custom_code.changed": "changed the custom code on",
  "response.edit_link_reissued": "made a new edit link for a response on",
  "response.edits_stopped": "stopped edits to a response on",
  "form.seo_changed": "changed the link preview of",
  "form.captcha_changed": "changed spam protection on",
  "export.responses": "exported the responses of",
  "response.deleted": "deleted a response to",
  "response.answer_corrected": "corrected an answer on",
  "experiment.started": "started an A/B test on",
  "experiment.stopped": "stopped an A/B test on",
};

/** Things a person in the workspace did, without a form in them. */
const PLAIN: Record<string, string> = {
  "auth.signed_in": "signed in",
  "auth.signed_out": "signed out",
  "auth.sign_in_failed": "failed to sign in: wrong password",
  "member.invited": "invited a team member",
  "member.joined": "joined the workspace",
  "member.left": "left the workspace",
  "member.removed": "removed a team member",
  "member.role_changed": "changed a team member's role",
  "member.invite_blocked": "tried to invite someone from another email domain (blocked)",
  "invitation.revoked": "revoked an invitation",
  "integration.connected": "connected an app",
  "integration.disconnected": "disconnected an app",
  "integration.secret_rotated": "rotated a webhook secret",
  "integration.secret_revealed": "viewed a webhook secret",
  "integration.headers_changed": "changed webhook headers",
  "api_key.created": "created an API key",
  "api_key.revoked": "revoked an API key",
  "api.hook_created": "added an API hook",
  "api.hook_deleted": "removed an API hook",
  "domain.added": "added a custom domain",
  "domain.verified": "verified a custom domain",
  "domain.removed": "removed a custom domain",
  "billing.checkout_started": "started checkout",
  "billing.subscription_changed": "changed their subscription",
  "billing.subscription_cancelled": "cancelled their subscription",
  "plan.changed": "changed the plan",
  "payment.refunded": "refunded a payment",
  "retention.changed": "changed how long responses are kept",
  "security.sso_changed": "changed single sign-on",
  "security.scim_token_created": "created a SCIM token",
  "security.scim_token_revoked": "revoked a SCIM token",
  "permissions.changed": "changed team permissions",
  "template.created": "saved a template",
  "template.deleted": "deleted a template",
  "email_template.saved": "saved an email template",
  "email_template.reset": "reset an email template",
  "brand_theme.saved": "saved a brand theme",
  "brand_theme.deleted": "deleted a brand theme",
  "brand_kit.file_added": "added a picture to the brand kit",
  "brand_kit.file_removed": "removed a picture from the brand kit",
  "brand_kit.file_replaced": "replaced a brand kit file everywhere",
  "brand_kit.shared": "changed who sees a brand kit item",
  "form.moved": "moved a form between workspaces",
  "block.created": "created a saved block",
  "block.deleted": "deleted a saved block",
  "block.archived": "archived a saved block",
  "block.restored": "restored a saved block",
  "block.version_published": "published a saved block",
  "privacy.data_exported": "exported a person's data",
  "privacy.data_deleted": "deleted a person's data",
  "export.leads": "exported contacts",
  "agency.handover_accepted": "accepted a handover",
};

const STATUS_WORDS: Record<string, string> = {
  suspended: "suspended the workspace",
  restricted: "restricted the workspace",
  active: "restored the workspace",
};

/** What Haikuform (its staff, or a scheduled job) did to the workspace:
 * who to name, and the words. */
const BY_HAIKUFORM: Record<string, { who: string; words: Words }> = {
  "staff.workspace_viewed": { who: STAFF, words: "viewed the workspace" },
  "staff.responses_viewed": {
    who: STAFF,
    words: ({ e }) =>
      `opened the workspace's responses${e.reason ? ` (reason: “${e.reason}”)` : ""}`,
  },
  "support.status_changed": {
    who: STAFF,
    words: ({ to }) => STATUS_WORDS[to] ?? "changed the workspace's status",
  },
  "support.plan_changed": {
    who: STAFF,
    words: ({ to }) => (to ? `changed the plan to ${planWord(to)}` : "changed the plan"),
  },
  "support.trial_started": {
    who: STAFF,
    words: ({ e, to }) => {
      const days = Number(e.details?.days);
      return `started a ${Number.isFinite(days) && days > 0 ? `${days}-day ` : ""}${to ? `${planWord(to)} ` : ""}trial`;
    },
  },
  "support.trial_ended": {
    who: HAIKUFORM,
    words: ({ to }) => `ended the trial${to ? `: back to ${planWord(to)}` : ""}`,
  },
  "support.trial_converted": {
    who: HAIKUFORM,
    words: ({ to }) =>
      `ended the trial: they pay, so ${to ? planWord(to) : "their plan"} stays`,
  },
  "support.form_paused": { who: STAFF, words: ({ form }) => `paused ${form}` },
  "support.form_resumed": { who: STAFF, words: ({ form }) => `resumed ${form}` },
  "support.custom_code_off": {
    who: STAFF,
    words: ({ form }) => `turned custom code off for ${form}`,
  },
  "support.custom_code_on": {
    who: STAFF,
    words: ({ form }) => `turned custom code back on for ${form}`,
  },
  "support.privacy_erased": {
    who: STAFF,
    words: "erased a person's data for a privacy request",
  },
  // Agency on or off comes with the plan staff set (round-three retest).
  "agency.started": { who: HAIKUFORM, words: "set up the agency" },
  "agency.ended": { who: HAIKUFORM, words: "ended the agency" },
  "agency.client_released": {
    who: HAIKUFORM,
    words: "made this client workspace its own, on the Free plan",
  },
  // Codes the staff side uses, in case one reaches a customer's log.
  "workspace.plan": { who: STAFF, words: "changed the plan" },
  "workspace.status": { who: STAFF, words: "changed the workspace's status" },
  "plan.update": { who: STAFF, words: "changed the limits of the workspace's plan" },
  "privacy.erase": { who: STAFF, words: "erased a person's data" },
  "message.send": { who: STAFF, words: "sent the owners a notice" },
  "ai.settings": { who: STAFF, words: "changed AI settings" },
  "retention.purged": {
    who: HAIKUFORM,
    words: "deleted old responses, as the workspace's retention setting asks",
  },
  "smtp.failing": { who: "The mail server", words: "stopped sending" },
  "smtp.working": { who: "The mail server", words: "is sending again" },
};

/** Codes whose words already say it didn't work. */
const SAYS_OUTCOME = new Set(["auth.sign_in_failed", "member.invite_blocked"]);

/** Who did it: "ana@… (owner)", "Haikuform staff", "An API key". */
function actorOf(e: CustomerEvent): string {
  const by = BY_HAIKUFORM[e.action];
  if (by) return by.who;
  if (e.actor_type === "staff") return STAFF;
  if (e.actor_type === "system") return HAIKUFORM;
  if (e.actor_type === "api_key")
    return e.actor_email ? `${e.actor_email} (API key)` : "An API key";
  if (e.actor_email)
    return `${e.actor_email}${e.actor_role ? ` (${e.actor_role.replace(/_/g, " ")})` : ""}`;
  return "Someone";
}

export function customerSentence(e: CustomerEvent): { actor: string; text: string } {
  const form = e.form_title ? `the form “${e.form_title}”` : "a form";
  const ctx: Ctx = {
    e,
    form,
    to: text(e.details?.to ?? e.details?.status),
  };
  const by = BY_HAIKUFORM[e.action];
  const known = knownAuditLabel(e.action);
  let words: string;
  let explained = SAYS_OUTCOME.has(e.action);
  if (by) words = typeof by.words === "string" ? by.words : by.words(ctx);
  else if (FORM_VERBS[e.action]) words = `${FORM_VERBS[e.action]} ${form}`;
  else if (PLAIN[e.action]) words = PLAIN[e.action]!;
  else if (known) words = lowerFirst(known);
  else {
    words = fallbackWords(e.action, e.outcome);
    explained = true;
  }
  if (e.target_email && /^member\.|^invitation\./.test(e.action))
    words += ` (${e.target_email})`;
  if (!explained && e.outcome === "denied") words += " (refused)";
  else if (!explained && e.outcome === "failed") words += " (it failed)";
  return { actor: actorOf(e), text: words };
}
