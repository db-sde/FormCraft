import { test, expect } from "@playwright/test";
import { createHash } from "node:crypto";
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
 * Bug list group 3 through the running app: a white-label agency's team
 * sees its product, not Haikuform, and share links on its domain
 * (HF-21); a full agency's New client dialog doesn't open on a button
 * that charges (HF-20); an invitee accepts from the dashboard (HF-23);
 * members don't see what their permissions don't allow (HF-25).
 */
const schema = (title: string) =>
  ({
    schemaVersion: 1,
    meta: { title },
    theme: {
      primaryColor: "#0f6e6a",
      backgroundColor: "#ffffff",
      fontFamily: "inter",
      buttonStyle: "rounded",
    },
    endings: [{ id: "end", title: "Thanks", isDefault: true }],
    questions: [
      {
        id: "q1",
        type: "short_text",
        order: 0,
        label: "Your name?",
        required: false,
        settings: {},
      },
    ],
    logic: [],
  }) as unknown as FormSchemaV1;

async function onAgency(workspaceId: string) {
  const { error } = await adminClient().rpc("billing_apply_subscription", {
    p_workspace_id: workspaceId,
    p_provider: "stripe",
    p_subscription_id: `sub_fix_${workspaceId.slice(0, 8)}`,
    p_customer_id: "cus_fix",
    p_plan_id: "agency",
    p_interval: "month",
    p_currency: "usd",
    p_status: "active",
    p_current_period_end: new Date(Date.now() + 20 * 86_400_000).toISOString(),
    p_cancel_at_period_end: false,
    p_extra_slots: 0,
  });
  if (error) throw error;
}

async function workspaceOf(formId: string) {
  const { data } = await adminClient()
    .from("forms")
    .select("workspace_id")
    .eq("id", formId)
    .single();
  return data!.workspace_id;
}

test.describe("agency fixes", () => {
  const users: { userId: string }[] = [];
  test.afterAll(async () => {
    for (const u of users) await deleteUser(u.userId).catch(() => {});
  });

  test("white-label: the team sees the agency's product, and links use its domain (HF-21)", async ({
    page,
  }) => {
    const owner = await createConfirmedUser("e2e-fix-wl");
    users.push(owner);
    const { formId, liveLink } = await createPublishedForm(owner, schema("Site visit"));
    const workspaceId = await workspaceOf(formId);
    await onAgency(workspaceId);
    const admin = adminClient();
    await admin
      .from("workspaces")
      .update({
        white_label: {
          enabled: true,
          productName: "Acme Forms",
          colours: { primary: "#0F6E6A", primaryText: "#FFFFFF" },
        },
      })
      .eq("id", workspaceId);
    const host = `wl-fix-${crypto.randomUUID().slice(0, 8)}.localhost`;
    await admin.from("custom_domains").insert({
      workspace_id: workspaceId,
      hostname: host,
      status: "verified",
      verification_token: crypto.randomUUID().replace(/-/g, ""),
    });

    await loginViaUI(page, owner.email, owner.password);
    await page.goto("/dashboard");
    await expect(page).toHaveTitle(/· Acme Forms$/);
    await page.goto(`/forms/${formId}/share`);
    await expect(page).toHaveTitle(/· Acme Forms$/);
    const slug = liveLink.split("/").pop()!;
    // Links use the agency's domain only while custom domains are switched
    // on for the site (HF-114: a verified domain with no certificate would
    // hand out links that don't open). Here they aren't, so the links keep
    // the app's own address; the serving case is a unit test.
    await expect(
      page.getByRole("img", {
        name: `QR code for ${new URL(liveLink, page.url()).href}`,
      }),
    ).toBeVisible();
    await expect(page.getByText(`https://${host}/${slug}`)).toHaveCount(0);
  });

  test("a full agency's New client dialog opens on nothing that charges (HF-20)", async ({
    page,
  }) => {
    const owner = await createConfirmedUser("e2e-fix-slots");
    users.push(owner);
    const { formId } = await createPublishedForm(owner, schema("Agency form"));
    const workspaceId = await workspaceOf(formId);
    await onAgency(workspaceId);
    await adminClient()
      .from("workspaces")
      .update({ entitlement_overrides: { client_workspace_slots: 0 } })
      .eq("id", workspaceId);

    await loginViaUI(page, owner.email, owner.password);
    await page.goto("/clients");
    await page
      .getByRole("button", { name: /New client/ })
      .first()
      .click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByText("Every client slot is in use")).toBeVisible();
    await expect(dialog.getByText("0 of 0 in use")).toBeVisible();
    await expect(
      dialog.getByRole("button", { name: "Buy 1 more slot" }),
    ).not.toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Extra client slots" })).toHaveCount(
      0,
    );
  });

  test("an invitee accepts from their dashboard, without the email (HF-23)", async ({
    page,
  }) => {
    const owner = await createConfirmedUser("e2e-fix-inviter");
    const invitee = await createConfirmedUser("e2e-fix-invitee");
    users.push(invitee, owner);
    const { formId } = await createPublishedForm(owner, schema("Team form"));
    // Free has no spare seat; Pro does.
    await setPlan(owner.userId, "pro");
    const workspaceId = await workspaceOf(formId);
    await adminClient()
      .from("workspaces")
      .update({ name: "Inviting Team" })
      .eq("id", workspaceId);
    await adminClient()
      .from("workspace_invitations")
      .insert({
        workspace_id: workspaceId,
        email: invitee.email.toLowerCase(),
        role: "editor",
        token_hash: createHash("sha256").update(crypto.randomUUID()).digest("hex"),
        invited_by: owner.userId,
      });

    await loginViaUI(page, invitee.email, invitee.password);
    await page.goto("/dashboard");
    const waiting = page.getByTestId("waiting-for-you");
    await expect(waiting).toContainText(
      "You've been invited to Inviting Team as editor.",
    );
    await waiting.getByRole("button", { name: "Accept" }).click();
    await expect(page.getByRole("link", { name: "Team form" }).first()).toBeVisible();
    await expect(page.getByTestId("waiting-for-you")).toHaveCount(0);
  });

  test("members don't see what their permissions don't allow (HF-25)", async ({
    page,
  }) => {
    const owner = await createConfirmedUser("e2e-fix-perm-owner");
    const editor = await createConfirmedUser("e2e-fix-perm-editor");
    users.push(editor, owner);
    const { formId } = await createPublishedForm(owner, schema("Locked down"));
    const workspaceId = await workspaceOf(formId);
    await adminClient()
      .from("workspace_members")
      .insert({
        workspace_id: workspaceId,
        user_id: editor.userId,
        role: "editor",
        permissions: {
          publish: false,
          manage_integrations: false,
          view_responses: false,
        },
      });

    await loginViaUI(page, editor.email, editor.password);
    await page.goto(`/forms/${formId}`);
    await expect(page.getByText("Can't publish").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Publish", exact: true })).toHaveCount(
      0,
    );
    const tabs = page.getByRole("navigation", { name: "Form sections" }).first();
    await expect(tabs.getByRole("link", { name: "Build" })).toBeVisible();
    await expect(tabs.getByRole("link", { name: "Responses" })).toHaveCount(0);

    await page.goto(`/forms/${formId}/integrations?section=webhooks`);
    await expect(page.getByTestId("integrations-read-only")).toHaveText(
      "You don't have permission to manage integrations on this form. Ask a workspace admin.",
    );

    // The form's name leads to Build, not Responses (retest HF-25).
    await page.goto(`/forms/${formId}/share`);
    await expect(page.getByRole("link", { name: "Locked down" }).first()).toHaveAttribute(
      "href",
      `/forms/${formId}`,
    );

    // The dashboard's form menu offers neither Responses nor Unpublish.
    await page.goto("/dashboard");
    await page.getByRole("button", { name: "Actions for “Locked down”" }).first().click();
    const menu = page.getByRole("menu");
    await expect(menu.getByRole("menuitem", { name: "Edit" })).toBeVisible();
    await expect(menu.getByRole("menuitem", { name: "Responses" })).toHaveCount(0);
    await expect(menu.getByRole("menuitem", { name: "Unpublish" })).toHaveCount(0);
  });

  test("the email design starts from the saved subject, with the sender shown (retest HF-87)", async ({
    page,
  }) => {
    const owner = await createConfirmedUser("e2e-fix-subject");
    users.push(owner);
    const form = schema("Bookings");
    // The confirmation goes to an Email question's address.
    form.questions.push({
      id: "q2",
      type: "email",
      order: 1,
      label: "Your email?",
      required: false,
      settings: {},
    } as unknown as (typeof form.questions)[number]);
    const { formId } = await createPublishedForm(owner, form);
    await setPlan(owner.userId, "starter");
    await adminClient()
      .from("confirmation_emails")
      .upsert({ form_id: formId, subject: "Your booking is in" });

    await loginViaUI(page, owner.email, owner.password);
    await page.goto(`/forms/${formId}/integrations?section=confirmation`);
    await page.getByRole("button", { name: "Customise email" }).click();
    await expect(page.locator("#et-subject")).toHaveValue("Your booking is in");
    await expect(page.locator("#et-sender")).toHaveAttribute("placeholder", "Haikuform");
  });

  test("deleting a webhook updates the sidebar at once (retest HF-86)", async ({
    page,
  }) => {
    const owner = await createConfirmedUser("e2e-fix-hook");
    users.push(owner);
    const { formId } = await createPublishedForm(owner, schema("Hooks"));
    await adminClient().from("webhook_endpoints").insert({
      form_id: formId,
      url: "https://127.0.0.1/hook",
      signing_secret: "whsec_e2e_hook",
    });
    await loginViaUI(page, owner.email, owner.password);
    await page.goto(`/forms/${formId}/integrations?section=webhooks`);
    const nav = page.getByRole("navigation", { name: "Integrations" });
    await expect(nav.getByText("1 active")).toBeVisible();
    await page.getByRole("button", { name: "Delete webhook 127.0.0.1" }).click();
    await page.getByRole("button", { name: "Delete webhook", exact: true }).click();
    await expect(page.getByText("Webhook deleted.")).toBeVisible();
    await expect(nav.getByText("1 active")).toHaveCount(0);
  });

  test("a viewer gets no Export button (HF-25)", async ({ page }) => {
    const owner = await createConfirmedUser("e2e-fix-view-owner");
    const viewer = await createConfirmedUser("e2e-fix-viewer");
    users.push(viewer, owner);
    const { formId, liveLink } = await createPublishedForm(owner, schema("Seen only"));
    const workspaceId = await workspaceOf(formId);
    await adminClient()
      .from("workspace_members")
      .insert({ workspace_id: workspaceId, user_id: viewer.userId, role: "viewer" });
    // One response, so the export controls would show.
    await page.goto(liveLink);
    await page.getByRole("textbox").first().fill("Asha");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: "Thanks" })).toBeVisible();

    await loginViaUI(page, viewer.email, viewer.password);
    await page.goto(`/forms/${formId}/responses?tab=table`);
    await expect(page.getByText("Asha").filter({ visible: true }).first()).toBeVisible();
    await expect(
      page.getByRole("button", { name: /Export|Download or export/ }),
    ).toHaveCount(0);
  });
});
