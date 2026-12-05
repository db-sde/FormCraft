"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { FilePlus, LayoutTemplate, Plus, Sparkles } from "lucide-react";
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
export function NewFormButton({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  return (
    <>
      <Button
        className={cn("shadow-card h-11 w-full", className)}
        disabled={pending}
        onClick={() => {
          if (skipping()) startTransition(() => createBlankFormAction());
          else setOpen(true);
        }}
      >
        {pending ? <ButtonSpinner /> : <Plus />}
        {pending ? "Creating…" : "New form"}
      </Button>
      {open && <NewFormDialog onClose={() => setOpen(false)} />}
    </>
  );
}

function typingIn(target: EventTarget | null) {
  const el = target as HTMLElement | null;
  return !!el && (el.tagName === "INPUT" || el.tagName === "TEXTAREA");
}

export function NewFormDialog({ onClose }: { onClose: () => void }) {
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
    (how === "ai" && prompt.trim() !== "");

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
            Name it and choose how to start: blank, from a template or described with AI.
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
              defaultValue="Untitled form"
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
                  </button>
                );
              })}
            </div>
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
                  <a
                    href="/templates"
                    className="fc-focus text-primary flex h-8 items-center rounded-xs px-1 text-[13px] font-semibold hover:underline"
                  >
                    See all templates
                  </a>
                </div>
              )}
            </div>
          )}

          {how === "ai" && (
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
                  <kbd className="rounded-[4px] border border-current/40 px-1 font-sans text-xs">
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
