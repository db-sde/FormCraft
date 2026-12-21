import { createServer, type Server } from "node:http";
import { test, expect } from "@playwright/test";
import type { Json } from "@/lib/supabase/database.types";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { FAKE_AI_PORT } from "../../playwright.config";
import {
  adminClient,
  createConfirmedUser,
  createPublishedForm,
  deleteUser,
  listenOnFakeAiPort,
  loginViaUI,
  setPlan,
} from "./helpers";
import { chatFormRaw } from "../fixtures/chat-form";

/**
 * AI chat-agent forms (P3 spec 51) in the browser, against a stand-in
 * Messages API: the owner turns on chat style in Settings → Form style;
 * Priya answers in free sentences on a phone ("I'm Priya,
 * priya@mail.com" fills both), taps a chip, switches to the classic form
 * with her answers kept, comes back, and submits from the review card.
 * The response has the Chat tag and a Transcript tab whose values link
 * to their messages.
 */
test.describe.configure({ mode: "serial" });

let server: Server;

/** The stand-in model: reads the respondent's message and answers like
 * the real one would for this form. */
function reply(message: string) {
  const values: { field: string; value: string; evidence: string }[] = [];
  const email = /[\w.]+@[\w.]+/.exec(message)?.[0];
  if (email) values.push({ field: "q_email", value: email, evidence: email });
  const name = /I'm ([A-Z]\w+ ?[A-Z]?\w*)/.exec(message)?.[1]?.replace(/,$/, "");
  if (name) values.push({ field: "q_name", value: name.trim(), evidence: name.trim() });
  for (const [field, word] of [
    ["q_city", "Pune"],
    ["q_class", "class 12"],
    ["q_school", "Fergusson"],
  ] as const) {
    if (message.includes(word)) values.push({ field, value: word, evidence: word });
  }
  const phone = /\+\d{10,13}/.exec(message)?.[0];
  if (phone) values.push({ field: "q_phone", value: phone, evidence: phone });
  const marks = /(\d{2}) percent/.exec(message)?.[1];
  if (marks) values.push({ field: "q_marks", value: marks, evidence: marks });
  if (/^yes$/i.test(message.trim()))
    values.push({ field: "q_ok", value: "yes", evidence: "yes" });
  return {
    ack: values.length ? "Thanks!" : "",
    question: "",
    asks: "",
    values,
    status: values.length ? "answered" : "needs_followup",
  };
}

test.beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const body = JSON.parse(raw) as { messages: { content: string }[] };
      const content = body.messages[0].content;
      const message = /<message>\n([\s\S]*?)\n<\/message>/.exec(content)?.[1] ?? "";
      res.setHeader("content-type", "application/json");
      res.end(
        JSON.stringify({
          id: `msg_${Date.now()}`,
          type: "message",
          role: "assistant",
          model: "claude-opus-5-5",
          content: [{ type: "text", text: JSON.stringify(reply(message)) }],
          stop_reason: "end_turn",
          stop_sequence: null,
          usage: { input_tokens: 1, output_tokens: 1 },
        }),
      );
    });
  });
  await listenOnFakeAiPort(server, FAKE_AI_PORT);
});

test.afterAll(async () => {
  await new Promise((resolve) => server.close(resolve));
});

test("a respondent fills the form by chatting; the owner sees the transcript", async ({
  browser,
  page,
}) => {
  const user = await createConfirmedUser("chat-forms");
  try {
    const { formId, liveLink } = await createPublishedForm(
      user,
      chatFormRaw as unknown as FormSchemaV1,
    );
    await setPlan(user.userId, "pro");

    // The owner turns on chat style.
    await loginViaUI(page, user.email, user.password);
    await page.goto(`/forms/${formId}/settings?section=style`);
    await page.getByTestId("style-chat").click();
    await page.getByLabel("Agent name").fill("Asha");
    await expect(page.getByTestId("chat-estimate")).toContainText(
      "About 14 credits per response",
    );
    await expect(page.getByText("Test chat · uses credits").first()).toBeVisible();
    await page.getByTestId("save-chat-style").click();
    await expect(
      page.getByText("Saved. New visitors get the chat straight away."),
    ).toBeVisible();
    const { data: saved } = await adminClient()
      .from("forms")
      .select("chat_agent")
      .eq("id", formId)
      .single();
    expect((saved?.chat_agent as { agentName: string }).agentName).toBe("Asha");

    // Priya on her phone.
    const phone = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const priya = await phone.newPage();
    await priya.goto(liveLink);
    const chat = priya.getByTestId("chat-runtime");
    await expect(chat).toContainText("I'm an AI assistant. Your answers are read by AI");
    // A short title is asked as a question (round-two retest HF-119).
    await expect(chat).toContainText("First, what's your full name?");
    const input = priya.getByTestId("chat-input");
    await input.fill("I'm Priya, priya@mail.com");
    await input.press("Enter");
    // Both filled, both skipped: the exam question comes next with chips.
    await expect(priya.getByTestId("chat-chips")).toContainText("NEET");
    await priya.getByRole("button", { name: "NEET", exact: true }).click();
    await expect(priya.getByTestId("chat-chips")).toContainText("Weekend");

    // Switch to the classic form: every answer kept.
    await priya.getByTestId("switch-to-classic").click();
    await expect(priya.getByTestId("chat-runtime")).toHaveCount(0);
    await priya.getByRole("radio", { name: "Weekend" }).click();
    // And back to the chat from the classic form's header.
    await priya.getByTestId("back-to-chat").click();
    await expect(priya.getByTestId("chat-runtime")).toContainText("Welcome back!");

    for (const text of [
      "I'm in Pune",
      "I'm in class 12",
      "Fergusson",
      "+919876543210",
      "88 percent",
      "yes",
    ]) {
      await input.fill(text);
      await input.press("Enter");
      await expect(priya.getByTestId("chat-typing")).toHaveCount(0);
    }
    await expect(priya.getByTestId("chat-summary")).toContainText("Priya");
    await priya.getByTestId("chat-submit").click();
    await expect(priya.getByTestId("chat-ending")).toContainText(
      "Thanks, we'll call you soon",
    );
    await phone.close();

    // The owner: the Chat tag, the transcript and the export columns.
    const { data: response } = await adminClient()
      .from("responses")
      .select("id")
      .eq("form_id", formId)
      .eq("status", "completed")
      .single();
    await page.goto(`/forms/${formId}/responses`);
    await expect(page.getByTestId("chat-tag").first()).toBeVisible();
    await page.goto(`/forms/${formId}/responses/${response!.id}?tab=transcript`);
    await expect(page.getByTestId("chat-transcript")).toContainText(
      "I'm Priya, priya@mail.com",
    );
    await expect(page.getByTestId("chat-values")).toContainText("from message 2");
    const csv = await page.request.get(`/api/forms/${formId}/export.csv`);
    const text = await csv.text();
    expect(text).toContain("form_style");
    expect(text).toContain("chat_credits");
    // The chip and the Submit used no credit.
    const { data: chatRow } = await adminClient()
      .from("chat_sessions")
      .select("credits_used, switched_to_classic")
      .eq("response_id", response!.id)
      .single();
    expect(chatRow?.switched_to_classic).toBe(true);
    expect(chatRow?.credits_used).toBeGreaterThanOrEqual(1);
  } finally {
    await deleteUser(user.userId);
  }
});

test("with 3 credits left, a new visitor gets the classic form", async ({ browser }) => {
  const user = await createConfirmedUser("chat-credits");
  try {
    const { formId, liveLink } = await createPublishedForm(
      user,
      chatFormRaw as unknown as FormSchemaV1,
    );
    await setPlan(user.userId, "pro");
    const admin = adminClient();
    const { data: form } = await admin
      .from("forms")
      .select("workspace_id")
      .eq("id", formId)
      .single();
    await admin
      .from("forms")
      .update({ chat_agent: { agentName: "Asha" } as Json })
      .eq("id", formId);
    await admin.from("usage_counters").upsert({
      workspace_id: form!.workspace_id,
      metric: "ai_credits",
      period_start: new Date().toISOString().slice(0, 7) + "-01",
      value: 997,
    });
    const page = await (await browser.newContext()).newPage();
    await page.goto(liveLink);
    await expect(page.getByText("Your full name")).toBeVisible();
    await expect(page.getByTestId("chat-runtime")).toHaveCount(0);
  } finally {
    await deleteUser(user.userId);
  }
});
