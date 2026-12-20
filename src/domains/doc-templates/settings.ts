import { z } from "zod";
import { Condition } from "@/domains/forms/schema/logic-model";

/** What owners and respondents see when a document fails for a technical
 * reason (bug list HF-101): the details go to the error log only. */
export const DOCUMENT_FAILED = "Document failed. Try again.";

/** The technical messages documents made before HF-101 stored. */
const RAW_ERROR =
  /^(The PDF printer didn't start|Couldn't store the document|Couldn't make the document)/;

/** A document's stored error as an owner should see it. */
export function shownDocumentError(error: string): string {
  return RAW_ERROR.test(error) ? DOCUMENT_FAILED : error;
}

/**
 * A document template's settings (P3 spec 29). Stored as JSON on
 * document_templates; anything missing or unreadable falls back to the
 * defaults below, so an old row never breaks a submit.
 */

export const DOC_TRIGGERS = ["every", "matching", "manual"] as const;
export type DocTrigger = (typeof DOC_TRIGGERS)[number];

export const DOC_OUTPUTS = ["pdf", "docx", "both"] as const;
export type DocOutput = (typeof DOC_OUTPUTS)[number];

export const DEFAULT_FILE_NAME = "{{form.title}} {{response.number}}";
export const DEFAULT_BUTTON_TEXT = "Download your document";

export const DocTemplateSettings = z.object({
  /** "On every new response", "Only responses that match", "Only by hand".
   * ("Only from an automation" comes with spec 27.) */
  trigger: z.enum(DOC_TRIGGERS).default("every"),
  condition: Condition.optional(),
  /** DOCX and both: Word templates only. */
  output: z.enum(DOC_OUTPUTS).default("pdf"),
  fileName: z.string().trim().max(120).default(DEFAULT_FILE_NAME),
  respondentDownload: z.boolean().default(false),
  buttonText: z.string().trim().max(60).default(DEFAULT_BUTTON_TEXT),
  attachConfirmation: z.boolean().default(false),
  attachOwner: z.boolean().default(false),
  drive: z.boolean().default(false),
  /** A subfolder per day ({{response.date}}) in the Drive folder. */
  driveByDate: z.boolean().default(false),
  remakeOnEdit: z.boolean().default(true),
});
export type DocTemplateSettings = z.infer<typeof DocTemplateSettings>;

export function parseDocSettings(raw: unknown): DocTemplateSettings {
  const parsed = DocTemplateSettings.safeParse(raw ?? {});
  return parsed.success ? parsed.data : DocTemplateSettings.parse({});
}

export const PAGE_SIZES = ["A4", "Letter"] as const;
export const DocPage = z.object({
  size: z.enum(PAGE_SIZES).default("A4"),
  marginMm: z.number().int().min(0).max(50).default(18),
  /** "Page 1 of 2" in the footer. */
  pageNumbers: z.boolean().default(true),
  /** One line of text above every page, and below it (tags allowed). */
  header: z.string().trim().max(200).default(""),
  footer: z.string().trim().max(200).default(""),
});
export type DocPage = z.infer<typeof DocPage>;

export function parseDocPage(raw: unknown): DocPage {
  const parsed = DocPage.safeParse(raw ?? {});
  return parsed.success ? parsed.data : DocPage.parse({});
}

/** Which formats a template makes. */
export function formatsFor(kind: "html" | "docx", output: DocOutput): ("pdf" | "docx")[] {
  if (kind === "html") return ["pdf"];
  if (output === "both") return ["pdf", "docx"];
  return [output];
}

/** Limits from the spec. */
export const HTML_MAX_BYTES = 200 * 1024;
export const DOCX_MAX_BYTES = 10 * 1024 * 1024;
export const MAX_PAGES = 50;
export const RENDER_TIMEOUT_MS = 60_000;
/** Attachments above this many bytes in one email become links. */
export const ATTACH_MAX_BYTES = 10 * 1024 * 1024;
/** Link lifetimes: the ending page's, and an email's. */
export const ENDING_LINK_MS = 24 * 60 * 60_000;
export const EMAIL_LINK_SECONDS = 7 * 24 * 60 * 60;
/** Retries after a failure: 1, 5 and 30 minutes, then failed. */
export const RETRY_MINUTES = [1, 5, 30] as const;
/** How long an over-limit document waits for room in the month. */
export const OVER_LIMIT_DAYS = 7;

/**
 * A file name from its pattern, already filled: unsafe characters become
 * "-", at most 120 characters, never empty, with the extension added.
 */
export function safeFileName(filled: string, ext: "pdf" | "docx"): string {
  const base = filled
    .replace(/[\u0000-\u001f\u007f]/g, "")
    .replace(/[\\/:*?"<>|]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^\.+/, "")
    .slice(0, 120)
    .trim();
  return `${base || "Document"}.${ext}`;
}

/** "84 KB", "1.2 MB". */
export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Why a picked file can't be a Word template, checked as it's picked
 * (bug list HF-103): the picker's filter is only a suggestion, so "All
 * files" lets anything through. The server checks again on Save.
 */
export function wordFileProblem(file: { name: string; size: number }): string | null {
  if (/\.docm$/i.test(file.name))
    return "Files with macros (.docm) can't be used. Save it as .docx.";
  if (!/\.docx$/i.test(file.name)) return "Upload a Word file (.docx).";
  if (file.size > 10 * 1024 * 1024) return "The file is over 10 MB.";
  return null;
}
