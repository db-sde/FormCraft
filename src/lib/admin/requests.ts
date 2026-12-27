/**
 * Change requests in words (admin handoff §5.5): a title ("Change
 * Northwind Studio to Business"), a risk level, and a before/after row
 * for every value it changes. Pure: the Approvals page, the audit trail
 * and tests share it.
 */
import { show, changedKeys, label, type Values } from "./entitlements";
import { planName, usd, type Tone } from "./format";

export const ROLE_LABEL: Record<string, string> = {
  owner: "Owner",
  admin: "Admin",
  support: "Support",
  billing: "Billing",
  privacy: "Privacy",
  read_only: "Read only",
  support_responses: "Support (with responses)",
  engineer: "Engineer",
};

export function roleLabel(role: unknown): string {
  return ROLE_LABEL[String(role)] ?? String(role ?? "");
}

export const ACTION_LABEL: Record<string, string> = {
  "staff.add": "Add staff",
  "staff.set_role": "Role change",
  "staff.disable": "Disable staff",
  "staff.enable": "Re-enable staff",
  "staff.invite": "Staff invite",
  "workspace.status": "Account status",
  "workspace.plan": "Plan change",
  "plan.update": "Plan limits",
  "ai.settings": "AI settings",
  "privacy.erase": "Data erasure",
  "message.send": "Customer notice",
};

export function actionLabel(action: string): string {
  return ACTION_LABEL[action] ?? action;
}

export type DiffRow = { label: string; before?: string; after: string };

export type RequestLike = {
  action: string;
  target_type: string;
  target_id: string;
  target_email?: string | null;
  payload: Record<string, unknown>;
  context?: {
    target_name?: string | null;
    before?: Record<string, unknown> | null;
    after?: Record<string, unknown> | null;
  } | null;
};

function targetName(r: RequestLike): string {
  return (
    r.context?.target_name ??
    r.target_email ??
    (r.target_type === "workspace" ? "this workspace" : r.target_id)
  );
}

const STATUS_VERB: Record<string, string> = {
  suspended: "Suspend",
  restricted: "Restrict",
  active: "Restore",
};

const AI_FIELD: Record<string, string> = {
  enabled: "Turned on",
  model: "Model",
  max_tokens: "Longest reply (tokens)",
  daily_ceiling_usd: "Daily spending cap",
};

function aiValue(key: string, value: unknown): string {
  if (value === null || value === undefined)
    return key === "model" ? "Default" : key === "daily_ceiling_usd" ? "No cap" : "None";
  if (key === "enabled") return value ? "On" : "Off";
  if (key === "daily_ceiling_usd") return `${usd(Number(value))} a day`;
  if (typeof value === "number") return value.toLocaleString("en-US");
  return String(value);
}

/** An approval note as shown. Skipping the second person adds
 * "EMERGENCY: " to the reason; typed there as well, it's said once
 * (round-three retest). */
export function decisionNote(note: string): string {
  return note.replace(/^(?:EMERGENCY:\s*){2,}/i, "EMERGENCY: ");
}

/** "Change Northwind Studio to Business", "Change Priya's role to Admin". */
export function requestTitle(r: RequestLike): string {
  const name = targetName(r);
  const p = r.payload;
  switch (r.action) {
    case "workspace.plan": {
      const to =
        (r.context?.after?.plan_name as string) ?? planName(String(p.plan_id ?? ""));
      const from = r.context?.before?.plan_id;
      if (p.trial_days !== undefined) {
        const days = Number(p.trial_days);
        return `${from === p.plan_id ? "Extend" : "Start"} a ${days}-day ${to} trial for ${name}`;
      }
      return from === p.plan_id ? `Change ${name}'s limits` : `Change ${name} to ${to}`;
    }
    case "workspace.status":
      return `${STATUS_VERB[String(p.status)] ?? "Change"} ${name}`;
    case "staff.set_role": {
      // "Make Test 2 a Support" read wrong (retest N-13).
      return `Change ${name}'s role to ${roleLabel(p.role)}`;
    }
    case "staff.add":
      return `Add ${String(p.display_name ?? name)} as ${roleLabel(p.role)}`;
    case "staff.disable":
      return `Turn off ${name}'s staff access`;
    case "staff.enable":
      return `Turn ${name}'s staff access back on`;
    case "staff.invite":
      return `Invite ${String(p.display_name ?? p.email ?? "")} as ${roleLabel(p.role)}`;
    case "plan.update":
      return `Change the ${name} plan's limits`;
    case "ai.settings":
      return r.target_id === "*"
        ? "Change AI settings for every feature"
        : `Change AI settings for ${r.target_id.replace(/_/g, " ")}`;
    case "privacy.erase":
      return `Erase the data of ${String(p.email ?? "a person")}`;
    case "message.send":
      return `Send the notice “${String(p.subject ?? "")}”`;
    default:
      return `${actionLabel(r.action)}: ${name}`;
  }
}

/** High for anything that locks people out, removes data or reaches
 * every customer; medium for the rest. */
export function requestRisk(r: RequestLike): { label: string; tone: Tone } {
  const p = r.payload;
  const high =
    r.action === "privacy.erase" ||
    r.action === "plan.update" ||
    r.action === "message.send" ||
    r.action === "staff.disable" ||
    (r.action === "workspace.status" && p.status === "suspended") ||
    (r.action === "ai.settings" && r.target_id === "*") ||
    (["staff.add", "staff.set_role", "staff.invite"].includes(r.action) &&
      ["owner", "admin"].includes(String(p.role)));
  return high
    ? { label: "High risk", tone: "bad" }
    : { label: "Medium risk", tone: "warn" };
}

function entitlementRows(before: Values, after: Values): DiffRow[] {
  return changedKeys(before, after).map((key) => ({
    label: label(key),
    before: show(key, before[key]),
    after: show(key, after[key]),
  }));
}

/** Every value the request changes, as it stands now and after. */
export function requestDiff(r: RequestLike): DiffRow[] {
  const p = r.payload;
  const before = r.context?.before ?? {};
  switch (r.action) {
    case "workspace.plan": {
      const after = r.context?.after ?? {};
      const rows: DiffRow[] = [];
      if (before.plan_id !== after.plan_id)
        rows.push({
          label: "Plan",
          before: planName(String(before.plan_id ?? ""), before.plan_name as string),
          after: planName(String(p.plan_id ?? ""), after.plan_name as string),
        });
      if (p.trial_days !== undefined)
        rows.push({
          label: "Trial",
          after: `${Number(p.trial_days)} ${Number(p.trial_days) === 1 ? "day" : "days"}, then back to the plan before, unless they start paying`,
        });
      if (before.monthly_usd !== after.monthly_usd && after.monthly_usd !== undefined)
        rows.push({
          label: "List price",
          before: `${usd(Number(before.monthly_usd))} a month`,
          after: `${usd(Number(after.monthly_usd))} a month`,
        });
      rows.push(
        ...entitlementRows(
          (before.effective ?? {}) as Values,
          (after.effective ?? {}) as Values,
        ),
      );
      if (rows.length === 0 && p.overrides)
        rows.push(
          ...Object.entries(p.overrides as Values).map(([key, value]) => ({
            label: label(key),
            after: show(key, value),
          })),
        );
      return rows;
    }
    case "workspace.status": {
      const rows: DiffRow[] = [
        {
          label: "Status",
          before: before.status ? capital(String(before.status)) : undefined,
          after: capital(String(p.status ?? "")),
        },
      ];
      if (p.message)
        rows.push({ label: "Message to the customer", after: String(p.message) });
      return rows;
    }
    case "staff.set_role":
      return [
        {
          label: "Role",
          before: before.role ? roleLabel(before.role) : undefined,
          after: roleLabel(p.role),
        },
      ];
    case "staff.add":
      return [{ label: "Role", after: roleLabel(p.role) }];
    case "staff.disable":
      return [{ label: "Staff access", before: "On", after: "Off" }];
    case "staff.enable":
      return [{ label: "Staff access", before: "Off", after: "On" }];
    case "staff.invite":
      return [
        { label: "Email", after: String(p.email ?? "") },
        { label: "Role", after: roleLabel(p.role) },
      ];
    case "plan.update": {
      const now = (before.effective ?? {}) as Values;
      const next = { ...now, ...((p.entitlements ?? {}) as Values) };
      return entitlementRows(now, next);
    }
    case "ai.settings":
      return Object.entries(p).map(([key, value]) => ({
        label: AI_FIELD[key] ?? key,
        before: key in before ? aiValue(key, before[key]) : undefined,
        after: aiValue(key, value),
      }));
    case "privacy.erase":
      return [{ label: "Person", after: String(p.email ?? "") }];
    case "message.send":
      return [
        { label: "Subject", after: String(p.subject ?? "") },
        { label: "Kind", after: capital(String(p.kind ?? "")) },
      ];
    default:
      return Object.entries(p).map(([key, value]) => ({
        label: key.replace(/_/g, " "),
        after: typeof value === "string" ? value : JSON.stringify(value),
      }));
  }
}

function capital(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1).replace(/_/g, " ");
}

/** "Approved by Swanand M.", "Declined by Dev K.", "Expired, nobody approved". */
export function outcome(r: {
  status: string;
  decided_by_name?: string | null;
  emergency?: boolean;
}): { label: string; tone: Tone } {
  const who = r.decided_by_name ?? "a teammate";
  switch (r.status) {
    case "executed":
      return {
        label: r.emergency
          ? `Emergency approval, carried out`
          : `Approved by ${who}, carried out`,
        tone: "good",
      };
    case "approved":
      return { label: `Approved by ${who}`, tone: "good" };
    case "rejected":
      return { label: `Declined by ${who}`, tone: "bad" };
    case "expired":
      return { label: "Expired, nobody approved", tone: "neutral" };
    case "withdrawn":
      return { label: "Withdrawn", tone: "neutral" };
    default:
      return { label: "Waiting", tone: "warn" };
  }
}
