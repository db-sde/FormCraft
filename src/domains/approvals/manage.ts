import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { notOnPlanMessage, type Entitlements } from "@/domains/billing/entitlements";
import { Condition } from "@/domains/forms/schema/logic-model";
import {
  Approver,
  DEFAULT_FLOW,
  flowProblems,
  FlowInput,
  limitProblem,
  type StepInput,
} from "./flow";
import { flowForForm, stepsOf } from "./engine";

/**
 * Saving a form's approval flow (P3 spec 26). Settings apply at once;
 * the steps are versioned, so responses already in review keep the
 * steps they started with.
 */

type Client = SupabaseClient<Database>;
type FlowRow = Database["public"]["Tables"]["approval_flows"]["Row"];
type StepRow = Database["public"]["Tables"]["approval_steps"]["Row"];

export type EditorFlow = {
  flow: FlowInput;
  version: number;
  saved: boolean;
  /** Responses in review on an earlier version of the steps. */
  onEarlierVersion: number;
  /** In review or waiting for changes now. */
  running: number;
};

function stepFromRow(row: StepRow): StepInput {
  const approvers = Approver.array().safeParse(row.approvers);
  const runWhen = Condition.safeParse(row.run_when);
  return {
    name: row.name,
    mode: row.mode as StepInput["mode"],
    approvers: approvers.success ? approvers.data : [],
    backupEmail: row.backup_email,
    runWhen: row.run_when && runWhen.success ? runWhen.data : null,
  };
}

export function inputFromRows(flow: FlowRow, steps: StepRow[]): FlowInput {
  const startFilter = Condition.safeParse(flow.start_filter);
  return FlowInput.parse({
    enabled: flow.enabled,
    startWhen: flow.start_when,
    startFilter: flow.start_filter && startFilter.success ? startFilter.data : null,
    restartOnChanges: flow.restart_on_changes,
    reminderFirstHours: flow.reminder_first_hours,
    reminderRepeatHours: flow.reminder_repeat_hours,
    reminderMax: flow.reminder_max,
    timeoutDays: flow.timeout_days,
    timeoutAction: flow.timeout_action,
    blockSelfApproval: flow.block_self_approval,
    statusPage: flow.status_page,
    showApproverNames: flow.show_approver_names,
    summaryQuestionIds: flow.summary_question_ids,
    changesEmail: flow.changes_email ?? {},
    decisionEmail: flow.decision_email ?? {},
    steps: steps.length ? steps.map(stepFromRow) : DEFAULT_FLOW.steps,
  });
}

export async function editorFlow(admin: Client, formId: string): Promise<EditorFlow> {
  const flow = await flowForForm(admin, formId);
  if (!flow) {
    return {
      flow: DEFAULT_FLOW,
      version: 0,
      saved: false,
      onEarlierVersion: 0,
      running: 0,
    };
  }
  const steps = await stepsOf(admin, flow.id, flow.version);
  const [{ count: earlier }, { count: running }] = await Promise.all([
    admin
      .from("responses")
      .select("id", { count: "exact", head: true })
      .eq("form_id", formId)
      .in("approval_status", ["in_review", "changes_requested"])
      .lt("approval_flow_version", flow.version),
    admin
      .from("responses")
      .select("id", { count: "exact", head: true })
      .eq("form_id", formId)
      .in("approval_status", ["in_review", "changes_requested"]),
  ]);
  return {
    flow: inputFromRows(flow, steps),
    version: flow.version,
    saved: true,
    onEarlierVersion: earlier ?? 0,
    running: running ?? 0,
  };
}

const sameSteps = (a: StepInput[], b: StepInput[]) =>
  JSON.stringify(a.map(norm)) === JSON.stringify(b.map(norm));
const norm = (s: StepInput) => ({
  name: s.name,
  mode: s.mode,
  approvers: s.approvers,
  backupEmail: s.backupEmail ?? null,
  runWhen: s.runWhen ?? null,
});

export type SaveResult =
  | { ok: true; version: number; newVersion: boolean }
  | { ok: false; message: string; problems?: string[] };

export async function saveFlow(
  admin: Client,
  input: {
    workspaceId: string;
    formId: string;
    userId: string;
    entitlements: Entitlements;
    questionIds: Set<string>;
    /** Members of the workspace, to check member approvers. */
    memberIds: Set<string>;
  },
  raw: unknown,
): Promise<SaveResult> {
  const parsed = FlowInput.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? "Check the flow." };
  }
  const flow = parsed.data;
  if (flow.enabled && !input.entitlements.approvals) {
    return { ok: false, message: notOnPlanMessage("approvals") };
  }
  // A plan without approvals can only turn a flow off, not edit it
  // (HF-110): that changes nothing else.
  if (!input.entitlements.approvals) {
    const { data: off, error } = await admin
      .from("approval_flows")
      .update({
        enabled: false,
        updated_by: input.userId,
        updated_at: new Date().toISOString(),
      })
      .eq("form_id", input.formId)
      .select("id, version");
    if (error) throw error;
    if (!off?.length) return { ok: false, message: notOnPlanMessage("approvals") };
    return { ok: true, version: off[0].version, newVersion: false };
  }
  const limit = limitProblem(flow, {
    steps: input.entitlements.approval_steps,
    approvers: input.entitlements.approvers_per_step,
  });
  if (limit) return { ok: false, message: limit };
  const problems = flowProblems(flow, input.questionIds);
  for (const step of flow.steps) {
    for (const a of step.approvers) {
      if (a.kind === "member" && !input.memberIds.has(a.userId)) {
        problems.push(`Step “${step.name}” asks someone who isn't in this workspace.`);
      }
    }
  }
  if (flow.enabled && problems.length) {
    return { ok: false, message: problems[0], problems };
  }

  const CONFLICT = "Someone else saved this flow. Reload to see it.";
  let existing = await flowForForm(admin, input.formId);
  const isNew = !existing;
  if (!existing) {
    // Created off and with no steps (version 0), so nothing can start
    // on it before its steps are in.
    const { data, error } = await admin
      .from("approval_flows")
      .insert({
        workspace_id: input.workspaceId,
        form_id: input.formId,
        enabled: false,
        version: 0,
        created_by: input.userId,
        updated_by: input.userId,
      })
      .select("*")
      .single();
    if (error) {
      if (error.code === "23505") return { ok: false, message: CONFLICT };
      throw error;
    }
    existing = data;
  }
  const current = await stepsOf(admin, existing.id, existing.version);
  const stepsChanged =
    existing.version === 0 || !sameSteps(current.map(stepFromRow), flow.steps);
  const version = existing.version + (stepsChanged ? 1 : 0);
  // The new steps go in first: the flow points at them only after.
  if (stepsChanged) {
    const { error } = await admin.from("approval_steps").insert(
      flow.steps.map((s, i) => ({
        workspace_id: input.workspaceId,
        flow_id: existing.id,
        flow_version: version,
        position: i + 1,
        name: s.name,
        mode: s.mode,
        approvers: s.approvers as unknown as Json,
        backup_email: s.backupEmail ?? null,
        run_when: (s.runWhen ?? null) as Json,
      })),
    );
    if (error) {
      if (error.code === "23505") return { ok: false, message: CONFLICT };
      throw error;
    }
  }
  const row = {
    enabled: flow.enabled,
    version,
    start_when: flow.startWhen,
    start_filter: (flow.startFilter ?? null) as Json,
    restart_on_changes: flow.restartOnChanges,
    reminder_first_hours: flow.reminderFirstHours,
    reminder_repeat_hours: flow.reminderRepeatHours,
    reminder_max: flow.reminderMax,
    timeout_days: flow.timeoutDays,
    timeout_action: flow.timeoutAction,
    block_self_approval: flow.blockSelfApproval,
    status_page: flow.statusPage,
    show_approver_names: flow.showApproverNames,
    summary_question_ids: flow.summaryQuestionIds,
    changes_email: flow.changesEmail as Json,
    decision_email: flow.decisionEmail as Json,
    updated_by: input.userId,
    updated_at: new Date().toISOString(),
  };
  // Only from the version read: two saves at once can't both win.
  const { data: updated, error } = await admin
    .from("approval_flows")
    .update(row)
    .eq("id", existing.id)
    .eq("version", existing.version)
    .select("id");
  if (error) throw error;
  if (!updated?.length) {
    if (stepsChanged) {
      await admin
        .from("approval_steps")
        .delete()
        .eq("flow_id", existing.id)
        .eq("flow_version", version);
    }
    return { ok: false, message: CONFLICT };
  }
  return { ok: true, version, newVersion: stepsChanged && !isNew };
}
