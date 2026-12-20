import { describe, expect, it } from "vitest";
import { stillToDo } from "@/components/signatures/signing-room";
import { defaultNameQuestion } from "@/domains/signatures/setup";

/** Bug list HF-102: "Finish signing" stays off until everything is done,
 * and the line under it says what's left. */
describe("what's still to do before Finish signing", () => {
  it("names the fields left and the consent box", () => {
    expect(stillToDo(2, false)).toBe("Fill in 2 more fields and tick the box to finish.");
    expect(stillToDo(1, true)).toBe("Fill in 1 more field to finish.");
    expect(stillToDo(0, false)).toBe("Tick the box to finish.");
  });

  it("is nothing once every field is filled and consent is ticked", () => {
    expect(stillToDo(0, true)).toBeNull();
  });
});

describe("the respondent signer's name question (HF-105)", () => {
  const welcome = {
    id: "w",
    label: "Welcome to the application",
    type: "welcome_screen",
  };
  const intro = { id: "s", label: "Read this first", type: "statement" };
  const city = { id: "c", label: "City", type: "short_text" };
  const name = { id: "n", label: "Your full name", type: "short_text" };
  const contact = { id: "k", label: "Your details", type: "contact_info" };

  it("is never a welcome or statement screen", () => {
    expect(defaultNameQuestion([welcome, intro, city])).toBe("c");
    expect(defaultNameQuestion([welcome, intro])).toBe("");
  });

  it("prefers a contact question, then a question titled like a name", () => {
    expect(defaultNameQuestion([welcome, city, name])).toBe("n");
    expect(defaultNameQuestion([welcome, city, name, contact])).toBe("k");
  });
});
