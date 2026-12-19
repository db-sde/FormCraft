"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, History } from "lucide-react";
import {
  newEditLinkAction,
  stopEditsAction,
} from "@/app/(form)/forms/[id]/(sections)/responses/records-actions";
import { LocalTime } from "@/components/local-time";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { toast } from "@/lib/toast";

export type VersionEntry = {
  /** The version these changes made (2 = the first edit). */
  version: number;
  at: string;
  by: string;
  changes: { questionId: string; label: string; before: string; after: string }[];
};

export type EditLinkState = "active" | "stopped" | "expired" | "none";

/**
 * Respondent edits on the response page (P2 spec 6): where its edit link
 * stands, a new one or "Stop edits", and the version history — each
 * edit's changed answers, the old one struck through beside the new.
 */
export function ResponseEditsCard({
  formId,
  responseId,
  link,
  expiresAt,
  editsLeft = null,
  maxEdits = null,
  canManage,
  versions,
}: {
  formId: string;
  responseId: string;
  /** Null when the form doesn't offer edits. */
  link: EditLinkState | null;
  expiresAt: string | null;
  /** Edits the respondent has left; null when there's no limit. */
  editsLeft?: number | null;
  maxEdits?: number | null;
  canManage: boolean;
  versions: VersionEntry[];
}) {
  const [pending, start] = useTransition();
  const [issued, setIssued] = useState<{ url: string; expiresAt: string | null } | null>(
    null,
  );
  const [copied, setCopied] = useState(false);
  // "Stop edits" shows at once, not after a reload (HF-85).
  const [stopped, setStopped] = useState(false);
  const router = useRouter();
  if (link === null && versions.length === 0) return null;
  const state: EditLinkState | null = stopped ? "stopped" : link;
  const usedUp = editsLeft === 0;

  const status =
    state === "active"
      ? expiresAt
        ? "Their edit link works until"
        : "Their edit link works while the form is open."
      : state === "stopped"
        ? "Edits stopped."
        : state === "expired"
          ? "Their edit link has expired."
          : state === "none"
            ? "No edit link was sent for this response."
            : null;

  return (
    <section
      data-testid="response-edits"
      className="border-border bg-card flex flex-col gap-3 rounded-lg border px-[18px] py-4"
    >
      <h2 className="text-muted-foreground flex items-center gap-2 text-[11.5px] font-bold tracking-[0.1em] uppercase">
        <History aria-hidden className="size-3.5" />
        Version history
      </h2>
      {status && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
          <span>
            {status}
            {state === "active" && expiresAt && (
              <>
                {" "}
                <LocalTime iso={expiresAt} />.
              </>
            )}
          </span>
          {usedUp && state !== "stopped" && (
            <span className="text-muted-foreground">
              They&apos;ve used all {maxEdits} {maxEdits === 1 ? "edit" : "edits"}, so a
              new link wouldn&apos;t let them change anything.
            </span>
          )}
          {canManage && (
            <span className="flex gap-2">
              {!usedUp && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      const r = await newEditLinkAction(formId, responseId);
                      if (r.ok) {
                        setStopped(false);
                        setIssued({ url: r.url, expiresAt: r.expiresAt });
                        setCopied(false);
                      } else toast.error(r.message);
                    })
                  }
                >
                  {pending && <ButtonSpinner />}
                  New edit link
                </Button>
              )}
              {state === "active" && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      const r = await stopEditsAction(formId, responseId);
                      if (r.ok) {
                        setIssued(null);
                        setStopped(true);
                        router.refresh();
                        toast.success("Edits stopped. Their link no longer works.");
                      } else toast.error(r.message);
                    })
                  }
                >
                  Stop edits
                </Button>
              )}
            </span>
          )}
        </div>
      )}
      {issued && (
        <div className="bg-hover-wash flex flex-col gap-1.5 rounded-md p-3 text-sm">
          <p className="font-semibold">
            New link made. Their old link no longer works. Copy it now: it isn&apos;t
            shown again.
          </p>
          <div className="flex items-center gap-2">
            <input
              readOnly
              value={issued.url}
              aria-label="New edit link"
              onFocus={(e) => e.currentTarget.select()}
              className="border-input bg-field h-9 min-w-0 flex-1 rounded-sm border px-2 text-sm"
            />
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                void navigator.clipboard
                  ?.writeText(issued.url)
                  .then(() => setCopied(true))
              }
            >
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>
        </div>
      )}
      {versions.length === 0 ? (
        <p className="text-muted-foreground text-sm">Not edited.</p>
      ) : (
        <ol className="flex flex-col gap-3">
          {versions.map((v) => (
            <li
              key={v.version}
              className="border-border flex flex-col gap-1.5 border-t pt-3"
            >
              <p className="text-muted-foreground text-xs">
                <LocalTime iso={v.at} /> · {v.by} · version {v.version}
              </p>
              {v.changes.length === 0 ? (
                <p className="text-muted-foreground text-sm">No answers changed.</p>
              ) : (
                <ul className="flex flex-col gap-1">
                  {v.changes.map((c) => (
                    <li key={c.questionId} className="text-sm">
                      <span className="text-muted-foreground">{c.label}: </span>
                      <del className="text-muted-foreground">
                        {c.before || "no answer"}
                      </del>{" "}
                      <span aria-hidden>→</span>
                      <span className="sr-only">changed to</span>{" "}
                      <b>{c.after || "no answer"}</b>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
