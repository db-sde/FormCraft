import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { approvalLimitsLine } from "@/domains/approvals/limits-line";

/**
 * Bug list HF-110, the screens: a popup's "when they're about to leave"
 * is locked on a plan without exit intent and never ends up in the code,
 * and the approval limits line reads the plan catalog.
 */

vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }),
  usePathname: () => "/forms/x/share",
}));

const { ShareEmbed } = await import("@/components/forms/share-popover");

afterEach(cleanup);

function popup(exitIntent: boolean) {
  render(
    <ShareEmbed
      slug="spring-survey"
      formId="22222222-2222-4222-8222-222222222222"
      title="Spring survey"
      exitIntent={exitIntent}
    />,
  );
  fireEvent.click(screen.getByRole("button", { name: "Popup" }));
  const when = screen.getByLabelText("When it opens") as HTMLSelectElement;
  return {
    option: [...when.options].find((o) => o.value === "exit")!,
    when,
    code: () => document.querySelector("pre")?.textContent ?? "",
  };
}

describe("exit intent in the embed code (HF-110)", () => {
  it("locks the option and gives no exit code without the feature", () => {
    const { option, when, code } = popup(false);
    expect(option.disabled).toBe(true);
    expect(option.textContent).toContain("Starter");
    // Even if the option is forced, the code never carries it.
    fireEvent.change(when, { target: { value: "exit" } });
    expect(code()).not.toContain("exit");
    expect(screen.getByTestId("plan-lock-exit_intent")).toBeTruthy();
  });

  it("offers it on a plan with exit intent", () => {
    const { option, when, code } = popup(true);
    expect(option.disabled).toBe(false);
    fireEvent.change(when, { target: { value: "exit" } });
    expect(code()).toContain('data-trigger="exit"');
  });
});

describe("approval limits line (HF-110)", () => {
  it("never says Pro allows 0 on a plan without approvals", () => {
    expect(approvalLimitsLine(0, 0, false)).toBe(
      "Pro allows 3 steps and 5 approvers per step. Business allows 10 and 20.",
    );
  });
  it("says what Pro has and what Business adds", () => {
    expect(approvalLimitsLine(3, 5, true)).toBe(
      "Up to 3 steps and 5 approvers per step. Business allows 10 and 20.",
    );
    expect(approvalLimitsLine(10, 20, true)).toBe(
      "Up to 10 steps and 20 approvers per step.",
    );
  });
});
