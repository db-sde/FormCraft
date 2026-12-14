"use client";

import { useState } from "react";
import Link from "next/link";
import { cn } from "cn";
import { publicFormUrl } from "@/components/forms/live-link-actions";
import { ShareQr } from "@/components/forms/share-popover";

/** The ways to send a live form's link (screen 06c). */
export function LiveShareButtons({
  formId,
  slug,
  title,
}: {
  formId: string;
  slug: string;
  title: string;
}) {
  const url = publicFormUrl(slug);
  const [qr, setQr] = useState(false);
  const pill =
    "fc-focus border-input bg-card hover:bg-accent flex h-10 items-center rounded-[10px] border px-4 text-[14px] font-semibold";
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2.5">
        <a
          className={pill}
          href={`https://wa.me/?text=${encodeURIComponent(url)}`}
          target="_blank"
          rel="noreferrer"
        >
          Share in a chat
        </a>
        <a
          className={pill}
          href={`mailto:?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(url)}`}
        >
          Email it
        </a>
        <button
          type="button"
          aria-expanded={qr}
          className={cn(pill, qr && "bg-accent")}
          onClick={() => setQr((on) => !on)}
        >
          Get QR code
        </button>
        <Link className={pill} href={`/forms/${formId}/share?embed=1`}>
          Embed on a website
        </Link>
      </div>
      {qr && (
        <div className="border-border flex w-fit flex-col items-center gap-3 rounded-[14px] border p-3">
          <ShareQr slug={slug} />
        </div>
      )}
    </div>
  );
}
