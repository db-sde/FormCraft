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

type Client = SupabaseClient<Database>;

export const STEP_RANGES = [
  { id: "7d", label: "Last 7 days", days: 7 },
  { id: "30d", label: "Last 30 days", days: 30 },
  { id: "90d", label: "Last 90 days", days: 90 },
] as const;
export type StepRange = (typeof STEP_RANGES)[number];

export type StepsParams = {
  range?: string;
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
  version: StepVersion | null;
  report: StepReport | null;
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
  const to = day(now);
  const from = day(new Date(now.getTime() - (range.days - 1) * 86_400_000));
  const device =
    canTime && (STEP_DEVICES as readonly string[]).includes(params.device ?? "")
      ? (params.device as StepDevice)
      : null;

  const versions = await listStepVersions(supabase, formId);
  const version =
    versions.find((v) => v.id === params.version) ??
    versions.find((v) => v.live) ??
    versions[0] ??
    null;
  if (!version) {
    return {
      range,
      from,
      to,
      device,
      versions,
      version,
      report: null,
      classic: false,
      detail: null,
    };
  }
  const questions = stepQuestions(version.schema, branchNote(version.schema));
  const report = await getStepReport(supabase, {
    formId,
    versionId: version.id,
    from,
    to,
    device,
    questions,
  });

  let detail: StepsData["detail"] = null;
  const picked = canTime ? report.questions.find((q) => q.id === params.step) : undefined;
  if (picked) {
    const older = versions.filter(
      (v) =>
        v.id !== version.id &&
        (v.publishedAt ?? "") < (version.publishedAt ?? "") &&
        v.schema.questions.some((q) => q.id === picked.id),
    );
    const before = older[0] ?? null;
    const [days, previousReport] = await Promise.all([
      getStepDays(supabase, {
        formId,
        versionId: version.id,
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
    report,
    classic: version.schema.meta.layout === "classic",
    detail,
  };
}
