"use client";

import { readableRecall } from "@/domains/logic/recall-pattern";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { cn } from "cn";
import { LogoMark } from "@/components/app-shell/brand";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { BuilderCanvas, type CanvasItem } from "@/components/builder/builder-canvas";
import { PreviewDialog } from "@/components/builder/preview-dialog";
import type { EndingV1, FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";
import { NON_ANSWERABLE_TYPES } from "@/domains/forms/schema/question-types";
import { toast } from "@/lib/toast";
import { noteMakeOpenAction, notePublishPromptAction } from "@/app/make/actions";
import { readDraft, writeDraft, type MakeDraft } from "./make-draft";
import { claimDraft } from "./claim-draft";
import { PublishDialog } from "./publish-dialog";

const TIP_KEY = "haikuform:make-tip-seen";
const noSubscribe = () => () => {};

function article(word: string): string {
  return /^[aeiou]/i.test(word) ? "An" : "A";
}

function lowerFirst(text: string): string {
  return /^[A-Z][a-z]/.test(text) ? text[0].toLowerCase() + text.slice(1) : text;
}

type Selection = { kind: "question" | "ending"; id: string };

/**
 * "Make one like this" (growth flywheel v1, screen 06): the template in a
 * builder with no account. Change the words, preview, then Publish, which
 * asks for sign-up in one step. Until then the draft is kept only in this
 * browser (7 days); nothing reaches the server.
 */
export function MakeBuilder({
  template,
  from,
  src,
  signedIn,
}: {
  template: { slug: string; title: string; schema: FormSchemaV1 };
  from: string | null;
  src: string | null;
  signedIn: boolean;
}) {
  const router = useRouter();
  // A draft from this template kept in this browser picks up where it was.
  const [initial] = useState<MakeDraft>(() => {
    const saved = typeof window === "undefined" ? null : readDraft();
    if (saved && saved.templateSlug === template.slug) return saved;
    return {
      v: 1,
      draftId: crypto.randomUUID(),
      templateSlug: template.slug,
      schema: template.schema,
      savedAt: Date.now(),
    };
  });
  const [schema, setSchema] = useState<FormSchemaV1>(initial.schema);
  const edited = useRef(false);
  const [selection, setSelection] = useState<Selection>(() => ({
    kind: "question",
    id: initial.schema.questions[0]?.id ?? "",
  }));
  const [previewOpen, setPreviewOpen] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const tipSeen = useSyncExternalStore(
    noSubscribe,
    () => {
      try {
        return localStorage.getItem(TIP_KEY) === "1";
      } catch {
        return false;
      }
    },
    () => true,
  );
  const [tipClosed, setTipClosed] = useState(false);

  useEffect(() => {
    void noteMakeOpenAction({ templateSlug: template.slug, from, src }).catch(() => {});
  }, [template.slug, from, src]);

  // Every change is kept in this browser.
  useEffect(() => {
    if (!edited.current) return;
    writeDraft({ ...initial, schema, savedAt: Date.now() });
  }, [schema, initial]);

  const update = (next: FormSchemaV1) => {
    edited.current = true;
    setSchema(next);
  };

  const numbers = useMemo(() => {
    const map = new Map<string, number>();
    for (const q of schema.questions) {
      // Only what takes an answer is numbered (HF-59).
      if (!NON_ANSWERABLE_TYPES.has(q.type)) {
        map.set(q.id, map.size + 1);
      }
    }
    return map;
  }, [schema.questions]);
  const answerable = schema.questions.filter((q) => !NON_ANSWERABLE_TYPES.has(q.type));

  const question =
    selection.kind === "question"
      ? schema.questions.find((q) => q.id === selection.id)
      : undefined;
  const ending =
    selection.kind === "ending"
      ? schema.endings.find((e) => e.id === selection.id)
      : undefined;
  const index = question ? schema.questions.indexOf(question) : -1;
  const item: CanvasItem = question
    ? {
        kind: "question",
        question,
        number: numbers.get(question.id) ?? 0,
        total: numbers.size,
        isLast: index === schema.questions.length - 1,
      }
    : ending
      ? { kind: "ending", ending }
      : { kind: "theme" };

  const publish = async () => {
    // Saved before anything else, so a sign-up round trip finds it.
    const draft = { ...initial, schema, savedAt: Date.now() };
    writeDraft(draft);
    if (!signedIn) {
      setPublishOpen(true);
      void notePublishPromptAction(template.slug).catch(() => {});
      return;
    }
    setPublishing(true);
    const claimed = await claimDraft(draft);
    if ("error" in claimed) {
      setPublishing(false);
      toast.error("Couldn't publish.", { description: claimed.error });
      return;
    }
    router.push(claimed.href);
  };

  // The builder's own label style (round-two retest N-1): "[Your name]"
  // for a pipe, not "…".
  const label = (q: QuestionV1) =>
    readableRecall(q.label?.trim() ?? "", schema.questions) || "Untitled question";
  const endingLabel = (e: EndingV1) =>
    readableRecall(e.title?.trim() ?? "", schema.questions) || "Thank you";
  const listItem = (selected: boolean) =>
    cn(
      "fc-focus flex min-h-10 w-full items-center gap-3 rounded-[10px] px-3 py-2 text-left text-[14px]",
      selected
        ? "bg-secondary text-secondary-foreground font-medium"
        : "hover:bg-hover-wash",
    );

  const tipText = `${article(template.title)} ${lowerFirst(template.title)} template${
    from ? ", like the form you just filled in." : "."
  }`;

  return (
    <div className="bg-background flex min-h-dvh flex-col">
      <header className="bg-card shadow-card m-3 flex h-16 items-center gap-3 rounded-[18px] px-3 sm:m-4 sm:px-4">
        <LogoMark size={34} />
        <input
          aria-label="Form name"
          value={schema.meta.title}
          maxLength={200}
          onChange={(event) =>
            update({ ...schema, meta: { ...schema.meta, title: event.target.value } })
          }
          className="fc-focus min-w-0 flex-1 rounded-[8px] bg-transparent px-1 text-[16px] font-bold sm:max-w-[320px]"
        />
        <span
          data-testid="make-not-saved"
          className="bg-muted text-muted-foreground hidden shrink-0 rounded-full px-2.5 py-1 text-[12px] font-semibold sm:inline"
        >
          Not saved yet
        </span>
        <div className="ml-auto flex shrink-0 gap-2">
          <Button variant="outline" onClick={() => setPreviewOpen(true)}>
            Preview
          </Button>
          <Button onClick={() => void publish()} disabled={publishing}>
            {publishing && <ButtonSpinner />}
            Publish
          </Button>
        </div>
      </header>

      <div className="flex min-h-0 flex-1 gap-4 px-3 pb-3 sm:px-4 sm:pb-4">
        <nav
          aria-label="Questions"
          className="bg-card shadow-card hidden w-[280px] shrink-0 flex-col gap-1 overflow-auto rounded-[18px] p-4 md:flex"
        >
          <p className="text-muted-foreground px-1 pb-2 text-[12px] font-bold tracking-wide">
            QUESTIONS
          </p>
          {schema.questions.map((q) => (
            <button
              key={q.id}
              type="button"
              aria-current={selection.id === q.id ? "true" : undefined}
              onClick={() => setSelection({ kind: "question", id: q.id })}
              className={listItem(selection.id === q.id)}
            >
              <span className="bg-muted flex size-6 shrink-0 items-center justify-center rounded-[6px] text-[11px] font-bold">
                {numbers.get(q.id) ?? "•"}
              </span>
              <span className="min-w-0 truncate">{label(q)}</span>
            </button>
          ))}
          {schema.endings.map((e) => (
            <button
              key={e.id}
              type="button"
              aria-current={selection.id === e.id ? "true" : undefined}
              onClick={() => setSelection({ kind: "ending", id: e.id })}
              className={listItem(selection.id === e.id)}
            >
              <span className="bg-muted flex size-6 shrink-0 items-center justify-center rounded-[6px] text-[11px] font-bold">
                ✓
              </span>
              <span className="min-w-0 truncate">{endingLabel(e)}</span>
            </button>
          ))}
        </nav>

        <main className="bg-card shadow-card relative flex min-h-[560px] min-w-0 flex-1 flex-col overflow-hidden rounded-[18px]">
          {/* Phones: the questions as a row above the canvas. */}
          <div
            role="tablist"
            aria-label="Questions"
            className="border-border flex shrink-0 gap-2 overflow-x-auto border-b p-3 md:hidden"
          >
            {[
              ...schema.questions.map((q) => ({
                kind: "question" as const,
                id: q.id,
                text: `${numbers.get(q.id) ?? "•"}. ${label(q)}`,
              })),
              ...schema.endings.map((e) => ({
                kind: "ending" as const,
                id: e.id,
                text: endingLabel(e),
              })),
            ].map((entry) => (
              <button
                key={entry.id}
                type="button"
                role="tab"
                aria-selected={selection.id === entry.id}
                onClick={() => setSelection({ kind: entry.kind, id: entry.id })}
                className={cn(
                  "fc-focus h-9 max-w-[220px] shrink-0 truncate rounded-full border px-3 text-[13px]",
                  selection.id === entry.id
                    ? "border-secondary bg-secondary text-secondary-foreground font-medium"
                    : "border-border",
                )}
              >
                {entry.text}
              </button>
            ))}
          </div>

          {!tipSeen && !tipClosed && (
            <div
              role="note"
              data-testid="make-tip"
              className="mx-3 mt-3 flex items-start gap-4 rounded-[12px] bg-[#17181c] px-4 py-3 text-[13.5px] text-white shadow-lg sm:absolute sm:top-6 sm:left-1/2 sm:z-10 sm:mx-0 sm:w-[min(640px,calc(100%-48px))] sm:-translate-x-1/2"
            >
              <p className="flex-1 leading-relaxed">
                <strong className="block">{tipText}</strong>
                Change the words to yours, then press Publish. You&apos;ll create a free
                account in one step and keep everything.
              </p>
              <button
                type="button"
                onClick={() => {
                  setTipClosed(true);
                  try {
                    localStorage.setItem(TIP_KEY, "1");
                  } catch {
                    // Shown again next time.
                  }
                }}
                className="shrink-0 rounded-[10px] bg-white px-3.5 py-2 text-[13px] font-bold text-[#17181c] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                Got it
              </button>
            </div>
          )}

          <div className="flex min-h-0 flex-1 flex-col">
            <BuilderCanvas
              theme={schema.theme}
              item={item}
              onChangeQuestion={(next) =>
                update({
                  ...schema,
                  questions: schema.questions.map((q) => (q.id === next.id ? next : q)),
                })
              }
              onChangeEnding={(next) =>
                update({
                  ...schema,
                  endings: schema.endings.map((e) => (e.id === next.id ? next : e)),
                })
              }
            />
          </div>
        </main>
      </div>

      <PreviewDialog schema={schema} open={previewOpen} onOpenChange={setPreviewOpen} />
      <PublishDialog
        open={publishOpen}
        onOpenChange={setPublishOpen}
        title={schema.meta.title.trim() || template.title}
        questionCount={answerable.length}
      />
    </div>
  );
}
