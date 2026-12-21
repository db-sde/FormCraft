import { createServer, type Server } from "node:http";
import { createHash, createHmac } from "node:crypto";
import { test, expect, type Browser, type Page } from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { saveCredential } from "@/domains/integrations/credentials";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
  loginViaUI,
  setPlan,
} from "./helpers";
import { FAKE_META_PORT } from "../../playwright.config";

/**
 * Formflow features, stage 3: the Meta Conversions API, against a fake
 * Graph API (META_GRAPH_BASE points here) and a stand-in for Meta's
 * pixel library, so nothing ever reaches Meta. A submit sends the
 * pixel's Lead and one server Lead with the same event id; a blocked
 * pixel still gets the server's; an unticked consent line sends
 * nothing; an expired token holds events until a new one is pasted; the
 * token never shows; no raw email or phone is stored.
 */
test.describe.configure({ mode: "serial" });

const PIXEL = "710422881931554";
// Long, made-up tokens (Meta's shape: letters and digits).
const TOKEN_A = `EAAGe2e${"A".repeat(40)}Zk4`;
const TOKEN_B = `EAAGe2e${"B".repeat(40)}Xy9`;
const EMAIL = "Priya.Shah@Example.com";
const PHONE = "98123 45678";
const RAZORPAY_WEBHOOK_SECRET = "e2e_meta_razorpay_webhook_secret";
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

type Received = {
  pixel: string;
  body: {
    data: Record<string, unknown>[];
    access_token: string;
    test_event_code?: string;
  };
};
let server: Server;
let received: Received[] = [];
let mode: "ok" | "expired" = "ok";

test.beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const match = req.url?.match(/^\/v\d+\.\d+\/(\d+)\/events$/);
      if (req.method !== "POST" || !match) {
        res.writeHead(404).end();
        return;
      }
      received.push({ pixel: match[1], body: JSON.parse(raw) });
      res.setHeader("content-type", "application/json");
      if (mode === "expired") {
        res.writeHead(400).end(
          JSON.stringify({
            error: {
              code: 190,
              message: "Error validating access token: Session has expired.",
              fbtrace_id: "e2eExpired",
            },
          }),
        );
        return;
      }
      res.writeHead(200).end(
        JSON.stringify({
          events_received: JSON.parse(raw).data.length,
          fbtrace_id: "e2eTrace",
        }),
      );
    });
  });
  await new Promise<void>((resolve) => server.listen(FAKE_META_PORT, resolve));
});

test.afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

const form = {
  schemaVersion: 1,
  meta: { title: "Course enquiry", autoAdvance: false },
  theme: {},
  endings: [{ id: "end", title: "Thanks!", isDefault: true }],
  logic: [],
  questions: [
    {
      id: "q_email",
      type: "email",
      order: 0,
      label: "Your email",
      required: true,
      settings: {},
    },
    { id: "q_phone", type: "phone", order: 1, label: "Your phone", settings: {} },
  ],
} as unknown as FormSchemaV1;

/** Meta's pixel library, stood in: it records calls instead of sending. */
const FAKE_FBEVENTS = `(function(){var f=window.fbq;window.__fbq=[];f.callMethod=function(){window.__fbq.push(Array.prototype.slice.call(arguments))};var q=f.queue||[];for(var i=0;i<q.length;i++)f.callMethod.apply(f,q[i]);f.queue=[];})();`;

async function respondent(
  browser: Browser,
  liveLink: string,
  { consent, pixel }: { consent: boolean; pixel: "loads" | "blocked" },
) {
  // Priya's browser is in India: the phone box starts on +91 there (it
  // follows the browser's region), not on +1 once the page hydrates.
  const context = await browser.newContext({ locale: "en-IN" });
  await context.addCookies([
    {
      name: "_fbp",
      value: "fb.1.1765132440000.1234567890",
      domain: "localhost",
      path: "/",
    },
  ]);
  const page = await context.newPage();
  await page.route("https://connect.facebook.net/**", (route) =>
    pixel === "blocked"
      ? route.abort()
      : route.fulfill({ contentType: "application/javascript", body: FAKE_FBEVENTS }),
  );
  await page.goto(`${liveLink}?fbclid=IwAR_e2eClick`);
  await page.getByRole("textbox").fill(EMAIL);
  await page.getByRole("button", { name: "OK" }).click();
  await page.getByRole("textbox").fill(PHONE);
  const box = page.getByRole("checkbox", { name: /may share my email and phone/ });
  await expect(box).toBeVisible();
  await expect(box).not.toBeChecked();
  await expect(page.getByRole("link", { name: "Privacy policy" })).toHaveAttribute(
    "href",
    "https://example.com/privacy",
  );
  if (consent) await box.check();
  if (pixel === "loads") {
    await expect
      .poll(() =>
        page.evaluate(() => typeof (window as { __fbq?: unknown }).__fbq !== "undefined"),
      )
      .toBe(true);
  }
  await page.getByRole("button", { name: "Submit" }).click();
  await expect(page.getByRole("heading", { name: "Thanks!" })).toBeVisible();
  const calls =
    pixel === "loads"
      ? ((await page.evaluate(() => (window as { __fbq?: unknown[] }).__fbq)) ?? [])
      : [];
  await context.close();
  return calls as unknown[][];
}

async function latestResponse(formId: string, after: string[]) {
  const admin = adminClient();
  let id = "";
  await expect
    .poll(async () => {
      const { data } = await admin
        .from("responses")
        .select("id")
        .eq("form_id", formId)
        .eq("status", "completed");
      id = (data ?? []).map((r) => r.id).find((r) => !after.includes(r)) ?? "";
      return id;
    })
    .not.toBe("");
  return id;
}

async function openMeta(page: Page, formId: string) {
  await page.goto(`/forms/${formId}/integrations?section=meta`);
  await expect(
    page.getByRole("heading", { name: "Meta Pixel and Conversions API" }),
  ).toBeVisible();
}

test("Meta Conversions API: Lead, blocked pixel, consent, expired token, Purchase", async ({
  browser,
  page,
  request,
}) => {
  test.setTimeout(240_000);
  received = [];
  mode = "ok";
  const user = await createConfirmedUser("e2e-meta");
  const admin = adminClient();
  try {
    const { formId, liveLink } = await createPublishedForm(user, form);
    await setPlan(user.userId, "pro");
    // The form takes a payment, so Purchase starts on (NF26-03).
    const { error: payError } = await admin
      .from("forms")
      .update({
        payment_config: {
          provider: "razorpay",
          amount: 24780,
          amountVariableId: null,
          fromOrder: false,
          currency: "inr",
          description: "Course fee",
        },
      })
      .eq("id", formId);
    expect(payError).toBeNull();

    // The owner connects: pixel, settings, then the token.
    await loginViaUI(page, user.email, user.password);
    await openMeta(page, formId);
    await expect(page.getByRole("switch", { name: /^Purchase/ })).toBeChecked();
    await expect(page.getByRole("switch", { name: /^Lead/ })).toBeChecked();
    // Which questions the details come from (NF26-04): the first that
    // fit, unless the owner picks another.
    await expect(page.getByRole("combobox", { name: "Email from" })).toHaveText(
      "The first email question",
    );
    await page.getByRole("combobox", { name: "Phone from" }).click();
    await page.getByRole("option", { name: "Your phone" }).click();
    await page.getByLabel("Pixel ID").fill(PIXEL);
    await page.getByRole("tab", { name: "Privacy" }).click();
    await page.getByLabel("Privacy policy link").fill("https://example.com/privacy");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Saved.")).toBeVisible();
    await page.getByRole("tab", { name: "Setup" }).click();
    await page.getByLabel("Conversions API access token").fill(TOKEN_A);
    await page.getByRole("button", { name: "Save token" }).click();
    await expect(page.getByText("Token saved.")).toBeVisible();
    await expect(page.getByTestId("meta-token-hint")).toHaveText(/^EAAG•+Zk4$/);
    expect(await page.content()).not.toContain(TOKEN_A);
    expect(await page.content()).not.toContain(TOKEN_A.slice(4, 30));
    const { data: stored } = await admin
      .from("meta_capi_settings")
      .select("token, token_hint, status")
      .eq("form_id", formId)
      .single();
    expect(JSON.stringify(stored)).not.toContain(TOKEN_A.slice(4, 30));
    expect(stored?.status).toBe("ok");
    const { data: mapping } = await admin
      .from("meta_capi_settings")
      .select("question_map, events")
      .eq("form_id", formId)
      .single();
    expect(mapping?.question_map).toEqual({ ph: "q_phone" });
    expect(mapping?.events).toMatchObject({ Lead: true, Purchase: true });
    // Respondents below finish without paying; the Purchase step (5)
    // stands in a payment the provider confirmed.
    await admin.from("forms").update({ payment_config: null }).eq("id", formId);

    // 1. Consent ticked, pixel loads: the same event id twice.
    const calls = await respondent(browser, liveLink, { consent: true, pixel: "loads" });
    const r1 = await latestResponse(formId, []);
    expect(calls).toContainEqual(["track", "Lead", {}, { eventID: `lead_${r1}` }]);
    await expect.poll(() => received.length).toBe(1);
    const lead = received[0].body.data[0] as {
      event_name: string;
      event_id: string;
      action_source: string;
      event_source_url: string;
      user_data: Record<string, unknown>;
    };
    expect(received[0].pixel).toBe(PIXEL);
    expect(received[0].body.access_token).toBe(TOKEN_A);
    expect(lead).toMatchObject({
      event_name: "Lead",
      event_id: `lead_${r1}`,
      action_source: "website",
    });
    expect(lead.event_source_url).toMatch(/\/f\/e2e-form-[a-z0-9-]+$/);
    expect(lead.user_data.em).toEqual([sha("priya.shah@example.com")]);
    expect(lead.user_data.ph).toEqual([sha("919812345678")]);
    expect(lead.user_data.fbp).toBe("fb.1.1765132440000.1234567890");
    expect(lead.user_data.fbc).toMatch(/^fb\.1\.\d+\.IwAR_e2eClick$/);
    expect(lead.user_data.client_user_agent).toBeTruthy();
    const { data: r1Row } = await admin
      .from("responses")
      .select("meta_consent, meta_consent_at, meta_consent_text_hash")
      .eq("id", r1)
      .single();
    expect(r1Row?.meta_consent).toBe(true);
    expect(r1Row?.meta_consent_text_hash).toMatch(/^[0-9a-f]{64}$/);

    // 2. Pixel blocked: the server still sends, and says so.
    await respondent(browser, liveLink, { consent: true, pixel: "blocked" });
    const r2 = await latestResponse(formId, [r1]);
    await expect.poll(() => received.length).toBe(2);
    expect(received[1].body.data[0]).toMatchObject({ event_id: `lead_${r2}` });

    // 3. Consent not ticked: nothing to Meta from either side.
    const unticked = await respondent(browser, liveLink, {
      consent: false,
      pixel: "loads",
    });
    const r3 = await latestResponse(formId, [r1, r2]);
    expect(unticked.filter((c) => c[1] === "Lead")).toEqual([]);
    // Recorded just after the reply.
    await expect
      .poll(async () => {
        const { data } = await admin
          .from("responses")
          .select("meta_consent, meta_signals")
          .eq("id", r3)
          .single();
        return data;
      })
      .toEqual({ meta_consent: false, meta_signals: null });

    // Never a raw email, phone or token in the log.
    const { data: rows } = await admin
      .from("meta_capi_deliveries")
      .select("response_id, status, pixel_fired, payload, meta_response, fbtrace_id")
      .eq("form_id", formId);
    expect(rows).toHaveLength(2);
    const log = JSON.stringify(rows);
    expect(log).not.toMatch(/priya|example\.com|98123|9812345678/i);
    expect(log).not.toContain(TOKEN_A.slice(4, 30));
    expect(rows?.find((r) => r.response_id === r1)).toMatchObject({
      status: "sent",
      pixel_fired: true,
      fbtrace_id: "e2eTrace",
    });
    expect(rows?.find((r) => r.response_id === r2)).toMatchObject({
      status: "sent",
      pixel_fired: false,
    });

    // The owner's event log: received 2, one saved by the server.
    await openMeta(page, formId);
    await page.getByRole("tab", { name: "Event log" }).click();
    const stats = page.getByTestId("meta-stats");
    await expect(stats).toContainText(/Received by Meta\s*2/, { useInnerText: true });
    await expect(stats).toContainText(/Pixel blocked, server saved it\s*1/, {
      useInnerText: true,
    });
    await expect(page.getByText(/reached Meta only through the server/)).toBeVisible();
    // A table with its headings (QA NF26-24); the response is a link.
    const table = page.getByRole("table", { name: "Meta events" });
    await expect(table.getByRole("columnheader", { name: "Server send" })).toBeVisible();
    const row = table.getByRole("row").filter({ hasText: `#${r2.slice(0, 6)}` });
    await expect(row.getByRole("link", { name: `#${r2.slice(0, 6)}` })).toHaveAttribute(
      "href",
      `/forms/${formId}/responses/${r2}`,
    );
    await row.getByRole("button", { name: "Lead" }).click();
    await expect(page.getByText("Sent (customer details hashed)")).toBeVisible();
    expect(await page.content()).not.toContain(TOKEN_A.slice(4, 30));

    // The response shows the consent.
    await page.goto(`/forms/${formId}/responses/${r1}`);
    await expect(page.getByTestId("meta-consent")).toContainText("Meta consent: Agreed");

    // 4. The token expires: the event waits, the owner is told.
    mode = "expired";
    await respondent(browser, liveLink, { consent: true, pixel: "blocked" });
    const r4 = await latestResponse(formId, [r1, r2, r3]);
    await expect
      .poll(async () => {
        const { data } = await admin
          .from("meta_capi_deliveries")
          .select("status")
          .eq("response_id", r4)
          .maybeSingle();
        return data?.status;
      })
      .toBe("held");
    const { data: expired } = await admin
      .from("meta_capi_settings")
      .select("status, token_alerted_at")
      .eq("form_id", formId)
      .single();
    expect(expired?.status).toBe("needs_token");
    expect(expired?.token_alerted_at).not.toBeNull();

    // A new token sends what waited.
    mode = "ok";
    const before = received.length;
    await openMeta(page, formId);
    const banner = page
      .getByRole("alert")
      .filter({ hasText: "Your Meta token expired." });
    await expect(banner).toBeVisible();
    await expect(banner).toContainText("1 event is waiting");
    await page
      .getByRole("alert")
      .getByLabel("Conversions API access token")
      .fill(TOKEN_B);
    await banner.getByRole("button", { name: "Save token" }).click();
    await expect(page.getByText(/1 waiting event is being sent/)).toBeVisible();
    await expect.poll(() => received.length).toBe(before + 1);
    const replay = received.at(-1)!;
    expect(replay.body.access_token).toBe(TOKEN_B);
    expect(replay.body.data[0]).toMatchObject({ event_id: `lead_${r4}` });

    // 5. A payment the provider confirmed sends Purchase, with the value:
    // Razorpay's signed webhook reaches the running app, as a real one does.
    const { data: formRow } = await admin
      .from("forms")
      .select("workspace_id")
      .eq("id", formId)
      .single();
    const workspaceId = formRow!.workspace_id;
    await saveCredential(
      admin,
      workspaceId,
      "razorpay",
      {
        keyId: "rzp_test_e2emeta1234",
        keySecret: "e2e_meta_razorpay_key_secret",
        webhookSecret: RAZORPAY_WEBHOOK_SECRET,
      },
      "rzp_test_…1234",
    );
    const providerRef = `order_e2e_${r1.slice(0, 8)}`;
    const { error: attemptError } = await admin.from("payment_attempts").insert({
      form_id: formId,
      response_id: r1,
      provider: "razorpay",
      provider_ref: providerRef,
      amount: 2478000,
      subtotal: 2478000,
      discount: 0,
      currency: "inr",
      status: "pending",
    });
    expect(attemptError).toBeNull();
    const captured = JSON.stringify({
      event: "payment.captured",
      payload: {
        payment: {
          entity: {
            id: "pay_e2e123",
            order_id: providerRef,
            amount: 2478000,
            currency: "INR",
            status: "captured",
          },
        },
      },
    });
    const hook = await request.post(`/api/payments/razorpay/${workspaceId}`, {
      data: captured,
      headers: {
        "content-type": "application/json",
        "x-razorpay-signature": createHmac("sha256", RAZORPAY_WEBHOOK_SECRET)
          .update(captured)
          .digest("hex"),
      },
    });
    expect(hook.status()).toBe(200);
    expect(await hook.json()).toMatchObject({ outcome: "updated" });
    const { data: paidAttempt } = await admin
      .from("payment_attempts")
      .select("status")
      .eq("provider_ref", providerRef)
      .single();
    expect(paidAttempt?.status).toBe("paid");
    await expect
      .poll(() => received.some((r) => r.body.data[0]?.event_name === "Purchase"))
      .toBe(true);
    const purchase = received.find((r) => r.body.data[0]?.event_name === "Purchase")!.body
      .data[0];
    expect(purchase).toMatchObject({
      event_id: `pay_${r1}`,
      custom_data: { value: 24780, currency: "INR" },
    });

    // 6. A test event, with the code, kept in the log as TEST.
    await openMeta(page, formId);
    await page.getByLabel("Test event code").fill("TEST42817");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Saved.")).toBeVisible();
    await page.getByRole("button", { name: "Send test event" }).click();
    await expect(page.getByText(/Test event sent/)).toBeVisible();
    expect(received.at(-1)?.body.test_event_code).toBe("TEST42817");

    // 7. A form with no payment: Purchase starts off (NF26-03), and the
    // settings, pixel and token can be copied from the first form.
    const second = await createPublishedForm(user, {
      ...form,
      meta: { ...form.meta, title: "Second enquiry" },
    } as FormSchemaV1);
    await openMeta(page, second.formId);
    await expect(page.getByRole("switch", { name: /^Purchase/ })).not.toBeChecked();
    await page.getByRole("button", { name: /Copy from another form/ }).click();
    await page.getByRole("menuitem", { name: "Course enquiry" }).click();
    await expect(page.getByText(/^Copied\./)).toBeVisible();
    await expect(page.getByLabel("Pixel ID")).toHaveValue(PIXEL);
    await expect(page.getByTestId("meta-token-hint")).toHaveText(/^EAAG•+/);
  } finally {
    await deleteUser(user.userId);
  }
});
