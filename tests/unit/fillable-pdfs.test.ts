// @vitest-environment node
import { describe, expect, it } from "vitest";
import { PDFDocument } from "pdf-lib";
import {
  answerKey,
  autoLink,
  combChars,
  formatPdfDate,
  kindLabel,
  pickOption,
  readableName,
  readingOrder,
  singleLine,
  titleFor,
  type LinkableQuestion,
  type PdfField,
  type PdfLinks,
} from "@/domains/fillable-pdfs/fields";
import { questionForField } from "@/domains/fillable-pdfs/manage";
import { carryLinks, readPdf, XFA_MESSAGE } from "@/domains/fillable-pdfs/read";
import { fillPdf, type FillValue } from "@/domains/fillable-pdfs/fill";
import { flatPdf, lockedPdf, scholarshipPdf, xfaPdf } from "../fixtures/scholarship-pdf";

/** The text on each page of a PDF, with pdf.js. */
async function pageTexts(bytes: Uint8Array): Promise<string[]> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const doc = await pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: false })
    .promise;
  const out: string[] = [];
  for (let i = 1; i <= doc.numPages; i += 1) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    out.push(content.items.map((item) => ("str" in item ? item.str : "")).join(" "));
  }
  return out;
}

const QUESTIONS: LinkableQuestion[] = [
  { id: "q_name", type: "short_text", title: "Full name", key: "full_name" },
  { id: "q_dob", type: "date", title: "Date of birth", key: "date_of_birth" },
  {
    id: "q_guardian",
    type: "short_text",
    title: "Guardian's name",
    key: "guardian_s_name",
  },
  { id: "q_address", type: "long_text", title: "Address", key: "address" },
  { id: "q_pin", type: "short_text", title: "PIN code", key: "pin_code" },
  { id: "q_email", type: "email", title: "Email", key: "email" },
  { id: "q_mobile", type: "phone", title: "Mobile number", key: "mobile_number" },
  { id: "q_course", type: "single_select", title: "Course", key: "course" },
  { id: "q_hostel", type: "yes_no", title: "Hostel", key: "hostel" },
  { id: "q_cv", type: "file_upload", title: "School name", key: "school_name" },
  { id: "q_sign", type: "signature", title: "Signature", key: "signature" },
];

describe("fillable PDFs: reading", () => {
  it("lists the scholarship PDF's 42 fields by page, with kinds and boxes", async () => {
    const info = await readPdf(await scholarshipPdf());
    expect(info.pageCount).toBe(3);
    expect(info.fields).toHaveLength(42);
    const byPage = [0, 1, 2].map((p) => info.fields.filter((f) => f.page === p).length);
    expect(byPage).toEqual([16, 18, 8]);
    const get = (name: string) => info.fields.find((f) => f.pdfName === name)!;
    expect(get("pin_code")).toMatchObject({ kind: "text", combCells: 6 });
    expect(kindLabel(get("pin_code"))).toBe("Comb 6");
    expect(get("date_of_birth")).toMatchObject({
      kind: "date",
      dateFormat: "dd/mm/yyyy",
    });
    expect(get("course")).toMatchObject({
      kind: "radio",
      options: ["B.Com", "B.Sc", "BBA"],
    });
    expect(get("course").more).toHaveLength(2);
    expect(get("board")).toMatchObject({ kind: "dropdown", page: 1 });
    expect(kindLabel(get("board"))).toBe("Dropdown 4");
    expect(get("hostel_needed").kind).toBe("checkbox");
    expect(get("applicant_signature")).toMatchObject({ kind: "signature", page: 2 });
    expect(get("statement").multiline).toBe(true);
    expect(titleFor(get("applicant_name"))).toBe("Name of applicant");
    expect(titleFor(get("guardian_name"))).toBe("Guardian name");
    // Reading order: the first field on page 1 is the top one.
    expect(info.fields[0].pdfName).toBe("applicant_name");
  });

  it("refuses XFA and locked PDFs with the spec's messages; a flat one has no fields", async () => {
    await expect(readPdf(await xfaPdf())).rejects.toThrow(XFA_MESSAGE);
    await expect(readPdf(await lockedPdf())).rejects.toThrow(
      "This PDF is locked with a password. Remove the password and upload it again.",
    );
    await expect(readPdf(new TextEncoder().encode("hello"))).rejects.toThrow(
      "This file isn't a PDF.",
    );
    const flat = await readPdf(await flatPdf());
    expect(flat).toMatchObject({ pageCount: 1, noFields: true, fields: [] });
  });

  it("refuses more than 300 fields", async () => {
    const doc = await PDFDocument.create();
    const page = doc.addPage([600, 800]);
    const form = doc.getForm();
    for (let i = 0; i < 301; i += 1)
      form
        .createTextField(`f${i}`)
        .addToPage(page, { x: 10, y: 10, width: 5, height: 5 });
    await expect(readPdf(await doc.save())).rejects.toThrow(
      "This PDF has 301 fields. We can fill up to 300.",
    );
  });
});

describe("fillable PDFs: links", () => {
  it("auto-links by meaning, only where the answer fits, and never over the owner's links", async () => {
    const { fields } = await readPdf(await scholarshipPdf());
    const mine: PdfLinks = {
      email: {
        source: { kind: "fixed", text: "x" },
        fontSize: "auto",
        align: "left",
        caps: false,
      },
    };
    const guesses = autoLink(fields, QUESTIONS, mine);
    const target = (id: string) => {
      const s = guesses[id]?.source;
      return s?.kind === "question" ? s.questionId : undefined;
    };
    expect(target("applicant_name")).toBe("q_name");
    expect(guesses.applicant_name.guessed).toBe(true);
    expect(target("date_of_birth")).toBe("q_dob");
    expect(target("guardian_name")).toBe("q_guardian");
    expect(target("pin_code")).toBe("q_pin");
    expect(target("mobile")).toBe("q_mobile");
    expect(target("course")).toBe("q_course");
    expect(target("applicant_signature")).toBe("q_sign");
    // The owner's link stays; a file upload never fills a text field.
    expect(guesses.email).toBeUndefined();
    expect(target("school_name")).toBeUndefined();
  });

  it("keeps links for fields with the same name and kind in a new upload", async () => {
    const { fields } = await readPdf(await scholarshipPdf());
    const links: PdfLinks = {
      applicant_name: {
        source: { kind: "question", questionId: "q_name" },
        fontSize: "auto",
        align: "left",
        caps: false,
      },
      gone: { source: { kind: "empty" }, fontSize: "auto", align: "left", caps: false },
    };
    const before = [...fields, { ...fields[0], id: "gone", pdfName: "gone" }];
    const after = [
      ...fields.slice(1),
      { ...fields[2], id: "new_one", pdfName: "new_one" },
    ];
    const carried = carryLinks(before, [fields[0], ...after], links);
    expect(Object.keys(carried.links)).toEqual(["applicant_name"]);
    expect(carried.added).toEqual(["new_one"]);
    expect(carried.removed).toEqual(["gone"]);
  });

  it("formats values: dates, single lines, comb cells, options", () => {
    expect(formatPdfDate("2008-08-12")).toBe("12/08/2008");
    expect(formatPdfDate("2008-08-12", "mm/dd/yyyy")).toBe("08/12/2008");
    expect(formatPdfDate("2008-08-12", "d mmm yyyy")).toBe("12 Aug 2008");
    expect(singleLine("Flat 7\nSai Residency\n\nPune")).toBe(
      "Flat 7, Sai Residency, Pune",
    );
    expect(combChars("411 045", 6)).toEqual(["4", "1", "1", "0", "4", "5"]);
    expect(readableName("applicant_name")).toBe("Applicant name");
    expect(readableName("form1[0].dateOfBirth")).toBe("Date of birth");
    expect(
      pickOption({ optionMap: { "B.Sc": "Science" } }, ["B.Com", "B.Sc"], {
        text: "Science",
      }),
    ).toBe("B.Sc");
    expect(pickOption({}, ["B.Com", "B.Sc"], { text: "Part-time" })).toBeNull();
    const ordered = readingOrder([
      { page: 1, rect: [0, 700, 10, 10] as [number, number, number, number] },
      { page: 0, rect: [300, 500, 10, 10] as [number, number, number, number] },
      { page: 0, rect: [10, 501, 10, 10] as [number, number, number, number] },
      { page: 0, rect: [10, 700, 10, 10] as [number, number, number, number] },
    ]);
    expect(ordered.map((f) => `${f.page}:${f.rect[0]},${f.rect[1]}`)).toEqual([
      "0:10,700",
      "0:10,501",
      "0:300,500",
      "1:0,700",
    ]);
  });
});

describe("fillable PDFs: filling", () => {
  const link = (questionId: string, extra: object = {}) => ({
    source: { kind: "question" as const, questionId },
    fontSize: "auto" as const,
    align: "left" as const,
    caps: false,
    ...extra,
  });
  const v = (text: string, extra: Partial<FillValue> = {}): FillValue => ({
    text,
    truthy: text !== "",
    ...extra,
  });

  async function filled(flatten: boolean) {
    const original = await scholarshipPdf();
    const { fields } = await readPdf(original);
    const answers = new Map<string, FillValue>([
      ["q_name", v("Ishita Deshpande")],
      ["q_dob", v("12 Aug 2008", { date: "2008-08-12" })],
      [
        "q_address",
        v(
          "Flat 7, Sai Residency, Lane 4, Kothrud, near the old bus depot, Pune, Maharashtra",
        ),
      ],
      ["q_pin", v("411045")],
      ["q_course", v("B.Sc")],
      ["q_hostel", v("Yes")],
      ["q_board", v("Part-time")],
      ["q_place", v("पुणे, महाराष्ट्र")],
      ["q_statement", v("I want to study physics.\nAnd teach it.")],
    ]);
    const links: PdfLinks = {
      applicant_name: link("q_name", { caps: true }),
      date_of_birth: link("q_dob"),
      address: link("q_address"),
      pin_code: link("q_pin"),
      course: link("q_course"),
      hostel_needed: link("q_hostel", { checkedWhen: "Yes" }),
      board: link("q_board"),
      place: link("q_place"),
      statement: link("q_statement"),
      remarks: { ...link("x"), source: { kind: "fixed", text: "Verified" } },
      referee_name: { ...link("x"), source: { kind: "meta", key: "response.number" } },
    };
    const result = await fillPdf(original, {
      fields,
      links,
      settings: { flatten },
      answers,
      meta: {
        "response.number": v("2208"),
        "response.date": v("17/12/2026", { date: "2026-12-17" }),
        "form.title": v("Scholarship application"),
        "workspace.name": v("Merit trust"),
      },
    });
    return result;
  }

  it("fills every linked field, flattens, and logs what didn't fit or match", async () => {
    const { bytes, log, pages } = await filled(true);
    expect(pages).toBe(3);
    const doc = await PDFDocument.load(bytes);
    // Flattened: nothing left to edit.
    expect(doc.getForm().getFields()).toHaveLength(0);
    const texts = await pageTexts(bytes);
    expect(texts[0]).toContain("ISHITA DESHPANDE");
    expect(texts[0]).toContain("12/08/2008");
    // One digit per comb box.
    expect(texts[0]).toMatch(/4\s+1\s+1\s+0\s+4\s+5/);
    expect(texts[2]).toContain("Verified");
    expect(texts[2]).toContain("2208");
    expect(texts[2]).toContain("I want to study physics.");
    // The long address was cut and logged; the unknown board option too.
    expect(texts[0]).toMatch(/Flat 7, Sai Residency.*\.\.\./);
    expect(log).toContain("Address didn't fit in its box on page 1");
    expect(log).toContain("No PDF option for 'Part-time' in Board");
    // Marathi is drawn in Devanagari (a real font, so it reads back).
    expect(texts[2]).toMatch(/[\u0900-\u097F]/);
    expect(texts[2].replace(/\s/g, "")).toContain("महाराष्ट्र");
    // Scripts are gone.
    const plain = await PDFDocument.load(bytes);
    expect(
      Buffer.from(await plain.save({ useObjectStreams: false })).toString("latin1"),
    ).not.toMatch(/AFDate_FormatEx/);
  });

  it("keeps fields editable when asked, with the answers in them", async () => {
    const { bytes } = await filled(false);
    const doc = await PDFDocument.load(bytes);
    const form = doc.getForm();
    expect(form.getTextField("applicant_name").getText()).toBe("ISHITA DESHPANDE");
    expect(form.getTextField("pin_code").getText()).toBe("411045");
    expect(form.getRadioGroup("course").getSelected()).toBe("B.Sc");
    expect(form.getCheckBox("hostel_needed").isChecked()).toBe(true);
  });

  it("draws onto a flat PDF's drawn boxes", async () => {
    const original = await flatPdf();
    const result = await fillPdf(original, {
      fields: [
        {
          id: "d_name",
          pdfName: "Name",
          kind: "text",
          page: 0,
          rect: [90, 755, 200, 18],
          drawn: true,
        },
        {
          id: "d_ok",
          pdfName: "Agreed",
          kind: "checkbox",
          page: 0,
          rect: [300, 755, 14, 14],
          drawn: true,
        },
      ],
      links: { d_name: link("q_name"), d_ok: link("q_ok", { checkedWhen: "Yes" }) },
      settings: { flatten: true },
      answers: new Map([
        ["q_name", v("Ishita")],
        ["q_ok", v("Yes")],
      ]),
      meta: {
        "response.number": v(""),
        "response.date": v(""),
        "form.title": v(""),
        "workspace.name": v(""),
      },
    });
    expect((await pageTexts(result.bytes))[0]).toContain("Ishita");
  });
});

describe("fillable PDFs: contact questions (HF-104)", () => {
  const link = (questionId: string) => ({
    source: { kind: "question" as const, questionId },
    fontSize: "auto" as const,
    align: "left" as const,
    caps: false,
  });
  const v = (text: string): FillValue => ({ text, truthy: text !== "" });
  const field = (id: string, pdfName: string): PdfField => ({
    id,
    pdfName,
    kind: "text",
    page: 0,
    rect: [90, 700, 200, 18],
    drawn: false,
  });
  const contact: LinkableQuestion = {
    id: "q_contact",
    type: "contact_info",
    title: "Your details",
    key: "your_details",
    parts: ["name", "email", "phone"],
  };

  it("auto-links common names to each part of a contact question", () => {
    const guesses = autoLink(
      [
        field("a", "full_name"),
        field("b", "e-mail"),
        field("c", "phone"),
        field("d", "name"),
      ],
      [contact],
      {},
    );
    const part = (id: string) => {
      const s = guesses[id]?.source;
      return s?.kind === "question" ? `${s.questionId}#${s.part}` : undefined;
    };
    expect(part("a")).toBe("q_contact#name");
    expect(part("b")).toBe("q_contact#email");
    expect(part("c")).toBe("q_contact#phone");
    // Each part fills one field: the second name field is left for the owner.
    expect(part("d")).toBeUndefined();
  });

  it("fills a field with just one part", async () => {
    const result = await fillPdf(await flatPdf(), {
      fields: [{ ...field("d_mail", "Email"), rect: [90, 755, 200, 18], drawn: true }],
      links: {
        d_mail: {
          ...link("q_contact"),
          source: { kind: "question", questionId: "q_contact", part: "email" },
        },
      },
      settings: { flatten: true },
      answers: new Map([
        ["q_contact", v("Ishita · ishita@example.com")],
        [answerKey("q_contact", "email"), v("ishita@example.com")],
      ]),
      meta: {
        "response.number": v(""),
        "response.date": v(""),
        "form.title": v(""),
        "workspace.name": v(""),
      },
    });
    const text = (await pageTexts(result.bytes))[0];
    expect(text).toContain("ishita@example.com");
    expect(text).not.toContain("Ishita ·");
  });

  it("asks an Email question for an email field when making a form", () => {
    expect(questionForField(field("x", "applicant_email"), 0).type).toBe("email");
    expect(questionForField(field("x", "E-mail"), 0).type).toBe("email");
    expect(questionForField(field("x", "mobile_number"), 0).type).toBe("phone");
    expect(questionForField(field("x", "date_of_birth"), 0).type).toBe("date");
    expect(questionForField(field("x", "remarks"), 0).type).toBe("short_text");
  });
});
