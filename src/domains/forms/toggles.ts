import type { QuestionV1 } from "./schema/v1";

/**
 * Switch and checkbox (P1 spec 16).
 *
 * A switch is a yes/no shown as one on/off switch. Off is a real answer:
 * untouched it saves false (as a "save" default, spec 15), and a required
 * one has to be on.
 *
 * A checkbox is one box to tick. The browser sends `true`; the server
 * stores its own record of the tick, the record below: the text as
 * shown and when (the response already names the form version), named as
 * the API and webhooks give it: `{ value: true, agreed_text, agreed_at }`.
 * Unticked is no answer.
 */

export type CheckboxRecord = { value: true; agreed_text: string; agreed_at: string };

// Deliberately not a type guard: narrowing would drop yes/no from the
// "not a switch" branch.
export function isSwitch(question: Pick<QuestionV1, "type" | "settings">): boolean {
  return (
    question.type === "yes_no" &&
    (question.settings as { display?: string }).display === "switch"
  );
}

/** Whether a checkbox answer is ticked: `true` from the browser or the
 * server's record. */
export function isTicked(value: unknown): boolean {
  if (value === true) return true;
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    (value as { value?: unknown }).value === true
  );
}

/** The record of a checkbox answer, when there is one. */
export function checkboxRecord(value: unknown): CheckboxRecord | null {
  if (!isTicked(value) || value === true) return null;
  const v = value as Partial<CheckboxRecord>;
  return {
    value: true,
    agreed_text: typeof v.agreed_text === "string" ? v.agreed_text : "",
    agreed_at: typeof v.agreed_at === "string" ? v.agreed_at : "",
  };
}

/** The text next to a checkbox: its own, or the question's title. */
export function checkboxText(
  question: Extract<QuestionV1, { type: "checkbox" }>,
): string {
  return question.settings.text?.trim() || question.label;
}

/** The server's record of a tick: only "ticked" comes from the browser;
 * the text and the time are its own. */
export function normalizeCheckbox(
  question: Extract<QuestionV1, { type: "checkbox" }>,
  value: unknown,
  now: Date = new Date(),
): CheckboxRecord | null | undefined {
  // Unticked (the browser sends false) clears a tick saved earlier: the
  // database drops a null answer.
  if (!isTicked(value)) return value === undefined ? undefined : null;
  // A tick saved earlier (autosave, finish later) comes back with its
  // time and keeps it, if it's a real time that isn't in the future.
  const earlier = Date.parse(checkboxRecord(value)?.agreed_at ?? "");
  const at =
    Number.isFinite(earlier) && earlier <= now.getTime()
      ? new Date(earlier).toISOString()
      : now.toISOString();
  return { value: true, agreed_text: checkboxText(question), agreed_at: at };
}

/** How a yes/no's two answers read: "On" and "Off" for a switch. */
export function yesNoLabels(question: Pick<QuestionV1, "type" | "settings">): {
  yes: string;
  no: string;
} {
  const s = question.settings as { yesLabel?: string; noLabel?: string };
  if (isSwitch(question)) return { yes: "On", no: "Off" };
  return { yes: s.yesLabel || "Yes", no: s.noLabel || "No" };
}

export const CHECKBOX_REQUIRED_MESSAGE = "Please tick this box to go on";
export const SWITCH_REQUIRED_MESSAGE = "Turn this on to go on.";
