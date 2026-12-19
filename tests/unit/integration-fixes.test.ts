import { afterEach, describe, expect, it, vi } from "vitest";
import { fromHeader } from "@/domains/notifications/mailer";
import { defaultTemplate, nameQuestionOf } from "@/domains/email-templates/schema";
import { withRespondentEdits, type TimelineEntry } from "@/domains/responses/timeline";

/** Bug list group 10: integrations, edit links, webhooks and emails. */

afterEach(() => vi.unstubAllEnvs());

describe("confirmation emails (HF-87)", () => {
  it("are always from Haikuform, whatever the old setting's name says", () => {
    vi.stubEnv("EMAIL_FROM", "FormCraft <hello@old.example>");
    expect(fromHeader()).toBe("Haikuform <hello@old.example>");
    expect(fromHeader("Acme")).toBe("Acme via Haikuform <hello@old.example>");
  });

  it("greet by name only when the form asks for one", () => {
    const heading = (t: ReturnType<typeof defaultTemplate>) =>
      (t.blocks[0] as { text: string }).text;
    expect(heading(defaultTemplate("confirmation"))).toBe("Thanks for your response.");
    const id = nameQuestionOf([
      { id: "q_email", type: "email", label: "Email" },
      { id: "q_name", type: "short_text", label: "Your name" },
    ]);
    expect(id).toBe("q_name");
    expect(heading(defaultTemplate("confirmation", id))).toBe(
      'Thanks, {{answer:q_name | "there"}}!',
    );
    expect(
      nameQuestionOf([{ id: "c", type: "short_text", label: "Company" }]),
    ).toBeNull();
  });
});

describe("the response timeline (HF-85)", () => {
  it("shows each respondent edit with what it changed, in time order", () => {
    const base: TimelineEntry[] = [
      { key: "started", at: "2026-12-01T10:00:00Z", title: "Started", outcome: "ok" },
      { key: "completed", at: "2026-12-01T10:05:00Z", title: "Submitted", outcome: "ok" },
      { key: "later", at: "2026-12-03T09:00:00Z", title: "Comment added", outcome: "ok" },
    ];
    const out = withRespondentEdits(base, [
      { version: 2, at: "2026-12-02T08:00:00Z", byRespondent: true, changed: ["City"] },
      { version: 3, at: "2026-12-02T09:00:00Z", byRespondent: false, changed: ["Name"] },
    ]);
    expect(out.map((e) => e.title)).toEqual([
      "Started",
      "Submitted",
      "Edited by the respondent",
      "Comment added",
    ]);
    expect(out[2]!.detail).toBe("Changed: City");
  });
});
