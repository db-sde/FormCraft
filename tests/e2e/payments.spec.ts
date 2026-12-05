import { createServer, type Server } from "node:http";
import { createHmac } from "node:crypto";
import { test, expect } from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { saveCredential } from "@/domains/integrations/credentials";
import { loadCredential } from "@/domains/integrations/credentials";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
  loginViaUI,
} from "./helpers";

/**
 * Stripe payments (P2.17) end to end against a fake Stripe (the app's
 * STRIPE_API_BASE points here, see playwright.config.ts): submit → the
 * server starts Checkout → cancel → "didn't go through" + retry → pay →
 * "Payment received", with the status coming from Stripe, not the
 * browser. Then the webhook: unsigned events are refused, and a paid
 * payment never goes back.
 */
// One fake Stripe on one port: this file's tests run one after another.
test.describe.configure({ mode: "serial" });
const PORT = 4600;
const WEBHOOK_SECRET = "whsec_e2etestsecret";
type FakeSession = {
  id: string;
  success: string;
  cancel: string;
  paid: boolean;
  amount: string;
  metadata: Record<string, string>;
};
const sessions = new Map<string, FakeSession>();
let server: Server;
/** What the app asked of Stripe Connect (other screens §6). */
const connectCalls: { method: string; path: string; body: string; auth: string }[] = [];

test.beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const url = new URL(req.url ?? "/", `http://127.0.0.1:${PORT}`);
      // Stripe Connect: Stripe's sign-in page approves at once and sends
      // the browser back with a code.
      if (url.pathname === "/oauth/authorize") {
        const back = new URL(url.searchParams.get("redirect_uri")!);
        back.searchParams.set("code", "ac_e2e_code");
        back.searchParams.set("state", url.searchParams.get("state")!);
        res.writeHead(302, { location: back.toString() });
        return res.end();
      }
      if (
        url.pathname.startsWith("/oauth/") ||
        url.pathname.startsWith("/v1/webhook_endpoints") ||
        url.pathname === "/v1/account"
      ) {
        connectCalls.push({
          method: req.method ?? "",
          path: url.pathname,
          body: raw,
          auth: String(req.headers.authorization ?? ""),
        });
        res.setHeader("content-type", "application/json");
        const reply =
          url.pathname === "/oauth/token"
            ? {
                access_token: "sk_test_e2e_connected_account",
                stripe_user_id: "acct_1E2Etest7Lq",
                livemode: false,
              }
            : url.pathname === "/v1/webhook_endpoints"
              ? { id: "we_e2e_1", secret: "whsec_e2e_connected" }
              : url.pathname === "/v1/account"
                ? { settings: { dashboard: { display_name: "Moholkar Studio" } } }
                : { deleted: true };
        return res.end(JSON.stringify(reply));
      }
      if (req.method === "POST" && url.pathname === "/v1/checkout/sessions") {
        const form = new URLSearchParams(raw);
        const id = `cs_test_e2e${sessions.size + 1}x${Date.now()}`;
        sessions.set(id, {
          id,
          success: form.get("success_url")!.replace("{CHECKOUT_SESSION_ID}", id),
          cancel: form.get("cancel_url")!,
          paid: false,
          amount: form.get("line_items[0][price_data][unit_amount]")!,
          metadata: { response_id: form.get("metadata[response_id]")! },
        });
        res.setHeader("content-type", "application/json");
        return res.end(
          JSON.stringify({
            id,
            url: `http://127.0.0.1:${PORT}/pay/${id}`,
            livemode: false,
          }),
        );
      }
      const pay = /^\/pay\/(cs_[\w]+)$/.exec(url.pathname);
      if (pay && sessions.has(pay[1])) {
        const s = sessions.get(pay[1])!;
        res.setHeader("content-type", "text/html");
        return res.end(
          `<h1>Fake Stripe checkout</h1><p>${s.amount}</p><a href="/pay/${s.id}/ok">Pay</a> <a href="${s.cancel}">Cancel</a>`,
        );
      }
      const ok = /^\/pay\/(cs_[\w]+)\/ok$/.exec(url.pathname);
      if (ok && sessions.has(ok[1])) {
        const s = sessions.get(ok[1])!;
        s.paid = true;
        res.writeHead(302, { location: s.success });
        return res.end();
      }
      const get = /^\/v1\/checkout\/sessions\/(cs_[\w]+)$/.exec(url.pathname);
      if (get && sessions.has(get[1])) {
        const s = sessions.get(get[1])!;
        res.setHeader("content-type", "application/json");
        return res.end(
          JSON.stringify({
            id: s.id,
            payment_status: s.paid ? "paid" : "unpaid",
            status: s.paid ? "complete" : "open",
            metadata: s.metadata,
          }),
        );
      }
      res.statusCode = 404;
      res.end("{}");
    });
  });
  await new Promise<void>((resolve) => server.listen(PORT, "127.0.0.1", resolve));
});

test.afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

const schema: FormSchemaV1 = {
  schemaVersion: 1,
  meta: { title: "Workshop" },
  theme: {
    primaryColor: "#1f1f1f",
    backgroundColor: "#ffffff",
    fontFamily: "inter",
    buttonStyle: "rounded",
  },
  endings: [{ id: "end", title: "See you there", isDefault: true }],
  questions: [
    {
      id: "q1",
      type: "short_text",
      order: 0,
      label: "Your name?",
      required: true,
      settings: {},
    },
  ],
  logic: [],
};

test("respondents pay on Stripe, and only Stripe's word marks it paid", async ({
  page,
  request,
}) => {
  const user = await createConfirmedUser("e2e-pay");
  try {
    const { formId, liveLink } = await createPublishedForm(user, schema);
    const admin = adminClient();
    const { data: form } = await admin
      .from("forms")
      .select("workspace_id")
      .eq("id", formId)
      .single();
    const workspaceId = form!.workspace_id;
    await admin.from("workspaces").update({ plan_id: "business" }).eq("id", workspaceId);
    await admin
      .from("forms")
      .update({
        payment_config: {
          amount: 15,
          amountVariableId: null,
          currency: "usd",
          description: "Workshop ticket",
        },
      })
      .eq("id", formId);
    await saveCredential(
      admin,
      workspaceId,
      "stripe",
      { secretKey: "sk_test_e2efake12345", webhookSecret: WEBHOOK_SECRET },
      "sk_test_…2345",
    );

    await page.goto(liveLink);
    await page.getByRole("textbox").fill("Ada");
    await page.getByRole("button", { name: "Submit" }).click();
    // The form's payment step (F-22), then Stripe's page.
    await expect(page.getByRole("heading", { name: "Payment" })).toBeVisible();
    await page.getByRole("button", { name: "Pay $15.00" }).click();
    await expect(
      page.getByRole("heading", { name: "Fake Stripe checkout" }),
    ).toBeVisible();
    await expect(page.getByText("1500")).toBeVisible();

    // Cancel: answers are kept, the payment isn't, and they can retry.
    await page.getByRole("link", { name: "Cancel" }).click();
    await expect(
      page.getByRole("heading", { name: "The payment didn't go through" }),
    ).toBeVisible();
    await page.getByRole("button", { name: "Try the payment again" }).click();
    await page.getByRole("button", { name: "Pay $15.00" }).click();
    await expect(
      page.getByRole("heading", { name: "Fake Stripe checkout" }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Pay" }).click();
    await expect(page.getByRole("heading", { name: "Payment received" })).toBeVisible();

    const { data: payments } = await admin
      .from("payments")
      .select("status, amount, checkout_session_id")
      .eq("form_id", formId);
    expect(payments).toHaveLength(1);
    expect(payments![0]).toMatchObject({ status: "paid", amount: 1500 });

    // The webhook: unsigned → refused; signed "expired" → paid stays paid.
    const hook = `/api/payments/stripe/${workspaceId}`;
    const event = JSON.stringify({
      type: "checkout.session.expired",
      data: { object: { id: payments![0].checkout_session_id } },
    });
    expect(
      (
        await request.post(hook, {
          data: event,
          headers: { "content-type": "application/json" },
        })
      ).status(),
    ).toBe(400);
    const t = Math.floor(Date.now() / 1000);
    const signature = `t=${t},v1=${createHmac("sha256", WEBHOOK_SECRET).update(`${t}.${event}`).digest("hex")}`;
    const signed = await request.post(hook, {
      data: event,
      headers: { "content-type": "application/json", "stripe-signature": signature },
    });
    expect(signed.status()).toBe(200);
    expect(
      (await admin.from("payments").select("status").eq("form_id", formId).single()).data
        ?.status,
    ).toBe("paid");
  } finally {
    await deleteUser(user.userId);
  }
});

test("Connect with Stripe: sign in, the webhook is set up for you, and Disconnect undoes it", async ({
  page,
}) => {
  const user = await createConfirmedUser("e2e-stripe-connect");
  try {
    const { formId } = await createPublishedForm(user, schema);
    const admin = adminClient();
    const { data: form } = await admin
      .from("forms")
      .select("workspace_id")
      .eq("id", formId)
      .single();
    const workspaceId = form!.workspace_id;
    await admin.from("workspaces").update({ plan_id: "business" }).eq("id", workspaceId);
    await admin
      .from("forms")
      .update({
        title: "Workshop tickets",
        payment_config: {
          amount: 15,
          amountVariableId: null,
          currency: "usd",
          description: "Workshop ticket",
        },
      })
      .eq("id", formId);
    connectCalls.length = 0;

    await loginViaUI(page, user.email, user.password);
    await page.goto("/settings?tab=connections");
    const stripe = page.getByRole("region", { name: "Stripe" });
    await expect(stripe.getByText("Not connected")).toBeVisible();
    // Keys are the fallback, folded away.
    await expect(stripe.getByLabel("Secret key")).toBeHidden();
    await expect(stripe.getByText("Use your own API keys instead")).toBeVisible();

    const popupOpened = page.waitForEvent("popup");
    await stripe.getByRole("button", { name: "Connect with Stripe" }).click();
    const waiting = page.getByRole("dialog", { name: "Finish connecting in Stripe" });
    await expect(waiting).toBeVisible();
    await expect(waiting.getByRole("link", { name: "Open Stripe again" })).toBeVisible();
    const popup = await popupOpened;
    // Stripe's window comes back, tells this one, and closes.
    await popup.waitForEvent("close", { timeout: 15_000 });
    await expect(waiting).toBeHidden();
    await expect(stripe.getByText("Connected", { exact: true })).toBeVisible();
    await expect(stripe.getByText("Moholkar Studio (acct_…t7Lq)")).toBeVisible();
    await expect(stripe.getByText("Test", { exact: true })).toBeVisible();
    await expect(stripe.getByText("Set up · no events yet")).toBeVisible();
    await expect(stripe.getByText("1 form")).toBeVisible();

    // The code was exchanged with the platform key, and the webhook made
    // on the connected account with the account's own key.
    const token = connectCalls.find((c) => c.path === "/oauth/token")!;
    expect(token.auth).toBe("Bearer sk_test_e2e_platform");
    expect(new URLSearchParams(token.body).get("code")).toBe("ac_e2e_code");
    const hook = connectCalls.find(
      (c) => c.path === "/v1/webhook_endpoints" && c.method === "POST",
    )!;
    expect(hook.auth).toBe("Bearer sk_test_e2e_connected_account");
    const hookBody = new URLSearchParams(hook.body);
    expect(hookBody.get("url")).toMatch(
      new RegExp(`/api/payments/stripe/${workspaceId}$`),
    );
    expect(hookBody.getAll("enabled_events[]")).toContain("checkout.session.completed");
    expect(hookBody.getAll("enabled_events[]")).toContain("charge.refunded");
    const saved = await loadCredential<{ secretKey: string; webhookSecret: string }>(
      admin,
      workspaceId,
      "stripe",
    );
    expect(saved).toMatchObject({
      secretKey: "sk_test_e2e_connected_account",
      webhookSecret: "whsec_e2e_connected",
    });

    // A state this browser didn't start is refused.
    await page.goto("/api/integrations/stripe/callback?code=x&state=forged.state");
    await expect(page).toHaveURL(/stripe_connect=expired|tab=connections/);
    await expect(
      page.getByText(/expired or was started in another browser/),
    ).toBeVisible();

    // Disconnect lists the forms that stop taking payments.
    await stripe.getByRole("button", { name: "Disconnect…" }).click();
    const confirm = page.getByRole("alertdialog", { name: "Disconnect Stripe?" });
    await expect(confirm.getByText("This form stops taking payments")).toBeVisible();
    await expect(confirm.getByText("Workshop tickets")).toBeVisible();
    await confirm.getByRole("button", { name: "Disconnect" }).click();
    await expect(stripe.getByText("Not connected")).toBeVisible();
    expect(
      connectCalls.some(
        (c) => c.method === "DELETE" && c.path === "/v1/webhook_endpoints/we_e2e_1",
      ),
    ).toBe(true);
    const revoke = connectCalls.find((c) => c.path === "/oauth/deauthorize")!;
    expect(new URLSearchParams(revoke.body).get("stripe_user_id")).toBe(
      "acct_1E2Etest7Lq",
    );
    expect(await loadCredential(admin, workspaceId, "stripe")).toBeNull();
  } finally {
    await deleteUser(user.userId);
  }
});
