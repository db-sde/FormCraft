import { describe, expect, it } from "vitest";
import { planIssuesMessage } from "@/domains/billing/schema-features";
import { SECTION_FEATURES } from "@/components/forms/settings-nav";
import { minimumPlan } from "@/domains/billing/entitlements";
import { PLAN_ENTITLEMENTS } from "@/domains/billing/catalog";

describe("retest: plans and locks", () => {
  it("names which feature needs which plan (N-10)", () => {
    const message = planIssuesMessage(
      [
        { label: "Link themes", verb: "aren't", hint: "Available on Pro and up." },
        { label: "Custom CSS", verb: "isn't", hint: "Available on Starter and up." },
      ],
      "Upgrade to publish.",
    );
    expect(message).toBe(
      "This form uses Link themes and Custom CSS, which aren't included in your plan. Link themes: Pro and up. Custom CSS: Starter and up. Upgrade to publish.",
    );
    // One plan: said once, as before.
    expect(
      planIssuesMessage(
        [
          { label: "A", verb: "isn't", hint: "Available on Pro and up." },
          { label: "B", verb: "isn't", hint: "Available on Pro and up." },
        ],
        "",
      ),
    ).toBe(
      "This form uses A and B, which aren't included in your plan. Available on Pro and up.",
    );
  });

  it("every paid Settings section has a plan to show in the menu (N-11)", () => {
    for (const feature of Object.values(SECTION_FEATURES)) {
      expect(minimumPlan(feature!)).toMatch(/^(Starter|Pro|Business|Agency)$/);
    }
  });

  it("Unfinished responses is Starter and up (HF-10, D-11)", () => {
    expect(PLAN_ENTITLEMENTS.free.partial_responses).toBe(false);
    expect(PLAN_ENTITLEMENTS.starter.partial_responses).toBe(true);
    expect(minimumPlan("partial_responses")).toBe("Starter");
  });
});
