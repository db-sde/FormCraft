import Link from "next/link";
import { cn } from "cn";
import { InfoTip } from "./info-tip";

/** Stat card (Part 1 §3): caps label, a big Space Grotesk number, a
 * one-line hint. Optionally an (i) definition and a funnel bar (other
 * screens §1: how much of the views this number is). */
export function StatCard({
  label,
  value,
  hint,
  icon: Icon,
  href,
  className,
  info,
  bar,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  /** A definition behind an (i) button. */
  info?: { label: string; text: React.ReactNode };
  /** 0–100: a bar under the hint. */
  bar?: number;
  icon?: React.ComponentType<{ className?: string }>;
  href?: string;
  className?: string;
}) {
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="text-muted-foreground flex items-center gap-1 text-xs font-bold tracking-[0.08em] uppercase">
          {label}
          {info && <InfoTip label={info.label}>{info.text}</InfoTip>}
        </span>
        {Icon && <Icon className="text-muted-foreground size-4" />}
      </div>
      <div className="font-heading text-[34px] leading-none font-bold tracking-[-0.02em] tabular-nums">
        {value}
      </div>
      {hint && <div className="text-muted-foreground text-[12.5px]">{hint}</div>}
      {bar !== undefined && (
        <div className="bg-accent mt-0.5 h-1.5 overflow-hidden rounded-[3px]" aria-hidden>
          <i
            className="bg-ink block h-full"
            style={{ width: `${Math.max(0, Math.min(100, bar))}%` }}
          />
        </div>
      )}
    </>
  );
  const classes = cn(
    "flex flex-col gap-2 rounded-lg border-[1.5px] border-ink bg-card p-4",
    href &&
      "fc-focus transition-[transform,box-shadow] hover:-translate-x-px hover:-translate-y-px hover:shadow-raised",
    className,
  );
  return href ? (
    <Link href={href} className={classes}>
      {body}
    </Link>
  ) : (
    <div className={classes}>{body}</div>
  );
}
