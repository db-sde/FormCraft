// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/app/admin/actions", () => ({ requestWorkspaceChangeAction: vi.fn() }));

import { PlanChange } from "@/app/admin/(portal)/customers/[id]/plan-change";
import { ENTITLEMENT_KEYS, type Values } from "@/lib/admin/entitlements";

afterEach(cleanup);

/** Every limit at one value, with a few set apart. */
function values(over: Values = {}): Values {
  const v: Values = {};
  for (const k of ENTITLEMENT_KEYS)
    v[k] = typeof over[k] !== "undefined" ? over[k] : null;
  return { ...v, ...over };
}

describe("changing a customer's plan drops custom limits only after a warning (D-12)", () => {
  it("lists each custom limit, old and new, and needs a tick before sending", () => {
    const pro = values({ responses_per_month: 10_000, members: 5 });
    const business = values({ responses_per_month: 50_000, members: 10 });
    render(
      <PlanChange
        workspaceId="w1"
        plans={[
          { id: "pro", name: "Pro", entitlements: pro, monthly_usd: 49 },
          { id: "business", name: "Business", entitlements: business, monthly_usd: 89 },
        ]}
        currentPlan="pro"
        // A custom limit: 25,000 responses instead of the plan's 10,000.
        now={{ ...pro, responses_per_month: 25_000 }}
        onTrial={false}
        paying
      />,
    );
    fireEvent.change(screen.getByRole("combobox", { name: "New plan" }), {
      target: { value: "business" },
    });
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toContain(
      "This resets 1 custom limit set for this customer",
    );
    expect(alert.textContent).toMatch(
      /Responses: 25,000 a month now, 50,000 a month after/,
    );
    // Team members wasn't custom: not listed.
    expect(alert.textContent).not.toContain("Team members");

    fireEvent.change(screen.getByRole("textbox", { name: /reason/i }), {
      target: { value: "Customer upgraded on ticket 12" },
    });
    const send = screen
      .getAllByRole("button")
      .find((b) => /send|approval/i.test(b.textContent ?? ""))!;
    expect(send).toHaveProperty("disabled", true);
    fireEvent.click(screen.getByRole("checkbox", { name: /custom limits will be lost/ }));
    expect(send).toHaveProperty("disabled", false);
  });
});
