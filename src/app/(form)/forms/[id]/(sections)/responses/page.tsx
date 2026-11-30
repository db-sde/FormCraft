import type { Metadata } from "next";
import { RefreshOnFocus } from "@/components/refresh-on-focus";
import Link from "next/link";
import {
  BarChart3,
  Calendar,
  Flag,
  Inbox,
  Lightbulb,
  Plus,
  Send,
  Table2,
  CircleDot,
  UserRound,
  Globe,
  Grid3x3,
} from "lucide-react";
import {
  getConversionInsights,
  getDropoff,
  getReach,
  type Reach,
  getLatestSchema,
  getResponseCounts,
  getResponseSummary,
  listResponses,
  responseActivity,
  RESPONSE_PERIODS,
  filtersFromParams,
  type AnswerFilter,
  type DropoffStep,
  type ResponseFilters,
  type ResponseView,
} from "@/domains/responses";
import { getFunnelSummaryForForm } from "@/domains/analytics";
import type { Insight } from "@/domains/analytics/insights";
import type { QuestionV1 } from "@/domains/forms/schema/v1";
import { DeleteResponseButton } from "@/components/responses/delete-response-button";
import { ActivityChip } from "@/components/responses/activity-chip";
import { FilterChip, type FilterGroup } from "@/components/responses/filter-chip";
import { ReviewChip } from "@/components/responses/review-chip";
import { createAdminClient } from "@/lib/supabase/admin";
import { CrossTabView } from "@/components/responses/crosstab-view";
import { FeedbackReportView } from "@/components/responses/feedback-report-view";
import { getFeedbackReport, readConfidential } from "@/domains/responses/feedback-report";
import { crossTabQuestions, getCrossTab } from "@/domains/responses/crosstab";
import { listSources } from "@/domains/responses/dashboard";
import { assignableMembers } from "@/domains/responses/records";
import {
  isReviewStatus,
  REVIEW_STATUS_LABEL,
  REVIEW_STATUSES,
} from "@/domains/responses/review";
import { SummaryView, responseColumnId } from "@/components/responses/summary-view";
import { AiInsightsPanel } from "@/components/responses/ai-insights-panel";
import { getFormSummary, insightTotals } from "@/domains/responses/ai-insights";
import { aiConfigured } from "@/domains/ai/config";
import { FormSectionHeader } from "@/components/forms/form-top-bar";
import { FormPageActions } from "@/components/forms/form-page-actions";
import { CopyLinkField } from "@/components/forms/copy-link-field";
import { ExportMenu } from "@/components/shared/export-menu";
import { SearchBox } from "@/components/shared/search-box";
import { StatCard } from "@/components/shared/stat-card";
import { EmptyState } from "@/components/shared/empty-state";
import { Pagination } from "@/components/shared/pagination";
import { Button } from "@/components/ui/button";
import { LocalTime } from "@/components/local-time";
import { loadFormForPage } from "../../load-form";
import { ABANDONED_AFTER_MINUTES } from "@/domains/responses/activity";
import { cn } from "cn";
import { hasPermission } from "@/domains/workspaces/permissions";
import { getWorkspacePlan, notOnPlanMessage } from "@/domains/billing/entitlements";

const PAGE_SIZE = 25;

const PERIODS = RESPONSE_PERIODS;

type Params = {
  page?: string;
  view?: string;
  tab?: string;
  period?: string;
  ending?: string;
  q?: string;
  a?: string;
  search?: string;
  status?: string;
  assignee?: string;
  source?: string;
  x?: string;
  y?: string;
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const { form } = await loadFormForPage(id);
  return { title: `${form.title} · Responses` };
}

/** Choice questions a response can be filtered by, with their answers. */
function answerChoices(
  question: QuestionV1,
): { label: string; value: string | boolean }[] {
  switch (question.type) {
    case "single_select":
    case "multi_select":
    case "dropdown":
      return question.settings.options.map((o) => ({
        label: o.label || "Untitled option",
        value: o.id,
      }));
    case "yes_no":
      return [
        { label: question.settings.yesLabel || "Yes", value: true },
        { label: question.settings.noLabel || "No", value: false },
      ];
    default:
      return [];
  }
}

/** Where abandoned respondents stopped, question by question. */
function DropoffCard({ steps, total }: { steps: DropoffStep[]; total: number }) {
  if (total === 0) return null;
  const max = Math.max(...steps.map((s) => s.stopped));
  return (
    <section className="border-ink bg-card rounded-lg border-[1.5px] p-[18px]">
      <h2 className="font-heading text-base font-bold">Where people drop off</h2>
      <p className="text-muted-foreground mb-4 text-sm">
        The last question {total} abandoned respondent{total === 1 ? "" : "s"} saw before
        leaving (inactive {ABANDONED_AFTER_MINUTES}+ minutes).
      </p>
      <ol className="flex flex-col gap-2.5">
        {steps.map((step, i) => (
          <li
            key={step.questionId}
            className="grid grid-cols-[1.5rem_1fr_auto] items-center gap-3 text-sm"
          >
            <span className="text-muted-foreground tabular-nums">{i + 1}</span>
            <div className="min-w-0">
              <p className="truncate">{step.label}</p>
              <div className="bg-muted mt-1 h-2.5 overflow-hidden rounded-[4px]">
                <div
                  className={cn(
                    "border-ink h-full",
                    step.stopped > 0 && "border-r-[1.5px]",
                    step.stopped === max ? "bg-[var(--chip-changes-dot)]" : "bg-primary",
                  )}
                  style={{ width: `${max ? (step.stopped / max) * 100 : 0}%` }}
                />
              </div>
            </div>
            <span className="text-muted-foreground w-24 text-right tabular-nums">
              {step.stopped} · {Math.round((step.stopped / total) * 100)}%
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** How far respondents got, question by question (QA EN-03): a funnel
 * from everyone who started down to everyone who finished. */
function ReachCard({ reach }: { reach: Reach }) {
  if (reach.starts === 0 || reach.steps.length === 0) return null;
  const pct = (n: number) => Math.round((n / reach.starts) * 100);
  const worst = Math.max(...reach.steps.map((s) => s.stopped));
  return (
    <section className="border-ink bg-card rounded-lg border-[1.5px] p-[18px]">
      <h2 className="font-heading text-base font-bold">Drop-off by question</h2>
      <p className="text-muted-foreground mb-4 text-sm">
        How far the {reach.starts.toLocaleString()}{" "}
        {reach.starts === 1 ? "person" : "people"} who started got
        {reach.beforeFirst > 0 &&
          ` (${reach.beforeFirst.toLocaleString()} left before the first question)`}
        . Everyone who stopped is counted, including anyone still answering.
      </p>
      <ol className="flex flex-col gap-2.5">
        {reach.steps.map((step, i) => (
          <li
            key={step.questionId}
            className="grid grid-cols-[1.5rem_1fr_auto] items-center gap-3 text-sm"
          >
            <span className="text-muted-foreground tabular-nums">{i + 1}</span>
            <div className="min-w-0">
              <p className="truncate">{step.label}</p>
              <div
                className="bg-muted mt-1 h-2.5 overflow-hidden rounded-[4px]"
                role="img"
                aria-label={`${pct(step.reached)}% reached this question`}
              >
                <div
                  className={cn(
                    "border-ink bg-primary h-full",
                    step.reached > 0 && "border-r-[1.5px]",
                  )}
                  style={{ width: `${pct(step.reached)}%` }}
                />
              </div>
            </div>
            <span className="text-muted-foreground w-36 text-right text-[13px] tabular-nums">
              {pct(step.reached)}% reached
              {step.stopped > 0 && (
                <span
                  className={cn(
                    "block",
                    step.stopped === worst &&
                      "font-semibold text-[var(--alert-error-fg)]",
                  )}
                >
                  {step.stopped.toLocaleString()} stopped here
                </span>
              )}
            </span>
          </li>
        ))}
        <li className="grid grid-cols-[1.5rem_1fr_auto] items-center gap-3 border-t pt-2.5 text-sm font-semibold">
          <span />
          <span>Finished</span>
          <span className="w-36 text-right tabular-nums">
            {pct(reach.completed)}% · {reach.completed.toLocaleString()}
          </span>
        </li>
      </ol>
    </section>
  );
}

const INSIGHT_TONE: Record<Insight["tone"], string> = {
  warning: "bg-[var(--chip-changes-dot)]",
  positive: "bg-[var(--chip-live-dot)]",
  neutral: "bg-[var(--chip-pending-dot)]",
};

/** Conversion insights (P3.8), worked out from counts. */
function InsightsCard({ insights }: { insights: Insight[] }) {
  return (
    <section className="border-ink bg-card rounded-lg border-[1.5px] p-[18px]">
      <h2 className="font-heading mb-3 flex items-center gap-2 text-base font-bold">
        <Lightbulb className="size-4" aria-hidden />
        Insights
      </h2>
      <ul className="flex flex-col gap-3">
        {insights.map((insight) => (
          <li key={insight.id} className="flex gap-3 text-sm">
            <span
              aria-hidden
              className={cn(
                "mt-1.5 size-2 shrink-0 rounded-full",
                INSIGHT_TONE[insight.tone],
              )}
            />
            <div>
              <p className="font-medium">{insight.title}</p>
              <p className="text-muted-foreground">{insight.detail}</p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function ProgressBar({ answered, total }: { answered: number; total: number }) {
  const percent = total === 0 ? 0 : Math.round((answered / total) * 100);
  return (
    <div className="flex items-center gap-2">
      <div className="bg-muted h-2 w-20 overflow-hidden rounded-full">
        <div
          className="bg-primary h-full rounded-full"
          style={{ width: `${percent}%` }}
        />
      </div>
      <span
        className="text-muted-foreground text-xs tabular-nums"
        title="Statements and the welcome screen aren't questions, so they aren't counted."
      >
        {answered} of {total} answered
      </span>
    </div>
  );
}

export default async function ResponsesPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Params>;
}) {
  const { id: formId } = await params;
  const sp = await searchParams;
  const {
    supabase,
    workspace,
    form,
    isLive,
    publishState,
    hasUnpublishedChanges,
    viewOnly,
  } = await loadFormForPage(formId);

  // Granular permissions (P3.15): row-level security hides the data;
  // say why instead of showing an empty list.
  if (!(await hasPermission(supabase, workspace.id, "view_responses"))) {
    return (
      <div className="flex flex-col gap-6">
        <FormSectionHeader
          formId={formId}
          title={form.title}
          active="responses"
          state={publishState}
          hasChanges={hasUnpublishedChanges}
        />
        <p className="text-muted-foreground text-sm">
          You don&apos;t have permission to see this form&apos;s responses. Ask a
          workspace admin if you need it.
        </p>
      </div>
    );
  }

  // Confidential feedback (F-30): a report instead of responses. The
  // database hides the individual rows; the report is computed here,
  // after the permission check above.
  const { data: conf } = await supabase
    .from("forms")
    .select("confidential")
    .eq("id", formId)
    .single();
  const confidential = readConfidential(conf?.confidential);
  if (confidential) {
    const report = await getFeedbackReport(createAdminClient(), formId, confidential);
    return (
      <div className="flex flex-col gap-6">
        <FormSectionHeader
          formId={formId}
          title={form.title}
          active="responses"
          state={publishState}
          hasChanges={hasUnpublishedChanges}
        />
        {report && <FeedbackReportView report={report} />}
      </div>
    );
  }

  // Plan (pricing doc): unfinished responses and the deeper analytics from
  // Starter, cross-tabs from Pro. Decided here, where the data is loaded.
  const { entitlements } = await getWorkspacePlan(supabase, workspace.id);
  const crossAllowed = entitlements.advanced_reports;
  const view: ResponseView =
    sp.view === "incomplete" && entitlements.partial_responses
      ? "incomplete"
      : "completed";
  const completed = view === "completed";
  const tab =
    completed && (sp.tab === "summary" || sp.tab === "crosstab") ? sp.tab : "table";
  const period: (typeof PERIODS)[number] =
    PERIODS.find((p) => p.id === sp.period) ?? PERIODS[PERIODS.length - 1];
  const page = Math.max(1, Number(sp.page) || 1);

  const latest = await getLatestSchema(supabase, formId);
  const endings = latest?.endings ?? [];
  const choiceQuestions = (latest?.questions ?? [])
    .map((q) => ({ question: q, choices: answerChoices(q) }))
    .filter((c) => c.choices.length > 0);

  // Only accept an ending / answer that exists on the form.
  const ending = completed ? endings.find((e) => e.id === sp.ending) : undefined;
  const answerQuestion = choiceQuestions.find((c) => c.question.id === sp.q);
  const answerChoice = answerQuestion?.choices.find((c) => String(c.value) === sp.a);
  const answer: AnswerFilter | undefined =
    answerQuestion && answerChoice
      ? { questionId: answerQuestion.question.id, value: answerChoice.value }
      : undefined;

  const fromUrl = filtersFromParams({
    period: period.id,
    search: sp.search,
    source: sp.source,
  });
  // Records view (F-03): only a known status, and only a teammate who can
  // be assigned (or "none").
  const members = await assignableMembers(supabase, workspace.id);
  // Only on a plan with response status and assignees (QA FC17-10).
  const workflow = entitlements.response_workflow;
  const reviewStatus = workflow && isReviewStatus(sp.status) ? sp.status : undefined;
  const assignee = !workflow
    ? undefined
    : sp.assignee === "none"
      ? "none"
      : members.find((m) => m.id === sp.assignee)?.id;
  const filters: ResponseFilters = {
    since: fromUrl.since,
    endingId: ending?.id,
    answer,
    search: fromUrl.search,
    source: fromUrl.source,
  };

  const [responses, counts, funnel, dropoff, summary, insights, ai, reach] =
    await Promise.all([
      tab === "table"
        ? listResponses(supabase, formId, {
            page,
            view,
            ...filters,
            reviewStatus,
            assigneeId: assignee,
          })
        : null,
      getResponseCounts(supabase, formId),
      getFunnelSummaryForForm(supabase, formId, filters.since),
      view === "incomplete" ? getDropoff(supabase, formId) : null,
      tab === "summary" ? getResponseSummary(supabase, formId, filters) : null,
      tab === "summary" && entitlements.advanced_analytics
        ? getConversionInsights(supabase, formId, filters.since)
        : null,
      tab === "summary"
        ? Promise.all([
            getFormSummary(supabase, formId),
            insightTotals(supabase, formId),
            supabase.from("forms").select("ai_lead_criteria").eq("id", formId).single(),
          ])
        : null,
      tab === "summary" && entitlements.advanced_analytics
        ? getReach(supabase, formId, filters.since)
        : null,
    ]);

  // Cross-tab (F-30): two choice or scale questions.
  const crossable = latest ? crossTabQuestions(latest) : [];
  const crossRow = crossable.find((q) => q.id === sp.x)?.id ?? crossable[0]?.id;
  const crossColumn =
    crossable.find((q) => q.id === sp.y)?.id ??
    crossable.find((q) => q.id !== crossRow)?.id;
  const [crossTab, sources] = await Promise.all([
    tab === "crosstab" && crossAllowed && latest && crossRow && crossColumn
      ? getCrossTab(supabase, formId, latest, crossRow, crossColumn, filters)
      : null,
    entitlements.advanced_analytics ? listSources(supabase, formId) : Promise.resolve([]),
  ]);

  const base = `/forms/${formId}/responses`;
  const current = {
    view: completed ? undefined : "incomplete",
    tab: tab === "table" ? undefined : tab,
    period: period.id === "all" ? undefined : period.id,
    ending: ending?.id,
    q: answer?.questionId,
    a: answer ? String(answer.value) : undefined,
    search: filters.search,
    status: reviewStatus,
    assignee,
    source: filters.source,
    x: tab === "crosstab" ? crossRow : undefined,
    y: tab === "crosstab" ? crossColumn : undefined,
  };
  const href = (
    patch: Partial<Record<keyof typeof current | "page", string | undefined>>,
  ) => {
    const merged = { ...current, ...patch };
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(merged)) if (v) qs.set(k, v);
    const s = qs.toString();
    return s ? `${base}?${s}` : base;
  };
  const filtered = !!(
    filters.since ||
    ending ||
    answer ||
    filters.search ||
    reviewStatus ||
    assignee ||
    filters.source
  );
  const memberName = new Map(members.map((m) => [m.id, m.name]));

  const answerGroups: FilterGroup[] = choiceQuestions.map(({ question, choices }) => ({
    label: question.label || "Untitled question",
    options: choices.map((c) => ({
      label: c.label,
      href: href({ q: question.id, a: String(c.value), page: undefined }),
      selected: answer?.questionId === question.id && answer.value === c.value,
    })),
  }));

  // The cross-tab tab loads neither the table nor the summary: fall back
  // to the form's counts, not 0 (QA FC15-62).
  const totalCount =
    responses?.totalCount ??
    summary?.total ??
    (sp.view === "incomplete" ? counts.partial : counts.completed);
  const hasAnyResponses = counts.completed + counts.partial > 0;

  return (
    <div className="flex flex-col gap-5">
      <RefreshOnFocus />
      <FormSectionHeader
        formId={formId}
        title={form.title}
        active="responses"
        state={publishState}
        hasChanges={hasUnpublishedChanges}
        actions={
          <FormPageActions
            formId={formId}
            isLive={isLive}
            archived={publishState === "archived"}
          />
        }
      />

      {!hasAnyResponses ? (
        publishState === "archived" ? (
          // Not "still a draft" with a Publish button (QA FC18-02).
          <EmptyState
            icon={Inbox}
            tint="var(--chip-draft-bg)"
            title="No responses"
            description="This form is archived, so its link no longer takes responses. Restore it from Archived forms to publish it again."
            actions={
              <Button asChild size="lg" variant="outline">
                <Link href="/dashboard?archived=1">Go to Archived forms</Link>
              </Button>
            }
          />
        ) : !isLive ? (
          <EmptyState
            icon={Inbox}
            tint="var(--chip-draft-bg)"
            title="No responses yet"
            description="This form is still a draft, so nobody can fill it in. Publish it to get a link you can share."
            actions={
              <Button asChild size="lg">
                <Link href={`/forms/${formId}`}>Open the builder to publish</Link>
              </Button>
            }
          />
        ) : (
          <EmptyState
            icon={Send}
            tint="var(--chip-live-bg)"
            title="You're live. Now share it."
            description="Responses show up here as soon as someone finishes the form, and partial ones too."
            actions={
              <div className="flex w-full max-w-[436px] flex-col items-center gap-3">
                <CopyLinkField slug={form.slug} />
                <Link
                  href={`/forms/${formId}/share`}
                  className="text-[13.5px] font-semibold underline underline-offset-2"
                >
                  More ways to share (QR, embed)
                </Link>
              </div>
            }
          />
        )
      ) : (
        <>
          <div className="flex flex-wrap items-end justify-between gap-5">
            <div>
              <div className="font-heading text-[26px] leading-none font-bold">
                {completed
                  ? `${totalCount.toLocaleString()} response${totalCount === 1 ? "" : "s"}`
                  : `${totalCount.toLocaleString()} unfinished session${totalCount === 1 ? "" : "s"}`}
              </div>
              <div className="text-muted-foreground mt-1.5 text-sm">
                {completed ? (
                  counts.partial > 0 ? (
                    <>
                      Everyone who reached an ending. Plus{" "}
                      {counts.partial.toLocaleString()} unfinished session
                      {counts.partial === 1 ? "" : "s"}, not shown below.{" "}
                      {!entitlements.partial_responses ? (
                        notOnPlanMessage("partial_responses")
                      ) : (
                        <Link
                          href={href({
                            view: "incomplete",
                            tab: undefined,
                            ending: undefined,
                            page: undefined,
                          })}
                          className="text-foreground decoration-primary font-semibold underline decoration-2 underline-offset-2"
                        >
                          Show partial responses
                        </Link>
                      )}
                    </>
                  ) : (
                    "Everyone who reached an ending."
                  )
                ) : (
                  <>
                    People who answered something but didn&apos;t submit.{" "}
                    <Link
                      href={href({ view: undefined, page: undefined })}
                      className="text-foreground decoration-primary font-semibold underline decoration-2 underline-offset-2"
                    >
                      Show completed responses
                    </Link>
                  </>
                )}
              </div>
            </div>
            {tab === "table" && totalCount > 0 && (
              <ExportMenu
                href={`/api/forms/${formId}/export.csv${href({ tab: undefined, page: undefined }).slice(base.length)}`}
              />
            )}
          </div>

          {completed && (
            <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              <StatCard
                label="Views"
                value={funnel.views.toLocaleString()}
                hint="Times the form was opened"
              />
              <StatCard
                label="Starts"
                value={funnel.starts.toLocaleString()}
                hint={
                  // What a start is made of, so the numbers add up (QA FC15-59).
                  // (All-time counts, so only without a date filter.)
                  (period.id === "all"
                    ? startsBreakdown(funnel.starts, funnel.completions, counts.partial)
                    : null) ??
                  (funnel.views > 0
                    ? // Older data can hold more starts than views (QA FC15-59).
                      `${Math.min(100, Math.round((funnel.starts / funnel.views) * 100))}% of views`
                    : "Began answering")
                }
              />
              <StatCard
                label="Completions"
                value={funnel.completions.toLocaleString()}
                hint="Reached an ending"
              />
              <StatCard
                label="Completion rate"
                value={
                  funnel.completionRate === null
                    ? "—"
                    : `${Math.round(funnel.completionRate)}%`
                }
                hint={`${funnel.completions.toLocaleString()} of ${funnel.starts.toLocaleString()} starts`}
                className="shadow-card"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5">
            {completed && (
              <div
                role="tablist"
                aria-label="Show as"
                className="border-ink bg-card flex gap-0.5 rounded-[8px] border-[1.5px] p-[3px] text-[13.5px] font-semibold"
              >
                {(
                  [
                    ["table", "Table", Table2],
                    ["summary", "Summary", BarChart3],
                    ["crosstab", "Cross-tab", Grid3x3],
                  ] as const
                ).map(([id, label, Icon]) => (
                  <Link
                    key={id}
                    role="tab"
                    aria-selected={tab === id}
                    href={href({
                      tab: id === "table" ? undefined : id,
                      page: undefined,
                      x: undefined,
                      y: undefined,
                    })}
                    scroll={false}
                    className={cn(
                      "fc-focus flex items-center gap-1.5 rounded-[5px] px-3 py-[5px]",
                      tab === id
                        ? "bg-secondary text-secondary-foreground"
                        : "text-muted-foreground hover:bg-hover-wash hover:text-foreground",
                    )}
                  >
                    <Icon className="size-3.5" />
                    {label}
                  </Link>
                ))}
              </div>
            )}
            <SearchBox
              baseHref={href({ search: undefined, page: undefined })}
              param="search"
              initial={filters.search ?? ""}
              placeholder="Search answers…"
              label="Search responses"
              className="w-full sm:w-56"
            />
            <FilterChip
              icon={<Globe />}
              label={
                filters.source === "direct"
                  ? "Direct"
                  : filters.source === "referral"
                    ? "Other sites"
                    : (filters.source ?? "Source")
              }
              active={!!filters.source}
              clearHref={href({ source: undefined, page: undefined })}
              clearLabel="Clear the source filter"
              options={[
                ...sources.map((s) => ({
                  label: s,
                  href: href({ source: s, page: undefined }),
                  selected: filters.source === s,
                })),
                {
                  label: "Direct",
                  href: href({ source: "direct", page: undefined }),
                  selected: filters.source === "direct",
                },
                {
                  label: "Other sites",
                  href: href({ source: "referral", page: undefined }),
                  selected: filters.source === "referral",
                },
              ]}
            />
            <FilterChip
              icon={<Calendar />}
              label={period.label}
              active={period.id !== "all"}
              clearHref={href({ period: undefined, page: undefined })}
              clearLabel="Clear the date filter"
              options={PERIODS.map((p) => ({
                label: p.label,
                href: href({
                  period: p.id === "all" ? undefined : p.id,
                  page: undefined,
                }),
                selected: p.id === period.id,
              }))}
            />
            {completed && endings.length > 1 && (
              <FilterChip
                icon={<Flag />}
                label={ending ? ending.title || "Untitled ending" : "Ending"}
                active={!!ending}
                clearHref={href({ ending: undefined, page: undefined })}
                clearLabel="Clear the ending filter"
                options={endings.map((e) => ({
                  label: e.title || "Untitled ending",
                  href: href({ ending: e.id, page: undefined }),
                  selected: e.id === ending?.id,
                }))}
              />
            )}
            {answerGroups.length > 0 && (
              <FilterChip
                icon={<Plus />}
                label={
                  answer && answerQuestion && answerChoice
                    ? `${answerQuestion.question.label || "Untitled question"}: ${answerChoice.label}`
                    : "Filter by answer"
                }
                active={!!answer}
                clearHref={href({ q: undefined, a: undefined, page: undefined })}
                clearLabel="Clear the answer filter"
                groups={answerGroups}
              />
            )}
            {/* Status and assignee are Pro, like the detail pane (QA FC17-10). */}
            {tab === "table" && entitlements.response_workflow && (
              <>
                <FilterChip
                  icon={<CircleDot />}
                  label={reviewStatus ? REVIEW_STATUS_LABEL[reviewStatus] : "Status"}
                  active={!!reviewStatus}
                  clearHref={href({ status: undefined, page: undefined })}
                  clearLabel="Clear the status filter"
                  options={REVIEW_STATUSES.map((s) => ({
                    label: REVIEW_STATUS_LABEL[s],
                    href: href({ status: s, page: undefined }),
                    selected: s === reviewStatus,
                  }))}
                />
                <FilterChip
                  icon={<UserRound />}
                  label={
                    assignee === "none"
                      ? "Unassigned"
                      : assignee
                        ? (memberName.get(assignee) ?? "Assignee")
                        : "Assignee"
                  }
                  active={!!assignee}
                  clearHref={href({ assignee: undefined, page: undefined })}
                  clearLabel="Clear the assignee filter"
                  options={[
                    {
                      label: "Unassigned",
                      href: href({ assignee: "none", page: undefined }),
                      selected: assignee === "none",
                    },
                    ...members.map((m) => ({
                      label: m.name,
                      href: href({ assignee: m.id, page: undefined }),
                      selected: m.id === assignee,
                    })),
                  ]}
                />
              </>
            )}
          </div>

          {!completed && dropoff && <DropoffCard {...dropoff} />}

          {insights && <InsightsCard insights={insights} />}

          {reach && <ReachCard reach={reach} />}

          {ai && (
            <AiInsightsPanel
              formId={formId}
              enabled={aiConfigured()}
              canRun={!viewOnly}
              summary={ai[0]}
              totals={ai[1]}
              leadCriteria={ai[2].data?.ai_lead_criteria ?? ""}
            />
          )}

          {tab === "crosstab" && !crossAllowed && (
            <p className="text-muted-foreground text-sm">
              {notOnPlanMessage("advanced_reports")}
            </p>
          )}
          {tab === "crosstab" && crossAllowed && (
            <CrossTabView
              action={base}
              hidden={Object.fromEntries(
                Object.entries({
                  ...current,
                  x: undefined,
                  y: undefined,
                  page: undefined,
                }).filter((e): e is [string, string] => typeof e[1] === "string"),
              )}
              questions={crossable.map((q) => ({
                id: q.id,
                label: q.label.trim() || "Untitled",
              }))}
              rowId={crossRow}
              columnId={crossColumn}
              table={crossTab}
              csvHref={`/api/forms/${formId}/crosstab.csv${href({ tab: undefined, page: undefined }).slice(base.length)}`}
            />
          )}

          {summary && !entitlements.advanced_analytics && (
            // Said up front, so it isn't taken for missing (QA FC15-64).
            <p className="text-muted-foreground text-sm">
              {notOnPlanMessage("advanced_analytics")}
            </p>
          )}
          {summary && (
            <SummaryView
              summary={summary}
              tableHref={href({ tab: undefined, page: undefined })}
            />
          )}

          {responses &&
            (responses.items.length === 0 ? (
              <EmptyState
                icon={Inbox}
                title={
                  filters.search
                    ? `No responses mention “${filters.search}”`
                    : filtered
                      ? "No responses match these filters"
                      : completed
                        ? "No completed responses yet"
                        : "No unfinished sessions"
                }
                description={
                  filtered
                    ? "Try a wider date range or clear a filter."
                    : completed
                      ? "Responses show up here as soon as someone finishes the form."
                      : "Everyone who started this form either finished it or hasn't answered anything yet."
                }
                actions={
                  filtered ? (
                    <Button asChild variant="outline">
                      <Link
                        href={href({
                          period: undefined,
                          ending: undefined,
                          q: undefined,
                          a: undefined,
                          search: undefined,
                          page: undefined,
                        })}
                      >
                        Clear filters
                      </Link>
                    </Button>
                  ) : null
                }
              />
            ) : (
              <>
                {/* Phone: one card per response. */}
                <ul className="flex flex-col gap-2.5 md:hidden">
                  {responses.items.map((item) => {
                    const first = responses.previewColumns[0];
                    return (
                      <li
                        key={item.id}
                        className="border-ink bg-card relative flex flex-col gap-1.5 rounded-lg border-[1.5px] p-3.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <Link
                            href={`${base}/${item.id}`}
                            className="min-w-0 truncate font-semibold after:absolute after:inset-0"
                          >
                            {(first && item.preview[first.questionId]) || "Anonymous"}
                          </Link>
                          {completed ? (
                            <ReviewChip status={item.reviewStatus} />
                          ) : (
                            <ActivityChip
                              activity={responseActivity({
                                status: item.status,
                                lastActiveAt: item.lastActiveAt,
                              })}
                            />
                          )}
                        </div>
                        <span className="text-muted-foreground text-[13px]">
                          <LocalTime
                            variant="day"
                            iso={
                              completed
                                ? (item.completedAt ?? item.lastActiveAt)
                                : item.lastActiveAt
                            }
                          />
                          {completed
                            ? item.endingTitle && ` · ${item.endingTitle}`
                            : ` · ${item.progress.answered} of ${item.progress.total} answered${
                                item.lastQuestionLabel
                                  ? ` · stopped at ${item.lastQuestionLabel}`
                                  : ""
                              }`}
                        </span>
                      </li>
                    );
                  })}
                </ul>

                <div className="border-ink bg-card relative hidden overflow-x-auto rounded-lg border-[1.5px] md:block">
                  {/* One column per question: wide forms scroll sideways. (No
                      pinned column: a sticky cell would trap the link that
                      makes the whole row clickable.) */}
                  <table className="w-max min-w-full table-fixed border-collapse text-sm">
                    <thead>
                      <tr className="bg-background border-ink text-muted-foreground border-b-[1.5px] text-left text-[11.5px] font-bold tracking-[0.08em] uppercase">
                        <th scope="col" className="w-[170px] px-4 py-2.5 font-bold">
                          {completed ? "Submitted" : "Last active"}
                        </th>
                        {responses.previewColumns.map((col) => (
                          <th
                            key={col.questionId}
                            id={responseColumnId(col.questionId)}
                            scope="col"
                            title={col.label}
                            className="w-[200px] truncate px-4 py-2.5 font-bold target:bg-[var(--qt-text-bg)]"
                          >
                            {col.label}
                          </th>
                        ))}
                        {completed ? (
                          <>
                            <th scope="col" className="w-[160px] px-4 py-2.5 font-bold">
                              Ending
                            </th>
                            {responses.resultColumns.map((name) => (
                              <th
                                key={name}
                                scope="col"
                                title={name}
                                className="w-[120px] truncate px-4 py-2.5 font-bold"
                              >
                                {name}
                              </th>
                            ))}
                          </>
                        ) : (
                          <>
                            <th scope="col" className="w-[130px] px-4 py-2.5 font-bold">
                              Progress
                            </th>
                            <th scope="col" className="w-[180px] px-4 py-2.5 font-bold">
                              Stopped at
                            </th>
                            <th scope="col" className="w-[130px] px-4 py-2.5 font-bold">
                              Status
                            </th>
                          </>
                        )}
                        <th scope="col" className="w-[130px] px-4 py-2.5 font-bold">
                          Review
                        </th>
                        <th scope="col" className="w-[150px] px-4 py-2.5 font-bold">
                          Assignee
                        </th>
                        <th scope="col" className="w-[60px] px-2">
                          <span className="sr-only">Actions</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {responses.items.map((item) => (
                        <tr
                          key={item.id}
                          className="group border-border hover:bg-accent relative h-[50px] border-b last:border-b-0"
                        >
                          <td className="px-4 whitespace-nowrap">
                            {/* ::after stretches this link over the whole row;
                                the delete button sits above it (z-10). */}
                            <Link
                              href={`${base}/${item.id}`}
                              className="after:absolute after:inset-0 after:content-[''] focus-visible:outline-none focus-visible:after:shadow-[inset_0_0_0_2px_var(--ring)]"
                            >
                              <LocalTime
                                variant="day"
                                iso={
                                  completed
                                    ? (item.completedAt ?? item.lastActiveAt)
                                    : item.lastActiveAt
                                }
                              />
                            </Link>
                          </td>
                          {responses.previewColumns.map((col) => (
                            <td
                              key={col.questionId}
                              className="px-4"
                              title={item.preview[col.questionId] || undefined}
                            >
                              {/* A width on the content, not just the cell: the
                                  table sizes to its content, so one long word
                                  would otherwise widen the column (QA FC4-21). */}
                              <div
                                className={cn(
                                  "max-w-[168px]",
                                  // An address keeps its lines (QA FC11-02).
                                  item.preview[col.questionId]?.includes("\n")
                                    ? "line-clamp-3 leading-snug whitespace-pre-line"
                                    : "truncate",
                                )}
                              >
                                {item.previewLinks[col.questionId] ? (
                                  // Above the row's own link (z-10), like the
                                  // delete button: opens the file itself.
                                  <a
                                    href={item.previewLinks[col.questionId]}
                                    target="_blank"
                                    rel="noopener"
                                    className="relative z-10 underline underline-offset-2"
                                  >
                                    {item.preview[col.questionId] === "Signed"
                                      ? "View signature"
                                      : item.preview[col.questionId]}
                                  </a>
                                ) : item.previewTimes[col.questionId] ? (
                                  <>
                                    {item.preview[col.questionId]} ·{" "}
                                    <LocalTime iso={item.previewTimes[col.questionId]} />
                                  </>
                                ) : (
                                  item.preview[col.questionId] || (
                                    <span className="text-subtle-foreground">—</span>
                                  )
                                )}
                              </div>
                            </td>
                          ))}
                          {completed ? (
                            <>
                              <td className="px-4" title={item.endingTitle ?? undefined}>
                                <div className="max-w-[128px] truncate">
                                  {item.endingTitle ?? (
                                    <span className="text-subtle-foreground">—</span>
                                  )}
                                </div>
                              </td>
                              {responses.resultColumns.map((name) => (
                                <td key={name} className="px-4 tabular-nums">
                                  <div className="max-w-[88px] truncate">
                                    {item.results[name] || (
                                      <span className="text-subtle-foreground">—</span>
                                    )}
                                  </div>
                                </td>
                              ))}
                            </>
                          ) : (
                            <>
                              <td className="px-4">
                                <ProgressBar {...item.progress} />
                              </td>
                              <td className="text-muted-foreground px-4">
                                <div className="max-w-[148px] truncate">
                                  {item.lastQuestionLabel ?? "—"}
                                </div>
                              </td>
                              <td className="px-4">
                                <ActivityChip
                                  activity={responseActivity({
                                    status: item.status,
                                    lastActiveAt: item.lastActiveAt,
                                  })}
                                />
                              </td>
                            </>
                          )}
                          <td className="px-4 whitespace-nowrap">
                            <ReviewChip status={item.reviewStatus} />
                          </td>
                          <td className="text-muted-foreground truncate px-4">
                            {item.assigneeId
                              ? (memberName.get(item.assigneeId) ?? "Former teammate")
                              : "—"}
                          </td>
                          <td className="relative z-10 px-2 text-right">
                            <span className="opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100">
                              {!viewOnly && (
                                <DeleteResponseButton
                                  formId={formId}
                                  responseId={item.id}
                                />
                              )}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Pagination
                  page={responses.page}
                  pageCount={responses.pageCount}
                  hrefFor={(p) => href({ page: p > 1 ? String(p) : undefined })}
                  summary={`Showing ${((responses.page - 1) * PAGE_SIZE + 1).toLocaleString()}–${Math.min(
                    responses.page * PAGE_SIZE,
                    responses.totalCount,
                  ).toLocaleString()} of ${responses.totalCount.toLocaleString()}`}
                />
              </>
            ))}
        </>
      )}
    </div>
  );
}

/** "5 finished · 1 unfinished · 1 left before answering": how the starts
 * split, when some never answered anything (QA FC15-59). */
function startsBreakdown(starts: number, completions: number, unfinished: number) {
  const silent = starts - completions - unfinished;
  if (silent <= 0) return null;
  return `${completions.toLocaleString()} finished · ${unfinished.toLocaleString()} unfinished · ${silent.toLocaleString()} left before answering`;
}
