import Link from "next/link";
import { formatDateTime } from "@/lib/time/format";
import {
  AlertTriangle,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  GitCompare,
  Layers,
  Lock,
  Monitor,
  Smartphone,
  Tablet,
  X,
} from "lucide-react";
import {
  STEP_DEVICES,
  STEP_DEVICE_LABEL,
  STEP_FINISH_EDGES_MS,
  STEP_TIME_EDGES_MS,
  STEP_TIME_LABELS,
  bucketOf,
  formatDropOff,
  formatStepDuration,
  type StepDevice,
  type StepQuestionStat,
  type StepReport,
} from "@/domains/analytics/steps";
import type { StepVersion } from "@/domains/analytics/steps-queries";
import { TypeTile } from "@/components/builder/question-meta";
import { FilterChip } from "@/components/responses/filter-chip";
import { StepsPhoneFilters } from "@/components/responses/steps-phone-filters";
import { StatCard } from "@/components/shared/stat-card";
import { InfoTip } from "@/components/shared/info-tip";
import { PlanBadge } from "@/components/shared/plan-badge";
import { Button } from "@/components/ui/button";
import { cn } from "cn";

/** The Question by question tab's address, with some of its filters. */
export type StepsState = {
  range: string;
  device: StepDevice | null;
  version: string | null;
  step: string | null;
  compare: boolean;
};

const DEVICE_ICON = { phone: Smartphone, tablet: Tablet, computer: Monitor };

function stepsHref(base: string, state: StepsState, patch: Partial<StepsState> = {}) {
  const s = { ...state, ...patch };
  const qs = new URLSearchParams({ tab: "steps" });
  if (s.range !== "30d") qs.set("range", s.range);
  if (s.device) qs.set("device", s.device);
  if (s.version) qs.set("version", s.version);
  if (s.step) qs.set("step", s.step);
  if (s.compare) qs.set("compare", "1");
  return `${base}?${qs.toString()}`;
}

function versionLabel(v: StepVersion, timeZone = "UTC") {
  // The viewer's own day, in the app's style (retest HF-38).
  const since = v.publishedAt
    ? formatDateTime(v.publishedAt, { timeZone, style: "dayMonth" })
    : null;
  return v.live
    ? `Live${since ? ` since ${since}` : ""}`
    : `Version ${v.versionNumber}${since ? ` · ${since}` : ""}`;
}

const pct = (n: number, of: number) => (of > 0 ? Math.round((n / of) * 1000) / 10 : 0);

/** The definitions, behind an (i) (keep them exact: the spec's table). */
/** "Live since 20 Dec" -> "live since 20 Dec": only the first letter. */
const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

function Definitions() {
  return (
    <InfoTip label="How these are counted">
      <span className="flex flex-col gap-1.5">
        <span>
          <b>Session</b>: one visit to the form in one browser tab. A reload keeps it; a
          new tab starts another.
        </span>
        <span>
          <b>Saw</b>: the question was on screen for at least a second.
        </span>
        <span>
          <b>Left here</b>: the last question a session saw, with no ending and nothing
          for 30 minutes.
        </span>
        <span>
          <b>Drop-off</b>: left here ÷ saw.
        </span>
        <span>
          <b>Time</b>: time on the question while the tab was visible, until the answer
          (at most 10 minutes). The median, so one tab left open doesn&apos;t skew it.
        </span>
        <span>
          Previews and test links aren&apos;t counted, the same as in the overview.
          Brought up to date when you open this page (at most once a minute); days are in
          UTC.
        </span>
      </span>
    </InfoTip>
  );
}

export function StepsView({
  formId,
  base,
  state,
  range,
  ranges,
  versions,
  version,
  allVersions = false,
  report,
  classic,
  canTime,
  locked = false,
  detail,
  exportHref,
  onAppHost = false,
  timeZone = "UTC",
}: {
  /** On an agency's own sign-in address: no upgrade or pricing links. */
  onAppHost?: boolean;
  /** The viewer's zone, for the days the versions went live. */
  timeZone?: string;
  formId: string;
  base: string;
  state: StepsState;
  range: { id: string; label: string };
  ranges: readonly { id: string; label: string }[];
  versions: StepVersion[];
  version: StepVersion | null;
  /** Every version added up (round-two retest HF-41). */
  allVersions?: boolean;
  report: StepReport | null;
  classic: boolean;
  /** Pro: time, devices and the question detail (step_timing). */
  canTime: boolean;
  /** Starter: only the first two rows came back (NF26-29). */
  locked?: boolean;
  detail: {
    question: StepQuestionStat;
    days: { day: string; saw: number; leftHere: number }[];
    previous: { version: StepVersion; question: StepQuestionStat | null } | null;
    hasPrevious: boolean;
    from: string;
    to: string;
  } | null;
  exportHref: string;
}) {
  const href = (patch: Partial<StepsState> = {}) => stepsHref(base, state, patch);
  const filtered = range.id !== "30d" || !!state.device || (!!version && !allVersions);
  const filters = (
    <div className="flex flex-wrap items-center gap-2.5">
      <FilterChip
        icon={<Calendar />}
        label={range.label}
        active={range.id !== "30d"}
        clearHref={href({ range: "30d" })}
        clearLabel="Back to the last 30 days"
        options={ranges.map((r) => ({
          label: r.label,
          href: href({ range: r.id }),
          selected: r.id === range.id,
        }))}
      />
      {canTime && (
        <FilterChip
          icon={<Monitor />}
          label={state.device ? STEP_DEVICE_LABEL[state.device] : "All devices"}
          active={!!state.device}
          clearHref={href({ device: null })}
          clearLabel="Show every device"
          options={[
            {
              label: "All devices",
              href: href({ device: null }),
              selected: !state.device,
            },
            ...STEP_DEVICES.map((d) => ({
              label: STEP_DEVICE_LABEL[d],
              href: href({ device: d }),
              selected: state.device === d,
            })),
          ]}
        />
      )}
      {versions.length > 1 && version && (
        <FilterChip
          icon={<Layers />}
          label={
            allVersions
              ? "All versions"
              : `Version: ${lowerFirst(versionLabel(version, timeZone))}`
          }
          active={!allVersions}
          clearHref={href({ version: null, step: null, compare: false })}
          clearLabel="Show all versions"
          options={[
            {
              label: "All versions",
              href: href({ version: null, step: null, compare: false }),
              selected: allVersions,
            },
            ...versions.map((v) => ({
              label: versionLabel(v, timeZone),
              href: href({ version: v.id, step: null, compare: false }),
              selected: !allVersions && v.id === version.id,
            })),
          ]}
        />
      )}
      <Definitions />
      {report && report.views > 0 && (
        <a
          href={exportHref}
          className="fc-focus border-ink bg-card ml-auto flex h-[34px] items-center gap-1.5 rounded-full border px-3.5 text-[13.5px] font-semibold max-md:hidden"
        >
          <Download aria-hidden className="size-3.5" />
          Export CSV
        </a>
      )}
    </div>
  );

  if (!version || !report) {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-muted-foreground text-sm">
          Publish the form to see where people leave it, question by question.
        </p>
      </div>
    );
  }

  const worstId = report.callout?.questionId ?? null;
  const worst = report.questions.find((q) => q.id === worstId) ?? null;
  // Bars are as wide as Starts (or the busiest question, if more saw it).
  const scale = Math.max(report.starts, ...report.questions.map((q) => q.saw), 1);
  const rows = report.questions.filter((q) => q.saw > 0 || q.leftHere > 0);
  const empty = report.views === 0;

  const headline = (
    <section
      aria-label="This form, question by question"
      className={cn(
        "grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4",
        detail && "lg:hidden",
      )}
    >
      <StatCard
        label="Views"
        value={report.views.toLocaleString()}
        hint="Sessions that opened the form"
        className="max-md:hidden"
      />
      <StatCard
        label="Starts"
        value={report.starts.toLocaleString()}
        hint={
          report.views > 0
            ? `${pct(report.starts, report.views)}% of views answered a question`
            : "Answered a question"
        }
      />
      <StatCard
        label="Completions"
        value={report.completions.toLocaleString()}
        hint={
          report.starts > 0
            ? `${pct(report.completions, report.starts)}% of starts reached an ending`
            : "Reached an ending"
        }
      />
      <StatCard
        label="Median time to finish"
        value={formatStepDuration(
          report.medianFinishMs,
          STEP_FINISH_EDGES_MS[STEP_FINISH_EDGES_MS.length - 1],
          true,
        )}
        hint="From the first answer to the ending"
        // Three cards on a phone: the last takes the full row.
        className="max-md:col-span-2"
      />
    </section>
  );

  const callout = worst && report.callout && (
    <p
      role="note"
      className="flex items-start gap-2 rounded-md bg-[#FDECEA] px-3.5 py-2.5 text-[13.5px] text-[#B42318]"
    >
      <AlertTriangle aria-hidden className="mt-0.5 size-4 shrink-0" />
      <span>
        <b>
          {formatDropOff(worst.dropOff)} leave at {worst.number} ·{" "}
          {worst.label || "Untitled question"}
        </b>
        {report.callout.reason === "drop_and_time" && canTime
          ? `, and people spend a median ${formatStepDuration(worst.medianMs)} there, about ${report.callout.timeFactor} times longer than on other questions.`
          : "."}{" "}
        {report.callout.hint}
      </span>
    </p>
  );

  const table = (
    <div className="overflow-x-auto max-md:hidden">
      <table
        className={cn("w-full border-collapse text-[14px]", !detail && "min-w-[640px]")}
      >
        <caption className="sr-only">
          Where people leave, question by question, in the order people meet them
        </caption>
        <thead>
          <tr className="text-muted-foreground border-b text-left text-[11.5px] font-bold tracking-[0.08em] whitespace-nowrap uppercase">
            <th scope="col" className="w-8 py-2.5 pl-4 font-bold">
              <span className="sr-only">Number</span>
            </th>
            <th scope="col" className="py-2.5 pr-3 font-bold">
              Question
            </th>
            {/* With the detail open the numbers stay; the bars make room. */}
            <th
              scope="col"
              className={cn(
                "py-2.5 pr-3 font-bold",
                detail ? "w-[18%] max-2xl:hidden" : "w-[24%]",
              )}
            >
              People who saw it
            </th>
            <th scope="col" className="py-2.5 pr-3 text-right font-bold">
              Saw
            </th>
            <th scope="col" className="py-2.5 pr-3 text-right font-bold">
              Left here
            </th>
            <th scope="col" className="py-2.5 pr-3 text-right font-bold">
              Drop-off
            </th>
            {canTime && (
              <th scope="col" className="py-2.5 pr-3 text-right font-bold">
                Median time
              </th>
            )}
            {canTime && (
              <th scope="col" className="w-8 py-2.5 pr-3">
                <span className="sr-only">Details</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((q) => {
            const isWorst = q.id === worstId;
            const open = detail?.question.id === q.id;
            return (
              <tr
                key={q.id}
                className={cn(
                  "border-b last:border-b-0",
                  isWorst && "bg-[#FDECEA]",
                  open && "outline-2 -outline-offset-2 outline-[#C93A23]",
                )}
              >
                <td className="text-muted-foreground py-3 pl-4 align-middle tabular-nums">
                  {q.number}
                </td>
                {/* Beside the detail, long labels truncate rather than push
                    the numbers out of view. */}
                <td className={cn("py-3 pr-3 align-middle", detail && "w-full max-w-0")}>
                  <div className="flex items-center gap-2.5">
                    <TypeTile type={q.type as never} size={24} bordered={false} />
                    <div className="min-w-0">
                      {canTime ? (
                        <Link
                          href={href({ step: open ? null : q.id, compare: false })}
                          scroll={false}
                          aria-current={open ? "true" : undefined}
                          className="fc-focus block truncate rounded-xs font-medium hover:underline"
                        >
                          {q.label || "Untitled question"}
                        </Link>
                      ) : (
                        <span className="block truncate font-medium">
                          {q.label || "Untitled question"}
                        </span>
                      )}
                      {q.branchNote && (
                        <span className="text-muted-foreground block truncate text-[12.5px]">
                          {q.branchNote}
                        </span>
                      )}
                    </div>
                  </div>
                </td>
                <td className={cn("py-3 pr-3 align-middle", detail && "max-2xl:hidden")}>
                  <StepBar q={q} scale={scale} />
                </td>
                <td className="py-3 pr-3 text-right align-middle tabular-nums">
                  {q.saw.toLocaleString()}
                </td>
                <td className="py-3 pr-3 text-right align-middle tabular-nums">
                  {q.leftHere.toLocaleString()}
                </td>
                <td
                  className={cn(
                    "py-3 pr-3 text-right align-middle font-bold tabular-nums",
                    isWorst && "text-[#B42318]",
                  )}
                >
                  {formatDropOff(q.dropOff)}
                </td>
                {canTime && (
                  <td className="py-3 pr-3 text-right align-middle tabular-nums">
                    {formatStepDuration(q.medianMs, undefined, true)}
                  </td>
                )}
                {canTime && (
                  <td className="py-3 pr-3 text-right align-middle">
                    <Link
                      href={href({ step: open ? null : q.id, compare: false })}
                      scroll={false}
                      tabIndex={-1}
                      aria-hidden
                      className="text-muted-foreground"
                    >
                      <ChevronRight className="size-4" />
                    </Link>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  // Phone (steps-m1): one card per question, the worst outlined.
  const cards = (
    <ol className="flex flex-col gap-2.5 md:hidden">
      {rows.map((q) => {
        const body = (
          <>
            <span className="flex items-center gap-2">
              <span className="text-muted-foreground tabular-nums">{q.number}</span>
              <span className="min-w-0 flex-1 truncate font-semibold">
                {q.label || "Untitled question"}
              </span>
              <span
                className={cn(
                  "font-bold tabular-nums",
                  q.id === worstId && "text-[#B42318]",
                )}
              >
                {formatDropOff(q.dropOff)}
              </span>
              {canTime && <ChevronRight aria-hidden className="size-4" />}
            </span>
            <StepBar q={q} scale={scale} />
            <span className="text-muted-foreground text-[12.5px] tabular-nums">
              {q.saw.toLocaleString()} saw · {q.leftHere.toLocaleString()} left
              {canTime && ` · ${formatStepDuration(q.medianMs, undefined, true)} median`}
            </span>
          </>
        );
        const classes = cn(
          "bg-card flex flex-col gap-2 rounded-[12px] border p-3.5 text-[14.5px]",
          q.id === worstId ? "border-2 border-[#C93A23]" : "border-ink",
        );
        return (
          <li key={q.id}>
            {canTime ? (
              <Link
                href={href({ step: q.id, compare: false })}
                className={cn("fc-focus", classes)}
              >
                {body}
              </Link>
            ) : (
              <div className={classes}>{body}</div>
            )}
          </li>
        );
      })}
    </ol>
  );

  const list = (
    <section
      aria-labelledby="where-people-leave"
      className="border-ink bg-card flex min-w-0 flex-col overflow-hidden rounded-lg border max-md:border-0 max-md:bg-transparent"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 pt-4 pb-3 max-md:px-0">
        <h2 id="where-people-leave" className="font-heading text-base font-bold">
          Where people leave
        </h2>
        <span className="text-muted-foreground flex items-center gap-4 text-[12.5px]">
          <span className="flex items-center gap-1.5">
            <i aria-hidden className="bg-indigo block size-2.5 rounded-[2px]" />
            Answered and moved on
          </span>
          <span className="flex items-center gap-1.5">
            <i aria-hidden className="block size-2.5 rounded-[2px] bg-[#C93A23]" />
            Left the form here
          </span>
        </span>
      </div>
      {callout && <div className="px-4 pb-3 max-md:px-0">{callout}</div>}
      {empty ? (
        <p className="text-muted-foreground px-4 pb-5 text-sm max-md:px-0">
          No visits in this period yet. Numbers show here once people open the form, and
          are brought up to date when you open this page. Previews and test links
          aren&apos;t counted.
        </p>
      ) : (
        <>
          {table}
          {cards}
          <p className="text-muted-foreground border-t px-4 py-3 text-[12.5px] max-md:border-0 max-md:px-0">
            {locked &&
              report.questions.length >= 2 &&
              "Showing the first two questions on Starter. "}
            Questions show in form order. Questions shown to some people count only the
            people who got them.
            {canTime && " Time is the median, so a tab left open doesn't skew it."}
            {classic &&
              " This form shows all questions at once, so times are approximate."}
          </p>
        </>
      )}
    </section>
  );

  // The Starter preview card (Formflow spec 03, screen steps-03).
  const upgrade = !canTime && !empty && (
    <section className="border-ink bg-card flex flex-wrap items-center gap-3 rounded-lg border p-4">
      <Lock aria-hidden className="size-4 shrink-0" />
      <div className="min-w-0 flex-1">
        <b className="text-[15px]">See where people leave, question by question</b>
        <p className="text-muted-foreground text-[13px]">
          Your Starter plan shows drop-off for the first two questions. Pro shows every
          question, the time spent on each, and the split by device.
        </p>
      </div>
      <PlanBadge plan="Pro" />
      {/* No upgrade or pricing links on an agency's own address. */}
      {!onAppHost && (
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm">
            <Link href="/settings?tab=plan">Upgrade to Pro</Link>
          </Button>
          <Button asChild size="sm" variant="ghost">
            <Link href="/pricing">Compare plans</Link>
          </Button>
        </div>
      )}
    </section>
  );

  if (detail) {
    return (
      <div className="flex flex-col gap-4">
        <div className="max-md:hidden">{filters}</div>
        <StepsPhoneFilters filtered={filtered}>{filters}</StepsPhoneFilters>
        {headline}
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(380px,460px)] lg:items-start">
          <div className="max-lg:hidden">{list}</div>
          <StepDetail
            timeZone={timeZone}
            formId={formId}
            report={report}
            detail={detail}
            closeHref={href({ step: null, compare: false })}
            compareHref={href({ compare: !state.compare })}
            comparing={state.compare}
            device={state.device}
          />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {/* Phones: the filters are behind a funnel in the header (steps-m1). */}
      <StepsPhoneFilters filtered={filtered}>{filters}</StepsPhoneFilters>
      <p className="text-muted-foreground -mb-1 text-[14px] font-semibold md:hidden">
        Question by question · {range.label}
        {state.device && ` · ${STEP_DEVICE_LABEL[state.device]}`}
      </p>
      <div className="max-md:hidden">{filters}</div>
      {headline}
      {list}
      {upgrade}
    </div>
  );
}

/** Indigo for people who moved on, vermilion for people who left. */
function StepBar({ q, scale }: { q: StepQuestionStat; scale: number }) {
  const on = Math.max(0, q.saw - q.leftHere);
  return (
    <span
      aria-hidden
      className="bg-accent flex h-2.5 w-full overflow-hidden rounded-[3px]"
    >
      <i className="bg-indigo block h-full" style={{ width: `${(on / scale) * 100}%` }} />
      <i
        className="block h-full bg-[#C93A23]"
        style={{ width: `${(q.leftHere / scale) * 100}%` }}
      />
    </span>
  );
}

function StepDetail({
  formId,
  report,
  detail,
  closeHref,
  compareHref,
  comparing,
  device,
  timeZone,
}: {
  timeZone: string;
  formId: string;
  report: StepReport;
  detail: NonNullable<Parameters<typeof StepsView>[0]["detail"]>;
  closeHref: string;
  compareHref: string;
  comparing: boolean;
  device: StepDevice | null;
}) {
  const q = detail.question;
  const totalViews = Object.values(report.viewsByDevice).reduce((a, b) => a + b, 0);
  const devices = STEP_DEVICES.filter(
    (d) =>
      d !== "tablet" ||
      (totalViews > 0 && report.viewsByDevice.tablet / totalViews > 0.05),
  );
  const maxDrop = Math.max(
    ...devices.map((d) =>
      q.byDevice[d].saw ? q.byDevice[d].leftHere / q.byDevice[d].saw : 0,
    ),
    0.01,
  );
  const medianBucket =
    q.medianMs === null ? -1 : bucketOf(q.medianMs, STEP_TIME_EDGES_MS);
  const maxBucket = Math.max(...q.timeBuckets, 1);
  const prev = detail.previous?.question ?? null;

  return (
    <aside
      aria-labelledby="step-detail"
      className="border-ink bg-card flex flex-col gap-5 rounded-lg border p-4 max-md:border-0 max-md:bg-transparent max-md:p-0"
    >
      <div className="flex items-center gap-2.5">
        <Link
          href={closeHref}
          scroll={false}
          className="fc-focus -ml-1 grid size-11 place-items-center rounded-full md:hidden"
        >
          <ChevronLeft aria-hidden className="size-5" />
          <span className="sr-only">Back to every question</span>
        </Link>
        <TypeTile type={q.type as never} size={24} bordered={false} />
        <h2
          id="step-detail"
          className="min-w-0 flex-1 text-[16px] leading-snug font-bold"
        >
          {q.number} · {q.label || "Untitled question"}
        </h2>
        <Link
          href={closeHref}
          scroll={false}
          className="fc-focus border-ink grid size-9 shrink-0 place-items-center rounded-full border max-md:hidden"
        >
          <X aria-hidden className="size-4" />
          <span className="sr-only">Close the question detail</span>
        </Link>
      </div>

      <div className="grid grid-cols-3 gap-2.5">
        <DetailStat
          label="Drop-off"
          value={formatDropOff(q.dropOff)}
          hint={`${q.leftHere.toLocaleString()} of ${q.saw.toLocaleString()}`}
          alert
        />
        <DetailStat
          label="Median time"
          value={formatStepDuration(q.medianMs, undefined, true)}
          hint={`Slowest 10%: ${formatStepDuration(q.p90Ms, undefined, true)}`}
        />
        <DetailStat
          label="Skipped"
          value={q.required ? "—" : q.skipped.toLocaleString()}
          hint={q.required ? "Required question" : "Moved on without answering"}
        />
      </div>

      <section aria-labelledby="by-device" className="flex flex-col gap-2">
        <h3 id="by-device" className="text-[14px] font-bold">
          By device
        </h3>
        <ul className="flex flex-col">
          {devices.map((d) => {
            const Icon = DEVICE_ICON[d];
            const row = q.byDevice[d];
            const rate = row.saw ? row.leftHere / row.saw : null;
            return (
              <li
                key={d}
                className="grid grid-cols-[minmax(0,7rem)_5rem_minmax(0,1fr)_3.5rem] items-center gap-3 border-b py-2.5 text-[14px] last:border-b-0"
              >
                <span className="flex items-center gap-2">
                  <Icon aria-hidden className="size-4" />
                  {STEP_DEVICE_LABEL[d]}
                </span>
                <span className="text-muted-foreground tabular-nums">
                  {row.saw.toLocaleString()} saw
                </span>
                <span
                  aria-hidden
                  className="bg-accent h-2.5 overflow-hidden rounded-[3px]"
                >
                  <i
                    className="block h-full bg-[#C93A23]"
                    style={{ width: `${((rate ?? 0) / maxDrop) * 100}%` }}
                  />
                </span>
                <span className="text-right font-bold tabular-nums">
                  {formatDropOff(rate)}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      <section aria-labelledby="time-spent" className="flex flex-col gap-2">
        <h3 id="time-spent" className="text-[14px] font-bold">
          Time spent before answering or leaving
        </h3>
        {q.timeBuckets.some((n) => n > 0) ? (
          <figure className="flex flex-col gap-1">
            <div className="flex h-32 items-end gap-1.5" aria-hidden>
              {q.timeBuckets.map((n, i) => (
                <span
                  key={i}
                  className={cn(
                    "min-h-px flex-1 rounded-t-[3px]",
                    i === medianBucket ? "bg-[#C93A23]" : "bg-indigo",
                  )}
                  style={{ height: `${(n / maxBucket) * 100}%` }}
                />
              ))}
            </div>
            <div className="text-muted-foreground flex gap-1.5 text-[11px]" aria-hidden>
              {STEP_TIME_LABELS.map((label, i) => (
                <span key={label} className="flex-1 text-center">
                  {i % 2 === 0 || i === STEP_TIME_LABELS.length - 1 ? label : ""}
                </span>
              ))}
            </div>
            <figcaption className="sr-only">
              {q.timeBuckets.map((n, i) => `${STEP_TIME_LABELS[i]}: ${n}`).join(", ")}.
              The median is {formatStepDuration(q.medianMs, undefined, true)}.
            </figcaption>
          </figure>
        ) : (
          <p className="text-muted-foreground text-[13.5px]">No times yet.</p>
        )}
      </section>

      <DropOffLine days={detail.days} from={detail.from} to={detail.to} />

      {comparing && detail.previous && (
        <section
          aria-labelledby="last-version"
          className="bg-accent flex flex-col gap-1 rounded-md p-3 text-[13.5px]"
        >
          <h3 id="last-version" className="font-bold">
            {versionLabel(detail.previous.version, timeZone)}
          </h3>
          {prev && prev.saw > 0 ? (
            <p className="tabular-nums">
              {formatDropOff(prev.dropOff)} drop-off · {prev.saw.toLocaleString()} saw ·{" "}
              {formatStepDuration(prev.medianMs, undefined, true)} median
            </p>
          ) : (
            <p className="text-muted-foreground">Nobody saw it then in this period.</p>
          )}
        </section>
      )}

      <div className="flex flex-wrap gap-2.5">
        <Button asChild variant="outline" size="sm" className="max-md:h-12 max-md:w-full">
          <Link href={`/forms/${formId}?question=${encodeURIComponent(q.id)}`}>
            <Eye aria-hidden className="size-4" />
            Open in builder
          </Link>
        </Button>
        {detail.hasPrevious && (
          <Button asChild variant="outline" size="sm" className="max-md:hidden">
            <Link href={compareHref} scroll={false} aria-pressed={comparing}>
              <GitCompare aria-hidden className="size-4" />
              {comparing ? "Hide last version" : "Compare with last version"}
            </Link>
          </Button>
        )}
      </div>
      {device && (
        <p className="text-muted-foreground text-[12.5px]">
          Showing {STEP_DEVICE_LABEL[device].toLowerCase()} visits only, except By device.
        </p>
      )}
    </aside>
  );
}

function DetailStat({
  label,
  value,
  hint,
  alert = false,
}: {
  label: string;
  value: string;
  hint: string;
  alert?: boolean;
}) {
  return (
    <div className="border-ink flex flex-col gap-1 rounded-md border p-3">
      <span className="text-muted-foreground text-[12.5px]">{label}</span>
      <span
        className={cn(
          "font-heading text-[22px] leading-none font-bold tabular-nums",
          alert && "text-[#B42318]",
        )}
      >
        {value}
      </span>
      <span className="text-muted-foreground text-[12px]">{hint}</span>
    </div>
  );
}

/** Drop-off here per day; days with fewer than 10 views are a gap. */
function DropOffLine({
  days,
  from,
  to,
}: {
  days: { day: string; saw: number; leftHere: number }[];
  from: string;
  to: string;
}) {
  const start = Date.parse(`${from}T00:00:00Z`);
  const span = Math.max(
    1,
    Math.round((Date.parse(`${to}T00:00:00Z`) - start) / 86_400_000),
  );
  const points = days
    .filter((d) => d.saw >= 10)
    .map((d) => ({
      x: Math.round((Date.parse(`${d.day}T00:00:00Z`) - start) / 86_400_000),
      y: d.leftHere / d.saw,
    }));
  const top = Math.max(0.05, ...points.map((p) => p.y));
  const W = 400;
  const H = 110;
  const px = (x: number) => (x / span) * W;
  const py = (y: number) => H - (y / top) * (H - 8);
  // Break the line where a day is missing.
  const segments: { x: number; y: number }[][] = [];
  for (const p of points) {
    const last = segments[segments.length - 1];
    if (last && p.x - last[last.length - 1]!.x === 1) last.push(p);
    else segments.push([p]);
  }
  const label = (iso: string) =>
    new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "short",
      timeZone: "UTC",
    });
  return (
    <section aria-labelledby="per-day" className="flex flex-col gap-2">
      <h3 id="per-day" className="text-[14px] font-bold">
        Drop-off here per day
      </h3>
      {points.length === 0 ? (
        <p className="text-muted-foreground text-[13.5px]">
          Not enough visits a day yet (at least 10 a day).
        </p>
      ) : (
        <figure className="flex flex-col gap-1">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="h-28 w-full overflow-visible"
            role="img"
            aria-label={`Drop-off per day, highest ${formatDropOff(top)}`}
          >
            <line x1={0} x2={W} y1={H} y2={H} className="stroke-border" strokeWidth={1} />
            {segments.map((seg, i) =>
              seg.length === 1 ? (
                <circle
                  key={i}
                  cx={px(seg[0]!.x)}
                  cy={py(seg[0]!.y)}
                  r={2.5}
                  fill="#C93A23"
                />
              ) : (
                <polyline
                  key={i}
                  points={seg.map((p) => `${px(p.x)},${py(p.y)}`).join(" ")}
                  fill="none"
                  stroke="#C93A23"
                  strokeWidth={2}
                  strokeLinejoin="round"
                />
              ),
            )}
          </svg>
          <div className="text-muted-foreground flex justify-between text-[11px]">
            <span>{label(from)}</span>
            <span>{label(to)}</span>
          </div>
        </figure>
      )}
    </section>
  );
}
