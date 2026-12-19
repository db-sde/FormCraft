import { test, expect } from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { saveConnection } from "@/domains/connectors/framework";
import { saveConnection as saveSheetsConnection } from "@/domains/sheets";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
  loginViaUI,
  setPlan,
} from "./helpers";

/**
 * Integrations, bug list group 10 (HF-84, Major): accounts signed in
 * from other apps are listed under Settings → Connections, and
 * Disconnect turns the integration off on the forms using it, which then
 * say "Reconnect".
 */
const schema = {
  schemaVersion: 1,
  meta: { title: "Leads" },
  theme: {
    primaryColor: "#0f172a",
    backgroundColor: "#ffffff",
    fontFamily: "inter",
    buttonStyle: "rounded",
  },
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  logic: [],
  questions: [
    { id: "q1", type: "short_text", order: 0, label: "Your name", settings: {} },
  ],
} as unknown as FormSchemaV1;

test("Google and Airtable show under Connections and can be disconnected (HF-84)", async ({
  page,
}) => {
  test.setTimeout(90_000);
  const user = await createConfirmedUser("e2e-disconnect");
  try {
    const { formId } = await createPublishedForm(user, schema);
    await setPlan(user.userId, "business");
    const admin = adminClient();
    const { data: workspace } = await admin
      .from("workspaces")
      .select("id")
      .eq("owner_id", user.userId)
      .single();
    const workspaceId = workspace!.id;
    // A form sending its responses to a sheet, and one to Airtable.
    await saveSheetsConnection(admin, workspaceId, formId, {
      accessToken: "stand-in",
      refreshToken: "stand-in-refresh",
      expiresAt: Date.now() + 3600_000,
    });
    await admin
      .from("sheets_connections")
      .update({ spreadsheet_id: "sheet-1" })
      .eq("form_id", formId);
    await saveConnection(admin, {
      workspaceId,
      userId: null,
      provider: "airtable",
      tokens: { accessToken: "stand-in" },
      label: "ops@example.com",
      createdBy: user.userId,
    });
    await admin
      .from("connector_links")
      .insert({ form_id: formId, provider: "airtable", settings: {}, mapping: [] });

    await loginViaUI(page, user.email, user.password);
    await page.goto("/settings?tab=connections");
    const sheets = page.getByRole("listitem", {
      name: "Google Sheets (response export)",
    });
    const airtable = page.getByRole("listitem", { name: "Airtable" });
    await expect(sheets).toContainText("Used by Leads");
    await expect(airtable).toContainText("ops@example.com");
    await expect(airtable).toContainText("Used by Leads");

    await sheets.getByRole("button", { name: "Disconnect" }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Disconnect" })
      .click();
    await expect(
      page.getByText(/Google Sheets \(response export\) disconnected/),
    ).toBeVisible({
      timeout: 15_000,
    });
    await expect(sheets).toHaveCount(0);
    const { data: row } = await admin
      .from("sheets_connections")
      .select("enabled, disconnected_at, spreadsheet_id")
      .eq("form_id", formId)
      .single();
    expect(row).toMatchObject({ enabled: false, spreadsheet_id: "sheet-1" });
    expect(row!.disconnected_at).not.toBeNull();

    await airtable.getByRole("button", { name: "Disconnect" }).click();
    await page
      .getByRole("alertdialog")
      .getByRole("button", { name: "Disconnect" })
      .click();
    await expect(airtable).toHaveCount(0);
    await expect
      .poll(async () => {
        const { data: link } = await admin
          .from("connector_links")
          .select("enabled")
          .eq("form_id", formId)
          .eq("provider", "airtable")
          .single();
        return link?.enabled;
      })
      .toBe(false);
    const { data: gone } = await admin
      .from("connector_connections")
      .select("status")
      .eq("workspace_id", workspaceId)
      .eq("provider", "airtable")
      .single();
    expect(gone!.status).toBe("revoked");

    // The form's Sheets panel then says "Reconnect" (a component test:
    // this server has no Google keys, so it says it isn't set up).
  } finally {
    await deleteUser(user.userId);
  }
});
