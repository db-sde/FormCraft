import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { finishLine, mixedScriptWord } from "@/domains/translation/translate";
import { lineStatus, type TranslationUnit } from "@/domains/forms/translation-units";

/** Bug list HF-32: translation glitches and the Stale mark. */
const unit: TranslationUnit = {
  key: "q.name.label",
  group: "Question 1",
  label: "Title",
  text: "What's your name?",
  max: 500,
  hard: 500,
  kind: "short",
};

describe("one script per word", () => {
  it("finds a stray Latin letter inside a Marathi word", () => {
    expect(mixedScriptWord("तुमचे नाbव काय आहे?", "mr")).toBe("नाbव");
    expect(mixedScriptWord("तुमचे नाव काय आहे?", "mr")).toBeNull();
  });

  it("leaves whole Latin words and placeholders alone", () => {
    expect(mixedScriptWord("तुमचा Email पत्ता ⟦0⟧ आहे का?", "mr")).toBeNull();
    expect(mixedScriptWord("⟦0⟧चे नाव", "mr")).toBeNull();
    expect(mixedScriptWord("WhatsApp नंबर", "hi")).toBeNull();
  });

  it("checks other scripts too, and never Latin languages", () => {
    expect(mixedScriptWord("உங்கள்x பெயர்", "ta")).toBe("உங்கள்x");
    expect(mixedScriptWord("Quel est votre nom ?", "fr")).toBeNull();
  });

  it("flags such a line for a look, keeping the text", () => {
    expect(finishLine(unit, "तुमचे नाbव काय आहे?", [], "mr")).toEqual({
      key: "q.name.label",
      text: "तुमचे नाbव काय आहे?",
      needsLook: true,
      reason: "“नाbव” mixes in Latin letters. Check the spelling.",
    });
    expect(finishLine(unit, "तुमचे नाव काय आहे?", [], "mr").needsLook).toBe(false);
  });
});

describe("the Stale mark", () => {
  const row = {
    lang: "mr",
    key: unit.key,
    text: "तुमचे नाव काय आहे?",
    source_text: unit.text,
    origin: "human" as const,
    locked: true,
    needs_look: false,
  };

  it("is for a line whose source changed after it was saved, not a hand edit", () => {
    expect(lineStatus(unit, row.text, row)).toBe("edited");
    expect(lineStatus({ ...unit, text: "Your full name?" }, row.text, row)).toBe("stale");
  });
});
