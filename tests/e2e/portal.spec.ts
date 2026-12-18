import { randomUUID } from "node:crypto";
import { test, expect, type APIRequestContext } from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
  loginViaUI,
  setPlan,
} from "./helpers";

/**
 * Respondent portals (P3 spec 31) through the running app: a Business
 * owner adds a form to the portal and turns it on; signed out, a
 * stranger's email gets the same message and no email; Priya signs in
 * with the code from her inbox, sees her two responses newest first,
 * opens one (no hidden answer), downloads her document, and can't open
 * someone else's. "Sign everyone out" ends her session.
 */
const schema = {
  schemaVersion: 1,
  meta: { title: "Admission application 2027" },
  theme: {},
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  logic: [],
  questions: [
    {
      id: "q_child",
      type: "short_text",
      order: 1,
      label: "Child's full name",
      required: true,
      settings: {},
    },
    {
      id: "q_parent",
      type: "email",
      order: 2,
      label: "Parent email",
      required: true,
      settings: {},
    },
    {
      id: "q_notes",
      type: "short_text",
      order: 3,
      label: "Office notes",
      required: false,
      settings: {},
    },
  ],
} as unknown as FormSchemaV1;

type Sent = { to: string | string[]; subject?: string; text?: string };
const inbox = async () =>
  (await (await fetch(`${process.env.RESEND_BASE_URL}/sent`)).json()) as Sent[];
const to = (m: Sent, email: string) => [m.to].flat().includes(email);

async function submit(
  request: APIRequestContext,
  formId: string,
  child: string,
  email: string,
) {
  const start = await request.post("/api/responses/start", { data: { formId } });
  expect(start.ok()).toBeTruthy();
  const { responseId } = await start.json();
  const done = await request.post(`/api/responses/${responseId}/complete`, {
    data: {
      clientRevision: 1,
      lastQuestionId: "q_notes",
      answers: { q_child: child, q_parent: email, q_notes: "Sibling discount" },
      idempotencyKey: randomUUID(),
    },
  });
  expect(done.ok()).toBeTruthy();
  return responseId as string;
}

test("a respondent signs in with a code and sees only their own responses", async ({
  page,
  browser,
  request,
}) => {
  test.setTimeout(150_000);
  const owner = await createConfirmedUser("portal");
  const run = randomUUID().slice(0, 8);
  const priya = `priya-${run}@example.com`;
  const stranger = `nobody-${run}@example.com`;
  let path = "";
  try {
    const { formId } = await createPublishedForm(owner, schema);
    await setPlan(owner.userId, "business");
    const { data: ws } = await adminClient()
      .from("workspaces")
      .select("id, slug")
      .eq("owner_id", owner.userId)
      .single();
    const older = await submit(request, formId, "Aarav Shah", priya);
    const newer = await submit(request, formId, "Anaya Shah", priya.toUpperCase());
    const rohans = await submit(
      request,
      formId,
      "Kabir Mehta",
      `rohan-${run}@example.com`,
    );

    // A document made for Priya, marked for respondents.
    const admin = adminClient();
    const { data: template } = await admin
      .from("document_templates")
      .insert({
        workspace_id: ws!.id,
        form_id: formId,
        name: "Interview slot letter",
        kind: "html",
        html: "<p>Letter</p>",
        settings: { respondentDownload: true },
      })
      .select("id")
      .single();
    path = `${ws!.id}/portal-e2e-${run}.pdf`;
    await admin.storage
      .from("documents")
      .upload(path, Buffer.from("%PDF-1.4\n% portal e2e\n"), {
        contentType: "application/pdf",
      });
    await admin.from("generated_documents").insert({
      workspace_id: ws!.id,
      form_id: formId,
      response_id: newer,
      document_template_id: template!.id,
      template_name: "Interview slot letter",
      template_version: 1,
      format: "pdf",
      file_name: "Interview slot letter.pdf",
      status: "ready",
      storage_path: path,
      size_bytes: 22,
      made_by: "manual",
    });

    // The owner adds the form and turns the portal on.
    await loginViaUI(page, owner.email, owner.password);
    await page.goto("/settings?tab=portal");
    const settings = page.getByTestId("portal-settings");
    await expect(settings.getByTestId("portal-address")).toContainText(
      `/portal/${ws!.slug}`,
    );
    await settings.getByLabel("Portal name").fill("Greenfield School");
    await settings.getByLabel("Admission application 2027 in the portal").check();
    await settings.getByText("Answers to hide (0)").click();
    await settings.getByLabel("Office notes").check();
    await settings.getByRole("switch", { name: "Portal on" }).click();
    await settings.getByRole("button", { name: "Save" }).click();
    await expect(settings.getByText("Saved. The portal is live.")).toBeVisible();

    // Signed out, in another browser.
    const visitor = await browser.newContext();
    const portal = await visitor.newPage();
    const response = await portal.goto(`/portal/${ws!.slug}`);
    expect(response!.headers()["referrer-policy"]).toBe("no-referrer");
    expect(response!.headers()["x-robots-tag"]).toContain("noindex");
    expect(response!.headers()["cache-control"]).toContain("no-store");
    await expect(portal).toHaveTitle("Greenfield School");
    await expect(portal.getByTestId("portal-name")).toHaveText("Greenfield School");

    // A stranger: the same words, and no email.
    await portal.getByLabel("Your email").fill(stranger);
    await portal.getByRole("button", { name: "Email me a code" }).click();
    await expect(
      portal.getByText(
        `If we have anything from you, a 6-digit code is on its way to ${stranger}.`,
      ),
    ).toBeVisible();
    await expect(portal.getByText(/Send a new code in 0:\d\d/)).toBeVisible();
    expect((await inbox()).some((m) => to(m, stranger))).toBe(false);

    // Priya.
    await portal.getByRole("button", { name: "Use another email" }).click();
    await portal.getByLabel("Your email").fill(priya);
    await portal.getByRole("button", { name: "Email me a code" }).click();
    await expect(
      portal.getByText(`a 6-digit code is on its way to ${priya}`),
    ).toBeVisible();
    let code = "";
    await expect
      .poll(async () => {
        const mail = (await inbox()).filter((m) => to(m, priya)).at(-1);
        code = /\b(\d{6})\b/.exec(mail?.text ?? "")?.[1] ?? "";
        return code;
      })
      .toMatch(/^\d{6}$/);
    const wrong = code === "000000" ? "111111" : "000000";
    await portal.getByLabel("6-digit code").fill(wrong);
    await portal.getByRole("button", { name: "Sign in" }).click();
    await expect(portal.getByTestId("portal-error")).toHaveText(
      "That code isn't right. 4 tries left.",
    );
    await portal.getByLabel("6-digit code").fill(code);
    await portal.getByRole("button", { name: "Sign in" }).click();

    await expect(portal.getByTestId("portal-email")).toHaveText(priya);
    await expect(portal.getByTestId("portal-total")).toHaveText("2");
    const rows = portal.getByTestId("portal-row");
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(0)).toContainText("1 document");
    await expect(rows.nth(1)).not.toContainText("document");
    const html = await portal.content();
    expect(html).not.toContain("Haikuform");

    // Open the newer one: answers without the hidden one, and the document.
    await rows.nth(0).getByRole("link").click();
    const detail = portal.getByTestId("portal-detail");
    await expect(detail.getByTestId("portal-answers")).toContainText("Anaya Shah");
    await expect(detail).not.toContainText("Office notes");
    await expect(detail).not.toContainText("Sibling discount");
    const [download] = await Promise.all([
      portal.waitForEvent("download"),
      detail.getByRole("link", { name: "Download" }).click(),
    ]);
    expect(download.suggestedFilename()).toBe("Interview slot letter.pdf");

    // Someone else's response, an unknown document, the domain-only path.
    const other = await portal.goto(`/portal/${ws!.slug}?open=${rohans}`);
    expect(other!.status()).toBe(404);
    const api = visitor.request;
    expect(
      (await api.get(`/portal/${ws!.slug}/documents/${randomUUID()}`)).status(),
    ).toBe(404);
    expect(
      (await api.get(`/portal/${ws!.slug}/files/${older}/${randomUUID()}`)).status(),
    ).toBe(404);
    expect((await api.get("/portal/_d")).status()).toBe(404);
    // Sign-in routes only take the portal's own page.
    expect(
      (
        await api.post(`/portal/${ws!.slug}/code`, {
          data: { email: priya },
          headers: { Origin: "https://elsewhere.example" },
        })
      ).status(),
    ).toBe(403);

    // The owner signs everyone out: Priya's next load asks her to sign in.
    await page.reload();
    await expect(page.getByTestId("portal-sessions")).toHaveText("1");
    // Clicked again until the page is ready for it (a click before the
    // page hydrates does nothing).
    await expect(async () => {
      await page.getByRole("button", { name: "Sign everyone out" }).click();
      await expect(page.getByText(/Signed out \d+ sessions?\./)).toBeVisible({
        timeout: 3_000,
      });
    }).toPass({ timeout: 20_000 });
    await expect(page.getByTestId("portal-sessions")).toHaveText("0");
    await portal.goto(`/portal/${ws!.slug}`);
    await expect(portal.getByTestId("portal-sign-in")).toBeVisible();
    await visitor.close();
  } finally {
    if (path) await adminClient().storage.from("documents").remove([path]);
    await deleteUser(owner.userId);
  }
});

test("on a white-labelled custom domain, the portal and its email never say Haikuform", async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const owner = await createConfirmedUser("portal-wl");
  const run = randomUUID().slice(0, 8);
  const priya = `priya-wl-${run}@example.com`;
  try {
    const { formId } = await createPublishedForm(owner, schema);
    const admin = adminClient();
    const { data: form } = await admin
      .from("forms")
      .select("workspace_id")
      .eq("id", formId)
      .single();
    const workspaceId = form!.workspace_id;
    const { error } = await admin.rpc("billing_apply_subscription", {
      p_workspace_id: workspaceId,
      p_provider: "stripe",
      p_subscription_id: `sub_portal_${run}`,
      p_customer_id: "cus_portal",
      p_plan_id: "agency",
      p_interval: "month",
      p_currency: "usd",
      p_status: "active",
      p_current_period_end: new Date(Date.now() + 20 * 86_400_000).toISOString(),
      p_cancel_at_period_end: false,
      p_extra_slots: 0,
    });
    if (error) throw error;
    await admin
      .from("workspaces")
      .update({
        white_label: {
          enabled: true,
          productName: "Acme Forms",
          colours: { primary: "#0F6E6A", primaryText: "#FFFFFF" },
          supportEmail: "help@acme.example",
        },
      })
      .eq("id", workspaceId);
    const host = `portal-${run}.localhost`;
    await admin.from("custom_domains").insert({
      workspace_id: workspaceId,
      hostname: host,
      status: "verified",
      verification_token: randomUUID().replace(/-/g, ""),
      default_form_id: formId,
    });
    await admin
      .from("portal_settings")
      .insert({ workspace_id: workspaceId, enabled: true, name: "Acme Admissions" });
    await admin.from("portal_forms").insert({
      form_id: formId,
      workspace_id: workspaceId,
      identity_question_id: "q_parent",
    });
    await submit(request, formId, "Aarav Shah", priya);
    const port =
      new URL(process.env.PLAYWRIGHT_BASE_URL ?? "http://localhost:3000").port || "3000";
    const origin = `http://${host}:${port}`;

    const response = await page.goto(`${origin}/portal`);
    expect(response!.status()).toBe(200);
    expect(await response!.text()).not.toMatch(/haikuform/i);
    await expect(page).toHaveTitle("Acme Admissions");
    await page.getByLabel("Your email").fill(priya);
    await page.getByRole("button", { name: "Email me a code" }).click();
    let mail: (Sent & { html?: string; from?: string }) | undefined;
    await expect
      .poll(async () => {
        mail = (await inbox()).filter((m) => to(m, priya)).at(-1);
        return mail?.subject ?? "";
      })
      .toBe("Your sign-in code for Acme Admissions");
    // The sender's name is the client's. Its address is the app's own
    // until the workspace verifies a sending domain, so it isn't checked.
    const { from: sender, ...shown } = mail!;
    expect(sender).toMatch(/^Acme Forms </);
    expect(JSON.stringify(shown)).not.toMatch(/haikuform/i);
    const code = /\b(\d{6})\b/.exec(mail!.text ?? "")![1];
    await page.getByLabel("6-digit code").fill(code);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByTestId("portal-row")).toHaveCount(1);
    expect(await page.content()).not.toMatch(/haikuform/i);
    // The portal on a domain is /portal only, never another workspace's.
    expect((await page.goto(`${origin}/portal/someone-else`))!.status()).toBe(404);
  } finally {
    await deleteUser(owner.userId);
  }
});
