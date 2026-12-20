import { randomUUID } from "node:crypto";
import { test, expect, type APIRequestContext } from "@playwright/test";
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
 * Approvals (P3 spec 26) through the running app: the owner sets up a
 * flow, a response comes in, the approver opens the emailed link (which
 * decides nothing), needs a comment to reject, approves; the respondent's
 * status page and the responses table follow.
 */
const purchase = {
  schemaVersion: 1,
  meta: { title: "Purchase request" },
  theme: {},
  endings: [{ id: "end", title: "Thanks", isDefault: true }],
  logic: [],
  questions: [
    {
      id: "q_name",
      type: "short_text",
      order: 1,
      label: "Name",
      required: true,
      settings: {},
    },
    {
      id: "q_email",
      type: "email",
      order: 2,
      label: "Email",
      required: true,
      settings: {},
    },
    {
      id: "q_item",
      type: "short_text",
      order: 3,
      label: "Item",
      required: true,
      settings: {},
    },
  ],
} as unknown as FormSchemaV1;

type Sent = { to: string | string[]; subject?: string; text?: string };
const inbox = async () =>
  (await (await fetch(`${process.env.RESEND_BASE_URL}/sent`)).json()) as Sent[];

async function submit(request: APIRequestContext, formId: string, email: string) {
  const start = await request.post("/api/responses/start", { data: { formId } });
  expect(start.ok()).toBeTruthy();
  const { responseId } = await start.json();
  const done = await request.post(`/api/responses/${responseId}/complete`, {
    data: {
      clientRevision: 1,
      lastQuestionId: "q_item",
      answers: { q_name: "Arjun Nair", q_email: email, q_item: "12 laptops" },
      idempotencyKey: randomUUID(),
    },
  });
  expect(done.ok()).toBeTruthy();
  return { responseId, body: (await done.json()) as { approvalStatus?: string } };
}

test.describe("approvals", () => {
  test("set up a flow, decide from the email link, and see the status", async ({
    page,
    browser,
    request,
  }) => {
    test.setTimeout(120_000);
    const user = await createConfirmedUser("approvals");
    const approver = `approver-${randomUUID().slice(0, 8)}@example.com`;
    const respondentEmail = `arjun-${randomUUID().slice(0, 8)}@example.com`;
    try {
      const { formId } = await createPublishedForm(user, purchase);
      await setPlan(user.userId, "pro");
      await loginViaUI(page, user.email, user.password);

      // The owner's flow: one step, an approver by email.
      await page.goto(`/forms/${formId}/integrations?section=approvals`);
      const flow = page.getByTestId("approval-flow");
      await expect(flow).toBeVisible();
      await flow.getByLabel("Step 1 name").fill("Finance");
      await flow.getByLabel("Approver email").fill(approver);
      await flow.getByRole("button", { name: "Add", exact: true }).click();
      await expect(flow.getByText(approver)).toBeVisible();
      await flow.getByRole("switch", { name: "Approvals on this form" }).click();
      await flow.getByRole("button", { name: "Save", exact: true }).click();
      await expect(flow.getByText("Saved", { exact: true })).toBeVisible();

      // Pro's limit: a fourth step can't be added.
      for (let i = 0; i < 2; i += 1) {
        await flow.getByRole("button", { name: "Add step" }).click();
      }
      await expect(flow.getByRole("button", { name: "Add step" })).toBeDisabled();
      // Limits read from the plan catalog, with the next plan's (HF-110).
      await expect(
        flow.getByText(
          "Up to 3 steps and 5 approvers per step. Business allows 10 and 20.",
        ),
      ).toBeVisible();

      // A response comes in: the ending links the status page.
      const { body } = await submit(request, formId, respondentEmail);
      expect(body.approvalStatus).toMatch(/\/a\/[A-Za-z0-9_-]{43}$/);

      // The approver's email, with the private link.
      let link = "";
      await expect
        .poll(async () => {
          const mail = (await inbox()).find((m) => [m.to].flat().includes(approver));
          link = /\/review\/[A-Za-z0-9_-]{43}/.exec(mail?.text ?? "")?.[0] ?? "";
          return link;
        })
        .not.toBe("");

      // Opening it decides nothing: a page, and still in review.
      const context = await browser.newContext();
      const reviewer = await context.newPage();
      const opened = await reviewer.goto(link);
      expect(opened?.headers()["referrer-policy"]).toBe("no-referrer");
      expect(opened?.headers()["x-robots-tag"]).toContain("noindex");
      await expect(reviewer.getByTestId("review-step")).toHaveText(
        "Step 1 of 1: Finance",
      );
      await expect(reviewer.getByTestId("review-answers")).toContainText("12 laptops");
      const status = new URL(body.approvalStatus!).pathname;
      const respondent = await context.newPage();
      await respondent.goto(status);
      await expect(respondent.getByTestId("approval-status")).toHaveText("In review");
      await expect(respondent.getByTestId("approval-where")).toHaveText(
        "Step 1 of 1: Finance",
      );
      await expect(respondent.locator("body")).not.toContainText(approver);

      // Reject needs a comment.
      await reviewer.getByRole("button", { name: "Reject" }).click();
      await expect(
        reviewer.getByText("Add a comment of at least 5 characters"),
      ).toBeVisible();
      // Approve: once.
      await reviewer.getByRole("button", { name: "Approve" }).click();
      await expect(reviewer.getByTestId("review-done")).toHaveText(
        "You approved this step. Thank you.",
      );
      await reviewer.reload();
      await expect(reviewer.getByTestId("review-notice")).toContainText(
        "You approved this step",
      );

      await respondent.reload();
      await expect(respondent.getByTestId("approval-status")).toHaveText("Approved");
      await expect
        .poll(async () =>
          (await inbox()).some(
            (m) =>
              [m.to].flat().includes(respondentEmail) &&
              (m.subject ?? "").startsWith("Approved"),
          ),
        )
        .toBe(true);

      // The responses table: the Approval column and its filter.
      await page.goto(`/forms/${formId}/responses?approval=approved`);
      await expect(page.getByTestId("approval-cell").first()).toHaveText("Approved");
      await context.close();
    } finally {
      await deleteUser(user.userId);
    }
  });

  test("a member decides on the response page and bulk approves", async ({
    page,
    request,
  }) => {
    test.setTimeout(120_000);
    const user = await createConfirmedUser("approvals-member");
    try {
      const { formId } = await createPublishedForm(user, purchase);
      await setPlan(user.userId, "pro");
      const admin = adminClient();
      const { data: form } = await admin
        .from("forms")
        .select("workspace_id")
        .eq("id", formId)
        .single();
      // A flow asking the owner themselves (a member approver).
      const { data: flow } = await admin
        .from("approval_flows")
        .insert({
          workspace_id: form!.workspace_id,
          form_id: formId,
          enabled: true,
          version: 1,
        })
        .select("id")
        .single();
      await admin.from("approval_steps").insert({
        workspace_id: form!.workspace_id,
        flow_id: flow!.id,
        flow_version: 1,
        position: 1,
        name: "Manager",
        mode: "any",
        approvers: [{ kind: "member", userId: user.userId }],
      });
      const one = await submit(request, formId, "one@example.com");
      await submit(request, formId, "two@example.com");
      await submit(request, formId, "three@example.com");

      await loginViaUI(page, user.email, user.password);
      await page.goto(`/forms/${formId}/responses/${one.responseId}`);
      const box = page.getByTestId("response-approval");
      await expect(box.getByTestId("approval-chip")).toHaveText("In review");
      await expect(box).toContainText("Step 1 of 1: Manager.");
      const mine = box.getByTestId("my-decision");
      await mine.getByRole("button", { name: "Ask for changes" }).click();
      await expect(box.getByRole("alert")).toHaveText(
        "Add a comment of at least 5 characters",
      );
      await mine.getByLabel("Comment", { exact: true }).fill("Add the vendor quote");
      await mine.getByRole("button", { name: "Ask for changes" }).click();
      await expect(box.getByTestId("approval-chip")).toHaveText("Changes requested");
      await expect(box.getByTestId("approval-timeline")).toContainText(
        "Asked for changes by",
      );

      // Bulk approve the other two from the table.
      await page.goto(`/forms/${formId}/responses?approval=in_review`);
      const rows = page.getByTestId("approval-cell");
      await expect(rows).toHaveCount(2);
      await page.getByRole("checkbox", { name: /Select all/ }).check();
      await page.getByRole("button", { name: "Approve", exact: true }).click();
      await expect(page.getByText("2 responses approved.")).toBeVisible();
      await page.goto(`/forms/${formId}/responses?approval=approved`);
      await expect(page.getByTestId("approval-cell")).toHaveCount(2);
    } finally {
      await deleteUser(user.userId);
    }
  });
});
