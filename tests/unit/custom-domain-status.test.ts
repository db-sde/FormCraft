import { afterEach, describe, expect, it, vi } from "vitest";
import { customDomainOf, customDomainStatus } from "@/domains/domains/custom-domains";

/**
 * Bug list HF-114: a verified custom domain is only used for links
 * (portal, share links, QR codes, embeds) while this site serves custom
 * domains; otherwise the Haikuform address, and the settings say why.
 */

function client(hostname: string | null) {
  const chain: Record<string, unknown> = {};
  for (const name of ["select", "eq", "order", "limit"]) chain[name] = () => chain;
  chain.maybeSingle = async () => ({
    data: hostname ? { hostname } : null,
    error: null,
  });
  return { from: () => chain } as never;
}

afterEach(() => vi.unstubAllEnvs());

describe("customDomainStatus (HF-114)", () => {
  it("is not_set without a verified domain", async () => {
    vi.stubEnv("VERCEL_API_TOKEN", "test-token");
    vi.stubEnv("VERCEL_PROJECT_ID", "prj_test");
    expect(await customDomainStatus(client(null), "ws")).toEqual({
      status: "not_set",
      hostname: null,
    });
    expect(await customDomainOf(client(null), "ws")).toBeNull();
  });

  it("is verified_dns when this site doesn't serve custom domains: links stay on Haikuform", async () => {
    vi.stubEnv("VERCEL_API_TOKEN", "");
    vi.stubEnv("VERCEL_PROJECT_ID", "");
    expect(await customDomainStatus(client("forms.acme.example.com"), "ws")).toEqual({
      status: "verified_dns",
      hostname: "forms.acme.example.com",
    });
    expect(await customDomainOf(client("forms.acme.example.com"), "ws")).toBeNull();
  });

  it("is serving when it does: links use the domain", async () => {
    vi.stubEnv("VERCEL_API_TOKEN", "test-token");
    vi.stubEnv("VERCEL_PROJECT_ID", "prj_test");
    expect(await customDomainOf(client("forms.acme.example.com"), "ws")).toBe(
      "forms.acme.example.com",
    );
  });
});
