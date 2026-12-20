import { z } from "zod";

/**
 * Custom code and HTML blocks (P2 spec 7): the limits and shapes shared
 * by the builder, the settings panels and the server. Safe for client
 * code.
 *
 * Custom code runs on the form page itself, so it only runs on the
 * workspace's own custom domains (owner's call, 15 Dec 2026), never in
 * the builder, previews, the edit page or Haikuform's own addresses, and
 * its head and body code never load on a form that takes payments.
 * HTML blocks run in a sandboxed frame that can't reach the form.
 */

/** Each custom code box. */
export const CODE_MAX_BYTES = 20 * 1024;
/** One HTML block's code. */
export const HTML_BLOCK_MAX_BYTES = 50 * 1024;
export const MAX_ALLOWED_HOSTS = 30;
/** Answers one HTML block may be sent. */
export const MAX_ANSWERS_IN = 20;
/** Any fixed height from 20px (bug list HF-77: it was 40, and a lower
 * value typed in turned into 400). */
export const BLOCK_MIN_HEIGHT = 20;
export const BLOCK_MAX_HEIGHT = 2000;

/** Pre-filled for a new form or workspace: the common tracking hosts. */
export const DEFAULT_ALLOWED_HOSTS = [
  "googletagmanager.com",
  "connect.facebook.net",
  "snap.licdn.com",
  "static.hotjar.com",
] as const;

/** A plain hostname; its subdomains are allowed too. */
export const HOST_PATTERN = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;

export function byteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

/** "1.2 KB of 50 KB" */
export function sizeLabel(text: string, max: number): string {
  const kb = (n: number) => {
    const value = n / 1024;
    return value < 10 && value % 1 !== 0 ? value.toFixed(1) : String(Math.round(value));
  };
  return `${kb(byteLength(text))} KB of ${kb(max)} KB`;
}

/**
 * What someone typed as a domain, as a plain host: no scheme, path,
 * port, "*." or "www." (subdomains are allowed anyway). Null when it
 * isn't a hostname.
 */
export function normalizeHost(input: string): string | null {
  let host = input.trim().toLowerCase();
  host = host.replace(/^[a-z][a-z0-9+.-]*:\/\//, "");
  host = host.split(/[/?#]/)[0] ?? "";
  host = host.replace(/:\d+$/, "").replace(/\.$/, "");
  host = host.replace(/^\*\./, "").replace(/^www\./, "");
  return host.length <= 253 && HOST_PATTERN.test(host) ? host : null;
}

const codeBox = (label: string) =>
  z
    .string()
    .default("")
    .refine((s) => byteLength(s) <= CODE_MAX_BYTES, {
      message: `${label} can hold up to 20 KB.`,
    });

export const CustomCode = z.object({
  head: codeBox("Code in the page head"),
  bodyEnd: codeBox("Code at the end of the page body"),
  afterSubmit: codeBox("Code after a response is submitted"),
  allowedHosts: z
    .array(z.string().regex(HOST_PATTERN).max(253))
    .max(MAX_ALLOWED_HOSTS, `Up to ${MAX_ALLOWED_HOSTS} domains.`)
    .default([...DEFAULT_ALLOWED_HOSTS]),
  /** A form's own setting: the workspace's code runs on it too. */
  useWorkspaceCode: z.boolean().default(true),
  updatedAt: z.string().optional(),
  updatedBy: z.string().optional(),
});
export type CustomCode = z.infer<typeof CustomCode>;

/** What the settings panels send: the code, hosts and switch. */
export const CustomCodeInput = CustomCode.pick({
  head: true,
  bodyEnd: true,
  afterSubmit: true,
  allowedHosts: true,
  useWorkspaceCode: true,
});
export type CustomCodeInput = z.infer<typeof CustomCodeInput>;

/** A stored value, or null when it's missing or doesn't parse. */
export function readCustomCode(value: unknown): CustomCode | null {
  if (!value || typeof value !== "object") return null;
  const parsed = CustomCode.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function hasCode(
  code: Pick<CustomCode, "head" | "bodyEnd" | "afterSubmit"> | null,
) {
  return (
    !!code && [code.head, code.bodyEnd, code.afterSubmit].some((c) => c.trim() !== "")
  );
}

/** How many code boxes are filled in ("2 tags"). */
export function filledParts(
  code: Pick<CustomCode, "head" | "bodyEnd" | "afterSubmit"> | null,
): number {
  return code
    ? [code.head, code.bodyEnd, code.afterSubmit].filter((c) => c.trim()).length
    : 0;
}

/** The code a form page runs: the workspace's first (when the form uses
 * it), then the form's own; hosts from both. */
export type EffectiveCode = {
  head: string;
  bodyEnd: string;
  afterSubmit: string;
  allowedHosts: string[];
};

export function mergeCode(
  form: CustomCode | null,
  workspace: CustomCode | null,
): EffectiveCode | null {
  const parts = [(form?.useWorkspaceCode ?? true) ? workspace : null, form].filter(
    (p): p is CustomCode => hasCode(p),
  );
  if (parts.length === 0) return null;
  const join = (key: "head" | "bodyEnd" | "afterSubmit") =>
    parts
      .map((p) => p[key].trim())
      .filter(Boolean)
      .join("\n");
  return {
    head: join("head"),
    bodyEnd: join("bodyEnd"),
    afterSubmit: join("afterSubmit"),
    allowedHosts: [...new Set(parts.flatMap((p) => p.allowedHosts))].sort(),
  };
}

/** A host as Content-Security-Policy sources: itself and its subdomains,
 * over HTTPS. */
export function hostSources(hosts: readonly string[]): string[] {
  return hosts
    .filter((h) => HOST_PATTERN.test(h))
    .flatMap((h) => [`https://${h}`, `https://*.${h}`]);
}

// --- HTML blocks ----------------------------------------------------------

/** Question types whose answers are never sent into a block: payments,
 * files, recordings and signatures (and anything that isn't an answer). */
export const NOT_PASSABLE_TYPES: ReadonlySet<string> = new Set([
  "products",
  "booking",
  "file_upload",
  "media",
  "signature",
  "welcome_screen",
  "statement",
  "page_break",
  "repeat_group",
]);

/** Whether a question's answer may be passed into an HTML block. Marked
 * sensitive (shown as dots on the review screen) counts as private. */
export function passableQuestion(question: {
  type: string;
  sensitive?: boolean;
}): boolean {
  return !NOT_PASSABLE_TYPES.has(question.type) && !question.sensitive;
}

/** Messages between a block and the form (both directions). */
export const BLOCK_HEIGHT_MESSAGE = "hk:height";
export const BLOCK_ANSWERS_MESSAGE = "hk:answers";
export const BLOCK_LOG_MESSAGE = "hk:log";

/** The draft path's signed query lasts this long. */
export const PREVIEW_TOKEN_SECONDS = 15 * 60;

/** Why a typed height can't be saved. */
export function heightProblem(value: number): string {
  if (!Number.isFinite(value) || !Number.isInteger(value))
    return `Use a whole number from ${BLOCK_MIN_HEIGHT} to ${BLOCK_MAX_HEIGHT}.`;
  if (value < BLOCK_MIN_HEIGHT) return `Minimum ${BLOCK_MIN_HEIGHT} px.`;
  return `Maximum ${BLOCK_MAX_HEIGHT} px.`;
}
