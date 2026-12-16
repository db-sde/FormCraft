import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  DEFAULT_TEST_SETTINGS,
  expiresAt,
  formRevision,
  isActive,
  readTestSettings,
  revisionLabel,
} from "@/domains/testing/settings";
import { hashTestToken, newTestToken, TEST_TOKEN_PATTERN } from "@/domains/testing/links";
import { SKIPPED_TEST, testSkipReason } from "@/domains/webhooks/queries";
import { testSubject } from "@/domains/notifications/owner-queue";
import { buildTimeline } from "@/domains/responses/timeline";
import { filtersFromParams } from "@/domains/responses/dashboard";
import { isStripeTestKey, SIMULATED_REF } from "@/domains/payments/test-mode";

describe("test links (P3 spec 55)", () => {
  it("makes 43-character tokens and keeps only their hash", () => {
    const token = newTestToken();
    expect(token).toMatch(TEST_TOKEN_PATTERN);
    expect(newTestToken()).not.toBe(token);
    expect(hashTestToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashTestToken(token)).toBe(hashTestToken(token));
  });

  it("reads settings with safe defaults", () => {
    expect(readTestSettings(null)).toEqual(DEFAULT_TEST_SETTINGS);
    expect(DEFAULT_TEST_SETTINGS).toEqual({
      notify: true,
      confirmation: "members",
      webhooks: false,
      keepDays: 30,
    });
    expect(readTestSettings({ webhooks: true, keepDays: 7 })).toMatchObject({
      webhooks: true,
      keepDays: 7,
    });
    // A keep period that isn't offered falls back to the defaults.
    expect(readTestSettings({ keepDays: 365 })).toEqual(DEFAULT_TEST_SETTINGS);
  });

  it("expires links and tells working ones apart", () => {
    const now = Date.parse("2026-12-16T10:00:00Z");
    expect(expiresAt("24h", now)).toBe("2026-12-17T10:00:00.000Z");
    expect(expiresAt("never", now)).toBeNull();
    expect(isActive({ revoked_at: null, expires_at: null }, now)).toBe(true);
    expect(isActive({ revoked_at: null, expires_at: "2026-12-16T09:00:00Z" }, now)).toBe(
      false,
    );
    expect(isActive({ revoked_at: "2026-12-15T00:00:00Z", expires_at: null }, now)).toBe(
      false,
    );
  });

  it("records and shows what was tested", () => {
    expect(formRevision("draft", { version_number: 12, revision: 14 })).toBe("draft:14");
    expect(formRevision("live", { version_number: 12, revision: 14 })).toBe("v12");
    expect(revisionLabel("draft:14")).toBe("Draft r14");
    expect(revisionLabel("v12")).toBe("v12");
    expect(revisionLabel(null)).toBeNull();
  });
});

describe("what a test response is sent to", () => {
  it("skips every app unless the link sends webhooks, and then only webhook kinds", () => {
    expect(testSkipReason("webhook", { webhooks: false })).toBe(SKIPPED_TEST);
    expect(testSkipReason("webhook", { webhooks: true })).toBeNull();
    expect(testSkipReason("zapier", { webhooks: true })).toBeNull();
    expect(testSkipReason("slack", { webhooks: true })).toBe(SKIPPED_TEST);
    expect(testSkipReason("hubspot", { webhooks: true })).toBe(SKIPPED_TEST);
  });

  it('marks owner emails "[Test]" once', () => {
    expect(testSubject("New response: Pottery")).toBe("[Test] New response: Pottery");
    expect(testSubject("[Test] New response")).toBe("[Test] New response");
  });

  it('offers "Send this one" on deliveries skipped as a test', () => {
    const at = "2026-12-16T10:00:00Z";
    const entries = buildTimeline({
      response: { startedAt: at, lastActiveAt: at, completedAt: at, status: "completed" },
      deliveries: [
        {
          id: "d1",
          kind: "webhook",
          status: "skipped",
          attemptCount: 0,
          lastError: SKIPPED_TEST,
          createdAt: at,
          updatedAt: at,
        },
      ],
      sheets: [
        {
          id: "s1",
          status: "skipped",
          attemptCount: 0,
          lastError: SKIPPED_TEST,
          createdAt: at,
          updatedAt: at,
        },
      ],
      payment: null,
      events: [],
    });
    const replays = entries.filter((e) => e.replay).map((e) => e.replay);
    expect(replays).toEqual([
      { target: "webhook", id: "d1", test: true },
      { target: "sheets", id: "s1", test: true },
    ]);
  });
});

describe("Responses: live, test or all", () => {
  it("shows live responses unless asked", () => {
    expect(filtersFromParams({}).kind).toBeUndefined();
    expect(filtersFromParams({ kind: "test" }).kind).toBe("test");
    expect(filtersFromParams({ kind: "all" }).kind).toBe("all");
    expect(filtersFromParams({ kind: "everything" }).kind).toBeUndefined();
  });
});

describe("payments in test mode", () => {
  it("accepts only test keys", () => {
    expect(isStripeTestKey("sk_test_abc")).toBe(true);
    expect(isStripeTestKey("rk_test_abc")).toBe(true);
    expect(isStripeTestKey("sk_live_abc")).toBe(false);
    expect(SIMULATED_REF.test(`sim_${"a".repeat(32)}`)).toBe(true);
    expect(SIMULATED_REF.test("order_ABC123")).toBe(false);
  });
});
