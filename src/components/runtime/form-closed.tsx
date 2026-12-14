import { CalendarX2, CircleCheck } from "lucide-react";
import type { ThemeV1 } from "@/domains/forms/schema/v1";
import { Stage, stageDescClass, stageTitleClass } from "./stage";
import type { PollResults } from "@/domains/responses/after-submit";
import { PollResultsView } from "./ending-extras";
import { MadeWithBadge, MakeOneCard, type MadeWith } from "./made-with";

/**
 * What respondents see once a form has closed or filled up (master spec
 * F-46, F-47): the form's own theme and title, and the creator's message.
 * The same screen whether the link was opened after closing or the form
 * closed while someone was filling it in, on a direct link or an embed.
 */
export function FormClosedScreen({
  theme,
  title,
  message,
  embedded = false,
  button = null,
  results = null,
  done = false,
  madeWith = null,
  card = false,
}: {
  /** Haikuform's badge (growth flywheel v1); null for none. */
  madeWith?: MadeWith | null;
  /** Closed, full, not available: the "Make one free" card on a Free
   * form (not on a page Haikuform staff took down). */
  card?: boolean;
  /** Shown to someone who has already responded: a tick, not a closed
   * calendar. */
  done?: boolean;
  /** A poll's results, when the form shows them (template library
   * stage 3). */
  results?: PollResults | null;
  theme: ThemeV1;
  title: string;
  message: string;
  embedded?: boolean;
  /** The creator's website (other screens §5). */
  button?: { label: string; url: string } | null;
}) {
  return (
    <Stage
      theme={theme}
      className={embedded ? "min-h-[480px]" : "min-h-dvh"}
      data-testid="form-closed"
      badge={madeWith ? <MadeWithBadge madeWith={madeWith} /> : undefined}
    >
      {done ? (
        <CircleCheck aria-hidden className="size-9 text-(--st-primary-ink)" />
      ) : (
        <CalendarX2 aria-hidden className="size-9 text-(--st-primary-ink)" />
      )}
      <h1 className={stageTitleClass}>{title}</h1>
      <p role="status" className={`${stageDescClass} whitespace-pre-line`}>
        {message}
      </p>
      {results && results.questions.length > 0 && (
        <div className="mt-3 flex w-full justify-center">
          <PollResultsView results={results} />
        </div>
      )}
      {button && /^https?:\/\//.test(button.url) && (
        <a
          href={button.url}
          target={embedded ? "_top" : undefined}
          rel="noopener noreferrer"
          className="mt-2 inline-flex h-11 items-center rounded-[8px] bg-(--st-primary) px-5 font-semibold text-(--st-on-primary)"
        >
          {button.label}
        </a>
      )}
      {/* Lines up with the page's own text, left or centred. */}
      {card && madeWith?.card && <MakeOneCard madeWith={madeWith} place="closed" />}
    </Stage>
  );
}
