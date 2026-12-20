import { z } from "zod";
import {
  CONTACT_FIELD_LABELS,
  CONTACT_FIELDS,
  type ContactField,
  type QuestionType,
} from "@/domains/forms/schema/question-types";
import { DocTemplateSettings } from "@/domains/doc-templates/settings";

/**
 * Fillable PDFs (P3 spec 30): the fields of an uploaded PDF, what fills
 * each of them, and the template's settings. Pure: used by the server
 * (upload, filling, "Make a form") and the mapper in the browser.
 *
 * Coordinates are PDF points with the origin at the page's bottom left,
 * as in the file: rect = [x, y, width, height]. Pages count from 0.
 */

export const FIELD_KINDS = [
  "text",
  "checkbox",
  "radio",
  "dropdown",
  "list",
  "signature",
  "date",
] as const;
export type FieldKind = (typeof FIELD_KINDS)[number];

/** What an owner can draw on a page. */
export const DRAWN_KINDS = ["text", "checkbox", "date", "signature"] as const;
export type DrawnKind = (typeof DRAWN_KINDS)[number];

export const MAX_FIELDS = 300;
export const MAX_PDF_BYTES = 20 * 1024 * 1024;
export const MAX_PDF_PAGES = 50;
export const FILL_TIMEOUT_MS = 30_000;

const Rect = z.tuple([z.number(), z.number(), z.number().min(0), z.number().min(0)]);
export type Rect = z.infer<typeof Rect>;

export const PdfField = z.object({
  /** Stable: the PDF's own field name for built-in fields, "d_…" for drawn. */
  id: z.string().min(1).max(200),
  /** The field's full name in the PDF ("applicant_name"); a label for drawn. */
  pdfName: z.string().min(1).max(200),
  kind: z.enum(FIELD_KINDS),
  page: z.number().int().min(0),
  rect: Rect,
  /** Other boxes of the same field (a radio group's buttons, a copy on
   * another page). */
  more: z.array(z.object({ page: z.number().int().min(0), rect: Rect })).optional(),
  drawn: z.boolean().default(false),
  /** Radio, dropdown and list: the PDF's own option values. */
  options: z.array(z.string().max(200)).max(200).optional(),
  /** A comb field: one character per box. */
  combCells: z.number().int().min(1).max(100).optional(),
  maxLength: z.number().int().min(1).optional(),
  multiline: z.boolean().optional(),
  /** The field's tooltip text (TU), used as the question title. */
  tooltip: z.string().max(300).optional(),
  /** A date format the PDF sets for the field ("dd/mm/yyyy"). */
  dateFormat: z.string().max(40).optional(),
});
export type PdfField = z.infer<typeof PdfField>;

export const META_SOURCES = [
  "response.number",
  "response.date",
  "form.title",
  "workspace.name",
] as const;
export type MetaSource = (typeof META_SOURCES)[number];
export const META_LABELS: Record<MetaSource, string> = {
  "response.number": "Response number",
  "response.date": "Response date",
  "form.title": "Form title",
  "workspace.name": "Workspace name",
};

export const LinkSource = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("question"),
    questionId: z.string().min(1).max(100),
    /** One part of a contact question (its name, email, phone or
     * company), so each can fill its own field (bug list HF-104). */
    part: z.enum(CONTACT_FIELDS).optional(),
  }),
  z.object({ kind: z.literal("meta"), key: z.enum(META_SOURCES) }),
  z.object({ kind: z.literal("fixed"), text: z.string().max(500) }),
  z.object({ kind: z.literal("empty") }),
]);
export type LinkSource = z.infer<typeof LinkSource>;

/** Where a question's value is kept for filling: by question, and by
 * question and part for a contact question's parts. */
export function answerKey(questionId: string, part?: ContactField): string {
  return part ? `${questionId}#${part}` : questionId;
}

export const FONT_SIZES = [6, 7, 8, 9, 10, 11, 12, 13, 14] as const;

export const PdfLink = z.object({
  source: LinkSource,
  /** "auto" starts at 10 pt and shrinks to 6 pt to fit. */
  fontSize: z.union([z.literal("auto"), z.number().int().min(6).max(14)]).default("auto"),
  align: z.enum(["left", "center", "right"]).default("left"),
  caps: z.boolean().default(false),
  /** Checkbox: ticked when the answer equals this ("Yes"). */
  checkedWhen: z.string().max(200).optional(),
  /** Radio, dropdown, list: PDF option -> the answer that picks it (an
   * option's label, as the respondent sees it). */
  optionMap: z.record(z.string().max(200), z.string().max(200)).optional(),
  /** Auto-link's guess, shown with "Check" until the owner accepts it. */
  guessed: z.boolean().optional(),
});
export type PdfLink = z.infer<typeof PdfLink>;
export type PdfLinks = Record<string, PdfLink>;

export function parseLinks(raw: unknown): PdfLinks {
  if (!raw || typeof raw !== "object") return {};
  const out: PdfLinks = {};
  for (const [id, value] of Object.entries(raw as Record<string, unknown>)) {
    const parsed = PdfLink.safeParse(value);
    if (parsed.success) out[id] = parsed.data;
  }
  return out;
}

export function parseFields(raw: unknown): PdfField[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((f) => {
    const parsed = PdfField.safeParse(f);
    return parsed.success ? [parsed.data] : [];
  });
}

/** A template's settings: spec 29's, without "output" (always a PDF),
 * plus flattening and the note on a form made from the PDF. */
export const PdfTemplateSettings = DocTemplateSettings.omit({ output: true }).extend({
  /** Fields become plain text; off keeps them editable. */
  flatten: z.boolean().default(true),
  /** "This form fills in …" at the top of the form (a form made from it). */
  showNote: z.boolean().default(false),
});
export type PdfTemplateSettings = z.infer<typeof PdfTemplateSettings>;

export function parsePdfSettings(raw: unknown): PdfTemplateSettings {
  const parsed = PdfTemplateSettings.safeParse(raw ?? {});
  return parsed.success ? parsed.data : PdfTemplateSettings.parse({});
}

// --- which answers fit which fields --------------------------------------------

const TEXT_LIKE: ReadonlySet<QuestionType> = new Set<QuestionType>([
  "short_text",
  "long_text",
  "email",
  "phone",
  "url",
  "number",
  "date",
  "time",
  "datetime",
  "date_range",
  "single_select",
  "multi_select",
  "dropdown",
  "yes_no",
  "rating",
  "opinion_scale",
  "slider",
  "address",
  "contact_info",
  "checkbox",
  "consent",
  "ranking",
  "booking",
  "products",
]);
/** Comb fields hold a short code ("Only short text, number and choice
 * answers can fill this field"). */
const COMB_FIT: ReadonlySet<QuestionType> = new Set<QuestionType>([
  "short_text",
  "number",
  "phone",
  "single_select",
  "dropdown",
  "date",
]);
const CHOICE_FIT: ReadonlySet<QuestionType> = new Set<QuestionType>([
  "single_select",
  "multi_select",
  "dropdown",
  "yes_no",
  "short_text",
  "rating",
  "opinion_scale",
]);
const CHECK_FIT: ReadonlySet<QuestionType> = new Set<QuestionType>([
  "yes_no",
  "checkbox",
  "consent",
  "single_select",
  "multi_select",
  "dropdown",
  "short_text",
]);

/** Whether a question's answer can fill a field. File uploads never can. */
export function questionFits(
  field: Pick<PdfField, "kind" | "combCells">,
  type: QuestionType,
): boolean {
  switch (field.kind) {
    case "text":
      return field.combCells ? COMB_FIT.has(type) : TEXT_LIKE.has(type);
    case "date":
      return type === "date" || type === "datetime" || type === "short_text";
    case "checkbox":
      return CHECK_FIT.has(type);
    case "radio":
    case "dropdown":
    case "list":
      return CHOICE_FIT.has(type);
    case "signature":
      return type === "signature";
  }
}

export function fitHint(field: Pick<PdfField, "kind" | "combCells">): string {
  if (field.kind === "signature") return "Only a signature answer can fill this field.";
  if (field.kind === "text" && field.combCells)
    return "Only short text, number and choice answers can fill this field.";
  if (field.kind === "date") return "Only date answers can fill this field.";
  if (field.kind === "checkbox" || field.kind === "radio" || field.kind === "dropdown")
    return "Only choice, yes/no and short text answers can fill this field.";
  return "File uploads and signatures can't fill a text field.";
}

// --- names ------------------------------------------------------------------------

/** "applicant_name" -> "Applicant name"; "dateOfBirth" -> "Date of birth". */
export function readableName(name: string): string {
  const last = name.split(".").pop() ?? name;
  const words = last
    .replace(/\[\d+\]$/g, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[_\-.]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
  if (!words) return "Field";
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A field's question title: its tooltip, else its name made readable. */
export function titleFor(field: Pick<PdfField, "tooltip" | "pdfName">): string {
  const tip = field.tooltip?.replace(/\s+/g, " ").trim();
  return (tip || readableName(field.pdfName)).slice(0, 200);
}

const FILLER = new Set([
  "applicant",
  "applicants",
  "candidate",
  "candidates",
  "student",
  "students",
  "your",
  "my",
  "the",
  "of",
  "a",
  "an",
  "enter",
  "please",
  "field",
  "txt",
  "text",
  "fld",
]);

/** Groups of words that mean the same field. */
const CONCEPTS: [string, string[]][] = [
  ["name", ["name", "full name", "fullname", "applicant name", "your name"]],
  ["first_name", ["first name", "firstname", "given name", "fname"]],
  ["last_name", ["last name", "lastname", "surname", "family name", "lname"]],
  ["dob", ["dob", "date of birth", "birth date", "birthdate", "birthday"]],
  ["email", ["email", "e mail", "email address", "mail", "email id"]],
  [
    "phone",
    [
      "phone",
      "mobile",
      "telephone",
      "tel",
      "cell",
      "contact number",
      "mobile number",
      "phone number",
      "mobile no",
      "phone no",
    ],
  ],
  ["pin", ["pin", "pin code", "pincode", "postal code", "postcode", "zip", "zip code"]],
  ["address", ["address", "street address", "residential address", "home address"]],
  ["city", ["city", "town"]],
  ["state", ["state", "province", "region"]],
  ["country", ["country", "nationality"]],
  ["gender", ["gender", "sex"]],
  ["signature", ["signature", "sign"]],
  ["date", ["date", "today", "signed on"]],
  [
    "guardian",
    [
      "guardian",
      "guardian name",
      "parent",
      "parent name",
      "father name",
      "parent or guardian",
    ],
  ],
  ["school", ["school", "school name", "institution", "college", "college name"]],
  [
    "company",
    ["company", "company name", "organisation", "organization", "employer", "business"],
  ],
];

function words(text: string): string[] {
  return text
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .toLowerCase()
    .replace(/'s\b/g, "")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** What a field or title means ("e-mail" and "email_id" are "email"),
 * when it's one of the common ones. */
export function concept(text: string): string | null {
  const plain = words(text).join(" ");
  const trimmed = words(text)
    .filter((w) => !FILLER.has(w))
    .join(" ");
  for (const [id, phrases] of CONCEPTS) {
    if (phrases.includes(plain) || phrases.includes(trimmed)) return id;
  }
  return null;
}

function similarity(a: string, b: string): number {
  const x = new Set(words(a).filter((w) => !FILLER.has(w)));
  const y = new Set(words(b).filter((w) => !FILLER.has(w)));
  if (!x.size || !y.size) return 0;
  let both = 0;
  for (const w of x) if (y.has(w)) both += 1;
  return both / (x.size + y.size - both);
}

export type LinkableQuestion = {
  id: string;
  type: QuestionType;
  title: string;
  /** Its tag key (spec 29), like full_name. */
  key: string;
  /** A contact question's parts: auto-link matches each on its own. */
  parts?: ContactField[];
};

/** A question, or one part of a contact question, that a field can take. */
type Candidate = {
  q: LinkableQuestion;
  part?: ContactField;
  type: QuestionType;
  title: string;
  key: string;
};

/** A contact question offers its parts, each like its own question: its
 * name a short text, its email an email (bug list HF-104). */
function candidates(questions: LinkableQuestion[]): Candidate[] {
  return questions.flatMap((q): Candidate[] => {
    if (q.type !== "contact_info" || !q.parts?.length)
      return [{ q, type: q.type, title: q.title, key: q.key }];
    return q.parts.map((part) => ({
      q,
      part,
      type: part === "email" ? "email" : part === "phone" ? "phone" : "short_text",
      title: CONTACT_FIELD_LABELS[part],
      key: part,
    }));
  });
}

/**
 * Auto-link (no AI): matches each field not yet linked to the question
 * whose title or tag key means the same ("applicant_name" -> "Full name"
 * by the key full_name), when exactly one question matches best and its
 * answer fits. Guesses are marked to check; links the owner made are
 * never touched. Returns the new links only.
 */
export function autoLink(
  fields: PdfField[],
  questions: LinkableQuestion[],
  existing: PdfLinks,
): PdfLinks {
  const guesses: PdfLinks = {};
  const used = new Set(
    Object.values(existing).flatMap((l) =>
      l.source.kind === "question" ? [answerKey(l.source.questionId, l.source.part)] : [],
    ),
  );
  const options = candidates(questions);
  for (const field of fields) {
    if (existing[field.id]) continue;
    const name = field.tooltip ? `${field.pdfName} ${field.tooltip}` : field.pdfName;
    const fieldConcept =
      concept(field.pdfName) ?? (field.tooltip ? concept(field.tooltip) : null);
    let best: { c: Candidate; score: number } | null = null;
    let tie = false;
    for (const c of options) {
      if (used.has(answerKey(c.q.id, c.part)) || !questionFits(field, c.type)) continue;
      const qConcept = concept(c.key) ?? concept(c.title);
      let score = Math.max(similarity(name, c.title), similarity(field.pdfName, c.key));
      if (fieldConcept && qConcept === fieldConcept) score = Math.max(score, 0.95);
      if (words(field.pdfName).join("_") === c.key) score = 1;
      if (score < 0.6) continue;
      if (!best || score > best.score) {
        best = { c, score };
        tie = false;
      } else if (score === best.score) {
        tie = true;
      }
    }
    if (!best || tie) continue;
    used.add(answerKey(best.c.q.id, best.c.part));
    guesses[field.id] = {
      source: {
        kind: "question",
        questionId: best.c.q.id,
        ...(best.c.part ? { part: best.c.part } : {}),
      },
      fontSize: "auto",
      align: "left",
      caps: false,
      guessed: true,
      ...(field.kind === "checkbox" ? { checkedWhen: "Yes" } : {}),
    };
  }
  return guesses;
}

/** Why a guess was made, for the right panel. */
export function guessReason(field: PdfField, q: LinkableQuestion): string {
  if (
    words(field.pdfName).join("_") === q.key ||
    concept(q.key) === concept(field.pdfName)
  )
    return `Auto-link matched this by the tag key ${q.key}.`;
  return `Auto-link matched this to the question "${q.title}".`;
}

// --- values ------------------------------------------------------------------------

/** One line: line breaks joined with ", ". */
export function singleLine(text: string): string {
  return text
    .split(/\r?\n+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .join(", ");
}

/** A date (YYYY-MM-DD) in the field's format; DD/MM/YYYY by default. */
export function formatPdfDate(iso: string, format?: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!m) return iso;
  const [, y, mo, d] = m;
  const pattern = (format || "dd/mm/yyyy").toLowerCase();
  const months = [
    "Jan",
    "Feb",
    "Mar",
    "Apr",
    "May",
    "Jun",
    "Jul",
    "Aug",
    "Sep",
    "Oct",
    "Nov",
    "Dec",
  ];
  return pattern.replace(/yyyy|yy|mmmm|mmm|mm|m|dd|d/g, (token) => {
    switch (token) {
      case "yyyy":
        return y;
      case "yy":
        return y.slice(2);
      case "mmmm":
      case "mmm":
        return months[Number(mo) - 1] ?? mo;
      case "mm":
        return mo;
      case "m":
        return String(Number(mo));
      case "dd":
        return d;
      default:
        return String(Number(d));
    }
  });
}

/** A comb field's characters: one per box, at most the box count. */
export function combChars(text: string, cells: number): string[] {
  return [...text.replace(/\s+/g, "")].slice(0, cells);
}

/** The PDF option an answer picks, if any. */
export function pickOption(
  link: Pick<PdfLink, "optionMap">,
  options: readonly string[],
  answer: { text: string; items?: string[] },
): string | null {
  const given = answer.items?.length ? answer.items : [answer.text];
  const map = link.optionMap ?? {};
  for (const option of options) {
    const wanted = map[option] ?? option;
    if (given.some((g) => g.trim().toLowerCase() === wanted.trim().toLowerCase()))
      return option;
  }
  return null;
}

/** Whether a checkbox is ticked by an answer. */
export function isChecked(
  link: Pick<PdfLink, "checkedWhen">,
  answer: { text: string; items?: string[]; truthy: boolean },
): boolean {
  const wanted = (link.checkedWhen ?? "").trim().toLowerCase();
  if (!wanted) return answer.truthy;
  if (answer.items?.some((i) => i.trim().toLowerCase() === wanted)) return true;
  return answer.text.trim().toLowerCase() === wanted;
}

// --- order and summary -------------------------------------------------------------

/** Page order, then top to bottom, then left to right (rows within 4 pt). */
export function readingOrder<T extends Pick<PdfField, "page" | "rect">>(
  fields: T[],
): T[] {
  return [...fields].sort((a, b) => {
    if (a.page !== b.page) return a.page - b.page;
    const topA = a.rect[1] + a.rect[3];
    const topB = b.rect[1] + b.rect[3];
    if (Math.abs(topA - topB) > 4) return topB - topA;
    return a.rect[0] - b.rect[0];
  });
}

/** Linked = anything but "Not linked" (an empty choice is a decision too). */
export function linkedCount(fields: PdfField[], links: PdfLinks): number {
  return fields.filter((f) => links[f.id]).length;
}

/** The kind label in the field list: "Text", "Comb 6", "Radio 3". */
export function kindLabel(field: PdfField): string {
  if (field.kind === "text" && field.combCells) return `Comb ${field.combCells}`;
  const names: Record<FieldKind, string> = {
    text: "Text",
    checkbox: "Checkbox",
    radio: "Radio",
    dropdown: "Dropdown",
    list: "List",
    signature: "Signature",
    date: "Date",
  };
  const base = names[field.kind];
  return field.options?.length && field.kind !== "checkbox"
    ? `${base} ${field.options.length}`
    : base;
}
