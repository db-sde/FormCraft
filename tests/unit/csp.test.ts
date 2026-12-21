import { describe, expect, it } from "vitest";
import { buildCsp, newNonce } from "@/lib/http/csp";

const parse = (csp: string) =>
  Object.fromEntries(
    csp.split("; ").map((d) => {
      const [name, ...values] = d.split(" ");
      return [name, values];
    }),
  );

describe("Content-Security-Policy", () => {
  const base = { nonce: "abc123", supabaseUrl: "https://proj.supabase.co" };

  it("lets only this response's scripts run, and nothing else in", () => {
    const csp = parse(buildCsp({ ...base, publicForm: false }));
    expect(csp["script-src"]).toEqual(["'self'", "'nonce-abc123'", "'strict-dynamic'"]);
    // Only the app's own in-browser PDF previews (round-two retest HF-101).
    expect(csp["object-src"]).toEqual(["blob:"]);
    expect(csp["frame-src"]).toContain("blob:");
    expect(csp["form-action"]).toEqual(["'self'"]);
    expect(csp["base-uri"]).toEqual(["'self'"]);
    expect(csp["frame-ancestors"]).toEqual(["'none'"]);
    expect(csp["img-src"]).toEqual([
      "'self'",
      "data:",
      "blob:",
      "https://proj.supabase.co",
    ]);
    expect(csp["connect-src"]).toEqual([
      "'self'",
      "https://proj.supabase.co",
      "wss://proj.supabase.co",
    ]);
    expect(csp["upgrade-insecure-requests"]).toEqual([]);
    // No wildcard source anywhere in the app's policy.
    expect(Object.values(csp).flat()).not.toContain("*");
    expect(Object.values(csp).flat()).not.toContain("https:");
  });

  it("lets published forms be embedded and run the creator's pixels", () => {
    const csp = parse(buildCsp({ ...base, publicForm: true }));
    expect(csp["frame-ancestors"]).toEqual(["*"]);
    expect(csp["script-src"]).toContain("https://www.googletagmanager.com");
    expect(csp["connect-src"]).toContain("https://www.google-analytics.com");
  });

  it("lets only published forms load the CAPTCHA (F-26)", () => {
    const form = parse(buildCsp({ ...base, publicForm: true }));
    expect(form["script-src"]).toContain("https://challenges.cloudflare.com");
    expect(form["frame-src"]).toContain("https://challenges.cloudflare.com");
    const app = parse(buildCsp({ ...base, publicForm: false }));
    expect(app["frame-src"]).not.toContain("https://challenges.cloudflare.com");
  });

  it("allows eval and dev sockets only in development", () => {
    const dev = parse(buildCsp({ ...base, publicForm: false, dev: true }));
    expect(dev["script-src"]).toContain("'unsafe-eval'");
    expect(dev["upgrade-insecure-requests"]).toBeUndefined();
    expect(parse(buildCsp({ ...base, publicForm: false }))["script-src"]).not.toContain(
      "'unsafe-eval'",
    );
  });

  it("lets browser error reports reach only the DSN's Sentry host", () => {
    const dsn = "https://abc123@o4507.ingest.us.sentry.io/4508";
    expect(
      parse(buildCsp({ ...base, publicForm: false, sentryDsn: dsn }))["connect-src"],
    ).toContain("https://o4507.ingest.us.sentry.io");
    // Not a Sentry host, or the staff portal: nothing added.
    expect(
      parse(
        buildCsp({ ...base, publicForm: false, sentryDsn: "https://x@evil.example/1" }),
      )["connect-src"],
    ).toEqual(["'self'", "https://proj.supabase.co", "wss://proj.supabase.co"]);
    expect(
      parse(buildCsp({ ...base, publicForm: false, admin: true, sentryDsn: dsn }))[
        "connect-src"
      ],
    ).toEqual(["'self'"]);
  });

  it("makes a different nonce each time", () => {
    expect(newNonce()).not.toBe(newNonce());
    expect(newNonce()).toMatch(/^[A-Za-z0-9+/]{22}==$/);
  });
});

describe("the staff portal's policy", () => {
  it("loads and frames nothing but its own server", () => {
    const d = parse(
      buildCsp({
        nonce: "n",
        supabaseUrl: "https://abc.supabase.co",
        publicForm: false,
        admin: true,
      }),
    );
    expect(d["connect-src"]).toEqual(["'self'"]);
    expect(d["img-src"]).toEqual(["'self'", "data:", "blob:"]);
    expect(d["frame-src"]).toEqual(["'none'"]);
    expect(d["frame-ancestors"]).toEqual(["'none'"]);
    expect(d["script-src"]).toContain("'strict-dynamic'");
  });
});

describe("upgrade-insecure-requests", () => {
  it("is only sent over HTTPS (it would break every asset on plain http)", () => {
    const opts = { nonce: "n", supabaseUrl: "https://p.supabase.co", publicForm: false };
    expect(buildCsp({ ...opts, https: true })).toContain("upgrade-insecure-requests");
    expect(buildCsp({ ...opts, https: false })).not.toContain(
      "upgrade-insecure-requests",
    );
  });

  it("keeps blob frames and objects off form pages and the staff portal", () => {
    const base = { nonce: "abc123", supabaseUrl: "https://proj.supabase.co" };
    const form = parse(buildCsp({ ...base, publicForm: true }));
    expect(form["object-src"]).toEqual(["'none'"]);
    expect(form["frame-src"]).not.toContain("blob:");
    const staff = parse(buildCsp({ ...base, publicForm: false, admin: true }));
    expect(staff["object-src"]).toEqual(["'none'"]);
    expect(staff["frame-src"]).toEqual(["'none'"]);
  });
});
