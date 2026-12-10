import { describe, expect, it, vi } from "vitest";
import { isTransientDbError, withTransientRetry } from "@/lib/supabase/transient";

describe("transient database errors (NF26-02)", () => {
  it("knows a busy database or a dropped connection from a real refusal", () => {
    expect(isTransientDbError({ code: "57014", message: "canceling statement" })).toBe(
      true,
    );
    expect(isTransientDbError({ code: "PGRST003", message: "Timed out" })).toBe(true);
    expect(isTransientDbError({ code: "08006", message: "connection failure" })).toBe(
      true,
    );
    expect(isTransientDbError(Object.assign(new TypeError("fetch failed")))).toBe(true);
    expect(isTransientDbError({ code: "23505", message: "duplicate key" })).toBe(false);
    expect(isTransientDbError({ code: "P0001", message: "workspace_not_active" })).toBe(
      false,
    );
    expect(isTransientDbError(null)).toBe(false);
  });

  it("tries again after a transient error, and not after another", async () => {
    const busy = vi
      .fn()
      .mockRejectedValueOnce({ code: "40P01", message: "deadlock detected" })
      .mockResolvedValueOnce("published");
    await expect(withTransientRetry(busy, { delayMs: 1 })).resolves.toBe("published");
    expect(busy).toHaveBeenCalledTimes(2);

    const refused = vi.fn().mockRejectedValue({ code: "42501", message: "not allowed" });
    await expect(withTransientRetry(refused, { delayMs: 1 })).rejects.toMatchObject({
      code: "42501",
    });
    expect(refused).toHaveBeenCalledTimes(1);

    const down = vi.fn().mockRejectedValue({ code: "PGRST001", message: "down" });
    await expect(
      withTransientRetry(down, { attempts: 3, delayMs: 1 }),
    ).rejects.toBeTruthy();
    expect(down).toHaveBeenCalledTimes(3);
  });
});
