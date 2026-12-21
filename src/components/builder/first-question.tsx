"use client";

import { useEffect } from "react";
import { Check, ListChecks, Sparkles } from "lucide-react";
import { ADD_KIND_META, TypeTile, type AddKind } from "./question-meta";
import { cn } from "cn";
import { TapWord } from "@/components/shared/tap-word";
import { PlanBadge } from "@/components/shared/plan-badge";
import { minimumPlan } from "@/domains/billing/entitlements";

/** The six types most forms start with (builder fixes §9), on keys 1–6. */
const COMMON: AddKind[] = [
  "short_text",
  "single_select",
  "email",
  "long_text",
  "rating",
  "yes_no",
];

function typing(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  return (
    !!el &&
    (el.isContentEditable ||
      el.tagName === "INPUT" ||
      el.tagName === "TEXTAREA" ||
      el.tagName === "SELECT" ||
      !!el.closest("[role=dialog],[role=menu],[role=listbox]"))
  );
}

/**
 * A brand-new form's canvas (builder fixes §9): the common types on
 * number keys, every type behind "/", and a way to have AI draft it.
 */
export function FirstQuestionCard({
  onAdd,
  onDescribe,
  describeLocked = false,
}: {
  /** AI drafting isn't on the plan: badged; the dialog says why. */
  describeLocked?: boolean;
  onAdd: (type: AddKind) => void;
  /** "Describe your form and let AI draft it", when the form has it. */
  onDescribe?: () => void;
}) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey || typing(e.target)) return;
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= COMMON.length) {
        e.preventDefault();
        onAdd(COMMON[n - 1]!);
      } else if (e.key === "/") {
        e.preventDefault();
        openAllTypes();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onAdd]);

  return (
    <div className="flex min-h-full flex-col items-center gap-3.5 px-9 py-7">
      <div className="flex w-full max-w-[880px] items-center gap-2.5">
        <span className="border-ink bg-card rounded-full border px-2.5 py-[5px] text-[11.5px] font-bold tracking-[0.1em] uppercase">
          First question
        </span>
        <span className="text-muted-foreground truncate text-[13px]">
          Pick a type to add it. You can change the type later in the right panel.
        </span>
      </div>
      <section
        aria-labelledby="first-question-title"
        className="border-ink shadow-lift flex w-full max-w-[860px] flex-col gap-5 rounded-lg border bg-white px-10 py-10"
      >
        <div className="flex flex-col gap-1.5">
          <h2
            id="first-question-title"
            className="font-heading text-[28px] leading-tight font-bold"
          >
            Add your first question
          </h2>
          <p className="text-muted-foreground text-[14.5px]">
            The most used types are here. Press a number key to add one.
          </p>
        </div>
        <div
          role="list"
          aria-label="Common question types"
          className="grid grid-cols-3 gap-2.5 max-md:grid-cols-2"
        >
          {COMMON.map((type, i) => (
            <button
              key={type}
              type="button"
              role="listitem"
              onClick={() => onAdd(type)}
              className="fc-focus border-ink hover:bg-accent flex h-14 items-center gap-2.5 rounded-md border px-3 text-left text-[14px] font-semibold"
            >
              <TypeTile type={type} size={30} />
              <span className="flex-1">{ADD_KIND_META[type].label}</span>
              <kbd className="border-input text-muted-foreground rounded-[4px] border px-1.5 font-sans text-xs">
                {i + 1}
              </kbd>
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={openAllTypes}
            className="fc-focus border-ink hover:bg-hover-wash flex h-10 items-center gap-2 rounded-sm border border-dashed px-3.5 text-sm font-bold"
          >
            All question types
            <kbd className="border-input text-muted-foreground rounded-[4px] border px-1.5 font-sans text-xs font-normal">
              /
            </kbd>
          </button>
          {onDescribe && (
            <button
              type="button"
              onClick={onDescribe}
              className="fc-focus hover:bg-hover-wash flex h-10 items-center gap-2 rounded-sm px-3 text-sm font-semibold"
            >
              <Sparkles className="size-4" /> Describe your form and let AI draft it
              {describeLocked && minimumPlan("ai_form_tools") && (
                <PlanBadge plan={minimumPlan("ai_form_tools")!} />
              )}
            </button>
          )}
        </div>
      </section>
      <p className="text-muted-foreground max-w-[860px] text-center text-[12.5px]">
        The welcome screen and the “{"Thank you!"}” ending are already set up. Edit them
        from the left any time.
      </p>
    </div>
  );
}

/** The "Add question" menu in the left column, opened from elsewhere. */
function openAllTypes() {
  document.querySelector<HTMLButtonElement>("[data-add-question]")?.click();
}

/** "Get it ready to share" (builder fixes §9): four steps, ticked as
 * they're done; gone once the form is published. */
export function ReadyChecklist({
  formName,
  hasQuestion,
  endingTitle,
  published,
}: {
  formName: string;
  hasQuestion: boolean;
  endingTitle: string;
  published: boolean;
}) {
  const named = formName.trim() !== "" && formName.trim() !== "Untitled form";
  const steps = [
    {
      done: named,
      title: "Name your form",
      hint: (
        <>
          {named && `“${formName.trim()}”. `}
          <TapWord capital /> the name above to change it.
        </>
      ),
    },
    {
      done: hasQuestion,
      title: "Add your first question",
      hint: "Pick a type on the card",
    },
    {
      done: hasQuestion,
      title: "Check the ending",
      hint: `“${endingTitle || "Thank you!"}” is ready to go`,
    },
    {
      done: published,
      title: "Publish and share",
      hint: hasQuestion
        ? "Publish is ready when you are"
        : "Publish turns on after your first question",
    },
  ];
  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex items-center gap-2.5">
        <span className="border-ink grid size-[34px] place-items-center rounded-[8px] border bg-[var(--qt-screens-bg)] text-[var(--qt-screens-fg)]">
          <ListChecks className="size-[17px]" />
        </span>
        <div className="flex flex-col leading-tight">
          <b className="text-[15px]">Get it ready to share</b>
          <small className="text-muted-foreground text-[12.5px]">Four quick steps</small>
        </div>
      </div>
      <ol className="flex flex-col gap-2">
        {steps.map((step, i) => (
          <li
            key={step.title}
            className={cn(
              "flex items-start gap-2.5 rounded-sm border px-3 py-2.5",
              step.done ? "border-border" : "border-ink bg-card",
            )}
          >
            <span
              className={cn(
                "grid size-6 shrink-0 place-items-center rounded-full border text-xs font-bold",
                step.done
                  ? "bg-primary border-primary text-primary-foreground"
                  : "border-ink",
              )}
            >
              {step.done ? <Check className="size-3.5" strokeWidth={3} /> : i + 1}
            </span>
            <span className="flex flex-col leading-snug">
              <span
                className={cn(
                  "text-[13.5px] font-semibold",
                  step.done && "line-through opacity-70",
                )}
              >
                {step.title}
              </span>
              <small className="text-muted-foreground text-[12.5px]">{step.hint}</small>
            </span>
          </li>
        ))}
      </ol>
      <p className="text-muted-foreground text-[12.5px]">
        This list goes away once the form is published.
      </p>
    </div>
  );
}
