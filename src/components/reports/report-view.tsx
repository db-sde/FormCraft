import Link from "next/link";
import { Download } from "lucide-react";
import type { Bar, ReportCard, ReportData, Shown } from "@/domains/reports/aggregate";
import { durationText, updatedAgo } from "@/domains/reports/aggregate";

export { updatedAgo };
import type { ReportBrand } from "@/domains/reports/load";
import { cn } from "@/lib/utils";

/**
 * A results report (P2 spec 9), as a viewer sees it: the header, filter
 * chips, key numbers and one card per question. Server-rendered, no
 * state: the public page, the owner's live preview and the print view
 * all use it. Bars take the form's button colour, text its text colour.
 * Desktop: two columns of cards; phone: one, with each bar's label above
 * it so long option text doesn't squeeze the bar.
 */

export type FilterChips = {
  questionId: string;
  label: string;
  choices: { label: string; href: string; on: boolean }[];
  allHref: string;
  allOn: boolean;
}[];

const nf = new Intl.NumberFormat("en-IN");

function money(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: currency.toUpperCase(),
      maximumFractionDigits: 0,
    }).format(amount / 100);
  } catch {
    return `${nf.format(amount / 100)} ${currency.toUpperCase()}`;
  }
}

function value(s: Shown): string {
  if (s.small) return "Fewer than 3";
  return `${nf.format(s.count ?? 0)} · ${s.percent ?? 0}%`;
}

function Bars({ bars, accent }: { bars: Bar[]; accent: string }) {
  if (!bars.length)
    return <p className="text-muted-foreground text-[13px]">No answers yet.</p>;
  return (
    <ul className="flex flex-col gap-2">
      {bars.map((bar, i) => (
        <li
          key={`${bar.label}-${i}`}
          className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 text-[13px] sm:grid-cols-[minmax(80px,140px)_1fr_96px]"
        >
          <span className="min-w-0 break-words">
            {bar.label}
            {bar.places && (
              <span className="text-muted-foreground block text-[12px]">
                {nf.format(bar.places.taken)} of {nf.format(bar.places.max)} places taken
              </span>
            )}
          </span>
          <span
            className={cn(
              "text-right tabular-nums sm:order-last",
              bar.small ? "text-muted-foreground italic" : "opacity-80",
            )}
          >
            {value(bar)}
          </span>
          <span
            aria-hidden
            className="col-span-2 h-3.5 overflow-hidden rounded-[4px] bg-[color-mix(in_srgb,currentColor_8%,transparent)] sm:col-span-1"
          >
            <i
              className="block h-full rounded-[4px]"
              style={{
                width: bar.small
                  ? "1%"
                  : `${Math.max(bar.percent ?? 0, bar.count ? 1 : 0)}%`,
                background: accent,
                opacity: bar.small ? 0.35 : 1,
              }}
            />
          </span>
        </li>
      ))}
    </ul>
  );
}

function Stat({ big, small }: { big: string | null; small: string }) {
  return (
    <div>
      <b className="block text-[20px] tabular-nums">{big ?? "—"}</b>
      <span className="text-muted-foreground text-[12.5px]">{small}</span>
    </div>
  );
}

function Card({ card, accent }: { card: ReportCard; accent: string }) {
  return (
    <section
      aria-label={card.title}
      className="bg-card flex break-inside-avoid flex-col gap-3 rounded-[14px] border p-4 print:break-inside-avoid"
    >
      <h3 className="text-[15px] leading-snug font-semibold">{card.title}</h3>
      {card.kind === "bars" && card.multi && (
        <p className="text-muted-foreground -mt-2 text-[12.5px]">
          People could pick more than one
        </p>
      )}
      {card.kind === "bars" && <Bars bars={card.bars} accent={accent} />}
      {card.kind === "rating" && (
        <>
          <Stat
            big={card.average === null ? null : String(card.average)}
            small="average"
          />
          <Bars bars={card.bars} accent={accent} />
        </>
      )}
      {card.kind === "scale" &&
        (card.nps ? (
          <div className="flex flex-wrap items-end gap-4">
            <div>
              <b className="block text-[30px] tabular-nums">{card.nps.score}</b>
              <span className="text-muted-foreground text-[12.5px]">NPS score</span>
            </div>
            <div className="flex min-w-[200px] flex-1 flex-col gap-1.5">
              <div className="flex h-4 overflow-hidden rounded-[5px]" aria-hidden>
                <i
                  style={{
                    width: `${card.nps.promoters.percent ?? 0}%`,
                    background: "#2f7d4f",
                  }}
                />
                <i
                  style={{
                    width: `${card.nps.passives.percent ?? 0}%`,
                    background: "#c9cdd4",
                  }}
                />
                <i
                  style={{
                    width: `${card.nps.detractors.percent ?? 0}%`,
                    background: accent,
                  }}
                />
              </div>
              <div className="text-muted-foreground flex flex-wrap justify-between gap-2 text-[12.5px]">
                <span>Promoters {npsPart(card.nps.promoters)}</span>
                <span>Passives {npsPart(card.nps.passives)}</span>
                <span>Detractors {npsPart(card.nps.detractors)}</span>
              </div>
            </div>
          </div>
        ) : (
          <>
            <Stat
              big={card.average === null ? null : String(card.average)}
              small="average"
            />
            <Bars bars={card.bars} accent={accent} />
          </>
        ))}
      {card.kind === "stats" && (
        <>
          <div className="flex flex-wrap gap-5">
            <Stat big={card.average} small="average" />
            <Stat big={card.median} small="median" />
            <Stat
              big={
                card.min !== null && card.max !== null
                  ? `${card.min} to ${card.max}`
                  : null
              }
              small="range"
            />
          </div>
          <Bars bars={card.buckets} accent={accent} />
        </>
      )}
      {card.kind === "dates" && (
        <>
          <p className="text-muted-foreground -mt-2 text-[12.5px]">
            Answers per {card.per}
          </p>
          <Bars bars={card.bars} accent={accent} />
        </>
      )}
      {card.kind === "ranking" && (
        <ol className="flex flex-col gap-1.5 text-[13px]">
          {card.items.map((item, i) => (
            <li key={item.label} className="flex justify-between gap-3">
              <span>
                {i + 1}. {item.label}
              </span>
              <span className="tabular-nums opacity-80">
                {item.averageRank === null ? "—" : `average place ${item.averageRank}`}
              </span>
            </li>
          ))}
        </ol>
      )}
      {card.kind === "matrix" && (
        <div className="flex flex-col gap-2.5 text-[13px]">
          {card.rows.map((row) => (
            <div key={row.label} className="flex flex-col gap-1">
              <span>{row.label}</span>
              <div className="flex h-4 overflow-hidden rounded-[4px] bg-[color-mix(in_srgb,currentColor_8%,transparent)]">
                {row.cells.map((cell, i) => (
                  <i
                    key={i}
                    title={`${card.columns[i]}: ${value(cell)}`}
                    style={{
                      width: `${cell.small ? 0 : (cell.percent ?? 0)}%`,
                      background: accent,
                      opacity: 1 - (i / Math.max(card.columns.length, 1)) * 0.75,
                    }}
                  />
                ))}
              </div>
              <span className="text-muted-foreground text-[12px]">
                {row.cells
                  .map((cell, i) => `${card.columns[i]} ${value(cell)}`)
                  .join(" · ")}
              </span>
            </div>
          ))}
        </div>
      )}
      {card.kind === "text" &&
        (card.answers.length ? (
          <ul className="flex flex-col gap-2">
            {card.answers.map((a, i) => (
              <li
                key={a.id ?? i}
                className={cn(
                  "border-l-[3px] py-1 pl-2.5 text-[13px] break-words whitespace-pre-line",
                  a.hidden && "text-muted-foreground line-through",
                )}
              >
                {a.text}
                {a.hidden && (
                  <span className="ml-2 text-[11.5px] no-underline">Hidden</span>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-muted-foreground text-[13px]">
            {card.countOnly
              ? "The answers aren't shown in this report."
              : "No answers to show."}
          </p>
        ))}
      <p className="text-muted-foreground mt-auto text-[12px]">
        {nf.format(card.answered)} answered · {nf.format(card.skipped)} skipped
      </p>
    </section>
  );
}

function npsPart(s: Shown): string {
  return s.small ? "fewer than 3" : `${s.percent ?? 0}%`;
}

export function ReportView({
  title,
  subtitle,
  brand,
  data,
  chips,
  pdfHref,
  preview = false,
}: {
  title: string;
  /** "Lotus Dental · 1,284 responses · 1 Oct to 14 Dec 2026 · updated …" */
  subtitle: string;
  brand: ReportBrand;
  data: ReportData;
  chips: FilterChips;
  pdfHref: string | null;
  /** The owner's live preview: no page chrome around it. */
  preview?: boolean;
}) {
  const kpis: { big: string; small: string }[] = [
    { big: nf.format(data.total), small: data.total === 1 ? "response" : "responses" },
  ];
  if (data.completionRate !== null)
    kpis.push({ big: `${data.completionRate}%`, small: "finished the form" });
  const time = durationText(data.avgSeconds);
  if (time) kpis.push({ big: time, small: "average time" });
  for (const p of data.payments ?? [])
    kpis.push({ big: money(p.amount, p.currency), small: "paid" });

  return (
    <div
      className={cn("flex flex-col", !preview && "min-h-dvh")}
      style={{ color: brand.text }}
    >
      <header className="bg-card flex items-center gap-3.5 border-b px-4 py-4 sm:px-12">
        {brand.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- the owner's logo, any host
          <img
            src={brand.logoUrl}
            alt={brand.name}
            className="size-11 flex-none rounded-[12px] object-contain"
          />
        ) : (
          <span
            aria-hidden
            className="grid size-11 flex-none place-items-center rounded-[12px] text-[16px] font-bold text-white"
            style={{ background: brand.accent }}
          >
            {brand.initials}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="text-[18px] leading-snug font-bold break-words">{title}</h1>
          <p className="text-muted-foreground text-[13px]">{subtitle}</p>
        </div>
        {pdfHref && (
          <a
            href={pdfHref}
            className="fc-focus hidden h-10 items-center gap-2 rounded-[10px] border px-3.5 text-[14px] font-semibold sm:inline-flex print:hidden"
          >
            <Download className="size-4" aria-hidden />
            Download PDF
          </a>
        )}
      </header>

      <main
        className={cn(
          "flex flex-1 flex-col gap-3.5 bg-[var(--hk-silk,#f6f4f1)] px-4 py-4 sm:px-12 sm:py-5",
          pdfHref && "pb-24 sm:pb-5",
        )}
      >
        {chips.map((group) => (
          <nav
            key={group.questionId}
            aria-label={`Filter by ${group.label}`}
            className="flex flex-wrap items-center gap-2 print:hidden"
          >
            <span className="text-muted-foreground mr-1 text-[13px]">{group.label}</span>
            {[
              { label: "All", href: group.allHref, on: group.allOn },
              ...group.choices,
            ].map((chip) => (
              <Link
                key={chip.label}
                href={chip.href}
                scroll={false}
                aria-current={chip.on ? "true" : undefined}
                className={cn(
                  "fc-focus inline-flex h-[34px] items-center rounded-full border px-3.5 text-[13px] font-medium",
                  chip.on ? "border-transparent bg-[#17181c] text-white" : "bg-card",
                )}
              >
                {chip.label}
              </Link>
            ))}
          </nav>
        ))}

        {data.notEnough ? (
          <p role="status" className="bg-card rounded-[14px] border p-5 text-[14px]">
            Not enough responses for this filter. Pick another, or All.
          </p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {kpis.map((k) => (
                <div key={k.small} className="bg-card rounded-[14px] border px-4 py-3">
                  <b className="block text-[24px] tabular-nums">{k.big}</b>
                  <span className="text-muted-foreground text-[12.5px]">{k.small}</span>
                </div>
              ))}
            </div>
            {data.capped && (
              <p className="text-muted-foreground text-[12.5px]">
                Charts use the newest 20,000 responses.
              </p>
            )}
            {data.outcomes && (
              // An outcome quiz (P3 spec 56).
              <section
                aria-label="Outcomes"
                data-testid="report-outcomes"
                className="bg-card flex break-inside-avoid flex-col gap-3 rounded-[14px] border p-4"
              >
                <h3 className="text-[15px] leading-snug font-semibold">Outcomes</h3>
                <Bars bars={data.outcomes} accent={brand.accent} />
              </section>
            )}
            {data.cards.length ? (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2 print:grid-cols-1">
                {data.cards.map((card) => (
                  <Card key={card.questionId} card={card} accent={brand.accent} />
                ))}
              </div>
            ) : (
              <p className="bg-card rounded-[14px] border p-5 text-[14px]">
                This report has no questions to show yet.
              </p>
            )}
          </>
        )}

        {brand.showMark && !preview && (
          <p className="text-muted-foreground mt-2 text-center text-[12.5px]">
            Made with{" "}
            <a
              href={`${process.env.NEXT_PUBLIC_APP_URL ?? ""}/?src=report`}
              target="_blank"
              rel="noopener"
              className="underline"
            >
              Haikuform
            </a>
          </p>
        )}
      </main>

      {pdfHref && (
        <div className="bg-card fixed inset-x-0 bottom-0 border-t p-3 sm:hidden print:hidden">
          <a
            href={pdfHref}
            className="fc-focus flex h-12 w-full items-center justify-center gap-2 rounded-[12px] text-[15px] font-semibold text-white"
            style={{ background: brand.accent }}
          >
            <Download className="size-4" aria-hidden />
            Download PDF
          </a>
        </div>
      )}
    </div>
  );
}
