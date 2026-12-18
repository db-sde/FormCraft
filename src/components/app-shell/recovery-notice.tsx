"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { dismissRecoveryNoticeAction } from "@/app/(auth)/two-factor/actions";

/** After signing in with a recovery code (bug list HF-01): how many are
 * left, more strongly when it's one or none, with a way to make more. */
export function RecoveryNotice({ left }: { left: number }) {
  const [open, setOpen] = useState(true);
  const [, start] = useTransition();
  if (!open) return null;
  const low = left <= 1;
  return (
    <div
      role="status"
      className={
        low
          ? "mx-4 mt-4 flex items-start gap-3 rounded-sm border border-[var(--alert-error-border)] bg-[var(--alert-error-bg)] px-3 py-2.5 text-[13.5px] text-[var(--alert-error-fg)] sm:mx-8"
          : "mx-4 mt-4 flex items-start gap-3 rounded-sm border border-[var(--alert-warning-border)] bg-[var(--alert-warning-bg)] px-3 py-2.5 text-[13.5px] text-[var(--alert-warning-fg)] sm:mx-8"
      }
    >
      <p className="flex-1">
        You used a recovery code.{" "}
        {left === 0 ? (
          <b>You have no recovery codes left.</b>
        ) : low ? (
          <b>You have 1 recovery code left.</b>
        ) : (
          <>You have {left} left.</>
        )}{" "}
        <Link
          href="/settings?tab=account"
          className="font-medium underline underline-offset-4"
        >
          {low ? "Make new recovery codes now" : "Make new recovery codes"}
        </Link>
      </p>
      <button
        type="button"
        aria-label="Close"
        className="shrink-0 rounded p-0.5 hover:opacity-80"
        onClick={() => {
          setOpen(false);
          start(() => dismissRecoveryNoticeAction());
        }}
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}
