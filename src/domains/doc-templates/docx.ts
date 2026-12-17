import PizZip from "pizzip";
import Docxtemplater from "docxtemplater";

type DXTModule = Docxtemplater.DXT.Module;
import {
  applyExpr,
  checkTokens,
  EMPTY_VALUE,
  parseTag,
  signLabel,
  tokenize,
  type Check,
  type Problem,
  type Scope,
  type Token,
} from "./language";

/**
 * Word templates (P3 spec 29): checked on upload, filled with
 * docxtemplater using the same {{ }} tags as HTML templates. Word often
 * splits a tag across runs; docxtemplater joins them, and the checks
 * below read each paragraph's joined text the same way. The file is only
 * ever opened as a zip of XML here, never by Word.
 */

/** The parts of a .docx that hold text with tags. */
function textParts(zip: PizZip): string[] {
  return Object.keys(zip.files)
    .filter((name) => /^word\/(document|header\d*|footer\d*)\.xml$/.test(name))
    .sort((a, b) =>
      a === "word/document.xml" ? -1 : b === "word/document.xml" ? 1 : a.localeCompare(b),
    );
}

function decodeXml(text: string): string {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

/** Each paragraph's text, with its runs joined (tags split by Word whole). */
export function docxParagraphs(zip: PizZip): string[] {
  const out: string[] = [];
  for (const name of textParts(zip)) {
    const xml = zip.file(name)?.asText() ?? "";
    for (const para of xml.match(/<w:p[\s>][\s\S]*?<\/w:p>/g) ?? []) {
      const text = (para.match(/<w:t(?:\s[^>]*)?>([\s\S]*?)<\/w:t>/g) ?? [])
        .map((t) => decodeXml(t.replace(/<[^>]+>/g, "")))
        .join("");
      out.push(text);
    }
  }
  return out;
}

export type DocxInspection = {
  /** Blocking: not a Word file, macros, broken tags. */
  problems: Problem[];
  /** Layout warnings for the PDF made from it. */
  warnings: string[];
  check: Check;
};

const LAYOUT_NOTE =
  "The PDF may look different from Word. Download the DOCX to compare, or use an HTML template.";

/** Turns docxtemplater's errors into lines the owner can act on. */
function templaterProblems(error: unknown): Problem[] {
  const e = error as {
    message?: string;
    properties?: {
      errors?: { properties?: { explanation?: string } }[];
      explanation?: string;
    };
  };
  const list = e.properties?.errors?.map((x) => x.properties?.explanation) ?? [
    e.properties?.explanation ?? e.message,
  ];
  return list
    .filter((m): m is string => !!m)
    .map((message) => ({
      line: 0,
      message: `The Word file's tags don't fit together: ${message}.`,
    }));
}

/** A fresh module per Docxtemplater (it refuses one used twice). */
function closingTags(): DXTModule {
  // docxtemplater's matcher prefixes may be regular expressions; its types
  // only say strings.
  const matchers = [
    // {{/if}}, {{/unless}}, {{/each}} close the block they're in.
    [/^\/\s*(?:if|each|unless)\s*()$/, "loop", { location: "end", priority: 10 }],
    // {{#unless x}}: shown when x is empty.
    [
      /^#\s*(unless\s+.+)$/,
      "loop",
      { location: "start", inverted: true, expandTo: "auto", priority: 10 },
    ],
  ] as unknown as ReturnType<NonNullable<DXTModule["matchers"]>>;
  return { name: "HaikuformBlocks", matchers: () => matchers };
}

export function openDocx(bytes: Uint8Array): PizZip | null {
  try {
    const zip = new PizZip(bytes);
    return zip.file("word/document.xml") ? zip : null;
  } catch {
    return null;
  }
}

/**
 * Checks an uploaded Word file: that it is one, without macros; that its
 * tags are known (with "Did you mean"); and which parts of its layout a
 * PDF made from it may not keep.
 */
export function inspectDocx(bytes: Uint8Array, known: readonly string[]): DocxInspection {
  const empty: Check = { problems: [], used: [] };
  const zip = openDocx(bytes);
  if (!zip) {
    return {
      problems: [
        {
          line: 0,
          message:
            "This isn't a Word file (.docx). Save it as a Word document and upload it again.",
        },
      ],
      warnings: [],
      check: empty,
    };
  }
  const types = zip.file("[Content_Types].xml")?.asText() ?? "";
  if (zip.file("word/vbaProject.bin") || /macroEnabled/i.test(types)) {
    return {
      problems: [
        {
          line: 0,
          message:
            "This file has macros (.docm). Save it as a plain .docx and upload it again.",
        },
      ],
      warnings: [],
      check: empty,
    };
  }

  // Tags, paragraph by paragraph ("line" is the paragraph's number).
  const tokens: Token[] = [];
  docxParagraphs(zip).forEach((text, i) => {
    for (const token of tokenize(text)) {
      tokens.push(token.kind === "text" ? token : { ...token, line: i + 1 });
    }
  });
  const check = checkTokens(
    tokens.map((t) =>
      t.kind === "bad"
        ? { ...t, message: t.message.replace(/ on line /, " in paragraph ") }
        : t,
    ),
    known,
  );
  check.problems = check.problems.map((p) => ({
    ...p,
    message: p.message.replace(/ on line (\d+)/g, " in paragraph $1"),
  }));
  const problems = [...check.problems];
  if (problems.length === 0) {
    try {
      new Docxtemplater(new PizZip(bytes), {
        delimiters: { start: "{{", end: "}}" },
        paragraphLoop: true,
        modules: [closingTags()],
        parser: () => ({ get: () => "" }),
      });
    } catch (error) {
      problems.push(...templaterProblems(error));
    }
  }

  const xml = textParts(zip)
    .map((name) => zip.file(name)?.asText() ?? "")
    .join("");
  const uses: string[] = [];
  if (/<w:txbxContent|<v:textbox|<wps:txbx/.test(xml)) uses.push("text boxes");
  if (/<w:cols\b[^>]*\bw:num="([2-9]|1\d)"/.test(xml)) uses.push("columns");
  const footnotes = zip.file("word/footnotes.xml")?.asText() ?? "";
  if (
    /<w:footnote\b(?![^>]*w:type="(?:separator|continuationSeparator|continuationNotice)")/.test(
      footnotes,
    )
  ) {
    uses.push("footnotes");
  }
  if (/<w:(ins|del)\b/.test(xml)) uses.push("tracked changes");
  const warnings = uses.length
    ? [
        `This file uses ${uses.length === 1 ? uses[0] : `${uses.slice(0, -1).join(", ")} and ${uses[uses.length - 1]}`}. ${LAYOUT_NOTE}`,
      ]
    : [];
  return { problems, warnings, check };
}

/** The text a tag prints in a Word file. */
function tagText(tag: string, scope: Scope): unknown {
  const body = tag.trim();
  if (body === "this") return undefined;
  const block = /^(if|unless|each)\s+(.+)$/.exec(body);
  if (block) {
    const value = scope[block[2].trim()] ?? EMPTY_VALUE;
    if (block[1] === "each") return value.items ?? (value.text ? [value.text] : []);
    // #unless is an inverted section: shown when this is false.
    return value.truthy;
  }
  const token = parseTag(body);
  if (token.kind === "sign") return `[${signLabel(token.role, token.signer)}]`;
  if (token.kind === "value")
    return applyExpr(token.expr, scope[token.expr.path] ?? EMPTY_VALUE);
  return "";
}

/** Fills a Word template. Values are escaped by docxtemplater. */
export function fillDocx(bytes: Uint8Array, scope: Scope): Uint8Array {
  const doc = new Docxtemplater(new PizZip(bytes), {
    delimiters: { start: "{{", end: "}}" },
    paragraphLoop: true,
    linebreaks: true,
    modules: [closingTags()],
    nullGetter: () => "",
    parser: (tag: string) => ({
      get: (scopeItem: unknown) => {
        if (tag.trim() === "this") return typeof scopeItem === "string" ? scopeItem : "";
        return tagText(tag, scope);
      },
    }),
  });
  doc.render({});
  return doc.getZip().generate({ type: "uint8array", compression: "DEFLATE" });
}

/**
 * Renames `answer.from` to `answer.to` in a Word file's tags where Word
 * kept the tag in one piece. Returns null when nothing changed.
 */
export function renameInDocx(
  bytes: Uint8Array,
  from: string,
  to: string,
): Uint8Array | null {
  const zip = openDocx(bytes);
  if (!zip) return null;
  const escaped = from.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pattern = new RegExp(
    `(\\{\\{[^}<]*?)\\banswer\\.${escaped}(?![A-Za-z0-9_])`,
    "g",
  );
  let changed = false;
  for (const name of textParts(zip)) {
    const xml = zip.file(name)?.asText() ?? "";
    const next = xml.replace(pattern, `$1answer.${to}`);
    if (next !== xml) {
      zip.file(name, next);
      changed = true;
    }
  }
  return changed ? zip.generate({ type: "uint8array", compression: "DEFLATE" }) : null;
}

/** Plain text of a filled document, for checks in tests. */
export function docxText(bytes: Uint8Array): string {
  const zip = openDocx(bytes);
  return zip ? docxParagraphs(zip).join("\n") : "";
}
