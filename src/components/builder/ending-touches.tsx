"use client";

import { useState } from "react";
import { Check, PartyPopper, Star, X, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  celebrationOf,
  ENDING_ICON_NAMES,
  ENDING_ICONS,
  redirectsByItself,
  type CelebrationKind,
} from "@/domains/forms/celebration";
import { DEFAULT_REDIRECT_DELAY } from "@/domains/forms/redirect";
import type { EndingV1 } from "@/domains/forms/schema/v1";
import { ENDING_ICON_COMPONENTS } from "@/components/runtime/celebration";
import { Input } from "@/components/ui/input";
import { PANEL_INPUT, PanelField, SwitchRow } from "./panel-ui";

const KINDS: { kind: CelebrationKind; label: string; icon: LucideIcon }[] = [
  { kind: "confetti", label: "Confetti", icon: PartyPopper },
  { kind: "tick", label: "Tick", icon: Check },
  { kind: "icon", label: "Icon", icon: Star },
  { kind: "none", label: "None", icon: X },
];

const HINTS: Record<CelebrationKind, string> = {
  confetti:
    "Confetti plays once for about 2 seconds, then the tick. Skipped when the device asks for less motion.",
  tick: "The tick draws in once. A still tick when the device asks for less motion.",
  icon: "Pick an icon to show above the title.",
  none: "Nothing above the title.",
};

/** Celebration (P1 spec 17, end-01): four tiles, and the icon set when
 * Icon is picked. */
export function CelebrationField({
  ending,
  onChange,
}: {
  ending: EndingV1;
  onChange: (next: EndingV1) => void;
}) {
  // The tile shows what was picked, even an icon with none chosen yet
  // (which shows the tick until one is).
  const kind = ending.celebration?.kind ?? celebrationOf(ending).kind;
  const icon = ending.celebration?.icon;
  return (
    <div className="col-span-full flex flex-col gap-1.5">
      <span id="celebration-label" className="text-[13.5px] font-semibold">
        Celebration
      </span>
      <div
        role="radiogroup"
        aria-labelledby="celebration-label"
        className="grid grid-cols-4 gap-1.5"
      >
        {KINDS.map(({ kind: k, label, icon: Icon }) => (
          <button
            key={k}
            type="button"
            role="radio"
            aria-checked={kind === k}
            onClick={() =>
              onChange({
                ...ending,
                celebration: k === "icon" ? { kind: k, icon } : { kind: k },
              })
            }
            className={cn(
              "fc-focus flex h-16 flex-col items-center justify-center gap-1 rounded-[8px] border text-[12.5px] font-semibold",
              kind === k
                ? "border-foreground bg-accent ring-foreground ring-1"
                : "border-input bg-card",
            )}
          >
            <Icon aria-hidden className="size-4" />
            {label}
          </button>
        ))}
      </div>
      <p className="text-muted-foreground text-[12.5px]">{HINTS[kind]}</p>
      {kind === "icon" && (
        <div role="radiogroup" aria-label="Icon" className="mt-1 grid grid-cols-8 gap-1">
          {ENDING_ICONS.map((name) => {
            const Icon = ENDING_ICON_COMPONENTS[name];
            return (
              <button
                key={name}
                type="button"
                role="radio"
                aria-checked={icon === name}
                aria-label={ENDING_ICON_NAMES[name]}
                title={ENDING_ICON_NAMES[name]}
                onClick={() =>
                  onChange({ ...ending, celebration: { kind: "icon", icon: name } })
                }
                className={cn(
                  "fc-focus grid aspect-square place-items-center rounded-[6px] border",
                  icon === name
                    ? "border-foreground bg-accent ring-foreground ring-1"
                    : "border-input bg-card",
                )}
              >
                <Icon aria-hidden className="size-4" />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** "sahyadritreks.in" → "https://sahyadritreks.in"; null when it isn't
 * an https address (http:// and other schemes are refused). */
export function buttonLink(typed: string): string | null {
  const value = typed.trim();
  if (!value) return null;
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`;
  try {
    const url = new URL(withScheme);
    if (url.protocol !== "https:" || !url.hostname.includes(".")) return null;
    if (withScheme.length > 2000 || /\s/.test(withScheme)) return null;
    return withScheme;
  } catch {
    return null;
  }
}

export const BUTTON_LABEL_MAX = 40;

/** Button and redirect (P1 spec 17): a label, an https link, and a
 * switch to go there by itself after the countdown. */
export function EndingButtonFields({
  ending,
  onChange,
  inheritsDefault,
}: {
  ending: EndingV1;
  onChange: (next: EndingV1) => void;
  /** The form has a default redirect this ending would use. */
  inheritsDefault: boolean;
}) {
  // Typed text, so a half-written address doesn't fail the draft's save:
  // only a valid https link is stored.
  const [link, setLink] = useState(ending.redirectUrl ?? "");
  const valid = buttonLink(link);
  const delay = ending.redirectDelaySeconds ?? DEFAULT_REDIRECT_DELAY;
  return (
    <>
      <PanelField
        label="Button"
        hint={`Up to ${BUTTON_LABEL_MAX} characters. Shown when there's a link.`}
      >
        <Input
          className={PANEL_INPUT}
          value={ending.buttonLabel ?? ""}
          maxLength={BUTTON_LABEL_MAX}
          placeholder="Continue"
          aria-label="Button label"
          onChange={(e) =>
            onChange({
              ...ending,
              buttonLabel: e.target.value.slice(0, BUTTON_LABEL_MAX) || undefined,
            })
          }
        />
      </PanelField>
      <PanelField
        label="Button link"
        hint={
          link.trim() && !valid
            ? "Use an https:// link, like https://example.com."
            : inheritsDefault && !ending.redirectUrl
              ? "Empty: uses the form's default redirect below."
              : undefined
        }
      >
        <Input
          type="url"
          inputMode="url"
          className={PANEL_INPUT}
          value={link}
          placeholder="example.com/thanks"
          aria-label="Button link"
          aria-invalid={!!link.trim() && !valid}
          onChange={(e) => {
            setLink(e.target.value);
            const next = buttonLink(e.target.value);
            if (!e.target.value.trim()) {
              onChange({ ...ending, redirectUrl: undefined, autoRedirect: undefined });
            } else if (next) {
              onChange({
                ...ending,
                redirectUrl: next,
                // A new link starts with the switch off (spec 17); links
                // from before it keep going by themselves.
                autoRedirect: ending.redirectUrl ? ending.autoRedirect : false,
              });
            }
          }}
        />
      </PanelField>
      {ending.redirectUrl && (
        <div className="col-span-full flex flex-col gap-2">
          <SwitchRow
            label={`Redirect there by itself after ${delay} second${delay === 1 ? "" : "s"}`}
            hint="Shows a countdown with “Stay here”. Starts once the response is saved."
            checked={redirectsByItself(ending)}
            onCheckedChange={(on) =>
              onChange({
                ...ending,
                autoRedirect: on,
                redirectDelaySeconds: on
                  ? (ending.redirectDelaySeconds ?? 5)
                  : ending.redirectDelaySeconds,
              })
            }
          />
        </div>
      )}
    </>
  );
}
