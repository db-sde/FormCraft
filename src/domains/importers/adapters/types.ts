import type { ImportedForm } from "@/domains/forms/import/build";
import type { SourceResponse } from "../answers";
import type { Http } from "../http";

/** A form in the owner's account, for the list to tick from. */
export type SourceFormSummary = {
  id: string;
  name: string;
  questions: number | null;
  responses: number | null;
};

/** Something the review lists that isn't a question (a rule, a note). */
export type ExtraItem = {
  kind: "logic" | "setting" | "response";
  ref: string;
  result: "imported" | "changed" | "skipped";
  label: string;
  note: string;
};

export type LoadedForm = {
  form: ImportedForm;
  /** Extra review lines (rules not imported, listed one by one). */
  items: ExtraItem[];
  /** Ids → labels the response pages need (choices, rows). */
  lookup: Record<string, string>;
  /** Formstack's encrypted forms: responses can't come. */
  encrypted?: boolean;
  /** Responses the tool says the form has, if it says. */
  responseCount?: number | null;
};

/** Where paging stopped; each tool's own shape. */
export type PageCursor = Record<string, string | number | null>;

export type ResponsePage = {
  rows: SourceResponse[];
  /** null: no more pages. */
  next: PageCursor | null;
};

export type ApiAdapter = {
  listForms(http: Http): Promise<SourceFormSummary[]>;
  loadForm(http: Http, formId: string): Promise<LoadedForm>;
  /** One page of completed responses, oldest first where the API allows.
   * `since` (sync): only responses submitted after this instant. */
  responses(
    http: Http,
    formId: string,
    cursor: PageCursor | null,
    lookup: Record<string, string>,
    since?: string | null,
  ): Promise<ResponsePage>;
};

// Small readers shared by the parsers.
export type Obj = Record<string, unknown>;
export const obj = (v: unknown): Obj =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {};
export const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
export const str = (v: unknown): string =>
  typeof v === "string" ? v : typeof v === "number" ? String(v) : "";
export const num = (v: unknown): number | null => {
  const n =
    typeof v === "number" ? v : typeof v === "string" && v !== "" ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};
export const truthy = (v: unknown): boolean =>
  v === true || v === 1 || v === "1" || v === "true" || v === "Yes" || v === "yes";
