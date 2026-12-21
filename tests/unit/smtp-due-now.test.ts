import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { dueNow } from "@/domains/smtp/manage";

describe("emails sent again or moved off SMTP are due at once", () => {
  it("is a few seconds in the past, so a database clock a little behind still takes it", () => {
    const at = Date.parse("2026-12-21T18:51:05.627Z");
    expect(dueNow(at)).toBe("2026-12-21T18:51:00.627Z");
    expect(Date.parse(dueNow())).toBeLessThan(Date.now() - 1_000);
  });
});
