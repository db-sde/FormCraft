// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { parsePhoneNumberFromString } from "libphonenumber-js";
import { describeAction, formPages } from "@/components/builder/logic/logic-ui";
import { diffVersions } from "@/domains/blocks/content";
import { sourceOptions } from "@/domains/connectors/mapping";
import { tagCatalog } from "@/domains/doc-templates/keys";
import { emailQuestions as enrichmentEmails } from "@/domains/enrichment/settings";
import { endingTitle, questionTitle } from "@/domains/forms/answer-jumps";
import { previewFromSchema } from "@/domains/forms/queries";
import { createQuestion } from "@/domains/forms/builder";
import { analyzeLogic } from "@/domains/forms/schema/analyze";
import { calculationUses } from "@/domains/logic/calculation-builder";
import { readableTitle } from "@/domains/logic/recall-pattern";
import { matchCandidates } from "@/domains/meta/matching";
import { emailQuestions as portalEmails } from "@/domains/portal/settings";
import { emailQuestions as recoveryEmails } from "@/domains/recovery/model";
import { filterChoices } from "@/domains/reports/load";
import { questionChoices } from "@/domains/surveys/contacts";
import { trendQuestions } from "@/domains/surveys/schedule-rules";
import { describeChanges, withoutIds } from "@/domains/ai/form-edit";
import { describeFormForAi } from "@/domains/ai/rule-draft";
import { PLAN_ENTITLEMENTS } from "@/domains/billing/catalog";
import { downgradeImpact } from "@/domains/billing/downgrade";
import { featureName } from "@/domains/billing/entitlements";
import { askedAsQuestion, laterAsQuestion } from "@/domains/chat-forms/engine";
import { snapshotLabel, targetLabel } from "@/domains/coedit/rules";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { looksFake } from "@/domains/leads/phone-checks";
import { leadCaptureStatus } from "@/domains/leads/status";
import { auditWho } from "@/domains/signatures/manage";
import { customerSentence } from "@/lib/admin/customer-events";
import { decisionNote } from "@/lib/admin/requests";
import { zoneFromText } from "@/lib/time/zone-search";
import { webhookStatus } from "@/components/integrations/webhook-status";

/** Round-three retest (22 Dec 2026): the parts that are plain functions. */

describe("what a downgrade takes away (HF-13)", () => {
  const base = {
    planName: "Starter",
    liveForms: [],
    members: 1,
    storageMb: 0,
    clientWorkspaces: 0,
  };

  it("names white-label, the portal and the other features lost", () => {
    const lines = downgradeImpact(
      { ...base, current: PLAN_ENTITLEMENTS.agency, whiteLabel: true, portal: true },
      PLAN_ENTITLEMENTS.starter,
    );
    expect(lines[0]).toContain("Starter doesn't include white-label.");
    expect(lines[1]).toContain("Starter doesn't include the respondent portal.");
    expect(lines[2]).toMatch(/^Also not included on Starter: .+\.$/);
    // Each is said once.
    expect(lines[2]).not.toContain(featureName("white_label"));
    expect(lines).toHaveLength(3);
  });

  it("says nothing when the plan stays the same", () => {
    expect(
      downgradeImpact(
        { ...base, current: PLAN_ENTITLEMENTS.starter },
        PLAN_ENTITLEMENTS.starter,
      ),
    ).toEqual([]);
  });
});

describe("time zones by old name, new name or city (HF-67)", () => {
  it("finds India's zone in a list that calls it Asia/Calcutta", () => {
    const zones = ["America/New_York", "Asia/Calcutta", "Europe/London"];
    for (const typed of ["Asia/Kolkata", "asia/calcutta", "Kolkata", "Mumbai"])
      expect(zoneFromText(zones, typed)).toBe("Asia/Kolkata");
    expect(zoneFromText(zones, "Mum")).toBeNull();
  });
});

describe("phone examples pass their own check", () => {
  it("none looks like a made-up number", async () => {
    const { PHONE_EXAMPLES } =
      await import("@/components/runtime/runtime-question-input");
    for (const [country, example] of Object.entries(PHONE_EXAMPLES)) {
      const national = parsePhoneNumberFromString(example)?.nationalNumber ?? "";
      expect(national, country).not.toBe("");
      expect(looksFake(national), country).toBe(false);
      expect(looksFake(example.replace(/\D/g, "").slice(-10)), country).toBe(false);
    }
  });
});

describe("the chat asks in whole sentences (HF-119)", () => {
  it("first question", () => {
    expect(askedAsQuestion("Country")).toBe("First, what's your country?");
    expect(askedAsQuestion("Pick a date and time")).toBe("First, pick a date and time.");
    expect(askedAsQuestion("Hobbies")).toBe("First, what are your hobbies?");
    expect(askedAsQuestion("Are you a student")).toBe("Let's start. Are you a student?");
  });

  it("later questions, and only titles it can be sure of", () => {
    expect(laterAsQuestion("Country")).toBe("What's your country?");
    expect(laterAsQuestion("Upload your CV")).toBe("Upload your CV.");
    expect(laterAsQuestion("How old are you?")).toBe("How old are you?");
    expect(laterAsQuestion("Terms")).toBe("Terms");
    expect(laterAsQuestion("Want a demo", "yes_no")).toBe("Want a demo?");
  });
});

describe("lead capture on a plan without unfinished responses", () => {
  it("never points at a setting the plan doesn't have", () => {
    const base = {
      draftHasContactStep: true,
      publishedHasContactStep: true,
      isLive: true,
      savesUnfinished: false,
      planSavesUnfinished: false,
    };
    expect(leadCaptureStatus(base).description).not.toContain("Settings");
    expect(
      leadCaptureStatus({
        ...base,
        draftHasContactStep: false,
        publishedHasContactStep: false,
      }).description,
    ).toContain("saved when the form is submitted");
  });
});

describe("Edit with AI counts questions as the builder does", () => {
  const form = (extra: unknown[] = []) =>
    ({
      schemaVersion: 1,
      meta: { title: "Signup" },
      theme: {},
      endings: [{ id: "end", title: "Thanks", isDefault: true }],
      questions: [
        { id: "aaaa1", type: "short_text", order: 0, label: "Name", settings: {} },
        { id: "bbbb2", type: "statement", order: 1, label: "Fees", settings: {} },
        { id: "cccc3", type: "email", order: 2, label: "Email", settings: {} },
        ...extra,
      ],
      logic: [],
      variables: [],
    }) as unknown as FormSchemaV1;

  it("gives the model both numbers when a statement makes them differ", () => {
    const text = describeFormForAi(form());
    expect(text).toContain("q2 [statement] Fees (no number for the creator)");
    expect(text).toContain("q3 [email] Email (question 2)");
  });

  it("answers with the builder's numbers, and names a statement", () => {
    expect(withoutIds("Made q3 required.", form())).toBe("Made question 2 required.");
    expect(withoutIds("Moved cccc3 before bbbb2.", form())).toBe(
      "Moved question 2 before “Fees”.",
    );
  });

  it("lists an added question under the number it gets", () => {
    const phone = { id: "dddd4", type: "phone", order: 3, label: "Phone", settings: {} };
    expect(describeChanges(form(), form([phone]))).toEqual([
      "Added “Phone” (phone) as question 3",
    ]);
  });
});

describe("version history", () => {
  it("never shows a question mark for a number it doesn't have", () => {
    expect(snapshotLabel({ kind: "publish", publishedVersion: 1, name: null })).toBe(
      "Published · v1",
    );
    expect(snapshotLabel({ kind: "publish", publishedVersion: null, name: null })).toBe(
      "Published",
    );
  });
});

describe("webhooks in the integrations menu (HF-123)", () => {
  it("counts what's on, then what's failing, then says it's paused", () => {
    const on = { enabled: true };
    const failing = { enabled: true, last: { status: "exhausted" } };
    expect(webhookStatus([])).toEqual({ text: null, tone: "off", active: false });
    expect(webhookStatus([on, on]).text).toBe("2 active");
    expect(webhookStatus([on, failing]).text).toBe("1 failing");
    expect(webhookStatus([{ ...failing, enabled: false }]).text).toBe("Paused");
  });
});

describe("who cancelled a signing request", () => {
  const names = new Map([["s1", "Ravi"]]);
  const row = (detail: string, event = "voided", signer_id: string | null = null) => ({
    signer_id,
    event,
    detail,
  });

  it("is the person the event names, else System", () => {
    expect(auditWho(row("Ana Shah cancelled it: wrong price"), names)).toBe("Ana Shah");
    expect(auditWho(row("Cancelled: Ana cancelled it: twice"), names)).toBe("System");
    expect(auditWho(row("Sent to Ravi", "sent"), names)).toBe("System");
    expect(auditWho(row("Signed", "signed", "s1"), names)).toBe("Ravi");
  });
});

describe("staff portal wording", () => {
  it("has words for agency codes", () => {
    const event = (action: string) => ({
      at: "2026-12-22T10:00:00Z",
      action,
      outcome: "succeeded",
      actor_email: null,
      actor_role: null,
      form_title: null,
      target_email: null,
    });
    expect(customerSentence(event("agency.started"))).toEqual({
      actor: "Haikuform",
      text: "set up the agency",
    });
    for (const code of ["agency.ended", "agency.client_released"])
      expect(customerSentence(event(code)).text).not.toContain("made a change");
  });

  it("says EMERGENCY once", () => {
    expect(decisionNote("EMERGENCY: EMERGENCY: site is down")).toBe(
      "EMERGENCY: site is down",
    );
    expect(decisionNote("EMERGENCY: site is down")).toBe("EMERGENCY: site is down");
    expect(decisionNote("Checked with Ana")).toBe("Checked with Ana");
  });
});

describe("question titles in pickers and lists (N-1)", () => {
  const code = "{{answer:name1}}";
  const name = { ...createQuestion("short_text", 0), id: "name1", label: "Your name?" };
  const q = (
    type: Parameters<typeof createQuestion>[0],
    order: number,
    label: string,
  ) => ({
    ...createQuestion(type, order),
    id: `${type}_1`,
    label,
  });
  const form = (pipe: string) => {
    const page = q("page_break", 4, `For ${pipe}`);
    return {
      schemaVersion: 1,
      meta: { title: "Signup" },
      theme: {},
      questions: [
        name,
        q("email", 1, `${pipe}, your email?`),
        q("single_select", 2, `${pipe}, which plan?`),
        q("opinion_scale", 3, `${pipe}, how was it?`),
        page,
        q("number", 5, `${pipe}, is {{calc:total}} right?`),
        q("booking", 6, `${pipe}, pick a time`),
      ],
      endings: [{ id: "end", title: `Thanks, ${pipe}`, isDefault: true }],
      calculations: [
        {
          id: "c1",
          name: "total",
          expr: { type: "answer", questionId: "email_1" },
          format: { kind: "number", decimals: 0 },
          store: false,
        },
      ],
      logic: [],
      variables: [],
    } as unknown as FormSchemaV1;
  };
  /** Every list a creator picks from, as one text. */
  const lists = (schema: FormSchemaV1) =>
    JSON.stringify({
      jump: schema.questions.map((x) => questionTitle(schema, x.id)),
      ending: endingTitle(schema, "end"),
      pages: formPages(schema),
      deleted: describeAction(
        { type: "jump_unset", was: schema.questions[1].label } as never,
        schema,
      ),
      checks: analyzeLogic(schema).map((i) => i.message),
      uses: calculationUses(schema, "c1"),
      comments: targetLabel("ending:end", schema),
      block: diffVersions([], schema.questions),
      tags: tagCatalog(schema),
      apps: sourceOptions(schema),
      meta: matchCandidates(schema),
      emails: [portalEmails(schema), recoveryEmails(schema), enrichmentEmails(schema)],
      contacts: questionChoices(schema.questions),
      trends: trendQuestions(schema),
      card: previewFromSchema({ ...schema, questions: schema.questions.slice(1) }),
      report: filterChoices(schema, { viewerFilters: ["single_select_1"] } as never),
    });

  it("never show the code, only the question it recalls", () => {
    const text = lists(form(code));
    expect(text).not.toContain("{{");
    expect(text).toContain("[Your name?], which plan?");
    expect(text).toContain("Thanks, [Your name?]");
    // The builder's check list and a calculation's "Used in".
    expect(text).toContain("[Your name?], pick a time needs a booking type.");
    expect(text).toContain("[Your name?], is [total] right?");
  });

  it("leave a title without a pipe as it was written", () => {
    const plain = form("Asha");
    expect(questionTitle(plain, "email_1")).toBe("2 · Asha, your email?");
    expect(endingTitle(plain, "end")).toBe("Thanks, Asha");
    expect(readableTitle("  Fees  ", [])).toBe("Fees");
    expect(readableTitle("  ", [], "Untitled question")).toBe("Untitled question");
  });

  it("change no saved id, source or tag: only the words shown", () => {
    const schema = form(code);
    const before = JSON.stringify(schema);
    expect(sourceOptions(schema)[1]).toEqual({
      value: "answer:email_1",
      label: "2 · [Your name?], your email?",
    });
    // Tag keys still come from the title as written: templates use them.
    expect(tagCatalog(schema)[1]).toMatchObject({
      tag: "answer.answer_name1_your_email",
      label: "[Your name?], your email?",
    });
    expect(JSON.stringify(schema)).toBe(before);
  });
});
