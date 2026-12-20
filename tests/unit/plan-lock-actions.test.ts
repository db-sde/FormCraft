import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Bug list HF-110: P3 controls a plan doesn't include are refused by the
 * server, not only greyed out. "Sign everyone out" on the respondent
 * portal (Business) and "Send me a test" for recovery emails (Pro).
 */

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const state = vi.hoisted(() => ({
  entitlements: {} as Record<string, unknown>,
  signedOut: 0,
  tests: 0,
}));

const FORM = "22222222-2222-4222-8222-222222222222";

function chain(result: unknown) {
  const self: Record<string, unknown> = {};
  for (const name of ["select", "eq", "is", "in", "order", "limit"])
    self[name] = () => self;
  self.maybeSingle = async () => ({ data: result, error: null });
  return self;
}

vi.mock("@/lib/auth/current-workspace", () => ({
  getCurrentWorkspace: async () => ({
    supabase: {
      from: () => chain(null),
      auth: {
        getUser: async () => ({
          data: { user: { id: "u1", email: "owner@example.com" } },
        }),
      },
    },
    user: { id: "u1", email: "owner@example.com" },
    workspace: { id: "ws", role: "owner" },
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({ from: () => chain({ id: FORM }) }),
}));
vi.mock("@/domains/audit/record", () => ({ recordAudit: vi.fn(async () => undefined) }));
vi.mock("@/domains/workspaces", () => ({
  canEdit: () => true,
  canAdmin: () => true,
}));
vi.mock("@/domains/workspaces/permissions", () => ({ hasPermission: async () => true }));
vi.mock("@/domains/abuse/shared-rate-limit", () => ({
  hitRateLimit: async () => ({ allowed: true }),
}));
vi.mock("@/domains/billing", () => ({
  getWorkspacePlan: async () => ({ entitlements: state.entitlements }),
}));
vi.mock("@/domains/billing/entitlements", async (original) => ({
  ...(await original<typeof import("@/domains/billing/entitlements")>()),
  getWorkspacePlan: async () => ({ entitlements: state.entitlements }),
}));
vi.mock("@/domains/portal/manage", () => ({
  savePortal: vi.fn(),
  signEveryoneOut: async () => {
    state.signedOut += 1;
    return 2;
  },
}));
vi.mock("@/domains/forms/queries", () => ({ getPublishedSchema: async () => null }));
vi.mock("@/domains/recovery/server", () => ({
  deleteUnfinished: vi.fn(),
  readRecoverySettings: vi.fn(),
  saveRecoverySettings: vi.fn(),
  sendRecoveryTest: async () => {
    state.tests += 1;
    return null;
  },
}));

const portal = await import("@/app/(dashboard)/settings/portal-actions");
const recovery =
  await import("@/app/(form)/forms/[id]/(sections)/settings/recovery-actions");

beforeEach(() => {
  state.entitlements = {};
  state.signedOut = 0;
  state.tests = 0;
});

describe("P3 plan locks on the server (HF-110)", () => {
  it("refuses Sign everyone out without the respondent portal", async () => {
    state.entitlements = { respondent_portal: false };
    expect(await portal.signEveryoneOutAction()).toEqual({
      ok: false,
      message:
        "Respondent portal isn't included in your plan. Available on Business and up.",
    });
    expect(state.signedOut).toBe(0);
    state.entitlements = { respondent_portal: true };
    expect(await portal.signEveryoneOutAction()).toMatchObject({ ok: true });
    expect(state.signedOut).toBe(1);
  });

  it("refuses a recovery email test without recovery emails", async () => {
    state.entitlements = { recovery_emails: false };
    const refused = await recovery.testRecoveryAction(FORM);
    expect(refused.ok).toBe(false);
    expect(state.tests).toBe(0);
    state.entitlements = { recovery_emails: true };
    expect(await recovery.testRecoveryAction(FORM)).toEqual({
      ok: true,
      to: "owner@example.com",
    });
    expect(state.tests).toBe(1);
  });
});
