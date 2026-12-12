import { test, expect, type Browser } from "@playwright/test";
import sharp from "sharp";
import type { Json } from "@/lib/supabase/database.types";
import { adminClient, createConfirmedUser, deleteUser, loginViaUI } from "./helpers";

/**
 * The shared brand kit (P1 spec 12) through the running app: an agency
 * uploads a logo, chooses which clients see it, a client picks it in the
 * builder from "Shared by …", and Replace file everywhere swaps it in
 * every form (publishing the ones with nothing else unpublished).
 */
type User = Awaited<ReturnType<typeof createConfirmedUser>>;

const png = (r: number, g: number, b: number) =>
  sharp({ create: { width: 120, height: 40, channels: 3, background: { r, g, b } } })
    .png()
    .toBuffer();

function schemaWith(title: string, logoUrl?: string): Json {
  return {
    schemaVersion: 1,
    meta: { title },
    theme: {
      primaryColor: "#0f172a",
      backgroundColor: "#ffffff",
      buttonStyle: "rounded",
      ...(logoUrl ? { logoUrl } : {}),
    },
    endings: [{ id: "end", title: "Thanks", isDefault: true }],
    questions: [
      {
        id: "q1",
        type: "short_text",
        order: 0,
        label: "Your name",
        required: false,
        settings: {},
      },
    ],
    logic: [],
  } as unknown as Json;
}

async function formIn(
  workspaceId: string,
  userId: string,
  title: string,
  logoUrl?: string,
) {
  const admin = adminClient();
  const { data: form, error } = await admin
    .from("forms")
    .insert({
      workspace_id: workspaceId,
      title,
      slug: `e2e-kit-${crypto.randomUUID().slice(0, 8)}`,
      created_by: userId,
    })
    .select("id")
    .single();
  if (error) throw error;
  const schema = schemaWith(title, logoUrl);
  await admin
    .from("form_versions")
    .insert({ form_id: form.id, status: "draft", version_number: 1, schema });
  const { error: publishError } = await admin.rpc("publish_form_version", {
    target_form_id: form.id,
    compiled_schema: schema,
  });
  if (publishError) throw publishError;
  return form.id;
}

async function versions(formId: string) {
  const { data } = await adminClient()
    .from("form_versions")
    .select("status, schema")
    .eq("form_id", formId);
  const logo = (status: string) =>
    (data?.find((v) => v.status === status)?.schema as { theme?: { logoUrl?: string } })
      ?.theme?.logoUrl;
  return { draft: logo("draft"), published: logo("published") };
}

async function asUser(browser: Browser, user: User) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await loginViaUI(page, user.email, user.password);
  return { context, page };
}

test.describe("shared brand kit", () => {
  test.describe.configure({ mode: "serial" });
  let owner: User;
  let lotusUser: User;
  let home = "";
  let agencyId = "";
  const clients: Record<string, string> = {};
  const paths: string[] = [];

  test.beforeAll(async ({ browser }) => {
    const admin = adminClient();
    owner = await createConfirmedUser("e2e-kit-agency");
    lotusUser = await createConfirmedUser("e2e-kit-lotus");
    // The first sign-in makes the owner's workspace.
    await (await asUser(browser, owner)).context.close();
    const { data: ws } = await admin
      .from("workspaces")
      .select("id")
      .eq("owner_id", owner.userId)
      .single();
    home = ws!.id;
    const { error } = await admin.rpc("billing_apply_subscription", {
      p_workspace_id: home,
      p_provider: "stripe",
      p_subscription_id: `sub_e2e_${home.slice(0, 8)}`,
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
    const { data: agency } = await admin
      .from("agencies")
      .select("id")
      .eq("home_workspace_id", home)
      .single();
    agencyId = agency!.id;
    for (const name of ["Lotus Dental", "Kiran Realty"]) {
      const { data, error: e } = await admin.rpc("agency_create_client", {
        p_agency_id: agencyId,
        p_actor: owner.userId,
        p_name: name,
        p_slug: `${name.toLowerCase().replace(/\W+/g, "-")}-${crypto.randomUUID().slice(0, 6)}`,
      });
      if (e) throw e;
      clients[name] = data!;
    }
    await admin.from("workspace_members").insert({
      workspace_id: clients["Lotus Dental"],
      user_id: lotusUser.userId,
      role: "editor",
    });
  });

  test.afterAll(async () => {
    const admin = adminClient();
    const { data: files } = await admin
      .from("media_files")
      .select("storage_path")
      .in("workspace_id", [home, ...Object.values(clients)]);
    const all = [...paths, ...(files ?? []).map((f) => f.storage_path)];
    if (all.length) await admin.storage.from("theme-assets").remove(all);
    if (agencyId) {
      await admin.from("workspaces").delete().eq("agency_id", agencyId).neq("id", home);
    }
    await deleteUser(lotusUser.userId);
    await deleteUser(owner.userId);
  });

  test("an agency shares a logo, a client picks it, and Replace swaps it everywhere", async ({
    page,
    browser,
  }) => {
    await loginViaUI(page, owner.email, owner.password);
    await page.goto("/brand-kit");
    await expect(
      page.getByRole("heading", { name: "Brand kit", level: 1 }),
    ).toBeVisible();
    await expect(page.getByRole("link", { name: "Brand kit" }).first()).toBeVisible();
    await expect(page.getByText("Nothing in the brand kit yet.")).toBeVisible();

    // Upload: it joins the kit, shared with every client by default.
    await page.getByLabel("Upload pictures to the brand kit").setInputFiles({
      name: "acme-logo.png",
      mimeType: "image/png",
      buffer: await png(20, 30, 200),
    });
    const card = page.getByRole("button", { name: /acme logo/ });
    await expect(card).toBeVisible();
    await expect(card.getByText("Shared")).toBeVisible();
    await expect(page.getByRole("button", { name: "Shared · 1" })).toBeVisible();

    // Chosen clients: only Kiran Realty.
    await card.click();
    const panel = page.getByRole("complementary", { name: "acme logo" });
    await panel.getByRole("radio", { name: "Chosen clients" }).click();
    await panel.getByRole("checkbox", { name: "Kiran Realty" }).click();
    await expect(page.getByText("Shared with 1 client.")).toBeVisible();

    const { data: file } = await adminClient()
      .from("media_files")
      .select("id, url")
      .eq("workspace_id", home)
      .single();
    const lotusForm = await formIn(clients["Lotus Dental"], owner.userId, "Book a visit");

    // Lotus doesn't see it yet; Kiran does.
    const sharedWith = async (name: string) =>
      (await adminClient().rpc("brand_items_in", { p_workspace: clients[name] })).data ??
      [];
    expect(await sharedWith("Lotus Dental")).toEqual([]);
    expect(await sharedWith("Kiran Realty")).toHaveLength(1);
    const lotus = await asUser(browser, lotusUser);

    // Shared with all: Lotus picks it in the builder from "Shared by …".
    await panel.getByRole("radio", { name: "All client workspaces" }).click();
    await expect(page.getByText("Every client workspace can use it.")).toBeVisible();
    await lotus.page.goto(`/forms/${lotusForm}?pane=design`);
    await lotus.page.getByRole("button", { name: "Choose from library" }).first().click();
    const picker = lotus.page.getByRole("dialog", { name: "Choose a logo" });
    await expect(picker.getByRole("tab", { name: /Shared by .* · 1/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    await expect(picker.getByText("You can use them, not change them.")).toBeVisible();
    await picker.getByRole("radio", { name: /acme logo/ }).click();
    await picker.getByRole("button", { name: "Use this logo" }).click();
    await expect.poll(async () => (await versions(lotusForm)).draft).toBe(file!.url);
    await expect(lotus.page.locator('[data-save-state="saved"]')).toBeVisible({
      timeout: 15000,
    });
    await lotus.context.close();

    // A live form in the agency's own workspace uses it too, with nothing
    // else unpublished; Lotus's draft differs from its live version.
    const homeForm = await formIn(home, owner.userId, "Contact us", file!.url);
    await page.reload();
    await page.getByRole("button", { name: /acme logo/ }).click();
    await expect(page.getByText(/Used in 2 forms across/)).toBeVisible();

    // Replace everywhere, publishing the ones that can go live now.
    await panel.getByRole("button", { name: "Replace file everywhere" }).click();
    const replace = page.getByRole("dialog", { name: /Replace .* everywhere/ });
    await expect(
      replace.getByText("1 of 2 can go live now.", { exact: false }),
    ).toBeVisible();
    await replace.getByLabel("New file").setInputFiles({
      name: "acme-logo-2.png",
      mimeType: "image/png",
      buffer: await png(200, 30, 20),
    });
    await replace.getByRole("checkbox").click();
    await replace.getByRole("button", { name: "Replace everywhere" }).click();
    await expect(page.getByText(/Replaced in 2 forms; 1 published/)).toBeVisible();

    const { data: after } = await adminClient()
      .from("media_files")
      .select("url")
      .eq("id", file!.id)
      .single();
    expect(after!.url).not.toBe(file!.url);
    paths.push(file!.url.split("/theme-assets/")[1]);
    expect(await versions(homeForm)).toEqual({
      draft: after!.url,
      published: after!.url,
    });
    const lotusVersions = await versions(lotusForm);
    expect(lotusVersions.draft).toBe(after!.url);
    expect(lotusVersions.published).toBeUndefined();
  });

  test("a shared template shows in the client's library and the kit counts its uses", async ({
    page,
    browser,
  }) => {
    const admin = adminClient();
    const { data: template } = await admin
      .from("workspace_templates")
      .insert({
        workspace_id: home,
        created_by: owner.userId,
        title: "Lead form, 2 pages",
        visibility: "workspace",
        schema: schemaWith("Lead form"),
      })
      .select("id")
      .single();
    await loginViaUI(page, owner.email, owner.password);
    await page.goto("/templates");
    await page.getByRole("button", { name: "Share with all clients" }).click();
    await expect(
      page.getByText("Every client workspace can start a form from it now."),
    ).toBeVisible();

    const lotus = await asUser(browser, lotusUser);
    await lotus.page.goto("/templates");
    const shared = lotus.page.getByRole("region", { name: /Templates from/ });
    await expect(shared.getByText("Lead form, 2 pages")).toBeVisible();
    await shared.getByRole("button", { name: "Use this template" }).click();
    await lotus.page.waitForURL(/\/forms\/[0-9a-f-]{36}/);
    await lotus.context.close();

    const { count } = await admin
      .from("forms")
      .select("id", { count: "exact", head: true })
      .eq("workspace_template_id", template!.id);
    expect(count).toBe(1);
    await page.goto("/brand-kit");
    await expect(
      page
        .getByRole("button", { name: /Lead form, 2 pages/ })
        .getByText("Template · 1 use"),
    ).toBeVisible();
  });
});
