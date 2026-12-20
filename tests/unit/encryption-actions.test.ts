import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Encrypted forms (P3 spec 38), the server actions' own checks (review
 * fixes): the decrypted export needs "See responses" and "Export
 * responses" like the CSV export; without "See responses" the keyring
 * holds no form keys; rotating the form key needs a publisher.
 */

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const state = vi.hoisted(() => ({
  role: "editor",
  permissions: {} as Record<string, boolean>,
  exported: 0,
  rotated: 0,
  encryptionOnPlan: true,
  formKeys: 0,
  keysSaved: 0,
}));

const ring = {
  memberKey: { fingerprint: "AAAA BBBB CCCC DDDD" },
  grants: [{ formKeyId: "k1", version: 1, status: "active" }],
};

function chain(result: unknown) {
  const self: Record<string, unknown> = {};
  for (const name of ["select", "eq", "is", "in", "order", "limit"])
    self[name] = () => self;
  self.maybeSingle = async () => ({ data: result, error: null });
  // A count query (the form's keys) is awaited directly.
  self.then = (resolve: (v: unknown) => void) =>
    resolve({ data: null, count: state.formKeys, error: null });
  return self;
}

vi.mock("@/lib/auth/current-workspace", () => ({
  getCurrentWorkspace: async () => ({
    supabase: { from: () => chain({ id: FORM, title: "Patient intake" }) },
    user: { id: "11111111-1111-4111-8111-111111111111", email: "ravi@example.com" },
    workspace: { id: "ws", role: state.role },
  }),
}));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));
vi.mock("@/domains/audit/record", () => ({ recordAudit: vi.fn(async () => undefined) }));
vi.mock("@/domains/workspaces/permissions", () => ({
  hasPermission: async (_s: unknown, _w: string, p: string) =>
    state.permissions[p] ?? true,
}));
vi.mock("@/domains/workspaces/team", () => ({
  canEdit: (role: string) => role !== "viewer",
  canAdmin: (role: string) => role === "owner" || role === "admin",
}));
vi.mock("@/domains/billing/entitlements", () => {
  class EntitlementError extends Error {}
  return {
    EntitlementError,
    requireFeature: async () => {
      if (!state.encryptionOnPlan)
        throw new EntitlementError("Encrypted forms are available on Business and up.");
    },
  };
});
vi.mock("@/domains/abuse", () => ({ hitRateLimit: async () => ({ allowed: true }) }));
vi.mock("@/domains/notifications/mailer", () => ({ defaultSender: () => null }));
vi.mock("@/domains/encryption/server", () => ({ keyring: async () => ring }));
vi.mock("@/domains/encryption/manage", () => ({
  EncryptionError: class extends Error {},
  exportRows: async () => {
    state.exported += 1;
    return { rows: [], truncated: false };
  },
  rotate: async () => {
    state.rotated += 1;
    return { version: 2 };
  },
  remove: vi.fn(),
  saveOwnKey: async () => {
    state.keysSaved += 1;
    return { fingerprint: "AAAA BBBB CCCC DDDD" };
  },
  saveSettings: vi.fn(),
  share: vi.fn(),
  turnOn: vi.fn(),
}));

const FORM = "22222222-2222-4222-8222-222222222222";

const actions = await import("@/app/(form)/forms/[id]/(sections)/encryption-actions");

beforeEach(() => {
  state.role = "editor";
  state.permissions = {};
  state.exported = 0;
  state.rotated = 0;
  state.encryptionOnPlan = true;
  state.formKeys = 0;
  state.keysSaved = 0;
});

describe("encryption actions", () => {
  it("sets up no key on a plan without encryption (HF-110)", async () => {
    state.encryptionOnPlan = false;
    expect(await actions.setUpKeyAction(FORM, {})).toEqual({
      ok: false,
      message: "Encrypted forms are available on Business and up.",
    });
    expect(state.keysSaved).toBe(0);
    // A form that already has encrypted answers still lets a reader in.
    state.formKeys = 1;
    expect(await actions.setUpKeyAction(FORM, {})).toMatchObject({ ok: true });
    state.formKeys = 0;
    state.encryptionOnPlan = true;
    expect(await actions.setUpKeyAction(FORM, {})).toMatchObject({ ok: true });
    expect(state.keysSaved).toBe(2);
  });

  it("the decrypted export needs Export responses, like the CSV export", async () => {
    state.permissions = { export_responses: false };
    expect(await actions.encryptedExportAction(FORM)).toEqual({
      ok: false,
      message: "You don't have permission to export responses.",
    });
    state.permissions = { view_responses: false };
    expect((await actions.encryptedExportAction(FORM)).ok).toBe(false);
    expect(state.exported).toBe(0);
    state.permissions = {};
    expect(await actions.encryptedExportAction(FORM)).toMatchObject({ ok: true });
    expect(state.exported).toBe(1);
  });

  it("without See responses, the keyring holds your own key but no form keys", async () => {
    state.permissions = { view_responses: false };
    const result = await actions.keyringAction(FORM);
    expect(result).toMatchObject({ ok: true, keyring: { grants: [] } });
    if (result.ok) expect(result.keyring.memberKey).toBeTruthy();
    state.permissions = {};
    const full = await actions.keyringAction(FORM);
    if (full.ok) expect(full.keyring.grants).toHaveLength(1);
  });

  it("rotating the form key needs a publisher", async () => {
    state.role = "viewer";
    expect((await actions.rotateFormKeyAction(FORM, { key: {}, grants: [] })).ok).toBe(
      false,
    );
    state.role = "editor";
    state.permissions = { publish: false };
    expect((await actions.rotateFormKeyAction(FORM, { key: {}, grants: [] })).ok).toBe(
      false,
    );
    expect(state.rotated).toBe(0);
    state.permissions = {};
    expect(await actions.rotateFormKeyAction(FORM, { key: {}, grants: [] })).toEqual({
      ok: true,
      version: 2,
    });
  });
});
