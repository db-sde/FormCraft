import { describe, expect, it } from "vitest";
import {
  customHeaderProblem,
  customHeadersFrom,
  maskHeaderValue,
} from "@/domains/webhooks/headers";
import { parseDeliveryQuery, respondentFromAnswers } from "@/domains/webhooks/log";

describe("webhook custom headers (other screens §4)", () => {
  it("accepts an ordinary header", () => {
    expect(
      customHeaderProblem({ name: "Authorization", value: "Bearer abc" }),
    ).toBeNull();
  });

  it("refuses headers FormCraft or HTTP owns, bad names and multi-line values", () => {
    expect(customHeaderProblem({ name: "Content-Type", value: "x" })).toMatch(/set by/);
    expect(customHeaderProblem({ name: "X-FormCraft-Event", value: "x" })).toMatch(
      /set by/,
    );
    expect(customHeaderProblem({ name: "Bad Name", value: "x" })).toMatch(/valid/);
    expect(customHeaderProblem({ name: "X-Key", value: "a\r\nInjected: 1" })).toMatch(
      /lines/,
    );
    expect(customHeaderProblem({ name: "X-Key", value: "" })).toMatch(/value/);
  });

  it("drops anything unexpected in the stored column", () => {
    expect(
      customHeadersFrom([
        { name: "X-Key", value: "1" },
        { name: "Host", value: "evil" },
        "junk",
        null,
      ]),
    ).toEqual([{ name: "X-Key", value: "1" }]);
    expect(customHeadersFrom({})).toEqual([]);
  });

  it("masks values, showing the last four only when long enough", () => {
    expect(maskHeaderValue("sk_live_1234567890")).toBe("••••••7890");
    expect(maskHeaderValue("short")).toBe("••••••");
  });
});

describe("delivery log", () => {
  it("names the respondent from a contact answer, else an email", () => {
    expect(
      respondentFromAnswers({ q1: "hi", q2: { name: "Asha Rao", email: "a@x.io" } }),
    ).toBe("Asha Rao");
    expect(respondentFromAnswers({ q1: "asha@example.com" })).toBe("asha@example.com");
    expect(respondentFromAnswers({ q1: { firstName: "Asha", lastName: "Rao" } })).toBe(
      "Asha Rao",
    );
    expect(respondentFromAnswers({ q1: "nothing here" })).toBeNull();
  });

  it("falls back to safe defaults for unknown parameters", () => {
    expect(parseDeliveryQuery({ filter: "nope", range: "90d", before: "x" })).toEqual({
      filter: "all",
      range: "15d",
      q: "",
      before: null,
    });
    expect(
      parseDeliveryQuery({ filter: "failed", range: "24h", q: "  ab  " }),
    ).toMatchObject({
      filter: "failed",
      range: "24h",
      q: "ab",
    });
  });
});
