import { randomUUID } from "node:crypto";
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
 * Custom SMTP (P3 spec 39) through the running app: Starter sees the Pro
 * badge; on Pro a host that points inward is refused before any
 * connection; saved settings show "Saved" for the password and never
 * send it to the browser; a failing server shows the banner on the
 * Email page and the dashboard; "Haikuform's email" turns it off.
 * Sending through a real server is covered by the integration tests
 * (the running app never connects to this machine).
 */
const schema = {
  schemaVersion: 1,
  meta: { title: "Contact" },
  theme: {},
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  logic: [],
  questions: [
    {
      id: "q_email",
      type: "email",
      order: 1,
      label: "Email",
      required: true,
      settings: {},
    },
  ],
} as unknown as FormSchemaV1;

test("owners set up their own SMTP server; the password never reaches the page", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const owner = await createConfirmedUser("smtp");
  const password = `app-pass-${randomUUID()}`;
  try {
    await createPublishedForm(owner, schema);
    await loginViaUI(page, owner.email, owner.password);

    // Starter: the page with a Pro badge, nothing to change.
    await setPlan(owner.userId, "starter");
    await page.goto("/settings?tab=email");
    const smtp = page.getByTestId("smtp-settings");
    await expect(
      smtp.getByText("Your own SMTP server is available on Pro and up."),
    ).toBeVisible();
    await expect(
      smtp.getByRole("radio", { name: "Your own SMTP server" }),
    ).toBeDisabled();

    // Pro: a host that points inward is refused.
    await setPlan(owner.userId, "pro");
    await page.reload();
    await smtp.getByRole("radio", { name: "Your own SMTP server" }).check();
    await expect(smtp.getByText("STARTTLS")).toBeVisible();
    await smtp.getByLabel("Port").selectOption("465");
    await expect(smtp.getByText("TLS", { exact: true })).toBeVisible();
    await smtp.getByLabel("Host").fill("smtp.e2e.localhost");
    await smtp.getByLabel("Username").fill("support@lotusfibre.in");
    await smtp.getByLabel("Password").fill(password);
    await smtp.getByLabel("From address").fill("support@lotusfibre.in");
    await smtp.getByRole("button", { name: "Test and save" }).click();
    await expect(smtp.getByTestId("smtp-result")).toHaveText(
      "This host points to a private address, which we can't connect to.",
    );
    await smtp.getByLabel("Host").fill("10.0.0.5");
    await smtp.getByRole("button", { name: "Send a test email" }).click();
    await expect(smtp.getByTestId("smtp-result")).toHaveText(
      "Use the server's host name, not an IP address.",
    );

    // Saved settings (as a passed test would leave them).
    const admin = adminClient();
    const { data: ws } = await admin
      .from("workspaces")
      .select("id")
      .eq("owner_id", owner.userId)
      .single();
    const { error } = await admin.rpc("smtp_save_settings", {
      p_workspace_id: ws!.id,
      p_settings: {
        host: "smtp.zoho.in",
        port: 587,
        username: "support@lotusfibre.in",
        fromName: "Lotus Fibre",
        fromAddress: "support@lotusfibre.in",
        replyTo: "care@lotusfibre.in",
        dkimSelector: "zmail",
        hourlyLimit: 200,
        fallback: "haikuform",
      },
      p_password: password,
      p_user_id: owner.userId,
    });
    if (error) throw error;
    await admin.from("smtp_events").insert({
      workspace_id: ws!.id,
      kind: "sent",
      label: "Confirmation to meera.i…@outlook.com",
      reply: "250 OK",
    });
    const response = await page.goto("/settings?tab=email");
    expect(await response!.text()).not.toContain(password);
    await expect(smtp.getByTestId("smtp-password-saved")).toHaveText("Saved");
    await expect(smtp.getByTestId("smtp-state")).toHaveText("Working");
    await expect(smtp.getByLabel("Host")).toHaveValue("smtp.zoho.in");
    await expect(smtp.getByTestId("smtp-events")).toContainText(
      "Confirmation to meera.i…@outlook.com",
    );
    expect(await page.content()).not.toContain(password);

    // Failing: the banner here and on the dashboard.
    await admin
      .from("smtp_settings")
      .update({
        state: "failing",
        failing_since: new Date().toISOString(),
        last_error:
          "smtp.zoho.in refused the username or password (535). For Google Workspace and Zoho with two-step sign-in, use an app password.",
      })
      .eq("workspace_id", ws!.id);
    await page.reload();
    await expect(smtp.getByTestId("smtp-failing")).toContainText(
      "Your mail server isn't sending.",
    );
    await expect(smtp.getByTestId("smtp-state")).toHaveText("Failing");
    await page.goto("/dashboard");
    await expect(page.getByTestId("smtp-failing-banner")).toContainText(
      "Your mail server (smtp.zoho.in) isn't sending.",
    );
    await page.getByRole("link", { name: "Fix SMTP settings" }).click();
    await expect(page).toHaveURL(/tab=email/);

    // Back to Haikuform's email.
    await smtp.getByRole("radio", { name: "Haikuform's email" }).check();
    await smtp.getByRole("button", { name: "Save" }).click();
    await expect(
      smtp.getByText("Saved. Emails go through Haikuform's email again."),
    ).toBeVisible();
    const { data: after } = await admin
      .from("smtp_settings")
      .select("enabled")
      .eq("workspace_id", ws!.id)
      .single();
    expect(after!.enabled).toBe(false);
  } finally {
    await deleteUser(owner.userId);
  }
});
