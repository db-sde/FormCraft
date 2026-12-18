"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { buttonClass } from "@/components/admin/ui";
import { useRefreshThenToast } from "../use-refresh-then-toast";
import { showStaffError } from "../staff-error";
import { handleSiteSubmissionAction } from "../../actions";

/** Marks a website message handled, or open again. */
export function HandleButton({ id, handled }: { id: string; handled: boolean }) {
  const refreshThen = useRefreshThenToast();
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      className={buttonClass(handled ? "ghost" : "secondary", "sm")}
      onClick={() =>
        start(async () => {
          const result = await handleSiteSubmissionAction({ id, handled: !handled });
          if (result.ok) refreshThen(handled ? "Marked open." : "Marked handled.");
          else if (result.why) showStaffError(result);
          else toast.error(result.error);
        })
      }
    >
      {pending ? "Saving…" : handled ? "Mark open" : "Mark handled"}
    </button>
  );
}
