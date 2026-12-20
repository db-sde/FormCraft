// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/app/admin/actions", () => ({
  pauseAiAction: vi.fn(),
  requestAiChangeAction: vi.fn(),
}));

import { AiChangeForm } from "@/app/admin/(portal)/ai/ai-forms";
import { formsBreakdown } from "@/lib/admin/format";
import { requestTitle } from "@/lib/admin/requests";
import { isOneOff, overdueDrillAlert, restoreDrillDue } from "@/lib/admin/health";

afterEach(cleanup);

/** Fix retest, group 7: the staff portal. */
describe("a customer's Forms tile (N-12)", () => {
  it("says the Forms list's states, singular for one", () => {
    expect(formsBreakdown({ forms: 2, live_forms: 1 })).toBe("1 live, 1 draft");
    expect(formsBreakdown({ forms: 5, live_forms: 2 })).toBe("2 live, 3 drafts");
    expect(
      formsBreakdown({ forms: 6, live_forms: 4, closed_forms: 1, paused_forms: 1 }),
    ).toBe("2 live, 1 closed, 1 paused, 2 drafts");
    expect(formsBreakdown({ forms: 1, live_forms: 1 })).toBe("1 live");
  });
});

describe("approval titles for a role change (N-13)", () => {
  it("reads right for every role", () => {
    const title = (role: string) =>
      requestTitle({
        action: "staff.set_role",
        target_type: "staff",
        target_id: "u1",
        payload: { role },
        context: { target_name: "Test 2" },
      });
    expect(title("support")).toBe("Change Test 2's role to Support");
    expect(title("read_only")).toBe("Change Test 2's role to Read only");
  });
});

describe("the AI change form's Discard (N-14)", () => {
  it("stays off until something is changed", () => {
    render(<AiChangeForm models={["model-a"]} settings={[]} />);
    const discard = screen.getByRole("button", { name: "Discard" });
    expect(discard).toBeDisabled();
    fireEvent.click(screen.getAllByRole("radio", { name: "On" })[0]!);
    expect(discard).toBeEnabled();
    fireEvent.click(discard);
    expect(discard).toBeDisabled();
  });
});

describe("the restore drill when it's past due (HF-95)", () => {
  const now = Date.parse("2026-12-20T12:00:00Z");
  it("is overdue 90 days after a good drill, 7 after a failed one", () => {
    expect(
      restoreDrillDue({ tested_at: "2026-09-10T12:00:00Z", succeeded: true }, now),
    ).toEqual({ due: "2026-12-09T12:00:00.000Z", overdue: true });
    expect(
      restoreDrillDue({ tested_at: "2026-12-15T12:00:00Z", succeeded: false }, now),
    ).toEqual({ due: "2026-12-22T12:00:00.000Z", overdue: false });
    expect(restoreDrillDue(undefined, now)).toEqual({ due: null, overdue: false });
  });
  it("raises a warning that closes on its own", () => {
    const alert = overdueDrillAlert("2026-12-09T12:00:00.000Z", now);
    expect(alert).toMatchObject({
      severity: "warning",
      first_seen_at: "2026-12-09T12:00:00.000Z",
    });
    expect(isOneOff(alert.kind)).toBe(false);
  });
});
