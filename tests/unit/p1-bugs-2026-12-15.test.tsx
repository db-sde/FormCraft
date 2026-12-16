import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

/**
 * Fixes from the QA retest addendum of 15 Dec 2026 (BUG-54 to BUG-58).
 * BUG-55 is covered in tests/integration/white-label-email.test.ts.
 */

const checkAppHostAction = vi.fn();
vi.mock("@/app/(dashboard)/settings/white-label-actions", () => ({
  addAppHostAction: vi.fn(),
  checkAppHostAction: () => checkAppHostAction(),
  removeAppHostAction: vi.fn(),
}));
const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
vi.mock("@/lib/toast", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { WhiteLabelClientLogin } from "@/components/dashboard/white-label-client-login";
import { customDomainsServing } from "@/domains/domains/custom-domains";

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
});

describe("BUG-58: Check records shows the result at once", () => {
  const pending = {
    host: "clients.acme.example.com",
    status: "pending" as const,
    lastError:
      "No TXT record at _haikuform-challenge.clients.acme.example.com yet. DNS changes can take a while.",
    records: [
      { type: "CNAME", name: "clients.acme.example.com", value: "x", purpose: "Points" },
    ],
  };

  it("turns Verified without waiting for the page to reload", async () => {
    checkAppHostAction.mockResolvedValue({
      ok: true,
      message: "Verified. Your clients can sign in at clients.acme.example.com.",
      host: { host: pending.host, status: "verified", lastError: null },
    });
    render(
      <WhiteLabelClientLogin
        login={pending}
        isHome
        productName="Acme Forms"
        agencyName="Acme"
        enabled={false}
      />,
    );
    expect(screen.getByText(/No TXT record at/)).toBeTruthy();
    // The page's own data doesn't change: router.refresh is a stub here.
    fireEvent.click(screen.getByRole("button", { name: /Check records/ }));
    await waitFor(() =>
      expect(
        screen.getByText(/Verified\. Turn white-label on above: until then/),
      ).toBeTruthy(),
    );
    expect(screen.queryByText(/No TXT record at/)).toBeNull();
  });
});

describe("BUG-57: verified domains are live only when the site attaches them", () => {
  it("is off without Vercel's API token and project", () => {
    vi.stubEnv("VERCEL_API_TOKEN", "");
    vi.stubEnv("VERCEL_PROJECT_ID", "");
    expect(customDomainsServing()).toBe(false);
  });

  it("is on with both", () => {
    vi.stubEnv("VERCEL_API_TOKEN", "test-token");
    vi.stubEnv("VERCEL_PROJECT_ID", "prj_test");
    expect(customDomainsServing()).toBe(true);
  });
});
