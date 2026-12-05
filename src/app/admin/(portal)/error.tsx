"use client";

import { useEffect } from "react";
import * as Sentry from "@sentry/nextjs";
import Link from "next/link";
import { Card, buttonClass } from "@/components/admin/ui";

/** A page that failed inside the portal (admin handoff §7): the sidebar
 * and header stay, with a way to retry and the error id for support. */
export default function PortalError({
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
    <Card role="alert" className="flex flex-col items-start gap-3 p-6">
      <h1 className="text-2xl font-bold text-[#17181C]">This page didn&apos;t load</h1>
      <p className="max-w-[60ch] text-sm text-[#3D4048]">
        Something went wrong on our side. Try again; if your session ended, sign in again.
      </p>
      {error.digest && (
        <p className="text-[13px] text-[#5E626B]">Error ID: {error.digest}</p>
      )}
      <span className="flex flex-wrap gap-2.5">
        <button type="button" className={buttonClass("primary")} onClick={reset}>
          Try again
        </button>
        <Link href="/admin" className={buttonClass()}>
          Back to Home
        </Link>
      </span>
    </Card>
  );
}
