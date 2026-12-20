import { test, expect, type Page } from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { request as playwrightRequest } from "@playwright/test";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
  loginViaUI,
  setPlan,
} from "./helpers";

/**
 * The respondent form, bug list group 6: default answers submit as they
 * are, by click or by Enter (HF-50, HF-52), "pick up to 2" stops at 2
 * (HF-51), an error takes focus to its field (HF-53), an optional group
 * can be left empty (HF-54), Start over really starts over (HF-55),
 * labels never read "{{answer:…}}" (HF-56), number limits show from the
 * start (HF-57), descriptions render their formatting (HF-58), a
 * statement takes no number (HF-59), the marketing opt-in is its own
 * column (D-3) and a group on one Wi-Fi can all start (D-15).
 */
const theme = {
  primaryColor: "#0f172a",
  backgroundColor: "#ffffff",
  fontFamily: "inter",
  buttonStyle: "rounded",
};
const options = [
  { id: "a", label: "Kothrud" },
  { id: "b", label: "Baner" },
  { id: "c", label: "Aundh" },
];

const defaults = {
  schemaVersion: 1,
  meta: { title: "Site visit" },
  theme,
  endings: [{ id: "end", title: "See you there", isDefault: true }],
  logic: [],
  questions: [
    {
      id: "q_multi",
      type: "multi_select",
      order: 0,
      label: "Which sites?",
      required: true,
      settings: { options },
      default: { value: ["a"], mode: "save" },
    },
    {
      id: "q_single",
      type: "single_select",
      order: 1,
      label: "Which one first?",
      required: true,
      settings: { options },
      default: { value: "b", mode: "save" },
    },
    {
      id: "q_drop",
      type: "dropdown",
      order: 2,
      label: "Which city?",
      required: true,
      settings: { options },
      default: { value: "c", mode: "save" },
    },
    {
      id: "q_rate",
      type: "rating",
      order: 3,
      label: "How keen are you?",
      required: true,
      settings: { scale: 5 },
      default: { value: 4, mode: "save" },
    },
  ],
} as unknown as FormSchemaV1;

const ok = (page: Page) => page.getByRole("button", { name: /^(OK|Submit)/ }).first();

async function storedAnswers(formId: string) {
  let found: Record<string, unknown> = {};
  await expect
    .poll(async () => {
      const { data } = await adminClient()
        .from("responses")
        .select("answers(question_id, value)")
        .eq("form_id", formId)
        .eq("status", "completed");
      found = Object.fromEntries(
        (data?.[0]?.answers ?? []).map((a) => [a.question_id, a.value]),
      );
      return Object.keys(found).length;
    })
    .toBeGreaterThan(0);
  return found;
}

test.describe("respondent form fixes", () => {
  let user: Awaited<ReturnType<typeof createConfirmedUser>>;
  test.beforeAll(async () => {
    user = await createConfirmedUser("respondent-fixes");
  });
  test.afterAll(async () => {
    await deleteUser(user.userId);
  });

  for (const plan of ["free", "starter"] as const) {
    test(`default answers submit untouched on ${plan} (HF-50)`, async ({ page }) => {
      const { formId, liveLink } = await createPublishedForm(user, defaults);
      await setPlan(user.userId, plan);
      await page.goto(liveLink);
      for (let i = 0; i < 4; i += 1) {
        await expect(page.getByText("This question is required")).toHaveCount(0);
        await ok(page).click();
      }
      await expect(page.getByRole("heading", { name: "See you there" })).toBeVisible();
      expect(await storedAnswers(formId)).toMatchObject({
        q_multi: ["a"],
        q_single: "b",
        q_drop: "c",
        q_rate: 4,
      });
    });
  }

  test("Enter keeps a suggested default in a closed dropdown (HF-50, HF-52)", async ({
    page,
  }) => {
    const f = {
      ...defaults,
      questions: [
        {
          id: "q_multi",
          type: "multi_select",
          order: 0,
          label: "Which sites?",
          required: true,
          settings: { options, layout: "dropdown", maxSelections: 2 },
          default: { value: ["a"], mode: "suggest" },
        },
        { ...defaults.questions[3], order: 1 },
      ],
    } as unknown as FormSchemaV1;
    const { formId, liveLink } = await createPublishedForm(user, f);
    await page.goto(liveLink);
    await expect(page.getByText("1 picked of up to 2")).toBeVisible();
    await page.getByRole("combobox", { name: "Which sites?" }).focus();
    // Enter is OK: asked to check the default, then on. Never unticked.
    await page.keyboard.press("Enter");
    await expect(page.getByText("Check this answer and press OK")).toBeVisible();
    await expect(page.getByText("1 picked of up to 2")).toBeVisible();
    await page.getByRole("combobox", { name: "Which sites?" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("heading", { name: /How keen are you/ })).toBeVisible();
    await ok(page).click();
    await expect(page.getByRole("heading", { name: "See you there" })).toBeVisible();
    expect(await storedAnswers(formId)).toMatchObject({ q_multi: ["a"], q_rate: 4 });
  });

  test("a third tick is stopped at a maximum of 2, and the server agrees (HF-51)", async ({
    page,
    request,
  }) => {
    const f = {
      ...defaults,
      questions: [
        {
          id: "q_multi",
          type: "multi_select",
          order: 0,
          label: "Which sites?",
          required: true,
          settings: { options, maxSelections: 2 },
        },
      ],
    } as unknown as FormSchemaV1;
    const { formId, liveLink } = await createPublishedForm(user, f);
    await page.goto(liveLink);
    const box = (name: string) => page.getByRole("checkbox", { name: new RegExp(name) });
    await box("Kothrud").click();
    await box("Baner").click();
    await expect(box("Aundh")).toHaveAttribute("aria-disabled", "true");
    await box("Aundh").click({ force: true });
    await expect(box("Aundh")).not.toBeChecked();
    await expect(page.getByText("You can pick up to 2.")).toBeVisible();
    // The letter key is stopped the same way.
    await page.locator("body").press("c");
    await expect(box("Aundh")).not.toBeChecked();
    // Unticking one frees a place.
    await box("Baner").click();
    await box("Aundh").click();
    await expect(box("Aundh")).toBeChecked();

    // Three sent straight to the server are refused.
    const start = await request.post("/api/responses/start", { data: { formId } });
    expect(start.status()).toBe(200);
    const { responseId } = (await start.json()) as { responseId: string };
    const save = await request.patch(`/api/responses/${responseId}/answers`, {
      data: { clientRevision: 1, answers: { q_multi: ["a", "b", "c"] } },
    });
    expect(save.status()).toBe(400);
  });

  test("an error takes focus to its field and is read with it (HF-53)", async ({
    page,
  }) => {
    const f = {
      ...defaults,
      questions: [
        {
          id: "q_email",
          type: "email",
          order: 0,
          label: "Your email",
          required: true,
          settings: {},
        },
        { ...defaults.questions[3], order: 1 },
      ],
    } as unknown as FormSchemaV1;
    const { liveLink } = await createPublishedForm(user, f);
    await page.goto(liveLink);
    const email = page.getByRole("textbox", { name: "Your email" });
    await email.fill("not-an-email");
    // Focus away first, so it's the error that brings it back.
    await email.blur();
    // The dimmed OK still takes a tap; it says what's missing.
    await ok(page).click({ force: true });
    await expect(page.locator("#fc-question-error")).toBeVisible();
    await expect(email).toBeFocused();
    await expect(email).toHaveAttribute("aria-invalid", "true");
    await expect(email).toHaveAttribute("aria-describedby", /fc-question-error/);
  });

  test("an optional repeating group can be left empty (HF-54)", async ({ page }) => {
    const f = {
      ...defaults,
      questions: [
        {
          id: "q_guests",
          type: "repeat_group",
          order: 0,
          label: "Anyone coming with you?",
          required: false,
          settings: {
            entryLabel: "Guest",
            minEntries: 1,
            maxEntries: 5,
            fields: [{ id: "f_name", type: "short_text", label: "Name", required: true }],
          },
        },
      ],
    } as unknown as FormSchemaV1;
    const { formId, liveLink } = await createPublishedForm(user, f);
    await page.goto(liveLink);
    await ok(page).click();
    await expect(page.getByRole("heading", { name: "See you there" })).toBeVisible();
    const { data } = await adminClient()
      .from("responses")
      .select("status")
      .eq("form_id", formId);
    expect(data?.map((r) => r.status)).toEqual(["completed"]);
  });

  test("Start over after a prefill link opens the first screen, empty (HF-55)", async ({
    page,
  }) => {
    const f = {
      ...defaults,
      questions: [
        {
          id: "q_name",
          type: "short_text",
          order: 0,
          label: "Your name?",
          required: true,
          prefillKey: "name",
          settings: {},
        },
        {
          id: "q_city",
          type: "short_text",
          order: 1,
          label: "Your city?",
          required: true,
          settings: {},
        },
        {
          id: "q_more",
          type: "short_text",
          order: 2,
          label: "Anything else?",
          settings: {},
        },
      ],
    } as unknown as FormSchemaV1;
    const { liveLink } = await createPublishedForm(user, f);
    // Unfinished answers are kept from Starter up (retest HF-10).
    await setPlan(user.userId, "starter");
    await page.goto(`${liveLink}?name=Asha`);
    await expect(page.getByRole("textbox", { name: "Your name?" })).toHaveValue("Asha");
    await ok(page).click();
    await page.getByRole("textbox", { name: "Your city?" }).fill("Pune");
    await ok(page).click();
    await expect(page.getByRole("textbox", { name: "Anything else?" })).toBeVisible();
    await page.goto(`${liveLink}?name=Asha`);
    await expect(page.getByText("Welcome back")).toBeVisible();
    await page.getByRole("button", { name: "Start over" }).click();
    await expect(page.getByRole("textbox", { name: "Your name?" })).toHaveValue("");
    await expect(page.getByText("Welcome back")).toHaveCount(0);
    expect(new URL(page.url()).searchParams.has("name")).toBe(false);
  });

  test("labels, numbers, limits and formatting as respondents get them (HF-56 to HF-59)", async ({
    page,
  }) => {
    const f = {
      ...defaults,
      questions: [
        {
          id: "q_name",
          type: "short_text",
          order: 0,
          label: "Your name?",
          required: true,
          settings: {},
        },
        {
          id: "q_note",
          type: "statement",
          order: 1,
          label: "A quick note",
          description: "## Just a demo\nNothing is **sent** anywhere.",
          settings: {},
        },
        {
          id: "q_age",
          type: "number",
          order: 2,
          label: "How old are you, {{answer:q_name}}?",
          required: true,
          settings: { min: 1, max: 10 },
        },
      ],
    } as unknown as FormSchemaV1;
    const { liveLink } = await createPublishedForm(user, f);
    await page.goto(liveLink);
    await page.getByRole("textbox", { name: "Your name?" }).fill("Asha");
    await ok(page).click();

    // HF-58: the heading and bold render; no hashes or stars.
    await expect(page.getByText("Just a demo", { exact: true })).toBeVisible();
    await expect(page.getByText("## Just a demo")).toHaveCount(0);
    await expect(page.locator("strong, b").filter({ hasText: "sent" })).toBeVisible();
    await page
      .getByRole("button", { name: /^(Continue|OK)/ })
      .first()
      .click();

    // HF-56: the box is named with the answer, never the token.
    const age = page.getByRole("spinbutton", { name: "How old are you, Asha?" });
    await expect(age).toBeVisible();
    await expect(page.locator('[aria-label*="{{"]')).toHaveCount(0);
    // HF-59: the statement used no number, so this is 2.
    await expect(page.getByText(/^2$/).first()).toBeVisible();
    // HF-57: the limits show before any answer, tied to the box.
    await expect(page.getByText("Between 1 and 10")).toBeVisible();
    await expect(age).toHaveAttribute("min", "1");
    await expect(age).toHaveAttribute("max", "10");
    await expect(age).toHaveAttribute("aria-describedby", /limits/);
  });

  test("the marketing opt-in is its own box and its own column (D-3)", async ({
    page,
  }) => {
    const f = {
      ...defaults,
      questions: [
        {
          id: "q_consent",
          type: "consent",
          order: 0,
          label: "Privacy",
          required: true,
          settings: {
            content: "We use your answers to reply to you.",
            acknowledgeLabel: "I accept this notice",
            optInLabel: "Send me occasional news",
          },
        },
      ],
    } as unknown as FormSchemaV1;
    const { formId, liveLink } = await createPublishedForm(user, f);
    await page.goto(liveLink);
    const optIn = page.getByRole("checkbox", { name: /Send me occasional news/ });
    await expect(optIn).not.toBeChecked();
    await expect(page.getByText("(optional)")).toBeVisible();
    await page.getByRole("checkbox", { name: /I accept this notice/ }).check();
    await ok(page).click();
    await expect(page.getByRole("heading", { name: "See you there" })).toBeVisible();
    const stored = (await storedAnswers(formId)).q_consent as Record<string, unknown>;
    expect(stored).toMatchObject({ acknowledged: true, optIn: false });

    await loginViaUI(page, user.email, user.password);
    const csv = await page.request.get(`/api/forms/${formId}/export.csv`);
    expect(csv.status()).toBe(200);
    const header = (await csv.text()).split("\n")[0] ?? "";
    // Its own column, apart from the consent (exports already split it).
    expect(header).toContain("Privacy (Accepted)");
    expect(header).toContain("Privacy (Opt-in)");
  });

  test("a group on one Wi-Fi can all start, scripts still can't (D-15)", async ({
    baseURL,
    request,
  }) => {
    const { formId, liveLink } = await createPublishedForm(user, defaults);
    const wifi = { "x-forwarded-for": "198.51.100.77" };
    const statuses: number[] = [];
    // 30 phones on one address, each with its own visitor cookie, within
    // a minute: 20 got in before.
    for (let i = 0; i < 30; i += 1) {
      const phone = await playwrightRequest.newContext({ baseURL });
      try {
        await phone.get(liveLink, { headers: wifi });
        const res = await phone.post("/api/responses/start", {
          data: { formId },
          headers: wifi,
        });
        statuses.push(res.status());
      } finally {
        await phone.dispose();
      }
    }
    expect(statuses.filter((s) => s !== 200)).toEqual([]);

    // No visitor cookie (a script): still 20 a minute per form.
    const scripted: number[] = [];
    for (let i = 0; i < 22; i += 1) {
      scripted.push(
        (
          await request.post("/api/responses/start", {
            data: { formId },
            headers: { "x-forwarded-for": `203.0.113.${i + 1}` },
          })
        ).status(),
      );
    }
    expect(scripted.slice(20)).toEqual([429, 429]);
  });
});
