"use client";

import { useEffect, useState } from "react";
import { Download, FileText, FileWarning, Loader2 } from "lucide-react";
import type { EndingDocumentLink } from "@/domains/responses/after-submit";

type State =
  | { status: "preparing"; stage: "first" | "slow" | "late" }
  | { status: "ready"; url: string; fileName: string; size: string; format: string }
  | { status: "failed" }
  | { status: "unavailable" };

/** How long the ending page keeps asking (a late document still shows). */
const GIVE_UP_MS = 120_000;
const SLOW_MS = 20_000;
/** After this, or once an attempt has failed, it says it couldn't make it
 * yet and how they'll get it (bug list HF-101): never "keep this page
 * open" for good. */
const LATE_MS = 60_000;

/**
 * On the ending (P3 spec 29, screen docs-m1): the respondent's document
 * from the owner's template. "Preparing your document…" until it's made,
 * then the download (its link works for 24 hours). After a minute, or
 * once an attempt fails, it says so: emailed when it's ready if the
 * confirmation carries it, else to reload later. Hidden when the form is
 * over the month's limit.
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
  const [state, setState] = useState<State>({ status: "preparing", stage: "first" });

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const started = Date.now();
    let late = false;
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
          | { status: "preparing"; retrying?: boolean }
          | { status: "failed" | "unavailable" }
          | null;
        if (stopped) return;
        if (json?.status === "ready") {
          setState(json);
          return;
        }
        if (json?.status === "failed") {
          setState({ status: "failed" });
          return;
        }
        if (!json || json.status === "unavailable") {
          setState({ status: "unavailable" });
          return;
        }
        if (json.status === "preparing" && json.retrying) late = true;
      } catch {
        // A network blip: ask again.
      }
      if (stopped) return;
      const waited = Date.now() - started;
      if (waited >= LATE_MS) late = true;
      setState({
        status: "preparing",
        stage: late ? "late" : waited >= SLOW_MS ? "slow" : "first",
      });
      if (waited > GIVE_UP_MS) return;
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
      ) : state.status === "failed" || state.stage === "late" ? (
        <div className="flex items-start gap-3" role="status" aria-live="polite">
          <FileWarning aria-hidden className="mt-0.5 size-5 shrink-0 text-(--st-muted)" />
          <div className="flex flex-col gap-1">
            <span className="text-[15px] font-semibold text-(--st-text)">
              {"We couldn't make your document."}
            </span>
            <span className="text-[13px] text-(--st-muted)">
              {state.status === "failed"
                ? "Ask whoever sent you this form for a copy."
                : doc.emailed
                  ? "We'll email it to you when it's ready."
                  : "Reload this page in a few minutes to try again."}
            </span>
          </div>
        </div>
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
            {state.stage === "slow" && (
              <span className="text-[13px] text-(--st-muted)">
                {"It's taking a little longer."}
              </span>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
