import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000";
// Emailed links (sign-up, password reset) are built from the app URL, so
// the server under test must know the address the tests use.
process.env.NEXT_PUBLIC_APP_URL = baseURL;

// The app under test talks to a fake Stripe that payments.spec.ts runs
// (never the real API). The test server inherits this.
export const FAKE_STRIPE_PORT = 4600;
process.env.STRIPE_API_BASE ??= `http://127.0.0.1:${FAKE_STRIPE_PORT}`;
// Stripe Connect is on in tests, against the same fake.
process.env.STRIPE_CONNECT_CLIENT_ID ??= "ca_e2e_fake_client";
process.env.STRIPE_CONNECT_SECRET_KEY ??= "sk_test_e2e_platform";

// Likewise the AI features talk to a stand-in Messages API that
// ai.spec.ts runs. The base URL is always overridden, so a real key in
// the environment can never reach the real API from a test run.
export const FAKE_AI_PORT = 4601;
process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${FAKE_AI_PORT}`;
process.env.ANTHROPIC_API_KEY ??= "e2e-test-key";

// And Airtable (master spec Phase 6) is a fake that phase6.spec.ts runs;
// the base URL is always overridden so a test never reaches the real API.
export const FAKE_AIRTABLE_PORT = 4602;
process.env.AIRTABLE_API_BASE = `http://127.0.0.1:${FAKE_AIRTABLE_PORT}`;
process.env.AIRTABLE_CLIENT_ID ??= "e2e-airtable-client";
process.env.AIRTABLE_CLIENT_SECRET ??= "e2e-airtable-secret";

// The apps connected with a pasted key (P2 spec 1): every call goes to a
// stand-in integration-hub.spec.ts runs, never to the real services.
export const FAKE_CONNECTORS_PORT = 4610;
process.env.CONNECTOR_API_BASE = `http://127.0.0.1:${FAKE_CONNECTORS_PORT}`;

// Email: a stand-in Resend API (tests/e2e/fake-email-server.mjs), so email
// features are on in tests and nothing is ever really sent — the base URL
// is always overridden, whatever key the environment has.
export const FAKE_EMAIL_PORT = 4604;
process.env.RESEND_BASE_URL = `http://127.0.0.1:${FAKE_EMAIL_PORT}`;
process.env.RESEND_API_KEY ||= "re_e2e_fake_key";

// Google Places (F-65): a stand-in features-49-68.spec.ts serves. Always
// overridden, so a test never reaches (or bills) the real API.
export const FAKE_PLACES_PORT = 4605;
process.env.PLACES_API_BASE = `http://127.0.0.1:${FAKE_PLACES_PORT}`;
process.env.GOOGLE_PLACES_API_KEY = "e2e-places-key";

// Razorpay (master spec Phase 7): its API and its Checkout script are
// stand-ins that phase7.spec.ts serves — never the real ones in a test.
export const FAKE_RAZORPAY_PORT = 4603;
process.env.RAZORPAY_API_BASE = `http://127.0.0.1:${FAKE_RAZORPAY_PORT}`;
process.env.RAZORPAY_CHECKOUT_SCRIPT = `http://127.0.0.1:${FAKE_RAZORPAY_PORT}/checkout.js`;

// Meta's Graph API (Formflow features, stage 3): a stand-in
// meta-capi.spec.ts serves, so a test never sends an event to Meta.
export const FAKE_META_PORT = 4606;
process.env.META_GRAPH_BASE = `http://127.0.0.1:${FAKE_META_PORT}`;

// YouTube, Vimeo and Loom lookups (P1 spec 2: video titles and posters):
// a stand-in video-media.spec.ts serves, so a test never reaches them.
export const FAKE_VIDEO_PORT = 4607;
process.env.VIDEO_PROVIDER_BASE = `http://127.0.0.1:${FAKE_VIDEO_PORT}`;
// The 17 services media blocks link to (P1 spec 13): a stand-in
// media-embeds.spec.ts serves.
export const FAKE_EMBED_PORT = 4608;
process.env.EMBED_PROVIDER_BASE = `http://127.0.0.1:${FAKE_EMBED_PORT}`;
// Instagram, Facebook and Threads previews (P1 spec 13) need a Meta app
// token; a made-up one, sent only to the stand-in above.
process.env.META_OEMBED_TOKEN ??= "e2e-meta-app|e2e-client-token";

// Lead checks (P2 spec 5): mail-server lookups and the throwaway-domain
// list go to a stand-in (tests/e2e/fake-dns-server.mjs), never to real
// DNS or GitHub.
export const FAKE_DNS_PORT = 4609;
process.env.EMAIL_DNS_SERVERS = `127.0.0.1:${FAKE_DNS_PORT}`;
process.env.DISPOSABLE_DOMAINS_URL = `http://127.0.0.1:${FAKE_DNS_PORT}/disposable.txt`;

export default defineConfig({
  testDir: "./tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  fullyParallel: true,
  // Assertions wait up to 10s (5 by default): pages render server-side
  // against a local Supabase, which a busy machine slows down.
  expect: { timeout: 10_000 },
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // Locally: 3 by default (the app server, Supabase in Docker and the
  // browsers share one machine; more made timing-based tests flaky).
  // PW_WORKERS overrides.
  workers: process.env.PW_WORKERS
    ? Number(process.env.PW_WORKERS)
    : process.env.CI
      ? 2
      : 3,
  reporter: [["html", { open: "never" }]],
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    // Phone-sized Chromium (runs everywhere CI does, unlike WebKit),
    // limited to the respondent experience and the page smoke test.
    {
      name: "mobile",
      use: { ...devices["Pixel 7"] },
      testMatch: [
        "smoke.spec.ts",
        "lead-capture.spec.ts",
        "form-starts.spec.ts",
        "partial-response-resume.spec.ts",
        // Respondent screens added since: classic pages and kiosk, the
        // booking slot picker, uploads. (Payment specs run fake providers
        // on fixed ports, so they stay desktop-only.)
        "phase1.spec.ts",
        "phase5.spec.ts",
        "file-upload.spec.ts",
        // Question types §6: typed boxes and the calendar's bottom sheet.
        "date-question.spec.ts",
        // Dependent dropdowns (P3 spec 57): the respondent's picker.
        "dependent-dropdowns.spec.ts",
      ],
    },
  ],
  webServer: [
    {
      command: "node tests/e2e/fake-email-server.mjs",
      url: `http://127.0.0.1:${FAKE_EMAIL_PORT}/`,
      reuseExistingServer: true,
    },
    {
      command: "node tests/e2e/fake-dns-server.mjs",
      url: `http://127.0.0.1:${FAKE_DNS_PORT}/`,
      reuseExistingServer: true,
    },
    {
      // CI builds in its own step first (E2E_PREBUILT); locally the
      // build runs here.
      command: process.env.E2E_PREBUILT
        ? "npm run start"
        : "npm run build && npm run start",
      // Wait for (or reuse) the server the tests will actually hit, so a
      // custom base URL never "reuses" an unrelated app on port 3000.
      url: baseURL,
      reuseExistingServer: !process.env.CI,
      timeout: 120000,
    },
  ],
});
