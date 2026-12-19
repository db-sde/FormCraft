import { describe, expect, it } from "vitest";
import { defaultProductName } from "@/domains/white-label/names";
import { publicFormUrl } from "@/components/forms/live-link-actions";
import { effectivePermissions } from "@/domains/workspaces/permissions";

/** Bug list group 3: names, live links and permissions. */
describe("white-label product name (HF-21)", () => {
  it("never doubles the possessive", () => {
    expect(defaultProductName("Acme Digital")).toBe("Acme Digital Forms");
    expect(defaultProductName("Priya's Workspace")).toBe("Priya Forms");
    expect(defaultProductName("Priya’s workspace")).toBe("Priya Forms");
    expect(defaultProductName("Acme Workspace")).toBe("Acme Forms");
    expect(defaultProductName("  ")).toBe("Our Forms");
    expect(defaultProductName("x".repeat(60))).toHaveLength(40);
  });
});

describe("live links (HF-21)", () => {
  it("use the custom domain when there is one", () => {
    expect(publicFormUrl("intake", "https://forms.acme.com")).toBe(
      "https://forms.acme.com/intake",
    );
    expect(publicFormUrl("intake")).toMatch(/\/f\/intake$/);
  });
});

describe("member permissions (HF-25)", () => {
  it("follow the role, then the member's own overrides", () => {
    expect(effectivePermissions("viewer", {})).toMatchObject({
      view_responses: true,
      export_responses: false,
      publish: false,
    });
    expect(effectivePermissions("editor", { publish: false })).toMatchObject({
      publish: false,
      manage_integrations: true,
    });
    expect(effectivePermissions("admin", { publish: false }).publish).toBe(true);
  });
});
