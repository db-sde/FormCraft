import { describe, expect, it } from "vitest";
import { titleWithWorkspace } from "@/domains/white-label/names";

describe("page titles on a white-label (round-two retest HF-21)", () => {
  it("leaves the workspace out when the product name holds it", () => {
    expect(titleWithWorkspace("Forms", "Acme Workspace", "Acme Workspace Forms")).toBe(
      "Forms",
    );
    expect(titleWithWorkspace("Trash", "Acme", "Acme")).toBe("Trash");
  });
  it("keeps it otherwise", () => {
    expect(titleWithWorkspace("Forms", "Acme", null)).toBe("Forms · Acme");
    expect(titleWithWorkspace("Forms", "Acme", "Beta Forms")).toBe("Forms · Acme");
  });
});
