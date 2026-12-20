import { describe, expect, it } from "vitest";
import { withEncryptedCounts, type QuestionSummary } from "@/domains/responses/summary";
import { encryptedLine } from "@/domains/responses/summary-line";

/** Bug list HF-107: locked encrypted answers are counted, not "0 answered". */
describe("encrypted answers in Summary", () => {
  const text = (id: string, answered: number): QuestionSummary =>
    ({
      kind: "text",
      questionId: id,
      number: 1,
      label: id,
      answered,
      samples: [],
    }) as unknown as QuestionSummary;

  it("counts each question's encrypted answers from the stored ids", () => {
    const out = withEncryptedCounts(
      [text("q_name", 3), text("q_history", 0)],
      [
        { encrypted_question_ids: ["q_history"] },
        { encrypted_question_ids: ["q_history"] },
        { encrypted_question_ids: null },
      ],
    );
    expect(out[0].encrypted).toBeUndefined();
    expect(out[1].encrypted).toBe(2);
  });

  it("says how many are encrypted", () => {
    expect(encryptedLine({ answered: 12 })).toBe("12 answered");
    expect(encryptedLine({ answered: 0, encrypted: 2 })).toBe("2 encrypted answers");
    expect(encryptedLine({ answered: 0, encrypted: 1 })).toBe("1 encrypted answer");
    expect(encryptedLine({ answered: 3, encrypted: 2 })).toBe("3 answered · 2 encrypted");
  });
});
