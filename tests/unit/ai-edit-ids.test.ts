import { describe, expect, it } from "vitest";
import { withoutIds } from "@/domains/ai/form-edit";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";

const schema = {
  questions: [
    { id: "w1", type: "welcome_screen", order: 0, label: "Hi" },
    { id: "q1", type: "short_text", order: 1, label: "Name" },
    { id: "q2", type: "email", order: 2, label: "Email" },
    { id: "email", type: "short_text", order: 3, label: "Other" },
    { id: "q12", type: "short_text", order: 4, label: "Twelve" },
  ],
  endings: [{ id: "end_1", title: "Thanks!" }],
} as unknown as FormSchemaV1;

describe("Edit with AI reply (round-two retest)", () => {
  it("drops ids in brackets and names bare ones", () => {
    expect(withoutIds("Made the email question (q2) required.", schema)).toBe(
      "Made the email question required.",
    );
    expect(withoutIds("Moved q12 after q1, then jump to end_1.", schema)).toBe(
      "Moved question 4 after question 1, then jump to “Thanks!”.",
    );
  });

  it("leaves ordinary words alone", () => {
    expect(withoutIds("Asks for an email address.", schema)).toBe(
      "Asks for an email address.",
    );
  });
});
