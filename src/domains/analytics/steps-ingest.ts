import { z } from "zod";
import { STEP_DEVICES } from "./steps";

/** At most this many events in one batch; the tracker sends far fewer. */
export const STEP_BATCH_MAX = 40;
/** A session's clock runs at most a day. */
const DAY_MS = 86_400_000;

/**
 * One batch from the public form's step tracker: ids and times only,
 * never answers. Times are milliseconds since the session started, by
 * the browser's clock; `elapsed` is that clock when the batch was sent,
 * so the server can place every event on its own clock.
 */
export const StepBatch = z.object({
  formId: z.string().uuid(),
  versionId: z.string().uuid(),
  sessionId: z.string().uuid(),
  device: z.enum(STEP_DEVICES),
  classic: z.boolean().optional(),
  /** The response this visit started, once it has one. Its views feed
   * Summary's per-question reach (response_question_reach). */
  responseId: z.string().uuid().optional(),
  elapsed: z.number().int().min(0).max(DAY_MS),
  events: z
    .array(
      z.object({
        // "drop": this visit was a blocked repeat (P1 spec 8) and isn't
        // counted at all.
        k: z.enum(["open", "view", "answer", "skip", "end", "drop"]),
        q: z
          .string()
          .regex(/^[A-Za-z0-9_-]{1,64}$/)
          .optional(),
        at: z.number().int().min(0).max(DAY_MS),
        ms: z.number().int().min(0).max(600_000).optional(),
      }),
    )
    .min(1)
    .max(STEP_BATCH_MAX),
});
export type StepBatch = z.infer<typeof StepBatch>;

export type StoredStepEvent = {
  kind: StepBatch["events"][number]["k"];
  q?: string;
  at: string;
  ms?: number;
};

/**
 * The events to store, on the server's clock: question events only for
 * the version's answerable questions (anything else is dropped), and
 * nothing dated after the batch was sent.
 */
export function placeStepEvents(
  batch: StepBatch,
  questionIds: ReadonlySet<string>,
  now: number = Date.now(),
): { startedAt: string; events: StoredStepEvent[] } {
  const start = now - batch.elapsed;
  const events: StoredStepEvent[] = [];
  for (const e of batch.events) {
    const needsQuestion = e.k === "view" || e.k === "answer" || e.k === "skip";
    if (needsQuestion && (!e.q || !questionIds.has(e.q))) continue;
    const at = new Date(start + Math.min(e.at, batch.elapsed)).toISOString();
    events.push({
      kind: e.k,
      ...(needsQuestion ? { q: e.q } : {}),
      at,
      ...(e.ms !== undefined ? { ms: e.ms } : {}),
    });
  }
  return { startedAt: new Date(start).toISOString(), events };
}
