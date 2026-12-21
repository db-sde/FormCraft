import { createHash, randomBytes, randomUUID } from "node:crypto";
import { test, expect, type Page } from "@playwright/test";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
  loginViaUI,
} from "./helpers";
import { PAGE_ROUTES } from "./routes";
import { readPdf } from "@/domains/fillable-pdfs/read";
import { scholarshipPdf } from "../fixtures/scholarship-pdf";
import type { Json } from "@/lib/supabase/database.types";

/**
 * Renders every page in the app (see routes.ts) and fails on anything a
 * user would see as broken: an error screen, an uncaught exception, a
 * console error, or (on phones) content wider than the screen. Runs on
 * desktop and mobile projects. Cheap, broad, and the first thing to go
 * red when a change breaks a page you weren't looking at.
 */
const schema: FormSchemaV1 = {
  schemaVersion: 1,
  meta: { title: "Smoke form" },
  theme: {
    primaryColor: "#4f46e5",
    backgroundColor: "#ffffff",
    fontFamily: "inter",
    buttonStyle: "rounded",
  },
  endings: [{ id: "end", title: "Thanks!", isDefault: true }],
  questions: [
    {
      id: "q_contact",
      type: "contact_info",
      order: 0,
      label: "Where can we reach you?",
      required: true,
      settings: { fields: ["name", "email"], requiredFields: ["name", "email"] },
    },
    {
      id: "q_last",
      type: "long_text",
      order: 1,
      label: "Anything else?",
      required: false,
      settings: {},
    },
  ],
  logic: [],
};

function watchForBreakage(page: Page) {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(`uncaught: ${error.message}`));
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const text = msg.text();
    // Intentional 404 pages log their own failed document request.
    if (/Failed to load resource.*404/.test(text)) return;
    // A document template's preview frame has no scripts on purpose
    // (doc-templates/template-editor.tsx): Chrome saying so is the
    // sandbox working, not something broken.
    if (/^Blocked script execution in 'about:srcdoc'.*'allow-scripts'/.test(text)) return;
    problems.push(`console: ${text}`);
  });
  return problems;
}

async function expectHealthy(page: Page, path: string, problems: string[]) {
  const response = await page.goto(path);
  expect(response?.status(), `${path} status`).toBeLessThan(400);
  await page.waitForLoadState("networkidle");
  await expect(page.getByText("Something went wrong"), path).toHaveCount(0);
  await expect(page.getByText("Page not found"), path).toHaveCount(0);
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth,
  );
  expect(overflow, `${path} is wider than the screen`).toBeLessThanOrEqual(1);
  expect(problems, path).toEqual([]);
}

test.describe("smoke: every page renders cleanly", () => {
  test.setTimeout(120_000);

  test("signed-out pages", async ({ page }) => {
    const problems = watchForBreakage(page);
    // The marketing website's pages (home, pricing, security, ...) are
    // static files: website.spec.ts covers them.
    for (const path of [
      "/legal/subprocessors",
      "/legal/privacy",
      "/legal/terms",
      "/login",
      "/login/sso",
      "/login/link",
      "/gallery",
      "/signup",
      "/signup/check-email",
      "/forgot-password",
      "/forgot-password/check-email",
      "/reset-password",
      "/two-factor",
      // Brevo's double opt-in lands here (P2 spec 2).
      "/subscribed",
    ]) {
      await expectHealthy(page, path, problems);
    }
  });

  test("/favicon.ico leads to the icon; /blocks returns after sign-in", async ({
    request,
  }) => {
    const icon = await request.get("/favicon.ico");
    expect(icon.status()).toBe(200);
    expect(icon.headers()["content-type"]).toMatch(
      /image\/(x-icon|vnd\.microsoft\.icon)/,
    );
    const blocks = await request.get("/blocks", { maxRedirects: 0 });
    expect(blocks.headers()["location"]).toContain("/login?next=%2Fblocks");
    // The query comes along too (QA FC16-A05).
    const api = await request.get("/settings?tab=api", { maxRedirects: 0 });
    expect(api.headers()["location"]).toContain("next=%2Fsettings%3Ftab%3Dapi");
  });

  test("signed-in pages and the public form", async ({ page, request, browser }) => {
    const user = await createConfirmedUser("e2e-smoke");
    try {
      const { formId, liveLink } = await createPublishedForm(user, schema);

      // One completed response so the detail page has something to show.
      const start = await request.post("/api/responses/start", { data: { formId } });
      const { responseId } = await start.json();
      const done = await request.post(`/api/responses/${responseId}/complete`, {
        data: {
          clientRevision: 1,
          lastQuestionId: "q_last",
          answers: { q_contact: { name: "Smoke", email: "smoke@example.com" } },
          idempotencyKey: crypto.randomUUID(),
        },
      });
      expect(done.ok()).toBeTruthy();

      await loginViaUI(page, user.email, user.password);
      const problems = watchForBreakage(page);
      const visited = new Set<string>([
        "/legal/subprocessors",
        "/legal/privacy",
        "/legal/terms",
        "/login",
        "/login/sso",
        "/login/link",
        "/gallery",
        "/signup",
        "/signup/check-email",
        "/forgot-password",
        "/forgot-password/check-email",
        "/reset-password",
        "/two-factor",
        "/subscribed",
      ]);
      const signedIn: Record<string, string> = {
        "/dashboard": "/dashboard",
        "/switch-account": "/switch-account",
        // No authenticator yet: the set-up a workspace can require (P2 spec 13).
        "/two-factor/required": "/two-factor/required",
        "/leads": "/leads",
        "/inbox": "/inbox",
        "/templates": "/templates",
        "/settings": "/settings",
        // Redirects to Settings → Plan (bug list HF-15).
        "/settings/billing": "/settings/billing",
        "/settings/plan": "/settings/plan",
        "/trash": "/trash",
        "/forms/[id]": `/forms/${formId}`,
        "/forms/[id]/share": `/forms/${formId}/share`,
        "/forms/[id]/responses": `/forms/${formId}/responses`,
        "/forms/[id]/responses/[responseId]": `/forms/${formId}/responses/${responseId}`,
        "/forms/[id]/integrations": `/forms/${formId}/integrations`,
        "/forms/[id]/settings": `/forms/${formId}/settings`,
        "/forms/[id]/live": `/forms/${formId}/live`,
        "/forms/[id]/comments": `/forms/${formId}/comments`,
        // No draft in this browser: on to the dashboard.
        "/make/finish": "/make/finish",
        "/made-with/welcome": "/made-with/welcome",
      };
      // A shared question block, so the library and block pages have one.
      const { data: workspace } = await adminClient()
        .from("workspaces")
        .select("id, slug")
        .eq("owner_id", user.userId)
        .limit(1)
        .single();
      const { data: block } = await adminClient()
        .from("question_blocks")
        .insert({ workspace_id: workspace!.id, name: "Smoke block" })
        .select("id")
        .single();
      await adminClient()
        .from("question_block_versions")
        .insert({
          block_id: block!.id,
          version: 1,
          questions: [
            {
              id: "b_q",
              type: "short_text",
              order: 0,
              label: "Team",
              required: false,
              settings: {},
            },
          ],
        });
      const { data: published } = await adminClient()
        .from("form_versions")
        .select("id")
        .eq("form_id", formId)
        .eq("status", "published")
        .single();
      signedIn["/forms/[id]/settings/versions/[versionId]"] =
        `/forms/${formId}/settings/versions/${published!.id}`;
      signedIn["/bookings"] = "/bookings";
      signedIn["/blocks"] = "/blocks";
      signedIn["/blocks/[id]"] = `/blocks/${block!.id}`;
      // Dependent dropdowns' lists (P3 spec 57).
      signedIn["/lists"] = "/lists";
      signedIn["/contacts"] = "/contacts";
      signedIn["/forms/[id]/integrations/documents/[templateId]"] =
        `/forms/${formId}/integrations/documents/new`;
      // A fillable PDF (P3 spec 30), shown with pdf.js.
      const pdfBytes = await scholarshipPdf();
      const read = await readPdf(pdfBytes);
      const pdfPath = `${workspace!.id}/${formId}/${randomUUID()}.pdf`;
      await adminClient()
        .storage.from("document-templates")
        .upload(pdfPath, pdfBytes, { contentType: "application/pdf" });
      const { data: pdfTemplate } = await adminClient()
        .from("pdf_templates")
        .insert({
          workspace_id: workspace!.id,
          form_id: formId,
          name: "Scholarship application",
          source_path: pdfPath,
          source_name: "Scholarship application.pdf",
          source_sha256: createHash("sha256").update(pdfBytes).digest("hex"),
          source_bytes: pdfBytes.byteLength,
          page_count: read.pageCount,
          page_sizes: read.pageSizes,
          fields: read.fields as unknown as Json,
          created_by: user.userId,
          updated_by: user.userId,
        })
        .select("id")
        .single();
      signedIn["/forms/[id]/integrations/pdfs/[templateId]"] =
        `/forms/${formId}/integrations/pdfs/${pdfTemplate!.id}`;
      // Not an agency: the page says what the Agency plan adds.
      // Importers (P3 spec 60): the tools, and one finished import's review.
      const { data: smokeImport } = await adminClient()
        .from("imports")
        .insert({
          workspace_id: workspace!.id,
          tool: "google_forms",
          source_form_id: "smoke",
          source_name: "Smoke import",
          form_id: formId,
          status: "done",
          phase: "finished",
          counts: { questions: { imported: 1, changed: 0, skipped: 0 } },
          created_by: user.userId,
        })
        .select("id")
        .single();
      signedIn["/imports"] = "/imports";
      signedIn["/imports/[id]"] = `/imports/${smokeImport!.id}`;
      signedIn["/clients"] = "/clients";
      // Not an agency either: the brand kit says which plan has it.
      signedIn["/brand-kit"] = "/brand-kit";
      signedIn["/handover/complete"] = "/handover/complete";
      // A results report (P2 spec 9): the list, the builder and, signed
      // out below, its public page (paused: this workspace isn't on Pro).
      const reportSlug = randomBytes(16).toString("hex").slice(0, 22);
      const { data: report } = await adminClient()
        .from("reports")
        .insert({
          workspace_id: workspace!.id,
          form_id: formId,
          slug: reportSlug,
          title: "Smoke report",
          config: {
            questions: [],
            dateRange: { kind: "all" },
            viewerFilters: [],
            hideSmallGroups: true,
            showPaymentTotal: false,
            allowPdf: true,
          },
        })
        .select("id")
        .single();
      signedIn["/forms/[id]/responses/reports"] = `/forms/${formId}/responses/reports`;
      signedIn["/forms/[id]/responses/recovery"] = `/forms/${formId}/responses/recovery`;
      signedIn["/forms/[id]/responses/reports/[reportId]"] =
        `/forms/${formId}/responses/reports/${report!.id}`;
      // A signing request's page (P3 spec 28), for one that was cancelled.
      const { data: signing } = await adminClient()
        .from("signature_requests")
        .insert({
          workspace_id: workspace!.id,
          form_id: formId,
          response_id: responseId,
          title: "Offer letter",
          source_kind: "response_pdf",
          made_by: "manual",
          status: "voided",
          void_reason: "Sent by mistake",
          expires_at: new Date(Date.now() + 86_400_000).toISOString(),
        })
        .select("id")
        .single();
      signedIn["/forms/[id]/signatures/[requestId]"] =
        `/forms/${formId}/signatures/${signing!.id}`;
      // An automation's page (P3 spec 27), turned off with no steps.
      const { data: automation } = await adminClient()
        .from("automations")
        .insert({
          workspace_id: workspace!.id,
          form_id: formId,
          name: "Automation 1",
          trigger: { kind: "new_response", includePartial: false },
          definition: { condition: null, steps: [] },
        })
        .select("id")
        .single();
      signedIn["/forms/[id]/automations/[automationId]"] =
        `/forms/${formId}/automations/${automation!.id}`;
      // A send to a contact list (P3 spec 40), a draft.
      const { data: surveySend } = await adminClient()
        .from("survey_sends")
        .insert({
          workspace_id: workspace!.id,
          form_id: formId,
          name: "Smoke send",
          email: {
            fromName: "Smoke",
            replyTo: "",
            subject: "Hello",
            message: "Hi",
            button: "Start",
            postalAddress: "",
            prefill: [],
            reminders: [],
          },
          created_by: user.userId,
        })
        .select("id")
        .single();
      signedIn["/forms/[id]/share/email/[sendId]"] =
        `/forms/${formId}/share/email/${surveySend!.id}`;
      // A recurring survey (P3 spec 42), a draft.
      const { data: schedule } = await adminClient()
        .from("survey_schedules")
        .insert({
          workspace_id: workspace!.id,
          form_id: formId,
          name: "Smoke schedule",
          rule: { every: "month", nth: 1, weekday: 2, time: 600 },
          time_zone: "UTC",
          starts_on: "2027-01-05",
          email: {
            fromName: "Smoke",
            replyTo: "",
            subject: "Hello",
            message: "Hi",
            button: "Start",
            postalAddress: "",
            prefill: [],
            reminders: [],
          },
          created_by: user.userId,
        })
        .select("id")
        .single();
      signedIn["/forms/[id]/share/recurring/[scheduleId]"] =
        `/forms/${formId}/share/recurring/${schedule!.id}`;
      for (const [route, path] of Object.entries(signedIn)) {
        await expectHealthy(page, path, problems);
        visited.add(route);
      }
      await expectHealthy(page, `/forms/${formId}/responses?view=incomplete`, problems);

      // The respondent side, in a clean (signed-out) context.
      const respondent = await browser.newContext({ ...test.info().project.use });
      const r = await respondent.newPage();
      const respondentProblems = watchForBreakage(r);
      await expectHealthy(r, liveLink, respondentProblems);
      await expect(r.getByText("Where can we reach you?")).toBeVisible();
      await respondent.close();
      visited.add("/f/[slug]");

      // The payment return page, for a response that's been paid.
      await adminClient().from("payments").insert({
        response_id: responseId,
        form_id: formId,
        amount: 1500,
        currency: "usd",
        status: "paid",
      });
      await expectHealthy(page, `${liveLink}/payment?response=${responseId}`, problems);
      await expect(page.getByRole("heading", { name: "Payment received" })).toBeVisible();
      visited.add("/f/[slug]/payment");

      // A reward game's terms page (P3 spec 58).
      const { data: gameForm } = await adminClient()
        .from("forms")
        .select("workspace_id")
        .eq("id", formId)
        .single();
      const { data: rewardGame } = await adminClient()
        .from("reward_games")
        .insert({
          workspace_id: gameForm!.workspace_id,
          form_id: formId,
          kind: "wheel",
          promoter_name: "Smoke Test Ltd",
          promoter_address: "1 Test Street",
        })
        .select("id")
        .single();
      const { error: prizeError } = await adminClient()
        .from("reward_prizes")
        .insert([
          {
            workspace_id: gameForm!.workspace_id,
            game_id: rewardGame!.id,
            label: "10% off",
            chance_bp: 2000,
            // Every row names the same columns: a bulk insert sends the
            // ones a row leaves out as null.
            is_no_prize: false,
            position: 0,
          },
          {
            workspace_id: gameForm!.workspace_id,
            game_id: rewardGame!.id,
            label: "No prize this time",
            chance_bp: 8000,
            is_no_prize: true,
            position: 1,
          },
        ]);
      expect(prizeError).toBeNull();
      // Public only once the chances add up to 100% (HF-120).
      await expectHealthy(page, `${liveLink}/prize-terms`, problems);
      await expect(
        page.getByRole("heading", { name: "Prize terms and chances" }),
      ).toBeVisible();
      visited.add("/f/[slug]/prize-terms");

      // An invitation link that doesn't work explains itself.
      await expectHealthy(page, `/invite/${"x".repeat(43)}`, problems);
      await expect(page.getByText("This invitation doesn't work")).toBeVisible();
      visited.add("/invite/[token]");

      // A handover link that doesn't work explains itself (P1 spec 1).
      await expectHealthy(page, `/handover/${"x".repeat(43)}`, problems);
      await expect(page.getByText("This link doesn't work")).toBeVisible();
      visited.add("/handover/[token]");

      // /make on its own goes to the template gallery (round-two retest).
      await expectHealthy(page, "/make", problems);
      await expect(page).toHaveURL(/\/templates$/);
      visited.add("/make");

      // An edit link that doesn't work (P2 spec 6) shows no form.
      await expectHealthy(page, `/e/${"x".repeat(43)}`, problems);
      await expect(
        page.getByRole("heading", { name: "This link has expired" }),
      ).toBeVisible();
      visited.add("/e/[token]");
      // A test link that doesn't work (P3 spec 55) shows no form.
      await expectHealthy(page, `/t/${"x".repeat(43)}`, problems);
      await expect(
        page.getByRole("heading", { name: "Test link expired" }),
      ).toBeVisible();
      visited.add("/t/[token]");
      // Approval links that don't work (P3 spec 26) say so, and nothing else.
      await expectHealthy(page, `/a/${"x".repeat(43)}`, problems);
      await expect(
        page.getByRole("heading", { name: "This link isn't valid" }),
      ).toBeVisible();
      visited.add("/a/[token]");
      await expectHealthy(page, `/review/${"x".repeat(43)}`, problems);
      await expect(
        page.getByRole("heading", { name: "This link isn't valid" }),
      ).toBeVisible();
      visited.add("/review/[token]");
      // A signing link that doesn't work (P3 spec 28), and the verify page.
      await expectHealthy(page, `/s/${"x".repeat(43)}`, problems);
      await expect(
        page.getByRole("heading", { name: "This link isn't valid" }),
      ).toBeVisible();
      visited.add("/s/[token]");
      // A survey link and an unsubscribe link that don't work (P3 spec 40).
      await expectHealthy(page, `/i/${"x".repeat(43)}`, problems);
      await expect(
        page.getByRole("heading", { name: "This survey has closed." }),
      ).toBeVisible();
      visited.add("/i/[token]");
      await expectHealthy(
        page,
        `/u/00000000-0000-0000-0000-000000000000.${"x".repeat(22)}`,
        problems,
      );
      await expect(
        page.getByRole("heading", { name: "This link isn't valid." }),
      ).toBeVisible();
      visited.add("/u/[token]");
      // A recovery email's opt-out link that doesn't work (P3 spec 62).
      await expectHealthy(
        page,
        `/u/f/00000000-0000-0000-0000-000000000000.${"x".repeat(22)}`,
        problems,
      );
      await expect(
        page.getByRole("heading", { name: "This link isn't valid." }),
      ).toBeVisible();
      visited.add("/u/f/[token]");
      await expectHealthy(page, "/verify", problems);
      await expect(
        page.getByRole("heading", { name: "Check a signed document" }),
      ).toBeVisible();
      visited.add("/verify");
      await expectHealthy(page, `/r/${reportSlug}`, problems);
      await expect(
        page.getByRole("heading", { name: "This report is paused" }),
      ).toBeVisible();
      visited.add("/r/[slug]");
      // A respondent portal that's turned off (P3 spec 31) says it's closed.
      await adminClient()
        .from("portal_settings")
        .insert({ workspace_id: workspace!.id, enabled: false, name: "Smoke portal" });
      await expectHealthy(page, `/portal/${workspace!.slug}`, problems);
      await expect(
        page.getByRole("heading", { name: "This portal is closed." }),
      ).toBeVisible();
      visited.add("/portal/[slug]");
      await expectHealthy(page, "/consent/verify?id=HKC-0000-0000-0000", problems);
      visited.add("/consent/verify");

      // An attendee's booking page, from their manage link.
      const { data: bookingType } = await adminClient()
        .from("booking_types")
        .insert({
          workspace_id: workspace!.id,
          name: "Smoke call",
          duration_minutes: 30,
          time_zone: "UTC",
          weekly: [] as unknown as Json,
        })
        .select("id")
        .single();
      const manageToken = "s".repeat(43);
      const startsAt = new Date(Date.now() + 7 * 86_400_000);
      const endsAt = new Date(startsAt.getTime() + 30 * 60_000);
      await adminClient()
        .from("bookings")
        .insert({
          booking_type_id: bookingType!.id,
          host_id: user.userId,
          starts_at: startsAt.toISOString(),
          ends_at: endsAt.toISOString(),
          blocked: `[${startsAt.toISOString()},${endsAt.toISOString()})`,
          status: "confirmed",
          manage_token_hash: createHash("sha256").update(manageToken).digest("hex"),
        });
      await expectHealthy(page, `/booking/${manageToken}`, problems);
      await expect(page.getByRole("heading", { name: "Smoke call" })).toBeVisible();
      visited.add("/booking/[token]");

      // A template's old gallery address leads to its page on the website
      // (18 Dec 2026), and "Make one like this" (growth flywheel v1) opens
      // it with no account.
      const { data: template } = await adminClient()
        .from("templates")
        .select("id, slug")
        .eq("slug", "lead-capture-form")
        .single();
      await expectHealthy(page, `/gallery/${template!.id}`, problems);
      await expect(page).toHaveURL(/\/templates\/lead-generation\/lead-capture-form$/);
      await expectHealthy(page, `/make/${template!.slug}`, problems);
      await expect(page.getByRole("button", { name: "Publish" })).toBeVisible();
      visited.add("/gallery/[id]");
      visited.add("/make/[slug]");

      // Every registered page was actually visited above.
      expect([...visited].sort()).toEqual([...PAGE_ROUTES].sort());
    } finally {
      await deleteUser(user.userId);
    }
  });
});

test.describe("font library (pricing doc: every plan)", () => {
  test("serves library fonts from Haikuform's own domain, and nothing else", async ({
    request,
  }) => {
    expect((await request.get("/fonts/css?family=Not%20A%20Font")).status()).toBe(404);
    expect((await request.get("/fonts/css?family=Inter%7D")).status()).toBe(404);
    expect(
      (await request.get("/fonts/file/s/x/v1/..%2F..%2Fsecret.woff2")).status(),
    ).toBe(404);

    const css = await request.get("/fonts/css?family=Fraunces");
    expect(css.status()).toBe(200);
    expect(css.headers()["content-type"]).toContain("text/css");
    const body = await css.text();
    expect(body).toContain("font-family: 'Fraunces'");
    // Every file comes from /fonts/file: respondents never contact Google.
    expect(body.replace(/\/\*[\s\S]*?\*\//g, "")).not.toMatch(/https?:\/\//);
    const file = /url\((\/fonts\/file\/[^)]+)\)/.exec(body)![1];
    const font = await request.get(file);
    expect(font.status()).toBe(200);
    expect(font.headers()["content-type"]).toBe("font/woff2");
    expect(font.headers()["cache-control"]).toContain("immutable");
  });
});
