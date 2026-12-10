import { test, expect } from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { createApiKey } from "@/domains/api/keys";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
  loginViaUI,
} from "./helpers";

/**
 * Open on a set date (P1 spec 5) through the running app: the not-open
 * page (no questions in the source, a countdown, 403 on start), the
 * page turning into the form at the opening without a reload, visits
 * kept apart from views, the builder's Schedule settings and the API.
 */
const schema: FormSchemaV1 = {
  schemaVersion: 1,
  meta: { title: "Workshop registration" },
  theme: {
    primaryColor: "#0f172a",
    backgroundColor: "#ffffff",
    fontFamily: "inter",
    buttonStyle: "rounded",
  },
  endings: [{ id: "end", title: "Thanks!", isDefault: true }],
  questions: [
    {
      id: "q_name",
      type: "short_text",
      order: 0,
      label: "Which session will you attend?",
      required: true,
      settings: {},
    },
  ],
  logic: [],
};

const inSeconds = (s: number) => new Date(Date.now() + s * 1000).toISOString();

test.describe("open on a set date", () => {
  let user: Awaited<ReturnType<typeof createConfirmedUser>>;

  test.beforeEach(async () => {
    user = await createConfirmedUser("e2e-opening");
  });

  test.afterEach(async () => {
    await deleteUser(user.userId);
  });

  test("before opening: the not-open page only, refused starts, visits kept apart", async ({
    page,
  }) => {
    const { formId, liveLink } = await createPublishedForm(user, schema);
    const admin = adminClient();
    await admin
      .from("forms")
      .update({
        opens_at: inSeconds(3 * 86_400),
        schedule_tz: "Asia/Kolkata",
        not_open_button_label: "Back to our website",
        not_open_button_url: "https://example.com",
      })
      .eq("id", formId);

    const response = await page.goto(liveLink);
    const screen = page.getByTestId("form-not-open");
    await expect(screen).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "This form opens soon" }),
    ).toBeVisible();
    await expect(page.getByRole("timer")).toContainText("days");
    await expect(page.getByRole("link", { name: "Back to our website" })).toHaveAttribute(
      "href",
      "https://example.com",
    );
    expect(await response!.text()).not.toContain("Which session will you attend?");

    const start = await page.request.post("/api/responses/start", { data: { formId } });
    expect(start.status()).toBe(403);
    const body = await start.json();
    expect(body.error.code).toBe("form_not_open");
    expect(body.error.opensAt).toBeTruthy();

    const status = await page.request.get(`/api/responses/status?formId=${formId}`);
    expect((await status.json()).status).toBe("scheduled");

    // The visit is filed as a scheduled view, never as a form view.
    await expect
      .poll(async () => {
        const { count } = await admin
          .from("analytics_events")
          .select("id", { count: "exact", head: true })
          .eq("form_id", formId)
          .eq("event_type", "scheduled_view");
        return count;
      })
      .toBe(1);
    const { count: views } = await admin
      .from("analytics_events")
      .select("id", { count: "exact", head: true })
      .eq("form_id", formId)
      .eq("event_type", "form_viewed");
    expect(views).toBe(0);

    // Embeds show the same screen inside the frame.
    await page.goto(`${liveLink}?embed=1`);
    await expect(page.getByTestId("form-not-open")).toBeVisible();
  });

  test("turns into the form at the opening time without a reload", async ({ page }) => {
    const { formId, liveLink } = await createPublishedForm(user, schema);
    await adminClient()
      .from("forms")
      .update({ opens_at: inSeconds(8), schedule_tz: "UTC" })
      .eq("id", formId);

    await page.goto(liveLink);
    await expect(page.getByTestId("form-not-open")).toBeVisible();
    await expect(page.getByRole("timer")).toContainText("sec");
    // Marks this document: a reload would lose it.
    await page.evaluate(() => ((window as unknown as { kept: number }).kept = 1));

    await expect(page.getByText("Which session will you attend?")).toBeVisible({
      timeout: 25_000,
    });
    expect(await page.evaluate(() => (window as unknown as { kept?: number }).kept)).toBe(
      1,
    );
  });

  test("the creator schedules it in Settings, and the API reads and moves it", async ({
    page,
    request,
  }) => {
    const { formId } = await createPublishedForm(user, schema);
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}/settings`);

    await page.getByLabel("Time zone").selectOption("Asia/Kolkata");
    await page.getByRole("switch", { name: "Open on a date" }).click();
    await page.getByLabel("Opens at").fill("2030-01-14T10:00");
    await expect(page.getByTestId("schedule-sentence")).toContainText(
      "Opens Monday 14 January 2030, 10:00 AM IST",
    );
    await page.getByRole("switch", { name: "Close on a date" }).click();
    await page.getByLabel("Closes at").fill("2030-01-12T10:00");
    await expect(page.getByText("It has to open before it closes.")).toBeVisible();
    await page.getByLabel("Closes at").fill("2030-01-19T18:00");
    await expect(page.getByTestId("schedule-sentence")).toContainText(
      "Open for 5 days, 8 hours",
    );
    await page.getByLabel("Title").first().fill("Registrations open Monday");
    const bar = page.getByRole("region", { name: "Unsaved changes" });
    await bar.getByRole("button", { name: "Save changes" }).click();
    await expect(page.getByText("Saved.").first()).toBeVisible();

    const admin = adminClient();
    const { data: form } = await admin
      .from("forms")
      .select("opens_at, closes_at, schedule_tz, not_open_title, workspace_id")
      .eq("id", formId)
      .single();
    expect(new Date(form!.opens_at!).toISOString()).toBe("2030-01-14T04:30:00.000Z");
    expect(form?.schedule_tz).toBe("Asia/Kolkata");
    expect(form?.not_open_title).toBe("Registrations open Monday");

    // The forms list says Scheduled.
    await page.goto("/dashboard");
    await expect(
      page.getByText("Scheduled", { exact: true }).filter({ visible: true }),
    ).toHaveCount(1);

    await admin
      .from("workspaces")
      .update({ plan_id: "business" })
      .eq("id", form!.workspace_id);
    const { key } = await createApiKey(admin, {
      workspaceId: form!.workspace_id,
      name: "Schedule",
      scopes: ["forms:read", "forms:write"],
      createdBy: user.userId,
    });
    const auth = { Authorization: `Bearer ${key}` };
    const got = await (
      await request.get(`/api/v1/forms/${formId}`, { headers: auth })
    ).json();
    expect(got.status).toBe("scheduled");
    expect(got.opens_at).toBeTruthy();

    const late = await request.patch(`/api/v1/forms/${formId}`, {
      headers: auth,
      data: { opens_at: "2030-01-20T00:00:00Z" },
    });
    expect(late.status()).toBe(422);
    expect((await late.json()).error.code).toBe("invalid_schedule");

    const past = await request.patch(`/api/v1/forms/${formId}`, {
      headers: auth,
      data: { opens_at: "2020-01-01T00:00:00Z" },
    });
    expect(past.status()).toBe(422);

    const cleared = await request.patch(`/api/v1/forms/${formId}`, {
      headers: auth,
      data: { opens_at: null },
    });
    expect(cleared.status()).toBe(200);
    expect(await cleared.json()).toMatchObject({ status: "open", opens_at: null });
  });
});
