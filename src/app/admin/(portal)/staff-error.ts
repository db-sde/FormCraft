"use client";

import { toast } from "sonner";

/**
 * What a portal form does when an action is refused (QA AR1-21). A
 * refusal for want of a fresh authenticator code goes straight to the
 * code page and back here after; an ended session goes to sign-in;
 * anything else is shown as a message.
 */
export function showStaffError(result: { error?: string; why?: string }): void {
  // A plain function for every form (no router to hand in): a full load
  // is fine for leaving the page.
  if (result.why === "step_up_required") {
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign(
      `/admin/two-factor?next=${encodeURIComponent(window.location.pathname)}`,
    );
    return;
  }
  if (result.why === "session_idle" || result.why === "session_expired") {
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.assign("/admin/login?expired=1");
    return;
  }
  toast.error(result.error || "That didn't work. Try again.");
}
