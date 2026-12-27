"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUp, Loader2 } from "lucide-react";
import { cn } from "cn";
import type { CompiledFormV1 } from "@/domains/forms/schema/compile";
import type { QuestionV1 } from "@/domains/forms/schema/v1";
import type { AnswerMap, EngineOptions } from "@/domains/logic/engine";
import { EndingDocuments } from "./ending-documents";
import type { EndingDocumentLink } from "@/domains/responses/after-submit";
import {
  advance,
  chatModeOf,
  chipsFor,
  greetingText,
  initialState,
  progressOf,
  questionText,
  type ChatContext,
  type Chip,
} from "@/domains/chat-forms/engine";
import { DEFAULT_CHAT_AGENT, MESSAGE_MAX } from "@/domains/chat-forms/settings";
import type { ChatMessage, ChatView } from "@/domains/chat-forms/service";
import { RuntimeQuestionInput } from "./runtime-question-input";
import { LimitAnswersContext } from "./option-limits";
import { stageVars } from "./stage-theme";
import type { CompleteOutcome } from "./form-runtime";

const NO_ANSWERS: Record<string, unknown> = {};

/**
 * AI chat-agent forms (P3 spec 51): the respondent's chat (screen
 * chat-m1), also used for the settings' live preview. The server decides
 * every step; this only shows the messages, sends what was typed or
 * tapped, and waits for one reply at a time. "Switch to the classic
 * form" is always in the header.
 */

export type ChatAction =
  | { action: "read" }
  | { action: "message"; text: string }
  | { action: "answer"; questionId: string; value: unknown }
  | { action: "classic" }
  | { action: "resume"; answers: AnswerMap };

export type ChatReply =
  { ok: true; view: ChatView } | { ok: false; code: string; message: string };

export type ChatTransport = {
  /** Starts the chat (creating the response first on the live form). */
  start(): Promise<
    { ok: true; sessionId: string; token: string; view: ChatView } | ChatReply
  >;
  act(
    session: { sessionId: string; token: string },
    action: ChatAction,
  ): Promise<ChatReply>;
};

export type ChatSession = { sessionId: string; token: string };

export function ChatRuntime({
  compiled,
  agentName,
  initials,
  transport,
  session: initialSession = null,
  resumeAnswers,
  onSessionStarted,
  onView,
  onSwitchToClassic,
  onSubmit,
  test = false,
  getResponseId,
  engineOptions,
  className,
}: {
  /** The live form's response, for a card's file upload. */
  getResponseId?: () => Promise<string>;
  /** This visit's hidden fields and seed, which the logic may read. */
  engineOptions?: EngineOptions;
  compiled: CompiledFormV1;
  agentName: string;
  initials: string;
  transport: ChatTransport;
  /** A chat already started in this browser. */
  session?: ChatSession | null;
  /** Back from the classic form: its answers go into the chat. */
  resumeAnswers?: AnswerMap;
  onSessionStarted?: (session: ChatSession) => void;
  /** Each new state (the classic form keeps in step with its answers). */
  onView?: (view: ChatView) => void;
  /** Opens the classic form at the current question, answers kept. */
  onSwitchToClassic: (view: ChatView | null) => void;
  onSubmit?: (answers: AnswerMap) => Promise<CompleteOutcome>;
  /** The settings' live preview: "Test chat · uses credits". */
  test?: boolean;
  className?: string;
}) {
  const theme = compiled.schema.theme;
  const byId = useMemo(
    () => new Map(compiled.schema.questions.map((q) => [q.id, q])),
    [compiled],
  );
  const [view, setView] = useState<ChatView | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<string[]>([]);
  const [cardValue, setCardValue] = useState<unknown>(undefined);
  const [editing, setEditing] = useState<string | null>(null);
  const [ending, setEnding] = useState<{
    title: string;
    description?: string;
    documents?: EndingDocumentLink[];
  } | null>(null);
  const sessionRef = useRef<ChatSession | null>(initialSession);
  const listRef = useRef<HTMLDivElement | null>(null);
  const resumedRef = useRef(false);

  // Before the chat starts (nothing is created until they answer): the
  // greeting, the first question and how many there are, worked out by
  // the same rules as the server's, so "0 of 4" doesn't become "1 of 3"
  // on the first answer (round-three retest).
  const start = useMemo(() => {
    const ctx: ChatContext = {
      compiled,
      settings: DEFAULT_CHAT_AGENT,
      options: engineOptions ?? {},
    };
    const { state } = advance(ctx, initialState());
    const first = state.current ? byId.get(state.current) : undefined;
    return {
      first,
      ask: first ? questionText(ctx, state, first) : "",
      progress: progressOf(ctx, state),
    };
  }, [compiled, byId, engineOptions]);
  const first = start.first;
  const opening: ChatMessage[] = first
    ? [
        {
          seq: 1,
          role: "agent",
          body: greetingText(agentName, start.ask, true, first.type),
        },
      ]
    : [];

  useEffect(() => {
    const session = sessionRef.current;
    if (!session || resumedRef.current) return;
    resumedRef.current = true;
    void (async () => {
      setBusy(true);
      const res = await transport.act(
        session,
        resumeAnswers ? { action: "resume", answers: resumeAnswers } : { action: "read" },
      );
      setBusy(false);
      if (res.ok) {
        setView(res.view);
        onView?.(res.view);
        if (res.view.status === "classic") onSwitchToClassic(res.view);
      } else if (res.code === "not_found") {
        sessionRef.current = null;
      } else {
        // The chat can't go on (a limit): the classic form keeps going.
        onSwitchToClassic(null);
      }
    })();
    // Once, on mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [view, pending, busy]);

  async function ensureSession(): Promise<ChatSession | null> {
    if (sessionRef.current) return sessionRef.current;
    const started = await transport.start();
    if (!started.ok) {
      // No chat for this visitor (credits ran out, the plan changed):
      // the classic form, with no message.
      onSwitchToClassic(null);
      return null;
    }
    if (!("sessionId" in started)) return null;
    sessionRef.current = { sessionId: started.sessionId, token: started.token };
    onSessionStarted?.(sessionRef.current);
    setView(started.view);
    return sessionRef.current;
  }

  async function act(action: ChatAction, shown: string | null) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setPending(shown);
    try {
      const session = await ensureSession();
      if (!session) return;
      let res = await transport.act(session, action);
      // One turn at a time: wait for the one still running.
      for (let i = 0; i < 6 && !res.ok && res.code === "busy"; i++) {
        await new Promise((r) => setTimeout(r, 1200));
        res = await transport.act(session, action);
      }
      if (!res.ok) {
        if (res.code === "classic") onSwitchToClassic(view);
        else setError(res.message);
        return;
      }
      setView(res.view);
      onView?.(res.view);
      setPicked([]);
      setCardValue(undefined);
      setEditing(null);
      if (res.view.status === "classic") {
        // Let them read "Let's switch to the regular form" first.
        const next = res.view;
        setTimeout(() => onSwitchToClassic(next), test ? 0 : 1400);
      }
    } catch {
      setError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      setPending(null);
      setBusy(false);
    }
  }

  async function switchToClassic() {
    const session = sessionRef.current;
    if (!session) {
      onSwitchToClassic(null);
      return;
    }
    const res = await transport.act(session, { action: "classic" });
    onSwitchToClassic(res.ok ? res.view : view);
  }

  async function submit() {
    if (!view || busy) return;
    if (!onSubmit) return;
    setBusy(true);
    setError(null);
    try {
      const outcome = await onSubmit(view.answers);
      if (!outcome.ok) {
        setError(outcome.message);
        return;
      }
      const end =
        compiled.schema.endings.find((e) => e.id === outcome.endingId) ??
        compiled.schema.endings.find((e) => e.isDefault);
      setEnding({
        title: end?.title || "Thanks! Your answers were sent.",
        description: end?.description,
        // The same downloads as the classic ending (HF-119).
        documents: outcome.extras?.documents,
      });
    } finally {
      setBusy(false);
    }
  }

  const messages = view?.messages ?? opening;
  const status = view?.status ?? "open";
  const phase = view?.phase ?? "asking";
  const currentId = view ? view.current : (first?.id ?? null);
  const current = currentId ? byId.get(currentId) : undefined;
  const mode = current ? chatModeOf(current) : null;
  const chips: Chip[] = view
    ? (view.question?.chips ?? [])
    : current
      ? chipsFor(current)
      : [];
  const multi = current?.type === "multi_select";
  const cardQuestion = editing
    ? byId.get(editing)
    : view?.inline
      ? byId.get(view.inline)
      : mode === "card" && phase === "asking"
        ? current
        : undefined;
  const canType =
    status === "open" && phase === "asking" && !cardQuestion && !busy && !ending;
  const shownProgress = view?.progress ?? start.progress;
  // Submitted: complete (HF-119).
  const progress = ending
    ? { done: shownProgress.total, total: shownProgress.total }
    : shownProgress;

  return (
    <div
      data-testid="chat-runtime"
      className={cn(
        "fc-stage flex min-h-0 flex-col bg-(--st-bg) text-(--st-text)",
        className,
      )}
      style={stageVars(theme)}
    >
      <header className="flex shrink-0 items-center gap-2.5 border-b border-(--st-line) px-4 py-2.5">
        <Tile initials={initials} size={36} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[15px] font-bold">{agentName}</p>
          <p className="text-xs text-(--st-muted)">
            {test ? "Test chat · uses credits" : "AI assistant"}
          </p>
        </div>
        {!ending && (
          <button
            type="button"
            data-testid="switch-to-classic"
            onClick={() => void switchToClassic()}
            className="fc-focus shrink-0 text-[13.5px] font-semibold text-(--st-primary-ink) underline underline-offset-2"
          >
            Switch to the classic form
          </button>
        )}
      </header>

      <div
        ref={listRef}
        role="log"
        aria-live="polite"
        aria-label="Chat"
        className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto px-4 py-4"
      >
        {messages.map((m) =>
          m.role === "agent" ? (
            <AgentBubble key={m.seq} initials={initials}>
              {m.body}
            </AgentBubble>
          ) : (
            <UserBubble key={m.seq} title={m.title}>
              {m.body}
            </UserBubble>
          ),
        )}
        {pending && <UserBubble>{pending}</UserBubble>}
        {busy && (
          <AgentBubble initials={initials}>
            <span data-testid="chat-typing" aria-label={`${agentName} is typing`}>
              <span className="inline-flex gap-1">
                <Dot />
                <Dot delay="150ms" />
                <Dot delay="300ms" />
              </span>
            </span>
          </AgentBubble>
        )}

        {!busy && canType && chips.length > 0 && (
          <div className="flex flex-wrap gap-2 pl-9" data-testid="chat-chips">
            {chips.map((chip) => {
              const on = picked.includes(chip.id);
              return (
                <button
                  key={chip.id}
                  type="button"
                  aria-pressed={multi ? on : undefined}
                  onClick={() => {
                    if (!current) return;
                    if (multi) {
                      setPicked((p) =>
                        p.includes(chip.id)
                          ? p.filter((x) => x !== chip.id)
                          : [...p, chip.id],
                      );
                      return;
                    }
                    void act(
                      {
                        action: "answer",
                        questionId: current.id,
                        value: chipAnswer(current, [chip.id]),
                      },
                      chip.label,
                    );
                  }}
                  className={cn(
                    "fc-focus rounded-full border px-3 py-1.5 text-sm font-semibold",
                    on
                      ? "border-(--st-primary) bg-(--st-primary) text-(--st-on-primary)"
                      : "border-(--st-line) bg-(--st-field) hover:border-(--st-primary)",
                  )}
                >
                  {chip.label}
                </button>
              );
            })}
            {multi && picked.length > 0 && current && (
              <button
                type="button"
                onClick={() =>
                  void act(
                    {
                      action: "answer",
                      questionId: current.id,
                      value: chipAnswer(current, picked),
                    },
                    chips
                      .filter((c) => picked.includes(c.id))
                      .map((c) => c.label)
                      .join(", "),
                  )
                }
                className="fc-focus rounded-full bg-(--st-primary) px-3 py-1.5 text-sm font-semibold text-(--st-on-primary)"
              >
                Send
              </button>
            )}
          </div>
        )}

        {!busy && cardQuestion && status === "open" && !ending && (
          <div
            data-testid="chat-card"
            className="ml-9 flex flex-col gap-3 rounded-xl border border-(--st-line) bg-(--st-field) p-3.5"
          >
            <p className="text-sm font-semibold">{cardQuestion.label}</p>
            {/* The answers so far: a dependent list's level above, and
                option limits, read them. */}
            <LimitAnswersContext.Provider value={view?.answers ?? NO_ANSWERS}>
              <RuntimeQuestionInput
                question={cardQuestion}
                value={cardValue ?? view?.answers[cardQuestion.id]}
                onChange={setCardValue}
                autoFocus={false}
                idPrefix={`chat-${cardQuestion.id}`}
                getResponseId={getResponseId}
                preview={
                  test &&
                  (cardQuestion.type === "file_upload" ||
                    cardQuestion.type === "signature")
                }
              />
            </LimitAnswersContext.Provider>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() =>
                  void act(
                    {
                      action: "answer",
                      questionId: cardQuestion.id,
                      value: cardValue ?? view?.answers[cardQuestion.id],
                    },
                    null,
                  )
                }
                className="fc-focus rounded-full bg-(--st-primary) px-4 py-2 text-sm font-semibold text-(--st-on-primary)"
              >
                {editing ? "Save" : "Send"}
              </button>
              {editing && (
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="fc-focus rounded-full border border-(--st-line) px-4 py-2 text-sm font-semibold"
                >
                  Cancel
                </button>
              )}
            </div>
          </div>
        )}

        {!busy &&
          view &&
          phase === "review" &&
          status === "open" &&
          !editing &&
          !ending && (
            <div
              data-testid="chat-summary"
              className="ml-9 flex flex-col gap-2 rounded-xl border border-(--st-line) bg-(--st-field) p-3.5"
            >
              <dl className="flex flex-col gap-1.5">
                {(view.reviewBeforeSubmit ? view.summary : []).map((item) => (
                  <div key={item.id} className="flex items-start gap-3 text-sm">
                    <dt className="min-w-0 flex-1 text-(--st-muted)">{item.label}</dt>
                    <dd
                      title={item.title}
                      className="max-w-[55%] text-right font-semibold break-words"
                    >
                      {item.value}
                    </dd>
                    <button
                      type="button"
                      onClick={() => {
                        setCardValue(view.answers[item.id]);
                        setEditing(item.id);
                      }}
                      className="fc-focus shrink-0 text-xs font-semibold text-(--st-primary-ink) underline"
                    >
                      Edit
                    </button>
                  </div>
                ))}
              </dl>
              <button
                type="button"
                data-testid="chat-submit"
                onClick={() => void submit()}
                className="fc-focus mt-1 rounded-full bg-(--st-primary) px-4 py-2 text-sm font-semibold text-(--st-on-primary)"
              >
                {test ? "Submit (test, nothing is saved)" : "Submit"}
              </button>
            </div>
          )}

        {status === "ended" && !ending && (
          <button
            type="button"
            onClick={() => void switchToClassic()}
            className="fc-focus ml-9 w-fit rounded-full border border-(--st-line) px-4 py-2 text-sm font-semibold"
          >
            Open the regular form
          </button>
        )}

        {ending && (
          <div data-testid="chat-ending" className="ml-9 flex flex-col gap-1 py-2">
            <p className="text-lg font-bold">{ending.title}</p>
            {ending.description && (
              <p className="text-sm text-(--st-muted)">{ending.description}</p>
            )}
            {ending.documents && ending.documents.length > 0 && (
              <EndingDocuments documents={ending.documents} />
            )}
          </div>
        )}
        {error && (
          <p role="alert" className="ml-9 text-sm font-semibold text-[#b42318]">
            {error}
          </p>
        )}
      </div>

      <div className="flex shrink-0 flex-col gap-2 border-t border-(--st-line) px-4 pt-2.5 pb-4">
        <div
          role="progressbar"
          aria-label="Questions answered"
          aria-valuemin={0}
          aria-valuemax={progress.total}
          aria-valuenow={progress.done}
          className="h-1 rounded-full bg-(--st-line)"
        >
          <i
            className="block h-1 rounded-full bg-(--st-primary)"
            style={{
              width: `${progress.total ? Math.round((progress.done / progress.total) * 100) : 0}%`,
            }}
          />
        </div>
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            const message = text.trim();
            if (!message || !canType) return;
            setText("");
            void act({ action: "message", text: message }, message);
          }}
        >
          <input
            aria-label="Your answer"
            data-testid="chat-input"
            value={text}
            maxLength={MESSAGE_MAX}
            disabled={!canType}
            onChange={(e) => setText(e.target.value)}
            placeholder={test ? "Type a test answer" : "Type your answer"}
            className="fc-focus h-11 min-w-0 flex-1 rounded-full border border-(--st-line) bg-(--st-field) px-4 text-[15px] disabled:opacity-60"
          />
          <button
            type="submit"
            aria-label="Send"
            disabled={!canType || !text.trim()}
            className="fc-focus inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-(--st-primary) text-(--st-on-primary) disabled:opacity-50"
          >
            {busy ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <ArrowUp className="size-4" />
            )}
          </button>
        </form>
        <p
          className="text-center text-xs text-(--st-muted) tabular-nums"
          data-testid="chat-progress"
        >
          {progress.done} of {progress.total}
        </p>
      </div>
    </div>
  );
}

/** A tapped chip as the question's stored value (ids, never labels). */
function chipAnswer(question: QuestionV1, ids: string[]): unknown {
  switch (question.type) {
    case "multi_select":
      return [...new Set(ids)];
    case "yes_no":
      return ids[0] === "yes";
    case "rating":
    case "opinion_scale":
      return Number(ids[0]);
    default:
      return ids[0];
  }
}

export function Tile({ initials, size = 28 }: { initials: string; size?: number }) {
  return (
    <span
      aria-hidden
      className="inline-flex shrink-0 items-center justify-center rounded-full bg-(--st-primary) font-bold text-(--st-on-primary)"
      style={{ width: size, height: size, fontSize: size > 30 ? 12 : 10 }}
    >
      {initials}
    </span>
  );
}

function AgentBubble({
  initials,
  children,
}: {
  initials: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex max-w-[88%] items-end gap-2" data-role="agent">
      <Tile initials={initials} />
      <div className="rounded-2xl rounded-bl-sm border border-(--st-line) bg-(--st-field) px-3.5 py-2.5 text-[15px] leading-snug whitespace-pre-wrap">
        {children}
      </div>
    </div>
  );
}

function UserBubble({ title, children }: { title?: string; children: React.ReactNode }) {
  return (
    <div
      data-role="respondent"
      title={title}
      className="max-w-[80%] self-end rounded-2xl rounded-br-sm bg-(--st-primary) px-3.5 py-2.5 text-[15px] leading-snug whitespace-pre-wrap text-(--st-on-primary)"
    >
      {children}
    </div>
  );
}

function Dot({ delay = "0ms" }: { delay?: string }) {
  return (
    <span
      className="size-1.5 animate-bounce rounded-full bg-(--st-muted)"
      style={{ animationDelay: delay }}
    />
  );
}
