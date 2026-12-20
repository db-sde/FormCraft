"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { ContentBlockV1 } from "@/domains/forms/schema/v1";
import { BLOCK_SANDBOX, blockSrc } from "@/domains/custom-code/block-page";
import {
  BLOCK_ANSWERS_MESSAGE,
  BLOCK_HEIGHT_MESSAGE,
  BLOCK_LOG_MESSAGE,
  BLOCK_MAX_HEIGHT,
} from "@/domains/custom-code/rules";
import { cn } from "cn";

type HtmlBlockV1 = Extract<ContentBlockV1, { kind: "html" }>;

/** The answers a form has so far, as text, for HTML blocks. */
export type AnswersStore = {
  subscribe: (listener: () => void) => () => void;
  get: () => Readonly<Record<string, string>>;
};

export function createAnswersStore(): AnswersStore & {
  set: (values: Record<string, string>) => void;
} {
  let values: Readonly<Record<string, string>> = {};
  const listeners = new Set<() => void>();
  return {
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    get: () => values,
    set(next) {
      const same =
        Object.keys(next).length === Object.keys(values).length &&
        Object.entries(next).every(([k, v]) => values[k] === v);
      if (same) return;
      values = next;
      listeners.forEach((l) => l());
    },
  };
}

export type BlockLog = { level: "error" | "warn" | "info"; text: string; at: number };

/**
 * Where HTML blocks come from (P2 spec 7). No provider (an email, a
 * screenshot render) or a null `src` shows nothing.
 */
export const HtmlBlockContext = createContext<{
  src: (blockId: string) => string | null;
  answers?: AnswersStore;
  /** The builder: the block's console errors and the scripts it loaded. */
  onLog?: (blockId: string, entry: BlockLog) => void;
  /** The builder: bumps after each draft save, so a changed block reloads. */
  revision?: number;
}>({ src: () => null });

// One empty object, so useSyncExternalStore sees no change between reads.
const EMPTY: Readonly<Record<string, string>> = Object.freeze({});
const NO_ANSWERS: AnswersStore = { subscribe: () => () => undefined, get: () => EMPTY };

/**
 * An HTML block: the owner's page in a sandboxed frame from /b/… that
 * can't reach the form, its cookies or the respondent's other answers.
 * It grows to fit (up to 2,000 px) unless set to a fixed height, and is
 * sent only the answers the owner chose.
 */
export function HtmlBlock({ block }: { block: HtmlBlockV1 }) {
  const context = useContext(HtmlBlockContext);
  const frame = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(
    block.height.mode === "fixed" ? block.height.px : 0,
  );
  const [ready, setReady] = useState(false);
  const answers = useSyncExternalStore(
    (context.answers ?? NO_ANSWERS).subscribe,
    (context.answers ?? NO_ANSWERS).get,
    NO_ANSWERS.get,
  );
  const passed = useMemo(() => {
    const out: Record<string, string> = {};
    for (const id of block.answersIn)
      if (answers[id] !== undefined) out[id] = answers[id];
    return out;
  }, [answers, block.answersIn]);

  // In the builder, a block whose code changed reloads once the draft
  // with the new code has saved.
  // Only a save reloads it, not each keystroke.
  // In the builder the saved draft may not have this code yet (a block
  // just added or typed into): the next save reloads it.
  const [loaded, setLoaded] = useState<{
    code: string | null;
    key: number;
    revision: number | undefined;
  }>({
    code: context.revision === undefined ? block.code : null,
    key: 0,
    revision: context.revision,
  });
  // The answers the frame loads with, kept until it reloads.
  const [seed, setSeed] = useState({ key: loaded.key, answers: passed });
  if (seed.key !== loaded.key) setSeed({ key: loaded.key, answers: passed });
  if (context.revision !== loaded.revision) {
    const changed = loaded.code !== block.code;
    setLoaded({
      code: block.code,
      key: changed ? loaded.key + 1 : loaded.key,
      revision: context.revision,
    });
    if (changed) setReady(false);
  }

  const fixed = block.height.mode === "fixed" ? block.height.px : null;
  useEffect(() => {
    function onMessage(event: MessageEvent) {
      if (!frame.current || event.source !== frame.current.contentWindow) return;
      const data = event.data as {
        type?: unknown;
        value?: unknown;
        level?: unknown;
        text?: unknown;
      };
      if (data?.type === BLOCK_HEIGHT_MESSAGE && typeof data.value === "number") {
        setReady(true);
        if (fixed === null) {
          setHeight(Math.max(0, Math.min(BLOCK_MAX_HEIGHT, Math.round(data.value))));
        }
      } else if (data?.type === BLOCK_LOG_MESSAGE && typeof data.text === "string") {
        const level =
          data.level === "error" || data.level === "warn" ? data.level : "info";
        context.onLog?.(block.id, {
          level,
          text: data.text.slice(0, 500),
          at: Date.now(),
        });
      }
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [block.id, context, fixed]);

  // Answers go in when the block is ready and whenever they change. The
  // frame's origin is opaque ("null"), so "*" is the only target that
  // reaches it; only the chosen answers are ever sent.
  useEffect(() => {
    if (!ready || block.answersIn.length === 0) return;
    frame.current?.contentWindow?.postMessage(
      { type: BLOCK_ANSWERS_MESSAGE, values: passed },
      "*",
    );
  }, [ready, passed, block.answersIn.length]);

  const base = context.src(block.id);
  if (!base) return null;
  // The answers it loads with go in its address (retest HF-77); a new
  // answer later doesn't reload it, it comes as a message.
  const src = blockSrc(base, block.answersIn.length > 0 ? seed.answers : null);
  return (
    <iframe
      key={loaded.key}
      ref={frame}
      src={src}
      title="Custom content"
      data-testid="html-block"
      sandbox={BLOCK_SANDBOX}
      referrerPolicy="no-referrer"
      loading="lazy"
      style={{ height: fixed ?? height }}
      className={cn(
        "block w-full max-w-full border-0 bg-transparent",
        // Off on phones: hidden below 600 px.
        !block.showOnPhones && "max-[600px]:hidden",
      )}
    />
  );
}
