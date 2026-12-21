/**
 * Trash's plain parts (P1 spec 11), safe for the browser: types, the
 * 30 days and the wording of counts. The server side is `./trash`.
 */

export const TRASH_DAYS = 30;
export const DAY_MS = 86_400_000;
/** Most responses one delete sends to Trash; more must be exported and
 * deleted for good. */
export const MAX_TRASH_RESPONSES = 10_000;
/** Rows the daily job deletes per batch. */
export const PURGE_BATCH = 1000;

export type TrashKind = "form" | "folder" | "responses";

export type TrashItem = {
  id: string;
  kind: TrashKind;
  formId: string | null;
  folderId: string | null;
  name: string;
  /** Responses in it: a form's completed ones (as the forms list counts
   * them), or the ones deleted. */
  responseCount: number;
  /** A form's or folder's unfinished responses, counted apart (bug list
   * HF-45). */
  unfinishedCount: number;
  /** A folder's forms. */
  formCount: number;
  deletedBy: string | null;
  deletedByName: string | null;
  deletedAt: string;
  daysLeft: number;
};

/** Who did it, as Trash shows it. */
export type TrashActor = { userId: string | null; name: string };

/** "26 days left" counts down from 30 to 1; 0 once the job is due. */
export function daysLeft(deletedAt: string, now: Date = new Date()): number {
  const elapsed = Math.floor((now.getTime() - Date.parse(deletedAt)) / DAY_MS);
  return Math.max(0, TRASH_DAYS - Math.max(0, elapsed));
}

/** "3 forms and 14 responses", for the confirmations. */
export function trashSummary(items: TrashItem[]): string {
  let forms = 0;
  let folders = 0;
  let responses = 0;
  for (const item of items) {
    if (item.kind === "form") forms += 1;
    if (item.kind === "folder") {
      folders += 1;
      forms += item.formCount;
    }
    responses += item.responseCount;
  }
  const parts = [
    folders ? plural(folders, "folder") : null,
    forms ? plural(forms, "form") : null,
    responses ? plural(responses, "response") : null,
  ].filter(Boolean) as string[];
  if (parts.length === 0) return "nothing";
  if (parts.length === 1) return parts[0];
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

function plural(n: number, noun: string) {
  return `${n.toLocaleString("en-US")} ${noun}${n === 1 ? "" : "s"}`;
}
