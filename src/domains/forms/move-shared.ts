/**
 * Moving forms (P1 spec 12, part B): words used on the server and in the
 * browser.
 */

/** "Site visit RSVP (moved 10 Dec)": the archive a move leaves behind. */
export function archiveTitle(title: string, at: Date = new Date()): string {
  const day = at.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
  const suffix = ` (moved ${day})`;
  return `${title.slice(0, 200 - suffix.length)}${suffix}`;
}

/** The database's refusals (`public.move_form`). */
export const MOVE_ERRORS: Record<string, string> = {
  not_found: "That form isn't here any more.",
  archived: "Restore the form before moving it.",
  bad_target: "Choose another of your agency's workspaces.",
  not_admin_in_both: "You need to be an admin in both workspaces to move a form.",
  in_experiment: "This form is in a running A/B test. Stop the test first.",
  bad_archive: "Couldn't name the archive. Try again.",
};

export function moveErrorMessage(message: string | undefined): string {
  return (message && MOVE_ERRORS[message]) || "Couldn't move the form. Try again.";
}
