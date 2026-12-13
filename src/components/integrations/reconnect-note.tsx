"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/lib/toast";
import { dismissReconnectNoteAction } from "@/app/(form)/forms/[id]/(sections)/integrations/actions";
import { turnPaymentsBackOnAction } from "@/app/(dashboard)/move-form-actions";
import { Button } from "@/components/ui/button";

/** After a restore from Trash (P1 spec 11) or a move to another
 * workspace (spec 12): which integrations are off, until someone says
 * they've seen it. Payments a move turned off can be turned back on
 * here, into the new workspace's own account. */
export function ReconnectNote({
  formId,
  names,
  movedFrom = null,
  paymentsWaiting = false,
}: {
  formId: string;
  names: string[];
  movedFrom?: string | null;
  paymentsWaiting?: boolean;
}) {
  const router = useRouter();
  const [hidden, setHidden] = useState(false);
  const [paying, startPaying] = useTransition();
  const [pending, start] = useTransition();
  if (hidden) return null;
  return (
    <div
      role="status"
      data-testid="reconnect-note"
      className="flex flex-wrap items-center gap-3 rounded-sm bg-[#FDF3D7] px-3 py-2.5 text-sm text-[#6B4E00]"
    >
      <p className="min-w-0 flex-1">
        {movedFrom && names.length === 0 ? (
          <>Payments went off when this form was moved from {movedFrom}.</>
        ) : movedFrom ? (
          <>
            This form was moved from {movedFrom}, so what belonged to that workspace is
            off. Reconnect each one when you&apos;re ready: <b>{names.join(", ")}</b>.
            Webhooks moved with it, paused.
          </>
        ) : (
          <>
            This form was restored from Trash, so its integrations are off. Reconnect each
            one when you&apos;re ready: <b>{names.join(", ")}</b>.
          </>
        )}
      </p>
      {paymentsWaiting && (
        <Button
          size="sm"
          disabled={paying}
          onClick={() =>
            startPaying(async () => {
              const result = await turnPaymentsBackOnAction(formId).catch(() => null);
              if (result?.ok) {
                toast.success("Payments are on, into this workspace's account.");
                router.refresh();
              } else toast.error(result?.message ?? "Couldn't turn payments on.");
            })
          }
        >
          Turn payments back on
        </Button>
      )}
      <Button
        size="sm"
        variant="outline"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const result = await dismissReconnectNoteAction(formId);
            if (result.ok) setHidden(true);
          })
        }
      >
        Got it
      </Button>
    </div>
  );
}
