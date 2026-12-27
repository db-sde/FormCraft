import { isChoicePick } from "@/domains/choice-lists/model";
import { formatDateTime as formatMoment, type ZoneOptions } from "@/lib/time/format";
import { ENCRYPTED_TEXT, isEncryptedMarker } from "@/domains/encryption/marker";
import { formatSliderValue } from "@/domains/forms/slider";
import { UPLOAD_ANSWER_TYPES } from "@/domains/forms/schema/question-types";
import type { QuestionV1 } from "@/domains/forms/schema/v1";
import { readableRecall } from "@/domains/logic/recall-pattern";
import {
  ADDRESS_FIELD_LABELS,
  CONTACT_FIELD_LABELS,
} from "@/domains/forms/schema/question-types";
import { displayTime, formatDateTime, parseDateTime } from "@/domains/logic/datetime";
import { isRealDate, shortDate } from "@/domains/forms/date-question";
import {
  CONSENT_KIND_LABELS,
  formatConsent,
  formatDateRange,
} from "@/domains/forms/range-consent";
import {
  entryName,
  entryWord,
  fieldAsQuestion,
  groupEntries,
} from "@/domains/forms/repeat-group";
import {
  describeOrder,
  formatMoney,
  orderFromAnswer,
  quantities,
} from "@/domains/forms/products";
import {
  checkboxRecord,
  checkboxText,
  isSwitch,
  isTicked,
} from "@/domains/forms/toggles";

/**
 * Dates as people read them on screen (phone fixes P3): "15 Jun 1990",
 * "3 Nov 2026, 2:30 PM (UTC+05:30)", not ISO. Only the response table
 * and page use this; exports, integrations and recall keep the ISO
 * forms that spreadsheets and other apps expect. Null for anything else.
 */
function readableDate(
  question: QuestionV1,
  value: unknown,
  /** False: the zone isn't written out (it goes in the hover text). */
  zoneShown = true,
): string | null {
  if (question.type === "date") {
    // The app's own style for the team ("24 Dec 2026"), whatever order
    // the respondent typed it in (retest HF-38).
    return typeof value === "string" && isRealDate(value) ? shortDate(value) : null;
  }
  if (question.type === "datetime") {
    const parts = typeof value === "string" ? parseDateTime(value) : null;
    if (!parts || !isRealDate(parts.date)) return null;
    const zone =
      zoneShown && formatDateTime(value as string).match(/\((UTC[^)]*)\)$/)?.[1];
    return `${shortDate(parts.date)}, ${displayTime(parts.time, question.settings.hourCycle ?? "12")}${zone ? ` (${zone})` : ""}`;
  }
  if (question.type === "date_range") {
    return formatDateRange(question, value, (iso) => shortDate(iso)) || null;
  }
  return null;
}

/** Hover text for a date and time answer shown to its respondent: the
 * same words with the zone they answered in, "5 Jan 2027, 10:30 AM
 * (UTC+05:30)" (round-four list HF-38). Undefined for anything else. */
export function answerZoneTitle(
  question: QuestionV1,
  value: unknown,
): string | undefined {
  if (question.type !== "datetime" || isEncryptedMarker(value)) return undefined;
  return readableDate(question, value) ?? undefined;
}

/** "6 Dec 2026, 9:40 AM" in the viewer's zone when it's known (the zone
 * is theirs, so it isn't written out: retest HF-38); "… UTC" otherwise.
 * The input if it isn't an instant. */
function readableInstant(iso: string, zone?: ZoneOptions): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return iso;
  if (zone?.timeZone) return formatMoment(at, { ...zone, style: "datetime" });
  return `${new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "UTC",
  })
    .format(at)
    .replace(/\b(am|pm)\b/, (m) => m.toUpperCase())} UTC`;
}

function contactRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/**
 * Turns a raw stored answer value (JSON — an option id, a boolean, a
 * number, an array of option ids, an upload reference id, ...) into
 * the human-readable text shown in the response dashboard and CSV
 * export. Both read through this one function so the two never
 * disagree about what an answer "means" — e.g. a multi-select answer
 * is always the joined option *labels*, never raw option ids, in both
 * places (CSV export's "stable multi-choice representation"
 * requirement).
 */
export function formatAnswerValue(
  question: QuestionV1,
  value: unknown,
  context: {
    /** Upload id → the respondent's original file name. */
    uploadNames?: ReadonlyMap<string, string>;
    /** For a screen: times as people read them, in this zone. Exports
     * leave it out and keep ISO 8601 (round-two retest HF-38). */
    zone?: ZoneOptions;
    /** Read back to the respondent (chat, a locked answer on an edit link):
     * dates in the app's style, "5 Jan 2027, 10:30 AM", without the zone
     * (answerZoneTitle has it). Exports leave it out and keep ISO 8601
     * (round-four list HF-38). */
    dateWords?: boolean;
  } = {},
): string {
  if (value === undefined || value === null) return "";
  // Encrypted forms (P3 spec 38): only that there is an answer.
  if (isEncryptedMarker(value)) return ENCRYPTED_TEXT;
  const words = context.dateWords ? readableDate(question, value, false) : null;
  if (words !== null) return words;

  switch (question.type) {
    case "welcome_screen":
    case "statement":
    case "page_break":
      return "";

    case "address": {
      const record = contactRecord(value);
      return question.settings.fields
        .map((field) => record[field])
        .filter((v): v is string => typeof v === "string" && v.trim() !== "")
        .join(", ");
    }

    case "ranking": {
      if (!Array.isArray(value)) return String(value);
      return value
        .map(
          (id, i) =>
            `${i + 1}. ${question.settings.options.find((o) => o.id === id)?.label ?? String(id)}`,
        )
        .join("; ");
    }

    case "matrix": {
      const record = contactRecord(value);
      return question.settings.rows
        .filter((row) => matrixCell(question, record[row.id]) !== "")
        .map((row) => `${row.label}: ${matrixCell(question, record[row.id])}`)
        .join("; ");
    }

    case "datetime":
      return typeof value === "string" ? formatDateTime(value) : String(value);

    case "date_range":
      return formatDateRange(question, value);

    case "consent":
      return formatConsent(
        value,
        context.zone ? (iso) => readableInstant(iso, context.zone) : undefined,
      );

    // "Ticked: I've read the trek safety rules…" (P1 spec 16).
    case "checkbox":
      return isTicked(value)
        ? `Ticked: ${checkboxRecord(value)?.agreed_text || checkboxText(question)}`
        : "";

    // One line per entry, in the order entered (F-56).
    case "repeat_group":
      return groupEntries(value)
        .map((entry, i) => {
          const parts = question.settings.fields
            .map((field) => {
              const shown = formatAnswerValue(
                fieldAsQuestion(question, field, entry.id),
                entry.values[field.id],
                context,
              );
              return shown ? `${field.label}: ${shown}` : "";
            })
            .filter(Boolean);
          return `${entryName(question, i)}: ${parts.join("; ")}`;
        })
        .join("\n");

    case "single_select": {
      if (typeof value === "string" && value.startsWith("other:")) return value.slice(6);
      const option = question.settings.options.find((o) => o.id === value);
      return option?.label ?? String(value);
    }

    case "multi_select": {
      if (!Array.isArray(value)) return String(value);
      return value
        .map((v) => {
          if (typeof v === "string" && v.startsWith("other:")) return v.slice(6);
          return question.settings.options.find((o) => o.id === v)?.label ?? String(v);
        })
        .join("; ");
    }

    case "dropdown": {
      // Dependent dropdowns (P3 spec 57) keep the label they were shown.
      if (isChoicePick(value)) return value.label;
      const option = question.settings.options.find((o) => o.id === value);
      return option?.label ?? String(value);
    }

    case "yes_no":
      if (typeof value !== "boolean") return String(value);
      return value
        ? question.settings.yesLabel || "Yes"
        : question.settings.noLabel || "No";

    case "contact_info": {
      const record = contactRecord(value);
      return question.settings.fields
        .map((field) => record[field])
        .filter((v): v is string => typeof v === "string" && v.trim() !== "")
        .join(" · ");
    }

    case "file_upload":
      if (typeof value !== "string") return "";
      return context.uploadNames?.get(value) ?? "Uploaded file";

    case "signature":
      return typeof value === "string" && value ? "Signed" : "";

    case "media":
      return typeof value === "string" && value
        ? question.settings.kind === "video"
          ? "Video recorded"
          : "Audio recorded"
        : "";

    case "booking":
      return formatBookingAnswer(value);

    case "products":
      return describeOrder(question, value);

    case "slider":
      // "₹25,00,000", "12 years" (P1 spec 4); exports keep the number.
      return typeof value === "number"
        ? formatSliderValue(question.settings, value)
        : String(value);

    case "number":
    case "rating":
    case "opinion_scale":
      return String(value);

    case "date":
    case "short_text":
    case "long_text":
    case "email":
    case "phone":
    case "url":
    default:
      return String(value);
  }
}

/** Label used for a question column in the dashboard/export — the
 * question's own label, falling back to its id so a blank/edited-out
 * label never produces an unlabeled column. A recalled answer reads as
 * the question it recalls (pass the form's questions) rather than its
 * placeholder (QA FC24-17). */
export function questionColumnLabel(
  question: QuestionV1,
  questions: readonly { id: string; label: string }[] = [],
): string {
  return readableRecall(question.label.trim(), questions) || question.id;
}

/** Export columns for a question (CSV, Google Sheets). Most questions
 * are one column; a Contact info block gets one per field so a lead's
 * name, email and phone land in their own spreadsheet columns. */
export function questionColumnLabels(question: QuestionV1): string[] {
  if (question.type === "contact_info") {
    return question.settings.fields.map(
      (field) => `${questionColumnLabel(question)} (${CONTACT_FIELD_LABELS[field]})`,
    );
  }
  if (question.type === "address") {
    return question.settings.fields.map(
      (field) => `${questionColumnLabel(question)} (${ADDRESS_FIELD_LABELS[field]})`,
    );
  }
  if (question.type === "matrix") {
    return question.settings.rows.map(
      (row) => `${questionColumnLabel(question)} (${row.label.trim() || row.id})`,
    );
  }
  // Products: how many of each item, then the order's total.
  if (question.type === "products") {
    return [
      ...question.settings.items.map(
        (item) => `${questionColumnLabel(question)} (${item.label.trim() || item.id})`,
      ),
      `${questionColumnLabel(question)} (Total ${question.settings.currency})`,
    ];
  }
  // A group: one column per field, each entry a line in it (F-56), so
  // the entries line up across the columns.
  if (question.type === "repeat_group") {
    return question.settings.fields.map(
      (field) => `${questionColumnLabel(question)} (${field.label.trim() || field.id})`,
    );
  }
  // A range's dates and length in their own columns (F-58), so a
  // spreadsheet can sort and sum them.
  if (question.type === "date_range") {
    const unit = question.settings.count === "nights" ? "Nights" : "Days";
    return [
      `${questionColumnLabel(question)} (Start)`,
      `${questionColumnLabel(question)} (End)`,
      `${questionColumnLabel(question)} (${unit})`,
    ];
  }
  // Consent evidence (F-62): what was ticked, which notice, and when.
  if (question.type === "consent") {
    const columns = [`${questionColumnLabel(question)} (Accepted)`];
    if (question.settings.optInLabel) {
      columns.push(`${questionColumnLabel(question)} (Opt-in)`);
    }
    columns.push(
      `${questionColumnLabel(question)} (Notice version)`,
      `${questionColumnLabel(question)} (Accepted at)`,
    );
    return columns;
  }
  return [questionColumnLabel(question)];
}

/** One matrix row's answer as its column label(s). */
function matrixCell(
  question: Extract<QuestionV1, { type: "matrix" }>,
  cell: unknown,
): string {
  const label = (id: unknown) =>
    question.settings.columns.find((c) => c.id === id)?.label ?? String(id);
  if (Array.isArray(cell)) return cell.map(label).join(", ");
  return typeof cell === "string" && cell !== "" ? label(cell) : "";
}

/** Cells matching questionColumnLabels(`columnsFrom`) — `columnsFrom`
 * fixes the column layout (the latest version's question), while
 * `question` is the version the response actually answered. */
export function answerCells(
  columnsFrom: QuestionV1,
  question: QuestionV1,
  value: unknown,
  context: { uploadNames?: ReadonlyMap<string, string> } = {},
): string[] {
  // Encrypted forms (P3 spec 38): "Encrypted" in each of its columns.
  if (isEncryptedMarker(value)) {
    return questionColumnLabels(columnsFrom).map(() => ENCRYPTED_TEXT);
  }
  // A slider's cell is its raw number (2500000), not "₹25,00,000", so
  // CSV, Excel and Sheets can sum it (P1 spec 4).
  if (columnsFrom.type === "slider") {
    return [typeof value === "number" && Number.isFinite(value) ? String(value) : ""];
  }
  // P1 spec 16: a checkbox is TRUE or empty; a switch TRUE or FALSE, so a
  // spreadsheet reads them as booleans.
  if (columnsFrom.type === "checkbox") return [isTicked(value) ? "TRUE" : ""];
  if (isSwitch(columnsFrom) && isSwitch(question)) {
    return [typeof value === "boolean" ? (value ? "TRUE" : "FALSE") : ""];
  }
  if (columnsFrom.type === "contact_info" || columnsFrom.type === "address") {
    const record = contactRecord(value);
    return columnsFrom.settings.fields.map((field: string) => {
      const v = record[field];
      return typeof v === "string" ? v : "";
    });
  }
  if (columnsFrom.type === "matrix") {
    const record = contactRecord(value);
    // Labels come from the version answered; the columns, from the latest.
    const answered = question.type === "matrix" ? question : columnsFrom;
    return columnsFrom.settings.rows.map((row) => matrixCell(answered, record[row.id]));
  }
  if (columnsFrom.type === "products") {
    const qty = quantities(value);
    // Quantities per the latest items; the total from the prices the
    // respondent actually saw (the version answered).
    const answered = question.type === "products" ? question : columnsFrom;
    const order = orderFromAnswer(answered, value);
    return [
      ...columnsFrom.settings.items.map((item) =>
        typeof qty[item.id] === "number" ? String(qty[item.id]) : "",
      ),
      order.lines.length ? formatMoney(order.total, order.currency) : "",
    ];
  }
  if (columnsFrom.type === "repeat_group") {
    const entries = groupEntries(value);
    const answered = question.type === "repeat_group" ? question : columnsFrom;
    return columnsFrom.settings.fields.map((field) => {
      const asked = answered.settings.fields.find((f) => f.id === field.id) ?? field;
      return entries
        .map((entry) =>
          formatAnswerValue(
            fieldAsQuestion(answered, asked, entry.id),
            entry.values[field.id],
            context,
          ),
        )
        .join("\n");
    });
  }
  if (columnsFrom.type === "date_range") {
    const parts = contactRecord(value);
    const day = (v: unknown) => (typeof v === "string" ? v : "");
    return [
      day(parts.start),
      day(parts.end),
      typeof parts.days === "number" ? String(parts.days) : "",
    ];
  }
  if (columnsFrom.type === "consent") {
    const parts = contactRecord(value);
    const yesNo = (v: unknown) => (typeof v === "boolean" ? (v ? "Yes" : "No") : "");
    const cells = [yesNo(parts.acknowledged)];
    if (columnsFrom.settings.optInLabel) cells.push(yesNo(parts.optIn));
    cells.push(
      [
        typeof parts.kind === "string" ? CONSENT_KIND_LABELS[parts.kind] : undefined,
        parts.versionLabel,
        parts.version,
      ]
        .filter((v): v is string => typeof v === "string" && v !== "")
        .join(" · "),
      typeof parts.acceptedAt === "string" ? parts.acceptedAt : "",
    );
    return cells;
  }
  return [formatAnswerValue(question, value, context)];
}

/** "Tue, 3 Nov 2026, 14:00 (Europe/London)" — in the zone the
 * respondent picked it in, else UTC. */
export function formatBookingAnswer(value: unknown): string {
  const v = (value ?? {}) as {
    start?: unknown;
    timeZone?: unknown;
    durationMinutes?: unknown;
  };
  if (typeof v.start !== "string") return "";
  const zone = typeof v.timeZone === "string" ? v.timeZone : "UTC";
  // The length, when they chose one (HF-90).
  const length =
    typeof v.durationMinutes === "number" ? `, ${v.durationMinutes} min` : "";
  try {
    return `${new Intl.DateTimeFormat("en-GB", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: zone,
    }).format(new Date(v.start))} (${zone}${length})`;
  } catch {
    return v.start;
  }
}

/** Export columns (CSV and Excel): the answer's own columns, plus a link
 * column after a file or signature (QA FC4-17). The link opens the file
 * for a signed-in teammate. Not used by the Sheets sync, whose column
 * layout existing spreadsheets depend on. */
export function exportColumnLabels(question: QuestionV1): string[] {
  const labels = questionColumnLabels(question);
  return UPLOAD_ANSWER_TYPES.has(question.type)
    ? // The file's name, then where to download it (QA FC17-27).
      [...labels, `${questionColumnLabel(question)} (download link)`]
    : labels;
}

export function exportAnswerCells(
  columnsFrom: QuestionV1,
  question: QuestionV1,
  value: unknown,
  context: { uploadNames?: ReadonlyMap<string, string>; appUrl?: string } = {},
): string[] {
  const cells = answerCells(columnsFrom, question, value, context);
  if (!UPLOAD_ANSWER_TYPES.has(columnsFrom.type)) return cells;
  const link =
    typeof value === "string" && /^[0-9a-f-]{36}$/i.test(value)
      ? `${context.appUrl ?? ""}/api/uploads/${value}`
      : "";
  return [...cells, link];
}

/**
 * A short form of an answer for one table cell (QA FC11-10): a group's
 * count and first values, a consent's outcome and notice. The full
 * answer is in the response itself (answerDetailValue) and the cell's
 * tooltip. Everything else is formatAnswerValue.
 */
export function previewAnswerValue(
  question: QuestionV1,
  value: unknown,
  context: { uploadNames?: ReadonlyMap<string, string> } = {},
): string {
  if (isEncryptedMarker(value)) return ENCRYPTED_TEXT;
  if (question.type === "repeat_group") {
    const entries = groupEntries(value);
    if (entries.length === 0) return "";
    const word = entryWord(question.settings.entryLabel);
    const first = question.settings.fields[0];
    const names = entries
      .map((e) =>
        first
          ? formatAnswerValue(fieldAsQuestion(question, first, e.id), e.values[first.id])
          : "",
      )
      .filter(Boolean);
    const count = `${entries.length} ${entries.length === 1 ? word : /[^aeiou]y$/.test(word) ? `${word.slice(0, -1)}ies` : `${word}s`}`;
    return names.length ? `${count}: ${names.join(", ")}` : count;
  }
  // When is added by the table in the viewer's own time (consentTime).
  if (question.type === "checkbox") return isTicked(value) ? "Ticked" : "";
  if (question.type === "consent") {
    const parts = contactRecord(value);
    if (typeof parts.acknowledged !== "boolean") return "";
    // When is added by the table in the viewer's own time (consentTime).
    return [
      parts.acknowledged ? "Accepted" : "Not accepted",
      typeof parts.versionLabel === "string" ? parts.versionLabel : null,
    ]
      .filter(Boolean)
      .join(" · ");
  }
  // An address on up to three lines, as it's written on an envelope
  // (QA FC11-02): street, then town, region and postcode, then country.
  if (question.type === "address") {
    const r = contactRecord(value);
    const join = (fields: string[], sep: string) =>
      fields
        .map((f) => r[f])
        .filter((v): v is string => typeof v === "string" && v.trim() !== "")
        .join(sep);
    return [
      join(["line1", "line2"], ", "),
      join(["city", "state", "postalCode"], ", "),
      join(["country"], ""),
    ]
      .filter(Boolean)
      .join("\n");
  }
  return readableDate(question, value) ?? formatAnswerValue(question, value, context);
}

/** When a consent answer was recorded (ISO), for the table to show in
 * the viewer's own time zone (QA run 14). */
export function consentTime(question: QuestionV1, value: unknown): string | null {
  // A checkbox's tick has its time too (P1 spec 16).
  if (question.type === "checkbox") {
    const at = checkboxRecord(value)?.agreed_at;
    return at && !Number.isNaN(Date.parse(at)) ? at : null;
  }
  if (question.type !== "consent") return null;
  const at = contactRecord(value).acceptedAt;
  return typeof at === "string" && !Number.isNaN(Date.parse(at)) ? at : null;
}

/**
 * An answer in full, for the response page (QA FC11-02 / FC11-10): an
 * address as one labelled line per part (it is stored part by part, and
 * exported in a column each), a consent record with every detail.
 */
export function answerDetailValue(
  question: QuestionV1,
  value: unknown,
  context: { uploadNames?: ReadonlyMap<string, string>; zone?: ZoneOptions } = {},
): string {
  if (isEncryptedMarker(value)) return ENCRYPTED_TEXT;
  if (question.type === "address") {
    const record = contactRecord(value);
    return question.settings.fields
      .filter((field) => typeof record[field] === "string" && record[field] !== "")
      .map((field) => `${ADDRESS_FIELD_LABELS[field]}: ${record[field] as string}`)
      .join("\n");
  }
  // What they agreed to, word for word, and when (P1 spec 16).
  if (question.type === "checkbox") {
    if (!isTicked(value)) return "";
    const record = checkboxRecord(value);
    const lines = ["Ticked", `Text: ${record?.agreed_text || checkboxText(question)}`];
    if (record?.agreed_at)
      lines.push(`Recorded: ${readableInstant(record.agreed_at, context.zone)}`);
    return lines.join("\n");
  }
  if (question.type === "consent") {
    const parts = contactRecord(value);
    if (typeof parts.acknowledged !== "boolean") return "";
    const lines = [parts.acknowledged ? "Accepted" : "Not accepted"];
    if (question.settings.optInLabel) {
      lines.push(
        `Opt-in (${question.settings.optInLabel}): ${parts.optIn ? "yes" : "no"}`,
      );
    }
    if (typeof parts.kind === "string")
      lines.push(`Kind: ${CONSENT_KIND_LABELS[parts.kind] ?? parts.kind}`);
    if (typeof parts.versionLabel === "string")
      lines.push(`Version: ${parts.versionLabel}`);
    if (typeof parts.version === "string") lines.push(`Wording code: ${parts.version}`);
    if (typeof parts.acceptedAt === "string")
      lines.push(`Recorded: ${readableInstant(parts.acceptedAt, context.zone)}`);
    return lines.join("\n");
  }
  return readableDate(question, value) ?? formatAnswerValue(question, value, context);
}
