import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import type { Entitlements } from "./entitlements";
import { planIssues } from "./schema-features";

/**
 * What stops working when a workspace moves to a smaller plan (bug list
 * HF-13), from the same checks publishing uses (HF-10). Nothing is
 * deleted on a downgrade: live forms keep running as published, but a
 * form that uses a feature the new plan lacks can't be published again
 * until it's removed.
 */

export type DowngradeInput = {
  planName: string;
  /** Live forms: title and the schema respondents are served. */
  liveForms: { title: string; schema: FormSchemaV1 }[];
  members: number;
  storageMb: number;
  clientWorkspaces: number;
};

function list(names: string[]): string {
  return names.length <= 1
    ? (names[0] ?? "")
    : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** A stored form too odd to read counts as using nothing. */
function issuesOf(schema: FormSchemaV1, target: Entitlements) {
  try {
    return planIssues(schema, target);
  } catch {
    return [];
  }
}

/** One plain sentence for each thing that stops working; empty when
 * nothing does. */
export function downgradeImpact(input: DowngradeInput, target: Entitlements): string[] {
  const lines: string[] = [];
  const plan = input.planName;
  const forms = input.liveForms
    .map((f) => ({
      title: f.title.trim() || "Untitled form",
      issues: issuesOf(f.schema, target),
    }))
    .filter((f) => f.issues.length > 0);
  for (const f of forms.slice(0, 20)) {
    lines.push(
      `"${f.title}" uses ${list(f.issues.map((i) => i.label))}. It keeps running as it is, but can't be published again on ${plan} until ${f.issues.length === 1 ? "that's" : "they're"} removed.`,
    );
  }
  if (forms.length > 20) {
    lines.push(
      `${forms.length - 20} more live forms use features ${plan} doesn't include.`,
    );
  }
  if (target.members !== null && input.members > target.members) {
    lines.push(
      `You have ${input.members} members; ${plan} includes ${target.members}. Nobody is removed, but you can't add anyone until you're under that.`,
    );
  }
  if (input.clientWorkspaces > 0) {
    if (!target.client_workspaces) {
      lines.push(
        `${plan} doesn't include client workspaces. Your ${input.clientWorkspaces} client workspace${input.clientWorkspaces === 1 ? "" : "s"} would need to be handed over or archived first.`,
      );
    } else if (
      target.client_workspace_slots !== null &&
      input.clientWorkspaces > target.client_workspace_slots
    ) {
      lines.push(
        `You have ${input.clientWorkspaces} client workspaces; ${plan} includes ${target.client_workspace_slots}.`,
      );
    }
  }
  if (target.storage_mb !== null && input.storageMb > target.storage_mb) {
    const gb = (mb: number) =>
      mb >= 1000 ? `${Math.round(mb / 100) / 10} GB` : `${Math.round(mb)} MB`;
    lines.push(
      `Your files take ${gb(input.storageMb)}; ${plan} includes ${gb(target.storage_mb)}. Nothing is deleted, but new uploads stop until you're under that.`,
    );
  }
  return lines;
}
