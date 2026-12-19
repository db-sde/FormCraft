import { ArrowRight, Check, ChevronLeft, TriangleAlert } from "lucide-react";
import type { ThemeV1 } from "@/domains/forms/schema/v1";
import { cn } from "cn";
import { stageVars } from "./stage-theme";
import { isAllowedFontUrl } from "@/domains/themes/fonts";

export type StageMode = "auto" | "desktop" | "phone" | "canvas";

/**
 * The respondent stage (Part 6 / "FC Stage"): one frame for every
 * question type and theme — used by the public form, the builder's
 * Preview and the builder canvas, so all three look identical. Colours
 * come from the creator's theme (stageVars); sizes from the mode.
 */
export function Stage({
  theme,
  mode = "auto",
  progress,
  progressLabel,
  banner,
  corner,
  badge,
  className,
  contentClassName,
  children,
  ...props
}: Omit<React.ComponentProps<"div">, "style"> & {
  /** Placed by itself against the stage (the quiz timer's countdown,
   * P3 spec 49); stays put while the content scrolls. */
  corner?: React.ReactNode;
  theme: ThemeV1;
  mode?: StageMode;
  /** 0–1; omit to hide the bar. */
  progress?: number;
  /** Words beside the bar ("40% complete", F-51); none when unset. */
  progressLabel?: string | null;
  /** A pill at the top centre, e.g. "Welcome back". */
  banner?: React.ReactNode;
  /** "Made with Haikuform" (runtime/made-with.tsx), live forms only:
   * after the content, fixed bottom right on wider screens. */
  badge?: React.ReactNode;
  contentClassName?: string;
}) {
  return (
    <div
      {...props}
      data-mode={mode === "canvas" ? undefined : mode}
      // Clipped, not hidden: overflow-hidden would make the stage a scroll
      // container and stop the phone answer bar sticking to the screen.
      className={cn("fc-stage relative flex flex-col overflow-clip", className)}
      style={stageVars(theme)}
    >
      <CustomFontFace theme={theme} />
      {theme.backgroundImageUrl && (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- creator-uploaded Supabase Storage URL */}
          <img
            src={theme.backgroundImageUrl}
            alt=""
            className="pointer-events-none absolute inset-0 size-full object-cover"
          />
          {/* A 72% background-colour scrim keeps text readable over the photo. */}
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0"
            style={{
              background: `color-mix(in oklab, ${theme.backgroundColor} 72%, transparent)`,
            }}
          />
        </>
      )}
      {progress !== undefined && (
        <div
          role="progressbar"
          aria-label="Form progress"
          data-fc="progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
          aria-valuetext={progressLabel ?? undefined}
          className="fc-progress relative h-(--st-bar) shrink-0 bg-(--st-line)"
        >
          <div
            className="h-full rounded-r-full bg-(--st-primary) transition-[width] duration-400 ease-out"
            style={{ width: `${Math.round(Math.max(0, Math.min(1, progress)) * 100)}%` }}
          />
        </div>
      )}
      {progress !== undefined && progressLabel && (
        <p
          data-fc="progress-label"
          aria-hidden
          className="fc-progress-label absolute top-[calc(var(--st-bar)+8px)] right-(--st-pad-x) z-[1] text-xs font-medium text-(--st-muted) tabular-nums"
        >
          {progressLabel}
        </p>
      )}
      {theme.logoUrl && (
        // eslint-disable-next-line @next/next/no-img-element -- creator-uploaded Supabase Storage URL
        <img
          src={theme.logoUrl}
          alt=""
          className="absolute top-[22px] left-(--st-pad-x) z-[1] h-8 max-w-40 object-contain object-left"
        />
      )}
      {corner}
      {banner && (
        <div className="absolute top-[22px] left-1/2 z-[1] -translate-x-1/2">
          {banner}
        </div>
      )}
      <div className="relative flex min-h-0 flex-1 flex-col overflow-auto p-(--st-pad)">
        <div
          className={cn(
            "m-auto flex w-full max-w-(--st-maxw) flex-col gap-(--st-gap)",
            // Phones: the column fills the screen, so the answer bar can sit
            // at the bottom while the question stays centred above it.
            "in-data-[mode=phone]:my-0 in-data-[mode=phone]:flex-1 max-md:in-data-[mode=auto]:my-0 max-md:in-data-[mode=auto]:flex-1",
            contentClassName,
          )}
        >
          {children}
        </div>
        {badge && <div className="in-data-[keyboard=open]:hidden">{badge}</div>}
      </div>
    </div>
  );
}

/** The "Welcome back" pill shown when a respondent resumes. */
export function WelcomeBackBanner({
  text = "Welcome back. Picking up where you left off.",
  startOver,
}: {
  text?: string;
  /** "Start over" next to it (QA FC17-B05); the banner then stays until
   * they move on, rather than fading. */
  startOver?: { label: string; onClick: () => void };
}) {
  return (
    <div
      role="status"
      className={`flex items-center gap-2 rounded-full border border-(--st-primary) bg-(--st-sel) px-3.5 py-[7px] text-[13px] font-semibold whitespace-nowrap ${
        startOver ? "" : "[animation:fc-fade-out_400ms_4s_forwards]"
      }`}
    >
      <span aria-hidden className="size-[7px] rounded-full bg-(--st-primary)" />
      {text}
      {startOver && (
        <button
          type="button"
          onClick={startOver.onClick}
          className="ms-1 underline underline-offset-2"
        >
          {startOver.label}
        </button>
      )}
    </div>
  );
}

/** The uploaded font (P2.22), declared under a fixed internal name so
 * nothing the creator typed reaches the CSS, and only for a URL in our
 * own storage (anything else is skipped and the fallback font shows). */
/** A font library stylesheet from Haikuform's own /fonts route (which
 * only serves library families), preloaded. */
function LibraryFontLink({ family, weights }: { family: string; weights: number[] }) {
  const href = `/fonts/css?family=${encodeURIComponent(family)}&w=${weights.join(",")}`;
  return (
    <>
      <link rel="preload" as="style" href={href} />
      <link rel="stylesheet" href={href} />
    </>
  );
}

function CustomFontFace({ theme }: { theme: ThemeV1 }) {
  // Font library families (every plan). Within the performance budget
  // (developer spec item 3: two families, four files): the body in 400
  // and 600 (and 700 when titles use it too), the heading in one weight.
  const heading = theme.headingFont ? (
    <LibraryFontLink family={theme.headingFont} weights={[theme.headingWeight ?? 700]} />
  ) : null;
  if (theme.fontFamily === "library" && theme.libraryFont) {
    return (
      <>
        <LibraryFontLink
          family={theme.libraryFont}
          weights={theme.headingFont ? [400, 600] : [400, 600, 700]}
        />
        {heading}
      </>
    );
  }
  if (heading && theme.fontFamily !== "custom") return heading;
  const url = theme.customFont?.url;
  if (
    theme.fontFamily !== "custom" ||
    !url ||
    !isAllowedFontUrl(url, process.env.NEXT_PUBLIC_SUPABASE_URL)
  ) {
    return null;
  }
  return (
    <>
      <style>{`@font-face{font-family:"fc-custom";src:url("${url}") format("woff2");font-display:swap}`}</style>
      {heading}
    </>
  );
}

/** A short note above the form, e.g. why a resume link didn't open. */
export function NoticeBanner({ children }: { children: React.ReactNode }) {
  return (
    <div
      role="status"
      className="flex max-w-full items-center gap-2 rounded-full border border-(--st-primary) bg-(--st-sel) px-3.5 py-[7px] text-[13px] font-semibold"
    >
      <span aria-hidden className="size-[7px] shrink-0 rounded-full bg-(--st-primary)" />
      {children}
    </div>
  );
}

/** "3 →" above a question. */
export function StageNumber({ n }: { n: number }) {
  return (
    <div className="flex items-center gap-1.5 text-(length:--st-num) font-semibold text-(--st-primary-ink)">
      {n}
      <ArrowRight aria-hidden className="size-3.5" />
    </div>
  );
}

export const stageLabelClass =
  "text-(length:--st-label) leading-[1.22] [font-weight:var(--st-label-weight)] [font-family:var(--st-heading-font,inherit)] tracking-[-0.01em] text-pretty";
export const stageTitleClass =
  "text-(length:--st-title) leading-[1.1] font-bold [font-family:var(--st-heading-font,inherit)] tracking-[-0.02em] text-balance";
export const stageDescClass =
  "text-(length:--st-desc) leading-normal text-(--st-muted) text-pretty";

/** The red pill used for every validation and submission error — a
 * fixed colour so it stays readable on any theme. */
/** The question's error message: the field it's about points at it
 * with aria-describedby (bug list HF-53). */
export const STAGE_ERROR_ID = "fc-question-error";

export function StageError({ children }: { children: React.ReactNode }) {
  return (
    <div
      id={STAGE_ERROR_ID}
      role="alert"
      className="fc-error flex items-center gap-2 self-start rounded-[6px] bg-[#b42318] px-3 py-[7px] [font-family:system-ui,sans-serif] text-[13.5px] font-semibold text-white"
    >
      <TriangleAlert aria-hidden className="size-[15px] shrink-0" />
      {children}
    </div>
  );
}

/** The primary button in the theme's colour and shape. */
export function StageButton({
  className,
  children,
  ...props
}: React.ComponentProps<"button">) {
  return (
    <button
      type="button"
      {...props}
      className={cn(
        "fc-button inline-flex h-(--st-btn-h) shrink-0 items-center justify-center gap-2 rounded-(--st-br) bg-(--st-primary) px-[22px] text-(length:--st-btn-font) font-semibold text-(--st-on-primary) transition-[filter] hover:brightness-95 disabled:cursor-progress",
        className,
      )}
    >
      {children}
    </button>
  );
}

/** Back · OK ✓ / Submit · "press Enter ↵". */
export function StageActions({
  showBack,
  onBack,
  onNext,
  label,
  submitting = false,
  showCheck = false,
  enterHint,
  disabled = false,
  inert = false,
  backLabel = "Back",
  busyLabel = "Submitting…",
  unanswered = false,
  hold = null,
  holdLabel = "Watch to continue",
}: {
  /** Next waits for a video to end (P1 spec 2): the share watched, 0–1;
   * null when nothing holds it. */
  hold?: number | null;
  holdLabel?: string;
  /** A required question with no answer yet: OK looks dimmed but stays
   * tappable (aria-disabled), so a tap says what's missing instead of
   * doing nothing (question types §4). */
  unanswered?: boolean;
  /** What the button says while `submitting`. */
  busyLabel?: string;
  backLabel?: string;
  showBack: boolean;
  onBack?: () => void;
  onNext?: () => void;
  label: string;
  submitting?: boolean;
  showCheck?: boolean;
  enterHint?: string | null;
  disabled?: boolean;
  /** Builder canvas: drawn, not clickable. */
  inert?: boolean;
}) {
  return (
    <div
      className={cn(
        "mt-1 flex items-center gap-3",
        // Phones (question types §4): a bar stuck to the bottom of the
        // screen, lifted above the on-screen keyboard (--st-kb, set by the
        // runtime from visualViewport), clear of the home bar.
        "in-data-[mode=phone]:order-last in-data-[mode=phone]:mt-auto max-md:in-data-[mode=auto]:order-last max-md:in-data-[mode=auto]:mt-auto",
        "in-data-[mode=phone]:sticky in-data-[mode=phone]:bottom-[var(--st-kb,0px)] in-data-[mode=phone]:z-10 in-data-[mode=phone]:-mx-(--st-pad-x) in-data-[mode=phone]:-mb-7 in-data-[mode=phone]:border-t in-data-[mode=phone]:border-(--st-line) in-data-[mode=phone]:bg-(--st-bg) in-data-[mode=phone]:px-4 in-data-[mode=phone]:pt-3 in-data-[mode=phone]:pb-[calc(12px+env(safe-area-inset-bottom))]",
        "max-md:in-data-[mode=auto]:sticky max-md:in-data-[mode=auto]:bottom-[var(--st-kb,0px)] max-md:in-data-[mode=auto]:z-10 max-md:in-data-[mode=auto]:-mx-(--st-pad-x) max-md:in-data-[mode=auto]:-mb-7 max-md:in-data-[mode=auto]:border-t max-md:in-data-[mode=auto]:border-(--st-line) max-md:in-data-[mode=auto]:bg-(--st-bg) max-md:in-data-[mode=auto]:px-4 max-md:in-data-[mode=auto]:pt-3 max-md:in-data-[mode=auto]:pb-[calc(12px+env(safe-area-inset-bottom))]",
        // The keyboard is up (HF-60): no bar riding over the field; OK
        // sits right under the last field instead, in the page's flow.
        "in-data-[keyboard=open]:static! in-data-[keyboard=open]:order-none! in-data-[keyboard=open]:mx-0! in-data-[keyboard=open]:mt-1! in-data-[keyboard=open]:mb-0! in-data-[keyboard=open]:border-t-0! in-data-[keyboard=open]:p-0!",
      )}
    >
      {showBack && (
        <button
          type="button"
          aria-label={backLabel}
          onClick={onBack}
          disabled={submitting || disabled}
          tabIndex={inert ? -1 : undefined}
          className="grid size-(--st-btn-h) shrink-0 place-items-center rounded-(--st-br) border border-(--st-line) disabled:opacity-50"
        >
          <ChevronLeft aria-hidden className="size-5" />
        </button>
      )}
      <StageButton
        onClick={onNext}
        disabled={submitting || disabled || hold !== null}
        aria-busy={submitting || undefined}
        aria-disabled={unanswered || undefined}
        tabIndex={inert ? -1 : undefined}
        className={cn(
          unanswered && !submitting && "opacity-55",
          "in-data-[mode=phone]:flex-1",
          // The public form is phone-sized below 768px.
          "max-md:in-data-[mode=auto]:flex-1",
          submitting && "bg-[color-mix(in_oklab,var(--st-primary)_75%,var(--st-bg))]",
          hold !== null &&
            "relative overflow-hidden opacity-70 disabled:cursor-not-allowed",
        )}
      >
        {submitting && (
          <span className="size-[15px] animate-spin rounded-full border-2 border-current border-t-transparent" />
        )}
        {submitting ? busyLabel : hold !== null ? holdLabel : label}
        {showCheck && !submitting && hold === null && (
          <Check aria-hidden className="size-4" />
        )}
        {hold !== null && (
          <span
            aria-hidden
            data-testid="hold-progress"
            className="absolute inset-x-0 bottom-0 h-[3px] bg-current/25"
          >
            <span
              className="block h-full bg-current transition-[width] duration-500"
              style={{ width: `${Math.round(Math.max(0, Math.min(1, hold)) * 100)}%` }}
            />
          </span>
        )}
      </StageButton>
      {enterHint && !submitting && (
        <span className="text-[12.5px] text-(--st-muted) in-data-[mode=phone]:hidden max-md:in-data-[mode=auto]:hidden [@media(hover:none)]:hidden">
          {enterHint}
        </span>
      )}
    </div>
  );
}
