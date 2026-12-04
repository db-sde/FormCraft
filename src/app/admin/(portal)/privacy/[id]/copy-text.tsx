"use client";

import { useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useZonedStamp } from "@/components/local-time";

/**
 * A ready-made message to send, shown and copied with one click. `{when}`
 * in the text becomes `when` in the viewer's time zone, named, like every
 * other time in the portal (QA AR1-11/22, RT2-01). With `fill`, a box
 * above it fills `{fill}` in the text, "[fill in]" while it's empty.
 */
export function CopyText({
  label,
  text,
  when,
  fill,
}: {
  label: string;
  text: string;
  when?: string;
  fill?: { label: string; placeholder: string };
}) {
  const stamp = useZonedStamp(when);
  const [filled, setFilled] = useState("");
  const fillId = useId();
  const shown = text
    .replaceAll("{when}", stamp)
    .replaceAll("{fill}", filled.trim() || "[fill in]");
  return (
    <div className="flex flex-col gap-2">
      {fill && (
        <>
          <label htmlFor={fillId} className="text-sm font-semibold">
            {fill.label}
          </label>
          <Textarea
            id={fillId}
            value={filled}
            onChange={(e) => setFilled(e.target.value)}
            placeholder={fill.placeholder}
            maxLength={1000}
            rows={3}
          />
        </>
      )}
      <pre className="bg-background max-h-56 overflow-y-auto rounded-sm border p-3 text-xs [overflow-wrap:anywhere] whitespace-pre-wrap">
        {shown}
      </pre>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="self-start"
        onClick={() => {
          void navigator.clipboard?.writeText(shown);
          toast.success("Copied.");
        }}
      >
        {label}
      </Button>
    </div>
  );
}
