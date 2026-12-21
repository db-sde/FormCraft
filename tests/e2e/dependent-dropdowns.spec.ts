import { test, expect } from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { loadPlaces } from "@/domains/choice-lists/geonames";
import { NO_MINIMUM, PLACES_FIXTURE } from "../fixtures/places";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
  addQuestion,
  loginViaUI,
  setPlan,
} from "./helpers";

/**
 * Dependent dropdowns (P3 spec 57) through the running app: Country →
 * State → City for a respondent, the choices endpoint and the submit
 * check, the Lists page, and the builder's Dependent dropdowns.
 */
const dropdown = (id: string, order: number, label: string, dependent: object) => ({
  id,
  type: "dropdown",
  order,
  label,
  required: true,
  settings: { options: [], dependent },
});

const where = {
  schemaVersion: 1,
  meta: { title: "Where do you live?", layout: "classic" },
  theme: {},
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  logic: [],
  questions: [
    dropdown("country", 1, "Country", {
      source: "places",
      level: 1,
      places: { cities: 15000 },
    }),
    dropdown("state", 2, "State", {
      source: "places",
      level: 2,
      parentQuestionId: "country",
    }),
    dropdown("city", 3, "City", {
      source: "places",
      level: 3,
      parentQuestionId: "state",
      searchable: "always",
    }),
  ],
} as unknown as FormSchemaV1;

test.beforeAll(async () => {
  // A few places, added beside whatever is loaded (no download in tests).
  await loadPlaces(adminClient(), PLACES_FIXTURE, { minimum: NO_MINIMUM, prune: false });
});

test.describe("dependent dropdowns", () => {
  test("India → Maharashtra → Pune; changing the state clears the city", async ({
    page,
  }) => {
    const user = await createConfirmedUser("dependent-places");
    try {
      const { formId, liveLink } = await createPublishedForm(user, where);
      await page.goto(liveLink);
      const triggers = page.getByTestId("dependent-trigger");
      await expect(triggers).toHaveCount(3);
      // Locked until the level above has an answer.
      await expect(triggers.nth(1)).toHaveAttribute("aria-disabled", "true");
      await expect(triggers.nth(2)).toContainText("Choose a state first");
      // The licence's credit, under every Places question.
      await expect(page.getByTestId("geonames-credit").first()).toHaveText(
        "Places data © GeoNames, CC BY 4.0",
      );
      await expect(page.getByTestId("geonames-credit").first()).toHaveAttribute(
        "href",
        "https://www.geonames.org/",
      );

      await triggers.nth(0).click();
      await page.getByRole("option", { name: "India", exact: true }).click();
      await triggers.nth(1).click();
      await page.getByRole("option", { name: "Maharashtra", exact: true }).click();
      await triggers.nth(2).click();
      const search = page.getByLabel("Search city");
      await search.fill("chinch");
      await expect(
        // .first(): a full GeoNames load (the places cron in
        // api-contract) can hold the same city under another id.
        page.getByRole("option", { name: "Pimpri-Chinchwad", exact: true }).first(),
      ).toBeVisible();
      await expect(page.getByText(/^\d+ (city|cities) in Maharashtra$/)).toBeVisible();
      await search.fill("pun");
      await page.getByRole("option", { name: "Pune", exact: true }).click();
      await expect(triggers.nth(2)).toContainText("Pune");

      // A new state clears the city, and says why.
      await triggers.nth(1).click();
      await page.getByRole("option", { name: "Delhi", exact: true }).click();
      await expect(page.getByTestId("dependent-cleared")).toHaveText(
        "Cleared because you changed the state.",
      );
      await triggers.nth(2).click();
      await page.getByLabel("Search city").fill("new");
      await page.getByRole("option", { name: "New Delhi", exact: true }).click();
      await page.getByRole("button", { name: /submit/i }).click();
      await expect(page.getByRole("heading", { name: "Thanks" })).toBeVisible({
        timeout: 15_000,
      });

      const admin = adminClient();
      const { data: response } = await admin
        .from("responses")
        .select("id")
        .eq("form_id", formId)
        .eq("status", "completed")
        .single();
      const { data: answers } = await admin
        .from("answers")
        .select("question_id, value")
        .eq("response_id", response!.id);
      const byId = Object.fromEntries(
        (answers ?? []).map((a) => [a.question_id, a.value]),
      );
      expect(byId).toEqual({
        country: { value: "IN", label: "India" },
        state: { value: "IN.07", label: "Delhi" },
        city: { value: "1261481", label: "New Delhi" },
      });
    } finally {
      await deleteUser(user.userId);
    }
  });

  test("the choices endpoint and the submit check", async ({ request }, testInfo) => {
    test.skip(
      testInfo.project.name === "mobile",
      "Desktop only: the phone run covers the respondent.",
    );
    const user = await createConfirmedUser("dependent-api");
    try {
      const { formId } = await createPublishedForm(user, where);
      const start = await request.post("/api/responses/start", { data: { formId } });
      const { responseId, formVersionId } = (await start.json()) as {
        responseId: string;
        formVersionId: string;
      };

      const url = `/api/f/${formId}/choices/city?version=${formVersionId}&parent=IN&parent=IN.16`;
      const res = await request.get(url);
      expect(res.status()).toBe(200);
      expect(res.headers()["cache-control"]).toContain("s-maxage=86400");
      const body = (await res.json()) as { choices: { value: string; label: string }[] };
      expect(body.choices.map((c) => c.label)).toEqual(
        expect.arrayContaining(["Mumbai", "Pune", "Thāne"]),
      );
      // The wrong number of levels, an unknown question, someone's draft.
      expect(
        (
          await request.get(
            `/api/f/${formId}/choices/city?version=${formVersionId}&parent=IN`,
          )
        ).status(),
      ).toBe(404);
      expect(
        (
          await request.get(`/api/f/${formId}/choices/nope?version=${formVersionId}`)
        ).status(),
      ).toBe(404);
      expect(
        (await request.get(`/api/f/${formId}/choices/country?version=draft`)).status(),
      ).toBe(404);
      const { data: draft } = await adminClient()
        .from("form_versions")
        .select("id")
        .eq("form_id", formId)
        .eq("status", "draft")
        .single();
      expect(
        (
          await request.get(`/api/f/${formId}/choices/country?version=${draft!.id}`)
        ).status(),
      ).toBe(404);

      // A city from another state (acceptance 7).
      const wrong = await request.post(`/api/responses/${responseId}/complete`, {
        data: {
          clientRevision: 1,
          lastQuestionId: "city",
          answers: {
            country: { value: "IN", label: "India" },
            state: { value: "IN.16", label: "Maharashtra" },
            city: { value: "1261481", label: "New Delhi" },
          },
          idempotencyKey: crypto.randomUUID(),
        },
      });
      expect(wrong.status()).toBe(422);
      expect(JSON.stringify(await wrong.json())).toContain(
        "That city isn't in Maharashtra. Pick it again.",
      );
    } finally {
      await deleteUser(user.userId);
    }
  });

  test("the Lists page previews, saves and refuses an oversized list", async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === "mobile",
      "Desktop only: the phone run covers the respondent.",
    );
    const user = await createConfirmedUser("dependent-lists");
    try {
      await createPublishedForm(user, where);
      await loginViaUI(page, user.email, user.password);
      await page.goto("/lists");
      await page.getByRole("button", { name: "New list" }).click();
      const editor = page.getByTestId("list-editor");
      await expect(editor).toContainText(
        "Anyone filling the form can see these choices.",
      );
      await editor.getByLabel("List name").fill("Products");
      const rows = ["Bikes", "Scooters", "Helmets"].flatMap((p) =>
        Array.from({ length: 7 }, (_, i) => `${p}, ${p.slice(0, 3)} ${i + 1}`),
      );
      await editor.getByLabel("Rows").fill([...rows, "Bikes, Kes 1, Extra"].join("\n"));
      await expect(editor.getByTestId("list-counts")).toHaveText(
        "3 products · 21 models",
      );
      await expect(editor.getByTestId("list-problems")).toContainText(
        "Row 22 has 3 values but this list has 2 levels.",
      );
      await editor.getByRole("button", { name: "Save list" }).click();
      const card = page.getByTestId("list-card").filter({ hasText: "Products" });
      await expect(card).toContainText("24 choices");
      await expect(card).toContainText("No forms");

      // 50,001 rows from a CSV file (acceptance 5).
      const big = [
        "Product,Model",
        ...Array.from({ length: 50_001 }, (_, i) => `P${i % 7},M${i}`),
      ];
      const refused = await page.request.post("/api/lists/save", {
        multipart: {
          name: "Too big",
          levels: JSON.stringify(["Product", "Model"]),
          format: "csv",
          file: {
            name: "big.csv",
            mimeType: "text/csv",
            buffer: Buffer.from(big.join("\n")),
          },
        },
      });
      expect(refused.status()).toBe(400);
      expect((await refused.json()).message).toBe("This list has more than 50,000 rows.");
    } finally {
      await deleteUser(user.userId);
    }
  });

  test("the builder adds a Places chain; sheet lists need Pro", async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name === "mobile",
      "Desktop only: the phone run covers the respondent.",
    );
    const user = await createConfirmedUser("dependent-builder");
    try {
      const { formId } = await createPublishedForm(user, {
        ...where,
        questions: [where.questions[0]].map((q) => ({
          ...q,
          id: "name",
          type: "short_text",
          label: "Your name",
          settings: {},
        })),
      } as unknown as FormSchemaV1);
      await setPlan(user.userId, "starter");
      await loginViaUI(page, user.email, user.password);
      await page.goto(`/forms/${formId}`);
      await addQuestion(page, "Dependent dropdowns");
      const dialog = page.getByTestId("chain-dialog");
      await dialog.getByRole("radio", { name: /Google Sheet/ }).click();
      await expect(dialog.getByTestId("sheet-lists-plan")).toHaveText(
        "Lists from Google Sheets are on Pro and up.",
      );
      await dialog.getByRole("radio", { name: /Places/ }).click();
      await dialog.getByRole("button", { name: "Add 3 questions" }).click();
      for (const label of ["Country", "State", "City"]) {
        await expect(
          page
            .getByRole("button", { name: new RegExp(label) })
            .filter({ visible: true })
            .first(),
        ).toBeVisible();
      }
      await expect(page.getByText("level 2").filter({ visible: true })).toBeVisible();
      await expect(page.getByLabel("Choices come from")).toHaveValue("places");
    } finally {
      await deleteUser(user.userId);
    }
  });
});
