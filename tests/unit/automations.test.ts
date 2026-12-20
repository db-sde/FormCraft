import { describe, expect, it } from "vitest";
import {
  Definition,
  STEP_KINDS,
  STEP_LABELS,
  Trigger,
  definitionProblems,
  newStep,
  triggerSummary,
  type CheckContext,
  type Step,
  recipientProblems,
  waitProblem,
} from "@/domains/automations/definition";
import {
  countSteps,
  findStep,
  nesting,
  nextStep,
  numbering,
  renumber,
  stepsAbove,
} from "@/domains/automations/tree";
import {
  dateWaitUntil,
  minutesLabel,
  nextScheduleTime,
  zonedTime,
} from "@/domains/automations/schedule";
import { PLAN_ENTITLEMENTS } from "@/domains/billing/catalog";

const s = (id: string, kind: Step["kind"] = "send_email", config: object = {}): Step => ({
  id,
  kind,
  config: config as Record<string, unknown>,
  onFail: "stop",
});
const branch = (id: string, yes: Step[], no: Step[]): Step => ({
  id,
  kind: "if_else",
  config: { when: { kind: "approval", status: "approved" } },
  onFail: "stop",
  branches: { yes, no },
});

// The screen's chain: 5 steps, an If / else, one step on each side.
const chain = [
  s("step1"),
  s("step2", "sheets_row"),
  s("step3", "hubspot"),
  s("step4", "create_document"),
  s("step5", "start_approval"),
  branch("if1", [s("step6", "ask_signatures")], [s("step7")]),
];

describe("walking the steps", () => {
  it("goes down the chain, into the branch taken, and out of it", () => {
    expect(nextStep(chain, null)?.id).toBe("step1");
    expect(nextStep(chain, "step4")?.id).toBe("step5");
    expect(nextStep(chain, "if1", "yes")?.id).toBe("step6");
    expect(nextStep(chain, "if1", "no")?.id).toBe("step7");
    expect(nextStep(chain, "step6")).toBeNull();
    const withTail = [...chain, s("step8")];
    expect(nextStep(withTail, "step6")?.id).toBe("step8");
    expect(nextStep(withTail, "step7")?.id).toBe("step8");
    // An empty branch goes on after the If / else.
    const empty = [branch("if1", [], [s("step1")]), s("step2")];
    expect(nextStep(empty, "if1", "yes")?.id).toBe("step2");
  });

  it("numbers steps as the builder shows them and counts them", () => {
    expect([...numbering(chain).entries()]).toEqual([
      ["step1", 1],
      ["step2", 2],
      ["step3", 3],
      ["step4", 4],
      ["step5", 5],
      ["step6", 6],
      ["step7", 7],
    ]);
    expect(countSteps(chain)).toBe(8);
    expect(nesting(chain)).toBe(1);
    expect(findStep(chain, "step7")?.kind).toBe("send_email");
  });

  it("lists only steps above, on the path to a step (the tag picker)", () => {
    expect(stepsAbove(chain, "step7").map((x) => x.id)).toEqual([
      "step1",
      "step2",
      "step3",
      "step4",
      "step5",
      "if1",
    ]);
    expect(stepsAbove(chain, "step3").map((x) => x.id)).toEqual(["step1", "step2"]);
  });

  it("renumbers after an insert and rewrites tags and references to match", () => {
    const steps = [
      s("step1", "create_document"),
      s("step2", "send_email", {
        subject: "Your letter {{step1.document_link}}",
        attach: ["step1"],
      }),
      branch("if1", [], []),
    ];
    (steps[2].config as { when: object }).when = {
      kind: "step",
      stepId: "step1",
      outcome: "done",
    };
    const inserted = [s("step9", "hubspot"), ...steps];
    const out = renumber(inserted);
    expect(out.map((x) => x.id)).toEqual(["step1", "step2", "step3", "if1"]);
    expect(out[2].config.subject).toBe("Your letter {{step2.document_link}}");
    expect(out[2].config.attach).toEqual(["step2"]);
    expect((out[3].config as { when: { stepId: string } }).when.stepId).toBe("step2");
  });
});

const check = (over: Partial<CheckContext> = {}): CheckContext => ({
  questions: new Map([
    ["q_email", { type: "email", label: "Email" }],
    ["q_date", { type: "date", label: "Event date" }],
  ]),
  knownTags: new Set([
    "answer.email",
    "answer.full_name",
    "form.title",
    "response.number",
  ]),
  templates: new Set(["11111111-1111-4111-8111-111111111111"]),
  webhooks: new Set(),
  links: new Map(),
  hubspot: { connected: true, invalid: false, mapped: true },
  sheets: { connected: true, spreadsheet: true },
  approvals: true,
  signing: true,
  entitlements: {
    automation_steps: 25,
    automation_waits: true,
    approvals: true,
    signatures: true,
  },
  ...over,
});
const email = (id: string, subject: string) =>
  s(id, "send_email", { to: "respondent", subject, body: "Hello", attach: [] });
const trigger = Trigger.parse({ kind: "new_response" });

describe("save checks", () => {
  it("says plainly when a tag points at a step that makes no document", () => {
    const def = Definition.parse({
      steps: [email("step1", "Hi"), s("step2", "hubspot"), email("step3", "Your letter")],
    });
    def.steps[2].config.body = "Download: {{step2.document_link}}";
    expect(definitionProblems(trigger, def, check())).toContain(
      "Step 3 uses {{step2.document_link}} but step 2 doesn't create a document.",
    );
  });

  it("flags a HubSpot connection that needs reconnecting and unknown answer tags", () => {
    const def = Definition.parse({
      steps: [s("step1", "hubspot"), email("step2", "Hi {{answer.nickname}}")],
    });
    const problems = definitionProblems(
      trigger,
      def,
      check({ hubspot: { connected: true, invalid: true, mapped: true } }),
    );
    expect(problems).toContain("HubSpot connection needs reconnecting.");
    expect(problems).toContain(
      "Step 2 uses {{answer.nickname}}, which this form doesn't have.",
    );
  });

  it("keeps Wait steps and schedules to Pro, and steps to the plan's count", () => {
    const def = Definition.parse({
      steps: [
        s("step1", "wait", { mode: "delay", minutes: 60 }),
        email("step2", "a"),
        email("step3", "b"),
        email("step4", "c"),
        email("step5", "d"),
        email("step6", "e"),
      ],
    });
    const starter = check({
      entitlements: {
        automation_steps: PLAN_ENTITLEMENTS.starter.automation_steps,
        automation_waits: PLAN_ENTITLEMENTS.starter.automation_waits,
        approvals: PLAN_ENTITLEMENTS.starter.approvals,
        signatures: PLAN_ENTITLEMENTS.starter.signatures,
      },
    });
    const problems = definitionProblems(trigger, def, starter);
    expect(problems).toContain("Wait steps are available on Pro and up.");
    // HF-110: Pro-only steps are refused on Starter.
    const proSteps = definitionProblems(
      trigger,
      Definition.parse({ steps: chain }),
      starter,
    );
    expect(proSteps).toContain("Start approval steps are available on Pro and up.");
    expect(proSteps).toContain("Ask for signatures steps are available on Pro and up.");
    expect(problems).toContain("Your plan allows 5 steps in an automation.");
    const schedule = Trigger.parse({
      kind: "schedule",
      schedule: { every: "week", time: "09:00" },
    });
    expect(
      definitionProblems(
        schedule,
        Definition.parse({ steps: [email("step1", "x")] }),
        starter,
      ),
    ).toContain("Scheduled automations are available on Pro and up.");
  });

  it("rejects If / else nested past 3 levels and steps of unknown kinds", () => {
    const deep = [
      branch(
        "if1",
        [
          branch(
            "if2",
            [branch("if3", [branch("if4", [email("step1", "x")], [])], [])],
            [],
          ),
        ],
        [],
      ),
    ];
    expect(
      definitionProblems(trigger, Definition.parse({ steps: deep }), check()),
    ).toContain("If / else can nest 3 levels deep at most.");
    expect(
      Definition.safeParse({ steps: [{ id: "step1", kind: "send_sms", config: {} }] })
        .success,
    ).toBe(false);
  });

  it("has no SMS or WhatsApp step, and a Wait is 5 minutes to 30 days", () => {
    expect(STEP_KINDS.some((k) => /sms|whatsapp/i.test(k))).toBe(false);
    expect(Object.values(STEP_LABELS).some((l) => /sms|whatsapp/i.test(l))).toBe(false);
    expect(
      Definition.safeParse({ steps: [s("step1", "wait", { mode: "delay", minutes: 4 })] })
        .success,
    ).toBe(false);
    expect(
      Definition.safeParse({
        steps: [s("step1", "wait", { mode: "delay", minutes: 43_200 })],
      }).success,
    ).toBe(true);
    expect(
      Definition.safeParse({
        steps: [s("step1", "wait", { mode: "delay", minutes: 43_201 })],
      }).success,
    ).toBe(false);
  });

  it("makes new steps with defaults and fresh ids", () => {
    const a = newStep([], "if_else");
    expect(a).toMatchObject({ id: "if1", branches: { yes: [], no: [] } });
    expect(newStep([s("step1")], "send_email").id).toBe("step2");
    expect(newStep([], "start_approval").config).toEqual({ wait: true });
  });
});

describe("triggers and schedules", () => {
  it("summarises triggers as the builder shows them", () => {
    expect(triggerSummary(trigger, "Admission application")).toBe(
      "Admission application · partial responses not included",
    );
    expect(
      triggerSummary(
        Trigger.parse({
          kind: "schedule",
          schedule: { every: "week", time: "09:00", weekday: 1 },
        }),
        "x",
      ),
    ).toBe("Mondays 09:00");
  });

  it("runs weekly at 09:00 India time, and monthly on the day", () => {
    // Wednesday 17 Dec 2026, 10:00 IST.
    const now = new Date("2026-12-17T04:30:00Z");
    const weekly = nextScheduleTime(
      { every: "week", time: "09:00", weekday: 1, monthday: 1, window: "since_last" },
      "Asia/Kolkata",
      now,
    );
    expect(weekly.toISOString()).toBe("2026-12-21T03:30:00.000Z");
    const daily = nextScheduleTime(
      { every: "day", time: "11:00", weekday: 1, monthday: 1, window: "since_last" },
      "Asia/Kolkata",
      now,
    );
    expect(daily.toISOString()).toBe("2026-12-17T05:30:00.000Z");
    const monthly = nextScheduleTime(
      { every: "month", time: "09:00", weekday: 1, monthday: 1, window: "all" },
      "Europe/London",
      now,
    );
    expect(monthly.toISOString()).toBe("2027-01-01T09:00:00.000Z");
  });

  it("waits until a day before a date answer, in the form's zone", () => {
    expect(
      dateWaitUntil("2027-01-10", -1440, "09:00", "Asia/Kolkata")?.toISOString(),
    ).toBe("2027-01-09T03:30:00.000Z");
    expect(dateWaitUntil("not a date", 0, "09:00", "Asia/Kolkata")).toBeNull();
    expect(zonedTime(2026, 7, 1, 12, 0, "Europe/London").toISOString()).toBe(
      "2026-07-01T11:00:00.000Z",
    );
    expect(minutesLabel(1440)).toBe("1 day");
    expect(minutesLabel(90)).toBe("90 minutes");
  });
});

describe("plans", () => {
  it("matches the spec's limits", () => {
    const { free, starter, pro, business, agency } = PLAN_ENTITLEMENTS;
    expect(free.automations).toBe(false);
    expect([
      starter.automations_per_form,
      starter.automation_steps,
      starter.automation_runs_per_month,
    ]).toEqual([3, 5, 1_000]);
    expect(starter.automation_waits).toBe(false);
    expect([
      pro.automations_per_form,
      pro.automation_steps,
      pro.automation_runs_per_month,
    ]).toEqual([20, 25, 10_000]);
    expect(pro.automation_waits).toBe(true);
    expect(business.automation_runs_per_month).toBe(50_000);
    expect(agency.automation_runs_per_month).toBe(100_000);
  });
});

describe("HF-111: recipients and waits", () => {
  it("names each address that isn't one, and tags that aren't email answers", () => {
    const tags = new Set(["answer.email"]);
    expect(recipientProblems("team@example.com, {{answer.email}}", tags)).toEqual([]);
    expect(recipientProblems("{{ hidden.manager }}", tags)).toEqual([]);
    expect(recipientProblems("not-an-email; {{answer.full_name}}", tags)).toEqual([
      "“not-an-email” isn't an email address.",
      "{{answer.full_name}} isn't an email answer.",
    ]);
    expect(recipientProblems("", tags)).toEqual([]);
  });

  it("refuses a wait under 5 minutes or over 30 days, never quietly changing it", () => {
    expect(waitProblem(-7200)).toBe("Wait must be at least 5 minutes.");
    expect(waitProblem(4)).toBe("Wait must be at least 5 minutes.");
    expect(waitProblem(5)).toBeNull();
    expect(waitProblem(30 * 24 * 60)).toBeNull();
    expect(waitProblem(30 * 24 * 60 + 1)).toBe("Wait can be 30 days at most.");
  });
});
