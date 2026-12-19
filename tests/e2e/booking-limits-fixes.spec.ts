import { test, expect } from "@playwright/test";
import type { Json } from "@/lib/supabase/database.types";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { limitRows } from "@/domains/forms/option-limits";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
} from "./helpers";

/**
 * Bug list group 11: several meeting lengths on a booking (HF-90, Major)
 * and a question whose every option is full on a form kept open (HF-89).
 */
const theme = {
  primaryColor: "#1d4ed8",
  backgroundColor: "#ffffff",
  fontFamily: "inter",
  buttonStyle: "rounded",
};

test.describe("bookings and limits", () => {
  let user: Awaited<ReturnType<typeof createConfirmedUser>>;
  test.beforeEach(async () => {
    user = await createConfirmedUser("e2e-lengths");
  });
  test.afterEach(async () => {
    await deleteUser(user.userId);
  });

  test("the respondent picks a meeting length, then a time; the booking is that long (HF-90)", async ({
    page,
  }) => {
    // A first form makes the user's workspace.
    await createPublishedForm(user, {
      schemaVersion: 1,
      meta: { title: "Warm-up" },
      theme,
      endings: [{ id: "end", title: "Done", isDefault: true }],
      logic: [],
      questions: [{ id: "q1", type: "short_text", order: 0, label: "Hi", settings: {} }],
    } as unknown as FormSchemaV1);
    const admin = adminClient();
    const { data: ws } = await admin
      .from("workspaces")
      .select("id")
      .eq("owner_id", user.userId)
      .single();
    const { data: type } = await admin
      .from("booking_types")
      .insert({
        workspace_id: ws!.id,
        name: "Consultation",
        duration_minutes: 30,
        other_durations: [15, 60],
        min_notice_minutes: 0,
        max_days_ahead: 14,
        time_zone: "UTC",
        weekly: [0, 1, 2, 3, 4, 5, 6].map((day) => ({
          day,
          start: "00:00",
          end: "24:00",
        })) as unknown as Json,
      })
      .select("id")
      .single();
    await admin
      .from("booking_hosts")
      .insert({ booking_type_id: type!.id, user_id: user.userId });
    const { formId, liveLink } = await createPublishedForm(user, {
      schemaVersion: 1,
      meta: { title: "Book a consultation" },
      theme,
      endings: [{ id: "end", title: "See you then", isDefault: true }],
      logic: [],
      questions: [
        {
          id: "q_email",
          type: "email",
          order: 0,
          label: "Your email",
          required: true,
          settings: {},
        },
        {
          id: "q_time",
          type: "booking",
          order: 1,
          label: "Pick a time",
          required: true,
          settings: { bookingTypeId: type!.id, emailQuestionId: "q_email" },
        },
      ],
    } as unknown as FormSchemaV1);

    await page.goto(liveLink);
    await page.getByRole("textbox").fill("ada@example.com");
    await page.keyboard.press("Enter");
    const lengths = page.getByRole("radiogroup", { name: "Meeting length" });
    await expect(lengths.getByRole("radio")).toHaveText(["15 min", "30 min", "60 min"], {
      timeout: 10_000,
    });
    await expect(page.getByText("Pick how long you'd like, then a time.")).toBeVisible();
    await lengths.getByRole("radio", { name: "60 min" }).click();
    await expect(lengths.getByRole("radio", { name: "60 min" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    const first = page.locator("section[aria-label] button").first();
    await expect(first).toBeVisible({ timeout: 10_000 });
    await first.click();
    await expect(page.getByText(/^Chosen:.*60 min/)).toBeVisible();
    await page.getByRole("button", { name: "Submit" }).click();
    await expect(page.getByRole("heading", { name: "See you then" })).toBeVisible();

    await expect
      .poll(async () => {
        const { data } = await admin
          .from("bookings")
          .select("status, starts_at, ends_at")
          .eq("form_id", formId)
          .maybeSingle();
        return data
          ? [
              data.status,
              (Date.parse(data.ends_at) - Date.parse(data.starts_at)) / 60_000,
            ]
          : null;
      })
      .toEqual(["confirmed", 60]);
  });

  test("every option full on a form kept open: it says so and can be skipped (HF-89)", async ({
    page,
  }) => {
    const schema = {
      schemaVersion: 1,
      meta: { title: "Workshop" },
      theme,
      endings: [{ id: "end", title: "Thanks", isDefault: true }],
      logic: [],
      questions: [
        {
          id: "q_slot",
          type: "single_select",
          order: 0,
          label: "Pick a session",
          required: true,
          settings: {
            options: [
              { id: "opt_am", label: "Morning" },
              { id: "opt_pm", label: "Evening" },
            ],
            limits: {
              enabled: true,
              max: { opt_am: 1, opt_pm: 1 },
              whenFull: "hide",
              allFull: "open",
            },
          },
        },
      ],
    } as unknown as FormSchemaV1;
    const { formId, liveLink } = await createPublishedForm(user, schema);
    const admin = adminClient();
    await admin.rpc("sync_option_limits", {
      p_form: formId,
      p_limits: limitRows(schema) as unknown as Json,
    });
    await admin.from("option_limits").update({ taken: 1 }).eq("form_id", formId);

    await page.goto(liveLink);
    await expect(page.getByText("All places are taken.")).toBeVisible();
    await expect(page.getByText("You can carry on without picking one.")).toBeVisible();
    await expect(page.getByRole("radio")).toHaveCount(0);
    await page.getByRole("button", { name: "Submit" }).click();
    await expect(page.getByRole("heading", { name: "Thanks" })).toBeVisible();
  });
});
