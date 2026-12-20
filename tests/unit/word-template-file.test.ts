import { describe, expect, it } from "vitest";
import { wordFileProblem } from "@/domains/doc-templates/settings";

/** Bug list HF-103: a Word template's file is checked as it's picked,
 * not only on Save. */
describe("picking a Word template's file", () => {
  it("takes a .docx up to 10 MB", () => {
    expect(wordFileProblem({ name: "Offer letter.DOCX", size: 40_000 })).toBeNull();
  });

  it("refuses other files with the server's own words", () => {
    expect(wordFileProblem({ name: "notes.txt", size: 10 })).toBe(
      "Upload a Word file (.docx).",
    );
    expect(wordFileProblem({ name: "macro.docm", size: 10 })).toBe(
      "Files with macros (.docm) can't be used. Save it as .docx.",
    );
    expect(wordFileProblem({ name: "big.docx", size: 11 * 1024 * 1024 })).toBe(
      "The file is over 10 MB.",
    );
  });
});
