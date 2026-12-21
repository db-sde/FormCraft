import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import {
  STEP_DEVICES,
  type StepDevice,
  type StepQuestionStat,
  type StepReport,
} from "@/domains/analytics/steps";
import {
  getStepDays,
  getStepReport,
  listStepVersions,
  stepQuestions,
  type StepVersion,
} from "@/domains/analytics/steps-queries";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { describeCondition } from "@/components/builder/logic/logic-ui";
import { createAdminClient } from "@/lib/supabase/admin";
import { hitRateLimit } from "@/domains/abuse/shared-rate-limit";

type Client = SupabaseClient<Database>;

export const STEP_RANGES = [
  { id: "7d", label: "Last 7 days", days: 7 },
  { id: "30d", label: "Last 30 days", days: 30 },
  { id: "90d", label: "Last 90 days", days: 90 },
] as const;
export type StepRange = (typeof STEP_RANGES)[number];

/** Starter sees the form's numbers and this many question rows (Formflow
 * spec 03, Plan; QA NF26-29). */
export const STARTER_STEP_ROWS = 2;

/** "All versions" adds up at most the newest this many. */
const ALL_VERSIONS_MAX = 12;

export type StepsParams = {
  range?: string;
  /** An exact range (YYYY-MM-DD), for the read API; wins over `range`. */
  from?: string;
  to?: string;
  device?: string;
  version?: string;
  step?: string;
  compare?: string;
};

/** What the Question by question tab shows. */
export type StepsData = {
  range: StepRange;
  from: string;
  to: string;
  /** Null: every device (and always, without Pro). */
  device: StepDevice | null;
  versions: StepVersion[];
  /** The version whose questions are listed: the live one for "All
   * versions". */
  version: StepVersion | null;
  /** Every version added up (round-two retest HF-41): the default once
   * a form has more than one, so it matches the overview. */
  allVersions: boolean;
  report: StepReport | null;
  /** The plan limits the rows (Starter: the first two only). */
  locked: boolean;
  classic: boolean;
  detail: {
    question: StepQuestionStat;
    days: { day: string; saw: number; leftHere: number }[];
    /** The same question on the version before, when asked for. */
    previous: { version: StepVersion; question: StepQuestionStat | null } | null;
    hasPrevious: boolean;
  } | null;
};

const day = (d: Date) => d.toISOString().slice(0, 10);
const isDay = (v: string | undefined): v is string =>
  !!v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

/**
 * Brings this form's daily rows up to now, at most once a minute (QA
 * NF26-16, NF26-30): the every-15-minutes job alone left the view up to
 * 15 minutes behind, and "left here" up to 45. The caller has already
 * checked the person may see this form's responses.
 */
async function refreshStepStats(formId: string): Promise<void> {
  try {
    const admin = createAdminClient();
    const { allowed } = await hitRateLimit(admin, `steps-refresh:${formId}`, 1, 60_000);
    if (!allowed) return;
    const { error } = await admin.rpc("roll_up_step_stats", { p_form_id: formId });
    if (error) throw error;
  } catch (error) {
    // The numbers from the last scheduled run still show.
    console.error(
      JSON.stringify({
        event: "step_refresh_failed",
        formId,
        error: (error as { message?: string })?.message ?? String(error),
      }),
    );
  }
}

/** "Only when “Which program?” is Online MBA" for a question shown to some. */
function branchNote(schema: FormSchemaV1) {
  return (question: FormSchemaV1["questions"][number]) => {
    if (!question.visibleIf) return undefined;
    try {
      const text = `Only when ${describeCondition(question.visibleIf, schema)}`;
      return text.length > 80 ? `${text.slice(0, 79)}…` : text;
    } catch {
      return "Shown to some people";
    }
  };
}

/**
 * Loads the tab from the address. Pro (step_timing) may pick a device
 * and open a question's detail; the plan is checked here, on the server,
 * whatever the address says.
 */
export async function loadStepsData(
  supabase: Client,
  formId: string,
  params: StepsParams,
  canTime: boolean,
  now: Date = new Date(),
): Promise<StepsData> {
  const range = STEP_RANGES.find((r) => r.id === params.range) ?? STEP_RANGES[1];
  let to = day(now);
  let from = day(new Date(now.getTime() - (range.days - 1) * 86_400_000));
  if (
    isDay(params.from) &&
    isDay(params.to) &&
    params.from <= params.to &&
    Date.parse(params.to) - Date.parse(params.from) <= 366 * 86_400_000
  ) {
    from = params.from;
    to = params.to;
  }
  const device =
    canTime && (STEP_DEVICES as readonly string[]).includes(params.device ?? "")
      ? (params.device as StepDevice)
      : null;

  const versions = await listStepVersions(supabase, formId);
  const asked = versions.find((v) => v.id === params.version);
  const allVersions = !asked && versions.length > 1;
  let version = asked ?? versions.find((v) => v.live) ?? versions[0] ?? null;
  // Every version's rows, at most this many (each is two queries).
  const allIds = versions.slice(0, ALL_VERSIONS_MAX).map((v) => v.id);
  if (!version) {
    return {
      range,
      from,
      to,
      device,
      versions,
      version,
      allVersions: false,
      report: null,
      locked: false,
      classic: false,
      detail: null,
    };
  }
  await refreshStepStats(formId);
  const reportFor = (v: StepVersion) =>
    getStepReport(supabase, {
      formId,
      versionId: v.id,
      from,
      to,
      device,
      questions: stepQuestions(v.schema, branchNote(v.schema)),
    });
  let full = allVersions
    ? await getStepReport(supabase, {
        formId,
        versionId: allIds,
        from,
        to,
        device,
        questions: stepQuestions(version.schema, branchNote(version.schema)),
      })
    : await reportFor(version);
  // One version, nobody has seen it yet in this range, but they did see
  // an earlier one: open on the newest version with visits, rather than
  // 0 / 0 / 0 beside the overview's numbers (retest HF-41). A version the
  // address asks for is kept as it is.
  if (!allVersions && !params.version && full.views === 0) {
    // The three before it at most: each is a query.
    for (const older of versions.filter((v) => v.id !== version!.id).slice(0, 3)) {
      const report = await reportFor(older);
      if (report.views > 0) {
        version = older;
        full = report;
        break;
      }
    }
  }
  // Starter: the form's numbers and the first two rows, decided here on
  // the server (NF26-29). The callout is kept only when it's about one of
  // those rows, so it gives nothing further away.
  const locked = !canTime;
  const shownRows = locked ? full.questions.slice(0, STARTER_STEP_ROWS) : full.questions;
  const report: StepReport = locked
    ? {
        ...full,
        questions: shownRows,
        callout: shownRows.some((q) => q.id === full.callout?.questionId)
          ? full.callout
          : null,
      }
    : full;

  let detail: StepsData["detail"] = null;
  const step = canTime ? report.questions.find((q) => q.id === params.step) : undefined;
  if (step) {
    const picked = step;
    // "All versions" has no version before it to compare with.
    const older = allVersions
      ? []
      : versions.filter(
          (v) =>
            v.id !== version.id &&
            (v.publishedAt ?? "") < (version.publishedAt ?? "") &&
            v.schema.questions.some((q) => q.id === picked.id),
        );
    const before = older[0] ?? null;
    const [days, previousReport] = await Promise.all([
      getStepDays(supabase, {
        formId,
        versionId: allVersions ? allIds : version.id,
        questionId: picked.id,
        from,
        to,
        device,
      }),
      before && params.compare === "1"
        ? getStepReport(supabase, {
            formId,
            versionId: before.id,
            from,
            to,
            device,
            questions: stepQuestions(before.schema).filter((q) => q.id === picked.id),
          })
        : null,
    ]);
    detail = {
      question: picked,
      days,
      hasPrevious: !!before,
      previous:
        before && previousReport
          ? { version: before, question: previousReport.questions[0] ?? null }
          : null,
    };
  }

  return {
    range,
    from,
    to,
    device,
    versions,
    version,
    allVersions,
    report,
    locked,
    classic: version.schema.meta.layout === "classic",
    detail,
  };
}
