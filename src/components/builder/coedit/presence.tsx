"use client";

import { MousePointer2 } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { faceStack, firstName, targetLabel, type Person } from "@/domains/coedit/rules";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import type { Cursor } from "./use-coedit";
import { cn } from "cn";

/** A round face with initials in the person's colour. */
export function Face({
  person,
  size = 28,
  className,
}: {
  person: Pick<Person, "initials" | "colour" | "name">;
  size?: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white",
        className,
      )}
      style={{
        width: size,
        height: size,
        background: person.colour,
        fontSize: size <= 24 ? 10 : 11,
      }}
    >
      {person.initials}
    </span>
  );
}

/** "Ravi Kumar · editing Question 4" */
function whatDoing(person: Person, schema: FormSchemaV1 | null, you: boolean): string {
  const name = you ? `${person.name} (you)` : person.name;
  if (person.mode === "view") return `${name} · viewing`;
  const target = person.selected[0];
  if (!target) return name;
  return `${name} · editing ${targetLabel(target, schema)}`;
}

/** The pill bar's avatar stack: up to 4 faces, then "+3". */
export function FaceStack({
  people,
  me,
  schema,
}: {
  people: Person[];
  me: string | null;
  schema: FormSchemaV1 | null;
}) {
  if (people.length <= 1) return null;
  const { shown, more } = faceStack(people);
  return (
    <span
      className="flex shrink-0 items-center"
      data-testid="coedit-faces"
      aria-label={`${people.length} people in this form`}
    >
      {shown.map((p, i) => (
        <Tooltip key={p.userId}>
          <TooltipTrigger asChild>
            <span
              tabIndex={0}
              className={cn(
                "fc-focus rounded-full ring-2 ring-white dark:ring-[#1b1d22]",
                i > 0 && "-ml-1.5",
              )}
              data-testid="coedit-face"
            >
              <Face person={p} size={28} />
              <span className="sr-only">{whatDoing(p, schema, p.userId === me)}</span>
            </span>
          </TooltipTrigger>
          <TooltipContent>{whatDoing(p, schema, p.userId === me)}</TooltipContent>
        </Tooltip>
      ))}
      {more > 0 && (
        <Tooltip>
          <TooltipTrigger asChild>
            <span
              tabIndex={0}
              className="fc-focus bg-silk text-foreground -ml-1.5 inline-flex size-7 items-center justify-center rounded-full text-[11px] font-bold ring-2 ring-white"
            >
              +{more}
            </span>
          </TooltipTrigger>
          <TooltipContent>
            {people
              .slice(4)
              .map((p) => p.name)
              .join(", ")}
          </TooltipContent>
        </Tooltip>
      )}
    </span>
  );
}

/** The ring with initials on a question someone else has open. */
export function QuestionRings({ people }: { people: Person[] }) {
  if (people.length === 0) return null;
  return (
    <span className="ml-auto flex shrink-0 items-center" data-testid="coedit-ring">
      {people.slice(0, 2).map((p, i) => (
        <span
          key={p.userId}
          title={`${p.name} has this open`}
          className={cn("rounded-full", i > 0 && "-ml-1")}
          style={{ boxShadow: `0 0 0 2px ${p.colour}` }}
        >
          <Face person={p} size={20} />
        </span>
      ))}
    </span>
  );
}

/** Other people's pointers, placed by percentage of the board. */
export function CursorLayer({ cursors }: { cursors: Cursor[] }) {
  if (cursors.length === 0) return null;
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 z-30 overflow-hidden"
    >
      {cursors.map((c) => (
        <span
          key={c.session}
          data-testid="coedit-cursor"
          className="absolute flex items-start gap-0.5 transition-[left,top] duration-100 ease-linear"
          style={{ left: `${c.x}%`, top: `${c.y}%` }}
        >
          <MousePointer2
            className="size-4 drop-shadow-sm"
            style={{ color: c.colour, fill: c.colour }}
          />
          <span
            className="mt-3 rounded-[6px] px-1.5 py-0.5 text-[11px] font-bold whitespace-nowrap text-white"
            style={{ background: c.colour }}
          >
            {firstName(c.name)}
          </span>
        </span>
      ))}
    </div>
  );
}
