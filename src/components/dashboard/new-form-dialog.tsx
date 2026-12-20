"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import {
  ChevronRight,
  FilePlus,
  Link2,
  LayoutTemplate,
  Plus,
  Sparkles,
} from "lucide-react";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { useMediaQuery } from "@/lib/use-media-query";
import {
  createBlankFormAction,
  listStarterTemplatesAction,
  startNewFormAction,
} from "@/app/(dashboard)/actions";
import { Button, ButtonSpinner } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { PlanBadge } from "@/components/shared/plan-badge";
import { PlanLockNote } from "@/components/shared/plan-gate";
import { minimumPlan } from "@/domains/billing/entitlements";
import { cn } from "cn";

/** "Skip this next time and start blank", per browser. */
export const SKIP_NEW_FORM_DIALOG = "hk-new-form-skip";

type How = "blank" | "template" | "ai";

const CHOICES: { id: How; title: string; body: string; icon: typeof FilePlus }[] = [
  {
    id: "blank",
    title: "Blank form",
    body: "Start empty and add questions yourself.",
    icon: FilePlus,
  },
  {
    id: "template",
    title: "From a template",
    body: "Pick a ready-made form and change anything you like.",
    icon: LayoutTemplate,
  },
  {
    id: "ai",
    title: "Describe it with AI",
    body: "Say what you need and get a first draft to edit.",
    icon: Sparkles,
  },
];

const GO_LABEL: Record<How, string> = {
  blank: "Create blank form",
  template: "Use this template",
  ai: "Draft it with AI",
};

function skipping(): boolean {
  try {
    return localStorage.getItem(SKIP_NEW_FORM_DIALOG) === "1";
  } catch {
    return false;
  }
}

/**
 * "New form" (builder fixes §5): asks for a name and how to start, blank
 * by default. Number keys 1–3 pick, Enter creates. "Skip this next time"
 * makes the button go straight to a blank form.
 */
export function NewFormButton({
  className,
  aiLocked = false,
  floating = false,
}: {
  className?: string;
  /** AI drafting isn't on the plan: the phone sheet says "Paid plans". */
  aiLocked?: boolean;
  /** The phone dashboard's round button above the tab bar (P1-1). */
  floating?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const phone = useMediaQuery("(max-width: 767px)");
  return (
    <>
      <Button
        className={cn(
          floating
            ? "shadow-card h-[52px] rounded-full px-5 text-[15px]"
            : "shadow-card h-11 w-full",
          className,
        )}
        disabled={pending}
        onClick={() => {
          if (skipping()) startTransition(() => createBlankFormAction());
          else setOpen(true);
        }}
      >
        {pending ? (
          <ButtonSpinner />
        ) : (
          <Plus className={floating ? "size-[18px]" : undefined} />
        )}
        {pending ? "Creating…" : "New form"}
      </Button>
      {open &&
        (phone ? (
          <NewFormSheet aiLocked={aiLocked} onClose={() => setOpen(false)} />
        ) : (
          <NewFormDialog aiLocked={aiLocked} onClose={() => setOpen(false)} />
        ))}
    </>
  );
}

/**
 * "Start a new form" on a phone (phone fixes P1-2): a name, then blank
 * (the default, created from the button below) or one row each to a
 * template, an AI draft or an import, which live on Templates.
 */
function NewFormSheet({ aiLocked, onClose }: { aiLocked: boolean; onClose: () => void }) {
  const [state, action, pending] = useActionState(startNewFormAction, null);
  const row =
    "fc-focus border-border bg-card flex min-h-16 items-center gap-3.5 rounded-[14px] border px-3.5 py-2.5 text-left";
  const icon =
    "grid size-10 shrink-0 place-items-center rounded-[10px] bg-[var(--alert-info-bg)] text-[var(--alert-info-fg)]";
  const go = (
    href: string,
    Icon: typeof FilePlus,
    title: React.ReactNode,
    body: string,
  ) => (
    <Link href={href} onClick={onClose} className={row}>
      <span className={icon}>
        <Icon className="size-5" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[15px] font-bold">{title}</span>
        <span className="text-muted-foreground text-[13px]">{body}</span>
      </span>
      <ChevronRight className="text-muted-foreground size-5 shrink-0" />
    </Link>
  );
  return (
    <BottomSheet
      open
      onOpenChange={(next) => !next && !pending && onClose()}
      title="Start a new form"
      footer={
        <Button
          type="submit"
          form="new-form-sheet"
          disabled={pending}
          className="h-12 w-full rounded-full text-[15px]"
        >
          {pending && <ButtonSpinner />}
          {pending ? "Creating your form…" : "Create blank form"}
        </Button>
      }
    >
      <form id="new-form-sheet" action={action} className="flex flex-col gap-3">
        <input type="hidden" name="how" value="blank" />
        <label className="flex flex-col gap-1.5">
          <span className="text-[14px] font-semibold">Form name</span>
          <Input
            name="name"
            placeholder="Untitled form"
            maxLength={200}
            className="h-12 text-base"
          />
        </label>
        <div
          aria-current="true"
          className={cn(row, "border-primary shadow-[inset_0_0_0_1px_var(--primary)]")}
        >
          <span className={icon}>
            <FilePlus className="size-5" />
          </span>
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-[15px] font-bold">Blank form</span>
            <span className="text-muted-foreground text-[13px]">
              Add your own questions
            </span>
          </span>
        </div>
        {go(
          "/templates",
          LayoutTemplate,
          "From a template",
          "RSVP, feedback, job application and more",
        )}
        {go(
          "/templates#describe",
          Sparkles,
          <>
            Describe it{" "}
            {aiLocked && (
              <span className="ml-1 rounded-full bg-[var(--chip-changes-bg)] px-2 py-0.5 align-middle text-[11px] font-bold text-[var(--chip-changes-fg)]">
                Paid plans
              </span>
            )}
          </>,
          "Type what you need, we draft the questions",
        )}
        {go(
          "/templates#import",
          Link2,
          "Import from a link",
          "Paste a link to a form you already have",
        )}
        {go(
          "/imports",
          Link2,
          "Import from another tool",
          "Typeform, Jotform, SurveyMonkey and more, with past responses",
        )}
        {state?.message && (
          <p role="alert" className="text-destructive text-[13px]">
            {state.message}
          </p>
        )}
      </form>
    </BottomSheet>
  );
}

function typingIn(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA");
}

export function NewFormDialog({
  onClose,
  aiLocked = false,
}: {
  onClose: () => void;
  /** AI drafting isn't on the plan: badged, with Upgrade (retest HF-11). */
  aiLocked?: boolean;
}) {
  const [state, action, pending] = useActionState(startNewFormAction, null);
  const [how, setHow] = useState<How>("blank");
  const [templates, setTemplates] = useState<
    { id: string; title: string; category: string }[] | null
  >(null);
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [prompt, setPrompt] = useState("");
  const [skip, setSkip] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    void listStarterTemplatesAction().then(
      (list) => {
        setTemplates(list);
        setTemplateId((id) => id ?? list[0]?.id ?? null);
      },
      () => setTemplates([]),
    );
  }, []);

  const ready =
    how === "blank" ||
    (how === "template" && !!templateId) ||
    (how === "ai" && !aiLocked && prompt.trim() !== "");

  return (
    <Dialog open onOpenChange={(next) => !next && !pending && onClose()}>
      <DialogContent
        className="sm:max-w-[620px]"
        onOpenAutoFocus={(e) => {
          e.preventDefault();
          nameRef.current?.focus();
          nameRef.current?.select();
        }}
        onKeyDown={(e) => {
          if (typingIn(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
          const n = Number(e.key);
          if (n >= 1 && n <= CHOICES.length) {
            e.preventDefault();
            setHow(CHOICES[n - 1]!.id);
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>Start a new form</DialogTitle>
          <DialogDescription className="sr-only">
            Name it and choose how to start: blank, from a template or described with AI,
            or import a form you already have.
          </DialogDescription>
        </DialogHeader>
        <form
          ref={formRef}
          action={(data) => {
            try {
              if (skip) localStorage.setItem(SKIP_NEW_FORM_DIALOG, "1");
            } catch {
              // Storage unavailable: it asks again next time.
            }
            action(data);
          }}
          className="flex flex-col gap-4"
        >
          <input type="hidden" name="how" value={how} />
          {how === "template" && templateId && (
            <input type="hidden" name="templateId" value={templateId} />
          )}
          <label className="flex flex-col gap-1.5">
            <span className="text-[13.5px] font-semibold">Form name</span>
            <Input
              ref={nameRef}
              name="name"
              placeholder="Untitled form"
              maxLength={200}
              className="h-10"
            />
          </label>
          <div className="flex flex-col gap-1.5">
            <span id="new-form-how" className="text-[13.5px] font-semibold">
              How do you want to start?
            </span>
            <div
              role="radiogroup"
              aria-labelledby="new-form-how"
              className="grid gap-2 sm:grid-cols-3"
              onKeyDown={(e) => {
                if (!["ArrowRight", "ArrowDown", "ArrowLeft", "ArrowUp"].includes(e.key))
                  return;
                e.preventDefault();
                const at = CHOICES.findIndex((c) => c.id === how);
                const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : -1;
                const next = CHOICES[(at + step + CHOICES.length) % CHOICES.length]!;
                setHow(next.id);
                e.currentTarget
                  .querySelector<HTMLButtonElement>(`[data-how="${next.id}"]`)
                  ?.focus();
              }}
            >
              {CHOICES.map((choice, i) => {
                const on = how === choice.id;
                return (
                  <button
                    key={choice.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    data-how={choice.id}
                    tabIndex={on ? 0 : -1}
                    onClick={() => setHow(choice.id)}
                    className={cn(
                      "fc-focus relative flex flex-col items-start gap-1 rounded-md border p-3 text-left",
                      on
                        ? "border-primary bg-primary/6 shadow-[inset_0_0_0_1px_var(--primary)]"
                        : "border-input hover:border-ink",
                    )}
                  >
                    <span className="flex w-full items-center gap-2">
                      <choice.icon className="size-4" />
                      <kbd className="border-input text-muted-foreground ml-auto rounded-[4px] border px-1.5 font-sans text-xs">
                        {i + 1}
                      </kbd>
                    </span>
                    <b className="text-[14px]">{choice.title}</b>
                    <small className="text-muted-foreground text-[12.5px] leading-snug">
                      {choice.body}
                    </small>
                    {choice.id === "blank" && (
                      <span className="border-input text-muted-foreground mt-0.5 rounded-full border px-1.5 py-px text-[10.5px] font-bold">
                        Default
                      </span>
                    )}
                    {choice.id === "ai" && aiLocked && minimumPlan("ai_form_tools") && (
                      <PlanBadge
                        plan={minimumPlan("ai_form_tools")!}
                        className="mt-0.5"
                      />
                    )}
                  </button>
                );
              })}
            </div>
            {/* Import lives on Templates, as on the phone sheet (import
                bug IMP-02). */}
            <p className="text-muted-foreground text-[13px]">
              Already have it in Google Forms or Typeform?{" "}
              <Link
                href="/templates#import"
                onClick={onClose}
                className="fc-focus text-primary inline-flex items-center gap-1 rounded-xs font-semibold hover:underline"
              >
                <Link2 className="size-3.5" />
                Import from a link
              </Link>{" "}
              or{" "}
              <Link
                href="/imports"
                onClick={onClose}
                className="fc-focus text-primary inline-flex items-center gap-1 rounded-xs font-semibold hover:underline"
              >
                import from another tool
              </Link>
            </p>
          </div>

          {how === "template" && (
            <div className="flex flex-col gap-1.5">
              <span className="text-muted-foreground text-[11.5px] font-bold tracking-[0.1em] uppercase">
                Templates
              </span>
              {templates === null ? (
                <span className="text-muted-foreground text-[13px]">
                  Loading templates…
                </span>
              ) : templates.length === 0 ? (
                <span className="text-muted-foreground text-[13px]">
                  No templates are installed yet.
                </span>
              ) : (
                <div
                  role="radiogroup"
                  aria-label="Templates"
                  className="flex flex-wrap gap-1.5"
                >
                  {templates.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      role="radio"
                      aria-checked={templateId === t.id}
                      onClick={() => setTemplateId(t.id)}
                      className={cn(
                        "fc-focus h-8 rounded-full border px-3 text-[13px] font-semibold",
                        templateId === t.id
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-input hover:border-ink",
                      )}
                    >
                      {t.title}
                    </button>
                  ))}
                  <Link
                    href="/templates"
                    onClick={onClose}
                    className="fc-focus text-primary flex h-8 items-center rounded-xs px-1 text-[13px] font-semibold hover:underline"
                  >
                    See all templates
                  </Link>
                </div>
              )}
            </div>
          )}

          {how === "ai" && aiLocked && <PlanLockNote feature="ai_form_tools" />}
          {how === "ai" && !aiLocked && (
            <label className="flex flex-col gap-1.5">
              <span className="text-[13.5px] font-semibold">
                What should the form ask?
              </span>
              <Textarea
                name="prompt"
                rows={3}
                autoFocus
                maxLength={2000}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
                    e.preventDefault();
                    formRef.current?.requestSubmit();
                  }
                }}
                placeholder="A feedback form for workshop attendees: rating, what they liked, and whether they'd come again"
              />
            </label>
          )}

          {state?.message && (
            <p role="alert" className="text-destructive text-[13px]">
              {state.message}
            </p>
          )}

          <DialogFooter className="items-center sm:justify-between">
            <label className="text-muted-foreground flex items-center gap-2 text-[13px]">
              <input
                type="checkbox"
                checked={skip}
                onChange={(e) => setSkip(e.target.checked)}
                className="accent-primary size-4"
              />
              Skip this next time and start blank
            </label>
            <span className="flex gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={onClose}
              >
                Cancel
              </Button>
              <Button type="submit" disabled={!ready || pending}>
                {pending && <ButtonSpinner />}
                {pending ? "Creating your form…" : GO_LABEL[how]}
                {!pending && (
                  <kbd className="rounded-[4px] border border-current/40 px-1 font-sans text-xs pointer-coarse:hidden">
                    ↵
                  </kbd>
                )}
              </Button>
            </span>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
