import { stepDevice, type StepDevice } from "@/domains/analytics/steps";

/**
 * The public form's step tracker (Formflow features, stage 1). Notes
 * which question a session saw, answered or skipped, how long it was on
 * screen while the tab was visible, and whether the session reached an
 * ending, then sends that to /api/responses/steps in small batches:
 * every 5 seconds, right after an answer, and with a beacon when the tab
 * is hidden or closed. Ids and times only, never answers. Never throws:
 * analytics must not get in a respondent's way.
 *
 * One question at a time: the question on screen is timed, and counts as
 * seen after a second. Classic (all questions on a page): a question is
 * seen once half of it scrolls into view, and timed while one of its
 * fields has focus, so its times are approximate.
 */

type Kind = "open" | "view" | "answer" | "skip" | "end" | "drop";
type StepEvent = { k: Kind; q?: string; at: number; ms?: number };

const FLUSH_MS = 5000;
const SAW_MS = 1000;
const CAP_MS = 600_000;
const BATCH = 40;
const ENDPOINT = "/api/responses/steps";

type Session = { id: string; start: number };

function storageKey(formId: string, versionId: string) {
  return `hf-steps:${formId}:${versionId}`;
}

export class StepTracker {
  private readonly formId: string;
  private readonly versionId: string;
  private readonly classic: boolean;
  private readonly answerable: ReadonlySet<string>;
  private readonly responseId: () => string | undefined;
  private readonly device: StepDevice;
  private session: Session;
  private queue: StepEvent[] = [];
  /** The question being timed, and since when (null while not running). */
  private current: string | null = null;
  private since: number | null = null;
  /** Active time not yet sent, per question. */
  private spent = new Map<string, number>();
  private seen = new Set<string>();
  private ended = false;
  private sawTimer: ReturnType<typeof setTimeout> | null = null;
  private flushTimer: ReturnType<typeof setInterval> | null = null;
  private observer: IntersectionObserver | null = null;
  private readonly cleanups: (() => void)[] = [];

  constructor(options: {
    formId: string;
    versionId: string;
    classic: boolean;
    answerable: ReadonlySet<string>;
    /** The response started on this visit, if any (read at each send). */
    responseId?: () => string | undefined;
  }) {
    this.responseId = options.responseId ?? (() => undefined);
    this.formId = options.formId;
    this.versionId = options.versionId;
    this.classic = options.classic;
    this.answerable = options.answerable;
    this.device = stepDevice(window.innerWidth, (navigator.maxTouchPoints ?? 0) > 0);
    this.session = this.loadSession();
    this.push({ k: "open", at: this.clock() });

    const onVisibility = () => {
      if (document.visibilityState === "hidden") this.checkpoint(true);
      else this.resume();
    };
    const onPageHide = () => this.checkpoint(true);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onPageHide);
    this.cleanups.push(() => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onPageHide);
    });
    this.flushTimer = setInterval(() => this.flush(false), FLUSH_MS);

    if (this.classic) {
      const onFocusIn = (e: FocusEvent) => {
        const q = this.questionOf(e.target);
        if (q && q !== this.current) this.timeQuestion(q);
      };
      const onFocusOut = (e: FocusEvent) => {
        const from = this.questionOf(e.target);
        const to = this.questionOf(e.relatedTarget);
        if (from && from !== to) this.timeQuestion(null);
      };
      document.addEventListener("focusin", onFocusIn);
      document.addEventListener("focusout", onFocusOut);
      this.cleanups.push(() => {
        document.removeEventListener("focusin", onFocusIn);
        document.removeEventListener("focusout", onFocusOut);
      });
      if (typeof IntersectionObserver !== "undefined") {
        this.observer = new IntersectionObserver(
          (entries) => {
            for (const entry of entries) {
              if (entry.intersectionRatio < 0.5) continue;
              const q = (entry.target as HTMLElement).dataset.stepQuestion;
              if (q) this.markSeen(q);
              this.observer?.unobserve(entry.target);
            }
          },
          { threshold: 0.5 },
        );
      }
    }
  }

  /** A question came on screen. */
  view(questionId: string) {
    this.restartIfEnded();
    if (this.classic) {
      if (!this.answerable.has(questionId) || this.seen.has(questionId)) return;
      const el = document.querySelector(
        `[data-step-question="${CSS.escape(questionId)}"]`,
      );
      if (el && this.observer) this.observer.observe(el);
      else this.markSeen(questionId);
      return;
    }
    this.timeQuestion(this.answerable.has(questionId) ? questionId : null);
  }

  answer(questionId: string) {
    this.settle("answer", questionId);
  }

  skip(questionId: string) {
    this.settle("skip", questionId);
  }

  /** The response was submitted: an ending. The next visit in this tab
   * is a new session. */
  end() {
    if (this.ended) return;
    this.timeQuestion(null);
    this.push({ k: "end", at: this.clock() });
    this.ended = true;
    this.flush(true);
    try {
      sessionStorage.removeItem(storageKey(this.formId, this.versionId));
    } catch {
      // Storage blocked: the session just isn't kept.
    }
  }

  /** A blocked repeat (P1 spec 8): the visit isn't counted at all. */
  discard() {
    if (this.ended) return;
    this.push({ k: "drop", at: this.clock() });
    this.ended = true;
    this.flush(true);
    try {
      sessionStorage.removeItem(storageKey(this.formId, this.versionId));
    } catch {
      // Storage blocked: nothing was kept.
    }
  }

  dispose() {
    this.checkpoint(true);
    if (this.flushTimer) clearInterval(this.flushTimer);
    if (this.sawTimer) clearTimeout(this.sawTimer);
    this.observer?.disconnect();
    for (const cleanup of this.cleanups) cleanup();
  }

  // ---------------------------------------------------------------------

  private clock() {
    return Math.max(0, Date.now() - this.session.start);
  }

  private loadSession(): Session {
    const key = storageKey(this.formId, this.versionId);
    try {
      const raw = sessionStorage.getItem(key);
      if (raw) {
        const stored = JSON.parse(raw) as Partial<Session>;
        if (
          typeof stored.id === "string" &&
          typeof stored.start === "number" &&
          Date.now() - stored.start < 86_400_000
        )
          return { id: stored.id, start: stored.start };
      }
    } catch {
      // A fresh session below.
    }
    const session = { id: crypto.randomUUID(), start: Date.now() };
    try {
      sessionStorage.setItem(key, JSON.stringify(session));
    } catch {
      // Storage blocked: this page load is the session.
    }
    return session;
  }

  private restartIfEnded() {
    if (!this.ended) return;
    this.ended = false;
    this.seen.clear();
    this.spent.clear();
    this.session = this.loadSession();
    this.push({ k: "open", at: this.clock() });
  }

  private questionOf(target: EventTarget | null): string | null {
    if (!(target instanceof Element)) return null;
    const el = target.closest<HTMLElement>("[data-step-question]");
    return el?.dataset.stepQuestion ?? null;
  }

  /** Stops the clock on the current question and starts it on `q`. */
  private timeQuestion(q: string | null) {
    this.pause();
    this.current = q;
    this.resume();
  }

  private pause() {
    if (this.sawTimer) {
      clearTimeout(this.sawTimer);
      this.sawTimer = null;
    }
    if (this.current && this.since !== null) {
      this.addTime(this.current, Date.now() - this.since);
    }
    this.since = null;
  }

  private resume() {
    if (!this.current || this.since !== null) return;
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
    this.since = Date.now();
    const q = this.current;
    if (!this.classic && !this.seen.has(q)) {
      const remaining = Math.max(0, SAW_MS - (this.spent.get(q) ?? 0));
      this.sawTimer = setTimeout(() => {
        this.sawTimer = null;
        if (this.current === q) this.markSeen(q);
      }, remaining);
    }
  }

  private addTime(q: string, ms: number) {
    this.spent.set(q, Math.min(CAP_MS, (this.spent.get(q) ?? 0) + Math.max(0, ms)));
  }

  /** Active time on `q` not yet sent, the running stretch included. */
  private take(q: string): number {
    if (this.current === q && this.since !== null) {
      this.addTime(q, Date.now() - this.since);
      this.since = Date.now();
    }
    const ms = this.spent.get(q) ?? 0;
    this.spent.delete(q);
    return Math.round(ms);
  }

  private markSeen(q: string) {
    if (this.seen.has(q) || !this.answerable.has(q)) return;
    this.seen.add(q);
    this.push({ k: "view", q, at: this.clock() });
  }

  private settle(kind: "answer" | "skip", q: string) {
    if (!this.answerable.has(q)) return;
    this.restartIfEnded();
    this.markSeen(q);
    this.push({ k: kind, q, at: this.clock(), ms: this.take(q) });
    this.flush(false);
  }

  /** The tab is going away (or hidden): send the time on the current
   * question so far, if it was seen, and everything queued. */
  private checkpoint(beacon: boolean) {
    this.pause();
    const q = this.current;
    if (q && this.seen.has(q) && !this.ended) {
      const ms = this.take(q);
      if (ms > 0) this.push({ k: "view", q, at: this.clock(), ms });
    }
    this.flush(beacon);
  }

  private push(event: StepEvent) {
    this.queue.push(event);
  }

  private flush(beacon: boolean) {
    while (this.queue.length > 0) {
      const events = this.queue.splice(0, BATCH);
      const body = JSON.stringify({
        formId: this.formId,
        versionId: this.versionId,
        sessionId: this.session.id,
        device: this.device,
        classic: this.classic,
        responseId: this.responseId(),
        elapsed: this.clock(),
        events,
      });
      try {
        if (beacon && navigator.sendBeacon?.(ENDPOINT, body)) continue;
      } catch {
        // fall through to fetch
      }
      void fetch(ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        keepalive: true,
        body,
      }).catch(() => undefined);
    }
  }
}
