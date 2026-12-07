import { describe, expect, it } from "vitest";
import type { QuestionV1 } from "@/domains/forms/schema/v1";
import { initialsOf, respondentOf } from "@/domains/responses/respondent";

const q = (id: string, type: string, label: string, order: number) =>
  ({ id, type, label, order, required: false, settings: {} }) as unknown as QuestionV1;

describe("who answered, for the phone inbox (P1-7)", () => {
  const questions = [
    q("company", "short_text", "Company name", 0),
    q("name", "short_text", "What's your name?", 1),
    q("email", "email", "Your email", 2),
  ];

  it("takes the first question asking for a person's name", () => {
    const answers = new Map<string, unknown>([
      ["company", "Acme"],
      ["name", "Anita Kulkarni"],
      ["email", "anita@example.com"],
    ]);
    expect(respondentOf(questions, answers)).toEqual({
      name: "Anita Kulkarni",
      initials: "AK",
      questionId: "name",
    });
  });

  it("falls back to the email, then to nobody", () => {
    expect(respondentOf(questions, new Map([["email", "rahul@example.com"]]))?.name).toBe(
      "rahul@example.com",
    );
    expect(respondentOf(questions, new Map([["company", "Acme"]]))).toBeNull();
    expect(respondentOf(questions, undefined)).toBeNull();
  });

  it("reads a contact block's name, then its email", () => {
    const contact = [q("c", "contact_info", "Contact details", 0)];
    expect(
      respondentOf(contact, new Map([["c", { name: "Priya Menon", email: "p@x.in" }]])),
    ).toMatchObject({ name: "Priya Menon", initials: "PM" });
    expect(respondentOf(contact, new Map([["c", { email: "p@x.in" }]]))).toMatchObject({
      name: "p@x.in",
      initials: "P",
    });
  });

  it("makes initials from the first and last word", () => {
    expect(initialsOf("dev joshi")).toBe("DJ");
    expect(initialsOf("Neha Maria Fernandes")).toBe("NF");
    expect(initialsOf("Cher")).toBe("CH");
    expect(initialsOf("!!")).toBeNull();
  });
});
