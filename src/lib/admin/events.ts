/**
 * Audit records in plain words (admin handoff §5.7): one map from action
 * code to sentence, a type pill, and the before/after rows. A code with
 * no template falls back to the code in words ("Form deleted").
 */
import { show, label as entitlementLabel, type Values } from "./entitlements";
import { humanize, type Tone } from "./format";
import { actionLabel, roleLabel, type DiffRow } from "./requests";
import { fallbackWords, planWord as planName } from "./customer-events";

export type AuditEntry = {
  id: number;
  at: string;
  action: string;
  outcome: string;
  reason: string | null;
  target_type: string | null;
  target_id: string | null;
  workspace_id: string | null;
  workspace_name?: string | null;
  staff_name: string | null;
  actor_email: string | null;
  target_staff_name?: string | null;
  target_form_title?: string | null;
  /** For rows about a notice (migration 111, QA AD24-08). */
  target_message_subject?: string | null;
  target_message_audience?: string | null;
  details: Record<string, unknown> | null;
  is_view?: boolean;
};

/** Words, with the workspace (when there is one) as a link. */
export type Part = string | { text: string; href: string };

export type Described = {
  actor: string;
  parts: Part[];
  type: { label: string; tone: Tone };
  rows: DiffRow[];
};

const TYPES: Record<string, { label: string; tone: Tone }> = {
  plan: { label: "Plan", tone: "info" },
  signin: { label: "Sign-in", tone: "warn" },
  approval: { label: "Approval", tone: "good" },
  form: { label: "Form", tone: "neutral" },
  switch: { label: "Switch", tone: "bad" },
  job: { label: "Job", tone: "neutral" },
  staff: { label: "Staff", tone: "info" },
  customer: { label: "Customer", tone: "warn" },
  privacy: { label: "Privacy", tone: "info" },
  notice: { label: "Notice", tone: "neutral" },
  ai: { label: "AI", tone: "info" },
  view: { label: "View", tone: "neutral" },
  refused: { label: "Refused", tone: "bad" },
};

const FLAG_NAME: Record<string, string> = {
  form_archiving: "form archiving",
  link_preview_seo: "custom link previews",
  api_free: "the API on the Free plan",
  font_library: "the font library",
  email_templates: "email templates",
  checkout: "checkout",
  custom_code: "custom code and HTML blocks",
};

const WHY: Record<string, string> = {
  not_permitted: "their role can't",
  no_second_factor: "no authenticator code yet",
  step_up_required: "needed a fresh code",
  session_idle: "the session had timed out",
  session_expired: "the session had ended",
  not_active_staff: "not an active staff account",
  wrong_codes: "too many wrong codes",
  too_many: "too many attempts",
};

const PRIVACY_TYPE: Record<string, string> = {
  access: "see their data",
  erasure: "erase their data",
  rectification: "correct their data",
};

function text(v: unknown): string {
  return v === null || v === undefined ? "" : String(v);
}

function typeOf(e: AuditEntry): keyof typeof TYPES {
  const a = e.action;
  if (e.is_view) return "view";
  if (e.outcome === "denied" && !a.startsWith("staff.")) return "refused";
  if (/^staff\.(sign_in|sign_out|step_up|locked_out|new_ip|session_expired)$/.test(a))
    return "signin";
  if (a.startsWith("change.")) {
    const kind = text(e.details?.action);
    return a === "change.requested" && /plan/.test(kind) ? "plan" : "approval";
  }
  if (a === "workspace.plan" || a === "plan.update" || a.startsWith("workspace.trial_"))
    return "plan";
  if (a === "workspace.status") return "customer";
  if (a.startsWith("feature.")) return "switch";
  if (a.startsWith("form.")) return "form";
  if (a.startsWith("staff.")) return "staff";
  if (a.startsWith("privacy.")) return "privacy";
  if (a.startsWith("message.")) return "notice";
  if (a.startsWith("ai.")) return "ai";
  if (a.startsWith("ops.") || a.startsWith("system.")) return "job";
  if (a.startsWith("customer")) return "customer";
  return "job";
}

/** What a request asked for, as a phrase: "change Acme to Pro". */
function askedFor(e: AuditEntry, ws: Part[]): Part[] {
  const d = e.details ?? {};
  const p = (d.payload ?? {}) as Record<string, unknown>;
  switch (text(d.action)) {
    case "workspace.plan":
      return p.trial_days !== undefined
        ? [
            `start a ${text(p.trial_days)}-day ${planName(text(p.plan_id))} trial for `,
            ...ws,
          ]
        : ["change ", ...ws, ` to ${planName(text(p.plan_id))}`];
    case "workspace.status": {
      const verb = { suspended: "suspend ", restricted: "restrict ", active: "restore " }[
        text(p.status)
      ];
      return [verb ?? "change the status of ", ...ws];
    }
    case "staff.set_role":
      return [
        `change ${e.target_staff_name ?? "a staff member"}'s role to ${roleLabel(p.role)}`,
      ];
    case "staff.add":
      return [`add ${text(p.display_name) || "someone"} as ${roleLabel(p.role)}`];
    case "staff.disable":
      return [`turn off ${e.target_staff_name ?? "a staff member"}'s access`];
    case "staff.enable":
      return [`turn ${e.target_staff_name ?? "a staff member"}'s access back on`];
    case "plan.update":
      return [`change the ${planName(text(e.target_id))} plan's limits`];
    case "ai.settings":
      return ["change AI settings"];
    case "privacy.erase":
      return ["erase a person's data"];
    case "message.send":
      return ["send a customer notice"];
    default:
      return [`make a change (${actionLabel(text(d.action)).toLowerCase()})`];
  }
}

function overrideRows(values: Values | undefined): DiffRow[] {
  return Object.entries(values ?? {}).map(([key, value]) => ({
    label: entitlementLabel(key),
    after: show(key, value),
  }));
}

/** "a drill", "an email outage": the article that reads right. */
function withA(word: string): string {
  return `${/^[aeiou]/i.test(word) ? "an" : "a"} ${word}`;
}

export function describe(e: AuditEntry): Described {
  const d = e.details ?? {};
  const kind = typeOf(e);
  const system = !e.staff_name && !e.actor_email && !d.email;
  const actor = e.staff_name ?? e.actor_email ?? (text(d.email) || "System");
  const ws: Part[] = e.workspace_id
    ? [
        {
          text: e.workspace_name ?? "a workspace",
          href: `/admin/customers/${e.workspace_id}`,
        },
      ]
    : [];
  const target = e.target_staff_name ?? "a staff member";
  const label = actionLabel(text(d.action)).toLowerCase();
  const aLabel = withA(label);
  let parts: Part[];
  let rows: DiffRow[] = [];

  switch (e.action) {
    case "staff.sign_in":
      parts =
        e.outcome === "succeeded"
          ? [d.step === "password" ? "entered their password" : "signed in"]
          : e.outcome === "failed"
            ? [
                d.step === "code"
                  ? "entered a wrong authenticator code"
                  : "entered a wrong password",
              ]
            : [`couldn't sign in (${WHY[text(d.why)] ?? text(d.why)})`];
      break;
    case "staff.sign_out":
      parts = [
        d.why === "cancelled_sign_in"
          ? "cancelled a half-finished sign-in"
          : d.sessions === "all"
            ? "signed out everywhere"
            : "signed out",
      ];
      break;
    case "staff.step_up":
      parts = ["confirmed with a fresh authenticator code"];
      break;
    case "staff.locked_out":
      parts = [`was locked out (${WHY[text(d.why)] ?? "too many attempts"})`];
      break;
    case "staff.new_ip":
      parts = ["signed in from a new address"];
      if (d.ip) rows = [{ label: "Address", after: text(d.ip) }];
      break;
    // A sign-in that timed out or ran its 12 hours: not a refusal (bug
    // list HF-05), whatever the row's outcome says.
    case "staff.session_expired":
      parts = [
        d.why === "session_idle"
          ? "was signed out (session ended: idle for 30 minutes)"
          : "was signed out (session ended)",
      ];
      break;
    case "staff.bootstrap":
      parts = ["became the first owner"];
      break;
    case "staff.add":
      parts = [`added ${target} as ${roleLabel(d.role)}`];
      break;
    case "staff.set_role":
      parts = [`changed ${target}'s role to ${roleLabel(d.role)}`];
      rows = [{ label: "Role", after: roleLabel(d.role) }];
      break;
    case "staff.disable":
      parts = [`turned off ${target}'s staff access`];
      break;
    case "staff.enable":
      parts = [`turned ${target}'s staff access back on`];
      break;
    case "staff.invited":
      parts = [`invited ${text(d.email)} as ${roleLabel(d.role)}`];
      break;
    case "staff.invite_revoked":
      parts = [`revoked the invite for ${text(d.email)}`];
      break;
    case "staff.invite_accepted":
      parts = [`joined the staff as ${roleLabel(d.role)}`];
      break;
    case "staff.access_reviewed":
      parts = [`recorded the access review (${text(d.staff)} people)`];
      break;
    case "change.requested":
      parts =
        e.outcome === "succeeded"
          ? ["asked to ", ...askedFor(e, ws)]
          : [
              "couldn't ask to ",
              ...askedFor(e, ws),
              ` (${humanize(text(d.why) || "refused").toLowerCase()})`,
            ];
      if (text(d.action) === "workspace.plan")
        rows = overrideRows(((d.payload ?? {}) as { overrides?: Values }).overrides);
      break;
    case "change.approved":
      parts = [`approved ${aLabel} request`];
      break;
    case "change.rejected":
      parts = [`declined ${aLabel} request`];
      break;
    case "change.emergency_approved":
      parts = [`approved ${aLabel} request as an emergency`];
      break;
    case "change.withdrawn":
      parts = [`withdrew ${aLabel} request`];
      break;
    case "change.expired":
      parts = [`let ${aLabel} request expire, nobody approved it`];
      break;
    case "change.apply_note":
      parts = [`added a note when carrying out ${aLabel} request`];
      break;
    case "change.decided":
      parts = [`couldn't decide ${aLabel} request`];
      break;
    case "workspace.plan":
      parts =
        d.trial_days !== undefined
          ? [
              `started a ${text(d.trial_days)}-day ${planName(text(d.plan_id))} trial for `,
              ...ws,
            ]
          : ["changed the plan of ", ...ws, ` to ${planName(text(d.plan_id))}`];
      rows = overrideRows(d.overrides as Values);
      break;
    case "workspace.trial_ended":
      parts = ["ended the trial of ", ...ws, `: back to ${planName(text(d.to))}`];
      break;
    case "workspace.trial_converted":
      parts = [
        "ended the trial of ",
        ...ws,
        `: they pay, so ${planName(text(d.to))} stays`,
      ];
      break;
    case "workspace.status":
      parts =
        d.status === "active"
          ? ["restored ", ...ws]
          : [d.status === "suspended" ? "suspended " : "restricted ", ...ws];
      break;
    case "plan.update": {
      parts = [`changed the ${planName(text(e.target_id))} plan's limits`];
      // Newer entries keep only what changed, with what it was (PN-6).
      const before = d.before as Values | undefined;
      rows = before
        ? Object.entries((d.entitlements ?? {}) as Values).map(([key, value]) => ({
            label: entitlementLabel(key),
            before: show(key, before[key]),
            after: show(key, value),
          }))
        : overrideRows(d.entitlements as Values);
      break;
    }
    case "ai.settings": {
      parts = [
        e.target_id === "*" || !e.target_id
          ? "changed the AI settings for every feature"
          : `changed the AI settings for ${text(e.target_id).replace(/_/g, " ")}`,
      ];
      const before = (d.before ?? {}) as Record<string, unknown>;
      const after = (d.after ?? {}) as Record<string, unknown>;
      rows = Object.keys(after)
        .filter(
          (k) =>
            k !== "feature" && JSON.stringify(before[k]) !== JSON.stringify(after[k]),
        )
        .map((k) => ({
          label: humanize(k),
          before: text(before[k]) || "None",
          after: text(after[k]) || "None",
        }));
      break;
    }
    case "ai.paused":
      parts = ["paused AI for everyone"];
      break;
    case "ai.viewed":
      parts = ["opened AI"];
      break;
    case "customer.viewed":
      parts = ["opened ", ...ws];
      break;
    case "customers.searched":
      parts = [`searched customers for “${text(d.query)}”`];
      break;
    case "customers.listed":
      parts = [
        d.query ? `listed customers matching “${text(d.query)}”` : "listed customers",
      ];
      break;
    case "customers.exported":
      parts = [`exported ${text(d.rows)} customers to a CSV file`];
      break;
    case "form.paused":
    case "form.resumed":
    case "form.previewed":
      parts = [
        `${e.action.slice("form.".length)} the form “${e.target_form_title ?? (text(d.title) || "a form")}”`,
        ...(ws.length ? [" in ", ...ws] : []),
      ];
      if (e.action === "form.paused" && d.message)
        rows = [{ label: "Note to the owners", after: text(d.message) }];
      break;
    case "form.custom_code_off":
    case "form.custom_code_on":
      parts = [
        `turned custom code ${e.action.endsWith("_off") ? "off" : "back on"} for the form “${e.target_form_title ?? (text(d.title) || "a form")}”`,
        ...(ws.length ? [" in ", ...ws] : []),
      ];
      break;
    case "custom_code.flag_reviewed":
      parts = [
        `reviewed flagged custom code (${text(d.pattern)}) on “${e.target_form_title ?? "a form"}”`,
        ...(ws.length ? [" in ", ...ws] : []),
      ];
      break;
    case "form.viewed":
      parts = [
        `opened the form “${e.target_form_title ?? "a form"}”`,
        ...(ws.length ? [" in ", ...ws] : []),
      ];
      break;
    case "reports.forms_listed":
      parts = [d.query ? `listed forms matching “${text(d.query)}”` : "listed forms"];
      break;
    case "reports.usage_viewed":
      parts = ["opened Usage"];
      break;
    case "reports.resources_viewed":
      parts = ["opened resource usage"];
      break;
    case "reports.home_viewed":
      parts = ["opened Home"];
      break;
    case "feature.enabled":
    case "feature.disabled":
    case "feature.cleared": {
      const name = FLAG_NAME[text(e.target_id)] ?? text(e.target_id).replace(/_/g, " ");
      const where: Part[] = ws.length ? [" for ", ...ws] : [" for everyone"];
      parts =
        e.action === "feature.cleared"
          ? [`put ${name} back to the platform setting`, ...where]
          : [`turned ${name} ${e.action === "feature.enabled" ? "on" : "off"}`, ...where];
      rows = [
        {
          label: humanize(name),
          after:
            e.action === "feature.cleared"
              ? "Platform setting"
              : e.action === "feature.enabled"
                ? "On"
                : "Off",
        },
      ];
      break;
    }
    case "ops.drill_recorded":
      parts = [
        `recorded ${withA(humanize(text(d.kind)).toLowerCase())} drill (${d.succeeded ? "passed" : "failed"})`,
      ];
      break;
    case "ops.restore_test_recorded":
      parts = [`recorded a restore drill (${d.succeeded ? "it worked" : "it failed"})`];
      break;
    case "ops.sentry_test_sent":
      parts = ["sent a test error to Sentry"];
      break;
    case "ops.alert_acknowledged":
      parts = ["marked an alert as expected"];
      break;
    case "message.drafted":
      parts = [
        `drafted ${withA(text(d.kind))} notice${noticeName(e)} for ${text(d.recipients)} owner${d.recipients === 1 ? "" : "s"}${noticeFor(e)}`,
      ];
      break;
    case "message.send":
      parts =
        e.outcome === "succeeded"
          ? [
              `sent a ${text(d.kind)} notice${noticeName(e)} to ${text(d.recipients)} owner${d.recipients === 1 ? "" : "s"}${noticeFor(e)}`,
            ]
          : ["couldn't send a notice (it needs an approved request)"];
      break;
    case "message.cancelled":
      parts = [`cancelled the notice${noticeName(e)}${noticeFor(e)}`];
      break;
    case "privacy.opened":
      parts = [
        `logged a privacy request (${PRIVACY_TYPE[text(d.type)] ?? (humanize(text(d.type)).toLowerCase() || "no type")})`,
      ];
      break;
    case "privacy.verified":
      parts = ["confirmed who sent a privacy request"];
      break;
    case "privacy.searched":
      parts = ["searched for a person's data"];
      break;
    case "privacy.exported":
      parts = ["exported a person's data"];
      break;
    case "privacy.erase":
      parts =
        e.outcome === "succeeded"
          ? [`erased a person's data (${text(d.responses)} responses)`]
          : ["couldn't erase a person's data (it needs an approved request)"];
      break;
    case "privacy.completed":
      parts = ["closed a privacy request as done"];
      break;
    case "privacy.rejected":
      parts = ["closed a privacy request as refused"];
      break;
    case "customer.responses_opened":
      parts = ["opened the responses of ", ...(ws.length ? ws : ["a workspace"])];
      break;
    case "customer.responses_read":
      parts = [
        `read the responses to “${e.target_form_title ?? "a form"}”`,
        ...(ws.length ? [" in ", ...ws] : []),
      ];
      break;
    case "site.submission_handled":
      parts = [
        `marked a website message as handled${d.kind ? ` (${text(d.kind)})` : ""}`,
      ];
      break;
    case "site.submission_reopened":
      parts = ["reopened a website message"];
      break;
    case "audit.exported":
      parts = [`exported the audit trail (${text(d.rows) || "0"} entries)`];
      break;
    case "privacy.viewed":
      parts = ["opened a privacy request"];
      break;
    default:
      // Never the raw code: words, with why it was refused (HF-96).
      parts = [
        `${fallbackWords(e.action, e.outcome)}${
          e.outcome === "denied" && d.why
            ? ` (${WHY[text(d.why)] ?? humanize(text(d.why)).toLowerCase()})`
            : ""
        }`,
      ];
  }
  return {
    actor: system ? "System" : actor,
    parts,
    type: TYPES[kind]!,
    rows,
  };
}

/** A sentence as plain text (for titles and tests). */
export function sentence(e: AuditEntry): string {
  const { actor, parts } = describe(e);
  return `${actor} ${parts.map((p) => (typeof p === "string" ? p : p.text)).join("")}`;
}

/** “Subject”, when the row is about a notice the feed could find. */
function noticeName(e: AuditEntry) {
  return e.target_message_subject ? ` “${e.target_message_subject}”` : "";
}
/** Who a notice was for: " (to QA Business)". */
function noticeFor(e: AuditEntry) {
  return e.target_message_audience ? ` (to ${e.target_message_audience})` : "";
}
