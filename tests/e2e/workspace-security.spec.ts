import { test, expect } from "@playwright/test";
import {
  adminClient,
  createConfirmedUser,
  deleteUser,
  loginViaUI,
  setPlan,
} from "./helpers";

/**
 * SOC 2 groundwork (P2 spec 13) through the running app. A Business
 * owner limits invites to a domain (an invite elsewhere is refused and
 * recorded), filters the audit log and exports it as CSV; requiring 2FA
 * sends a member without it to set it up; "Sign out everyone" signs the
 * member out at their next click.
 */
test.describe.configure({ mode: "serial" });

let owner: { userId: string; email: string; password: string };
let member: { userId: string; email: string; password: string };
let workspaceId: string;

test.beforeAll(async ({ browser }) => {
  test.setTimeout(120_000);
  owner = await createConfirmedUser("secowner");
  member = await createConfirmedUser("secmember");
  // The owner's first visit makes their workspace.
  const page = await browser.newPage();
  await loginViaUI(page, owner.email, owner.password);
  await page.close();
  await setPlan(owner.userId, "business");
  const admin = adminClient();
  const { data } = await admin
    .from("workspaces")
    .select("id")
    .eq("owner_id", owner.userId)
    .single();
  workspaceId = data!.id;
  await admin
    .from("workspace_members")
    .insert({ workspace_id: workspaceId, user_id: member.userId, role: "editor" });
});

test.afterAll(async () => {
  await adminClient().from("workspace_members").delete().eq("user_id", member.userId);
  await deleteUser(member.userId);
  await deleteUser(owner.userId);
});

test("invite domains, the audit log's filters and its CSV export", async ({ page }) => {
  test.setTimeout(120_000);
  await loginViaUI(page, owner.email, owner.password);
  await page.goto("/settings?tab=security");
  const section = page.getByRole("region", { name: "Workspace security" });
  await section.getByLabel("Allowed invite domains").fill("Acme.com, @acme.co.uk");
  await section.getByRole("button", { name: "Save domains" }).click();
  await expect(page.getByText("Invites limited to those domains.")).toBeVisible();
  await expect(section.getByLabel("Allowed invite domains")).toHaveValue(
    "acme.com, acme.co.uk",
  );
  await section.getByLabel("Sign people out after").selectOption("7");
  await expect(page.getByText("Saved.")).toBeVisible();
  // Recent security events list the sign-in.
  await expect(section.getByText(/signed in/).first()).toBeVisible();

  await page.goto("/settings?tab=members");
  await page.getByLabel("Email").fill("someone@gmail.com");
  await page.getByRole("button", { name: "Invite", exact: true }).click();
  await expect(
    page.getByText(/only invites people with @acme\.com, @acme\.co\.uk emails/),
  ).toBeVisible();

  await page.goto("/settings?tab=audit");
  const log = page.getByRole("search", { name: "Filter the audit log" });
  await log.getByLabel("Action").selectOption("security.");
  await log.getByRole("button", { name: "Apply" }).click();
  await expect(page).toHaveURL(/action=security\./);
  await expect(page.getByText("changed the allowed invite domains")).toBeVisible();
  await expect(page.getByText("changed how long sign-ins last")).toBeVisible();

  const download = page.waitForEvent("download");
  await log.getByRole("link", { name: "Export CSV" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toMatch(/^audit-log-\d{4}-\d{2}-\d{2}\.csv$/);
  const csv = await (await file.createReadStream()).toArray();
  const text = Buffer.concat(csv as Buffer[]).toString("utf8");
  expect(text).toContain("security.invite_domains_changed");
  expect(text).not.toContain("auth.signed_in");

  // The export itself is recorded.
  await page.goto("/settings?tab=audit&action=audit.");
  await expect(page.getByText("exported the audit log")).toBeVisible();
});

test("required 2FA, then signing everyone out", async ({ page, browser }) => {
  test.setTimeout(120_000);
  const memberContext = await browser.newContext();
  const m = await memberContext.newPage();
  await loginViaUI(m, member.email, member.password);

  await loginViaUI(page, owner.email, owner.password);
  await page.goto("/settings?tab=security");
  const section = page.getByRole("region", { name: "Workspace security" });
  // Not without 2FA on their own account first.
  await section
    .getByRole("switch", { name: /Require two-factor authentication/ })
    .click();
  await page.getByRole("button", { name: "Require 2FA" }).click();
  await expect(
    page.getByText(/Set up two-factor authentication on your own account first/),
  ).toBeVisible();

  // Required (as if the owner had 2FA): the member is sent to set it up.
  const admin = adminClient();
  await admin.from("workspaces").update({ require_mfa: true }).eq("id", workspaceId);
  await m.goto("/dashboard");
  await expect(m).toHaveURL(/\/two-factor\/required$/);
  await expect(
    m.getByRole("heading", { name: "Set up two-factor authentication" }),
  ).toBeVisible();
  await admin.from("workspaces").update({ require_mfa: false }).eq("id", workspaceId);
  await m.goto("/dashboard");
  await expect(m).toHaveURL(/\/dashboard$/);

  await page.reload();
  await section.getByRole("button", { name: "Sign out everyone" }).click();
  await page
    .getByRole("alertdialog")
    .getByRole("button", { name: "Sign out everyone" })
    .click();
  await expect(page).toHaveURL(/\/login\?notice=session_ended$/);
  await expect(page.getByText(/an admin signed everyone out/)).toBeVisible();

  await m.goto("/dashboard");
  await expect(m).toHaveURL(/\/login/);
  await memberContext.close();
});
