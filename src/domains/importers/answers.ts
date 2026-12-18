import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";

/**
 * Past responses (P3 spec 60): each tool's answers are first read into
 * one shape (`SourceAnswer`), then turned into Haikuform's stored values
 * for the question they map to. Anything that doesn't fit, and answers
 * to questions that weren't imported, go into the "Imported extras"
 * hidden field as plain text, so nothing is lost. File answers come in as
 * their original link text, never the file.
 */

export type SourceValue =
  | { kind: "text"; text: string }
  | { kind: "number"; value: number }
  | { kind: "choices"; labels: string[]; other?: string }
  | { kind: "bool"; value: boolean }
  | { kind: "date"; value: string }
  | { kind: "parts"; parts: Record<string, string> }
  | { kind: "grid"; rows: Record<string, string[]> }
  | { kind: "files"; urls: string[] };

export type SourceAnswer = {
  /** The source's question id (as the parser used it for `sourceId`). */
  ref: string;
  /** The question's title in the source, for the extras text. */
  label?: string;
  value: SourceValue;
};

export type SourceResponse = {
  id: string;
  submittedAt: string | null;
  startedAt?: string | null;
  answers: SourceAnswer[];
  hidden?: Record<string, string>;
};

/** The hidden field unmapped answers go into. */
export const EXTRAS_FIELD = "imported_extras";
const MAX_EXTRAS = 20_000;

/** A source value as plain text (for extras and text questions). */
export function valueText(value: SourceValue): string {
  switch (value.kind) {
    case "text":
      return value.text;
    case "number":
      return String(value.value);
    case "choices":
      return [...value.labels, ...(value.other ? [value.other] : [])].join(", ");
    case "bool":
      return value.value ? "Yes" : "No";
    case "date":
      return value.value;
    case "parts":
      return Object.values(value.parts)
        .filter((v) => v.trim() !== "")
        .join(", ");
    case "grid":
      return Object.entries(value.rows)
        .map(([row, cols]) => `${row}: ${cols.join(", ")}`)
        .join("; ");
    case "files":
      return value.urls.join(", ");
  }
}

const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");

function optionIdFor(options: { id: string; label: string }[], label: string) {
  const want = norm(label);
  return options.find((o) => norm(o.label) === want)?.id ?? null;
}

function asNumber(value: SourceValue): number | null {
  if (value.kind === "number") return Number.isFinite(value.value) ? value.value : null;
  const text = valueText(value).replace(/[, ]/g, "");
  if (text === "") return null;
  const n = Number(text);
  return Number.isFinite(n) ? n : null;
}

function asDate(value: SourceValue): string | null {
  const text = valueText(value).trim();
  const iso = /^(\d{4}-\d{2}-\d{2})/.exec(text);
  if (iso) return iso[1];
  const t = Date.parse(text);
  return Number.isFinite(t) ? new Date(t).toISOString().slice(0, 10) : null;
}

const PART_KEYS: Record<string, string[]> = {
  name: ["name", "full name", "first", "first name", "last", "last name"],
  email: ["email", "e-mail"],
  phone: ["phone", "phone number"],
  company: ["company", "organisation", "organization"],
  line1: ["line1", "address", "street", "address line 1", "street address", "addr_line1"],
  line2: ["line2", "address line 2", "addr_line2"],
  city: ["city", "town"],
  state: ["state", "region", "province", "state / province", "state / province / region"],
  postalCode: [
    "postalcode",
    "zip",
    "postal",
    "postal code",
    "zip code",
    "postal / zip code",
  ],
  country: ["country"],
};

/** A stored value for `question`, or null when it doesn't fit (the text
 * then goes to extras). */
export function toAnswerValue(question: QuestionV1, value: SourceValue): unknown {
  const text = valueText(value).trim();
  switch (question.type) {
    case "short_text":
    case "long_text":
    case "email":
    case "phone":
    case "url":
      if (value.kind === "files") return null;
      return text === "" ? null : text.slice(0, 10_000);
    case "number":
    case "rating":
    case "opinion_scale":
    case "slider":
      return asNumber(value);
    case "yes_no": {
      if (value.kind === "bool") return value.value;
      const t = norm(text);
      if (["yes", "true", "1", "y"].includes(t)) return true;
      if (["no", "false", "0", "n"].includes(t)) return false;
      return null;
    }
    case "checkbox":
      if (value.kind === "bool") return value.value ? true : null;
      return text !== "" && !["no", "false", "0"].includes(norm(text)) ? true : null;
    case "date":
      return asDate(value);
    case "single_select":
    case "dropdown": {
      const settings = question.settings as {
        options: { id: string; label: string }[];
        allowOther?: boolean;
      };
      const labels = value.kind === "choices" ? value.labels : [text];
      const other = value.kind === "choices" ? value.other : undefined;
      if (labels.length > 0 && labels[0] !== "") {
        const id = optionIdFor(settings.options, labels[0]);
        if (id) return id;
      }
      const leftover = other ?? labels[0];
      if (leftover && question.type === "single_select" && settings.allowOther) {
        return `other:${leftover.slice(0, 500)}`;
      }
      return null;
    }
    case "multi_select": {
      const settings = question.settings as {
        options: { id: string; label: string }[];
        allowOther?: boolean;
      };
      const labels =
        value.kind === "choices"
          ? value.labels
          : text
              .split(/[,;\n]/)
              .map((s) => s.trim())
              .filter(Boolean);
      const ids: string[] = [];
      const others: string[] = [];
      for (const label of labels) {
        const id = optionIdFor(settings.options, label);
        if (id) ids.push(id);
        else others.push(label);
      }
      if (value.kind === "choices" && value.other) others.push(value.other);
      if (others.length > 0) {
        if (!settings.allowOther) return null;
        ids.push(`other:${others.join(", ").slice(0, 500)}`);
      }
      return ids.length > 0 ? ids : null;
    }
    case "contact_info":
    case "address": {
      if (value.kind !== "parts") return null;
      const out: Record<string, string> = {};
      for (const [key, v] of Object.entries(value.parts)) {
        const k = norm(key);
        const field = Object.entries(PART_KEYS).find(
          ([field, names]) => field.toLowerCase() === k || names.includes(k),
        )?.[0];
        if (!field || !v.trim()) continue;
        // First and last name share the one name field.
        out[field] = out[field] ? `${out[field]} ${v.trim()}` : v.trim();
      }
      return Object.keys(out).length > 0 ? out : null;
    }
    case "matrix": {
      if (value.kind !== "grid") return null;
      const settings = question.settings as {
        rows: { id: string; label: string }[];
        columns: { id: string; label: string }[];
        multiple?: boolean;
      };
      const out: Record<string, string | string[]> = {};
      for (const [rowLabel, cols] of Object.entries(value.rows)) {
        const row = optionIdFor(settings.rows, rowLabel);
        if (!row) return null;
        const colIds = cols.map((c) => optionIdFor(settings.columns, c));
        if (colIds.some((c) => !c)) return null;
        out[row] = settings.multiple ? (colIds as string[]) : (colIds[0] as string);
      }
      return Object.keys(out).length > 0 ? out : null;
    }
    default:
      // File uploads, rankings and the rest: kept as text in extras.
      return null;
  }
}

export type MappedResponse = {
  source_id: string;
  submitted_at: string | null;
  started_at: string | null;
  ending_id: string;
  hidden: Record<string, string>;
  answers: Record<string, unknown>;
};

/** One source response as the row `import_write_responses` takes, with
 * what had to go to extras counted. */
export function mapResponse(
  schema: FormSchemaV1,
  questionIds: Record<string, string>,
  hiddenNames: Record<string, string>,
  response: SourceResponse,
): { row: MappedResponse; files: number; extras: number } {
  const byId = new Map(schema.questions.map((q) => [q.id, q]));
  const answers: Record<string, unknown> = {};
  const extras: string[] = [];
  let files = 0;
  for (const answer of response.answers) {
    if (answer.value.kind === "files") files += answer.value.urls.length;
    const text = valueText(answer.value).trim();
    const question = byId.get(questionIds[answer.ref] ?? "");
    const value = question ? toAnswerValue(question, answer.value) : null;
    if (question && value !== null && value !== undefined) {
      answers[question.id] = value;
      continue;
    }
    if (text !== "") {
      const label = (answer.label || question?.label || answer.ref).trim();
      extras.push(`${label}: ${text}`);
    }
  }
  const hidden: Record<string, string> = {};
  for (const [raw, v] of Object.entries(response.hidden ?? {})) {
    const name = hiddenNames[raw];
    if (name && typeof v === "string" && v !== "") hidden[name] = v.slice(0, 2000);
  }
  if (extras.length > 0) hidden[EXTRAS_FIELD] = extras.join("\n").slice(0, MAX_EXTRAS);
  const ending = schema.endings.find((e) => e.isDefault) ?? schema.endings[0];
  return {
    row: {
      source_id: response.id,
      submitted_at: validInstant(response.submittedAt),
      started_at: validInstant(response.startedAt ?? null),
      ending_id: ending?.id ?? "ending_1",
      hidden,
      answers,
    },
    files,
    extras: extras.length > 0 ? 1 : 0,
  };
}

/** An ISO instant, or null. Times without a zone are read as UTC. */
export function validInstant(value: string | null | undefined): string | null {
  if (!value) return null;
  const text = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/.test(value.trim())
    ? `${value.trim().replace(" ", "T")}Z`
    : value;
  const t = Date.parse(text);
  if (!Number.isFinite(t)) return null;
  // Never in the future: a clock off at the source mustn't reorder things.
  return new Date(Math.min(t, Date.now())).toISOString();
}
