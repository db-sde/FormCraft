import { afterEach, describe, expect, it, vi } from "vitest";
import {
  agencyOfAppHostHeader,
  blockedOnAppHost,
  signAppHostHeader,
  verifyAppHostHeader,
} from "@/lib/http/app-host";
import { hostUrl } from "@/domains/white-label/app-host";

/** White-label phase C (P1 spec 3): what an agency's own sign-in address
 * never serves, and how its links are built. */
describe("blockedOnAppHost", () => {
  it("blocks Haikuform's own pages, by URL too", () => {
    for (const path of [
      "/pricing",
      "/pricing/",
      "/pricing/compare",
      "/developers",
      "/security",
      "/legal/terms",
      "/gallery",
      "/handover/abc",
    ]) {
      expect(blockedOnAppHost(path), path).toBe(true);
    }
  });

  it("serves the app, sign-in and forms", () => {
    for (const path of [
      "/dashboard",
      "/login",
      "/login/link",
      "/signup",
      "/forgot-password",
      "/auth/confirm",
      "/invite/abc",
      "/settings",
      "/f/abc",
      "/pricingx",
    ]) {
      expect(blockedOnAppHost(path), path).toBe(false);
    }
  });
});

describe("hostUrl", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("is https in production", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://app.haikuform.com");
    expect(hostUrl("forms.acme.agency")).toBe("https://forms.acme.agency");
  });

  it("keeps a local build's scheme and port", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://localhost:3007");
    expect(hostUrl("wl-a.localhost")).toBe("http://wl-a.localhost:3007");
  });

  it("is https with no app address", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    expect(hostUrl("forms.acme.agency")).toBe("https://forms.acme.agency");
  });
});

describe("the app host header", () => {
  const agency = "6f1c2a8e-0b7d-4c1e-9a55-3d2f0e9b7c41";

  it("keeps only a copy this server signed", async () => {
    const signed = await signAppHostHeader(agency);
    expect(await verifyAppHostHeader(signed)).toBe(agency);
    expect(agencyOfAppHostHeader(signed)).toBe(agency);
    for (const forged of [
      agency,
      `${agency}.${"0".repeat(64)}`,
      signed.replace(agency, "7f1c2a8e-0b7d-4c1e-9a55-3d2f0e9b7c41"),
      `${signed}.x`,
      "",
      null,
    ]) {
      expect(await verifyAppHostHeader(forged), String(forged)).toBeNull();
    }
  });
});
