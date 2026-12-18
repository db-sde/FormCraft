import { test, expect } from "@playwright/test";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
  loginViaUI,
  setPlan,
} from "./helpers";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";

/**
 * Abandoned-form recovery emails (P3 spec 62) through the running app:
 * turned on in Settings, a visitor from India sees the notice and moves
 * on (consent kept with their country), a visitor from Germany sees an
 * unticked box and nothing is kept for them, the cron emails the quiet
 * one a resume link, the link reopens where they stopped, submitting
 * tags the response Recovered and the Recovery page counts it, the
 * link then says it's been sent, and the footer's opt-out works.
 */
const schema = {
  schemaVersion: 1,
  meta: { title: "New connection request" },
  theme: {},
  endings: [{ id: "end", title: "All done", isDefault: true }],
  logic: [],
  questions: [
    {
      id: "q_email",
      type: "email",
      order: 0,
      label: "Your email?",
      required: true,
      settings: {},
    },
    {
      id: "q_name",
      type: "short_text",
      order: 1,
      label: "First name",
      required: true,
      settings: {},
    },
    {
      id: "q_plan",
      type: "short_text",
      order: 2,
      label: "Which plan?",
      required: true,
      settings: {},
    },
  ],
} as unknown as FormSchemaV1;

type Sent = { to: string | string[]; text?: string; subject?: string };
const inbox = async () =>
  (await (await fetch(`${process.env.RESEND_BASE_URL}/sent`)).json()) as Sent[];
const to = (e: Sent) => (Array.isArray(e.to) ? e.to[0] : e.to);

test("a recovery email brings back someone who left their email", async ({
  page,
  browser,
  request,
  baseURL,
}) => {
  test.setTimeout(180_000);
  const secret = process.env.CRON_SECRET;
  test.skip(!secret, "CRON_SECRET not set");
  const owner = await createConfirmedUser("recovery");
  const tag = owner.userId.slice(0, 8);
  const meera = `meera-${tag}@example.com`;
  const hans = `hans-${tag}@example.com`;
  const admin = adminClient();
  try {
    const { formId, liveLink } = await createPublishedForm(owner, schema);
    await setPlan(owner.userId, "pro");
    await loginViaUI(page, owner.email, owner.password);

    // Settings → Recovery emails: on, with the form's email question.
    await page.goto(`/forms/${formId}/settings?section=recovery`);
    await expect(page.getByTestId("recovery-settings")).toBeVisible();
    await expect(page.getByTestId("recovery-question")).toHaveValue("q_email");
    await expect(page.getByTestId("recovery-preview")).toContainText(
      "Hi Meera, you started New connection request on 15 Dec",
    );
    await page.getByTestId("recovery-on").click();
    await expect(page.getByText(/^On\. People who leave their email/)).toBeVisible();
    const { data: form } = await admin
      .from("forms")
      .select("save_partial_responses, partial_retention_days")
      .eq("id", formId)
      .single();
    expect(form).toMatchObject({
      save_partial_responses: true,
      partial_retention_days: 30,
    });

    // India: the notice, once the address is valid; moving on agrees.
    const india = await browser.newContext({
      extraHTTPHeaders: { "x-vercel-ip-country": "IN" },
    });
    const p1 = await india.newPage();
    await p1.goto(liveLink);
    await p1.getByRole("textbox").fill("meera@");
    await expect(p1.getByTestId("recovery-notice")).toHaveCount(0);
    await p1.getByRole("textbox").fill(meera);
    await expect(p1.getByTestId("recovery-notice")).toContainText(
      "We save your answers as you go. If you don't finish, we'll email you once",
    );
    await p1.keyboard.press("Enter");
    await expect(p1.getByRole("heading", { name: /First name/ })).toBeVisible();
    await p1.getByRole("textbox").fill("Meera");
    await p1.keyboard.press("Enter");
    await expect(p1.getByRole("heading", { name: /Which plan/ })).toBeVisible();
    await expect
      .poll(async () => {
        const { data } = await admin
          .from("recovery_contacts")
          .select("email, consent_mode, country, status")
          .eq("form_id", formId);
        return data;
      })
      .toEqual([{ email: meera, consent_mode: "notice", country: "IN", status: "open" }]);
    // Give the last autosave time to land, then leave.
    await p1.waitForTimeout(1500);
    await india.close();

    // Germany: an unticked box; left unticked, nothing is kept for them.
    const germany = await browser.newContext({
      extraHTTPHeaders: { "x-vercel-ip-country": "DE" },
    });
    const p2 = await germany.newPage();
    await p2.goto(liveLink);
    await p2.getByRole("textbox").fill(hans);
    const box = p2.getByTestId("recovery-tickbox").getByRole("checkbox");
    await expect(box).not.toBeChecked();
    await expect(p2.getByTestId("recovery-tickbox")).toContainText(
      "Email me a link to finish later if I don't complete this form.",
    );
    await p2.keyboard.press("Enter");
    await expect(p2.getByRole("heading", { name: /First name/ })).toBeVisible();
    await p2.waitForTimeout(1500);
    await germany.close();
    const { data: contacts } = await admin
      .from("recovery_contacts")
      .select("email")
      .eq("form_id", formId);
    expect(contacts!.map((c) => c.email)).toEqual([meera]);

    // An hour of quiet later, the cron sends one email.
    const { data: contact } = await admin
      .from("recovery_contacts")
      .select("id, response_id")
      .eq("form_id", formId)
      .single();
    const past = new Date(Date.now() - 2 * 3600_000).toISOString();
    await admin
      .from("recovery_contacts")
      .update({ last_active_at: past })
      .eq("id", contact!.id);
    await admin
      .from("responses")
      .update({ last_active_at: past })
      .eq("id", contact!.response_id);
    const run = await request.post("/api/cron/surveys", {
      headers: { Authorization: `Bearer ${secret}` },
    });
    expect(run.ok()).toBeTruthy();
    expect((await run.json()).recovery).toMatchObject({ sent: 1 });
    const mails = (await inbox()).filter((e) => to(e) === meera);
    expect(mails).toHaveLength(1);
    const mail = mails[0]!;
    expect(mail.subject).toBe("You didn't finish New connection request");
    expect(mail.text).toContain("Hi Meera, you started New connection request on");
    expect(mail.text).toContain("You're 3 of 3 questions in");
    expect(mail.text).toContain("Pick up where you left off");
    // The plain-text part (what the fake server keeps for single sends).
    const link = /left off: (\S+\/f\/[^\s?]+\?resume=[A-Za-z0-9_-]{43})/.exec(
      mail.text ?? "",
    )![1]!;
    const optOut = /form again: (\S+\/u\/f\/\S+)/.exec(mail.text ?? "")![1]!;
    // A second run sends nothing more (no second reminder set).
    const again = await request.post("/api/cron/surveys", {
      headers: { Authorization: `Bearer ${secret}` },
    });
    expect((await again.json()).recovery).toMatchObject({ sent: 0 });

    // The link reopens where she stopped, with her answers.
    const phone = await browser.newContext();
    const p3 = await phone.newPage();
    const resumeUrl = new URL(new URL(link).pathname + new URL(link).search, baseURL);
    await p3.goto(resumeUrl.toString());
    await expect(p3.getByRole("heading", { name: /Which plan/ })).toBeVisible();
    await expect(p3.getByText(/Welcome back/)).toBeVisible();
    await p3.getByRole("textbox").fill("Fibre 300");
    await p3.getByRole("button", { name: "Submit" }).click();
    await expect(p3.getByRole("heading", { name: "All done" })).toBeVisible();
    await expect
      .poll(async () => {
        const { data } = await admin
          .from("responses")
          .select("status, recovered_by_email")
          .eq("id", contact!.response_id)
          .single();
        return data;
      })
      .toEqual({ status: "completed", recovered_by_email: true });
    const { data: email } = await admin
      .from("recovery_emails")
      .select("status, clicked_at")
      .eq("contact_id", contact!.id)
      .single();
    expect(email!.status).toBe("sent");
    expect(email!.clicked_at).not.toBeNull();

    // Opening it again: already sent, no form.
    await p3.goto(resumeUrl.toString());
    await expect(p3.getByText("You've already sent this form. Thank you.")).toBeVisible();
    await expect(p3.getByRole("textbox")).toHaveCount(0);
    await phone.close();

    // The owner sees it: the Recovered tag and the funnel.
    await page.goto(`/forms/${formId}/responses`);
    await expect(page.getByTestId("recovered-tag").first()).toBeVisible();
    await page.getByTestId("recovery-link").click();
    await page.waitForURL(/\/responses\/recovery$/);
    const funnel = page.getByTestId("recovery-funnel");
    await expect(funnel).toContainText("Started with an email1");
    await expect(funnel).toContainText("Emailed1");
    await expect(funnel).toContainText("Opened the link1");
    await expect(funnel).toContainText("Recovered1");
    await expect(page.getByTestId("recovery-rate")).toContainText("100.0%");
    await expect(page.getByTestId("recovered-list")).toContainText(meera);

    // The footer's opt-out: this form, then everything from the workspace.
    const out = await browser.newContext();
    const p4 = await out.newPage();
    await p4.goto(new URL(new URL(optOut).pathname, baseURL).toString());
    await expect(
      p4.getByRole("heading", { name: "Stop emails about New connection request?" }),
    ).toBeVisible();
    await p4
      .getByRole("button", { name: "Don't email me about this form again" })
      .click();
    await expect(
      p4.getByRole("heading", { name: "Done. No more emails about this form." }),
    ).toBeVisible();
    const { data: outs } = await admin
      .from("recovery_optouts")
      .select("form_id")
      .eq("form_id", formId);
    expect(outs).toHaveLength(1);
    await out.close();
  } finally {
    await deleteUser(owner.userId);
  }
});
