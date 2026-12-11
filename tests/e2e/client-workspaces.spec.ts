import { test, expect, type Page } from "@playwright/test";
import { createApiKey } from "@/domains/api/keys";
import { adminClient, createConfirmedUser, deleteUser, loginViaUI } from "./helpers";

/**
 * Client workspaces and the Agency plan (P1 spec 1) through the running
 * app: the Clients page, a new client, archive and restore, handing a
 * client over on Free, the phone switcher, a client user seeing only
 * their own client, and GET /api/v1/workspaces.
 */
type User = Awaited<ReturnType<typeof createConfirmedUser>>;

async function homeOf(userId: string) {
  const { data, error } = await adminClient()
    .from("workspaces")
    .select("id, name")
    .eq("owner_id", userId)
    .single();
  if (error) throw error;
  return data;
}

/** The workspace goes onto Agency, as a confirmed payment would. */
async function onAgency(workspaceId: string) {
  const { error } = await adminClient().rpc("billing_apply_subscription", {
    p_workspace_id: workspaceId,
    p_provider: "stripe",
    p_subscription_id: `sub_e2e_${workspaceId.slice(0, 8)}`,
    p_customer_id: "cus_e2e",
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

async function clientId(name: string, agencyHome: string) {
  const admin = adminClient();
  const { data: home } = await admin
    .from("workspaces")
    .select("agency_id")
    .eq("id", agencyHome)
    .single();
  const { data } = await admin
    .from("workspaces")
    .select("id")
    .eq("agency_id", home!.agency_id!)
    .eq("name", name)
    .single();
  return data!.id;
}

async function rowMenu(page: Page, name: string, item: string) {
  await page
    .getByRole("row", { name: new RegExp(name) })
    .getByRole("button", { name: `Actions for ${name}` })
    .click();
  await page.getByRole("menuitem", { name: item }).click();
}

test.describe("client workspaces", () => {
  test.describe.configure({ mode: "serial" });
  const users: User[] = [];
  let owner: User;
  let home = { id: "", name: "" };

  test.beforeAll(async () => {
    owner = await createConfirmedUser("e2e-agency");
    users.push(owner);
  });

  test.afterAll(async () => {
    const admin = adminClient();
    // Client workspaces belong to the agency's owner until handed over.
    if (home.id) {
      const { data: agency } = await admin
        .from("agencies")
        .select("id")
        .eq("home_workspace_id", home.id)
        .maybeSingle();
      if (agency) {
        await admin
          .from("workspaces")
          .delete()
          .eq("agency_id", agency.id)
          .neq("id", home.id);
      }
    }
    for (const u of users.reverse()) await deleteUser(u.userId);
  });

  test("the Clients page: a new client, archive and restore, a handover taken on Free", async ({
    page,
    browser,
  }) => {
    await loginViaUI(page, owner.email, owner.password);
    home = await homeOf(owner.userId);

    // Not on Agency yet: what the plan offers.
    await page.goto("/clients");
    await expect(page.getByRole("link", { name: "See the Agency plan" })).toBeVisible();

    await onAgency(home.id);
    await page.goto("/clients");
    await expect(page.getByRole("heading", { name: "Clients", level: 1 })).toBeVisible();
    await expect(page.getByText("0 of 10 used")).toBeVisible();
    // The sidebar has Clients now.
    await expect(page.getByRole("link", { name: "Clients" }).first()).toBeVisible();

    await page.getByRole("button", { name: "New client workspace" }).click();
    const dialog = page.getByRole("dialog", { name: /New client workspace/ });
    await dialog.getByLabel("Client name").fill("Lotus Dental");
    await dialog.getByRole("button", { name: "Create workspace" }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("row", { name: /Lotus Dental/ })).toBeVisible();
    await expect(page.getByText("1 of 10 used")).toBeVisible();

    // Archive: read-only, slot freed; then restore.
    await rowMenu(page, "Lotus Dental", "Archive");
    await page.getByRole("alertdialog").getByRole("button", { name: "Archive" }).click();
    await expect(page.getByText("0 of 10 used")).toBeVisible();
    await page.getByRole("tab", { name: "Archived · 1" }).click();
    await rowMenu(page, "Lotus Dental", "Restore");
    await page.getByRole("tab", { name: /Active/ }).click();
    await expect(page.getByText("1 of 10 used")).toBeVisible();

    // Hand it over: the link works for the address it was sent to.
    const newOwner = await createConfirmedUser("e2e-lotus-owner");
    users.push(newOwner);
    await rowMenu(page, "Lotus Dental", "Hand over to client");
    const handover = page.getByRole("dialog", { name: /Hand over Lotus Dental/ });
    await handover.getByLabel("New owner's email").fill(newOwner.email);
    await handover.getByRole("button", { name: "Send handover link" }).click();
    const link = await handover.getByLabel("Handover link").inputValue();
    expect(link).toMatch(/\/handover\/[A-Za-z0-9_-]{20,}$/);
    await handover.getByRole("button", { name: "Done" }).click();
    await expect(page.getByRole("row", { name: /Lotus Dental/ })).toContainText(
      /Handover/i,
    );

    const lotus = await clientId("Lotus Dental", home.id);
    const other = await browser.newContext();
    const theirs = await other.newPage();
    await loginViaUI(theirs, newOwner.email, newOwner.password);
    await theirs.goto(new URL(link).pathname);
    await theirs.getByRole("radio", { name: /^Free/ }).click();
    await theirs.getByRole("button", { name: "Take it over on Free" }).click();
    await theirs.waitForURL("**/dashboard");
    const { data: ws } = await adminClient()
      .from("workspaces")
      .select("owner_id, plan_id, kind, agency_id")
      .eq("id", lotus)
      .single();
    expect(ws).toEqual({
      owner_id: newOwner.userId,
      plan_id: "free",
      kind: "standard",
      agency_id: null,
    });
    // A used link says so.
    await theirs.goto(new URL(link).pathname);
    await expect(theirs.getByText(/already|accepted|yours/i).first()).toBeVisible();
    await other.close();

    await page.goto("/clients");
    await expect(page.getByText("0 of 10 used")).toBeVisible();
  });

  test("a client user sees only their own client, managed by the agency", async ({
    page,
  }) => {
    const admin = adminClient();
    for (const name of ["Kiran Realty", "Asha Bakery"]) {
      const { data: agency } = await admin
        .from("agencies")
        .select("id")
        .eq("home_workspace_id", home.id)
        .single();
      const { error } = await admin.rpc("agency_create_client", {
        p_agency_id: agency!.id,
        p_actor: owner.userId,
        p_name: name,
        p_slug: `${name.toLowerCase().replace(/\W+/g, "-")}-${crypto.randomUUID().slice(0, 8)}`,
      });
      expect(error).toBeNull();
    }
    const kiran = await clientId("Kiran Realty", home.id);
    const kiranUser = await createConfirmedUser("e2e-kiran");
    users.push(kiranUser);
    await admin
      .from("workspace_members")
      .insert({ workspace_id: kiran, user_id: kiranUser.userId, role: "admin" });

    await loginViaUI(page, kiranUser.email, kiranUser.password);
    await page.getByRole("button", { name: "Workspace menu" }).click();
    const managed = page.getByRole("group", { name: `Managed by ${home.name}` });
    await expect(managed.getByRole("button", { name: /Kiran Realty/ })).toBeVisible();
    await expect(page.getByText("Asha Bakery")).toHaveCount(0);
    await expect(page.getByText(home.name, { exact: true })).toHaveCount(0);
    const kiranRow = managed.getByRole("button", { name: /Kiran Realty/ });
    if ((await kiranRow.getAttribute("aria-current")) !== "true") {
      await kiranRow.click();
      await page.waitForLoadState("networkidle");
    } else {
      await page.keyboard.press("Escape");
    }

    await page.goto("/settings?tab=plan");
    await expect(page.getByText(`Managed by ${home.name}`).first()).toBeVisible();
    await page.goto("/clients");
    await expect(page.getByText("Clients are managed from")).toBeVisible();
  });

  test("on a phone: the workspace sheet, grouped, with 44 px rows", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await loginViaUI(page, owner.email, owner.password);
    await page.getByRole("button", { name: "Open menu" }).click();
    await page.getByRole("button", { name: /^Switch workspace:/ }).click();
    const sheet = page.getByRole("dialog", { name: "Switch workspace" });
    await expect(sheet.getByRole("group", { name: "Your agency" })).toBeVisible();
    const clients = sheet.getByRole("group", { name: /^Clients · 2 of 10/ });
    await expect(clients.getByRole("button", { name: /Kiran Realty/ })).toBeVisible();
    for (const row of await sheet.getByRole("button").all()) {
      const box = await row.boundingBox();
      if (box && box.width > 100) expect(box.height).toBeGreaterThanOrEqual(44);
    }
    await expect(sheet.getByRole("link", { name: "All clients" })).toBeVisible();
    // Clients replaces Templates in the bottom tabs of an agency's workspace.
    await page.keyboard.press("Escape");
    await page.goto("/dashboard");
    await expect(page.getByRole("link", { name: "Clients" }).last()).toBeVisible();
  });

  test("GET /api/v1/workspaces lists the agency's workspaces with usage", async ({
    request,
  }) => {
    const admin = adminClient();
    const { key } = await createApiKey(admin, {
      workspaceId: home.id,
      name: "Agency",
      scopes: ["agency:read"],
      createdBy: owner.userId,
    });
    const res = await request.get("/api/v1/workspaces", {
      headers: { Authorization: `Bearer ${key}` },
    });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body.agency.name).toBe(home.name);
    const names = body.data.map((w: { name: string }) => w.name);
    expect(names).toEqual(
      expect.arrayContaining([home.name, "Kiran Realty", "Asha Bakery"]),
    );
    expect(names).not.toContain("Lotus Dental");
    const kiran = body.data.find((w: { name: string }) => w.name === "Kiran Realty");
    expect(kiran).toMatchObject({ kind: "client", archived: false });
    expect(kiran.usage).toHaveProperty("responses");

    // A key without the scope, and other methods.
    const { key: formsKey } = await createApiKey(admin, {
      workspaceId: home.id,
      name: "Forms",
      scopes: ["forms:read"],
      createdBy: owner.userId,
    });
    expect(
      (
        await request.get("/api/v1/workspaces", {
          headers: { Authorization: `Bearer ${formsKey}` },
        })
      ).status(),
    ).toBe(403);
    expect(
      (
        await request.post("/api/v1/workspaces", {
          headers: { Authorization: `Bearer ${key}` },
        })
      ).status(),
    ).toBe(405);
    // A client workspace can't have an agency key.
    await expect(
      createApiKey(admin, {
        workspaceId: await clientId("Kiran Realty", home.id),
        name: "Nope",
        scopes: ["agency:read"],
        createdBy: owner.userId,
      }),
    ).rejects.toThrow();
  });
});
