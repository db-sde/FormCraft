import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  canUndo,
  checkPublicLink,
  importAllowance,
  publicUrlAllowed,
  retryAfterMs,
  reviewCsv,
  reviewTotals,
  dailyLimitMessage,
} from "@/domains/importers/rules";
import {
  EXTRAS_FIELD,
  mapResponse,
  toAnswerValue,
  validInstant,
} from "@/domains/importers/answers";
import { createHttp, ImportStop, ImportYield, type Http } from "@/domains/importers/http";
import {
  loadTypeformDefinition,
  readTypeformResponse,
} from "@/domains/importers/adapters/typeform";
import {
  jotformAdapter,
  parseJotform,
  readJotformSubmission,
} from "@/domains/importers/adapters/jotform";
import { zonelessSince } from "@/domains/importers/adapters/types";
import { wufooAdapter } from "@/domains/importers/adapters/wufoo";
import { formstackAdapter } from "@/domains/importers/adapters/formstack";
import {
  parseSurveyMonkey,
  readSurveyMonkeyResponse,
  SURVEYMONKEY_LOGIC_NOTE,
} from "@/domains/importers/adapters/surveymonkey";
import { parseTally, readTallySubmission } from "@/domains/importers/adapters/tally";
import {
  parseWufoo,
  readWufooEntry,
  WUFOO_LOGIC_NOTE,
} from "@/domains/importers/adapters/wufoo";
import {
  FORMSTACK_ENCRYPTED,
  parseFormstack,
  readFormstackSubmission,
} from "@/domains/importers/adapters/formstack";
import {
  microsoftFormDataUrl,
  parseMicrosoftForm,
} from "@/domains/importers/adapters/microsoft";
import { fetchPublicPage, loadPublicForm } from "@/domains/importers/public";
import { planForm } from "@/domains/importers/plan";
import { TOOLS, IMPORT_TOOLS } from "@/domains/importers/tools";
import type { QuestionV1 } from "@/domains/forms/schema/v1";

/**
 * Importers for more tools (P3 spec 60): the pure rules, each tool's
 * parser pinned by small saved payloads, the API client's retry and
 * stop rules, and the public-link fetcher's host rules.
 */

const fixture = (name: string) =>
  readFileSync(path.join(__dirname, "../fixtures/import", name), "utf8");

const ENT = (responses: boolean, sync: boolean) => ({
  import_responses: responses,
  import_sync: sync,
  import_responses_per_import: responses ? 10_000 : 0,
});

describe("rules", () => {
  it("has the eight tools, two of them by public link", () => {
    expect(IMPORT_TOOLS).toHaveLength(8);
    expect(IMPORT_TOOLS.filter((t) => TOOLS[t].access === "link")).toEqual([
      "google_forms",
      "microsoft_forms",
    ]);
  });

  it("gates past responses (Starter) and sync (Pro) to API tools", () => {
    expect(importAllowance(ENT(false, false), "typeform")).toMatchObject({
      responses: false,
      sync: false,
    });
    expect(importAllowance(ENT(true, false), "jotform")).toMatchObject({
      responses: true,
      sync: false,
    });
    expect(importAllowance(ENT(true, true), "google_forms")).toMatchObject({
      responses: false,
      sync: false,
    });
  });

  it("reads Retry-After as seconds or a date, else 30 seconds", () => {
    expect(retryAfterMs("2")).toBe(2000);
    expect(retryAfterMs(null)).toBe(30_000);
    expect(retryAfterMs("soon")).toBe(30_000);
    const now = Date.parse("2026-12-18T10:00:00Z");
    expect(retryAfterMs("Fri, 18 Dec 2026 10:00:05 GMT", now)).toBe(5000);
  });

  it("says when a daily limit stops an import", () => {
    expect(dailyLimitMessage("jotform")).toBe(
      "Jotform's daily API limit was reached. Paste your key again tomorrow to continue.",
    );
  });

  it("refuses public links to any other host", () => {
    for (const bad of [
      "https://example.com/forms/d/e/abc/viewform",
      "https://docs.google.com.evil.com/forms/d/e/abc/viewform",
      "https://forms.office.com.evil.com/r/abc",
      "ftp://docs.google.com/forms/d/e/abc",
      "https://user:pw@docs.google.com/forms/d/e/abc/viewform",
      "https://127.0.0.1/forms/d/e/abc",
    ]) {
      const result = checkPublicLink(
        bad.includes("office") ? "microsoft_forms" : "google_forms",
        bad,
      );
      expect(result, bad).toHaveProperty("error");
    }
    expect(
      checkPublicLink("microsoft_forms", "https://docs.google.com/forms/d/e/x/viewform"),
    ).toHaveProperty("error");
    expect(checkPublicLink("google_forms", "forms.gle/a8KxT2pQ")).toHaveProperty("url");
    expect(
      checkPublicLink("microsoft_forms", "http://forms.office.com/r/AbC123"),
    ).toMatchObject({
      url: expect.objectContaining({ protocol: "https:" }),
    });
  });

  it("lets forms.gle redirect only to docs.google.com", () => {
    expect(
      publicUrlAllowed("google_forms", new URL("https://docs.google.com/x"), "forms.gle"),
    ).toBe(true);
    expect(
      publicUrlAllowed("google_forms", new URL("https://forms.gle/x"), "forms.gle"),
    ).toBe(false);
    expect(
      publicUrlAllowed("google_forms", new URL("https://evil.com/x"), "forms.gle"),
    ).toBe(false);
  });

  it("writes the review CSV with formulas neutralised", () => {
    const csv = reviewCsv([
      {
        kind: "question",
        source_ref: "q1",
        result: "skipped",
        label: '=HYPERLINK("x")',
        note: 'Payments, "no"',
        question_id: null,
      },
      {
        kind: "setting",
        source_ref: "hidden_fields",
        result: "imported",
        label: "utm_source",
        note: null,
        question_id: null,
      },
    ]);
    expect(csv.split("\r\n")[0]).toBe("Result,Kind,Item,Reason");
    expect(csv).toContain(
      `Not imported,Question,"'=HYPERLINK(""x"")","Payments, ""no"""`,
    );
    expect(csv).toContain("Imported,Hidden field,utm_source,");
  });

  it("totals and the 7-day undo window", () => {
    const t = reviewTotals({
      questions: { imported: 10, changed: 1, skipped: 1 },
      logic: { imported: 3, skipped: 1 },
      responses: 1248,
    });
    expect(t.questions.big).toBe("11 of 12");
    expect(t.logic.big).toBe("3 of 4");
    expect(t.responses).toBe("1,248");
    const created = "2026-12-10T00:00:00Z";
    expect(canUndo(created, "done", Date.parse("2026-12-16T23:00:00Z"))).toBe(true);
    expect(canUndo(created, "done", Date.parse("2026-12-17T01:00:00Z"))).toBe(false);
    expect(canUndo(created, "undone", Date.parse("2026-12-11T00:00:00Z"))).toBe(false);
  });
});

const q = (over: { id?: string; label?: string; type: string; settings?: unknown }) =>
  ({ id: "q", order: 1, label: "Q", required: false, ...over }) as unknown as QuestionV1;

describe("answers", () => {
  it("maps choices by label, others when allowed, grids and parts", () => {
    const single = q({
      type: "single_select",
      settings: {
        options: [
          { id: "o1", label: "Red" },
          { id: "o2", label: "Blue" },
        ],
        allowOther: true,
      },
    });
    expect(toAnswerValue(single, { kind: "choices", labels: ["blue"] })).toBe("o2");
    expect(toAnswerValue(single, { kind: "choices", labels: [], other: "Green" })).toBe(
      "other:Green",
    );
    const multi = q({
      type: "multi_select",
      settings: {
        options: [
          { id: "o1", label: "A" },
          { id: "o2", label: "B" },
        ],
      },
    });
    expect(toAnswerValue(multi, { kind: "choices", labels: ["A", "B"] })).toEqual([
      "o1",
      "o2",
    ]);
    expect(toAnswerValue(multi, { kind: "choices", labels: ["A", "Z"] })).toBeNull();
    const grid = q({
      type: "matrix",
      settings: {
        rows: [{ id: "r1", label: "Speed" }],
        columns: [
          { id: "c1", label: "Good" },
          { id: "c2", label: "Bad" },
        ],
      },
    });
    expect(toAnswerValue(grid, { kind: "grid", rows: { Speed: ["Bad"] } })).toEqual({
      r1: "c2",
    });
    const address = q({ type: "address", settings: {} });
    expect(
      toAnswerValue(address, {
        kind: "parts",
        parts: {
          "Street Address": "1 MG Road",
          City: "Pune",
          "Postal / Zip Code": "411001",
        },
      }),
    ).toEqual({ line1: "1 MG Road", city: "Pune", postalCode: "411001" });
    expect(
      toAnswerValue(q({ type: "date" }), { kind: "text", text: "2026-03-04 10:00:00" }),
    ).toBe("2026-03-04");
    expect(toAnswerValue(q({ type: "number" }), { kind: "text", text: "1,200" })).toBe(
      1200,
    );
    expect(
      toAnswerValue(q({ type: "file_upload" }), {
        kind: "files",
        urls: ["https://x/y.pdf"],
      }),
    ).toBeNull();
  });

  it("puts what doesn't map, and file links, into Imported extras", () => {
    const schema = {
      questions: [
        q({ id: "a", type: "short_text", label: "Name" }),
        q({ id: "f", type: "file_upload", label: "CV" }),
      ],
      endings: [{ id: "ending_1", title: "Thanks", isDefault: true }],
    } as never;
    const { row, files, extras } = mapResponse(
      schema,
      { src_a: "a", src_f: "f" },
      { utm_source: "utm_source" },
      {
        id: "r1",
        submittedAt: "2026-01-02T03:04:05Z",
        answers: [
          { ref: "src_a", value: { kind: "text", text: "Asha" } },
          {
            ref: "src_f",
            value: { kind: "files", urls: ["https://files.example/cv.pdf"] },
          },
          { ref: "gone", label: "Payment", value: { kind: "text", text: "₹500" } },
        ],
        hidden: { utm_source: "news", other: "x" },
      },
    );
    expect(row.answers).toEqual({ a: "Asha" });
    expect(row.hidden.utm_source).toBe("news");
    expect(row.hidden[EXTRAS_FIELD]).toBe(
      "CV: https://files.example/cv.pdf\nPayment: ₹500",
    );
    expect(row.submitted_at).toBe("2026-01-02T03:04:05.000Z");
    expect(files).toBe(1);
    expect(extras).toBe(1);
  });

  it("reads zone-less times as UTC and never in the future", () => {
    expect(validInstant("2026-01-02 10:00:00")).toBe("2026-01-02T10:00:00.000Z");
    expect(validInstant("not a date")).toBeNull();
    expect(Date.parse(validInstant("2999-01-01T00:00:00Z")!)).toBeLessThanOrEqual(
      Date.now(),
    );
  });
});

describe("API client", () => {
  const ok = (body: unknown, headers: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), { status: 200, headers });

  it("waits as Retry-After says on a 429 and tries again", async () => {
    const waits: number[] = [];
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        new Response("{}", { status: 429, headers: { "retry-after": "3" } }),
      )
      .mockResolvedValueOnce(ok({ items: [] }));
    const http = createHttp(
      "typeform",
      { token: "tfp_secret" },
      {
        fetcher,
        sleep: async (ms) => void waits.push(ms),
      },
    );
    await expect(http.get("/forms")).resolves.toEqual({ items: [] });
    expect(waits).toEqual([3000]);
    // The token is a header, never part of the address.
    for (const [url, init] of fetcher.mock.calls) {
      expect(String(url)).not.toContain("tfp_secret");
      expect((init as RequestInit).headers).toMatchObject({
        Authorization: "Bearer tfp_secret",
      });
    }
  });

  it("stops at Jotform's daily limit and on a refused key", async () => {
    const limited = createHttp(
      "jotform",
      { token: "k" },
      {
        fetcher: async () => new Response('{"responseCode":429}', { status: 429 }),
        sleep: async () => {},
      },
    );
    await expect(limited.get("/user/forms")).rejects.toMatchObject({
      reason: "daily_limit",
      message: dailyLimitMessage("jotform"),
    });
    const refused = createHttp(
      "surveymonkey",
      { token: "k" },
      {
        fetcher: async () => new Response("{}", { status: 401 }),
      },
    );
    await expect(refused.get("/surveys")).rejects.toBeInstanceOf(ImportStop);
  });

  it("gives up after 5 retries", async () => {
    let calls = 0;
    const http = createHttp(
      "tally",
      { token: "k" },
      {
        fetcher: async () => {
          calls += 1;
          return new Response("{}", { status: 429, headers: { "retry-after": "1" } });
        },
        sleep: async () => {},
      },
    );
    await expect(http.get("/forms")).rejects.toMatchObject({ reason: "daily_limit" });
    expect(calls).toBe(6);
  });

  it("doesn't sleep past the step's deadline: it yields until the wait is over", async () => {
    const sleep = vi.fn(async () => {});
    const http = createHttp(
      "surveymonkey",
      { token: "k" },
      {
        fetcher: async () =>
          new Response("{}", { status: 429, headers: { "retry-after": "60" } }),
        sleep,
        deadline: Date.now() + 10_000,
      },
    );
    const before = Date.now();
    const error = await http.get("/surveys").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ImportYield);
    expect((error as ImportYield).until).toBeGreaterThanOrEqual(before + 60_000);
    expect(sleep).not.toHaveBeenCalled();
  });

  it("uses the region's and subdomain's API address", async () => {
    const urls: string[] = [];
    const fetcher = async (url: string) => {
      urls.push(url);
      return ok({});
    };
    await createHttp("jotform", { token: "k", region: "eu" }, { fetcher }).get(
      "/user/forms",
    );
    await createHttp("wufoo", { token: "k", subdomain: "acme" }, { fetcher }).get(
      "/forms.json",
    );
    expect(urls).toEqual([
      "https://eu-api.jotform.com/user/forms",
      "https://acme.wufoo.com/api/v3/forms.json",
    ]);
    expect(() => createHttp("wufoo", { token: "k", subdomain: "evil.com/x" })).toThrow(
      ImportStop,
    );
  });
});

describe("Typeform", () => {
  const definition = JSON.parse(fixture("typeform.json")) as Record<string, unknown>;

  it("reads the definition, hidden fields and nested answers", () => {
    const loaded = loadTypeformDefinition({ ...definition, hidden: ["utm_source"] });
    expect(loaded.form.hiddenFields).toEqual(["utm_source"]);
    expect(
      loaded.form.notes.some((n) => n.startsWith("Responses already collected")),
    ).toBe(false);
    const response = readTypeformResponse(
      {
        token: "t1",
        response_id: "t1",
        submitted_at: "2026-02-01T10:00:00Z",
        landed_at: "2026-02-01T09:58:00Z",
        hidden: { utm_source: "ads" },
        answers: [
          { field: { ref: "a" }, type: "text", text: "Hi" },
          {
            field: { ref: "b" },
            type: "choices",
            choices: { labels: ["X", "Y"], other: "Z" },
          },
          {
            field: { ref: "c" },
            type: "file_url",
            file_url: "https://api.typeform.com/x",
          },
        ],
      },
      {},
    );
    expect(response).toMatchObject({
      id: "t1",
      submittedAt: "2026-02-01T10:00:00Z",
      hidden: { utm_source: "ads" },
    });
    expect(response.answers[1].value).toEqual({
      kind: "choices",
      labels: ["X", "Y"],
      other: "Z",
    });
    expect(response.answers[2].value).toEqual({
      kind: "files",
      urls: ["https://api.typeform.com/x"],
    });
  });
});

describe("Jotform", () => {
  const questions = {
    "1": { qid: "1", type: "control_head", text: "Event sign-up", order: "1" },
    "2": {
      qid: "2",
      type: "control_fullname",
      text: "Name",
      order: "2",
      required: "Yes",
    },
    "3": {
      qid: "3",
      type: "control_radio",
      text: "Ticket",
      order: "3",
      options: "Standard|VIP",
      allowOther: "Yes",
    },
    "4": { qid: "4", type: "control_pagebreak", text: "", order: "4" },
    "5": {
      qid: "5",
      type: "control_matrix",
      text: "Rate",
      order: "5",
      mrows: "Food|Venue",
      mcolumns: "Good|Bad",
      inputType: "Radio Button",
    },
    "6": { qid: "6", type: "control_signature", text: "Sign here", order: "6" },
    "7": { qid: "7", type: "control_button", text: "Submit", order: "7" },
  };

  it("maps field types, pages and lists conditions as not imported", () => {
    const loaded = parseJotform("Event", questions, {
      conditions: [{ type: "field" }, { type: "calculation" }],
    });
    const types = loaded.form.items.map((i) => ("unknown" in i ? "unknown" : i.type));
    expect(types).toEqual([
      "statement",
      "short_text",
      "single_select",
      "page_break",
      "matrix",
      "unknown",
    ]);
    expect(loaded.items.filter((i) => i.kind === "logic")).toHaveLength(2);
    expect(loaded.items[1].note).toBe("Calculations aren't imported.");
  });

  it("reads a submission", () => {
    const r = readJotformSubmission({
      id: "555",
      created_at: "2026-03-01 12:00:00",
      answers: {
        "2": { type: "control_fullname", answer: { first: "Asha", last: "Rao" } },
        "3": { type: "control_radio", answer: "VIP" },
        "5": { type: "control_matrix", answer: { Food: "Good" } },
      },
    });
    expect(r.id).toBe("555");
    expect(r.answers.map((a) => a.value)).toEqual([
      { kind: "text", text: "Asha Rao" },
      { kind: "choices", labels: ["VIP"] },
      { kind: "grid", rows: { Food: ["Good"] } },
    ]);
  });
});

describe("SurveyMonkey", () => {
  const details = {
    title: "NPS survey",
    custom_variables: { ref: "Referral" },
    pages: [
      {
        id: "p1",
        questions: [
          {
            id: "q1",
            family: "single_choice",
            subtype: "vertical",
            headings: [{ heading: "Plan?" }],
            answers: {
              choices: [
                { id: "c1", text: "Free" },
                { id: "c2", text: "Paid" },
              ],
              other: { id: "o1", text: "Other" },
            },
          },
        ],
      },
      {
        id: "p2",
        title: "More",
        questions: [
          {
            id: "q2",
            family: "open_ended",
            subtype: "essay",
            headings: [{ heading: "Why?" }],
          },
          {
            id: "q3",
            family: "matrix",
            subtype: "ranking",
            headings: [{ heading: "Order" }],
          },
        ],
      },
    ],
  };

  it("lists skip logic once, makes pages and reads responses by choice id", () => {
    const loaded = parseSurveyMonkey(details);
    expect(loaded.items.filter((i) => i.note === SURVEYMONKEY_LOGIC_NOTE)).toHaveLength(
      1,
    );
    const types = loaded.form.items.map((i) => ("unknown" in i ? "unknown" : i.type));
    expect(types).toEqual(["single_select", "page_break", "long_text", "unknown"]);
    expect(loaded.form.hiddenFields).toEqual(["ref"]);
    const r = readSurveyMonkeyResponse(
      {
        id: "900",
        date_created: "2026-04-01T10:00:00+00:00",
        date_modified: "2026-04-01T10:05:00+00:00",
        custom_variables: { ref: "x" },
        pages: [
          { questions: [{ id: "q1", answers: [{ other_id: "o1", text: "Trial" }] }] },
          { questions: [{ id: "q2", answers: [{ text: "Because" }] }] },
        ],
      },
      loaded.lookup,
    );
    expect(r.answers[0].value).toEqual({ kind: "choices", labels: [], other: "Trial" });
    expect(r.submittedAt).toBe("2026-04-01T10:05:00+00:00");
  });
});

describe("Tally", () => {
  const def = {
    name: "Waitlist",
    blocks: [
      { uuid: "b0", type: "FORM_TITLE", groupUuid: "g0", payload: { title: "Waitlist" } },
      {
        uuid: "b1",
        type: "TITLE",
        groupUuid: "g1",
        payload: { safeHTMLSchema: [["Your email"]] },
      },
      { uuid: "b2", type: "INPUT_EMAIL", groupUuid: "g2", payload: { isRequired: true } },
      { uuid: "b3", type: "TITLE", groupUuid: "g3", payload: { title: "Role" } },
      {
        uuid: "o1",
        type: "MULTIPLE_CHOICE_OPTION",
        groupUuid: "g4",
        payload: { text: "Founder" },
      },
      {
        uuid: "o2",
        type: "MULTIPLE_CHOICE_OPTION",
        groupUuid: "g4",
        payload: { text: "Engineer" },
      },
      { uuid: "b5", type: "PAGE_BREAK", groupUuid: "g5", payload: {} },
      {
        uuid: "b6",
        type: "HIDDEN_FIELDS",
        groupUuid: "g6",
        payload: { hiddenFields: [{ uuid: "h1", name: "source" }] },
      },
      { uuid: "b7", type: "CONDITIONAL_LOGIC", groupUuid: "g7", payload: {} },
      { uuid: "b8", type: "THANK_YOU_PAGE", groupUuid: "g8", payload: {} },
      {
        uuid: "b9",
        type: "HEADING_1",
        groupUuid: "g9",
        payload: { title: "You're in!" },
      },
    ],
  };

  it("joins titles to inputs, options into one question, thank-you into an ending", () => {
    const loaded = parseTally(def);
    const items = loaded.form.items.filter((i) => !("unknown" in i));
    expect(items.map((i) => ("type" in i ? [i.type, i.label] : null))).toEqual([
      ["email", "Your email"],
      ["single_select", "Role"],
      ["page_break", "Next page"],
    ]);
    expect(loaded.form.endings).toEqual([
      { sourceId: "ending_1", title: "You're in!", description: undefined },
    ]);
    expect(loaded.form.hiddenFields).toEqual(["source"]);
    expect(loaded.items).toHaveLength(1);
    const r = readTallySubmission(
      {
        id: "s1",
        submittedAt: "2026-05-01T00:00:00Z",
        responses: [
          { questionId: "g4", answer: ["o2"] },
          { questionId: "h", answer: "ads" },
        ],
      },
      [{ id: "h", type: "HIDDEN_FIELDS", title: "source" }],
      loaded.lookup,
    );
    expect(r.answers[0]).toMatchObject({
      ref: "g4",
      value: { kind: "choices", labels: ["Engineer"] },
    });
    expect(r.hidden).toEqual({ source: "ads" });
  });
});

describe("Wufoo", () => {
  const fields = [
    { ID: "EntryId", Title: "Entry Id", Type: "text" },
    {
      ID: "Field1",
      Title: "Name",
      Type: "shortname",
      SubFields: [
        { ID: "Field1", Label: "First" },
        { ID: "Field2", Label: "Last" },
      ],
    },
    {
      ID: "Field3",
      Title: "Topics",
      Type: "checkbox",
      SubFields: [
        { ID: "Field3", Label: "AI" },
        { ID: "Field4", Label: "Web" },
      ],
    },
    { ID: "Field5", Title: "When", Type: "time", Page: 2 },
  ];

  it("lists rules once, joins sub-fields and reads entries", () => {
    const loaded = parseWufoo("Signup", fields);
    expect(loaded.items).toEqual([expect.objectContaining({ note: WUFOO_LOGIC_NOTE })]);
    const types = loaded.form.items.map((i) => ("unknown" in i ? "unknown" : i.type));
    expect(types).toEqual(["short_text", "multi_select", "page_break", "unknown"]);
    const r = readWufooEntry(
      {
        EntryId: "7",
        DateCreated: "2026-06-01 08:00:00",
        Field1: "Asha",
        Field2: "Rao",
        Field4: "Web",
      },
      loaded.lookup,
      new Set(),
    );
    expect(r.answers).toEqual([
      { ref: "Field1", value: { kind: "text", text: "Asha Rao" } },
      { ref: "Field3", value: { kind: "choices", labels: ["Web"] } },
    ]);
  });
});

describe("Formstack", () => {
  it("skips an encrypted form's responses and lists show/hide rules", () => {
    const loaded = parseFormstack({
      name: "Intake",
      encrypted: "1",
      fields: [
        { id: "11", label: "Email", type: "email", required: "1" },
        { id: "12", label: "Card", type: "creditcard" },
        {
          id: "13",
          label: "Details",
          type: "textarea",
          logic: { action: "show", conditional: "any", checks: [{ field: "11" }] },
        },
      ],
    });
    expect(loaded.encrypted).toBe(true);
    expect(loaded.items.map((i) => i.note)).toContain(FORMSTACK_ENCRYPTED);
    expect(loaded.items.filter((i) => i.kind === "logic")).toHaveLength(1);
    const r = readFormstackSubmission(
      {
        id: "s9",
        timestamp: "2026-07-01 09:00:00",
        data: [{ field: "11", value: "a@b.co" }],
      },
      loaded.lookup,
    );
    expect(r.answers).toEqual([
      { ref: "11", label: "", value: { kind: "text", text: "a@b.co" } },
    ]);
  });
});

describe("Microsoft Forms", () => {
  const formJson = {
    title: "Team offsite",
    questions: [
      {
        id: "r1",
        order: 1,
        type: "Question.Choice",
        title: "Which city?",
        required: true,
        questionInfo: JSON.stringify({
          ChoiceType: 1,
          Choices: [
            { Description: "Goa", BranchInfo: { TargetQuestionId: "r3" } },
            { Description: "Pune" },
          ],
        }),
      },
      {
        id: "r2",
        order: 2,
        type: "Question.Ranking",
        title: "Order these features",
        questionInfo: "{}",
      },
      {
        id: "r3",
        order: 3,
        type: "Question.TextField",
        title: "Anything else?",
        questionInfo: JSON.stringify({ Multiline: true }),
      },
    ],
  };

  it("lists a Ranking question as not imported and keeps branching", () => {
    const loaded = parseMicrosoftForm(formJson);
    const ranking = loaded.form.items.find((i) => "unknown" in i);
    expect(ranking).toMatchObject({ label: "Order these features" });
    expect(loaded.form.jumps).toEqual([
      {
        fromSourceId: "r1",
        optionLabel: "Goa",
        to: { kind: "question", sourceId: "r3" },
      },
    ]);
    const plan = planForm(loaded, "microsoft_forms", "https://forms.office.com/r/x", {
      responses: false,
    });
    expect(plan.items.find((i) => i.label === "Order these features")?.result).toBe(
      "skipped",
    );
    expect(plan.counts.logic?.imported).toBe(1);
  });

  it("finds the form data address in the page", () => {
    const html = `<script>window.OfficeFormServerInfo = {"prefetchFormUrl":"https:\\/\\/forms.office.com\\/handlers\\/ResponsePageStartup.ashx?id=abc\\u0026mobile=false"};</script>`;
    expect(
      microsoftFormDataUrl(
        html,
        "https://forms.office.com/Pages/ResponsePage.aspx?id=abc",
      ),
    ).toBe(
      "https://forms.office.com/handlers/ResponsePageStartup.ashx?id=abc&mobile=false",
    );
  });
});

describe("public links", () => {
  const page = (body: string, status = 200, headers: Record<string, string> = {}) =>
    new Response(body, { status, headers });

  it("imports a forms.gle Google Form with its sections as pages", async () => {
    const html = fixture("google-form.html");
    const seen: string[] = [];
    const result = await loadPublicForm(
      "google_forms",
      "https://forms.gle/a8KxT2pQ",
      async (url) => {
        seen.push(url);
        return url.startsWith("https://forms.gle")
          ? page("", 302, {
              location: "https://docs.google.com/forms/d/e/1FAIpQLSf/viewform",
            })
          : page(html);
      },
    );
    expect(seen).toHaveLength(2);
    const plan = planForm(result.loaded, "google_forms", result.url, {
      responses: false,
    });
    expect(plan.draft.questions.some((q) => q.type === "page_break")).toBe(true);
    expect(result.sourceId).toBe("1FAIpQLSf");
  });

  it("shows the sign-in message for a form that asks people to sign in", async () => {
    await expect(
      loadPublicForm(
        "google_forms",
        "https://docs.google.com/forms/d/e/abc/viewform",
        async () =>
          page("", 302, {
            location: "https://accounts.google.com/ServiceLogin?continue=x",
          }),
      ),
    ).rejects.toThrow("This form asks people to sign in, so we can't read it.");
  });

  it("never follows a redirect to another host", async () => {
    const fetcher = vi.fn(async () =>
      page("", 302, { location: "https://evil.example/steal" }),
    );
    await expect(
      fetchPublicPage(
        "microsoft_forms",
        new URL("https://forms.office.com/r/abc"),
        fetcher,
      ),
    ).rejects.toThrow("That link led somewhere we don't import from.");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("fails clearly when the page changed shape", async () => {
    await expect(
      loadPublicForm("microsoft_forms", "https://forms.office.com/r/abc", async () =>
        page("<html>nothing</html>"),
      ),
    ).rejects.toThrow(
      "We couldn't read this Microsoft Form. Microsoft may have changed its page.",
    );
  });
});

describe("sync's since time for zone-less APIs", () => {
  // 16:15 UTC; a response came at 16:00 UTC (11:00 in New York).
  const since = "2026-12-18T16:00:00.000Z";
  const asIn = (wall: string, offsetHours: number) =>
    Date.parse(`${wall.replace(" ", "T")}Z`) - offsetHours * 3_600_000;

  it("is early enough in any account time zone", () => {
    const wall = zonelessSince(since);
    expect(wall).toBe("2026-12-18 02:00:00");
    for (const offset of [-12, -5, 0, 5.5, 14]) {
      // The instant the tool reads it as is never after the response.
      expect(asIn(wall, offset)).toBeLessThanOrEqual(Date.parse(since));
    }
  });

  it("is what Jotform, Wufoo and Formstack are sent", async () => {
    const urls: string[] = [];
    const http: Http = {
      async get<T>(path: string, query: Record<string, string | number> = {}) {
        urls.push(`${path}?${new URLSearchParams(query as Record<string, string>)}`);
        return {} as T;
      },
    };
    await jotformAdapter.responses(http, "1", null, {}, since);
    await wufooAdapter.responses(http, "f", null, {}, since);
    await formstackAdapter.responses(http, "2", null, {}, since);
    const decoded = urls.map((u) => decodeURIComponent(u.replace(/\+/g, " ")));
    expect(decoded[0]).toContain('"created_at:gt":"2026-12-18 02:00:00"');
    expect(decoded[1]).toContain("Filter1=DateCreated Is_after 2026-12-18 02:00:00");
    expect(decoded[2]).toContain("min_time=2026-12-18 02:00:00");
  });
});
