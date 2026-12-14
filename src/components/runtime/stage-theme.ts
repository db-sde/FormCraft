import type { ThemeV1 } from "@/domains/forms/schema/v1";
import { themeFontStack } from "@/components/theme-styles";

const SAFE_FAMILY = /^[A-Za-z0-9 ]{2,60}$/;

function luminance(hex: string): number {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex ?? "");
  if (!m) return 0.5;
  const n = parseInt(m[1], 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const mix = (a: string, pct: number, b: string) =>
  `color-mix(in oklab, ${a} ${pct}%, ${b})`;

/** A dark form background (the badge's dark variant, growth flywheel). */
export function isDarkBackground(theme: Pick<ThemeV1, "backgroundColor">): boolean {
  return luminance(theme.backgroundColor) <= 0.4;
}

/** Text colour for a theme: the creator's choice, or worked out from the
 * background (near-black on light, near-white on dark). */
export function stageTextColor(theme: ThemeV1): string {
  return (
    theme.textColor || (luminance(theme.backgroundColor) > 0.4 ? "#1c1c1c" : "#f7f7f5")
  );
}

/** Readable text on the primary colour: whichever of white or near-black
 * contrasts more with it (WCAG ratio), so mid-tone primaries such as
 * Sunset orange or Midnight lavender get dark text instead of an
 * unreadable white. */
export function onPrimaryColor(theme: ThemeV1): string {
  const l = luminance(theme.primaryColor);
  const onWhite = 1.05 / (l + 0.05);
  const onDark = (l + 0.05) / (luminance("#141414") + 0.05);
  return onDark > onWhite ? "#141414" : "#ffffff";
}

/** The theme colour where it's used as text or an icon on the background
 * (question numbers, required stars, links): the colour itself when it
 * reads at 3:1 or better, otherwise the text colour. A light accent such
 * as Haikuform Classic's yellow stays for fills only. */
export function primaryInkColor(theme: ThemeV1): string {
  const [a, b] = [luminance(theme.primaryColor), luminance(theme.backgroundColor)];
  const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  return ratio >= 3 ? theme.primaryColor : stageTextColor(theme);
}

/**
 * Everything a respondent screen derives from the creator's theme (Part 6
 * "Theme derivation"): selected = primary at 16%, hover = primary at 8%,
 * lines = text at 26%, muted text = text at 66%, button / tile / key radii
 * from the button style. Set as CSS variables on the stage root so every
 * control below reads the same values.
 */
export function stageVars(theme: ThemeV1): React.CSSProperties {
  const text = stageTextColor(theme);
  const light = luminance(theme.backgroundColor) > 0.4;
  const button = theme.buttonStyle;
  return {
    // Native controls (radios, checkboxes, selects, date pickers) follow
    // the form's own background, not the app's or the device's mode.
    colorScheme: light ? "light" : "dark",
    "--st-bg": theme.backgroundColor,
    "--st-text": text,
    "--st-primary": theme.primaryColor,
    "--st-on-primary": onPrimaryColor(theme),
    "--st-primary-ink": primaryInkColor(theme),
    "--st-line": mix(text, 26, theme.backgroundColor),
    "--st-muted": mix(text, 66, theme.backgroundColor),
    "--st-sel": mix(theme.primaryColor, 16, theme.backgroundColor),
    "--st-hover": mix(theme.primaryColor, 8, theme.backgroundColor),
    "--st-field": mix("#ffffff", light ? 55 : 6, theme.backgroundColor),
    "--st-field-solid": mix("#ffffff", light ? 70 : 8, theme.backgroundColor),
    "--st-br": button === "square" ? "0px" : button === "pill" ? "999px" : "8px",
    "--st-tile-br": button === "square" ? "0px" : button === "pill" ? "16px" : "10px",
    "--st-key-br": button === "square" ? "0px" : button === "pill" ? "999px" : "5px",
    "--st-cell-br": button === "square" ? "0px" : button === "pill" ? "12px" : "8px",
    "--st-label-weight": theme.headingFont
      ? String(theme.headingWeight ?? 700)
      : theme.fontFamily === "georgia"
        ? "500"
        : "600",
    ...(theme.headingFont && SAFE_FAMILY.test(theme.headingFont)
      ? { "--st-heading-font": `"${theme.headingFont}", ${themeFontStack(theme)}` }
      : {}),
    "--st-space":
      theme.spacing === "compact" ? "0.8" : theme.spacing === "spacious" ? "1.3" : "1",
    ...(theme.cornerRadius !== undefined
      ? {
          "--st-tile-br": `${theme.cornerRadius}px`,
          "--st-cell-br": `${theme.cornerRadius}px`,
          ...(button === "rounded" ? { "--st-br": `${theme.cornerRadius}px` } : {}),
        }
      : {}),
    backgroundColor: theme.backgroundColor,
    ...(theme.backgroundGradient
      ? {
          backgroundImage: `linear-gradient(${theme.backgroundGradient.angle}deg, ${theme.backgroundGradient.from}, ${theme.backgroundGradient.to})`,
        }
      : {}),
    color: text,
    fontFamily: themeFontStack(theme),
  } as React.CSSProperties;
}
