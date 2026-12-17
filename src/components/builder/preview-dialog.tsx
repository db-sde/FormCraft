"use client";

import { BookingPreviewContext } from "@/components/runtime/booking-input";
import { useMemo, useState } from "react";
import { useMediaQuery } from "@/lib/use-media-query";
import {
  EyeOff,
  FlaskConical,
  Monitor,
  RotateCcw,
  Smartphone,
  Workflow,
  X,
} from "lucide-react";
import { Input } from "@/components/ui/input";
import { LogicTrace } from "./logic/logic-trace";
import { newSeed } from "@/domains/logic/random";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  parseFormSchema,
  validateSemantics,
  compileFormSchema,
  FormSchemaError,
  schemaErrorMessage,
} from "@/domains/forms/schema";
import { FormCustomCss, FormRenderer } from "@/components/runtime/form-renderer";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "cn";
import { EmbedStateContext } from "@/components/runtime/content-blocks";

/**
 * Previews the current in-memory draft (including unsaved edits) so
 * the creator sees exactly what they've built, not just what's been
 * autosaved. Compiles client-side on open — a draft that hasn't
 * settled into a publish-valid state yet (e.g. mid-edit, briefly no
 * default ending) shows a friendly notice instead of crashing. Nothing
 * here reaches the network: no analytics events, no response rows —
 * this is what "isolated from production analytics" means for a
 * client-only preview.
 */
/** The builder's page doesn't allow the services' players: facades
 * say they play on the live form (P1 spec 13). */
const PREVIEW_EMBEDS = { unavailable: new Set<string>(), live: false };

export function PreviewDialog({
  schema,
  open,
  onOpenChange,
  onShowProblem,
  formId,
}: {
  schema: FormSchemaV1;
  /** Dependent dropdowns (P3 spec 57) load choices for the saved draft. */
  formId?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** "Take me to it": select the item the problem belongs to. */
  onShowProblem?: (target: { questionId?: string; endingId?: string }) => void;
}) {
  const [chosenDevice, setDevice] = useState<"desktop" | "phone">("desktop");
  // A phone can only show the phone layout, so there is nothing to choose.
  const narrow = useMediaQuery("(max-width: 639px)");
  const device = narrow ? "phone" : chosenDevice;
  const [run, setRun] = useState(0);
  const [showLogic, setShowLogic] = useState(false);
  // What the respondent has answered so far, for the logic read-out.
  const [answers, setAnswers] = useState<Record<string, unknown>>({});
  const [hidden, setHidden] = useState<Record<string, string>>({});
  // Each run is a new respondent: new pool picks and option order.
  const [seed, setSeed] = useState(newSeed);
  const restart = () => {
    setRun((n) => n + 1);
    setAnswers({});
    setSeed(newSeed());
  };

  const result = useMemo(() => {
    try {
      const parsed = parseFormSchema(schema);
      validateSemantics(parsed);
      return { ok: true as const, compiled: compileFormSchema(parsed) };
    } catch (error) {
      if (error instanceof FormSchemaError) {
        return {
          ok: false as const,
          message: schemaErrorMessage(error),
          target: {
            questionId: error.problem?.questionId,
            endingId: error.problem?.endingId,
          },
        };
      }
      return { ok: false as const, message: "Something in this form isn't set up yet." };
    }
  }, [schema]);

  const canJump =
    !result.ok &&
    !!onShowProblem &&
    !!(result.target?.questionId || result.target?.endingId);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        // Below desktop width the preview takes the whole screen, with its
        // controls on one short row: inside a framed box there was little
        // room left to answer anything (QA FC11-06).
        className="flex h-[min(780px,calc(100dvh-56px))] w-[min(1180px,calc(100vw-56px))] max-w-none flex-col gap-0 overflow-hidden p-0 max-lg:h-dvh max-lg:w-screen max-lg:rounded-none max-lg:border-0 sm:max-w-none"
      >
        <div className="border-ink flex flex-wrap items-center gap-3.5 border-b px-4 py-3 max-lg:flex-nowrap max-lg:gap-2 max-lg:px-2.5 max-lg:py-1.5">
          <DialogTitle className="font-heading shrink-0 text-[17px] font-bold">
            Preview
          </DialogTitle>
          <DialogDescription className="border-warning bg-accent flex min-w-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[12.5px] font-semibold text-[var(--chip-draft-fg)]">
            <FlaskConical className="size-[13px] shrink-0" />
            <span className="max-lg:hidden">Preview mode: answers aren&apos;t saved</span>
            <span className="truncate lg:hidden">Not saved</span>
          </DialogDescription>
          <span className="flex-1" />
          <div
            role="radiogroup"
            aria-label="Device"
            className="border-ink bg-background flex gap-0.5 rounded-[8px] border p-[3px] max-sm:hidden"
          >
            {(
              [
                ["desktop", "Desktop", Monitor],
                ["phone", "Mobile", Smartphone],
              ] as const
            ).map(([id, label, Icon]) => (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={device === id}
                onClick={() => setDevice(id)}
                className={cn(
                  "fc-focus flex items-center gap-1.5 rounded-[5px] px-3 py-1.5 text-[13.5px] font-semibold max-lg:px-2",
                  device === id
                    ? "bg-secondary text-secondary-foreground"
                    : "hover:bg-hover-wash",
                )}
              >
                <Icon className="size-3.5" />
                <span className="max-lg:sr-only">{label}</span>
              </button>
            ))}
          </div>
          <Button
            variant="outline"
            size="sm"
            className="border-border h-[34px] max-lg:w-[34px] max-lg:px-0"
            onClick={restart}
            disabled={!result.ok}
          >
            <RotateCcw className="lg:hidden" />
            <span className="max-lg:sr-only">Restart</span>
          </Button>
          <Button
            variant="outline"
            size="sm"
            aria-pressed={showLogic}
            className={cn(
              "border-border h-[34px] max-lg:w-[34px] max-lg:px-0",
              showLogic && "bg-accent",
            )}
            onClick={() => setShowLogic((v) => !v)}
            disabled={!result.ok}
          >
            <Workflow /> <span className="max-lg:sr-only">Logic</span>
          </Button>
          <Button
            variant="outline"
            size="icon"
            className="size-[34px]"
            aria-label="Close preview"
            onClick={() => onOpenChange(false)}
          >
            <X />
          </Button>
        </div>

        <div className="relative flex min-h-0 flex-1">
          <div className="bg-board grid min-h-0 flex-1 place-items-center p-5 max-lg:p-2 max-sm:p-0">
            {!result.ok ? (
              <div className="flex max-w-[420px] flex-col items-center gap-2.5 text-center">
                <span className="border-ink shadow-card grid size-[52px] place-items-center rounded-[12px] border bg-[var(--alert-error-bg)]">
                  <EyeOff className="text-destructive size-6" />
                </span>
                <b className="font-heading text-[22px]">Unable to preview this form.</b>
                <span className="text-muted-foreground text-[14.5px] leading-normal">
                  {result.message}
                </span>
                {canJump && (
                  <Button
                    className="mt-1.5"
                    onClick={() => {
                      onShowProblem?.(result.target ?? {});
                      onOpenChange(false);
                    }}
                  >
                    Take me to it
                  </Button>
                )}
              </div>
            ) : device === "desktop" ? (
              <div className="fc-custom-scope border-ink size-full max-w-[1100px] overflow-hidden rounded-lg border bg-white max-sm:rounded-none max-sm:border-0">
                <FormCustomCss css={result.compiled.schema.theme.customCss} />
                <EmbedStateContext.Provider value={PREVIEW_EMBEDS}>
                  <BookingPreviewContext.Provider value={true}>
                    <FormRenderer
                      key={`d-${run}-${JSON.stringify(hidden)}`}
                      compiled={result.compiled}
                      choices={formId ? { formId, version: "draft" } : undefined}
                      hidden={hidden}
                      seed={seed}
                      onAnswerChange={(next) => setAnswers(next)}
                      mode="desktop"
                      className="h-full"
                    />
                  </BookingPreviewContext.Provider>
                </EmbedStateContext.Provider>
              </div>
            ) : (
              <div className="fc-custom-scope border-ink shadow-lift h-full max-h-[700px] w-[375px] max-w-full overflow-hidden rounded-[32px] border bg-white max-sm:max-h-none max-sm:w-full max-sm:rounded-none max-sm:border-0 max-sm:shadow-none">
                <FormCustomCss css={result.compiled.schema.theme.customCss} />
                <EmbedStateContext.Provider value={PREVIEW_EMBEDS}>
                  <BookingPreviewContext.Provider value={true}>
                    <FormRenderer
                      key={`p-${run}-${JSON.stringify(hidden)}`}
                      compiled={result.compiled}
                      choices={formId ? { formId, version: "draft" } : undefined}
                      hidden={hidden}
                      seed={seed}
                      onAnswerChange={(next) => setAnswers(next)}
                      mode="phone"
                      className="h-full"
                    />
                  </BookingPreviewContext.Provider>
                </EmbedStateContext.Provider>
              </div>
            )}
          </div>
          {showLogic && result.ok && (
            // A phone has no room beside the form: the trace sits over its
            // lower half instead of squeezing it to nothing.
            <aside className="border-ink bg-card w-[340px] shrink-0 overflow-y-auto border-l p-4 max-lg:absolute max-lg:inset-x-0 max-lg:bottom-0 max-lg:max-h-[55%] max-lg:w-full max-lg:border-t max-lg:border-l-0">
              {(result.compiled.schema.hiddenFields ?? []).length > 0 && (
                <div className="mb-4 flex flex-col gap-1.5">
                  <span className="text-muted-foreground text-[11px] font-bold tracking-[0.1em] uppercase">
                    Test URL fields
                  </span>
                  {(result.compiled.schema.hiddenFields ?? []).map((field) => (
                    <label
                      key={field.name}
                      className="flex items-center gap-2 text-[13px]"
                    >
                      <span className="w-24 truncate font-mono">{field.name}</span>
                      <Input
                        value={hidden[field.name] ?? ""}
                        placeholder={field.default ?? "empty"}
                        onChange={(e) => {
                          setHidden((h) => ({ ...h, [field.name]: e.target.value }));
                          setAnswers({});
                        }}
                        className="h-8 px-2 text-[13px]"
                      />
                    </label>
                  ))}
                  <span className="text-muted-foreground text-xs">
                    Changing one restarts the preview.
                  </span>
                </div>
              )}
              <LogicTrace
                compiled={result.compiled}
                answers={answers}
                hidden={hidden}
                seed={seed}
              />
            </aside>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
