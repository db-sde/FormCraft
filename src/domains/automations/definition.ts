import { z } from "zod";
import { Condition } from "@/domains/forms/schema/logic-model";
import { MINIMUM_PLAN_HINT, type Entitlements } from "@/domains/billing/entitlements";
import { countSteps, flatten, nesting, numbering, stepsAbove } from "./tree";

/**
 * An automation (P3 spec 27): a trigger, an optional "Only continue if"
 * condition and a chain of steps. Pure: shapes, labels and the save
 * checks, shared by the server and the builder.
 */

// --- triggers ------------------------------------------------------------------

export const TRIGGER_KINDS = [
  "new_response",
  "response_edited",
  "approval_decided",
  "payment_received",
  "signing_finished",
  "schedule",
] as const;
export type TriggerKind = (typeof TRIGGER_KINDS)[number];

export const TRIGGER_LABELS: Record<TriggerKind, string> = {
  new_response: "New response",
  response_edited: "Response edited",
  approval_decided: "Response approved or rejected",
  payment_received: "Payment received",
  signing_finished: "Signing finished",
  schedule: "On a schedule",
};

const HHMM = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);

export const Schedule = z.object({
  every: z.enum(["day", "week", "month"]),
  time: HHMM,
  /** 1 Monday … 7 Sunday, for weekly. */
  weekday: z.number().int().min(1).max(7).default(1),
  /** 1–28, for monthly (every month has it). */
  monthday: z.number().int().min(1).max(28).default(1),
  /** Responses completed since the last run, or every matching one. */
  window: z.enum(["since_last", "all"]).default("since_last"),
});
export type Schedule = z.infer<typeof Schedule>;

export const Trigger = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("new_response"),
    includePartial: z.boolean().default(false),
  }),
  z.object({
    kind: z.literal("response_edited"),
    /** Only when one of these changed; empty means any. */
    questions: z.array(z.string().max(80)).max(50).default([]),
  }),
  z.object({
    kind: z.literal("approval_decided"),
    outcome: z.enum(["approved", "rejected", "either"]).default("either"),
  }),
  z.object({
    kind: z.literal("payment_received"),
    /** In major units (500 means ₹500); null for any amount. */
    minimumAmount: z.number().min(0).max(100_000_000).nullable().default(null),
  }),
  z.object({
    kind: z.literal("signing_finished"),
    alsoDeclinedOrExpired: z.boolean().default(false),
  }),
  z.object({
    kind: z.literal("schedule"),
    schedule: Schedule,
    /** Which responses each run covers (at most 500). */
    filter: Condition.nullable().default(null),
  }),
]);
export type Trigger = z.infer<typeof Trigger>;

// --- steps ---------------------------------------------------------------------

export const STEP_KINDS = [
  "send_email",
  "sheets_row",
  "hubspot",
  "webhook",
  "send_to_app",
  "create_document",
  "start_approval",
  "ask_signatures",
  "wait",
  "if_else",
] as const;
export type StepKind = (typeof STEP_KINDS)[number];

export const STEP_LABELS: Record<StepKind, string> = {
  send_email: "Send email",
  sheets_row: "Update a Google Sheets row",
  hubspot: "HubSpot",
  webhook: "Send to a webhook",
  send_to_app: "Send to an app",
  create_document: "Create a document",
  start_approval: "Start approval",
  ask_signatures: "Ask for signatures",
  wait: "Wait",
  if_else: "If / else",
};

export const STEP_HINTS: Record<StepKind, string> = {
  send_email: "To the respondent, your team or an address",
  sheets_row: "Find a row by a column, update it or add one",
  hubspot: "Create or update a contact, and a deal",
  webhook: "POST the response, signed",
  send_to_app: "Any app connected in Integrations → Apps",
  create_document: "Fill a document template or fillable PDF",
  start_approval: "Start this form's approval flow",
  ask_signatures: "Send the form's signing setup to signers",
  wait: "A delay, or until a date answer",
  if_else: "Two paths by a condition",
};

/** Text that can hold tags is capped; bodies are longer. */
const Text = z.string().max(500);
const Body = z.string().max(20_000);

export const EmailConfig = z.object({
  to: z.enum(["respondent", "members", "address"]).default("respondent"),
  /** For "address": one or more addresses (or tags), comma separated. */
  address: Text.default(""),
  subject: Text.default(""),
  body: Body.default(""),
  /** Steps whose documents are attached. */
  attach: z.array(z.string().max(20)).max(10).default([]),
});

export const SheetsConfig = z.object({
  /** The column header to match on, for example "Email". */
  matchColumn: z.string().max(100).default(""),
  /** What to look for in it (usually a tag such as {{answer.email}}). */
  matchValue: Text.default(""),
  addWhenMissing: z.boolean().default(true),
});

export const HubspotConfig = z.object({
  deal: z
    .object({
      pipeline: z.string().max(100),
      stage: z.string().max(100),
      name: Text,
    })
    .nullable()
    .default(null),
});

export const WebhookConfig = z.object({
  endpointId: z.string().uuid().nullable().default(null),
});
export const AppConfig = z.object({ linkId: z.string().uuid().nullable().default(null) });
export const DocumentConfig = z.object({
  templateId: z.string().uuid().nullable().default(null),
});
export const ApprovalConfig = z.object({ wait: z.boolean().default(true) });
export const SigningConfig = z.object({ wait: z.boolean().default(false) });

export const WAIT_MIN_MINUTES = 5;
export const WAIT_MAX_MINUTES = 30 * 24 * 60;
export const WAIT_TOO_SHORT = "Wait must be at least 5 minutes.";
export const WAIT_TOO_LONG = "Wait can be 30 days at most.";

/** Why a delay can't be used, or null (bug list HF-111). */
export function waitProblem(minutes: number): string | null {
  if (!Number.isFinite(minutes) || minutes < WAIT_MIN_MINUTES) return WAIT_TOO_SHORT;
  if (minutes > WAIT_MAX_MINUTES) return WAIT_TOO_LONG;
  return null;
}

const Address = z.string().email();
const ONE_TAG = /^\{\{\s*([a-z][a-z0-9_]*(?:\.[a-z0-9_]+)+)\s*\}\}$/;

/**
 * What's wrong with a "Send to" list (HF-111): each entry is an email
 * address, or the tag of an answer that holds one (an Email question or
 * a hidden field). `emailTags` null: tags aren't checked here.
 */
export function recipientProblems(list: string, emailTags: Set<string> | null): string[] {
  const out: string[] = [];
  for (const raw of list.split(/[,;\n]/)) {
    const part = raw.trim();
    if (!part) continue;
    const tag = ONE_TAG.exec(part)?.[1];
    if (tag) {
      if (emailTags && !emailTags.has(tag) && !tag.startsWith("hidden."))
        out.push(`{{${tag}}} isn't an email answer.`);
    } else if (!Address.safeParse(part).success) {
      out.push(`“${part.slice(0, 60)}” isn't an email address.`);
    }
  }
  return out;
}

export const WaitConfig = z.discriminatedUnion("mode", [
  z.object({
    mode: z.literal("delay"),
    minutes: z
      .number()
      .int()
      .min(WAIT_MIN_MINUTES, WAIT_TOO_SHORT)
      .max(WAIT_MAX_MINUTES, WAIT_TOO_LONG),
  }),
  z.object({
    mode: z.literal("date"),
    questionId: z.string().max(80),
    /** Minutes from the answer's date (negative: before it). */
    offsetMinutes: z
      .number()
      .int()
      .min(-WAIT_MAX_MINUTES)
      .max(WAIT_MAX_MINUTES)
      .default(0),
    /** The time of day for a date with no time. */
    at: HHMM.default("09:00"),
  }),
]);

export const When = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("answers"), condition: Condition }),
  z.object({
    kind: z.literal("approval"),
    status: z.enum(["approved", "rejected"]).default("approved"),
  }),
  z.object({
    kind: z.literal("signing"),
    status: z.enum(["completed", "declined", "expired"]).default("completed"),
  }),
  z.object({
    kind: z.literal("step"),
    stepId: z.string().max(20),
    outcome: z.enum(["done", "failed"]).default("done"),
  }),
]);
export type When = z.infer<typeof When>;
export const IfConfig = z.object({ when: When });

export const CONFIGS = {
  send_email: EmailConfig,
  sheets_row: SheetsConfig,
  hubspot: HubspotConfig,
  webhook: WebhookConfig,
  send_to_app: AppConfig,
  create_document: DocumentConfig,
  start_approval: ApprovalConfig,
  ask_signatures: SigningConfig,
  wait: WaitConfig,
  if_else: IfConfig,
} as const;

export type StepConfig<K extends StepKind> = z.infer<(typeof CONFIGS)[K]>;

export type Step = {
  id: string;
  kind: StepKind;
  config: Record<string, unknown>;
  /** "stop" (default): later steps don't run; "skip": carry on. */
  onFail: "stop" | "skip";
  branches?: { yes: Step[]; no: Step[] };
};

export const MAX_NESTING = 3;
const STEP_ID = z.string().regex(/^(step|if)\d{1,3}$/);

const StepShape: z.ZodType<Step> = z.lazy(() =>
  z
    .object({
      id: STEP_ID,
      kind: z.enum(STEP_KINDS),
      config: z.record(z.string(), z.unknown()).default({}),
      onFail: z.enum(["stop", "skip"]).default("stop"),
      branches: z
        .object({ yes: z.array(StepShape).max(50), no: z.array(StepShape).max(50) })
        .optional(),
    })
    .superRefine((step, ctx) => {
      const parsed = CONFIGS[step.kind].safeParse(step.config);
      if (!parsed.success) {
        ctx.addIssue({
          code: "custom",
          message: `${STEP_LABELS[step.kind]}: ${parsed.error.issues[0]?.message ?? "invalid"}`,
        });
      }
      if ((step.kind === "if_else") !== Boolean(step.branches)) {
        ctx.addIssue({ code: "custom", message: "Only If / else has branches" });
      }
    })
    .transform((step) => ({
      ...step,
      config: CONFIGS[step.kind].parse(step.config) as Record<string, unknown>,
    })),
);

export const Definition = z.object({
  condition: Condition.nullable().default(null),
  steps: z.array(StepShape).max(100),
});
export type Definition = z.infer<typeof Definition>;

/** A step's config, typed by its kind. */
export function configOf<K extends StepKind>(step: Step & { kind: K }): StepConfig<K> {
  return step.config as StepConfig<K>;
}

// --- outputs and tags ------------------------------------------------------------

/** What each step gives later steps, as `{{stepN.<name>}}`. */
export const STEP_OUTPUTS: Partial<Record<StepKind, { name: string; label: string }[]>> =
  {
    sheets_row: [{ name: "row", label: "The row it wrote" }],
    hubspot: [
      { name: "contact_id", label: "HubSpot contact ID" },
      { name: "deal_id", label: "HubSpot deal ID" },
    ],
    create_document: [
      { name: "document", label: "The document (attach it in a Send email step)" },
      { name: "document_link", label: "A link to the document (valid 7 days)" },
    ],
    start_approval: [{ name: "status", label: "The approval's decision" }],
    ask_signatures: [{ name: "status", label: "The signing status" }],
  };

export const TAG_PATTERN = /\{\{\s*([a-z][a-z0-9_]*(?:\.[a-z0-9_]+)+)\s*\}\}/g;

/** Every tag a string uses, as written (`answer.full_name`, `step4.document_link`). */
export function tagsIn(text: string): string[] {
  return [...text.matchAll(TAG_PATTERN)].map((m) => m[1]);
}

/** Text fields of a step's config that may hold tags. */
export function textFields(step: Step): string[] {
  const c = step.config as Record<string, unknown>;
  const fields: string[] = [];
  for (const key of ["address", "subject", "body", "matchValue"]) {
    if (typeof c[key] === "string") fields.push(c[key] as string);
  }
  const deal = (c.deal ?? null) as { name?: unknown } | null;
  if (deal && typeof deal.name === "string") fields.push(deal.name);
  return fields;
}

// --- summaries -------------------------------------------------------------------

export function triggerSummary(trigger: Trigger, formTitle: string): string {
  switch (trigger.kind) {
    case "new_response":
      return `${formTitle} · ${trigger.includePartial ? "partial responses included" : "partial responses not included"}`;
    case "response_edited":
      return trigger.questions.length
        ? `When ${trigger.questions.length === 1 ? "1 chosen question changes" : `${trigger.questions.length} chosen questions change`}`
        : "When any answer changes";
    case "approval_decided":
      return trigger.outcome === "either"
        ? "Approved or rejected"
        : trigger.outcome === "approved"
          ? "Approved"
          : "Rejected";
    case "payment_received":
      return trigger.minimumAmount
        ? `Payments of ${trigger.minimumAmount} or more`
        : "Any payment";
    case "signing_finished":
      return trigger.alsoDeclinedOrExpired
        ? "Signed, declined or expired"
        : "Everyone signed";
    case "schedule":
      return scheduleSummary(trigger.schedule);
  }
}

const WEEKDAYS = [
  "Mondays",
  "Tuesdays",
  "Wednesdays",
  "Thursdays",
  "Fridays",
  "Saturdays",
  "Sundays",
];

export function scheduleSummary(s: Schedule): string {
  if (s.every === "day") return `Every day at ${s.time}`;
  if (s.every === "week") return `${WEEKDAYS[s.weekday - 1]} ${s.time}`;
  const n = s.monthday;
  const th =
    n === 1 || n === 21
      ? "st"
      : n === 2 || n === 22
        ? "nd"
        : n === 3 || n === 23
          ? "rd"
          : "th";
  return `Monthly on the ${n}${th} at ${s.time}`;
}

// --- checks ----------------------------------------------------------------------

/** What the server knows about the form when checking a definition. */
export type CheckContext = {
  /** Question ids on the form, with their type. */
  questions: Map<string, { type: string; label: string }>;
  /** Tags `answer.*`, `response.*`, `form.title`, `hidden.*`, `calc.*` known. */
  knownTags: Set<string>;
  templates: Set<string>;
  webhooks: Set<string>;
  /** Connector links on the form, with whether the app needs reconnecting. */
  links: Map<string, { label: string; needsReconnect: boolean }>;
  hubspot: { connected: boolean; invalid: boolean; mapped: boolean };
  sheets: { connected: boolean; spreadsheet: boolean };
  approvals: boolean;
  signing: boolean;
  /** Tags of answers that hold an email address, for "Send to". */
  emailTags?: Set<string>;
  entitlements: Pick<
    Entitlements,
    "automation_steps" | "automation_waits" | "approvals" | "signatures"
  >;
  /** The form's time zone, for schedules. */
  timeZone?: string;
};

/**
 * Plain messages for whatever would stop the automation working, for
 * example "Step 4 uses {{step2.document_link}} but step 2 doesn't create
 * a document". Empty when it's ready to turn on.
 */
export function definitionProblems(
  trigger: Trigger,
  def: Definition,
  ctx: CheckContext,
): string[] {
  const problems: string[] = [];
  const numbers = numbering(def.steps);
  const name = (id: string) =>
    numbers.has(id) ? `Step ${numbers.get(id)}` : "If / else";
  const all = flatten(def.steps).map((e) => e.step);

  if (all.length === 0) problems.push("Add at least one step.");
  const limit = ctx.entitlements.automation_steps;
  if (limit !== null && countSteps(def.steps) > limit) {
    problems.push(`Your plan allows ${limit} steps in an automation.`);
  }
  if (nesting(def.steps) > MAX_NESTING) {
    problems.push(`If / else can nest ${MAX_NESTING} levels deep at most.`);
  }
  if (!ctx.entitlements.automation_waits) {
    if (trigger.kind === "schedule") {
      problems.push("Scheduled automations are available on Pro and up.");
    }
    if (all.some((s) => s.kind === "wait")) {
      problems.push("Wait steps are available on Pro and up.");
    }
  }
  // Steps for features the plan doesn't include (HF-110).
  if (!ctx.entitlements.approvals && all.some((s) => s.kind === "start_approval"))
    problems.push(
      `Start approval steps are ${MINIMUM_PLAN_HINT.approvals.replace(/^Available/, "available")}`,
    );
  if (!ctx.entitlements.signatures && all.some((s) => s.kind === "ask_signatures"))
    problems.push(
      `Ask for signatures steps are ${MINIMUM_PLAN_HINT.signatures.replace(/^Available/, "available")}`,
    );
  if (trigger.kind === "response_edited") {
    for (const q of trigger.questions) {
      if (!ctx.questions.has(q))
        problems.push("The trigger watches a question that was deleted.");
    }
  }

  for (const step of all) {
    const label = name(step.id);
    const above = new Map(stepsAbove(def.steps, step.id).map((s) => [s.id, s]));
    for (const text of textFields(step)) {
      for (const tag of tagsIn(text)) {
        const [head, field] = tag.split(".", 2);
        if (/^step\d+$/.test(head)) {
          const source = above.get(head);
          const outputs = source ? (STEP_OUTPUTS[source.kind] ?? []) : [];
          if (!source) {
            problems.push(
              `${label} uses {{${tag}}} but ${head.replace("step", "step ")} doesn't come before it.`,
            );
          } else if (!outputs.some((o) => o.name === field)) {
            problems.push(
              `${label} uses {{${tag}}} but ${name(source.id).toLowerCase()} doesn't ${field?.startsWith("document") ? "create a document" : `give ${field}`}.`,
            );
          }
        } else if (!ctx.knownTags.has(tag)) {
          problems.push(`${label} uses {{${tag}}}, which this form doesn't have.`);
        }
      }
    }
    switch (step.kind) {
      case "send_email": {
        const c = configOf(step as Step & { kind: "send_email" });
        if (!c.subject.trim()) problems.push(`${label}: add a subject.`);
        if (!c.body.trim()) problems.push(`${label}: add a message.`);
        if (c.to === "address" && !c.address.trim())
          problems.push(`${label}: add an address to send to.`);
        if (c.to === "address")
          for (const p of recipientProblems(c.address, ctx.emailTags ?? null))
            problems.push(`${label}: ${p}`);
        if (
          c.to === "respondent" &&
          ![...ctx.questions.values()].some((q) => q.type === "email")
        ) {
          problems.push(`${label}: the form has no Email question to send to.`);
        }
        for (const id of c.attach) {
          const source = above.get(id);
          if (source?.kind !== "create_document") {
            problems.push(
              `${label} attaches ${id.replace("step", "step ")}'s document, but it doesn't create one before this step.`,
            );
          }
        }
        break;
      }
      case "sheets_row": {
        const c = configOf(step as Step & { kind: "sheets_row" });
        if (!ctx.sheets.connected)
          problems.push(`${label}: connect Google Sheets in Integrations first.`);
        else if (!ctx.sheets.spreadsheet)
          problems.push(
            `${label}: choose the spreadsheet in Integrations → Google Sheets.`,
          );
        if (!c.matchColumn.trim() || !c.matchValue.trim()) {
          problems.push(`${label}: say which column to match and what to look for.`);
        }
        break;
      }
      case "hubspot": {
        if (!ctx.hubspot.connected)
          problems.push(`${label}: connect HubSpot in Integrations first.`);
        else if (ctx.hubspot.invalid)
          problems.push("HubSpot connection needs reconnecting.");
        else if (!ctx.hubspot.mapped)
          problems.push(`${label}: map the contact fields in Integrations → HubSpot.`);
        const c = configOf(step as Step & { kind: "hubspot" });
        if (
          c.deal &&
          (!c.deal.pipeline.trim() || !c.deal.stage.trim() || !c.deal.name.trim())
        ) {
          problems.push(`${label}: give the deal a pipeline, stage and name.`);
        }
        break;
      }
      case "webhook": {
        const c = configOf(step as Step & { kind: "webhook" });
        if (!c.endpointId || !ctx.webhooks.has(c.endpointId)) {
          problems.push(
            `${label}: choose a webhook (add one in Integrations → Webhooks).`,
          );
        }
        break;
      }
      case "send_to_app": {
        const c = configOf(step as Step & { kind: "send_to_app" });
        const link = c.linkId ? ctx.links.get(c.linkId) : undefined;
        if (!link)
          problems.push(`${label}: choose an app (connect one in Integrations → Apps).`);
        else if (link.needsReconnect)
          problems.push(`${link.label} connection needs reconnecting.`);
        break;
      }
      case "create_document": {
        const c = configOf(step as Step & { kind: "create_document" });
        if (!c.templateId || !ctx.templates.has(c.templateId)) {
          problems.push(`${label}: choose a document template or fillable PDF.`);
        }
        break;
      }
      case "start_approval":
        if (!ctx.approvals)
          problems.push(`${label}: set up and turn on approvals for this form first.`);
        break;
      case "ask_signatures":
        if (!ctx.signing)
          problems.push(`${label}: set up e-signatures for this form first.`);
        break;
      case "wait": {
        const c = configOf(step as Step & { kind: "wait" });
        if (c.mode === "date") {
          const q = ctx.questions.get(c.questionId);
          if (!q || q.type !== "date") problems.push(`${label}: choose a date question.`);
        }
        break;
      }
      case "if_else": {
        const c = configOf(step as Step & { kind: "if_else" });
        if (c.when.kind === "step") {
          const source = above.get(c.when.stepId);
          if (!source)
            problems.push(`${label} checks a step that doesn't come before it.`);
        }
        if (
          c.when.kind === "approval" &&
          ![...above.values()].some((s) => s.kind === "start_approval")
        ) {
          if (trigger.kind !== "approval_decided") {
            problems.push(
              `${label} checks the approval, but no Start approval step comes before it.`,
            );
          }
        }
        break;
      }
    }
  }
  return [...new Set(problems)];
}

/** Ids for a new step (the next free stepN or ifN). */
export function freshId(steps: Step[], kind: StepKind): string {
  const used = new Set(flatten(steps).map((e) => e.step.id));
  const prefix = kind === "if_else" ? "if" : "step";
  for (let n = 1; ; n++) if (!used.has(`${prefix}${n}`)) return `${prefix}${n}`;
}

/** A new step with its default config. */
export function newStep(steps: Step[], kind: StepKind): Step {
  const config =
    kind === "wait"
      ? { mode: "delay", minutes: 60 * 24 }
      : kind === "if_else"
        ? { when: { kind: "approval", status: "approved" } }
        : {};
  const step: Step = {
    id: freshId(steps, kind),
    kind,
    config: CONFIGS[kind].parse(config) as Record<string, unknown>,
    onFail: "stop",
  };
  if (kind === "if_else") step.branches = { yes: [], no: [] };
  return step;
}
