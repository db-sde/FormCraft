"use client";

import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { useViewerZone } from "@/components/local-time";
import { formatDateTime } from "@/lib/time/format";

/**
 * On the ending (P2 spec 6): the respondent's link to change their
 * answers. Shown once; Haikuform keeps no copy it could send again.
 */
export function EditLinkBox({
  url,
  expiresAt,
}: {
  url: string;
  expiresAt: string | null;
}) {
  const [copied, setCopied] = useState(false);
  // The app's one style, "21 Dec 2026, 6:26 AM" (round-two retest HF-38).
  const zone = useViewerZone();
  return (
    <section
      aria-label="Change your answers later"
      data-testid="edit-link"
      className="flex w-full max-w-[460px] flex-col gap-2 rounded-(--st-br) border border-(--st-line) p-4 text-left"
    >
      <p className="text-[15px] font-semibold text-(--st-text)">
        Keep this link to change your answers
      </p>
      <div className="flex items-center gap-2">
        <input
          readOnly
          value={url}
          aria-label="Your edit link"
          onFocus={(e) => e.currentTarget.select()}
          className="h-10 min-w-0 flex-1 rounded-(--st-br) border border-(--st-line) bg-transparent px-3 text-[14px] text-(--st-text)"
        />
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard?.writeText(url).then(() => setCopied(true));
          }}
          className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-(--st-br) border border-(--st-line) px-3 text-[14px] font-semibold text-(--st-text)"
        >
          {copied ? (
            <Check aria-hidden className="size-4" />
          ) : (
            <Copy aria-hidden className="size-4" />
          )}
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <p className="text-[13px] text-(--st-muted)">
        {expiresAt
          ? `It works until ${formatDateTime(expiresAt, { ...zone, style: "datetime" })}. `
          : "It works while the form is open. "}
        Anyone with it can change your response, so keep it private.
      </p>
    </section>
  );
}
