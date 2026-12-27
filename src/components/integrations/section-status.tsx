import { cn } from "cn";

export type Tone = "ok" | "warn" | "err" | "off";
export type ShownStatus = { text: string | null; tone: Tone; active: boolean };

export const DOT: Record<Tone, string> = {
  ok: "bg-[var(--chip-live-fg)]",
  warn: "bg-primary",
  err: "bg-destructive",
  off: "bg-border",
};

/** The dot before a section that's on, in the integrations menu. */
export function StatusDot({ status }: { status: ShownStatus }) {
  if (!status.active) return null;
  return (
    <span
      aria-hidden
      className={cn("size-[7px] shrink-0 rounded-full", DOT[status.tone])}
    />
  );
}

/** "On", "1 active", "Not sending" after its name. */
export function StatusText({
  status,
  current,
}: {
  status: ShownStatus;
  current: boolean;
}) {
  if (!status.active || !status.text) return null;
  return (
    <span
      className={cn(
        "ml-auto pl-2 text-[11px] font-semibold",
        current ? "text-secondary-foreground/80" : "text-muted-foreground",
      )}
    >
      {status.text}
    </span>
  );
}
