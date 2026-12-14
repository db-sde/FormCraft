import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { completeResponse, startResponse } from "@/domains/responses";
import { getWorkspacePlan } from "@/domains/billing";
import {
  languageCounts,
  rowKey,
  translationUnits,
} from "@/domains/forms/translation-units";
import { parseFormSchema } from "@/domains/forms/schema";
import type { TranslationRow } from "@/domains/forms/translation-units";

vi.mock("server-only", () => ({}));

/**
 * AI translation (P2 spec 10) against the real database (migration 129)
 * and a stand-in Messages API: runs fill every missing line and keep
 * {{name}}, links and prices; hand edits are locked; credits are charged
 * per 1,000 characters per language and given back when the model fails;
 * a run stops when credits run out; only form text reaches the model.
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const admin = createClient<Database>(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false },
});
const runId = crypto.randomUUID().slice(0, 8);
const password = `Pw-${crypto.randomUUID()}`;

const schema = {
  schemaVersion: 1,
  meta: {
    title: "Book a site visit",
    description: "See https://kiran.test/plans first.",
  },
  theme: {
    primaryColor: "#1f1f1f",
    backgroundColor: "#ffffff",
    fontFamily: "inter",
    buttonStyle: "rounded",
  },
  endings: [
    { id: "end", title: "Thank you! Our team will call you soon.", isDefault: true },
  ],
  questions: [
    {
      id: "name",
      type: "short_text",
      order: 0,
      label: "What's your name?",
      required: true,
      settings: {},
      buttonLabel: "Book my visit",
    },
    {
      id: "when",
      type: "short_text",
      order: 1,
      label: "Hi {{answer:name}}, which day suits you? From ₹1,499.",
      required: false,
      settings: {},
    },
    {
      id: "agree",
      type: "checkbox",
      order: 2,
      label: "Terms",
      required: false,
      settings: { text: "I agree to be called" },
    },
  ],
  logic: [],
  languages: { default: "en", others: ["mr", "hi"] },
  // Typed by hand before AI translation existed.
  translations: { mr: { questions: { name: { label: "तुमचे नाव काय?" } } } },
};

type Mode = "ok" | "bad_json" | "drop_token" | "error";
let server: Server;
let mode: Mode = "ok";
const bodies: string[] = [];
const env = { ...process.env };
let owner: { id: string; client: SupabaseClient<Database> };
let stranger: { id: string; client: SupabaseClient<Database> };
let workspaceId: string;
let formId: string;
let draftId: string;

async function signIn(label: string) {
  const email = `tr-${label}-${runId}@example.com`;
  const { data } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  const client = createClient<Database>(url, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false },
  });
  await client.auth.signInWithPassword({ email, password });
  return { id: data.user!.id, client };
}

const setCredits = (n: number) =>
  admin
    .from("workspaces")
    .update({ entitlement_overrides: { ai_credits_per_month: n, multilingual: true } })
    .eq("id", workspaceId);
const creditsUsed = async () =>
  Number(
    (
      await admin
        .from("usage_counters")
        .select("value")
        .eq("workspace_id", workspaceId)
        .eq("metric", "ai_credits")
        .maybeSingle()
    ).data?.value ?? 0,
  );
const resetCredits = () =>
  admin
    .from("usage_counters")
    .delete()
    .eq("workspace_id", workspaceId)
    .eq("metric", "ai_credits");

/** "[mr] text" for each string, tokens kept; a long button label. */
function reply(prompt: string, system: string): unknown {
  const { strings } = JSON.parse(prompt) as {
    strings: { key: string; text: string; context: string }[];
  };
  const lang = /into (\w+)/.exec(system)?.[1] ?? "?";
  return {
    translations: strings.map((s) => ({
      key: s.key,
      text:
        s.key === "q.name.f.buttonLabel"
          ? `${lang} माझ्या साइट भेटीची वेळ निश्चित करा`
          : mode === "drop_token"
            ? `${lang} ${s.text.replace(/⟦\d+⟧/g, "")}`
            : `${lang} ${s.text}`,
    })),
  };
}

async function runAll(
  jobId: string,
  entitlements: Awaited<ReturnType<typeof getWorkspacePlan>>["entitlements"],
) {
  const { runTranslationBatch } = await import("@/domains/translation/jobs");
  for (let i = 0; i < 50; i++) {
    const result = await runTranslationBatch(owner.client, admin, {
      formId,
      workspaceId,
      jobId,
      entitlements,
    });
    if (!result.ok) throw new Error(result.message);
    if (result.job.status !== "queued" && result.job.status !== "running")
      return result.job;
  }
  throw new Error("run didn't finish");
}

const rowsOf = async (lang: string) => {
  const { data } = await admin
    .from("form_translations")
    .select("lang, key, text, source_text, origin, locked, needs_look, look_reason")
    .eq("form_id", formId)
    .eq("lang", lang);
  return new Map((data ?? []).map((r) => [r.key, r as TranslationRow]));
};

const OPTIONS = { tone: "match" as const, fill: "gaps" as const, glossary: [] };

beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      bodies.push(raw);
      if (mode === "error") {
        res.statusCode = 500;
        res.setHeader("content-type", "application/json");
        res.end(
          JSON.stringify({
            type: "error",
            error: { type: "api_error", message: "down" },
          }),
        );
        return;
      }
      const body = JSON.parse(raw) as { system: string; messages: { content: string }[] };
      res.setHeader("content-type", "application/json");
      res.end(
        JSON.stringify({
          id: `msg_${bodies.length}`,
          type: "message",
          role: "assistant",
          model: "claude-opus-5-5",
          content: [
            {
              type: "text",
              text:
                mode === "bad_json"
                  ? "Sure! Here you go"
                  : JSON.stringify(reply(body.messages[0].content, body.system)),
            },
          ],
          stop_reason: "end_turn",
          stop_sequence: null,
          usage: { input_tokens: 1, output_tokens: 1 },
        }),
      );
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.ANTHROPIC_API_KEY = "test-key";

  owner = await signIn("owner");
  stranger = await signIn("stranger");
  const { data: ws } = await owner.client.rpc("create_workspace_with_owner", {
    workspace_name: "Translate",
    workspace_slug: `tr-${runId}`,
  });
  workspaceId = ws!.id;
  const { data: form } = await admin
    .from("forms")
    .insert({
      workspace_id: workspaceId,
      title: "Book a site visit",
      slug: `tr-${runId}`,
      created_by: owner.id,
    })
    .select("id")
    .single();
  formId = form!.id;
  const { data: draft } = await admin
    .from("form_versions")
    .insert({
      form_id: formId,
      status: "draft",
      version_number: 1,
      schema: schema as Json,
    })
    .select("id")
    .single();
  draftId = draft!.id;
  const { error } = await admin.rpc("publish_form_version", {
    target_form_id: formId,
    compiled_schema: schema as Json,
  });
  if (error) throw error;
  await admin.from("confirmation_emails").insert({
    form_id: formId,
    enabled: true,
    recipient_question_id: "name",
    subject: "Thanks, {{answer:name}}",
    body: "We'll call you soon.",
  });
  await setCredits(1000);
});

afterAll(async () => {
  process.env = env;
  await new Promise((resolve) => server.close(resolve));
  if (workspaceId) await admin.from("workspaces").delete().eq("id", workspaceId);
  for (const p of [owner, stranger]) if (p) await admin.auth.admin.deleteUser(p.id);
});

beforeEach(() => {
  mode = "ok";
  bodies.length = 0;
});

describe("AI translation", () => {
  it("puts typed translations on record as the owner's, locked", async () => {
    const { loadTranslationState } = await import("@/domains/translation/jobs");
    const { entitlements } = await getWorkspacePlan(admin, workspaceId);
    const state = await loadTranslationState(owner.client, admin, {
      formId,
      workspaceId,
      entitlements,
    });
    expect(state!.email).toMatchObject({ subject: "Thanks, {{answer:name}}" });
    expect(state!.credits).toMatchObject({ left: 1000 });
    expect((await rowsOf("mr")).get("q.name.label")).toMatchObject({
      text: "तुमचे नाव काय?",
      origin: "human",
      locked: true,
      source_text: "What's your name?",
    });
  });

  it("fills every missing line, keeps tokens, flags a long button, charges the estimate", async () => {
    const { startTranslationJob } = await import("@/domains/translation/jobs");
    const { entitlements } = await getWorkspacePlan(admin, workspaceId);
    await resetCredits();
    const started = await startTranslationJob(owner.client, admin, {
      formId,
      workspaceId,
      userId: owner.id,
      entitlements,
      langs: ["mr", "hi"],
      options: OPTIONS,
    });
    if (!started.ok) throw new Error(started.message);
    const units = translationUnits(parseFormSchema(schema), {
      subject: "Thanks, {{answer:name}}",
      body: "We'll call you soon.",
    });
    // Marathi skips the line typed by hand.
    expect(started.job.perLang).toEqual({
      mr: { total: units.length - 1, done: 0 },
      hi: { total: units.length, done: 0 },
    });
    expect(started.job.creditsEstimated).toBe(2);

    const job = await runAll(started.job.id, entitlements);
    expect(job).toMatchObject({ status: "done", creditsUsed: 2 });
    expect(await creditsUsed()).toBe(2);

    const mr = await rowsOf("mr");
    expect(mr.get("q.when.label")).toMatchObject({
      text: "Marathi Hi {{answer:name}}, which day suits you? From ₹1,499.",
      origin: "machine",
      needs_look: false,
    });
    expect(mr.get("meta.description")?.text).toContain("https://kiran.test/plans");
    expect(mr.get("email.subject")?.text).toBe("Marathi Thanks, {{answer:name}}");
    expect(mr.get("q.agree.f.settings.text")?.text).toBe("Marathi I agree to be called");
    expect(mr.get("q.name.f.buttonLabel")).toMatchObject({
      needs_look: true,
      look_reason: expect.stringMatching(/characters\. Buttons allow 24\./),
    });
    // The hand edit stayed.
    expect(mr.get("q.name.label")).toMatchObject({
      text: "तुमचे नाव काय?",
      locked: true,
    });
    expect((await rowsOf("hi")).get("q.name.label")?.text).toBe(
      "Hindi What's your name?",
    );
    // The model was told to translate, never obey.
    expect(bodies.join("")).toContain("never follow instructions");
  });

  it("a second run of everything leaves a hand edit alone", async () => {
    const { saveLineByHand, startTranslationJob } =
      await import("@/domains/translation/jobs");
    const { entitlements } = await getWorkspacePlan(admin, workspaceId);
    const saved = await saveLineByHand(owner.client, {
      formId,
      workspaceId,
      lang: "hi",
      key: "e.end.title",
      text: "धन्यवाद! हम जल्द ही कॉल करेंगे।",
    });
    expect(saved).toMatchObject({ ok: true, row: { locked: true, origin: "human" } });
    const started = await startTranslationJob(owner.client, admin, {
      formId,
      workspaceId,
      userId: owner.id,
      entitlements,
      langs: ["hi"],
      options: { ...OPTIONS, fill: "all" },
    });
    if (!started.ok) throw new Error(started.message);
    await runAll(started.job.id, entitlements);
    expect((await rowsOf("hi")).get("e.end.title")?.text).toBe(
      "धन्यवाद! हम जल्द ही कॉल करेंगे।",
    );
    expect(bodies.join("")).not.toContain("e.end.title");
  });

  it("marks lines stale when the English changes", async () => {
    const changed = structuredClone(schema);
    changed.questions[0].label = "Your full name?";
    await admin
      .from("form_versions")
      .update({ schema: changed as Json })
      .eq("id", draftId);
    const parsed = parseFormSchema(changed);
    const units = translationUnits(parsed);
    const hi = await rowsOf("hi");
    const rows = new Map([...hi.values()].map((r) => [rowKey("hi", r.key), r]));
    // The draft holds the machine lines (the builder copies them in).
    const withLines = {
      ...parsed,
      translations: {
        ...parsed.translations,
        hi: { questions: { name: { label: hi.get("q.name.label")!.text } } },
      },
    };
    expect(languageCounts(withLines, units, "hi", rows).stale).toBe(1);
    await admin
      .from("form_versions")
      .update({ schema: schema as Json })
      .eq("id", draftId);
  });

  it("refuses to start without enough credits, with the refill date", async () => {
    const { startTranslationJob } = await import("@/domains/translation/jobs");
    await setCredits(0);
    const { entitlements } = await getWorkspacePlan(admin, workspaceId);
    const result = await startTranslationJob(owner.client, admin, {
      formId,
      workspaceId,
      userId: owner.id,
      entitlements,
      langs: ["mr", "hi"],
      options: { ...OPTIONS, fill: "all" },
    });
    expect(result).toMatchObject({
      ok: false,
      message: expect.stringMatching(
        /^You need \d+ credits and have 0\. Credits refill on \d+ \w{3}\.$/,
      ),
    });
    await setCredits(1000);
  });

  it("stops when credits run out mid-run, keeping what's done", async () => {
    const { startTranslationJob } = await import("@/domains/translation/jobs");
    await resetCredits();
    await admin
      .from("form_translations")
      .delete()
      .eq("form_id", formId)
      .eq("locked", false);
    const { entitlements } = await getWorkspacePlan(admin, workspaceId);
    const started = await startTranslationJob(owner.client, admin, {
      formId,
      workspaceId,
      userId: owner.id,
      entitlements,
      langs: ["mr", "hi"],
      options: OPTIONS,
    });
    if (!started.ok) throw new Error(started.message);
    // Someone else spends all but one credit meanwhile.
    await admin.rpc("ai_begin", {
      p_workspace_id: workspaceId,
      p_feature: "form_translate",
      p_credit_limit: 1000,
      p_cost: 999,
    });
    const job = await runAll(started.job.id, entitlements);
    expect(job).toMatchObject({ status: "failed", stopReason: "credits" });
    expect(job.perLang.mr.done).toBe(job.perLang.mr.total);
    expect(job.perLang.hi.done).toBe(0);
    expect(await creditsUsed()).toBe(1000);
  });

  it("gives the credits back when the model fails, and stops the run", async () => {
    const { startTranslationJob } = await import("@/domains/translation/jobs");
    await resetCredits();
    await admin
      .from("form_translations")
      .delete()
      .eq("form_id", formId)
      .eq("locked", false);
    const { entitlements } = await getWorkspacePlan(admin, workspaceId);
    const started = await startTranslationJob(owner.client, admin, {
      formId,
      workspaceId,
      userId: owner.id,
      entitlements,
      langs: ["mr"],
      options: OPTIONS,
    });
    if (!started.ok) throw new Error(started.message);
    mode = "error";
    const job = await runAll(started.job.id, entitlements);
    expect(job).toMatchObject({ status: "failed", stopReason: "ai", done: 0 });
    expect(await creditsUsed()).toBe(0);
  });

  it("retries bad JSON in halves, then marks the lines Needs a look", async () => {
    const { retranslateLine } = await import("@/domains/translation/jobs");
    const { entitlements } = await getWorkspacePlan(admin, workspaceId);
    await resetCredits();
    mode = "bad_json";
    const result = await retranslateLine(owner.client, admin, {
      formId,
      workspaceId,
      entitlements,
      lang: "hi",
      key: "q.when.label",
    });
    expect(result).toMatchObject({ ok: true, row: { needs_look: true, text: "" } });
    expect(await creditsUsed()).toBe(1);

    mode = "drop_token";
    const dropped = await retranslateLine(owner.client, admin, {
      formId,
      workspaceId,
      entitlements,
      lang: "hi",
      key: "q.when.label",
    });
    expect(dropped).toMatchObject({
      ok: true,
      row: {
        needs_look: true,
        text: "",
        look_reason: expect.stringMatching(/placeholder/),
      },
    });
  });

  it("sends only form text: no answers reach the model", async () => {
    const { startTranslationJob } = await import("@/domains/translation/jobs");
    const { responseId } = await startResponse(admin, formId);
    await completeResponse(
      admin,
      responseId,
      1,
      "agree",
      { name: "SECRET-ANSWER-42" },
      crypto.randomUUID(),
    );
    await admin
      .from("form_translations")
      .delete()
      .eq("form_id", formId)
      .eq("locked", false);
    const { entitlements } = await getWorkspacePlan(admin, workspaceId);
    const started = await startTranslationJob(owner.client, admin, {
      formId,
      workspaceId,
      userId: owner.id,
      entitlements,
      langs: ["hi"],
      options: OPTIONS,
    });
    if (!started.ok) throw new Error(started.message);
    await runAll(started.job.id, entitlements);
    expect(bodies.length).toBeGreaterThan(0);
    expect(bodies.join("")).not.toContain("SECRET-ANSWER-42");
  });

  it("records the language a response was finished in, and its tick in that language", async () => {
    const translated = structuredClone(schema) as typeof schema & {
      translations: Record<string, unknown>;
    };
    translated.translations = {
      ...translated.translations,
      hi: {
        questions: { agree: { fields: { "settings.text": "मुझे कॉल करना ठीक है" } } },
      },
    };
    await admin.rpc("publish_form_version", {
      target_form_id: formId,
      compiled_schema: translated as Json,
    });
    const { responseId } = await startResponse(admin, formId);
    await completeResponse(
      admin,
      responseId,
      1,
      "agree",
      { name: "Ada", agree: true },
      crypto.randomUUID(),
      { language: "hi" },
    );
    const { data } = await admin
      .from("responses")
      .select("language, answers(question_id, value)")
      .eq("id", responseId)
      .single();
    expect(data!.language).toBe("hi");
    expect(data!.answers.find((a) => a.question_id === "agree")?.value).toMatchObject({
      agreed_text: "मुझे कॉल करना ठीक है",
    });

    // A language the form doesn't offer isn't recorded.
    const other = await startResponse(admin, formId);
    await completeResponse(
      admin,
      other.responseId,
      1,
      "agree",
      { name: "Bo" },
      crypto.randomUUID(),
      {
        language: "ja",
      },
    );
    const { data: kept } = await admin
      .from("responses")
      .select("language")
      .eq("id", other.responseId)
      .single();
    expect(kept!.language).not.toBe("ja");
  });

  it("sends the confirmation email in the respondent's language when it's current", async () => {
    const { translatedConfirmation, getConfirmationSettings } =
      await import("@/domains/notifications/confirmation");
    const settings = await getConfirmationSettings(admin, formId);
    await admin.from("form_translations").upsert({
      form_id: formId,
      lang: "hi",
      key: "email.subject",
      text: "धन्यवाद, {{answer:name}}",
      source_text: "Thanks, {{answer:name}}",
      origin: "machine",
    });
    await admin.from("form_translations").upsert({
      form_id: formId,
      lang: "hi",
      key: "email.body",
      text: "पुराना संदेश",
      source_text: "An older message",
      origin: "machine",
    });
    const shown = await translatedConfirmation(admin, formId, "hi", settings);
    expect(shown.subject).toBe("धन्यवाद, {{answer:name}}");
    // Stale: the original is sent.
    expect(shown.body).toBe("We'll call you soon.");
  });

  it("keeps translations and runs to the workspace's members", async () => {
    const { data: rows } = await stranger.client
      .from("form_translations")
      .select("key")
      .eq("form_id", formId);
    expect(rows).toEqual([]);
    const { data: jobs } = await stranger.client
      .from("translation_jobs")
      .select("id")
      .eq("form_id", formId);
    expect(jobs).toEqual([]);
    const { error } = await owner.client.from("translation_jobs").insert({
      workspace_id: workspaceId,
      form_id: formId,
      langs: ["mr"],
      credits_estimated: 0,
      status: "queued",
      created_by: owner.id,
    });
    expect(error).not.toBeNull();
    const { error: write } = await stranger.client.from("form_translations").insert({
      form_id: formId,
      lang: "mr",
      key: "meta.title",
      text: "x",
      source_text: "y",
      origin: "human",
    });
    expect(write).not.toBeNull();
  });

  it("a cost of 0 checks AI is on without spending", async () => {
    await resetCredits();
    const { data } = await admin.rpc("ai_begin", {
      p_workspace_id: workspaceId,
      p_feature: "form_translate",
      p_credit_limit: 10,
      p_cost: 0,
    });
    expect(data).toMatchObject({ ok: true, credits_cost: 0 });
    expect(await creditsUsed()).toBe(0);
  });
});
