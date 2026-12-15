"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import type { ReportBrand } from "@/domains/reports/load";
import {
  checkReportCodeAction,
  sendReportCodeAction,
  unlockReportAction,
} from "./actions";

/** The step before a password or emails-list report (P2 spec 9). */
export function ReportGate({
  slug,
  access,
  title,
  brand,
}: {
  slug: string;
  access: "password" | "emails";
  title: string;
  brand: ReportBrand;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);

  const run = (
    task: () => Promise<{ ok: boolean; message?: string }>,
    after?: () => void,
  ) =>
    start(async () => {
      setError(null);
      const result = await task();
      if (!result.ok) setError(result.message ?? "Something went wrong.");
      else {
        if (result.message) setNote(result.message);
        after?.();
      }
    });

  const field =
    "fc-focus h-11 w-full rounded-[10px] border bg-white px-3 text-[15px] outline-none";
  const button =
    "fc-focus h-11 w-full rounded-[10px] text-[15px] font-semibold text-white disabled:opacity-60";

  return (
    <main className="grid min-h-dvh place-items-center bg-[#f6f4f1] p-6">
      <div className="bg-card flex w-full max-w-sm flex-col gap-4 rounded-[18px] border p-6">
        <div className="flex items-center gap-3">
          <span
            aria-hidden
            className="grid size-10 flex-none place-items-center rounded-[10px] font-bold text-white"
            style={{ background: brand.accent }}
          >
            {brand.initials}
          </span>
          <h1 className="text-[17px] leading-snug font-bold">{title}</h1>
        </div>

        {access === "password" ? (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              run(
                () => unlockReportAction(slug, password),
                () => router.refresh(),
              );
            }}
          >
            <label className="flex flex-col gap-1.5 text-[14px] font-medium">
              Password
              <input
                type="password"
                autoComplete="current-password"
                required
                maxLength={200}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={field}
              />
            </label>
            <button
              type="submit"
              disabled={pending}
              className={button}
              style={{ background: brand.accent }}
            >
              Open the report
            </button>
          </form>
        ) : (
          <form
            className="flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault();
              if (!sent)
                run(
                  () => sendReportCodeAction(slug, email),
                  () => setSent(true),
                );
              else
                run(
                  () => checkReportCodeAction(slug, email, code),
                  () => router.refresh(),
                );
            }}
          >
            <p className="text-muted-foreground text-[13.5px]">
              This report is shared with a list of people. Enter your email to get a
              one-time code.
            </p>
            <label className="flex flex-col gap-1.5 text-[14px] font-medium">
              Email
              <input
                type="email"
                autoComplete="email"
                required
                maxLength={320}
                value={email}
                readOnly={sent}
                onChange={(e) => setEmail(e.target.value)}
                className={field}
              />
            </label>
            {sent && (
              <label className="flex flex-col gap-1.5 text-[14px] font-medium">
                6-digit code
                <input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  className={field}
                />
              </label>
            )}
            <button
              type="submit"
              disabled={pending}
              className={button}
              style={{ background: brand.accent }}
            >
              {sent ? "Open the report" : "Send me a code"}
            </button>
            {sent && (
              <button
                type="button"
                className="text-muted-foreground text-[13px] underline"
                onClick={() => {
                  setSent(false);
                  setCode("");
                  setNote(null);
                }}
              >
                Use another email
              </button>
            )}
          </form>
        )}
        {note && !error && (
          <p role="status" className="text-[13.5px]">
            {note}
          </p>
        )}
        {error && (
          <p role="alert" className="text-[13.5px] text-[var(--destructive,#b42318)]">
            {error}
          </p>
        )}
      </div>
    </main>
  );
}
