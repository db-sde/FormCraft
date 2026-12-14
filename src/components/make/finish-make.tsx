"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { LogoMark } from "@/components/app-shell/brand";
import { claimDraft } from "./claim-draft";
import { readDraft } from "./make-draft";

/** /make/finish: publishes the browser's draft once, then goes to the
 * live page. With no draft here (another browser, or over 7 days), the
 * dashboard. */
export function FinishMake() {
  const router = useRouter();
  const started = useRef(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const draft = readDraft();
    if (!draft) {
      router.replace("/dashboard");
      return;
    }
    void claimDraft(draft).then(
      (result) =>
        "error" in result ? setError(result.error) : router.replace(result.href),
      () => setError("Couldn't publish your form. Try again."),
    );
  }, [router]);
  return (
    <main className="bg-background flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
      <LogoMark size={40} />
      {error ? (
        <>
          <h1 className="text-[22px] font-bold">Your form isn&apos;t live yet</h1>
          <p role="alert" className="text-muted-foreground max-w-[420px] text-[15px]">
            {error}
          </p>
          <Link
            href="/dashboard"
            className="fc-focus font-bold underline underline-offset-2"
          >
            Go to your forms
          </Link>
        </>
      ) : (
        <p role="status" className="text-muted-foreground text-[15px]">
          Saving and publishing your form…
        </p>
      )}
    </main>
  );
}
