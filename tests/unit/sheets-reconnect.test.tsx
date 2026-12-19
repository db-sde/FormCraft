// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("@/app/(form)/forms/[id]/(sections)/integrations/actions", () => ({
  setSpreadsheetIdAction: vi.fn(),
  setSheetsEnabledAction: vi.fn(),
  disconnectSheetsAction: vi.fn(),
}));

import { SheetsPanel } from "@/components/integrations/sheets-panel";

afterEach(cleanup);

const connection = {
  id: "c1",
  formId: "f1",
  spreadsheetId: "sheet-1",
  enabled: false,
  createdAt: "2026-12-01T00:00:00Z",
};

describe("a form's Sheets panel after its Google account is disconnected (HF-84)", () => {
  it("offers Reconnect, to the same sheet", () => {
    render(
      <SheetsPanel
        formId="f1"
        configured
        connection={{ ...connection, disconnected: true }}
        initialSyncLog={[]}
      />,
    );
    const link = screen.getByRole("link", { name: /Reconnect Google Sheets/ });
    expect(link.getAttribute("href")).toBe(
      "/api/integrations/google/authorize?formId=f1",
    );
    expect(screen.getByText(/disconnected in Settings/)).toBeTruthy();
  });

  it("is unchanged for a connected sheet", () => {
    render(
      <SheetsPanel
        formId="f1"
        configured
        connection={{ ...connection, enabled: true, disconnected: false }}
        initialSyncLog={[]}
      />,
    );
    expect(screen.queryByRole("link", { name: /Reconnect/ })).toBeNull();
    expect(screen.getByText("Connected")).toBeTruthy();
  });
});
