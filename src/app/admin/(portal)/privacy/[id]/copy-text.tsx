"use client";

import { toast } from "sonner";
import { Button } from "@/components/ui/button";

/** A ready-made message to send, shown and copied with one click. */
export function CopyText({ label, text }: { label: string; text: string }) {
  return (
    <div className="flex flex-col gap-2">
      <pre className="bg-background max-h-56 overflow-y-auto rounded-sm border p-3 text-xs [overflow-wrap:anywhere] whitespace-pre-wrap">
        {text}
      </pre>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="self-start"
        onClick={() => {
          void navigator.clipboard?.writeText(text);
          toast.success("Copied.");
        }}
      >
        {label}
      </Button>
    </div>
  );
}
