"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { SystemPage } from "@/components/shared/system-page";

/** The staff portal's own error page (QA AR1-18): staff wording and links,
 * not the customer app's "Go to your forms". */
export default function StaffError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
    Sentry.captureException(error, { tags: { surface: "staff_portal" } });
  }, [error]);

  return (
    <SystemPage
      glyph="!"
      title="Something went wrong"
      body="The staff portal hit an error. Try again; if your session ended, sign in again."
      actions={
        <>
          <Button onClick={reset} className="shadow-card h-11 px-[18px]">
            Try again
          </Button>
          <Button asChild variant="outline" className="h-11 px-[18px] font-semibold">
            <Link href="/admin">Staff home</Link>
          </Button>
          <Button asChild variant="outline" className="h-11 px-[18px] font-semibold">
            <Link href="/admin/login">Sign in again</Link>
          </Button>
        </>
      }
      code={error.digest ? `Error ID: ${error.digest}` : undefined}
    />
  );
}
