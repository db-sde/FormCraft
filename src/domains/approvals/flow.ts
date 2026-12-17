import { z } from "zod";
import { Condition } from "@/domains/forms/schema/logic-model";

/**
 * An approval flow (P3 spec 26): its settings and steps, as the builder
 * sends them and the server checks them. Pure: the browser uses it too.
 */

export const START_WHEN = ["every_response", "matching", "automation_only"] as const;
export type StartWhen = (typeof START_WHEN)[number];
export const RESTART_ON_CHANGES = ["same_step", "first_step"] as const;
export const TIMEOUT_ACTIONS = ["notify", "approve", "reject", "backup"] as const;
export type TimeoutAction = (typeof TIMEOUT_ACTIONS)[number];
export const STEP_MODES = ["any", "all"] as const;
export type StepMode = (typeof STEP_MODES)[number];

/** Rounds of "Ask for changes" before the flow stops asking. */
export const MAX_ROUNDS = 5;
/** Answers an approver's email may show. */
export const MAX_SUMMARY_ANSWERS = 8;
/** A comment for Reject and Ask for changes. */
export const MIN_COMMENT = 5;
export const COMMENT_MESSAGE = "Add a comment of at least 5 characters";
/** Responses approved at once from the responses table. */
export const MAX_BULK = 50;
/** The private edit link sent with "Ask for changes". */
export const CHANGES_LINK_DAYS = 14;

const email = z.string().trim().toLowerCase().email().max(254);

export const Approver = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("member"), userId: z.string().uuid() }),
  z.object({ kind: z.literal("email"), email }),
  z.object({
    kind: z.literal("from_answer"),
    questionId: z.string().min(1).max(100),
    /** Option label → approver email; an option left out uses the backup. */
    map: z.record(z.string().max(200), email),
  }),
]);
export type Approver = z.infer<typeof Approver>;

export const StepInput = z.object({
  name: z.string().trim().min(1, "Give each step a name.").max(60),
  mode: z.enum(STEP_MODES).default("any"),
  approvers: z.array(Approver).max(20),
  backupEmail: email.nullable().optional(),
  /** Run this step only when; null for always. */
  runWhen: Condition.nullable().optional(),
});
export type StepInput = z.infer<typeof StepInput>;

export const FlowSettings = z.object({
  enabled: z.boolean().default(false),
  startWhen: z.enum(START_WHEN).default("every_response"),
  startFilter: Condition.nullable().optional(),
  restartOnChanges: z.enum(RESTART_ON_CHANGES).default("same_step"),
  reminderFirstHours: z.number().int().min(4).max(72).default(24),
  reminderRepeatHours: z.number().int().min(24).max(168).default(48),
  reminderMax: z.number().int().min(0).max(5).default(3),
  timeoutDays: z.number().int().min(1).max(30).default(7),
  timeoutAction: z.enum(TIMEOUT_ACTIONS).default("notify"),
  blockSelfApproval: z.boolean().default(true),
  statusPage: z.boolean().default(true),
  showApproverNames: z.boolean().default(false),
  /** Up to 8 answers in the approvers' emails, in this order. */
  summaryQuestionIds: z.array(z.string().max(100)).max(MAX_SUMMARY_ANSWERS).default([]),
  /** The respondent's emails; empty for the standard words. */
  changesEmail: z
    .object({ subject: z.string().max(200), body: z.string().max(5000) })
    .partial()
    .default({}),
  decisionEmail: z
    .object({ subject: z.string().max(200), body: z.string().max(5000) })
    .partial()
    .default({}),
});
export type FlowSettings = z.infer<typeof FlowSettings>;

export const FlowInput = FlowSettings.extend({
  steps: z.array(StepInput).min(1, "Add at least one step.").max(10),
});
export type FlowInput = z.infer<typeof FlowInput>;

export const DEFAULT_FLOW: FlowInput = FlowInput.parse({
  steps: [{ name: "Manager", mode: "any", approvers: [] }],
});

export type PlanLimits = { steps: number | null; approvers: number | null };

/** Why a flow can't be saved on this plan, or null. */
export function limitProblem(input: FlowInput, limits: PlanLimits): string | null {
  if (limits.steps !== null && input.steps.length > limits.steps) {
    return limits.steps <= 3
      ? `Pro allows ${limits.steps} steps. Business allows 10.`
      : `This plan allows ${limits.steps} steps.`;
  }
  if (limits.approvers !== null) {
    const big = input.steps.find((s) => approverCount(s) > limits.approvers!);
    if (big) {
      return limits.approvers <= 5
        ? `Pro allows ${limits.approvers} approvers per step. Business allows 20.`
        : `This plan allows ${limits.approvers} approvers per step.`;
    }
  }
  return null;
}

/** People a step may ask: each member or email, and each mapped email. */
export function approverCount(step: Pick<StepInput, "approvers">): number {
  let n = 0;
  for (const a of step.approvers) {
    if (a.kind === "from_answer") n += new Set(Object.values(a.map)).size;
    else n += 1;
  }
  return n;
}

/** Problems that aren't about the plan: empty steps, a missing backup. */
export function flowProblems(input: FlowInput, questionIds: Set<string>): string[] {
  const problems: string[] = [];
  input.steps.forEach((step, i) => {
    const label = `Step ${i + 1} (${step.name})`;
    if (step.approvers.length === 0)
      problems.push(`${label} needs at least one approver.`);
    for (const a of step.approvers) {
      if (a.kind === "from_answer" && !questionIds.has(a.questionId)) {
        problems.push(`${label} uses an answer that's no longer on the form.`);
      }
    }
  });
  for (const id of input.summaryQuestionIds) {
    if (!questionIds.has(id)) {
      problems.push(
        "An answer picked for the approvers' email is no longer on the form.",
      );
      break;
    }
  }
  return problems;
}

// ---------------------------------------------------------------------
// Resolving a step's approvers for one response.
// ---------------------------------------------------------------------

export type Member = { userId: string; email: string; name: string };
export type ResolvedApprover = {
  email: string;
  name: string | null;
  userId: string | null;
  /** Shown on the timeline when someone was left out. */
};
export type Resolution = {
  approvers: ResolvedApprover[];
  /** Approvers dropped because they gave the response. */
  selfSkipped: string[];
  /** "No approver for Department: Legal" when nobody is left. */
  stopReason: string | null;
};

/**
 * Who a step asks for this response: members (current ones only),
 * emails, and "From an answer" through its option map (an option with
 * no email uses the backup). Duplicates go; so do approvers whose email
 * is the respondent's when self-approval is blocked.
 */
export function resolveApprovers(
  step: Pick<StepInput, "approvers" | "backupEmail">,
  ctx: {
    members: Member[];
    /** Choice answers by question id: the labels picked. */
    choiceAnswer: (questionId: string) => string[];
    questionTitle: (questionId: string) => string;
    respondentEmails: string[];
    blockSelfApproval: boolean;
  },
): Resolution {
  const byId = new Map(ctx.members.map((m) => [m.userId, m]));
  const byEmail = new Map(ctx.members.map((m) => [m.email.toLowerCase(), m]));
  const out = new Map<string, ResolvedApprover>();
  const missing: string[] = [];
  const add = (email: string) => {
    const key = email.toLowerCase();
    if (out.has(key)) return;
    const member = byEmail.get(key);
    out.set(key, {
      email: key,
      name: member?.name ?? null,
      userId: member?.userId ?? null,
    });
  };
  for (const a of step.approvers) {
    if (a.kind === "member") {
      const m = byId.get(a.userId);
      if (m) add(m.email);
    } else if (a.kind === "email") {
      add(a.email);
    } else {
      const picked = ctx.choiceAnswer(a.questionId);
      for (const label of picked) {
        const mapped = a.map[label];
        if (mapped) add(mapped);
        else if (step.backupEmail) add(step.backupEmail);
        else missing.push(`${ctx.questionTitle(a.questionId)}: ${label}`);
      }
    }
  }
  const respondent = new Set(ctx.respondentEmails.map((e) => e.toLowerCase()));
  const selfSkipped: string[] = [];
  if (ctx.blockSelfApproval) {
    for (const key of [...out.keys()]) {
      if (respondent.has(key)) {
        selfSkipped.push(key);
        out.delete(key);
      }
    }
  }
  let approvers = [...out.values()];
  if (approvers.length === 0 && step.backupEmail && !respondent.has(step.backupEmail)) {
    approvers = [{ email: step.backupEmail, name: null, userId: null }];
  }
  return {
    approvers,
    selfSkipped,
    stopReason:
      approvers.length > 0
        ? null
        : missing.length > 0
          ? `No approver for ${missing[0]}`
          : "No approver left for this step",
  };
}

// ---------------------------------------------------------------------
// Time: reminders and the timeout.
// ---------------------------------------------------------------------

const HOUR = 3_600_000;

/** When reminder number `sent + 1` is due, or null when no more go. */
export function nextReminderAt(
  startedAt: Date,
  sent: number,
  s: Pick<FlowSettings, "reminderFirstHours" | "reminderRepeatHours" | "reminderMax">,
): Date | null {
  if (sent >= s.reminderMax) return null;
  return new Date(
    startedAt.getTime() + (s.reminderFirstHours + sent * s.reminderRepeatHours) * HOUR,
  );
}

export function timeoutAt(startedAt: Date, timeoutDays: number): Date {
  return new Date(startedAt.getTime() + timeoutDays * 24 * HOUR);
}

// ---------------------------------------------------------------------
// Words.
// ---------------------------------------------------------------------

export const APPROVAL_STATUSES = [
  "none",
  "in_review",
  "changes_requested",
  "approved",
  "rejected",
  "cancelled",
] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

export const STATUS_LABEL: Record<ApprovalStatus, string> = {
  none: "No approval",
  in_review: "In review",
  changes_requested: "Changes requested",
  approved: "Approved",
  rejected: "Rejected",
  cancelled: "Cancelled",
};

export const DECISIONS = ["approved", "rejected", "changes_requested"] as const;
export type Decision = (typeof DECISIONS)[number];

export const DECISION_VERB: Record<Decision, string> = {
  approved: "approved",
  rejected: "rejected",
  changes_requested: "asked for changes",
};

/** A decision's comment rule: optional to approve, needed otherwise. */
export function commentProblem(decision: Decision, comment: string): string | null {
  if (decision === "approved") return null;
  return comment.trim().length >= MIN_COMMENT ? null : COMMENT_MESSAGE;
}
