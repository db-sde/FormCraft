"use client";

import { useState } from "react";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import type { QuestionV1, ThemeV1 } from "@/domains/forms/schema/v1";
import { THEME_PRESETS, applyPreset } from "@/domains/themes/presets";
import { FONT_LABEL } from "@/domains/themes/fonts";
import { onPrimaryColor, stageTextColor } from "@/components/runtime/stage-theme";
import { themeFontStack } from "@/components/theme-styles";
import { ColorField } from "./color-field";
import { cn } from "cn";

/**
 * Design on a phone (phone fixes P1-5): the current question, drawn in
 * the form's theme, on top; below it Theme, Colours and Font, the button
 * colour and font one tap away, and everything else ("Logo, background
 * and custom CSS") on a page of its own.
 */
type Tab = "theme" | "colours" | "font";

const RADIUS = { rounded: "8px", square: "0", pill: "999px" } as const;

/** Button colours to pick from before reaching for a custom one. */
const SWATCHES: [string, string][] = [
  ["Vermilion", "#C93A23"],
  ["Indigo", "#1E3A5F"],
  ["Green", "#1F6E5A"],
  ["Plum", "#6B2C5F"],
  ["Ochre", "#B5651D"],
  ["Ink", "#17181C"],
];

/** The fonts a phone offers in its list; the font library and uploads
 * are under "Logo, background and custom CSS". */
const BUILT_IN_FONTS = (Object.keys(FONT_LABEL) as ThemeV1["fontFamily"][]).filter(
  (f) => f !== "custom" && f !== "library",
);

function fontName(theme: ThemeV1): string {
  if (theme.fontFamily === "library" && theme.libraryFont) return theme.libraryFont;
  return FONT_LABEL[theme.fontFamily];
}

function buttonRadius(theme: ThemeV1): string {
  return theme.buttonStyle === "rounded" && theme.cornerRadius !== undefined
    ? `${theme.cornerRadius}px`
    : RADIUS[theme.buttonStyle];
}

/** The question as a respondent would see it, small. */
function LivePreview({
  theme,
  question,
  title,
  number,
  total,
}: {
  theme: ThemeV1;
  question: QuestionV1 | null;
  title: string;
  number: number;
  total: number;
}) {
  const text = stageTextColor(theme);
  const options =
    question && "options" in question.settings && Array.isArray(question.settings.options)
      ? (question.settings.options as { id: string; label: string }[]).slice(0, 3)
      : [];
  const line = `color-mix(in oklab, ${text} 28%, transparent)`;
  return (
    <div
      aria-label="Live preview"
      className="grid flex-1 place-items-center bg-[var(--accent)] px-4 py-5"
    >
      {theme.fontFamily === "library" && theme.libraryFont && (
        <link
          rel="stylesheet"
          href={`/fonts/css?family=${encodeURIComponent(theme.libraryFont)}&w=400,600`}
        />
      )}
      {theme.headingFont && (
        <link
          rel="stylesheet"
          href={`/fonts/css?family=${encodeURIComponent(theme.headingFont)}&w=${theme.headingWeight ?? 700}`}
        />
      )}
      <div
        className="border-border flex h-[300px] w-[220px] flex-col gap-2.5 overflow-hidden rounded-[22px] border p-4 shadow-[0_8px_24px_rgba(23,24,28,.12)]"
        style={{
          color: text,
          fontFamily: themeFontStack(theme),
          backgroundColor: theme.backgroundColor,
          backgroundImage: theme.backgroundGradient
            ? `linear-gradient(${theme.backgroundGradient.angle}deg, ${theme.backgroundGradient.from}, ${theme.backgroundGradient.to})`
            : undefined,
        }}
      >
        {total > 0 && (
          <span className="text-[11px] opacity-70">
            {number} of {total}
          </span>
        )}
        <span
          className="text-[17px] leading-[1.3]"
          style={{
            fontFamily: theme.headingFont
              ? `"${theme.headingFont}", ${themeFontStack(theme)}`
              : undefined,
            fontWeight: theme.headingWeight ?? 700,
          }}
        >
          {title || "What should we call you?"}
        </span>
        {options.length > 0 ? (
          options.map((o, i) => (
            <span
              key={o.id}
              className="flex h-[30px] items-center truncate px-2.5 text-[12px]"
              style={{
                borderRadius: `${theme.cornerRadius ?? 8}px`,
                border: i === 1 ? `2px solid ${theme.primaryColor}` : `1px solid ${line}`,
                background:
                  i === 1
                    ? `color-mix(in oklab, ${theme.primaryColor} 12%, transparent)`
                    : undefined,
              }}
            >
              {o.label || `Option ${i + 1}`}
            </span>
          ))
        ) : question?.type === "file_upload" ? (
          // A file question previews as its drop area (QA FC24-P08).
          <span
            className="flex h-[54px] items-center justify-center px-2.5 text-[12px] opacity-75"
            style={{
              borderRadius: `${theme.cornerRadius ?? 8}px`,
              border: `1.5px dashed ${line}`,
            }}
          >
            Choose a file or drop it here
          </span>
        ) : (
          <span
            className="flex h-[30px] items-center px-2.5 text-[12px] opacity-75"
            style={{
              borderRadius: `${theme.cornerRadius ?? 8}px`,
              border: `1px solid ${line}`,
            }}
          >
            Type your answer here
          </span>
        )}
        <span
          className="mt-auto flex h-[30px] items-center self-start px-3.5 text-[12px] font-semibold"
          style={{
            background: theme.primaryColor,
            color: onPrimaryColor(theme),
            borderRadius: buttonRadius(theme),
          }}
        >
          Next
        </span>
      </div>
    </div>
  );
}

export function PhoneDesign({
  theme,
  question,
  title,
  number,
  total,
  onChange,
  onBack,
  onUndo,
  canUndo,
  onMore,
}: {
  theme: ThemeV1;
  /** The question being previewed: the open one, else the first. */
  question: QuestionV1 | null;
  /** Its title, with pipes in words. */
  title: string;
  number: number;
  total: number;
  onChange: (next: ThemeV1 | ((current: ThemeV1) => ThemeV1)) => void;
  onBack: () => void;
  onUndo: () => void;
  canUndo: boolean;
  /** Opens "Logo, background and custom CSS" (the full design panel). */
  onMore: () => void;
}) {
  const [tab, setTab] = useState<Tab>("theme");
  const [fontQuery, setFontQuery] = useState("");
  const set = (patch: Partial<ThemeV1>) =>
    onChange((current) => ({ ...current, ...patch, preset: undefined }));
  const row =
    "fc-focus border-border flex min-h-[52px] w-full items-center justify-between gap-3 border-t text-left text-[15px]";
  const fonts = BUILT_IN_FONTS.filter((f) =>
    FONT_LABEL[f].toLowerCase().includes(fontQuery.trim().toLowerCase()),
  );

  return (
    <div className="bg-background fixed inset-0 z-40 flex flex-col">
      <header className="border-border bg-card flex h-[60px] shrink-0 items-center gap-1 border-b pr-2 pl-1">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to questions"
          className="fc-focus hover:bg-hover-wash grid size-11 shrink-0 place-items-center rounded-full"
        >
          <ChevronLeft className="size-[22px]" strokeWidth={2.2} />
        </button>
        <h2 className="flex-1 text-[18px] font-bold">Design</h2>
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          className="fc-focus bg-accent h-11 rounded-full px-4 text-[14px] font-semibold disabled:opacity-45"
        >
          Undo
        </button>
        <button
          type="button"
          onClick={onBack}
          className="fc-focus bg-secondary text-secondary-foreground h-11 rounded-full px-4 text-[14px] font-bold"
        >
          Done
        </button>
      </header>

      <LivePreview
        theme={theme}
        question={question}
        title={title}
        number={number}
        total={total}
      />

      <section
        aria-label="Design settings"
        className="border-border bg-card flex max-h-[56%] shrink-0 flex-col gap-3 overflow-y-auto rounded-t-[20px] border-t px-4 pt-3 pb-[calc(12px+env(safe-area-inset-bottom))]"
      >
        <span
          aria-hidden
          className="bg-input h-[5px] w-10 shrink-0 self-center rounded-full"
        />
        <div
          role="tablist"
          aria-label="Design"
          className="bg-accent grid grid-cols-3 gap-1 rounded-[12px] p-1"
        >
          {(
            [
              ["theme", "Theme"],
              ["colours", "Colours"],
              ["font", "Font"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              onClick={() => setTab(id)}
              className={cn(
                "fc-focus h-11 rounded-[9px] text-[14px]",
                tab === id
                  ? "bg-card font-bold shadow-[0_1px_2px_rgba(23,24,28,.1)]"
                  : "text-muted-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "theme" && (
          <div className="-mx-4 flex [scrollbar-width:none] gap-2.5 overflow-x-auto px-4 pb-1">
            {THEME_PRESETS.map((preset) => {
              const on = theme.preset === preset.id;
              const t = preset.theme;
              return (
                <button
                  key={preset.id}
                  type="button"
                  aria-pressed={on}
                  aria-label={`${preset.name} theme`}
                  onClick={() => onChange((current) => applyPreset(current, preset))}
                  className={cn(
                    "fc-focus flex h-[112px] w-24 shrink-0 flex-col items-center justify-center gap-2 rounded-[14px] border",
                    on ? "border-ink border-2" : "border-border",
                  )}
                  style={{
                    backgroundColor: t.backgroundColor,
                    color: stageTextColor(t as ThemeV1),
                    fontFamily: themeFontStack(t as ThemeV1),
                  }}
                >
                  <span className="text-[22px] font-bold">Aa</span>
                  <span
                    aria-hidden
                    className="h-2.5 w-9 rounded-full"
                    style={{ background: t.primaryColor }}
                  />
                  <span className="max-w-full truncate px-1.5 text-[12px]">
                    {preset.name}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {tab === "colours" && (
          <div className="grid grid-cols-1 gap-3">
            <ColorField
              label="Background"
              value={theme.backgroundColor}
              onChange={(backgroundColor) => set({ backgroundColor })}
            />
            <ColorField
              label="Text"
              optional
              value={theme.textColor ?? ""}
              placeholder={stageTextColor({ ...theme, textColor: undefined })}
              hint={
                theme.textColor ? undefined : "Empty = worked out from the background"
              }
              onChange={(textColor) => set({ textColor: textColor || undefined })}
            />
          </div>
        )}

        {tab === "font" && (
          <div className="flex flex-col">
            <label className="border-input bg-background flex h-11 items-center gap-2 rounded-[10px] border px-3">
              <Search className="text-muted-foreground size-4 shrink-0" />
              <input
                type="search"
                value={fontQuery}
                onChange={(e) => setFontQuery(e.target.value)}
                placeholder="Search fonts"
                aria-label="Search fonts"
                className="min-w-0 flex-1 bg-transparent text-base outline-none"
              />
            </label>
            <div role="radiogroup" aria-label="Font" className="flex flex-col">
              {fonts.map((f) => (
                <button
                  key={f}
                  type="button"
                  role="radio"
                  aria-checked={theme.fontFamily === f}
                  onClick={() => set({ fontFamily: f })}
                  className="fc-focus border-border flex min-h-12 items-center justify-between border-b text-left text-[16px] last:border-b-0"
                  style={{ fontFamily: themeFontStack({ ...theme, fontFamily: f }) }}
                >
                  {FONT_LABEL[f]}
                  {theme.fontFamily === f && (
                    <span className="text-primary text-[13px] font-bold">Selected</span>
                  )}
                </button>
              ))}
              {fonts.length === 0 && (
                <p className="text-muted-foreground py-3 text-[14px]">
                  No built-in font by that name. The font library is under “Logo,
                  background and custom CSS”.
                </p>
              )}
            </div>
          </div>
        )}

        <div className={cn(row, "border-t-0")}>
          <span>Button colour</span>
          <span className="flex items-center gap-1.5">
            {SWATCHES.slice(0, 4).map(([name, hex]) => {
              const on = theme.primaryColor.toLowerCase() === hex.toLowerCase();
              return (
                <button
                  key={hex}
                  type="button"
                  aria-label={on ? `${name}, selected` : name}
                  aria-pressed={on}
                  onClick={() => set({ primaryColor: hex })}
                  className={cn("fc-focus grid size-11 place-items-center rounded-full")}
                >
                  <span
                    className={cn(
                      "size-8 rounded-full",
                      on && "ring-ink ring-2 ring-offset-2",
                    )}
                    style={{ background: hex }}
                  />
                </button>
              );
            })}
            <button
              type="button"
              aria-label="Custom colour"
              onClick={() => setTab("colours")}
              className="fc-focus grid size-11 place-items-center rounded-full"
            >
              <span
                className="border-muted-foreground grid size-8 place-items-center rounded-full border border-dashed text-[15px]"
                style={
                  SWATCHES.some(
                    ([, h]) => h.toLowerCase() === theme.primaryColor.toLowerCase(),
                  )
                    ? undefined
                    : { background: theme.primaryColor, borderStyle: "solid" }
                }
              >
                +
              </span>
            </button>
          </span>
        </div>
        {tab === "colours" && (
          <ColorField
            label="Button colour"
            value={theme.primaryColor}
            hint="Buttons, selected choices, progress and stars"
            onChange={(primaryColor) => set({ primaryColor })}
          />
        )}
        <button type="button" onClick={() => setTab("font")} className={row}>
          <span>Font</span>
          <span className="text-muted-foreground flex items-center gap-1">
            {fontName(theme)}
            <ChevronRight className="size-5" />
          </span>
        </button>
        <button type="button" onClick={onMore} className={row}>
          <span>Logo, background and custom CSS</span>
          <ChevronRight className="text-muted-foreground size-5" />
        </button>
      </section>
    </div>
  );
}
