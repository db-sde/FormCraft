import { ChatTag } from "@/components/responses/chat-transcript";
import { TabLink, TabList } from "@/components/shared/tab-link";
import { getViewer } from "@/lib/time/viewer-server";
import { countOf } from "@/lib/format/count";
import { readableTitle } from "@/domains/logic/recall-pattern";
import { shortDate } from "@/domains/surveys/schedule-rules";
import { companyFilterChoices } from "@/domains/enrichment/list";
import { CompanyCell } from "@/components/enrichment/company-cell";
import {
  APPROVAL_STATUSES,
  STATUS_LABEL as APPROVAL_LABEL,
  type ApprovalStatus,
} from "@/domains/approvals/flow";
import { ApprovalChip } from "@/components/approvals/approval-chip";
import type { Metadata } from "next";
import { canAdmin } from "@/domains/workspaces/team";
import { RefreshOnFocus } from "@/components/refresh-on-focus";
import Link from "next/link";
import {
  BarChart3,
  Calendar,
  Clock,
  Flag,
  Inbox,
  Lightbulb,
  Plus,
  Send,
  Table2,
  CircleDot,
  ListChecks,
  UserRound,
  Globe,
  Repeat,
  Grid3x3,
  ListOrdered,
  ShieldBan,
  ShieldCheck,
  Share2,
  Sparkles,
  Building2,
  Factory,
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
  isInboxFilter,
  type AnswerFilter,
  type DropoffStep,
  type ResponseFilters,
  type ResponseView,
} from "@/domains/responses";
import { getFunnelSummaryForForm } from "@/domains/analytics";
import type { Insight } from "@/domains/analytics/insights";
import type { QuestionV1 } from "@/domains/forms/schema/v1";
import { ResponsesTable, type TableRow } from "@/components/responses/responses-table";
import {
  DecryptedExportButton,
  EncryptedCell,
  VaultBar,
  VaultEnvelopes,
} from "@/components/encryption/encrypted-answers";
import { encryptedOnPage } from "@/domains/encryption/page";
import { NON_ANSWERABLE_TYPES as NON_ANSWERABLE } from "@/domains/forms/schema/question-types";
import { ColumnsMenu, type TableColumn } from "@/components/responses/table-columns";
import type { ResponseListPage } from "@/domains/responses";
import { getNotificationsEnabled } from "@/domains/notifications";
import { questionTypeLabel } from "@/components/builder/question-meta";
import { LockedCard, LockedPreview } from "@/components/shared/locked-preview";
import { ActivityChip } from "@/components/responses/activity-chip";
import {
  InboxTip,
  PhoneInboxList,
  type InboxRow,
} from "@/components/responses/phone-inbox";
import { FilterChip, type FilterGroup } from "@/components/responses/filter-chip";
import { ReviewChip } from "@/components/responses/review-chip";
import { TestChip, TestSwitch } from "@/components/responses/test-switch";
import { outcomePointColumns, takenText } from "@/domains/quiz/outputs";
import { outcomeFilterChoices } from "@/domains/quiz/outcomes";
import { outcomeScoringStatus } from "@/domains/quiz/outcome-results";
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
import { SummaryView } from "@/components/responses/summary-view";
import { AiInsightsPanel } from "@/components/responses/ai-insights-panel";
import { getFormSummary, insightTotals } from "@/domains/responses/ai-insights";
import { aiConfigured } from "@/domains/ai/config";
import { FormSectionHeader } from "@/components/forms/form-top-bar";
import { FormPageActions } from "@/components/forms/form-page-actions";
import { CopyLinkField } from "@/components/forms/copy-link-field";
import { ExportMenu } from "@/components/shared/export-menu";
import { SearchBox } from "@/components/shared/search-box";
import { StatCard } from "@/components/shared/stat-card";
import { blockedByCountry } from "@/domains/geo/log";
import { StepsView } from "@/components/responses/steps-view";
import { currentAppHost } from "@/lib/white-label/current-app-host";
import { STEP_RANGES, loadStepsData } from "./steps-data";
import { EmptyState } from "@/components/shared/empty-state";
import { Pagination } from "@/components/shared/pagination";
import { Button } from "@/components/ui/button";
import { LocalTime } from "@/components/local-time";
import { loadFormForPage } from "../../load-form";
import { ABANDONED_AFTER_MINUTES } from "@/domains/responses/activity";
import { cn } from "cn";
import { TapWord } from "@/components/shared/tap-word";
import { hasPermission } from "@/domains/workspaces/permissions";
import { getWorkspacePlan } from "@/domains/billing/entitlements";
import { listBlockedRepeats } from "@/domains/responses/repeats";
import { readDuplicateBlocking } from "@/domains/forms/duplicate-blocking";
import { BlockedRepeatsList } from "@/components/responses/blocked-repeats-list";

const PAGE_SIZE = 25;

const PERIODS = RESPONSE_PERIODS;

type Params = {
  page?: string;
  view?: string;
  tab?: string;
  period?: string;
  ending?: string;
  /** Outcome quizzes (P3 spec 56): a key, or "none". */
  outcome?: string;
  q?: string;
  a?: string;
  search?: string;
  status?: string;
  assignee?: string;
  /** Approvals (P3 spec 26): an approval status. */
  approval?: string;
  source?: string;
  /** A recurring survey's wave (P3 spec 42). */
  wave?: string;
  /** Lead enrichment (P3 spec 59): a company size band or industry. */
  size?: string;
  industry?: string;
  x?: string;
  y?: string;
  /** The phone inbox's chips (P1-7): "new" or "starred". */
  show?: string;
  /** "1": blocked repeat attempts instead of responses (P1 spec 8). */
  blocked?: string;
  /** "test" or "all": test responses (P3 spec 55); live by default. */
  kind?: string;
  /** Question by question (Formflow features, stage 1). */
  range?: string;
  device?: string;
  version?: string;
  step?: string;
  compare?: string;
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
    <section className="border-ink bg-card rounded-lg border p-[18px]">
      <h2 className="font-heading text-base font-bold">Where people drop off</h2>
      <p className="text-muted-foreground mb-4 text-sm">
        The last question {total} abandoned respondent{total === 1 ? "" : "s"} saw before
        leaving (inactive {ABANDONED_AFTER_MINUTES}+ minutes).
      </p>
      <ol className="flex flex-col gap-2.5">
        {steps.map((step) => (
          <li
            key={step.questionId}
            className="grid grid-cols-[1.5rem_1fr_auto] items-center gap-3 text-sm"
          >
            <span className="text-muted-foreground tabular-nums">
              {step.number ?? ""}
            </span>
            <div className="min-w-0">
              <p className="truncate">{step.label}</p>
              <div className="bg-muted mt-1 h-2.5 overflow-hidden rounded-[4px]">
                <div
                  className={cn(
                    "border-ink h-full",
                    step.stopped > 0 && "border-r",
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
    <section className="border-ink bg-card rounded-lg border p-[18px]">
      <h2 className="font-heading text-base font-bold">Drop-off by question</h2>
      <p className="text-muted-foreground mb-4 text-sm">
        How far the {reach.starts.toLocaleString()}{" "}
        {reach.starts === 1 ? "person" : "people"} who started got
        {reach.beforeFirst > 0 &&
          ` (${reach.beforeFirst.toLocaleString()} left before the first question)`}
        . Everyone who stopped is counted, including anyone still answering.
      </p>
      <ol className="flex flex-col gap-2.5">
        {reach.steps.map((step) => (
          <li
            key={step.questionId}
            className="grid grid-cols-[1.5rem_1fr_auto] items-center gap-3 text-sm"
          >
            <span className="text-muted-foreground tabular-nums">
              {step.number ?? ""}
            </span>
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
                    step.reached > 0 && "border-r",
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
type PlacesLine = {
  key: string;
  label: string;
  question: string;
  max: number;
  taken: number;
  held: number;
};

/** Places taken per limited option, in the form's order. */
function placesSummary(
  questions: readonly QuestionV1[],
  rows: {
    question_id: string;
    option_id: string;
    max_count: number;
    taken: number;
    held: number;
  }[],
): PlacesLine[] {
  const lines: PlacesLine[] = [];
  for (const q of questions) {
    if (q.type !== "single_select" && q.type !== "multi_select" && q.type !== "dropdown")
      continue;
    for (const o of q.settings.options) {
      const row = rows.find((r) => r.question_id === q.id && r.option_id === o.id);
      if (!row) continue;
      lines.push({
        key: `${q.id}:${o.id}`,
        label: o.label || "Untitled option",
        question: readableTitle(q.label, questions, "Untitled question"),
        max: row.max_count,
        taken: row.taken,
        held: row.held,
      });
    }
  }
  return lines;
}

/** "Places" (P2 spec 12): how full each limited option is. */
function PlacesCard({ places }: { places: PlacesLine[] }) {
  const questions = [...new Set(places.map((p) => p.question))];
  return (
    <section
      className="border-ink bg-card rounded-lg border p-[18px]"
      data-testid="places-card"
    >
      <h2 className="font-heading text-base font-bold">Places</h2>
      <p className="text-muted-foreground mb-4 text-sm">
        Places taken on options with a limit
        {questions.length === 1 ? `, for “${questions[0]}”` : ""}.
      </p>
      <ul className="grid gap-x-6 gap-y-3 sm:grid-cols-2">
        {places.map((p) => {
          const full = p.taken + p.held >= p.max;
          const over = p.taken - p.max;
          return (
            <li key={p.key} className="text-sm">
              <div className="flex items-baseline gap-2">
                <span className="min-w-0 flex-1 truncate font-semibold">{p.label}</span>
                <span className="text-muted-foreground tabular-nums">
                  {p.taken.toLocaleString()} of {p.max.toLocaleString()}
                </span>
                {full && (
                  <span className="rounded-full bg-[#fde8e4] px-2 py-0.5 text-[11.5px] font-semibold text-[#b42318]">
                    {over > 0 ? `Over by ${over}` : "Full"}
                  </span>
                )}
              </div>
              <div
                className="bg-muted mt-1 h-2 overflow-hidden rounded-[4px]"
                role="img"
                aria-label={`${p.taken} of ${p.max} places taken`}
              >
                <div
                  className={cn("h-full", full ? "bg-[#b42318]" : "bg-primary")}
                  style={{ width: `${Math.min(100, (p.taken / p.max) * 100)}%` }}
                />
              </div>
              {p.held > 0 && (
                <p className="text-muted-foreground mt-1 text-[12.5px]">
                  {p.held} waiting for payment
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function InsightsCard({ insights }: { insights: Insight[] }) {
  return (
    <section className="border-ink bg-card rounded-lg border p-[18px]">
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
    staffPaused,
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
  // Recovery emails (P3 spec 62): a way to the Recovery page once they're
  // on, with how many left an email without finishing.
  const [{ data: recoveryOn }, { count: recoveryWaiting }] = await Promise.all([
    supabase
      .from("recovery_settings")
      .select("enabled")
      .eq("form_id", formId)
      .maybeSingle(),
    supabase
      .from("recovery_contacts")
      .select("id", { count: "exact", head: true })
      .eq("form_id", formId)
      .in("status", ["open", "emailed"]),
  ]);
  const showRecovery = !!recoveryOn?.enabled || (recoveryWaiting ?? 0) > 0;
  const view: ResponseView =
    sp.view === "incomplete" && entitlements.partial_responses
      ? "incomplete"
      : "completed";
  const completed = view === "completed";
  const tab =
    completed && (sp.tab === "summary" || sp.tab === "crosstab" || sp.tab === "steps")
      ? sp.tab
      : "table";
  const period: (typeof PERIODS)[number] =
    PERIODS.find((p) => p.id === sp.period) ?? PERIODS[PERIODS.length - 1];
  const page = Math.max(1, Number(sp.page) || 1);

  const latest = await getLatestSchema(supabase, formId);
  // Limits per option (P2 spec 12): places taken, members only (RLS).
  const { data: limitRows } = await supabase
    .from("option_limits")
    .select("question_id, option_id, max_count, taken, held")
    .eq("form_id", formId);
  const places = placesSummary(latest?.questions ?? [], limitRows ?? []);
  const endings = latest?.endings ?? [];
  const choiceQuestions = (latest?.questions ?? [])
    .map((q) => ({ question: q, choices: answerChoices(q) }))
    .filter((c) => c.choices.length > 0);

  // Only accept an ending / answer that exists on the form.
  const ending = completed ? endings.find((e) => e.id === sp.ending) : undefined;
  // Outcome quizzes (P3 spec 56): the outcomes to filter by.
  const outcomeChoices = outcomeFilterChoices(latest);
  const outcomeFilter = completed
    ? outcomeChoices.find((o) => o.key === sp.outcome)
    : undefined;
  const answerQuestion = choiceQuestions.find((c) => c.question.id === sp.q);
  const answerChoice = answerQuestion?.choices.find((c) => String(c.value) === sp.a);
  const answer: AnswerFilter | undefined =
    answerQuestion && answerChoice
      ? { questionId: answerQuestion.question.id, value: answerChoice.value }
      : undefined;

  // Recurring surveys (P3 spec 42): the form's waves, to filter by.
  const waves = await formWaves(supabase, formId);
  const fromUrl = filtersFromParams({
    period: period.id,
    search: sp.search,
    source: sp.source,
    kind: sp.kind,
    wave: sp.wave,
  });
  const kind = fromUrl.kind ?? "live";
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
  // Approvals (P3 spec 26): the column and its filter, once the form has
  // a flow.
  const { data: approvalFlowRow } = await supabase
    .from("approval_flows")
    .select("id")
    .eq("form_id", formId)
    .maybeSingle();
  const approvals = !!approvalFlowRow;
  const approvalStatus =
    approvals &&
    typeof sp.approval === "string" &&
    (APPROVAL_STATUSES as readonly string[]).includes(sp.approval) &&
    sp.approval !== "none"
      ? (sp.approval as ApprovalStatus)
      : undefined;
  // The phone inbox's New and Starred chips (P1-7), on the people list.
  const inbox =
    completed && tab === "table" && isInboxFilter(sp.show) ? sp.show : undefined;
  // Lead enrichment (P3 spec 59): company columns and their filters,
  // once the form enriches (or has enriched responses).
  const company = completed
    ? await companyFilterChoices(supabase, formId)
    : { on: false, sizes: [], industries: [] };
  const companySize = company.sizes.find((v) => v === sp.size);
  const companyIndustry = company.industries.find((v) => v === sp.industry);
  const filters: ResponseFilters = {
    companySize,
    companyIndustry,
    since: fromUrl.since,
    endingId: ending?.id,
    outcome: outcomeFilter?.key,
    answer,
    search: fromUrl.search,
    source: fromUrl.source,
    wave: waves.some((w) => w.id === fromUrl.wave) ? fromUrl.wave : undefined,
  };

  // Duplicate blocking (P1 spec 8): attempts, not responses, under
  // their own filter. The chip shows while blocking is on, or once there
  // are any, so it can be found before the first refusal (decision D-13).
  const blockedView = tab === "table" && sp.blocked === "1";
  const [blocked, blocking] =
    tab === "table"
      ? await Promise.all([
          listBlockedRepeats(supabase, formId, blockedView ? 20 : 1).catch(() => null),
          supabase
            .from("forms")
            .select("duplicate_blocking")
            .eq("id", formId)
            .maybeSingle()
            .then(({ data }) => readDuplicateBlocking(data?.duplicate_blocking) !== null),
        ])
      : [null, false];
  const [
    responses,
    counts,
    funnel,
    dropoff,
    summary,
    insights,
    ai,
    reach,
    geoBlocked,
    scoringStatus,
  ] = await Promise.all([
    tab === "table"
      ? listResponses(supabase, formId, {
          page,
          view,
          ...filters,
          reviewStatus,
          assigneeId: assignee,
          approvalStatus,
          inbox,
          kind,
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
    // Restrict by country (P3 spec 54): visits kept out, apart from views.
    blockedByCountry(supabase, formId, filters.since ?? null).catch(() => 0),
    // An outcome quiz (P3 spec 56): responses scored with older points.
    tab === "summary" && outcomeChoices.length > 0
      ? outcomeScoringStatus(supabase, formId).catch(() => null)
      : null,
  ]);

  // Cross-tab (F-30): two choice or scale questions.
  const crossable = latest ? crossTabQuestions(latest) : [];
  const crossRow = crossable.find((q) => q.id === sp.x)?.id ?? crossable[0]?.id;
  const crossColumn =
    crossable.find((q) => q.id === sp.y)?.id ??
    crossable.find((q) => q.id !== crossRow)?.id;
  // Question by question: Starter and up; time, devices and the detail
  // on Pro (step_timing). Checked here, whatever the address asks for.
  const steps =
    tab === "steps" && entitlements.advanced_analytics
      ? await loadStepsData(supabase, formId, sp, entitlements.step_timing)
      : null;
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
    outcome: outcomeFilter?.key,
    q: answer?.questionId,
    a: answer ? String(answer.value) : undefined,
    search: filters.search,
    status: reviewStatus,
    assignee,
    approval: approvalStatus,
    source: filters.source,
    wave: filters.wave,
    size: companySize,
    industry: companyIndustry,
    x: tab === "crosstab" ? crossRow : undefined,
    y: tab === "crosstab" ? crossColumn : undefined,
    show: inbox,
    blocked: blockedView ? "1" : undefined,
    kind: kind === "live" ? undefined : kind,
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
    outcomeFilter ||
    answer ||
    filters.search ||
    reviewStatus ||
    assignee ||
    approvalStatus ||
    filters.source ||
    companySize ||
    companyIndustry ||
    inbox ||
    kind !== "live"
  );
  const memberName = new Map(members.map((m) => [m.id, m.name]));

  const answerGroups: FilterGroup[] = choiceQuestions.map(({ question, choices }) => ({
    label: readableTitle(question.label, latest?.questions ?? [], "Untitled question"),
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
  // Test responses (P3 spec 55) count here: their switch is on the page.
  const hasAnyResponses = counts.completed + counts.partial + counts.test > 0;
  // Before the first response, people may still have opened the form and
  // left at question 1: Question by question shows that, so its tab opens
  // with no responses and the empty state links to it.
  const showPage = hasAnyResponses || (steps?.report?.views ?? 0) > 0;
  const stepsBeforeResponses = entitlements.advanced_analytics && funnel.views > 0;

  // The table (other screens §1): columns, server-rendered cells, and
  // what its bulk bar and row menu may do.
  const questionTypes = new Map((latest?.questions ?? []).map((q) => [q.id, q.type]));
  // Encrypted forms (P3 spec 38): which answers on this page are only
  // ciphertext, and the envelopes the reader's browser decrypts.
  const encrypted = await encryptedOnPage(
    supabase,
    formId,
    responses?.items.map((i) => i.id) ?? [],
  );
  const table = responses
    ? buildTable(responses, {
        encrypted: encrypted.byResponse,
        questions: new Map((latest?.questions ?? []).map((q) => [q.id, q])),
        completed,
        workflow,
        approvals,
        questionTypes,
        memberName: new Map(members.map((m) => [m.id, m.name])),
        outcomePoints: outcomeChoices.length > 0 ? outcomePointColumns(latest) : [],
        company: company.on,
      })
    : null;
  const notifyBlocked =
    responses && completed && !viewOnly
      ? !process.env.RESEND_API_KEY
        ? "Email sending isn't set up yet, so there's nothing to resend."
        : !(await getNotificationsEnabled(supabase, formId))
          ? "Response emails are off for this form. Turn them on under Integrations."
          : null
      : null;
  const exportHref = `/api/forms/${formId}/export.csv${href({ tab: undefined, page: undefined }).slice(base.length)}`;
  const filterParams = Object.fromEntries(
    Object.entries({
      period: current.period,
      ending: current.ending,
      outcome: current.outcome,
      q: current.q,
      a: current.a,
      search: current.search,
      status: current.status,
      assignee: current.assignee,
      approval: current.approval,
      source: current.source,
      wave: current.wave,
      size: current.size,
      industry: current.industry,
      kind: current.kind,
    }).filter((e): e is [string, string] => typeof e[1] === "string"),
  );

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

      {!showPage ? (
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
        ) : staffPaused ? (
          <EmptyState
            icon={Inbox}
            tint="var(--chip-failed-bg)"
            title="No responses while it's paused"
            description="Its link takes no responses until Haikuform support resumes it."
          />
        ) : (
          <EmptyState
            icon={Send}
            tint="var(--chip-live-bg)"
            title="You're live. Now share it."
            description={
              entitlements.partial_responses
                ? "Responses show up here as soon as someone finishes the form, and partial ones too."
                : "Responses show up here as soon as someone finishes the form."
            }
            actions={
              <div className="flex w-full max-w-[436px] flex-col items-center gap-3">
                <CopyLinkField slug={form.slug} />
                <Link
                  href={`/forms/${formId}/share`}
                  className="text-[13.5px] font-semibold underline underline-offset-2"
                >
                  More ways to share (QR, embed)
                </Link>
                {stepsBeforeResponses && (
                  <Link
                    href={`/forms/${formId}/responses?tab=steps`}
                    className="text-[13.5px] font-semibold underline underline-offset-2"
                  >
                    {funnel.views.toLocaleString()}{" "}
                    {funnel.views === 1 ? "person has" : "people have"} opened it: see
                    where they left
                  </Link>
                )}
              </div>
            }
          />
        )
      ) : (
        <>
          {/* Phone (P1-7): the inbox's own header, People or Summary, and
              four chips; the desktop's metrics and filters stay off it. */}
          <div className="flex flex-col gap-3 md:hidden">
            <div className="flex items-center gap-2">
              <div className="flex min-w-0 flex-1 flex-col">
                <h2 className="text-[20px] leading-tight font-bold">Responses</h2>
                <span className="text-muted-foreground text-[13px]">
                  {/* Says which responses it counts (HF-123): live ones, with
                      the test ones beside them, never "1 in total" next to a
                      Test tab of 2. */}
                  {counts.test > 0
                    ? `${countOf(counts.completed, "live response")}, ${counts.test.toLocaleString("en-US")} test`
                    : `${counts.completed.toLocaleString("en-US")} in total`}
                  {counts.unseen > 0 && `, ${counts.unseen.toLocaleString()} new`}
                </span>
              </div>
              {totalCount > 0 && (
                <ExportMenu
                  href={`/api/forms/${formId}/export.csv${completed ? "" : "?view=incomplete"}`}
                  iconOnly
                />
              )}
            </div>
            <TabList
              label="Show"
              selected={tab}
              className="bg-accent grid grid-cols-4 gap-1 rounded-[12px] p-1"
            >
              {(
                [
                  ["table", "People", base],
                  ["summary", "Summary", `${base}?tab=summary`],
                  ["steps", "By question", `${base}?tab=steps`],
                  ["reports", "Reports", `${base}/reports`],
                ] as const
              ).map(([id, label, to]) => (
                <TabLink
                  key={id}
                  id={id}
                  href={to}
                  scroll={false}
                  className="fc-focus relative grid h-11 place-items-center rounded-[9px] text-[14px]"
                  selectedClassName="bg-card font-bold shadow-[0_1px_2px_rgba(23,24,28,.1)]"
                  idleClassName="text-muted-foreground"
                >
                  {label}
                </TabLink>
              ))}
            </TabList>
            {tab === "table" && (
              <nav aria-label="Which responses" className="flex flex-wrap gap-2">
                {(
                  [
                    ["All", base, completed && !inbox, null],
                    ["New", `${base}?show=new`, inbox === "new", counts.unseen],
                    ["Starred", `${base}?show=starred`, inbox === "starred", null],
                    ...(entitlements.partial_responses && counts.partial > 0
                      ? ([
                          [
                            "Unfinished",
                            `${base}?view=incomplete`,
                            !completed,
                            counts.partial,
                          ],
                        ] as const)
                      : []),
                    ...(showRecovery
                      ? ([
                          ["Recovery", `${base}/recovery`, false, recoveryWaiting ?? 0],
                        ] as const)
                      : []),
                  ] as const
                ).map(([label, to, on, count]) => (
                  <Link
                    key={label}
                    href={to}
                    scroll={false}
                    aria-current={on ? "page" : undefined}
                    className={cn(
                      "fc-focus flex h-11 items-center gap-1.5 rounded-full px-3.5 text-[14px]",
                      on
                        ? "bg-secondary text-secondary-foreground font-medium"
                        : "border-input bg-card border",
                    )}
                  >
                    {label}
                    {count ? (
                      <span className="tabular-nums">{count.toLocaleString()}</span>
                    ) : null}
                  </Link>
                ))}
              </nav>
            )}
          </div>

          {tab === "table" && (counts.test > 0 || kind !== "live") && (
            <TestSwitch
              formId={formId}
              kind={kind}
              live={counts.completed}
              test={counts.test}
              hrefs={{
                live: href({ kind: undefined, page: undefined, blocked: undefined }),
                test: href({ kind: "test", page: undefined, blocked: undefined }),
                all: href({ kind: "all", page: undefined, blocked: undefined }),
              }}
              canClear={!viewOnly}
            />
          )}

          <div className="flex flex-wrap items-end justify-between gap-5 max-md:hidden">
            <div>
              <div className="font-heading text-[26px] leading-none font-bold">
                {completed
                  ? `${totalCount.toLocaleString()} response${totalCount === 1 ? "" : "s"}`
                  : `${totalCount.toLocaleString()} unfinished session${totalCount === 1 ? "" : "s"}`}
              </div>
              <div className="text-muted-foreground mt-1.5 text-sm">
                {completed ? (
                  <>
                    Everyone who reached an ending. <TapWord capital /> a name to open the
                    full response.
                  </>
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
            {showRecovery && (
              <Link
                href={`${base}/recovery`}
                data-testid="recovery-link"
                className="fc-focus border-input bg-card hover:bg-hover-wash flex items-center gap-1.5 rounded-full border px-3.5 py-2 text-[13.5px] font-medium"
              >
                Recovery emails
                {recoveryWaiting ? (
                  <span className="text-muted-foreground tabular-nums">
                    · {recoveryWaiting.toLocaleString()} unfinished
                  </span>
                ) : null}
              </Link>
            )}
          </div>

          {completed && tab !== "steps" && (
            <section
              aria-label="Form performance"
              className={cn(
                "grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4",
                // On a phone the numbers live under Summary (P1-7).
                tab !== "summary" && "max-md:hidden",
              )}
            >
              <StatCard
                label="Views"
                value={funnel.views.toLocaleString()}
                hint={
                  funnel.scheduledViews
                    ? `${funnel.scheduledViews.toLocaleString()} ${
                        funnel.scheduledViews === 1 ? "visit" : "visits"
                      } before opening, not counted`
                    : geoBlocked > 0
                      ? `Blocked by country: ${geoBlocked.toLocaleString()}, not counted`
                      : "People who opened the form"
                }
                info={{
                  label: "What counts as a view",
                  text: (
                    <>
                      <b>View</b>: one visit that loaded the form. Counted once per
                      visitor session, so a refresh doesn&apos;t add a view. Visits before
                      a set opening time are counted apart, and so are visits blocked by
                      country
                      {geoBlocked > 0 &&
                        ` (${geoBlocked.toLocaleString()} in this range)`}
                      .
                    </>
                  ),
                }}
              />
              <StatCard
                label="Starts"
                value={funnel.starts.toLocaleString()}
                hint={
                  funnel.views > 0
                    ? `${percentOf(funnel.starts, funnel.views)}% of views answered a question`
                    : "Answered a question"
                }
                bar={funnel.views > 0 ? percentOf(funnel.starts, funnel.views) : 0}
                info={{
                  label: "What counts as a start",
                  text: (
                    <>
                      <b>Start</b>: a view where the first answer was saved. A start
                      always comes from a view, so Starts can never be higher than Views.
                      {funnel.views > funnel.starts &&
                        ` ${(funnel.views - funnel.starts).toLocaleString()} ${
                          funnel.views - funnel.starts === 1
                            ? "visitor left"
                            : "visitors left"
                        } before answering.`}
                    </>
                  ),
                }}
              />
              <StatCard
                label="Completions"
                value={funnel.completions.toLocaleString()}
                hint="Reached an ending"
                bar={funnel.views > 0 ? percentOf(funnel.completions, funnel.views) : 0}
              />
              <StatCard
                label="Completion rate"
                value={
                  funnel.completionRate === null
                    ? "—"
                    : `${Math.round(funnel.completionRate)}%`
                }
                hint={
                  funnel.views > 0
                    ? `of starts · ${percentOf(funnel.completions, funnel.views)}% of views`
                    : "of starts"
                }
                className="shadow-card"
              />
            </section>
          )}

          <div className="flex flex-wrap items-center gap-2.5 max-md:hidden">
            {completed && (
              <TabList
                label="Show as"
                selected={tab}
                className="border-ink bg-card flex gap-0.5 rounded-[8px] border p-[3px] text-[13.5px] font-semibold"
              >
                {(
                  [
                    ["table", "Table", Table2],
                    ["summary", "Summary", BarChart3],
                    ["steps", "Question by question", ListOrdered],
                    ["crosstab", "Cross-tab", Grid3x3],
                  ] as const
                ).map(([id, label, Icon]) => (
                  <TabLink
                    key={id}
                    id={id}
                    href={href({
                      tab: id === "table" ? undefined : id,
                      page: undefined,
                      x: undefined,
                      y: undefined,
                    })}
                    scroll={false}
                    className="fc-focus relative flex items-center gap-1.5 rounded-[5px] px-3 py-[5px]"
                    selectedClassName="bg-secondary text-secondary-foreground"
                    idleClassName="text-muted-foreground hover:bg-hover-wash hover:text-foreground"
                  >
                    <Icon className="size-3.5" />
                    {label}
                  </TabLink>
                ))}
                {/* Shareable results reports (P2 spec 9): their own page. */}
                <TabLink
                  id="reports"
                  href={`${base}/reports`}
                  className="fc-focus relative flex items-center gap-1.5 rounded-[5px] px-3 py-[5px]"
                  selectedClassName="bg-secondary text-secondary-foreground"
                  idleClassName="text-muted-foreground hover:bg-hover-wash hover:text-foreground"
                >
                  <Share2 className="size-3.5" />
                  Reports
                </TabLink>
              </TabList>
            )}
            {tab !== "steps" && (
              <>
                <SearchBox
                  baseHref={href({ search: undefined, page: undefined })}
                  param="search"
                  initial={filters.search ?? ""}
                  placeholder="Search answers…"
                  label="Search responses"
                  className="w-full sm:w-56"
                />
                {tab === "table" && blocked && (blocked.total > 0 || blocking) && (
                  <FilterChip
                    icon={<ShieldBan />}
                    label="Blocked repeats"
                    active={blockedView}
                    clearHref={href({ blocked: undefined, page: undefined })}
                    clearLabel="Show responses"
                    options={[
                      {
                        label: "Blocked repeats (last 30 days)",
                        href: href({ blocked: "1", page: undefined }),
                        selected: blockedView,
                      },
                    ]}
                  />
                )}
                {waves.length > 0 && (
                  <FilterChip
                    icon={<Repeat />}
                    label={waves.find((w) => w.id === filters.wave)?.label ?? "Wave"}
                    active={!!filters.wave}
                    clearHref={href({ wave: undefined, page: undefined })}
                    clearLabel="Clear the wave filter"
                    options={waves.map((w) => ({
                      label: w.label,
                      href: href({ wave: w.id, page: undefined }),
                      selected: filters.wave === w.id,
                    }))}
                  />
                )}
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
                    label={
                      ending
                        ? readableTitle(
                            ending.title,
                            latest?.questions ?? [],
                            "Untitled ending",
                          )
                        : "Ending"
                    }
                    active={!!ending}
                    clearHref={href({ ending: undefined, page: undefined })}
                    clearLabel="Clear the ending filter"
                    options={endings.map((e) => ({
                      label: readableTitle(
                        e.title,
                        latest?.questions ?? [],
                        "Untitled ending",
                      ),
                      href: href({ ending: e.id, page: undefined }),
                      selected: e.id === ending?.id,
                    }))}
                  />
                )}
                {completed && outcomeChoices.length > 0 && (
                  <FilterChip
                    icon={<Sparkles />}
                    label={outcomeFilter ? outcomeFilter.label : "Outcome"}
                    active={!!outcomeFilter}
                    clearHref={href({ outcome: undefined, page: undefined })}
                    clearLabel="Clear the outcome filter"
                    options={outcomeChoices.map((o) => ({
                      label: o.label,
                      href: href({ outcome: o.key, page: undefined }),
                      selected: o.key === outcomeFilter?.key,
                    }))}
                  />
                )}
                {company.sizes.length > 0 && (
                  <FilterChip
                    icon={<Building2 />}
                    label={companySize ? `Size: ${companySize}` : "Company size"}
                    active={!!companySize}
                    clearHref={href({ size: undefined, page: undefined })}
                    clearLabel="Clear the company size filter"
                    options={company.sizes.map((v) => ({
                      label: v,
                      href: href({ size: v, page: undefined }),
                      selected: v === companySize,
                    }))}
                  />
                )}
                {company.industries.length > 0 && (
                  <FilterChip
                    icon={<Factory />}
                    label={companyIndustry ? `Industry: ${companyIndustry}` : "Industry"}
                    active={!!companyIndustry}
                    clearHref={href({ industry: undefined, page: undefined })}
                    clearLabel="Clear the industry filter"
                    options={company.industries.map((v) => ({
                      label: v,
                      href: href({ industry: v, page: undefined }),
                      selected: v === companyIndustry,
                    }))}
                  />
                )}
                {answerGroups.length > 0 && (
                  <FilterChip
                    icon={<Plus />}
                    label={
                      answer && answerQuestion && answerChoice
                        ? `${readableTitle(answerQuestion.question.label, latest?.questions ?? [], "Untitled question")}: ${answerChoice.label}`
                        : "Filter by answer"
                    }
                    active={!!answer}
                    clearHref={href({ q: undefined, a: undefined, page: undefined })}
                    clearLabel="Clear the answer filter"
                    groups={answerGroups}
                  />
                )}
                {tab === "table" && completed && approvals && (
                  <FilterChip
                    icon={<ListChecks />}
                    label={
                      approvalStatus
                        ? `Approval: ${APPROVAL_LABEL[approvalStatus]}`
                        : "Approval: any status"
                    }
                    active={!!approvalStatus}
                    clearHref={href({ approval: undefined, page: undefined })}
                    clearLabel="Clear the approval filter"
                    options={APPROVAL_STATUSES.filter((st) => st !== "none").map(
                      (st) => ({
                        label: APPROVAL_LABEL[st],
                        href: href({ approval: st, page: undefined }),
                        selected: st === approvalStatus,
                      }),
                    )}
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
              </>
            )}
            {tab === "table" && table && totalCount > 0 && (
              <div className="ml-auto hidden items-center gap-2 md:flex">
                <ColumnsMenu formId={formId} view={view} columns={table.columns} />
                <ExportMenu href={exportHref} size="sm" />
                {encrypted.count > 0 && completed && (
                  <DecryptedExportButton
                    questions={(latest?.questions ?? []).filter(
                      (q) => !NON_ANSWERABLE.has(q.type),
                    )}
                    fileName={`${form.title.replace(/[^\w -]+/g, "").trim() || "responses"} (decrypted).csv`}
                  />
                )}
              </div>
            )}
          </div>

          {!completed && dropoff && <DropoffCard {...dropoff} />}

          {insights && <InsightsCard insights={insights} />}

          {places.length > 0 && <PlacesCard places={places} />}

          {reach && <ReachCard reach={reach} />}

          {ai && (
            <AiInsightsPanel
              formId={formId}
              enabled={aiConfigured()}
              canRun={!viewOnly}
              summary={ai[0]}
              totals={ai[1]}
              leadCriteria={ai[2].data?.ai_lead_criteria ?? ""}
              // What the server checks: AI insights, Pro and up (retest
              // HF-11: Starter's buttons looked live and were refused).
              allowed={entitlements.ai_insights}
            />
          )}

          {tab === "steps" && !entitlements.advanced_analytics && (
            <LockedPreview
              plan="Starter"
              title="See where people leave, question by question"
              description="How many people saw each question, how many left there, and the question that loses the most people."
              bullets={[
                "Drop-off for every question",
                "The question to fix first, with a hint",
                "On Pro: time on each question and phones vs computers",
              ]}
              sample={<SampleDropoff />}
            />
          )}
          {tab === "steps" && steps && (
            <StepsView
              onAppHost={(await currentAppHost()).onAppHost}
              timeZone={(await getViewer()).timeZone}
              formId={formId}
              base={base}
              state={{
                range: steps.range.id,
                device: steps.device,
                // No version in the address: every version added up.
                version: steps.version && !steps.allVersions ? steps.version.id : null,
                step: steps.detail?.question.id ?? null,
                compare: !!steps.detail && sp.compare === "1",
              }}
              range={steps.range}
              ranges={STEP_RANGES}
              versions={steps.versions}
              version={steps.version}
              allVersions={steps.allVersions}
              report={steps.report}
              classic={steps.classic}
              canTime={entitlements.step_timing}
              locked={steps.locked}
              detail={
                steps.detail ? { ...steps.detail, from: steps.from, to: steps.to } : null
              }
              exportHref={`/api/forms/${formId}/steps.csv?${new URLSearchParams({
                range: steps.range.id,
                ...(steps.device ? { device: steps.device } : {}),
                ...(steps.version && !steps.allVersions
                  ? { version: steps.version.id }
                  : {}),
              }).toString()}`}
            />
          )}
          {tab === "crosstab" && !crossAllowed && (
            <LockedPreview
              plan="Pro"
              title="Compare two questions side by side"
              description="See how answers to one question change with another. For example, which reason for visiting gives the lowest ratings."
              bullets={[
                "Any two choice, rating or score questions",
                "Counts or row percentages",
                "Filter by date and source, export to CSV",
              ]}
              sample={<SampleCrossTab />}
            />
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
                label: readableTitle(q.label, latest?.questions ?? []),
              }))}
              rowId={crossRow}
              columnId={crossColumn}
              table={crossTab}
              csvHref={`/api/forms/${formId}/crosstab.csv${href({ tab: undefined, page: undefined }).slice(base.length)}`}
            />
          )}

          {summary && !entitlements.advanced_analytics && (
            // Said up front, so it isn't taken for missing (QA FC15-64).
            <LockedCard
              plan="Starter"
              title="Where people drop off"
              meta={`Starts ${funnel.starts.toLocaleString()} → completions ${funnel.completions.toLocaleString()}`}
              pitch="See the question people leave at"
              description="Drop-off by question, devices and sources for this form."
              sample={<SampleDropoff />}
            />
          )}
          {summary && (
            <SummaryView
              summary={summary}
              tableHref={href({ tab: undefined, page: undefined })}
              editHref={viewOnly ? undefined : (id) => `/forms/${formId}?question=${id}`}
              typeLabels={Object.fromEntries(
                (latest?.questions ?? []).map((q) => [q.id, questionTypeLabel(q)]),
              )}
              outcomeHref={(key) =>
                href({ tab: undefined, page: undefined, outcome: key })
              }
              scoring={
                scoringStatus
                  ? { formId, ...scoringStatus, canRecalculate: !viewOnly }
                  : null
              }
            />
          )}

          {blockedView && blocked ? (
            <BlockedRepeatsList
              total={blocked.total}
              items={blocked.latest}
              settingsHref={`/forms/${formId}/settings?section=duplicates`}
            />
          ) : (
            responses &&
            (responses.items.length === 0 ? (
              <EmptyState
                icon={Inbox}
                title={
                  inbox === "new"
                    ? "No new responses"
                    : inbox === "starred"
                      ? "Nothing starred yet"
                      : filters.search
                        ? `No responses mention “${filters.search}”`
                        : filtered
                          ? "No responses match these filters"
                          : completed
                            ? "No completed responses yet"
                            : "No unfinished sessions"
                }
                description={
                  inbox === "new"
                    ? "You've opened every response that came in."
                    : inbox === "starred"
                      ? "Star a response to find it here again."
                      : filtered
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
                          show: undefined,
                          // Every filter in one click (QA FC24-11).
                          source: undefined,
                          status: undefined,
                          assignee: undefined,
                          page: undefined,
                        })}
                      >
                        {inbox ? "Show everyone" : "Clear filters"}
                      </Link>
                    </Button>
                  ) : null
                }
              />
            ) : (
              <>
                {encrypted.count > 0 && (
                  // Phones too (HF-107): Unlock is here, not only above the table.
                  <div className="mb-3">
                    <VaultEnvelopes envelopes={encrypted.envelopes} />
                    <VaultBar count={encrypted.count} />
                  </div>
                )}
                {/* Phone: the inbox, one row per person (P1-7). */}
                <div className="md:hidden">
                  <PhoneInboxList
                    base={base}
                    rows={responses.items.map((item): InboxRow => ({
                      id: item.id,
                      name: item.respondent?.name ?? null,
                      initials: item.respondent?.initials ?? null,
                      at: completed
                        ? (item.completedAt ?? item.lastActiveAt)
                        : item.lastActiveAt,
                      preview: item.previewLine,
                      isNew: item.isNew,
                      starred: item.starred,
                      stoppedAt: item.stoppedAt,
                      unfinished: !completed,
                      encrypted: (encrypted.byResponse.get(item.id)?.length ?? 0) > 0,
                      number: item.number,
                    }))}
                  />
                </div>

                {table && (
                  <div className="hidden md:block">
                    <ResponsesTable
                      formId={formId}
                      view={view}
                      columns={table.columns}
                      rows={table.rows}
                      totalCount={responses.totalCount}
                      exportHref={exportHref}
                      filterParams={filterParams}
                      sortedColumn={completed ? "submitted" : "last_active"}
                      canDelete={!viewOnly}
                      canDeleteForever={!viewOnly && canAdmin(workspace.role)}
                      notifyBlocked={notifyBlocked}
                      pdfLockedPlan={entitlements.pdf_documents ? null : "Starter"}
                      canApprove={approvals && completed}
                    />
                  </div>
                )}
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
            ))
          )}

          {tab === "table" && !entitlements.partial_responses && counts.partial > 0 && (
            <InboxTip
              text={`${counts.partial.toLocaleString()} ${counts.partial === 1 ? "person" : "people"} left before the end. Paid plans show what they answered.`}
              href="/settings?tab=plan"
              linkLabel="See plans"
            />
          )}
          {tab === "table" && completed && counts.partial > 0 && (
            <div className="border-muted-foreground bg-background flex flex-wrap items-center gap-x-2.5 gap-y-2 rounded-lg border border-dashed px-3.5 py-2.5 text-[13px] max-md:hidden">
              <Clock className="text-muted-foreground size-4 shrink-0" aria-hidden />
              <div className="min-w-0 flex-1">
                <b>
                  {counts.partial.toLocaleString()} unfinished response
                  {counts.partial === 1 ? "" : "s"}
                </b>{" "}
                <span className="text-muted-foreground">
                  People who started but didn&apos;t reach an ending.
                  {!entitlements.partial_responses &&
                    " The Starter plan shows what they answered before leaving."}
                </span>
              </div>
              <Button asChild variant="outline" size="sm" className="font-semibold">
                <Link
                  href={
                    entitlements.partial_responses
                      ? href({
                          view: "incomplete",
                          tab: undefined,
                          ending: undefined,
                          page: undefined,
                        })
                      : "/settings?tab=plan"
                  }
                >
                  {entitlements.partial_responses
                    ? "See what they answered"
                    : "See plans"}
                </Link>
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** A whole percentage, never over 100. */
function percentOf(part: number, whole: number): number {
  return whole > 0 ? Math.min(100, Math.round((part / whole) * 100)) : 0;
}

/** "4 min 12 s", "45 s", "1 h 3 min". */
function duration(fromIso: string, toIso: string | null): string | null {
  if (!toIso) return null;
  const seconds = Math.round((Date.parse(toIso) - Date.parse(fromIso)) / 1000);
  if (!Number.isFinite(seconds) || seconds < 0) return null;
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ${seconds % 60} s`;
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

const MUTED_DASH = <span className="text-subtle-foreground">—</span>;

/** Questions shown before someone picks their own columns. */
const DEFAULT_QUESTION_COLUMNS = 6;

/**
 * The table's columns and cells (other screens §1): the questions first,
 * numbered as in the builder, then when, where from and where it ended.
 * Long answers and anything past the first few questions start hidden;
 * people choose their own in Columns.
 */
function buildTable(
  responses: ResponseListPage,
  options: {
    completed: boolean;
    workflow: boolean;
    /** Approvals (P3 spec 26): the form has a flow. */
    approvals: boolean;
    questionTypes: Map<string, string>;
    memberName: Map<string, string>;
    /** Outcome quizzes (P3 spec 56): each outcome's key and label. */
    outcomePoints: [key: string, label: string][];
    /** Lead enrichment (P3 spec 59): the company columns. */
    company: boolean;
    /** Encrypted forms (P3 spec 38): each response's encrypted questions. */
    encrypted: Map<string, string[]>;
    questions: Map<string, QuestionV1>;
  },
): { columns: TableColumn[]; rows: TableRow[] } {
  const { completed, workflow, approvals, questionTypes, memberName, outcomePoints } =
    options;
  const firstQuestion = responses.previewColumns[0]?.questionId;
  // The first question's answers are encrypted: a lock says nothing about
  // which response it is, so the row's link has a column of its own
  // (round-three retest).
  const ownLink =
    !!firstQuestion &&
    responses.items.some((item) =>
      options.encrypted.get(item.id)?.includes(firstQuestion),
    );
  const columns: TableColumn[] = [
    ...(ownLink ? [{ key: "response", label: "Response", width: 150 }] : []),
    ...responses.previewColumns.map((c, i) => ({
      key: `q:${c.questionId}`,
      label: c.label,
      number: c.number,
      hiddenOnForm: c.hiddenOnForm,
      width: 200,
      hiddenByDefault:
        i > 0 &&
        (i >= DEFAULT_QUESTION_COLUMNS ||
          questionTypes.get(c.questionId) === "long_text"),
    })),
    ...(completed
      ? [
          // The response's number, as its page shows it (retest HF-45).
          { key: "number", label: "No.", width: 72 },
          { key: "submitted", label: "Submitted", width: 150 },
          { key: "source", label: "Source", width: 150 },
          { key: "ending", label: "Ending", width: 170 },
          // Outcome quizzes (P3 spec 56): the outcome, and each one's
          // points (hidden until chosen).
          ...(outcomePoints.length > 0
            ? [
                { key: "outcome", label: "Outcome", width: 160 },
                ...outcomePoints.map(([key, label]) => ({
                  key: `points:${key}`,
                  label: `Points: ${label}`,
                  width: 120,
                  hiddenByDefault: true,
                })),
              ]
            : []),
          { key: "time", label: "Time taken", width: 120, hiddenByDefault: true },
          // Lead enrichment (P3 spec 59): optional company columns.
          ...(options.company
            ? [
                { key: "company", label: "Company", width: 200 },
                { key: "company_size", label: "Size", width: 130 },
                { key: "company_industry", label: "Industry", width: 150 },
                {
                  key: "company_location",
                  label: "Location",
                  width: 160,
                  hiddenByDefault: true,
                },
              ]
            : []),
          ...responses.resultColumns.map((name) => ({
            key: `result:${name}`,
            label: name,
            width: 120,
          })),
        ]
      : [
          { key: "last_active", label: "Last active", width: 150 },
          { key: "progress", label: "Progress", width: 140 },
          { key: "stopped", label: "Stopped at", width: 180 },
          { key: "status", label: "Status", width: 140 },
          { key: "source", label: "Source", width: 150, hiddenByDefault: true },
        ]),
    ...(approvals && completed
      ? [{ key: "approval", label: "Approval", width: 160 }]
      : []),
    ...(workflow
      ? [
          { key: "review", label: "Review", width: 130 },
          { key: "assignee", label: "Assignee", width: 150 },
        ]
      : []),
  ];

  const rows: TableRow[] = responses.items.map((item) => {
    const cells: Record<string, React.ReactNode> = {};
    const titles: Record<string, string | undefined> = {};
    const encryptedHere = options.encrypted.get(item.id);
    for (const col of responses.previewColumns) {
      const key = `q:${col.questionId}`;
      const encryptedQuestion = encryptedHere?.includes(col.questionId)
        ? options.questions.get(col.questionId)
        : undefined;
      if (encryptedQuestion) {
        cells[key] = <EncryptedCell responseId={item.id} question={encryptedQuestion} />;
        continue;
      }
      const text = item.preview[col.questionId];
      titles[key] = text || undefined;
      const link = item.previewLinks[col.questionId];
      const time = item.previewTimes[col.questionId];
      cells[key] = link ? (
        <a
          href={link}
          target="_blank"
          rel="noopener"
          className="underline underline-offset-2"
        >
          {text === "Signed" ? "View signature" : text}
        </a>
      ) : time ? (
        <>
          {text} · <LocalTime iso={time} />
        </>
      ) : (
        text || MUTED_DASH
      );
    }
    const when = completed ? (item.completedAt ?? item.lastActiveAt) : item.lastActiveAt;
    if (completed)
      cells.number =
        item.number !== null ? (
          <span className="tabular-nums">#{item.number}</span>
        ) : (
          MUTED_DASH
        );
    cells[completed ? "submitted" : "last_active"] = (
      <span className="text-muted-foreground inline-flex items-center gap-1.5">
        <LocalTime variant="day" iso={when} />
        {/* A test response (P3 spec 55): what it tested, and its link. */}
        {item.test && (
          <TestChip revision={item.test.revision} linkName={item.test.linkName} />
        )}
        {/* A timed quiz submitted at zero (P3 spec 49). */}
        {item.quiz?.timedOut && (
          <span
            data-testid="timed-out-tag"
            className="rounded-full border border-[#b42318] px-1.5 py-px text-[11px] font-bold text-[#b42318]"
          >
            Timed out
          </span>
        )}
        {item.quiz?.extraShort && (
          <span
            data-testid="extra-time-tag"
            title={item.quiz.extraTime ?? undefined}
            className="border-border rounded-full border px-1.5 py-px text-[11px] font-bold"
          >
            Extra time {item.quiz.extraShort.split(" ")[0]}
          </span>
        )}
        {/* Changed from the respondent's edit link (P2 spec 6). */}
        {item.edited && (
          <span
            data-testid="edited-tag"
            className="border-border rounded-full border px-1.5 py-px text-[11px] font-bold"
          >
            Edited
          </span>
        )}
        {/* Began as a chat with the AI agent (P3 spec 51). */}
        {item.chat && <ChatTag />}
        {/* Unfinished after a tap in a survey email (P3 spec 41). */}
        {item.answeredInEmail && (
          <span
            data-testid="inmail-tag"
            className="border-border rounded-full border px-1.5 py-px text-[11px] font-bold"
          >
            Answered in email
          </span>
        )}
        {/* Brought back by a recovery email (P3 spec 62). */}
        {item.recovered && (
          <span
            data-testid="recovered-tag"
            className="rounded-full border border-[#1f7a4d] px-1.5 py-px text-[11px] font-bold text-[#1f7a4d]"
          >
            Recovered
          </span>
        )}
        {/* Keeps a consent certificate (P2 spec 5). */}
        {item.consentCertificate && (
          <ShieldCheck
            data-testid="certificate-tag"
            aria-label="Has a consent certificate"
            className="size-3.5 text-[#1f7a4d]"
          />
        )}
      </span>
    );
    cells.source = <span className="text-muted-foreground">{item.source}</span>;
    titles.source = item.source;
    if (completed) {
      cells.ending = item.endingTitle ? (
        <span className="bg-accent border-border rounded-full border px-2 py-0.5 text-[11.5px] font-bold">
          {item.endingTitle}
        </span>
      ) : (
        MUTED_DASH
      );
      titles.ending = item.endingTitle ?? undefined;
      cells.outcome = item.outcome ? (
        <span
          data-testid="outcome-cell"
          className="bg-accent border-border rounded-full border px-2 py-0.5 text-[11.5px] font-bold"
        >
          {item.outcome.label}
        </span>
      ) : (
        MUTED_DASH
      );
      for (const [key] of outcomePoints) {
        cells[`points:${key}`] = (
          <span className="tabular-nums">{item.outcome?.points[key] ?? MUTED_DASH}</span>
        );
      }
      // A timed quiz: the server's time, from Start quiz (P3 spec 49).
      cells.time =
        item.quiz?.timeTakenMs != null ? (
          <span className="tabular-nums">{takenText(item.quiz.timeTakenMs)}</span>
        ) : (
          (duration(item.startedAt, item.completedAt) ?? MUTED_DASH)
        );
      if (options.company) {
        const e = item.enrichment;
        const d = e?.status === "enriched" ? e.data : null;
        cells.company = <CompanyCell enrichment={e} />;
        titles.company = d?.name ?? undefined;
        cells.company_size = d?.size ?? MUTED_DASH;
        cells.company_industry = d?.industry ?? MUTED_DASH;
        cells.company_location = d?.location ?? MUTED_DASH;
        titles.company_location = d?.location ?? undefined;
      }
      for (const name of responses.resultColumns) {
        cells[`result:${name}`] = (
          <span className="tabular-nums">{item.results[name] || MUTED_DASH}</span>
        );
      }
    } else {
      cells.progress = <ProgressBar {...item.progress} />;
      cells.stopped = (
        <span className="text-muted-foreground">{item.lastQuestionLabel ?? "—"}</span>
      );
      titles.stopped = item.lastQuestionLabel ?? undefined;
      cells.status = (
        <ActivityChip
          activity={responseActivity({
            status: item.status,
            lastActiveAt: item.lastActiveAt,
          })}
        />
      );
    }
    if (approvals && completed) {
      cells.approval =
        item.approvalStatus === "none" ? (
          <span className="text-muted-foreground">—</span>
        ) : (
          <ApprovalChip status={item.approvalStatus as ApprovalStatus} />
        );
    }
    if (workflow) {
      cells.review = <ReviewChip status={item.reviewStatus} />;
      cells.assignee = (
        <span className="text-muted-foreground">
          {item.assigneeId ? (memberName.get(item.assigneeId) ?? "Former teammate") : "—"}
        </span>
      );
    }
    const name = (firstQuestion && item.preview[firstQuestion]?.split("\n")[0]) || "";
    return {
      id: item.id,
      who: name || "an anonymous respondent",
      linkText: ownLink
        ? "Open response"
        : name || (firstQuestion ? "Anonymous" : "Open response"),
      cells,
      titles,
    };
  });
  return { columns, rows };
}

/** Sample numbers behind the locked cross-tab (other screens §7). */
function SampleCrossTab() {
  const columns = ["1–2 ★", "3 ★", "4 ★", "5 ★"];
  const rows: [string, number[]][] = [
    ["Sales", [12, 10, 28, 42]],
    ["Support", [5, 9, 30, 27]],
    ["Partnerships", [0, 2, 8, 18]],
  ];
  return (
    <div className="flex flex-col gap-3.5">
      <div className="flex flex-wrap items-center gap-2.5 text-[13px] font-semibold">
        <span className="border-ink rounded-lg border px-2.5 py-1">
          Rows: What brings you here?
        </span>
        ×
        <span className="border-ink rounded-lg border px-2.5 py-1">
          Columns: How would you rate us so far?
        </span>
      </div>
      <table className="w-full max-w-[640px] text-[13px] tabular-nums">
        <thead>
          <tr className="text-muted-foreground">
            <th />
            {columns.map((c) => (
              <th key={c} className="px-2 py-1.5 font-semibold">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(([label, counts]) => (
            <tr key={label} className="border-border border-t">
              <td className="py-1.5 pr-2 font-medium">{label}</td>
              {counts.map((n, i) => (
                <td key={i} className="px-2 py-1.5 text-center">
                  <span
                    className="inline-block min-w-9 rounded-[4px] px-1 py-0.5"
                    style={{
                      background: `color-mix(in oklab, var(--primary) ${Math.min(60, n * 1.4)}%, transparent)`,
                    }}
                  >
                    {n}
                  </span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Sample bars behind the locked drop-off card. */
function SampleDropoff() {
  return (
    <div className="flex flex-col gap-1.5">
      {[100, 91, 86, 80, 74, 71].map((pct, i) => (
        <div
          key={i}
          className="grid grid-cols-[24px_1fr_40px] items-center gap-2 text-[12.5px]"
        >
          <span>Q{i + 1}</span>
          <div className="bg-accent h-4 overflow-hidden rounded-[4px]">
            <i
              className="bg-muted-foreground block h-full"
              style={{ width: `${pct}%` }}
            />
          </div>
          <span className="text-right">{pct}%</span>
        </div>
      ))}
    </div>
  );
}

/** A form's recurring survey waves, newest first (P3 spec 42). */
async function formWaves(
  supabase: Awaited<ReturnType<typeof loadFormForPage>>["supabase"],
  formId: string,
): Promise<{ id: string; label: string }[]> {
  const { data } = await supabase
    .from("survey_sends")
    .select("id, wave_no, scheduled_at, time_zone, schedule_id, survey_schedules(name)")
    .eq("form_id", formId)
    .not("wave_no", "is", null)
    .order("scheduled_at", { ascending: false })
    .limit(100);
  const rows = data ?? [];
  const several = new Set(rows.map((r) => r.schedule_id)).size > 1;
  return rows.map((r) => {
    const name = (r.survey_schedules as { name: string } | null)?.name;
    const date = r.scheduled_at ? shortDate(Date.parse(r.scheduled_at), r.time_zone) : "";
    return {
      id: r.id,
      label: `${several && name ? `${name}: ` : ""}Wave ${r.wave_no}${date ? ` · ${date}` : ""}`,
    };
  });
}
