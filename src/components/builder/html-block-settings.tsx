"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import { AlertTriangle, Info, X } from "lucide-react";
import type { ContentBlockV1 } from "@/domains/forms/schema/v1";
import {
  BLOCK_MAX_HEIGHT,
  BLOCK_MIN_HEIGHT,
  heightProblem,
  HTML_BLOCK_MAX_BYTES,
  MAX_ANSWERS_IN,
  byteLength,
  sizeLabel,
} from "@/domains/custom-code/rules";
import { HtmlBlockContext, type BlockLog } from "@/components/runtime/html-block";
import { draftBlockPath } from "@/domains/custom-code/block-page";
import { htmlBlockPreviewAction } from "@/app/(form)/forms/[id]/actions";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "cn";
import { PANEL_INPUT, PanelField, PanelNote, Segmented, SwitchRow } from "./panel-ui";

type HtmlBlock = Extract<ContentBlockV1, { kind: "html" }>;

/**
 * What the builder knows for HTML blocks (P2 spec 7): whether the plan
 * has them, the questions whose answers may be sent in, and each block's
 * console log from the canvas.
 */
export const HtmlBlockBuilderContext = createContext<{
  allowed: boolean;
  questions: { id: string; label: string; passable: boolean }[];
  logs: Readonly<Record<string, BlockLog[]>>;
  clearLog?: (blockId: string) => void;
}>({ allowed: false, questions: [], logs: {} });

export function useHtmlBlockBuilder() {
  return useContext(HtmlBlockBuilderContext);
}

export function HtmlBlockFields({
  block,
  onChange,
}: {
  block: HtmlBlock;
  onChange: (block: ContentBlockV1) => void;
}) {
  const { allowed, questions, logs, clearLog } = useHtmlBlockBuilder();
  const bytes = byteLength(block.code);
  const over = bytes > HTML_BLOCK_MAX_BYTES;
  const log = logs[block.id] ?? [];
  const chosen = new Set(block.answersIn);
  const passable = questions.filter((q) => q.passable);
  const stale = block.answersIn.filter((id) => !passable.some((q) => q.id === id));

  function toggle(id: string) {
    const next = chosen.has(id)
      ? block.answersIn.filter((a) => a !== id)
      : [...block.answersIn, id].slice(0, MAX_ANSWERS_IN);
    onChange({ ...block, answersIn: next });
  }

  return (
    <>
      {!allowed && (
        <PanelNote>
          HTML blocks are on Business and up. You can write one here; the form can&apos;t
          be published with it until you upgrade.
        </PanelNote>
      )}
      <PanelField
        label="HTML, CSS and JavaScript"
        hint={
          <span className={cn(over && "text-destructive font-semibold")}>
            {sizeLabel(block.code, HTML_BLOCK_MAX_BYTES)}
          </span>
        }
      >
        <Textarea
          value={block.code}
          rows={12}
          spellCheck={false}
          aria-invalid={over}
          placeholder={
            '<div id="quote">Loading…</div>\n<script>\n  // your code\n</script>'
          }
          onChange={(e) => onChange({ ...block, code: e.target.value })}
          className="font-mono text-[12.5px] leading-[1.5]"
        />
      </PanelField>
      <div className="col-span-full flex flex-col gap-1.5">
        <span className="text-[13.5px] font-semibold">Console</span>
        <div
          role="log"
          aria-label="Console for this block"
          className="bg-muted max-h-36 overflow-auto rounded-sm px-2.5 py-2 font-mono text-[12px] leading-[1.5]"
        >
          {log.length === 0 ? (
            <span className="text-muted-foreground">
              The block runs on the canvas once the draft saves. Errors and the scripts it
              loads show here.
            </span>
          ) : (
            log.map((entry, i) => (
              <div
                key={`${entry.at}-${i}`}
                className={cn(
                  "flex gap-1.5",
                  entry.level === "error" && "text-destructive",
                  entry.level === "warn" && "text-[var(--alert-warning-fg,#b45309)]",
                )}
              >
                {entry.level === "info" ? (
                  <Info aria-hidden className="mt-0.5 size-3 shrink-0" />
                ) : (
                  <AlertTriangle aria-hidden className="mt-0.5 size-3 shrink-0" />
                )}
                <span className="min-w-0 break-words">{entry.text}</span>
              </div>
            ))
          )}
        </div>
        {log.length > 0 && clearLog && (
          <button
            type="button"
            onClick={() => clearLog(block.id)}
            className="fc-focus text-muted-foreground self-start text-xs underline-offset-2 hover:underline"
          >
            Clear
          </button>
        )}
      </div>
      <Segmented
        label="Height"
        value={block.height.mode}
        options={[
          { value: "auto", label: "Grow to fit" },
          { value: "fixed", label: "Fixed" },
        ]}
        onChange={(mode) =>
          onChange({
            ...block,
            height: mode === "auto" ? { mode } : { mode, px: 320 },
          })
        }
      />
      {block.height.mode === "fixed" && (
        <FixedHeightField
          key={block.id}
          px={block.height.px}
          onCommit={(px) => onChange({ ...block, height: { mode: "fixed", px } })}
        />
      )}
      <SwitchRow
        label="Show on phones"
        hint="Off hides it on screens narrower than 600 px."
        checked={block.showOnPhones}
        onCheckedChange={(showOnPhones) => onChange({ ...block, showOnPhones })}
      />
      <div className="col-span-full flex flex-col gap-1.5">
        <span className="text-[13.5px] font-semibold">Answers it can read</span>
        <span className="text-muted-foreground text-xs">
          Only these reach the block, as <code>window.haikuform.answers</code>. Payments,
          files, signatures and answers marked private never do.
        </span>
        {passable.length === 0 ? (
          <span className="text-muted-foreground text-xs">No questions yet.</span>
        ) : (
          <ul aria-label="Answers it can read" className="flex flex-col gap-1">
            {passable.map((q) => (
              <li key={q.id}>
                <label className="flex min-h-8 items-center gap-2 text-[13px]">
                  <input
                    type="checkbox"
                    checked={chosen.has(q.id)}
                    disabled={
                      !chosen.has(q.id) && block.answersIn.length >= MAX_ANSWERS_IN
                    }
                    onChange={() => toggle(q.id)}
                    className="accent-ink size-4"
                  />
                  <span className="truncate">{q.label}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
        {stale.length > 0 && (
          <button
            type="button"
            onClick={() =>
              onChange({
                ...block,
                answersIn: block.answersIn.filter((id) => !stale.includes(id)),
              })
            }
            className="fc-focus text-destructive inline-flex items-center gap-1 self-start text-xs font-semibold"
          >
            <X aria-hidden className="size-3" />
            Remove {stale.length === 1 ? "an answer" : `${stale.length} answers`} it
            can&apos;t have
          </button>
        )}
      </div>
      <PanelNote>
        The block runs in a sealed frame: it can&apos;t read the form, cookies or other
        answers. Scripts can load from any site.
      </PanelNote>
    </>
  );
}

/**
 * HTML blocks in the builder (P2 spec 7): the canvas shows each block
 * from the saved draft through a signed address (refreshed before it
 * runs out), reloads a changed block after each save, and keeps its
 * console for the panel.
 */
export function HtmlBlocksBuilderProvider({
  formId,
  allowed,
  questions,
  hasBlocks,
  savedCount,
  children,
}: {
  formId: string;
  allowed: boolean;
  questions: { id: string; label: string; passable: boolean }[];
  /** The draft has an HTML block (no address is asked for otherwise). */
  hasBlocks: boolean;
  /** Bumps after each draft save. */
  savedCount: number;
  children: React.ReactNode;
}) {
  const [query, setQuery] = useState<string | null>(null);
  const [logs, setLogs] = useState<Record<string, BlockLog[]>>({});

  useEffect(() => {
    if (!hasBlocks || !allowed) return;
    let stopped = false;
    const load = () =>
      void htmlBlockPreviewAction(formId)
        .then((q) => {
          if (!stopped) setQuery(q);
        })
        .catch(() => undefined);
    load();
    // The address lasts 15 minutes; a fresh one every 10.
    const timer = setInterval(load, 10 * 60 * 1000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [formId, hasBlocks, allowed]);

  const onLog = useCallback((blockId: string, entry: BlockLog) => {
    setLogs((all) => ({
      ...all,
      [blockId]: [...(all[blockId] ?? []), entry].slice(-30),
    }));
  }, []);
  const clearLog = useCallback((blockId: string) => {
    setLogs((all) => {
      const next = { ...all };
      delete next[blockId];
      return next;
    });
  }, []);

  const frames = useMemo(
    () => ({
      src: (blockId: string) => (query ? draftBlockPath(formId, blockId, query) : null),
      onLog,
      revision: savedCount,
    }),
    [formId, query, onLog, savedCount],
  );
  const panel = useMemo(
    () => ({ allowed, questions, logs, clearLog }),
    [allowed, questions, logs, clearLog],
  );
  return (
    <HtmlBlockBuilderContext.Provider value={panel}>
      <HtmlBlockContext.Provider value={frames}>{children}</HtmlBlockContext.Provider>
    </HtmlBlockBuilderContext.Provider>
  );
}

/**
 * The fixed height (bug list HF-77): what's typed stays as typed, a
 * height in range is saved as it's typed, and one out of range says so
 * instead of changing. (Each keystroke used to be clamped, so typing 30
 * went 3 → 40 → 400.)
 */
function FixedHeightField({
  px,
  onCommit,
}: {
  px: number;
  onCommit: (px: number) => void;
}) {
  const [draft, setDraft] = useState(String(px));
  const value = Number(draft);
  const valid =
    draft.trim() !== "" &&
    Number.isInteger(value) &&
    value >= BLOCK_MIN_HEIGHT &&
    value <= BLOCK_MAX_HEIGHT;
  return (
    <PanelField
      label="Height in pixels"
      hint={
        valid || draft.trim() === ""
          ? `${BLOCK_MIN_HEIGHT} to ${BLOCK_MAX_HEIGHT}`
          : `${heightProblem(value)} Still saved: ${px} px.`
      }
    >
      <Input
        type="number"
        inputMode="numeric"
        min={BLOCK_MIN_HEIGHT}
        max={BLOCK_MAX_HEIGHT}
        className={PANEL_INPUT}
        value={draft}
        aria-invalid={!valid || undefined}
        onChange={(e) => {
          setDraft(e.target.value);
          const next = Number(e.target.value);
          if (
            e.target.value.trim() !== "" &&
            Number.isInteger(next) &&
            next >= BLOCK_MIN_HEIGHT &&
            next <= BLOCK_MAX_HEIGHT
          )
            onCommit(next);
        }}
        // Left out of range, it stays as typed with the reason (retest
        // HF-77: it used to snap back without a word). Only an empty box
        // shows the saved height again.
        onBlur={() => {
          if (draft.trim() === "") setDraft(String(px));
        }}
      />
    </PanelField>
  );
}
