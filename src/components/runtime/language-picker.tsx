"use client";

import { useState } from "react";
import { Check, ChevronDown, Globe } from "lucide-react";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { uiStrings } from "@/domains/forms/i18n";
import { cn } from "cn";

/**
 * The respondent's language picker (P2 spec 10, screen tr-m1): a globe
 * button at the top of the form, names in their own script. A phone gets
 * a bottom sheet with tall rows; a wider screen a small menu. Switching
 * keeps every answer: translations are laid over the same question ids.
 */
export function LanguagePicker({
  languages,
  value,
  onChange,
}: {
  languages: { code: string; name: string }[];
  value: string;
  onChange: (code: string) => void;
}) {
  const [open, setOpen] = useState<"sheet" | "menu" | null>(null);
  const t = uiStrings(value);
  const current = languages.find((l) => l.code === value)?.name ?? value;
  const english = uiStrings("en").language;

  const choose = (code: string) => {
    setOpen(null);
    if (code !== value) onChange(code);
  };

  const list = (tall: boolean) => (
    <ul role="listbox" aria-label={t.language} className="flex flex-col gap-1">
      {languages.map((l) => (
        <li key={l.code} role="option" aria-selected={l.code === value}>
          <button
            type="button"
            lang={l.code}
            onClick={() => choose(l.code)}
            className={cn(
              "flex w-full items-center justify-between rounded-[10px] px-3.5 text-start text-[15px] outline-none focus-visible:ring-2 focus-visible:ring-current",
              tall ? "min-h-12" : "min-h-9 text-[14px]",
              l.code === value
                ? "bg-black/[0.06] font-semibold"
                : "hover:bg-black/[0.04]",
            )}
          >
            {l.name}
            {l.code === value && <Check className="size-4" aria-hidden />}
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <div className="absolute end-3 top-3 z-10">
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open !== null}
        aria-label={`${t.language}: ${current}`}
        onClick={() =>
          setOpen(window.matchMedia("(max-width: 639px)").matches ? "sheet" : "menu")
        }
        className="flex items-center gap-1.5 rounded-full border border-black/15 bg-white/90 px-3 py-1.5 text-[13px] font-semibold text-neutral-900 shadow-sm outline-none focus-visible:ring-2 focus-visible:ring-neutral-900"
      >
        <Globe className="size-3.5" aria-hidden />
        <span lang={value}>{current}</span>
        <ChevronDown className="size-3.5" aria-hidden />
      </button>
      {open === "menu" && (
        <>
          <button
            type="button"
            aria-label="Close"
            tabIndex={-1}
            className="fixed inset-0 cursor-default"
            onClick={() => setOpen(null)}
          />
          <div
            role="dialog"
            aria-label={t.language}
            onKeyDown={(e) => e.key === "Escape" && setOpen(null)}
            className="absolute end-0 top-full mt-1.5 w-[220px] rounded-[12px] border border-black/10 bg-white p-1.5 text-neutral-900 shadow-lg"
          >
            {list(false)}
          </div>
        </>
      )}
      <BottomSheet
        open={open === "sheet"}
        onOpenChange={(o) => setOpen(o ? "sheet" : null)}
        title={t.language === english ? english : `${t.language} · ${english}`}
        footer={
          <p className="text-muted-foreground text-center text-[12.5px]">
            {t.answersStay}
          </p>
        }
      >
        {list(true)}
      </BottomSheet>
    </div>
  );
}
