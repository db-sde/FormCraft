import type { QuestionV1 } from "@/domains/forms/schema/v1";

/** Never focused by themselves, on any device: focusing them opens a
 * picker or a list (bug list HF-61). */
const OPENS_A_PICKER = new Set<string>([
  "date",
  "time",
  "datetime",
  "date_range",
  "dropdown",
  "booking",
]);

/** A phone or tablet: a finger, not a mouse. */
export function touchScreen(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(pointer: coarse)").matches
  );
}

/**
 * Whether a question's field may take focus as it appears (bug list
 * HF-61). Never on a touch screen, where it pops the keyboard or a
 * picker before they've read the question, and never for a field that
 * opens a picker or a list. Desktop text fields keep it.
 */
export function mayAutoFocus(question: Pick<QuestionV1, "type" | "settings">): boolean {
  if (touchScreen()) return false;
  if (OPENS_A_PICKER.has(question.type)) return false;
  const layout = (question.settings as { layout?: string } | undefined)?.layout;
  return !(question.type === "multi_select" && layout === "dropdown");
}

/**
 * The label a phone keyboard's Enter key shows (bug list HF-62): Next
 * while another field follows, Done on the last of several, Send when
 * the only field is the form's last step. A long text box's Enter makes
 * a new line on a touch screen, so it says so.
 */
export function enterKeyFor(field: {
  textarea: boolean;
  touch: boolean;
  index: number;
  count: number;
  lastStep: boolean;
}): "enter" | "done" | "next" | "send" {
  if (field.textarea) return field.touch ? "enter" : "done";
  if (field.index < field.count - 1) return "next";
  if (field.count > 1) return "done";
  return field.lastStep ? "send" : "next";
}
