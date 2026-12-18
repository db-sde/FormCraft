"use client";

import { useEffect, useState } from "react";
import { Download, Lock, LockOpen } from "lucide-react";
import type { QuestionV1 } from "@/domains/forms/schema/v1";
import {
  decryptFile,
  isEncryptedFileRef,
  type EncryptedFileRef,
  type Envelope,
} from "@/domains/encryption/crypto";
import {
  answerDetailValue,
  exportAnswerCells,
  exportColumnLabels,
  previewAnswerValue,
} from "@/domains/responses/format";
import { Button } from "@/components/ui/button";
import { toast } from "@/lib/toast";
import { useVault } from "./vault";
import { encryptedExportAction } from "@/app/(form)/forms/[id]/(sections)/encryption-actions";

/**
 * Encrypted forms (P3 spec 38): encrypted answers on the Responses page
 * and a response's page. Each shows a lock until the reader unlocks;
 * then it's decrypted here, in the browser, from the envelope the page
 * was sent.
 */

/** Tells the vault which envelopes this page shows. */
export function VaultEnvelopes({
  envelopes,
}: {
  envelopes: Record<string, Envelope | null>;
}) {
  const vault = useVault();
  const register = vault?.register;
  const key = Object.keys(envelopes).join(",");
  useEffect(() => {
    register?.(envelopes);
    // The ids say whether anything changed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [register, key]);
  return null;
}

function LockedText() {
  return (
    <span className="text-muted-foreground inline-flex items-center gap-1">
      <Lock aria-hidden className="size-3" /> Encrypted
    </span>
  );
}

/** One table cell. */
export function EncryptedCell({
  responseId,
  question,
}: {
  responseId: string;
  question: QuestionV1;
}) {
  const vault = useVault();
  const content = vault?.content(responseId);
  if (!content || content === "locked") return <LockedText />;
  if (content === "failed")
    return <span className="text-muted-foreground">Can&apos;t decrypt</span>;
  const value = content.answers[question.id];
  if (isEncryptedFileRef(value)) return <span>{value.name}</span>;
  const text = previewAnswerValue(question, value);
  return <span data-testid="decrypted-cell">{text || "—"}</span>;
}

/** "4 questions encrypted" and Unlock / Lock, above the table. */
export function VaultBar({ count }: { count: number }) {
  const vault = useVault();
  if (!vault) return null;
  return (
    <div
      className="border-border flex flex-wrap items-center gap-2 rounded-md border px-3 py-2 text-[13px]"
      data-testid="vault-bar"
    >
      <Lock aria-hidden className="size-3.5" />
      <span className="font-semibold">
        {count} {count === 1 ? "question" : "questions"} encrypted
      </span>
      <span className="text-muted-foreground">
        {vault.unlocked
          ? `Unlocked on this device. Relocks after ${vault.relockMinutes} minutes idle.`
          : "Search, filters and sorting skip encrypted answers."}
      </span>
      <span className="ml-auto">
        {vault.unlocked ? (
          <Button size="sm" variant="outline" onClick={vault.lock}>
            <Lock aria-hidden /> Lock
          </Button>
        ) : (
          <Button size="sm" onClick={() => vault.requestUnlock()}>
            <LockOpen aria-hidden /> Unlock
          </Button>
        )}
      </span>
    </div>
  );
}

/** Downloads an encrypted file and opens it here. */
async function openFile(ref: EncryptedFileRef) {
  const res = await fetch(`/api/uploads/${ref.uploadId}`);
  if (!res.ok) throw new Error("download_failed");
  const plain = await decryptFile(await res.arrayBuffer(), ref);
  const url = URL.createObjectURL(new Blob([plain], { type: ref.type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = ref.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export function EncryptedFileButton({ file }: { file: EncryptedFileRef }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={busy}
      onClick={() => {
        setBusy(true);
        openFile(file)
          .catch(() => toast.error("That file couldn't be downloaded and decrypted."))
          .finally(() => setBusy(false));
      }}
    >
      <Download aria-hidden /> {file.name}
    </Button>
  );
}

/** A response's page: each encrypted answer, decrypted once unlocked. */
export function EncryptedAnswers({
  responseId,
  envelope,
  questions,
}: {
  responseId: string;
  envelope: Envelope | null;
  questions: QuestionV1[];
}) {
  const vault = useVault();
  const register = vault?.register;
  useEffect(() => {
    register?.({ [responseId]: envelope });
  }, [register, responseId, envelope]);
  if (!vault) return null;
  const content = vault.content(responseId);
  return (
    <section
      className="border-border flex flex-col gap-3 rounded-md border p-4"
      data-testid="encrypted-answers"
    >
      <div className="flex items-center gap-2">
        <Lock aria-hidden className="size-4" />
        <h3 className="text-sm font-bold">Encrypted answers</h3>
        {!vault.unlocked && (
          <Button size="sm" className="ml-auto" onClick={() => vault.requestUnlock()}>
            <LockOpen aria-hidden /> Unlock
          </Button>
        )}
      </div>
      <dl className="flex flex-col gap-3">
        {questions.map((q) => {
          const value =
            content && content !== "locked" && content !== "failed"
              ? content.answers[q.id]
              : undefined;
          return (
            <div key={q.id} className="flex flex-col gap-0.5">
              <dt className="text-muted-foreground text-[13px] font-semibold">
                {q.label.trim() || "Untitled"}
              </dt>
              <dd className="text-[14.5px] whitespace-pre-line">
                {!content || content === "locked" ? (
                  <LockedText />
                ) : content === "failed" ? (
                  "Can't decrypt with your key."
                ) : isEncryptedFileRef(value) ? (
                  <EncryptedFileButton file={value} />
                ) : (
                  answerDetailValue(q, value) || "—"
                )}
              </dd>
            </div>
          );
        })}
      </dl>
    </section>
  );
}

function csvCell(value: string): string {
  // Spreadsheet formulas are never run from an answer.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/**
 * CSV with the plain answers (spec: "the browser downloads the
 * ciphertext and decrypts before writing the file"), up to 10,000
 * responses. Unlocks first if needed.
 */
export function DecryptedExportButton({
  questions,
  fileName,
}: {
  questions: QuestionV1[];
  fileName: string;
}) {
  const vault = useVault();
  const [busy, setBusy] = useState(false);
  if (!vault?.active) return null;

  async function run() {
    if (!vault) return;
    setBusy(true);
    try {
      const result = await encryptedExportAction(vault.formId);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      const header = [
        "Response ID",
        "Submitted at (UTC)",
        ...questions.flatMap((q) => exportColumnLabels(q)),
      ];
      const lines = [header.map(csvCell).join(",")];
      let failed = 0;
      for (const row of result.rows) {
        let secret: Record<string, unknown> = {};
        if (row.envelope) {
          try {
            secret = (await vault.decrypt(row.envelope as Envelope)).answers;
          } catch {
            failed++;
          }
        }
        const answers = { ...row.answers, ...secret };
        const cells = [
          row.id,
          row.completedAt ? row.completedAt.slice(0, 19).replace("T", " ") : "",
          ...questions.flatMap((q) => {
            const value = answers[q.id];
            if (isEncryptedFileRef(value)) {
              return exportColumnLabels(q).map((_, i) => (i === 0 ? value.name : ""));
            }
            return exportAnswerCells(q, q, value);
          }),
        ];
        lines.push(cells.map((c) => csvCell(String(c ?? ""))).join(","));
      }
      const blob = new Blob(["﻿" + lines.join("\r\n")], {
        type: "text/csv;charset=utf-8",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = fileName;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      if (result.truncated) toast("The newest 10,000 responses were exported.");
      if (failed > 0)
        toast.error(
          `${failed} ${failed === 1 ? "response" : "responses"} couldn't be decrypted with your key.`,
        );
    } catch {
      toast.error("The export couldn't be made. Try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Button
      variant="outline"
      size="sm"
      disabled={busy}
      data-testid="decrypted-export"
      onClick={() => vault.requestUnlock(() => void run())}
    >
      <Download aria-hidden /> Decrypted CSV
    </Button>
  );
}
