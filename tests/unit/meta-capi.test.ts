import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  customerDetails,
  hashedUserData,
  matchCandidates,
  readQuestionMap,
  normaliseCity,
  normaliseEmail,
  normaliseName,
  normalisePhone,
  normalisePostcode,
} from "@/domains/meta/matching";
import { consentAsked, consentTextHash, isRegulated } from "@/domains/meta/consent";
import {
  MetaSubmitSignals,
  MetaTokenInput,
  defaultEvents,
  graphVersion,
  readEvents,
  submitEvent,
  tokenHint,
} from "@/domains/meta/config";
import { classifyMetaResult } from "@/domains/meta/capi";
import { metaStats, sentWith } from "@/domains/meta/panel";
import { pixelSnippets, trackFunction } from "@/app/f/[slug]/pixels";
import { EMBED_SDK_SOURCE } from "@/domains/forms/embed-sdk";

/** Formflow features, stage 3: the Meta Conversions API. */

const sha = (s: string) => createHash("sha256").update(s).digest("hex");

describe("normalising before hashing", () => {
  it("trims and lowercases emails, and drops what isn't one", () => {
    expect(normaliseEmail("  Priya.S@Example.COM ")).toBe("priya.s@example.com");
    expect(normaliseEmail("not an email")).toBe("");
  });

  it("gives phones digits only, with the country code", () => {
    expect(normalisePhone("+91 98123 45678", "91")).toBe("919812345678");
    expect(normalisePhone("098123-45678", "91")).toBe("919812345678");
    expect(normalisePhone("(98123) 45678", "91")).toBe("919812345678");
    expect(normalisePhone("+44 20 7946 0958", "91")).toBe("442079460958");
    expect(normalisePhone("919812345678", "91")).toBe("919812345678");
    expect(normalisePhone("12", "91")).toBe("");
  });

  it("keeps letters only in names and cities, any script", () => {
    expect(normaliseName(" Anne-Marie ")).toBe("annemarie");
    expect(normaliseName("José")).toBe("josé");
    expect(normaliseName("प्रिया")).toBe("प्रिया");
    expect(normaliseCity("New Delhi")).toBe("newdelhi");
    expect(normalisePostcode(" SW1A 1AA ")).toBe("sw1a1aa");
  });
});

const schema = {
  questions: [
    { id: "q_note", type: "long_text", order: 0, label: "Anything else?", settings: {} },
    { id: "q_contact", type: "contact_info", order: 1, label: "You", settings: {} },
    { id: "q_email", type: "email", order: 2, label: "Work email", settings: {} },
    { id: "q_addr", type: "address", order: 3, label: "Address", settings: {} },
  ],
} as unknown as Pick<FormSchemaV1, "questions">;

describe("customer details", () => {
  it("come from the questions the owner mapped (NF26-04)", () => {
    const two = {
      questions: [
        ...schema.questions,
        {
          id: "q_email2",
          type: "email",
          order: 4,
          label: "Personal email",
          settings: {},
        },
        { id: "q_full", type: "short_text", order: 5, label: "Full name", settings: {} },
        { id: "q_phone", type: "phone", order: 6, label: "Mobile", settings: {} },
      ],
    } as unknown as Pick<FormSchemaV1, "questions">;
    const answers = {
      q_contact: { name: "Priya Shah", email: "priya@example.com", phone: "98123 45678" },
      q_email: "work@example.com",
      q_email2: "home@example.com",
      q_full: "Asha Rao Iyer",
      q_phone: "99999 11111",
    };
    // Unmapped: the first that fit, as before.
    expect(customerDetails(two, answers)).toMatchObject({
      em: "priya@example.com",
      ph: "98123 45678",
      fn: "Priya",
      ln: "Shah",
    });
    expect(
      customerDetails(two, answers, { em: "q_email2", ph: "q_phone", name: "q_full" }),
    ).toMatchObject({
      em: "home@example.com",
      ph: "99999 11111",
      fn: "Asha",
      ln: "Iyer",
    });
    // A mapped question that's gone (or isn't one that fits) is ignored.
    expect(customerDetails(two, answers, { em: "q_note" }).em).toBe("priya@example.com");
    const candidates = matchCandidates(two);
    expect(candidates.em.map((c) => c.id)).toEqual(["q_contact", "q_email", "q_email2"]);
    expect(candidates.ph.map((c) => c.id)).toEqual(["q_contact", "q_phone"]);
    expect(candidates.name.map((c) => c.id)).toEqual(["q_contact", "q_full"]);
    expect(readQuestionMap({ em: "q_email2", ph: 3, name: "bad id!" })).toEqual({
      em: "q_email2",
    });
  });

  it("turn Purchase on by default only for a form that takes a payment (NF26-03)", () => {
    expect(defaultEvents(false)).toMatchObject({ Lead: true, Purchase: false });
    expect(defaultEvents(true)).toMatchObject({ Lead: true, Purchase: true });
  });

  it("come from the questions made for them, never free text", () => {
    const details = customerDetails(schema, {
      q_note: "mail me at someone@else.com, +91 99999 99999",
      q_contact: {
        name: "Priya Shah Mehta",
        email: "Priya@Example.com",
        phone: "98123 45678",
      },
      q_email: "second@example.com",
      q_addr: { city: "New Delhi", postalCode: "110 001" },
    });
    expect(details).toEqual({
      em: "Priya@Example.com",
      ph: "98123 45678",
      fn: "Priya",
      ln: "Mehta",
      ct: "New Delhi",
      zp: "110 001",
    });
  });

  it("are hashed, and only the ones the owner turned on", () => {
    const out = hashedUserData(
      { em: " Priya@Example.com", ph: "98123 45678", fn: "Priya", ct: "Pune" },
      { em: true, ph: true, fn: false, ln: false, ct: true, zp: true },
      "91",
    );
    expect(out).toEqual({
      em: [sha("priya@example.com")],
      ph: [sha("919812345678")],
      ct: [sha("pune")],
    });
    // Nothing raw anywhere.
    expect(JSON.stringify(out)).not.toMatch(/priya|9812/i);
  });
});

describe("consent", () => {
  it("knows the EU, EEA, UK and California", () => {
    expect(isRegulated({ country: "DE" })).toBe(true);
    expect(isRegulated({ country: "no" })).toBe(true);
    expect(isRegulated({ country: "GB" })).toBe(true);
    expect(isRegulated({ country: "US", region: "CA" })).toBe(true);
    expect(isRegulated({ country: "US", region: "TX" })).toBe(false);
    expect(isRegulated({ country: "IN" })).toBe(false);
    expect(isRegulated({ country: null })).toBe(false);
  });

  it("asks per the form's mode", () => {
    expect(consentAsked("ask_everyone", { country: "IN" })).toBe(true);
    expect(consentAsked("ask_regulated", { country: "IN" })).toBe(false);
    expect(consentAsked("ask_regulated", { country: "FR" })).toBe(true);
    expect(consentAsked("dont_ask", { country: "FR" })).toBe(false);
  });

  it("keeps the wording as a hash", () => {
    expect(consentTextHash(" I agree. ")).toBe(sha("I agree."));
    expect(consentTextHash("I agree.")).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("settings", () => {
  it("sends CompleteRegistration instead of Lead when it's on", () => {
    expect(submitEvent(readEvents({}))).toBe("Lead");
    expect(submitEvent(readEvents({ CompleteRegistration: true }))).toBe(
      "CompleteRegistration",
    );
    expect(submitEvent(readEvents({ Lead: false }))).toBeNull();
    // Odd stored values fall back to the defaults.
    expect(readEvents({ Lead: "yes", Purchase: false })).toEqual({
      Lead: true,
      Purchase: false,
      ViewContent: false,
      CompleteRegistration: false,
    });
  });

  it("masks the token and reads the version from the environment", () => {
    expect(tokenHint("EAAGabcdefghijklmnopqrstuvwxyzZk4")).toBe("EAAG…Zk4");
    expect(MetaTokenInput.safeParse("short").success).toBe(false);
    expect(MetaTokenInput.safeParse("EAAG has spaces in it, so no").success).toBe(false);
    const before = process.env.META_GRAPH_VERSION;
    process.env.META_GRAPH_VERSION = "v25.0";
    expect(graphVersion()).toBe("v25.0");
    process.env.META_GRAPH_VERSION = "latest";
    expect(graphVersion()).toBe("v24.0");
    process.env.META_GRAPH_VERSION = before;
  });

  it("drops browser ids that aren't Meta's shape", () => {
    expect(
      MetaSubmitSignals.parse({
        fbp: "fb.1.1765132440000.123456789",
        fbc: "fb.1.1765132440000.IwAR_abc-123",
        consent: true,
      }),
    ).toEqual({
      fbp: "fb.1.1765132440000.123456789",
      fbc: "fb.1.1765132440000.IwAR_abc-123",
      consent: true,
    });
    expect(
      MetaSubmitSignals.parse({ fbp: "<script>", fbc: "fb.1.2.a b", pixelFired: false }),
    ).toEqual({ pixelFired: false });
  });
});

describe("Meta's answers", () => {
  it("sent, with the trace id", () => {
    expect(classifyMetaResult(200, { events_received: 2, fbtrace_id: "AbC123" })).toEqual(
      { kind: "sent", httpStatus: 200, fbtraceId: "AbC123" },
    );
  });

  it("an expired token holds everything", () => {
    expect(
      classifyMetaResult(400, {
        error: { code: 190, message: "Error validating access token" },
      }),
    ).toMatchObject({ kind: "token", code: 190 });
  });

  it("rate limits, server errors and timeouts are tried again", () => {
    expect(classifyMetaResult(429, {})).toMatchObject({ kind: "retry" });
    expect(classifyMetaResult(503, null)).toMatchObject({ kind: "retry" });
    expect(classifyMetaResult(null, null)).toMatchObject({
      kind: "retry",
      httpStatus: null,
    });
  });

  it("a bad parameter fails with Meta's message, no retry", () => {
    expect(
      classifyMetaResult(400, { error: { code: 100, message: "Invalid parameter" } }),
    ).toEqual({
      kind: "failed",
      httpStatus: 400,
      code: 100,
      message: "Invalid parameter",
    });
  });
});

describe("the event log", () => {
  it("counts the last 7 days, leaving out test events", () => {
    const row = (
      status: string,
      extra: Partial<{
        event_name: string;
        response_id: string | null;
        http_status: number | null;
        pixel_fired: boolean | null;
      }> = {},
    ) => ({
      status,
      event_name: "Lead",
      response_id: "r",
      http_status: status === "sent" ? 200 : null,
      pixel_fired: true,
      ...extra,
    });
    expect(
      metaStats([
        row("sent"),
        row("sent", { pixel_fired: false }),
        row("sent", { event_name: "Purchase", pixel_fired: false }),
        row("failed", { http_status: 400 }),
        row("failed"),
        row("queued"),
        row("test", { response_id: null, http_status: 200 }),
      ]),
    ).toEqual({ sent: 4, received: 3, pixelBlocked: 2, failed: 2, leads: 2 });
  });

  it("doesn't count events held for a token as sent (QA NF26-05)", () => {
    const held = {
      status: "held",
      event_name: "Lead",
      response_id: "r",
      // Meta's refusal of the old token is kept on the row.
      http_status: 401,
      pixel_fired: true,
    };
    expect(metaStats([held, held]).sent).toBe(0);
  });

  it("names the details that went", () => {
    expect(sentWith({ user_data: { em: ["x"], ph: ["y"], fbc: "fb.1.2.c" } })).toEqual([
      "Email",
      "Phone",
      "Click ID",
    ]);
    expect(sentWith(null)).toEqual([]);
  });
});

describe("the browser pixel", () => {
  const harness = (ids: Parameters<typeof trackFunction>[0]) => {
    const calls: unknown[][] = [];
    const win: Record<string, unknown> = {
      fbq: (...a: unknown[]) => calls.push(a),
    };
    const run = new Function(
      "window",
      "location",
      `${trackFunction(ids)} return window.haikuformTrack;`,
    );
    return { calls, track: run(win, { search: "" }) as (e: string, o?: object) => void };
  };
  const ids = { ga: null, gtm: null, meta: "710422881931554" };

  it("fires the Lead with the server's event id", () => {
    const { calls, track } = harness(ids);
    track("submit", { eventId: "lead_r1", metaEvent: "Lead" });
    expect(calls).toEqual([["track", "Lead", {}, { eventID: "lead_r1" }]]);
  });

  it("fires CompleteRegistration instead, when that's the event", () => {
    const { calls, track } = harness(ids);
    track("submit", { eventId: "lead_r1", metaEvent: "CompleteRegistration" });
    expect(calls).toEqual([
      ["track", "CompleteRegistration", {}, { eventID: "lead_r1" }],
    ]);
  });

  it("fires nothing for Meta without consent", () => {
    const { calls, track } = harness(ids);
    track("submit", { meta: false });
    expect(calls).toEqual([]);
  });

  it("fires Purchase once with the amount", () => {
    const { calls, track } = harness(ids);
    const purchase = { eventId: "pay_r1", value: 24780, currency: "INR" };
    track("purchase", purchase);
    track("purchase", purchase);
    expect(calls).toEqual([
      ["track", "Purchase", { value: 24780, currency: "INR" }, { eventID: "pay_r1" }],
    ]);
  });

  it("adds ViewContent on open only when asked", () => {
    const code = (v: boolean) =>
      pixelSnippets({ ...ids, metaViewContent: v }).find((s) => s.key === "fc-meta")
        ?.code;
    expect(code(true)).toContain("fbq('track','ViewContent')");
    expect(code(false)).not.toContain("ViewContent");
  });

  it("embeds pass Meta's ids from the host page", () => {
    expect(EMBED_SDK_SOURCE).toContain('"&fc_fbp="');
    expect(EMBED_SDK_SOURCE).toContain('"&fc_fbclid="');
  });
});
