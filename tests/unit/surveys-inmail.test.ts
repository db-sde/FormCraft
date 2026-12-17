import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  arrivalNotice,
  copyHtml,
  inmailArrival,
  inmailHtml,
  inmailQuestion,
  inmailText,
  INMAIL_UNSUPPORTED,
  defaultInmail,
  type InmailQuestion,
} from "@/domains/surveys/inmail";
import { surveyEmail } from "@/domains/surveys/emails";
import { defaultEmail } from "@/domains/surveys/model";

const form = (questions: unknown[]) =>
  ({
    schemaVersion: 1,
    meta: { title: "F" },
    theme: {},
    endings: [],
    logic: [],
    questions,
  }) as unknown as FormSchemaV1;

const nps = {
  id: "q_nps",
  type: "opinion_scale",
  order: 2,
  label: "How likely are you to recommend Lotus Fibre to a friend?",
  description: "Be honest.",
  required: true,
  settings: { min: 0, max: 10, leftLabel: "Not likely", rightLabel: "Very likely" },
};
const welcome = { id: "w", type: "welcome_screen", order: 1, label: "Hi", settings: {} };

const question = (q: unknown) => inmailQuestion(form([q])) as InmailQuestion;

describe("which first questions go in an email", () => {
  it("an NPS scale after a welcome screen: 11 boxes with its end labels", () => {
    const q = inmailQuestion(form([nps, welcome])) as InmailQuestion;
    expect(q.questionId).toBe("q_nps");
    expect(q.choices.map((c) => c.label)).toEqual(
      Array.from({ length: 11 }, (_, i) => String(i)),
    );
    expect(q.ends).toEqual({ left: "Not likely", right: "Very likely" });
  });

  it("a 1 to 5 scale, five stars and yes or no", () => {
    expect(
      question({ ...nps, settings: { min: 1, max: 5 } }).choices.map((c) => c.answer),
    ).toEqual([1, 2, 3, 4, 5]);
    const stars = question({
      id: "r",
      type: "rating",
      order: 1,
      label: "Rate",
      settings: { scale: 5 },
    });
    expect(stars.choices.map((c) => c.title)).toEqual([
      "1 star",
      "2 stars",
      "3 stars",
      "4 stars",
      "5 stars",
    ]);
    expect(stars.choices[4]!.label).toBe("★★★★★");
    const yesNo = question({
      id: "y",
      type: "yes_no",
      order: 1,
      label: "Was it fixed?",
      settings: { yesLabel: "Fixed", noLabel: "Not yet" },
    });
    expect(yesNo.choices).toEqual([
      { label: "Fixed", title: "Fixed", answer: true },
      { label: "Not yet", title: "Not yet", answer: false },
    ]);
  });

  it("anything else says why", () => {
    for (const q of [
      { id: "t", type: "long_text", order: 1, label: "Why?", settings: {} },
      { ...nps, settings: { min: 0, max: 20 } },
      { id: "r", type: "rating", order: 1, label: "Rate", settings: { scale: 10 } },
      { id: "c", type: "yes_no", order: 1, label: "OK?", settings: { consent: true } },
    ]) {
      expect(inmailQuestion(form([q]))).toEqual({ reason: INMAIL_UNSUPPORTED });
    }
    expect(inmailQuestion(form([]))).toEqual({ reason: INMAIL_UNSUPPORTED });
  });
});

describe("a tapped link's answer", () => {
  const schema = form([nps]);
  it("is the option at its index, with the banner", () => {
    const arrival = inmailArrival(schema, "9")!;
    expect(arrival).toEqual({ questionId: "q_nps", index: 9, answer: 9, shown: "9" });
    expect(arrivalNotice(arrival, "Ananya")).toBe(
      "Thanks, Ananya. We saved your answer: 9",
    );
    expect(arrivalNotice(arrival, null)).toBe("Thanks. We saved your answer: 9");
  });

  it("an option that no longer exists asks again; no ?a= is nothing", () => {
    for (const raw of ["11", "abc", "-1", "1.5"]) {
      const arrival = inmailArrival(schema, raw)!;
      expect(arrival).toEqual({ questionId: "q_nps", invalid: true });
      expect(arrivalNotice(arrival, "Ananya")).toBe("Please choose again.");
    }
    expect(inmailArrival(schema, undefined)).toBeNull();
    expect(inmailArrival(schema, "")).toBeNull();
  });
});

describe("the email block", () => {
  const q = question(nps);
  const block = {
    question: q,
    settings: { ...defaultInmail(), showDescription: true },
    fill: (t: string) => t.replace("{{first_name|there}}", "Ananya"),
    hrefFor: (i: number) => `https://f.test/i/TOKEN?a=${i}`,
    openHref: "https://f.test/i/TOKEN",
  };

  it("is tables with inline styles: 11 links, 44 px boxes, no scripts or forms", () => {
    const html = inmailHtml(block);
    const hrefs = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]);
    expect(hrefs).toEqual([
      ...Array.from({ length: 11 }, (_, i) => `https://f.test/i/TOKEN?a=${i}`),
      "https://f.test/i/TOKEN",
    ]);
    expect(html).toContain("max-width:600px");
    expect(html).toContain('bgcolor="#ffffff"');
    expect(html).toContain("height:44px");
    expect(html).not.toMatch(/<script|<form|<img|amp4email/i);
    // Two halves (0 to 5, 6 to 10) that stack on a phone.
    expect(html.match(/class="hf-half"/g)).toHaveLength(2);
    expect(html).toContain("Hi Ananya, one quick question:");
    expect(html).toContain("Be honest.");
    expect(html).toContain("Not likely");
  });

  it("the text part lists each answer as its own link", () => {
    const text = inmailText(block);
    expect(text).toContain("How likely are you to recommend Lotus Fibre to a friend?");
    expect(text).toContain("9: https://f.test/i/TOKEN?a=9");
    expect(text).toContain("Or open the survey: https://f.test/i/TOKEN");
  });

  it("the survey email uses it when the send turns it on", () => {
    const email = { ...defaultEmail("Lotus Fibre", "owner@example.com") };
    const links = {
      survey: "https://f.test/i/TOKEN",
      unsubscribe: "https://f.test/u/x",
      oneClick: "https://f.test/api/surveys/unsubscribe?t=x",
      pixel: null,
    };
    const contact = { email: "ananya@example.com", first_name: "Ananya" };
    const off = surveyEmail({
      email,
      contact,
      subject: "S",
      links,
      from: "a@b.c",
      question: q,
    });
    expect(off.html).toContain("Start the survey");
    expect(off.html).not.toContain("?a=9");
    const on = surveyEmail({
      email: { ...email, inmail: { ...email.inmail, on: true } },
      contact,
      subject: "S",
      links,
      from: "a@b.c",
      question: q,
    });
    expect(on.html).toContain('href="https://f.test/i/TOKEN?a=9"');
    expect(on.html).toContain("Hi Ananya, one quick question:");
    expect(on.html).toContain("@media only screen and (max-width:480px)");
    expect(on.html).toContain("Unsubscribe");
    expect(on.text).toContain("10: https://f.test/i/TOKEN?a=10");
    // On but the question can't go: the usual button.
    const fallback = surveyEmail({
      email: { ...email, inmail: { ...email.inmail, on: true } },
      contact,
      subject: "S",
      links,
      from: "a@b.c",
      question: null,
    });
    expect(fallback.html).toContain("Start the survey");
  });
});

describe("Copy HTML", () => {
  it("every answer link carries the tool's merge tag for the email", () => {
    const html = copyHtml({
      question: question(nps),
      settings: defaultInmail(),
      formUrl: "https://forms.haikuform.com/f/lotus-feedback",
      tag: "*|EMAIL|*",
    });
    const answers = [...html.matchAll(/href="([^"]+\?a=\d+[^"]*)"/g)].map((m) => m[1]);
    expect(answers).toHaveLength(11);
    for (const href of answers) expect(href).toMatch(/\?a=\d+&amp;email=\*\|EMAIL\|\*$/);
    expect(html).toContain(
      'href="https://forms.haikuform.com/f/lotus-feedback?a=9&amp;email=*|EMAIL|*"',
    );
    // No contact here: the greeting keeps its fallback.
    expect(html).toContain("Hi there, one quick question:");
  });

  it("without the email, links are the form's own", () => {
    const html = copyHtml({
      question: question(nps),
      settings: defaultInmail(),
      formUrl: "https://f.test/f/x",
      tag: null,
    });
    expect(html).toContain('href="https://f.test/f/x?a=0"');
    expect(html).not.toContain("email=");
  });
});
