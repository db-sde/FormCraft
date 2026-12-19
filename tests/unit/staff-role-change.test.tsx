// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock("@/app/admin/actions", () => ({ requestStaffChangeAction: vi.fn() }));

import { StaffChangeButton } from "@/app/admin/(portal)/staff/staff-change-form";

afterEach(cleanup);

describe("changing a staff member's role (HF-94)", () => {
  it("opens on their current role, marked, with Send off until another is picked", () => {
    render(
      <StaffChangeButton
        action="staff.set_role"
        email="sam@example.com"
        name="Sam"
        currentRole="admin"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /^Change role…/ }));
    const role = screen.getByRole("combobox", { name: "New role" }) as HTMLSelectElement;
    expect(role.value).toBe("admin");
    expect(role.selectedOptions[0]!.textContent).toMatch(/\(current\)$/);
    const send = screen.getByRole("button", { name: "Ask to change role" });
    fireEvent.change(screen.getByRole("textbox", { name: /reason/i }), {
      target: { value: "Moving Sam to the support desk" },
    });
    expect(send).toHaveProperty("disabled", true);
    fireEvent.change(role, { target: { value: "support" } });
    expect(send).toHaveProperty("disabled", false);
  });
});
