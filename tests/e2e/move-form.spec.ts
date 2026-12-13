import { test, expect, type Browser } from "@playwright/test";
import type { Json } from "@/lib/supabase/database.types";
import { adminClient, createConfirmedUser, deleteUser, loginViaUI } from "./helpers";

/**
 * Move to workspace… (P1 spec 12, part B) through the running app: an
 * agency owner moves a live form from one client to another; it keeps its
 * link and responses, its Sheets and webhook are turned off and named,
 * and the old client's custom domain sends its path on with a 308.
 */
type User = Awaited<ReturnType<typeof createConfirmedUser>>;

const schema = (title: string) =>
  ({
    schemaVersion: 1,
    meta: { title },
    theme: {
      primaryColor: "#0f172a",
      backgroundColor: "#ffffff",
      buttonStyle: "rounded",
    },
    endings: [{ id: "end", title: "Thanks", isDefault: true }],
    questions: [
      {
        id: "q1",
        type: "short_text",
        order: 0,
        label: `${title}: your name?`,
        required: false,
        settings: {},
      },
    ],
    logic: [],
  }) as unknown as Json;

async function asUser(browser: Browser, user: User) {
  const context = await browser.newContext();
  const page = await context.newPage();
  await loginViaUI(page, user.email, user.password);
  return { context, page };
}

test.describe("moving a form to another workspace", () => {
  test.describe.configure({ mode: "serial" });
  let owner: User;
  let home = "";
  let agencyId = "";
  const clients: Record<string, string> = {};
  const unique = crypto.randomUUID().slice(0, 8);
  const host = `kiran-${unique}.localhost`;

  test.beforeAll(async ({ browser }) => {
    const admin = adminClient();
    owner = await createConfirmedUser("e2e-move-agency");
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
    for (const name of ["Kiran Realty", "Lotus Dental"]) {
      const { data, error: e } = await admin.rpc("agency_create_client", {
        p_agency_id: agencyId,
        p_actor: owner.userId,
        p_name: name,
        p_slug: `${name.toLowerCase().replace(/\W+/g, "-")}-${unique}`,
      });
      if (e) throw e;
      clients[name] = data!;
    }
    await admin.from("custom_domains").insert({
      workspace_id: clients["Kiran Realty"],
      hostname: host,
      status: "verified",
      verified_at: new Date().toISOString(),
      verification_token: crypto.randomUUID().replace(/-/g, ""),
    });
  });

  test.afterAll(async () => {
    const admin = adminClient();
    if (agencyId) {
      await admin.from("workspaces").delete().eq("agency_id", agencyId).neq("id", home);
    }
    await deleteUser(owner.userId);
  });

  test("an agency owner moves a live form between clients; the old domain redirects", async ({
    page,
    context,
  }) => {
    const admin = adminClient();
    const slug = `e2e-move-${unique}`;
    const { data: form, error } = await admin
      .from("forms")
      .insert({
        workspace_id: clients["Kiran Realty"],
        title: "Site visit RSVP",
        slug,
        created_by: owner.userId,
      })
      .select("id")
      .single();
    if (error) throw error;
    await admin.from("form_versions").insert({
      form_id: form.id,
      status: "draft",
      version_number: 1,
      schema: schema("Site visit RSVP"),
    });
    await admin.rpc("publish_form_version", {
      target_form_id: form.id,
      compiled_schema: schema("Site visit RSVP"),
    });
    const { data: live } = await admin
      .from("form_versions")
      .select("id")
      .eq("form_id", form.id)
      .eq("status", "published")
      .single();
    await admin.from("responses").insert([
      { form_id: form.id, form_version_id: live!.id, status: "completed" },
      { form_id: form.id, form_version_id: live!.id, status: "completed" },
    ]);
    await admin.from("sheets_connections").insert({
      workspace_id: clients["Kiran Realty"],
      form_id: form.id,
      encrypted_tokens: "x",
    });
    await admin.from("webhook_endpoints").insert({
      form_id: form.id,
      url: "https://hooks.example.com/kiran",
      signing_secret: "s".repeat(32),
    });

    await loginViaUI(page, owner.email, owner.password);
    const base = new URL(page.url());
    await context.addCookies([
      {
        name: "fc_workspace",
        value: clients["Kiran Realty"],
        domain: base.hostname,
        path: "/",
      },
    ]);
    await page.goto("/dashboard");
    await page
      .getByRole("button", { name: "Actions for “Site visit RSVP”" })
      .first()
      .click();
    await page.getByRole("menuitem", { name: "Move to workspace…" }).click();
    const dialog = page.getByRole("dialog", {
      name: "Move “Site visit RSVP” to another workspace",
    });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("radio", { name: /\(your workspace\)/ })).toBeVisible();
    await expect(dialog.getByText("Turned off until you reconnect:")).toBeVisible();
    await expect(
      dialog.getByText(/Google Sheets, Webhook to hooks\.example\.com/),
    ).toBeVisible();
    await expect(
      dialog.getByText("and all 2 responses.", { exact: false }),
    ).toBeVisible();
    await expect(
      dialog.getByRole("checkbox", {
        name: "Leave the responses behind in Kiran Realty",
      }),
    ).toBeVisible();
    await expect(dialog.getByText("The form stays live during the move.")).toBeVisible();
    const moveButton = dialog.getByRole("button", { name: "Move form" });
    await expect(moveButton).toBeDisabled();
    await dialog.getByRole("radio", { name: /Lotus Dental/ }).click();
    await expect(dialog.getByText(`${host}/${slug}`)).toBeVisible();
    await moveButton.click();
    await expect(page.getByText("Moved to Lotus Dental.")).toBeVisible();
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("link", { name: "Site visit RSVP" })).toHaveCount(0);

    const { data: moved } = await admin
      .from("forms")
      .select("workspace_id, slug, reconnect_after_restore")
      .eq("id", form.id)
      .single();
    expect(moved).toMatchObject({
      workspace_id: clients["Lotus Dental"],
      slug,
      reconnect_after_restore: ["Google Sheets", "Webhook to hooks.example.com"],
    });
    const { count } = await admin
      .from("responses")
      .select("id", { count: "exact", head: true })
      .eq("form_id", form.id);
    expect(count).toBe(2);

    // In Lotus Dental, the integrations page says what to reconnect.
    await context.addCookies([
      {
        name: "fc_workspace",
        value: clients["Lotus Dental"],
        domain: base.hostname,
        path: "/",
      },
    ]);
    await page.goto(`/forms/${form.id}/integrations`);
    await expect(page.getByText("This form was moved from Kiran Realty")).toBeVisible();

    // The old domain's path goes on to the Haikuform link; the link works.
    const port = base.port || "3000";
    const response = await page.request.get(`http://${host}:${port}/${slug}`, {
      maxRedirects: 0,
    });
    expect(response.status()).toBe(308);
    expect(response.headers().location).toMatch(new RegExp(`/f/${slug}$`));
    await page.goto(`/f/${slug}`);
    await expect(
      page.getByRole("heading", { name: "Site visit RSVP: your name?" }),
    ).toBeVisible();
  });
});
