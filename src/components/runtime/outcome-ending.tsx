import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { listText } from "@/domains/logic/recall";
import { scoreBars, type EndingOutcome } from "@/domains/quiz/outcomes";

/**
 * Outcome quizzes (P3 spec 56) on the respondent's ending: the outcome's
 * image or emoji above the title, and below the text "You're also The
 * Foodie" (tied outcomes) and "How you scored". `schema` is the form in
 * the respondent's language. Points are never shown while answering.
 */

function own(schema: FormSchemaV1, outcome: EndingOutcome) {
  return outcome.key
    ? schema.outcomes?.list.find((o) => o.key === outcome.key)
    : undefined;
}

/** Above the ending's title. */
/** The outcome has a picture or emoji of its own: it stands in for the
 * ending's icon, live and on a test alike (HF-117). */
export function outcomeHasArt(schema: FormSchemaV1, outcome: EndingOutcome): boolean {
  const mine = own(schema, outcome);
  return !!(mine?.imageUrl || mine?.emoji);
}

export function OutcomeBadge({
  schema,
  outcome,
}: {
  schema: FormSchemaV1;
  outcome: EndingOutcome;
}) {
  const mine = own(schema, outcome);
  if (!mine) return null;
  if (mine.imageUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={mine.imageUrl}
        alt=""
        data-fc="outcome-image"
        className="size-24 rounded-[14px] object-cover"
      />
    );
  }
  if (!mine.emoji) return null;
  return (
    <span aria-hidden data-fc="outcome-emoji" className="text-[56px] leading-none">
      {mine.emoji}
    </span>
  );
}

/** When the ending's own text doesn't name the outcome: its name and
 * description, so the page always says what they got. */
export function OutcomeSummary({
  schema,
  outcome,
}: {
  schema: FormSchemaV1;
  outcome: EndingOutcome;
}) {
  const mine = own(schema, outcome);
  if (!mine) return null;
  return (
    <div data-fc="outcome-summary" className="flex max-w-[460px] flex-col gap-1">
      <p className="text-[20px] font-semibold text-(--st-text)">{mine.label}</p>
      {mine.description && (
        <p className="text-[15px] text-(--st-muted)">{mine.description}</p>
      )}
    </div>
  );
}

/** Below the ending's text. */
export function OutcomeExtras({
  schema,
  outcome,
}: {
  schema: FormSchemaV1;
  outcome: EndingOutcome;
}) {
  const outcomes = schema.outcomes;
  if (!outcomes) return null;
  const labelOf = (key: string) => outcomes.list.find((o) => o.key === key)?.label ?? key;
  const also = outcome.alsoKeys.map(labelOf);
  const bars = outcomes.showScores ? scoreBars(outcomes, outcome.points) : [];
  return (
    <>
      {also.length > 0 && (
        <p data-fc="outcome-also" className="text-[15px] font-semibold text-(--st-text)">
          You&apos;re also {listText(also)}.
        </p>
      )}
      {bars.length > 0 && (
        <section
          aria-label="How you scored"
          data-fc="outcome-scores"
          className="flex w-full max-w-[460px] flex-col gap-2.5 text-left"
        >
          <h3 className="text-[16px] font-semibold">How you scored</h3>
          <ul className="flex flex-col gap-2">
            {bars.map(({ outcome: o, percent }) => (
              <li key={o.id} className="flex flex-col gap-1">
                <div className="flex items-baseline justify-between gap-3 text-[14.5px]">
                  <span className={o.key === outcome.key ? "font-semibold" : undefined}>
                    {o.emoji && !o.imageUrl ? (
                      <span aria-hidden className="mr-1.5">
                        {o.emoji}
                      </span>
                    ) : null}
                    {o.label}
                  </span>
                  <span className="shrink-0 font-semibold tabular-nums">{percent}%</span>
                </div>
                <div
                  aria-hidden
                  className="h-2 overflow-hidden rounded-full bg-(--st-line)"
                >
                  <div
                    className="h-full rounded-full bg-(--st-primary)"
                    style={{ width: `${percent}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

/** Whether the ending's own text already names the outcome. */
export function namesOutcome(...texts: (string | undefined)[]): boolean {
  return texts.some((t) => !!t && /\{\{\s*outcome[\s.|}]/.test(t));
}
