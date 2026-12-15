import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  MAX_DELIVERY_ATTEMPTS,
  isExhausted,
  nextBackoffDelayMs,
} from "@/domains/webhooks/backoff";
import {
  parseRetryAfter,
  redactValues,
  requestSummary,
} from "@/domains/connectors/framework";
import { APPS } from "@/domains/connectors/catalog";
import { CONNECTOR_PLAN_FEATURE } from "@/domains/connectors/plans";
import { LINK_PROVIDERS } from "@/domains/connectors/links";
import {
  CATEGORIES,
  TILES,
  matchesSearch,
  sortTiles,
} from "@/domains/connectors/directory";
import { parseLogQuery } from "@/domains/connectors/log";
import { apiUrl, bareHost } from "@/domains/connectors/providers/keyed";
import {
  PROPERTY_NAME,
  RESERVED_PROPERTIES,
} from "@/domains/connectors/providers/analytics";

/** The integration hub (P2 spec 1): what doesn't need a database. */

describe("retries", () => {
  it("try 7 times over about 21 hours: 1, 5, 30 minutes, then 2, 6, 12 hours", () => {
    expect(MAX_DELIVERY_ATTEMPTS).toBe(7);
    const waits = [1, 2, 3, 4, 5, 6].map((n) => nextBackoffDelayMs(n)! / 60_000);
    expect(waits).toEqual([1, 5, 30, 120, 360, 720]);
    expect(nextBackoffDelayMs(7)).toBeNull();
    expect(isExhausted(7)).toBe(true);
    const hours = waits.reduce((a, b) => a + b, 0) / 60;
    expect(hours).toBeGreaterThan(20);
    expect(hours).toBeLessThan(22);
  });

  it("read Retry-After as seconds or a date", () => {
    const now = Date.parse("2026-12-15T10:00:00Z");
    expect(parseRetryAfter("120", now)).toBe(120_000);
    expect(parseRetryAfter("Tue, 15 Dec 2026 10:05:00 GMT", now)).toBe(300_000);
    expect(parseRetryAfter("Tue, 15 Dec 2026 09:00:00 GMT", now)).toBe(0);
    expect(parseRetryAfter("soon", now)).toBeNull();
    expect(parseRetryAfter(null, now)).toBeNull();
  });
});

describe("the delivery log keeps no answers", () => {
  const fields = { name: "Priya Shah", email: "Priya@Example.com", age: 34, ok: "y" };

  it("keeps field names and sizes only", () => {
    expect(requestSummary({ ...fields, empty: null })).toEqual([
      { field: "name", size: 10 },
      { field: "email", size: 17 },
      { field: "age", size: 2 },
      { field: "ok", size: 1 },
    ]);
  });

  it("takes the response's values out of an app's error, whatever the case", () => {
    expect(
      redactValues("priya@example.com is not valid for Priya Shah (age 34)", fields),
    ).toBe("[answer] is not valid for [answer] (age 34)");
    // Short values would blank ordinary words: left alone.
    expect(redactValues("y is ok", { a: "y" })).toBe("y is ok");
    expect(redactValues("cost (1.5)", { a: "(1.5)" })).toBe("cost [answer]");
  });
});

describe("the catalogue", () => {
  it("has a tile for every app on the framework, in a known category", () => {
    for (const app of APPS) {
      const tile = TILES.find(
        (t) => t.target.kind === "app" && t.target.provider === app.provider,
      );
      expect(tile, app.provider).toBeDefined();
    }
    const keys = TILES.map((t) => t.key);
    expect(new Set(keys).size).toBe(keys.length);
    const categories = CATEGORIES.map((c) => c.key) as string[];
    for (const t of TILES) expect(categories).toContain(t.category);
  });

  it("badges a framework app with the plan its connector needs", () => {
    for (const t of TILES) {
      if (t.target.kind !== "app") continue;
      expect(t.feature, t.key).toBe(CONNECTOR_PLAN_FEATURE[t.target.provider]);
    }
  });

  it("marks the new apps New, and every LINK_PROVIDER is offered", () => {
    expect(
      TILES.filter((t) => t.isNew)
        .map((t) => t.key)
        .sort(),
    ).toEqual([
      "activecampaign",
      "brevo",
      "close",
      "coda",
      "discord",
      "freshsales",
      "leadsquared",
      "mailerlite",
      "mixpanel",
      "segment",
      "supabase",
      "teams",
    ]);
    for (const p of LINK_PROVIDERS)
      expect(TILES.some((t) => t.target.kind === "app" && t.target.provider === p)).toBe(
        true,
      );
  });

  it("sorts by popularity, newness or name, and searches name, line and category", () => {
    const popular = sortTiles(TILES, "popular").map((t) => t.key);
    expect(popular[0]).toBe("hubspot");
    const fresh = sortTiles(TILES, "new");
    expect(fresh.slice(0, 12).every((t) => t.isNew)).toBe(true);
    const named = sortTiles(TILES, "name").map((t) => t.name);
    expect(named).toEqual([...named].sort((a, b) => a.localeCompare(b)));
    const crm = TILES.filter((t) => matchesSearch(t, "crm")).map((t) => t.key);
    expect(crm).toEqual(expect.arrayContaining(["freshsales", "salesforce", "close"]));
    expect(TILES.filter((t) => matchesSearch(t, "MIXPANEL")).map((t) => t.key)).toEqual([
      "mixpanel",
    ]);
    expect(TILES.filter((t) => matchesSearch(t, "  ")).length).toBe(TILES.length);
  });

  it("names only real Integrations sections and pages", () => {
    const overview = readFileSync(
      "src/components/integrations/integrations-overview.tsx",
      "utf8",
    );
    for (const t of TILES) {
      if (t.target.kind === "section")
        expect(overview, t.key).toContain(`key: "${t.target.section}"`);
    }
  });
});

describe("the log's filters", () => {
  it("falls back to all results over 7 days", () => {
    expect(parseLogQuery({})).toEqual({ filter: "all", range: "7d", before: null });
    expect(parseLogQuery({ filter: "failed", range: "90d", before: "bad" })).toEqual({
      filter: "failed",
      range: "90d",
      before: null,
    });
    expect(parseLogQuery({ filter: "drop table", range: "1y" })).toMatchObject({
      filter: "all",
      range: "7d",
    });
  });
});

describe("key-connected apps", () => {
  it("tidy a pasted address to its host", () => {
    expect(bareHost("https://Acme.MyFreshworks.com/crm/sales/")).toBe(
      "acme.myfreshworks.com",
    );
    expect(bareHost("api-in21.leadsquared.com.")).toBe("api-in21.leadsquared.com");
  });

  it("send tests to a stand-in, keeping the real host in the path", () => {
    const before = process.env.CONNECTOR_API_BASE;
    process.env.CONNECTOR_API_BASE = "http://127.0.0.1:4610/";
    try {
      expect(apiUrl("https://api.close.com/api/v1/me/?x=1")).toBe(
        "http://127.0.0.1:4610/api.close.com/api/v1/me/?x=1",
      );
    } finally {
      if (before === undefined) delete process.env.CONNECTOR_API_BASE;
      else process.env.CONNECTOR_API_BASE = before;
    }
    expect(apiUrl("https://api.close.com/api/v1/me/")).toBe(
      "https://api.close.com/api/v1/me/",
    );
  });

  it("refuse analytics property names that clash with what's always sent", () => {
    expect(PROPERTY_NAME.test("City")).toBe(true);
    expect(PROPERTY_NAME.test("plan tier")).toBe(true);
    expect(PROPERTY_NAME.test("1st")).toBe(false);
    expect(PROPERTY_NAME.test("")).toBe(false);
    for (const name of ["response_id", "form_id", "form_title", "distinct_id", "time"])
      expect(RESERVED_PROPERTIES.has(name), name).toBe(true);
  });
});
