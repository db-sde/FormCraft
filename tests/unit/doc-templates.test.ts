import { describe, expect, it } from "vitest";
import PizZip from "pizzip";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  checkTemplate,
  formatAmount,
  formatDate,
  renderHtml,
  renderText,
  suggestTag,
  type Scope,
  type TagValue,
} from "@/domains/doc-templates/language";
import {
  freezeKeys,
  keyFromTitle,
  knownTags,
  renameInTemplate,
  replaceTagPath,
  tagCatalog,
  tagKeys,
} from "@/domains/doc-templates/keys";
import {
  docxText,
  fillDocx,
  inspectDocx,
  renameInDocx,
} from "@/domains/doc-templates/docx";
import {
  formatBytes,
  formatsFor,
  parseDocSettings,
  safeFileName,
} from "@/domains/doc-templates/settings";

const v = (text: string, extra: Partial<TagValue> = {}): TagValue => ({
  text,
  truthy: text !== "",
  ...extra,
});

const question = (id: string, label: string, type = "short_text") => ({
  id,
  type,
  order: 0,
  label,
  required: false,
  settings: {},
});

const schema = {
  questions: [
    question("q1", "Full name"),
    question("q2", "Phone"),
    question("q3", "Salary offered", "number"),
    question("q4", "Welcome", "statement"),
    question("q5", "Phone"),
  ],
  hiddenFields: [{ name: "utm_source" }],
  calculations: [],
  variables: [],
} as unknown as FormSchemaV1;

/** A minimal Word file with these paragraphs (each one run). */
function makeDocx(paragraphs: string[], extra: Record<string, string> = {}): Uint8Array {
  const zip = new PizZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`,
  );
  const body = paragraphs
    .map((p) => `<w:p><w:r><w:t xml:space="preserve">${p}</w:t></w:r></w:p>`)
    .join("");
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`,
  );
  for (const [name, content] of Object.entries(extra)) zip.file(name, content);
  return zip.generate({ type: "uint8array" });
}

describe("tags (P3 spec 29)", () => {
  const known = ["answer.full_name", "answer.phone", "answer.salary", "response.number"];

  it("blocks an unknown tag with the line and the nearest known tag", () => {
    const check = checkTemplate(
      "Dear {{answer.full_name}},\n\nCall {{answer.phone_no}}",
      known,
    );
    expect(check.problems).toHaveLength(1);
    expect(check.problems[0].message).toBe(
      "Unknown tag {{answer.phone_no}} on line 3. Did you mean {{answer.phone}}?",
    );
    expect(check.problems[0]).toMatchObject({
      path: "answer.phone_no",
      suggestion: "answer.phone",
    });
    expect(suggestTag("answer.phone_no", known)).toBe("answer.phone");
    expect(
      replaceTagPath(
        "{{answer.phone_no}} {{upper answer.phone_no}}",
        "answer.phone_no",
        "answer.phone",
      ),
    ).toBe("{{answer.phone}} {{upper answer.phone}}");
  });

  it("checks blocks and {{this}}", () => {
    expect(checkTemplate("{{#if answer.phone}}x", known).problems[0].message).toMatch(
      /never closed/,
    );
    expect(checkTemplate("x{{/if}}", known).problems[0].message).toMatch(
      /closes nothing/,
    );
    expect(checkTemplate("{{this}}", known).problems[0].message).toMatch(
      /inside \{\{#each\}\}/,
    );
    expect(
      checkTemplate("{{#each answer.phone}}{{this}}{{/each}}", known).problems,
    ).toEqual([]);
  });

  it("records the tags used", () => {
    expect(
      checkTemplate('{{upper answer.full_name}} {{money answer.salary "INR"}}', known)
        .used,
    ).toEqual(["answer.full_name", "answer.salary"]);
  });

  it("fills HTML, escaping answers; an empty answer prints nothing", () => {
    const scope: Scope = {
      "answer.full_name": v("Priya <b>Shah</b>"),
      "answer.salary": v("125000", { amount: 125000 }),
      "answer.phone": v(""),
    };
    const html = renderHtml(
      '<p>{{answer.full_name}} gets {{money answer.salary "INR"}}.{{answer.phone}}</p>{{#if answer.phone}}<p>call</p>{{/if}}{{#unless answer.phone}}<p>no phone</p>{{/unless}}',
      scope,
    );
    expect(html).toBe(
      "<p>Priya &lt;b&gt;Shah&lt;/b&gt; gets ₹1,25,000.</p><p>no phone</p>",
    );
  });

  it("formats dates, amounts and case", () => {
    expect(formatDate("2026-12-17", "D MMM YYYY")).toBe("17 Dec 2026");
    expect(formatDate("2026-03-05", "DD/MM/YY")).toBe("05/03/26");
    expect(formatAmount(125000, "INR")).toBe("₹1,25,000");
    expect(formatAmount(1234.5, "USD")).toBe("$1,234.50");
    expect(
      renderText('{{upper answer.full_name}} {{date response.date "D MMMM YYYY"}}', {
        "answer.full_name": v("Priya"),
        "response.date": v("17 Dec 2026", { date: "2026-12-17" }),
      }),
    ).toBe("PRIYA 17 December 2026");
  });

  it("loops over a list's items", () => {
    const html = renderHtml("<ul>{{#each answer.phone}}<li>{{this}}</li>{{/each}}</ul>", {
      "answer.phone": v("a, b", { items: ["a", "<b>"] }),
    });
    expect(html).toBe("<ul><li>a</li><li>&lt;b&gt;</li></ul>");
  });

  it("prints signing places as boxes in HTML and as words in text", () => {
    expect(renderHtml("{{sign.signer1}}", {})).toMatch(/class="hk-sign/);
    expect(renderText("{{sign.signer1}}", {})).not.toMatch(/</);
  });
});

describe("tag keys", () => {
  it("come from the title and stay unique", () => {
    expect(keyFromTitle("Full name")).toBe("full_name");
    expect(keyFromTitle("Prénom")).toBe("prenom");
    expect(keyFromTitle("2nd choice")).toBe("q_2nd_choice");
    expect(keyFromTitle("नाम")).toBe("question");
    const keys = tagKeys(schema);
    expect(keys.get("q1")).toBe("full_name");
    expect(keys.get("q2")).toBe("phone");
    expect(keys.get("q5")).not.toBe("phone");
    // Statements take no answer.
    expect(keys.has("q4")).toBe(false);
  });

  it("stay when the title changes, once saved", () => {
    const saved = freezeKeys(schema);
    const renamed = {
      ...schema,
      questions: schema.questions.map((q) =>
        q.id === "q1" ? { ...q, label: "Your name" } : q,
      ),
    } as FormSchemaV1;
    expect(tagKeys(renamed, saved).get("q1")).toBe("full_name");
    expect(tagKeys(renamed).get("q1")).toBe("your_name");
  });

  it("list answers, built-ins and hidden fields", () => {
    const tags = knownTags(schema);
    expect(tags).toContain("answer.full_name");
    expect(tags).toContain("response.number");
    expect(tags).toContain("hidden.utm_source");
    expect(tagCatalog(schema).find((t) => t.tag === "answer.full_name")?.label).toBe(
      "Full name",
    );
  });

  it("rename inside a template's tags only", () => {
    expect(
      renameInTemplate(
        "answer.phone {{answer.phone}} {{#if answer.phone}}{{upper answer.phone}}{{/if}} {{answer.phones}}",
        "phone",
        "mobile",
      ),
    ).toBe(
      "answer.phone {{answer.mobile}} {{#if answer.mobile}}{{upper answer.mobile}}{{/if}} {{answer.phones}}",
    );
  });
});

describe("Word templates", () => {
  const known = ["answer.full_name", "answer.phone", "answer.skills"];

  it("fill tags, blocks and loops, escaping answers", () => {
    const bytes = makeDocx([
      "Dear {{answer.full_name}},",
      "{{#if answer.phone}}",
      "Phone: {{answer.phone}}",
      "{{/if}}",
      "{{#each answer.skills}}",
      "- {{this}}",
      "{{/each}}",
    ]);
    expect(inspectDocx(bytes, known).problems).toEqual([]);
    const filled = fillDocx(bytes, {
      "answer.full_name": v("Priya & Co <x>"),
      "answer.phone": v(""),
      "answer.skills": v("a, b", { items: ["Design", "Code"] }),
    });
    const text = docxText(filled);
    expect(text).toContain("Dear Priya & Co <x>,");
    expect(text).not.toContain("Phone:");
    expect(text).toContain("- Design");
    expect(text).toContain("- Code");
    // Escaped in the XML.
    const xml = new PizZip(filled).file("word/document.xml")!.asText();
    expect(xml).toContain("Priya &amp; Co &lt;x&gt;");
  });

  it("refuse unknown tags with the paragraph", () => {
    const problems = inspectDocx(makeDocx(["Hi", "{{answer.phone_no}}"]), known).problems;
    expect(problems[0].message).toMatch(
      /Unknown tag \{\{answer.phone_no\}\}.*paragraph 2/,
    );
    expect(problems[0].message).toMatch(/Did you mean \{\{answer.phone\}\}/);
  });

  it("refuse macros and files that aren't Word", () => {
    expect(
      inspectDocx(makeDocx(["x"], { "word/vbaProject.bin": "x" }), known).problems[0]
        .message,
    ).toMatch(/macros/i);
    expect(
      inspectDocx(new TextEncoder().encode("not a zip"), known).problems,
    ).toHaveLength(1);
  });

  it("warn about a text box for the PDF", () => {
    const bytes = makeDocx(["x"]);
    const zip = new PizZip(bytes);
    const xml = zip.file("word/document.xml")!.asText();
    zip.file(
      "word/document.xml",
      xml.replace("<w:body>", "<w:body><w:p><w:r><w:txbxContent/></w:r></w:p>"),
    );
    const { warnings } = inspectDocx(zip.generate({ type: "uint8array" }), known);
    expect(warnings[0]).toBe(
      "This file uses text boxes. The PDF may look different from Word. Download the DOCX to compare, or use an HTML template.",
    );
  });

  it("rename a key inside the file", () => {
    const renamed = renameInDocx(makeDocx(["{{answer.phone}}"]), "phone", "mobile");
    expect(docxText(renamed!)).toContain("{{answer.mobile}}");
  });
});

describe("settings", () => {
  it("default as the spec says", () => {
    const s = parseDocSettings({});
    expect(s.fileName).toBe("{{form.title}} {{response.number}}");
    expect(s.respondentDownload).toBe(false);
    expect(s.buttonText).toBe("Download your document");
    expect(s.remakeOnEdit).toBe(true);
    expect(formatsFor("html", "both")).toEqual(["pdf"]);
    expect(formatsFor("docx", "both")).toEqual(["pdf", "docx"]);
  });

  it("make safe file names", () => {
    expect(safeFileName('Offer: "Priya"/Shah', "pdf")).toBe("Offer- -Priya--Shah.pdf");
    expect(safeFileName("", "docx")).toBe("Document.docx");
    expect(safeFileName("x".repeat(300), "pdf")).toHaveLength(124);
    expect(formatBytes(86_000)).toBe("84 KB");
    expect(formatBytes(14 * 1024 * 1024)).toBe("14.0 MB");
  });
});
