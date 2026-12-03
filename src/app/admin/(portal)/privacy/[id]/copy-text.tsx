"use client";

import { useSyncExternalStore } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";

const subscribe = () => () => {};

/**
 * A ready-made message to send, shown and copied with one click. `{when}`
 * in the text becomes `when` in the viewer's time zone, named, like every
 * other time in the portal (QA AR1-11/22); UTC until the browser takes over.
 */
export function CopyText({
  label,
  text,
  when,
}: {
  label: string;
  text: string;
  when?: string;
}) {
  const isClient = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  const date = when ? new Date(when) : null;
  const stamp = date
    ? date.toLocaleString(isClient ? undefined : "en-US", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZoneName: "short",
        ...(isClient ? {} : { timeZone: "UTC" }),
      })
    : "";
  const shown = text.replaceAll("{when}", stamp);
  return (
    <div className="flex flex-col gap-2">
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
