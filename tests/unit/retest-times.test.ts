import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import type { QuestionV1 } from "@/domains/forms/schema";
import { answerDetailValue, previewAnswerValue } from "@/domains/responses/format";

/** Retest HF-38: the team reads times in their own zone, with no "UTC"
 * written out, and dates in the app's own style. */

const consent = {
  id: "q_consent",
  type: "consent",
  order: 0,
  label: "Before you start",
  required: true,
  settings: { content: "We keep your answers for a year.", acknowledgeLabel: "I accept" },
} as unknown as QuestionV1;

const date = {
  id: "q_date",
  type: "date",
  order: 1,
  label: "When?",
  required: false,
  settings: { format: "MDY" },
} as unknown as QuestionV1;

describe("response page times (retest HF-38)", () => {
  const value = { acknowledged: true, acceptedAt: "2026-12-20T03:11:00Z" };

  it("writes when consent was recorded in the viewer's zone", () => {
    const text = answerDetailValue(consent, value, {
      zone: { timeZone: "Asia/Kolkata", locale: "en-GB" },
    });
    expect(text).toContain("Recorded: 20 Dec 2026, 08:41");
    expect(text).not.toContain("UTC");
    expect(text).not.toContain("2026-12-20T");
  });

  it("shows a date answer as 24 Dec 2026 whatever order it was typed in", () => {
    expect(answerDetailValue(date, "2026-12-24")).toBe("24 Dec 2026");
    expect(previewAnswerValue(date, "2026-12-24")).toBe("24 Dec 2026");
  });
});

describe("consent certificate text (retest HF-58)", () => {
  it("drops the formatting marks for a PDF", async () => {
    const { noticePlainText } = await import("@/domains/leads/certificates");
    expect(
      noticePlainText(
        "## Your data\nWe keep **your answers** for a year.\n- Email\n- [Policy](https://x.test/p)",
      ),
    ).toBe(
      "Your data\nWe keep your answers for a year.\n• Email\n• Policy (https://x.test/p)",
    );
  });
});
