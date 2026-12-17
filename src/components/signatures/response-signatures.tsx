"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PenLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SignatureChip } from "./signature-chip";

type Row = {
  id: string;
  title: string;
  status: string;
  statusLabel: string;
  createdAt: string;
  signed: number;
  total: number;
};

const date = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Kolkata",
  }).format(new Date(iso));

/** A response's signing requests, and "Send for signing" (P3 spec 28). */
export function ResponseSignatures({
  formId,
  responseId,
  rows,
  canSend,
}: {
  formId: string;
  responseId: string;
  rows: Row[];
  canSend: boolean;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function send() {
    setBusy(true);
    setProblem(null);
    const response = await fetch(
      `/api/forms/${formId}/responses/${responseId}/signatures`,
      { method: "POST" },
    );
    const data = (await response.json().catch(() => ({}))) as {
      ok?: boolean;
      requestId?: string;
      message?: string;
    };
    setBusy(false);
    if (!data.ok || !data.requestId) {
      setProblem(data.message ?? "That didn't work.");
      return;
    }
    router.push(`/forms/${formId}/signatures/${data.requestId}`);
  }

  return (
    <section
      aria-label="Signatures"
      className="bg-card flex flex-col gap-3 rounded-xl border p-4"
      data-testid="response-signatures"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-semibold">
          <PenLine className="size-4" /> Signatures
        </h2>
        {canSend && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={send}
            disabled={busy}
          >
            {busy ? "Sending…" : "Send for signing"}
          </Button>
        )}
      </div>
      {rows.length === 0 ? (
        <p className="text-muted-foreground text-sm">Nothing sent for signing yet.</p>
      ) : (
        <ul className="flex flex-col divide-y">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center gap-3 py-2 text-sm">
              <Link
                href={`/forms/${formId}/signatures/${r.id}`}
                className="min-w-0 flex-1 truncate font-medium hover:underline"
              >
                {r.title}
              </Link>
              <span className="text-muted-foreground text-xs">
                {r.signed} of {r.total} signed · {date(r.createdAt)}
              </span>
              <SignatureChip status={r.status} label={r.statusLabel} />
            </li>
          ))}
        </ul>
      )}
      {problem && <p className="text-destructive text-sm">{problem}</p>}
    </section>
  );
}
