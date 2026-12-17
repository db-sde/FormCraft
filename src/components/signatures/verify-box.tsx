"use client";

import { useState } from "react";
import { CircleAlert, CircleCheck } from "lucide-react";

type Result =
  | { kind: "match"; sealedAt: string; sha: string }
  | { kind: "none"; sha: string }
  | { kind: "error"; message: string };

const when = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Kolkata",
  }).format(new Date(iso));

/** The verify page's file picker: hashes in the browser, asks by hash. */
export function VerifyBox() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);

  async function check(file: File | undefined) {
    if (!file) return;
    setResult(null);
    if (file.size > 60 * 1024 * 1024) {
      setResult({ kind: "error", message: "That file is too big to be one of ours." });
      return;
    }
    setBusy(true);
    try {
      const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
      const sha = Array.from(new Uint8Array(digest), (b) =>
        b.toString(16).padStart(2, "0"),
      ).join("");
      const response = await fetch("/api/sign/verify", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sha256: sha }),
      });
      const data = (await response.json()) as {
        ok: boolean;
        found?: boolean;
        sealedAt?: string;
        message?: string;
      };
      if (!data.ok)
        setResult({ kind: "error", message: data.message ?? "That check didn't work." });
      else if (data.found && data.sealedAt)
        setResult({ kind: "match", sealedAt: data.sealedAt, sha });
      else setResult({ kind: "none", sha });
    } catch {
      setResult({ kind: "error", message: "That check didn't work. Try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <label className="flex cursor-pointer flex-col items-center gap-1 rounded-[14px] border-2 border-dashed border-[#d8d5cf] px-4 py-8 text-center hover:bg-[#faf9f7]">
        <span className="text-[15px] font-semibold">
          {busy ? "Checking…" : "Choose a PDF"}
        </span>
        <span className="text-[13px] text-[#6b6a66]">or drop it here</span>
        <input
          type="file"
          accept="application/pdf,.pdf"
          aria-label="Signed PDF"
          className="sr-only"
          onChange={(e) => check(e.target.files?.[0])}
        />
      </label>
      {result?.kind === "match" && (
        <div
          className="flex gap-2 rounded-[12px] bg-[#e3f1dd] p-3 text-[14px] text-[#1f4d1c]"
          data-testid="verify-result"
        >
          <CircleCheck className="mt-0.5 size-4 shrink-0" />
          <p>
            <strong>This is the sealed copy.</strong> Haikuform sealed it on{" "}
            {when(result.sealedAt)} IST, and it hasn&apos;t changed since.
          </p>
        </div>
      )}
      {result?.kind === "none" && (
        <div
          className="flex gap-2 rounded-[12px] bg-[#fbe0dc] p-3 text-[14px] text-[#7a1f16]"
          data-testid="verify-result"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" />
          <p>
            <strong>No match.</strong> This file isn&apos;t a copy Haikuform sealed, or it
            was changed after sealing.
          </p>
        </div>
      )}
      {result?.kind === "error" && (
        <p className="text-[13px] text-[#b3261e]">{result.message}</p>
      )}
      {result && result.kind !== "error" && (
        <p className="font-mono text-[11px] break-all text-[#6b6a66]">
          SHA-256 {result.sha}
        </p>
      )}
    </div>
  );
}
