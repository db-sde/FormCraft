/**
 * A form paused by Haikuform staff (admin_pause_form, migration 102):
 * it takes no responses until staff resume it. The database refuses
 * them; this is the message its owners see.
 */
export function pausedNotice(message: string | null | undefined): string {
  const extra = message?.trim() ? ` ${message.trim()}` : "";
  return `Haikuform has paused this form: it isn't taking responses, and visitors see that it isn't available.${extra} Contact Haikuform support to sort it out.`;
}
