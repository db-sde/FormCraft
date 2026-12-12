import { Info } from "lucide-react";
import type { RuleV1 } from "@/domains/forms/schema/logic-model";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { formPages, questionName } from "./logic-ui";

/**
 * P1 spec 9: which pages rules show or hide, and which questions they
 * make required or optional, so owners can see why a page is missing
 * or a question has a star. Shown only when a rule does any of that.
 */
export function RuleStatesSummary({
  schema,
  rules,
}: {
  schema: FormSchemaV1;
  rules: RuleV1[];
}) {
  const live = rules
    .map((rule, i) => ({ rule, number: i + 1 }))
    .filter(({ rule }) => !rule.disabled);
  const byPage = new Map<string, { shows: number[]; hides: number[] }>();
  const byQuestion = new Map<string, { require: number[]; optional: number[] }>();
  for (const { rule, number } of live) {
    for (const a of rule.then) {
      if (a.type === "show_page" || a.type === "hide_page") {
        const entry = byPage.get(a.pageId) ?? { shows: [], hides: [] };
        (a.type === "show_page" ? entry.shows : entry.hides).push(number);
        byPage.set(a.pageId, entry);
      } else if (a.type === "require_question" || a.type === "optional_question") {
        const entry = byQuestion.get(a.questionId) ?? { require: [], optional: [] };
        (a.type === "require_question" ? entry.require : entry.optional).push(number);
        byQuestion.set(a.questionId, entry);
      }
    }
  }
  if (byPage.size === 0 && byQuestion.size === 0) return null;

  const pages = formPages(schema);
  const rulesText = (numbers: number[]) =>
    numbers.length === 1
      ? `rule ${numbers[0]}`
      : `rules ${numbers.slice(0, -1).join(", ")} and ${numbers[numbers.length - 1]}`;
  const startsHidden = pages.filter((p) => {
    const entry = byPage.get(p.id);
    return entry && entry.shows.length > 0 && entry.hides.length === 0;
  });

  return (
    <section
      aria-label="Pages and required questions"
      data-testid="rule-states"
      className="border-ink bg-card flex flex-col gap-3 rounded-lg border p-4"
    >
      {byPage.size > 0 && (
        <div className="flex flex-col gap-1.5">
          <b className="font-heading text-[17px]">Pages</b>
          <ul className="flex flex-col gap-1">
            <PageRow number={1} title={null} note="always" />
            {pages.map((p) => {
              const entry = byPage.get(p.id);
              const numbers = entry ? [...entry.shows, ...entry.hides].sort() : [];
              return (
                <PageRow
                  key={p.id}
                  number={p.number}
                  title={p.title || null}
                  note={numbers.length ? rulesText(numbers) : "always"}
                  ruled={numbers.length > 0}
                />
              );
            })}
          </ul>
        </div>
      )}
      {byQuestion.size > 0 && (
        <div className="flex flex-col gap-1.5">
          <b className="text-muted-foreground text-[12px] font-bold tracking-wide uppercase">
            Required by rules
          </b>
          <ul className="flex flex-col gap-1">
            {[...byQuestion].map(([id, entry]) => (
              <li key={id} className="flex items-center gap-2 text-[14px]">
                <span className="min-w-0 flex-1 truncate">
                  {questionName(schema, id, 48)}
                </span>
                {entry.require.length > 0 && (
                  <span className="bg-hover-wash rounded-full px-2 py-px text-[12.5px] font-semibold">
                    required by {rulesText(entry.require)}
                  </span>
                )}
                {entry.optional.length > 0 && (
                  <span className="bg-hover-wash rounded-full px-2 py-px text-[12.5px] font-semibold">
                    optional if {rulesText(entry.optional)}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      <p className="text-muted-foreground text-[13px]">
        When two rules disagree, the later rule in the list wins.
      </p>
      {startsHidden.length > 0 && (
        <p className="bg-hover-wash flex gap-2 rounded-md px-3 py-2 text-[13px] leading-[1.45]">
          <Info className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            {startsHidden.map((p) => (
              <span key={p.id} className="block">
                Page {p.number} starts hidden.{" "}
                {capitalise(rulesText(byPage.get(p.id)!.shows))}{" "}
                {byPage.get(p.id)!.shows.length === 1 ? "shows" : "show"} it.
              </span>
            ))}
            Required questions on a hidden page are skipped.
          </span>
        </p>
      )}
    </section>
  );
}

function capitalise(text: string) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function PageRow({
  number,
  title,
  note,
  ruled = false,
}: {
  number: number;
  title: string | null;
  note: string;
  ruled?: boolean;
}) {
  return (
    <li className="flex items-center gap-2 text-[14px]">
      <span className="bg-hover-wash grid size-6 shrink-0 place-items-center rounded-full text-[12px] font-bold">
        {number}
      </span>
      <span className="min-w-0 flex-1 truncate">{title ?? `Page ${number}`}</span>
      <span
        className={
          ruled
            ? "bg-hover-wash rounded-full px-2 py-px text-[12.5px] font-semibold"
            : "text-muted-foreground text-[12.5px]"
        }
      >
        {note}
      </span>
    </li>
  );
}
