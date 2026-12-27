import { Check, X } from "lucide-react";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import type { EndingExtras, PollResults } from "@/domains/responses/after-submit";
import { answerChoices } from "@/domains/responses/after-submit";
import { formatAnswerValue } from "@/domains/responses/format";
import { RECALL_PATTERN } from "@/domains/logic/recall";
import { cn } from "cn";
import { EditLinkBox } from "./edit-link-box";
import { EndingDocuments } from "./ending-documents";

const plain = (text: string) => text.replace(RECALL_PATTERN, "…").trim();

/**
 * Below an ending (template library stage 3): a poll's results so far,
 * or a note that they come when it closes, and a quiz's answer review.
 * In the form's own theme; left-aligned so the bars and answers read
 * as a list.
 */
export function EndingExtrasView({
  extras,
  schema,
  answers,
}: {
  extras: EndingExtras;
  schema: FormSchemaV1;
  answers: Record<string, unknown>;
}) {
  return (
    <>
      {extras.pollResults && extras.pollResults.questions.length > 0 && (
        <PollResultsView results={extras.pollResults} answers={answers} />
      )}
      {extras.resultsLater && (
        <p className="text-[14px] text-(--st-muted)">
          The results will show here once the poll closes.
        </p>
      )}
      {extras.review && extras.review.length > 0 && (
        <AnswerReview review={extras.review} schema={schema} answers={answers} />
      )}
      {extras.documents && extras.documents.length > 0 && (
        <EndingDocuments documents={extras.documents} />
      )}
      {extras.signing && (
        <section
          aria-label="Sign the document"
          data-testid="ending-signing"
          className="flex w-full max-w-[460px] flex-col gap-2 rounded-(--st-br) border border-(--st-line) p-4 text-left"
        >
          <p className="text-[15px] font-semibold text-(--st-text)">
            One more step: sign the document
          </p>
          <p className="text-[13px] text-(--st-muted)">
            {extras.signingAlone
              ? "Review it and sign. You get the signed copy."
              : "Review it and sign. The others sign after you, and everyone gets the signed copy."}
          </p>
          <a
            href={extras.signing}
            className="w-fit rounded-(--st-br) bg-(--st-primary) px-4 py-2 text-[14px] font-semibold text-(--st-on-primary)"
          >
            Review and sign
          </a>
        </section>
      )}
      {extras.approvalStatus && (
        <section
          aria-label="Your approval"
          data-testid="approval-status-link"
          className="flex w-full max-w-[460px] flex-col gap-2 rounded-(--st-br) border border-(--st-line) p-4 text-left"
        >
          <p className="text-[15px] font-semibold text-(--st-text)">
            Your response is waiting for approval
          </p>
          <p className="text-[13px] text-(--st-muted)">
            Keep this link to see where it stands. You also get an email when it&apos;s
            decided.
          </p>
          <a
            href={extras.approvalStatus}
            target="_blank"
            rel="noreferrer"
            className="text-[14px] font-semibold break-all text-(--st-text) underline"
          >
            See the approval status
          </a>
        </section>
      )}
      {extras.editLink && (
        <EditLinkBox url={extras.editLink.url} expiresAt={extras.editLink.expiresAt} />
      )}
    </>
  );
}

/** The totals for each choice question, the respondent's own picks
 * marked. Also on the closed form's screen. */
export function PollResultsView({
  results,
  answers = {},
}: {
  results: PollResults;
  answers?: Record<string, unknown>;
}) {
  return (
    <section
      aria-label="Results so far"
      className="flex w-full max-w-[520px] flex-col gap-5 text-left"
    >
      {results.questions.map((q) => {
        const mine = new Set(answerChoices(answers[q.questionId]));
        return (
          <div key={q.questionId} className="flex flex-col gap-2.5">
            <div className="flex items-baseline justify-between gap-3">
              <h3 className="text-[16px] leading-snug font-semibold">{plain(q.label)}</h3>
              <span className="shrink-0 text-[13px] text-(--st-muted) tabular-nums">
                {q.answered} {q.answered === 1 ? "vote" : "votes"}
              </span>
            </div>
            <ul className="flex flex-col gap-2">
              {q.choices.map((c) => (
                <li key={c.id} className="flex flex-col gap-1">
                  <div className="flex items-baseline justify-between gap-3 text-[14.5px]">
                    <span className={cn(mine.has(c.id) && "font-semibold")}>
                      {plain(c.label)}
                      {mine.has(c.id) && (
                        <span className="font-normal text-(--st-muted)">
                          {" "}
                          · your vote
                        </span>
                      )}
                    </span>
                    <span className="shrink-0 font-semibold tabular-nums">
                      {c.percent}%
                    </span>
                  </div>
                  <div
                    aria-hidden
                    className="h-2 overflow-hidden rounded-full bg-(--st-line)"
                  >
                    <div
                      className="h-full rounded-full bg-(--st-primary)"
                      style={{ width: `${c.percent}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}

function AnswerReview({
  review,
  schema,
  answers,
}: {
  review: NonNullable<EndingExtras["review"]>;
  schema: FormSchemaV1;
  answers: Record<string, unknown>;
}) {
  const byId = new Map(schema.questions.map((q) => [q.id, q]));
  const right = review.filter((r) => r.right).length;
  return (
    <section
      aria-labelledby="answer-review"
      className="flex w-full max-w-[560px] flex-col gap-3 text-left"
    >
      <h3 id="answer-review" className="text-[17px] font-bold">
        Your answers{" "}
        <span className="font-normal text-(--st-muted)">
          · {right} of {review.length} right
        </span>
      </h3>
      <ol className="flex flex-col gap-2.5">
        {review.map((item) => {
          const question = byId.get(item.questionId);
          if (!question) return null;
          const options =
            "options" in question.settings && Array.isArray(question.settings.options)
              ? (question.settings.options as { id: string; label: string }[])
              : [];
          const correct = options
            .filter((o) => item.correct.includes(o.id))
            .map((o) => o.label)
            .join(", ");
          return (
            <li
              key={item.questionId}
              className="flex gap-3 rounded-[12px] border border-(--st-line) px-4 py-3"
            >
              <span
                className={cn(
                  "mt-0.5 grid size-6 shrink-0 place-items-center rounded-full",
                  item.right
                    ? "bg-(--st-primary) text-(--st-on-primary)"
                    : "border border-(--st-line) text-(--st-muted)",
                )}
              >
                {item.right ? (
                  <Check aria-hidden className="size-3.5" strokeWidth={3} />
                ) : (
                  <X aria-hidden className="size-3.5" strokeWidth={3} />
                )}
                <span className="sr-only">{item.right ? "Right" : "Not right"}</span>
              </span>
              <div className="flex min-w-0 flex-col gap-1 text-[14.5px] leading-snug">
                <p className="font-semibold">{plain(question.label)}</p>
                <p>
                  <span className="text-(--st-muted)">Your answer: </span>
                  {formatAnswerValue(question, answers[item.questionId]) || "—"}
                </p>
                {!item.right && correct && (
                  <p>
                    <span className="text-(--st-muted)">Right answer: </span>
                    <strong>{correct}</strong>
                  </p>
                )}
                {item.explanation && (
                  <p className="text-(--st-muted)">{plain(item.explanation)}</p>
                )}
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
