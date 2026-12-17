"use client";

import { useEffect, useState } from "react";
import { Download, FileText, Loader2 } from "lucide-react";
import type { EndingDocumentLink } from "@/domains/responses/after-submit";

type State =
  | { status: "preparing"; slow: boolean }
  | { status: "ready"; url: string; fileName: string; size: string; format: string }
  | { status: "unavailable" };

/** How long the ending page asks before it stops (the email still comes). */
const GIVE_UP_MS = 120_000;
const SLOW_MS = 20_000;

/**
 * On the ending (P3 spec 29, screen docs-m1): the respondent's document
 * from the owner's template. "Preparing your document…" until it's made,
 * then the download (its link works for 24 hours). Hidden when it can't
 * be made (over the month's limit, failed).
 */
export function EndingDocuments({ documents }: { documents: EndingDocumentLink[] }) {
  return (
    <>
      {documents.map((d) => (
        <EndingDocument key={d.id} doc={d} />
      ))}
    </>
  );
}

function EndingDocument({ doc }: { doc: EndingDocumentLink }) {
  const [state, setState] = useState<State>({ status: "preparing", slow: false });

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const started = Date.now();
    const ask = async () => {
      try {
        const res = await fetch(
          `/api/documents/${doc.id}?t=${encodeURIComponent(doc.token)}`,
          {
            cache: "no-store",
          },
        );
        const json = (await res.json().catch(() => null)) as
          | {
              status: "ready";
              url: string;
              fileName: string;
              size: string;
              format: string;
            }
          | { status: "preparing" | "unavailable" }
          | null;
        if (stopped) return;
        if (json?.status === "ready") {
          setState(json);
          return;
        }
        if (!json || json.status === "unavailable") {
          setState({ status: "unavailable" });
          return;
        }
      } catch {
        // A network blip: ask again.
      }
      if (stopped) return;
      const waited = Date.now() - started;
      if (waited > GIVE_UP_MS) {
        setState({ status: "preparing", slow: true });
        return;
      }
      setState({ status: "preparing", slow: waited >= SLOW_MS });
      timer = setTimeout(ask, waited < 10_000 ? 1500 : 3000);
    };
    void ask();
    return () => {
      stopped = true;
      if (timer) clearTimeout(timer);
    };
  }, [doc.id, doc.token]);

  if (state.status === "unavailable") return null;

  return (
    <section
      aria-label="Your document"
      data-testid="ending-document"
      className="flex w-full max-w-[460px] flex-col gap-3 rounded-(--st-br) border border-(--st-line) p-4 text-left"
    >
      {state.status === "ready" ? (
        <>
          <div className="flex items-center gap-3">
            <FileText aria-hidden className="size-8 shrink-0 text-(--st-muted)" />
            <span className="min-w-0 truncate text-[15px] font-semibold text-(--st-text)">
              {state.fileName}
            </span>
          </div>
          <a
            href={state.url}
            className="inline-flex h-11 items-center justify-center gap-2 rounded-(--st-br) bg-(--st-primary) px-4 text-[15px] font-semibold text-(--st-on-primary)"
          >
            <Download aria-hidden className="size-4" />
            {doc.buttonText} ({state.format.toUpperCase()}, {state.size})
          </a>
          <p className="text-[13px] text-(--st-muted)">
            The link works for 24 hours.
            {doc.emailed ? " A copy is in your confirmation email." : ""}
          </p>
        </>
      ) : (
        <div className="flex items-start gap-3" role="status" aria-live="polite">
          <Loader2
            aria-hidden
            className="mt-0.5 size-5 shrink-0 animate-spin text-(--st-muted)"
          />
          <div className="flex flex-col gap-1">
            <span className="text-[15px] font-semibold text-(--st-text)">
              Preparing your document…
            </span>
            {state.slow && (
              <span className="text-[13px] text-(--st-muted)">
                {doc.emailed
                  ? "It's taking a little longer. We'll email it to you."
                  : "It's taking a little longer. Keep this page open."}
              </span>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
