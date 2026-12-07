import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { NON_ANSWERABLE_TYPES } from "@/domains/forms/schema/question-types";
import { RECALL_PATTERN } from "@/domains/logic/recall";
import { questionTypeLabel } from "@/components/builder/question-meta";

/** Options shown per question before "+N more". */
const OPTIONS_SHOWN = 8;

/** Recalled answers ({{answer:q1}}, {{score}}) read as "…" here. */
const plain = (text: string) => text.replace(RECALL_PATTERN, "…");

/**
 * A template's questions and endings as text (library README §9): the
 * read-only preview on its public page, which search engines read too.
 * Quiz answers aren't marked.
 */
export function TemplateQuestions({ schema }: { schema: FormSchemaV1 }) {
  const questions = [...schema.questions]
    .sort((a, b) => a.order - b.order)
    .filter((q) => !NON_ANSWERABLE_TYPES.has(q.type));
  return (
    <div className="flex flex-col gap-6">
      <ol className="flex flex-col gap-2.5">
        {questions.map((q, i) => {
          const options =
            "options" in q.settings && Array.isArray(q.settings.options)
              ? (q.settings.options as { id: string; label: string }[])
              : [];
          return (
            <li
              key={q.id}
              className="bg-card flex gap-3 rounded-[14px] border px-4 py-3.5"
            >
              <span className="text-muted-foreground w-6 shrink-0 pt-0.5 text-[13px] font-semibold tabular-nums">
                {i + 1}
              </span>
              <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                <p className="text-[15.5px] leading-snug font-semibold text-pretty">
                  {plain(q.label)}
                  {q.required && (
                    <span className="text-muted-foreground font-normal"> (required)</span>
                  )}
                </p>
                {q.description && (
                  <p className="text-muted-foreground text-[14px] leading-snug">
                    {plain(q.description)}
                  </p>
                )}
                <p className="text-muted-foreground text-[12.5px] font-medium">
                  {questionTypeLabel(q)}
                </p>
                {options.length > 0 && (
                  <ul className="flex flex-wrap gap-1.5">
                    {options.slice(0, OPTIONS_SHOWN).map((o) => (
                      <li
                        key={o.id}
                        className="border-input rounded-full border px-2.5 py-0.5 text-[13px]"
                      >
                        {plain(o.label)}
                      </li>
                    ))}
                    {options.length > OPTIONS_SHOWN && (
                      <li className="text-muted-foreground px-1 py-0.5 text-[13px]">
                        +{options.length - OPTIONS_SHOWN} more
                      </li>
                    )}
                  </ul>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      {schema.endings.length > 0 && (
        <div className="flex flex-col gap-2.5">
          <h3 className="font-heading text-[18px] font-bold">
            {schema.endings.length === 1
              ? "The ending"
              : `${schema.endings.length} endings`}
          </h3>
          <ul className="flex flex-col gap-2">
            {schema.endings.map((e) => (
              <li
                key={e.id}
                className="bg-card rounded-[14px] border px-4 py-3 text-[15px]"
              >
                <span className="font-semibold">{plain(e.title)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
