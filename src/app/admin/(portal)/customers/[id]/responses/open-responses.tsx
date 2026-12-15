"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ReasonField } from "@/components/admin/confirm-dialog";
import { buttonClass } from "@/components/admin/ui";
import { openResponsesAction } from "../../../../actions";

/** The reason form: a ticket number and why, before any answers show. */
export function OpenResponses({ workspaceId }: { workspaceId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [reason, setReason] = useState("");
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const result = await openResponsesAction({ workspaceId, reason });
          if (!result.ok) toast.error(result.error);
          else router.refresh();
        });
      }}
    >
      <p className="text-sm">
        Opening this workspace&apos;s responses lasts an hour. The customer sees it in
        their audit log, with your reason.
      </p>
      <ReasonField
        value={reason}
        onChange={setReason}
        label="Reason, with the ticket number"
        placeholder="Ticket 4821: answers missing from their Sheets export"
      />
      <button
        type="submit"
        disabled={pending || reason.trim().length < 5}
        className={buttonClass("primary")}
      >
        Open responses
      </button>
    </form>
  );
}
