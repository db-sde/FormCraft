"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode,
} from "react";
import { Timer } from "lucide-react";
import { cn } from "cn";
import { StageButton, stageTitleClass } from "./stage";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import type { ExtraLinkState } from "@/domains/quiz/attempts";
import {
  countdownVisible,
  factorText,
  formatClock,
  minutesText,
  NO_PAUSE,
  OTHER_WINDOW,
  MOVED_WINDOW,
  QUESTION_WARN_MS,
  QUIZ_WARN_MS,
  questionSeconds,
  questionTimeUpText,
  remaining,
  secondsText,
  START_QUIZ,
  LINK_INVALID,
  LINK_USED,
  TIME_UP_SUBMITTED,
  timeLeftText,
  timesQuestions,
  timesQuiz,
  warningText,
  WARNINGS_MS,
  type AttemptState,
  type QuizTimer,
} from "@/domains/quiz/timer";

/**
 * Quiz timer (P3 spec 49), in the browser. The server keeps every time;
 * this counts down to the deadlines it gave, on the server's clock (the
 * offset between its "now" and this browser's), so a wrong phone clock
 * changes nothing.
 */

/** What the form renderer is told about a running quiz timer. */
export type RuntimeTimer = {
  /** On the welcome screen: above its button ("You have 20 minutes"). */
  welcomeText?: ReactNode;
  /** Under its button (the extra-time tick box, a start problem). */
  welcomeExtra?: ReactNode;
  startLabel: string;
  /** Pressing Start quiz: false keeps them on the welcome screen. */
  onStart: () => Promise<boolean>;
  /** The countdown (pill on desktops, a bar on phones). */
  corner?: ReactNode;
  /** The question's own clock, next to its number. */
  ring?: (questionId: string) => ReactNode;
  /** Back is hidden on timed questions (and on the one after one). */
  hidesBack: (questionId: string, previousId: string | undefined) => boolean;
  /** "Time's up on question 6. Your answer was saved." */
  note?: string | null;
  /** First on the ending: "Time's up. Your answers were submitted." */
  endingNote?: string | null;
  /** A question (not the welcome screen) is on screen. */
  onShow: (questionId: string) => void;
  /** The renderer hands over its controls, for the clock to move it on. */
  bind: (control: TimerControl) => void;
};

export type TimerControl = {
  /** That question's time ran out: on to the next one without checks
   * (or submitted, if it was the last). Its number is for the note;
   * false if it isn't on screen. */
  questionTimeUp: (
    questionId: string,
    beforeSubmit: () => void,
  ) => { number: number | null; submitted: boolean } | false;
  /** Submit what they have, with no checks. */
  submitNow: () => void;
};

type Json = {
  outcome?: string;
  status?: "running" | "submitted";
  server_now?: number;
  started_at?: number;
  deadline?: number | null;
  factor?: number;
  extra?: AttemptState["extra"];
  question?: { id: string; deadline: number } | null;
  timed_out?: string[];
  elsewhere?: boolean;
  on_question_end?: QuizTimer["onQuestionEnd"];
  grace_ms?: number;
  error?: { code?: string; message?: string };
};

function stateOf(json: Json): AttemptState | null {
  if (!json.status || json.server_now === undefined || json.started_at === undefined)
    return null;
  return {
    status: json.status,
    serverNow: json.server_now - Date.now(),
    startedAt: json.started_at,
    deadline: json.deadline ?? null,
    factor: json.factor ?? 1,
    extra: json.extra ?? null,
    question: json.question ?? null,
    timedOut: json.timed_out ?? [],
    elsewhere: !!json.elsewhere,
    onQuestionEnd: json.on_question_end ?? "next",
    graceMs: json.grace_ms ?? 0,
  };
}

/** This tab's id, kept across a refresh of the same tab. */
function tabId(formId: string): string {
  const key = `haikuform:quiz-tab:${formId}`;
  try {
    const kept = sessionStorage.getItem(key);
    if (kept && /^[A-Za-z0-9_-]{8,64}$/.test(kept)) return kept;
    const made = crypto.randomUUID();
    sessionStorage.setItem(key, made);
    return made;
  } catch {
    return crypto.randomUUID();
  }
}

export type QuizTimerHandle = {
  runtime: RuntimeTimer | undefined;
  /** Shown instead of the form: another window has it, or the server
   * already submitted it. */
  blocked: ReactNode | null;
  /** Sent with saves: which window this is. */
  tab: string | null;
  /** The next submit is because time ran out. */
  autoRef: MutableRefObject<boolean>;
  /** A save the server refused for the timer's sake (409). */
  refused: (code: string) => void;
  /** The server submitted it (the job, at zero): show the ending note. */
  submitted: () => void;
};

/**
 * The quiz timer's side of the public form. `timer` is null when the
 * form isn't timed (or its plan doesn't include it): nothing happens.
 */
export function useQuizTimer({
  formId,
  timer,
  schema,
  responseId,
  ensureResponse,
  flush,
  linkToken,
  linkInfo = null,
  onFinished,
  onRepeat,
}: {
  formId: string;
  timer: QuizTimer | null;
  schema: FormSchemaV1;
  /** The response this browser already has, if any (no new one). */
  responseId: () => string | null;
  ensureResponse: () => Promise<string>;
  /** Send any answer not yet saved, now. */
  flush: () => Promise<void>;
  /** An extra-time link's token (`?xt=`), already out of the address bar. */
  linkToken: string | null;
  /** What the server found for that link, before Start (HF-116). */
  linkInfo?: ExtraLinkState | null;
  /** The quiz is over without this window submitting it. */
  onFinished: () => void;
  /** Duplicate blocking refused a second attempt: the form's message. */
  onRepeat: (message: string) => void;
}): QuizTimerHandle {
  const [tab] = useState(() =>
    timer && typeof window !== "undefined" ? tabId(formId) : null,
  );
  const [attempt, setAttempt] = useState<AttemptState | null>(null);
  const attemptRef = useRef<AttemptState | null>(null);
  useEffect(() => {
    attemptRef.current = attempt;
  }, [attempt]);
  const [now, setNow] = useState(() => Date.now());
  const [askedExtra, setAskedExtra] = useState(false);
  // A link that can't be used says why at once, and Start goes ahead
  // without it (HF-116).
  const linkUsable = !!linkToken && (!linkInfo || linkInfo.state === "ok");
  const linkRef = useRef(linkUsable ? linkToken : null);
  const [linkActive, setLinkActive] = useState(linkUsable);
  const [startProblem, setStartProblem] = useState<string | null>(() =>
    linkToken && linkInfo?.state === "invalid"
      ? `${LINK_INVALID} You can start without it.`
      : linkToken && linkInfo?.state === "used"
        ? `${LINK_USED} You can start without it.`
        : null,
  );
  const [screen, setScreen] = useState<"elsewhere" | "moved" | "over" | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [spoken, setSpoken] = useState("");
  const [endingNote, setEndingNote] = useState<string | null>(null);
  const controlRef = useRef<TimerControl | null>(null);
  const bind = useCallback((control: TimerControl) => {
    controlRef.current = control;
  }, []);
  const autoRef = useRef(false);
  const shownRef = useRef<string | null>(null);
  const pendingTimedOutRef = useRef<string | null>(null);
  const firedRef = useRef(new Set<string>());
  const lastQuizLeftRef = useRef<number | null>(null);
  const channelRef = useRef<BroadcastChannel | null>(null);

  const post = useCallback(
    async (id: string, body: Record<string, unknown>) => {
      const res = await fetch(`/api/responses/${id}/timer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, tab }),
      });
      const json = ((await res.json().catch(() => null)) ?? {}) as Json;
      return { res, json };
    },
    [tab],
  );

  const accept = useCallback(
    (json: Json) => {
      if (json.outcome === "not_started" || json.outcome === "untimed") return;
      const state = stateOf(json);
      if (!state) return;
      if (state.status === "submitted") {
        setAttempt(null);
        setScreen("over");
        onFinished();
        return;
      }
      setAttempt(state);
      setNow(Date.now());
      if (state.elsewhere) setScreen((s) => (s === "moved" ? s : "elsewhere"));
    },
    [onFinished],
  );

  // Another window of this browser took the quiz over: this one stops at
  // once (the server would refuse its saves anyway).
  useEffect(() => {
    if (!timer || !tab || typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel(`haikuform:quiz:${formId}`);
    channelRef.current = channel;
    channel.onmessage = (event: MessageEvent<{ claimed?: string }>) => {
      if (event.data?.claimed && event.data.claimed !== tab && attemptRef.current)
        setScreen("moved");
    };
    return () => {
      channel.close();
      channelRef.current = null;
    };
  }, [timer, tab, formId]);

  const timedQuestion = useCallback(
    (id: string | undefined) => {
      if (!timer || !id || !timesQuestions(timer)) return false;
      const q = schema.questions.find((x) => x.id === id);
      return !!q && questionSeconds(timer, q) !== null;
    },
    [timer, schema],
  );

  // The clock: four times a second while the quiz runs.
  const running = !!attempt && attempt.status === "running" && !screen;
  useEffect(() => {
    if (!running) return;
    const tick = () => {
      const a = attemptRef.current;
      if (!a) return;
      const at = Date.now();
      setNow(at);
      const left = remaining(a, at + a.serverNow);
      // Warnings at 5 and 1 minute (whole quiz only), once each.
      if (left.quiz !== null) {
        const before = lastQuizLeftRef.current;
        for (const mark of WARNINGS_MS) {
          if (before !== null && before > mark && left.quiz <= mark && left.quiz > 0) {
            const text = warningText(mark);
            setBanner(text);
            setSpoken(text);
            setTimeout(() => setBanner((b) => (b === text ? null : b)), 4_000);
          }
        }
        lastQuizLeftRef.current = left.quiz;
        if (left.quiz <= 0 && !firedRef.current.has("quiz")) {
          firedRef.current.add("quiz");
          autoRef.current = true;
          void flush().finally(() => controlRef.current?.submitNow());
          return;
        }
      }
      // The question on screen ran out.
      const q = a.question;
      if (
        q &&
        left.question !== null &&
        left.question <= 0 &&
        q.id === shownRef.current &&
        !firedRef.current.has(q.id)
      ) {
        firedRef.current.add(q.id);
        if (a.onQuestionEnd === "submit") {
          autoRef.current = true;
          void flush().finally(() => controlRef.current?.submitNow());
          return;
        }
        void flush().finally(() => {
          // The last question: what they have is submitted, at its zero.
          const moved = controlRef.current?.questionTimeUp(q.id, () => {
            autoRef.current = true;
          });
          if (!moved || moved.submitted) return;
          pendingTimedOutRef.current = q.id;
          const text = questionTimeUpText(moved.number);
          setNote(text);
          setTimeout(() => setNote((n) => (n === text ? null : n)), 3_000);
        });
      }
    };
    tick();
    const interval = setInterval(tick, 250);
    return () => clearInterval(interval);
  }, [running, flush]);

  const onShow = useCallback(
    (questionId: string) => {
      shownRef.current = questionId;
      const id = responseId();
      if (!timer || !id) return;
      const timedOut = pendingTimedOutRef.current;
      pendingTimedOutRef.current = null;
      void post(id, { action: "enter", questionId, ...(timedOut ? { timedOut } : {}) })
        .then(({ res, json }) => {
          if (res.ok) accept(json);
        })
        .catch(() => undefined);
    },
    [timer, responseId, post, accept],
  );

  const onStart = useCallback(async () => {
    if (!timer) return true;
    setStartProblem(null);
    let id: string;
    try {
      id = await ensureResponse();
    } catch {
      setStartProblem("Couldn't reach the server. Check your connection and try again.");
      return false;
    }
    try {
      const { res, json } = await post(id, {
        action: "start",
        ...(askedExtra ? { extra: true } : {}),
        ...(linkRef.current ? { link: linkRef.current } : {}),
      });
      if (res.status === 409 && json.error?.code === "duplicate_response") {
        onRepeat(json.error.message ?? "");
        return false;
      }
      if (
        res.status === 409 &&
        (json.error?.code === "link_used" || json.error?.code === "link_invalid")
      ) {
        // Without the link from now on: pressing again starts normally.
        linkRef.current = null;
        setLinkActive(false);
        setStartProblem(`${json.error.message ?? ""} You can start without it.`);
        return false;
      }
      if (!res.ok) {
        setStartProblem(
          json.error?.message ?? "Couldn't start the quiz. Please try again.",
        );
        return false;
      }
      if (json.outcome === "untimed") return true;
      accept(json);
      return json.status === "running" && !json.elsewhere;
    } catch {
      setStartProblem("Couldn't reach the server. Check your connection and try again.");
      return false;
    }
  }, [timer, ensureResponse, post, askedExtra, accept, onRepeat]);

  const claim = useCallback(async () => {
    const id = responseId();
    if (!id) return;
    const { res, json } = await post(id, { action: "claim" });
    if (!res.ok) return;
    channelRef.current?.postMessage({ claimed: tab });
    setScreen(null);
    accept(json);
  }, [responseId, post, tab, accept]);

  const refused = useCallback((code: string) => {
    if (code === "quiz_moved") setScreen("moved");
    if (code === "quiz_time_over" && !firedRef.current.has("quiz")) {
      firedRef.current.add("quiz");
      autoRef.current = true;
      controlRef.current?.submitNow();
    }
  }, []);

  const submitted = useCallback(() => {
    if (autoRef.current) setEndingNote(TIME_UP_SUBMITTED);
  }, []);

  const serverAt = attempt ? now + attempt.serverNow : now;
  const left = attempt ? remaining(attempt, serverAt) : { quiz: null, question: null };

  // "Read time left" (T): said once, on demand; the seconds are never
  // announced one by one.
  const readTimeLeft = useCallback(() => {
    const a = attemptRef.current;
    if (!a) return;
    const l = remaining(a, Date.now() + a.serverNow);
    const parts = [
      l.quiz !== null ? timeLeftText(l.quiz) : null,
      l.question !== null && a.question?.id === shownRef.current
        ? `${timeLeftText(l.question)} on this question`
        : null,
    ].filter(Boolean);
    // A different string each time, so the same words are said again.
    setSpoken((s) => `${parts.join(". ")}${s.endsWith(" ") ? "" : " "}`);
  }, []);
  useEffect(() => {
    if (!running) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "t" && event.key !== "T") return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable='true']")) return;
      event.preventDefault();
      readTimeLeft();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [running, readTimeLeft]);

  const runtime = useMemo<RuntimeTimer | undefined>(() => {
    if (!timer) return undefined;
    // On an extra-time link, the link's time (HF-116).
    const factor =
      linkActive && linkInfo?.state === "ok"
        ? linkInfo.factor
        : askedExtra
          ? timer.extra.factor
          : 1;
    const parts: string[] = [];
    if (timesQuiz(timer))
      parts.push(`You have ${minutesText(timer.quizMinutes * factor)}.`);
    if (timesQuestions(timer))
      parts.push(`Each question has ${secondsText(timer.questionSeconds * factor)}.`);
    return {
      startLabel: START_QUIZ,
      welcomeText: (
        <p className="max-w-[460px] text-(length:--st-tile) text-(--st-text)">
          {parts.join(" ")} The timer starts when you press {START_QUIZ}.{" "}
          <span className="text-(--st-muted)">{NO_PAUSE}</span>
        </p>
      ),
      welcomeExtra: (
        <>
          {timer.extra.ask && !linkActive && (
            <label className="flex cursor-pointer items-center gap-2 text-[14px] text-(--st-text)">
              <input
                type="checkbox"
                checked={askedExtra}
                onChange={(e) => setAskedExtra(e.target.checked)}
                className="size-4 accent-(--st-primary)"
              />
              I need extra time ({factorText(timer.extra.factor)})
            </label>
          )}
          {startProblem && (
            <p role="alert" className="text-[13.5px] font-semibold text-[#b42318]">
              {startProblem}
            </p>
          )}
        </>
      ),
      onStart,
      corner: attempt ? (
        <QuizCountdown
          timer={timer}
          quizLeft={left.quiz}
          banner={banner}
          spoken={spoken}
          onRead={readTimeLeft}
        />
      ) : undefined,
      ring: (questionId) =>
        attempt?.question?.id === questionId && left.question !== null ? (
          <QuestionRing
            left={left.question}
            limit={
              (questionSeconds(
                timer,
                schema.questions.find((q) => q.id === questionId)!,
              ) ?? 30) *
              1000 *
              attempt.factor
            }
          />
        ) : null,
      hidesBack: (questionId, previousId) =>
        !!attempt && (timedQuestion(questionId) || timedQuestion(previousId)),
      note,
      endingNote,
      onShow,
      bind,
    };
  }, [
    timer,
    linkInfo,
    askedExtra,
    startProblem,
    linkActive,
    onStart,
    attempt,
    left.quiz,
    left.question,
    banner,
    spoken,
    readTimeLeft,
    schema,
    timedQuestion,
    note,
    endingNote,
    onShow,
    bind,
  ]);

  const blocked =
    screen === "elsewhere" || screen === "moved" ? (
      <QuizMessage
        text={screen === "elsewhere" ? OTHER_WINDOW : MOVED_WINDOW}
        action={{ label: "Continue here", onClick: () => void claim() }}
      />
    ) : screen === "over" ? (
      <QuizMessage text={TIME_UP_SUBMITTED} />
    ) : null;

  return { runtime, blocked, tab, autoRef, refused, submitted };
}

/** The whole quiz's time: a pill at the top right on desktops, a bar
 * under the progress line on phones. */
function QuizCountdown({
  timer,
  quizLeft,
  banner,
  spoken,
  onRead,
}: {
  timer: QuizTimer;
  quizLeft: number | null;
  banner: string | null;
  spoken: string;
  onRead: () => void;
}) {
  const show = quizLeft !== null && countdownVisible(timer, quizLeft);
  const warn = quizLeft !== null && quizLeft <= QUIZ_WARN_MS;
  return (
    <div
      data-fc="quiz-timer"
      className={cn(
        "absolute z-[2] flex items-center gap-2 [font-family:system-ui,sans-serif]",
        "top-[calc(var(--st-bar)+30px)] right-(--st-pad-x)",
        "in-data-[mode=phone]:inset-x-0 in-data-[mode=phone]:top-(--st-bar) in-data-[mode=phone]:justify-between in-data-[mode=phone]:border-b in-data-[mode=phone]:border-(--st-line) in-data-[mode=phone]:bg-(--st-bg) in-data-[mode=phone]:px-(--st-pad-x) in-data-[mode=phone]:py-1.5",
        "max-md:in-data-[mode=auto]:inset-x-0 max-md:in-data-[mode=auto]:top-(--st-bar) max-md:in-data-[mode=auto]:justify-between max-md:in-data-[mode=auto]:border-b max-md:in-data-[mode=auto]:border-(--st-line) max-md:in-data-[mode=auto]:bg-(--st-bg) max-md:in-data-[mode=auto]:px-(--st-pad-x) max-md:in-data-[mode=auto]:py-1.5",
      )}
    >
      {show && (
        <span
          className={cn(
            "flex items-center gap-1.5 rounded-full border px-3 py-1 text-[14px] font-semibold tabular-nums",
            warn
              ? "border-[#b42318] bg-[#fef3f2] text-[#b42318]"
              : "border-(--st-line) bg-(--st-bg) text-(--st-text)",
          )}
        >
          <Timer aria-hidden className="size-4" />
          <span aria-hidden>{formatClock(quizLeft)}</span>
          <span aria-hidden className="font-normal">
            left
          </span>
        </span>
      )}
      <button
        type="button"
        onClick={onRead}
        aria-keyshortcuts="T"
        className="rounded-full px-2 py-1 text-[12.5px] font-semibold text-(--st-muted) underline underline-offset-2"
      >
        Read time left
      </button>
      {banner && (
        <span
          aria-hidden
          className="absolute top-full right-0 mt-2 rounded-[6px] bg-(--st-text) px-3 py-1.5 text-[13px] font-semibold whitespace-nowrap text-(--st-bg) in-data-[mode=phone]:right-(--st-pad-x) max-md:in-data-[mode=auto]:right-(--st-pad-x)"
        >
          {banner}
        </span>
      )}
      <span aria-live="polite" className="sr-only">
        {spoken}
      </span>
    </div>
  );
}

/** A question's own clock: a ring and "0:08". */
function QuestionRing({ left, limit }: { left: number; limit: number }) {
  const share = limit > 0 ? Math.max(0, Math.min(1, left / limit)) : 0;
  const warn = left <= QUESTION_WARN_MS;
  const r = 9;
  const c = 2 * Math.PI * r;
  return (
    <span
      data-fc="question-timer"
      className={cn(
        "flex items-center gap-1.5 text-[14px] font-semibold tabular-nums",
        warn ? "text-[#b42318]" : "text-(--st-text)",
      )}
    >
      <svg viewBox="0 0 22 22" className="size-[22px] -rotate-90" aria-hidden>
        <circle
          cx="11"
          cy="11"
          r={r}
          fill="none"
          stroke="var(--st-line)"
          strokeWidth="3"
        />
        <circle
          cx="11"
          cy="11"
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth="3"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - share)}
          strokeLinecap="round"
        />
      </svg>
      <span aria-hidden>{formatClock(left)}</span>
      <span className="sr-only">Time on this question</span>
    </span>
  );
}

function QuizMessage({
  text,
  action,
}: {
  text: string;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <h2 className={stageTitleClass}>{text}</h2>
      {action && (
        <StageButton onClick={action.onClick} className="px-[26px]">
          {action.label}
        </StageButton>
      )}
    </div>
  );
}
