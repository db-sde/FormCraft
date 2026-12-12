"use client";

import { useState, useTransition } from "react";
import { dismissReconnectNoteAction } from "@/app/(form)/forms/[id]/(sections)/integrations/actions";
import { Button } from "@/components/ui/button";

/** After a restore from Trash (P1 spec 11): which integrations came back
 * turned off, until someone says they've seen it. */
export function ReconnectNote({ formId, names }: { formId: string; names: string[] }) {
  const [hidden, setHidden] = useState(false);
  const [pending, start] = useTransition();
  if (hidden) return null;
  return (
    <div
      role="status"
      data-testid="reconnect-note"
      className="flex flex-wrap items-center gap-3 rounded-sm bg-[#FDF3D7] px-3 py-2.5 text-sm text-[#6B4E00]"
    >
      <p className="min-w-0 flex-1">
        This form was restored from Trash, so its integrations are off. Reconnect each one
        when you&apos;re ready: <b>{names.join(", ")}</b>.
      </p>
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
