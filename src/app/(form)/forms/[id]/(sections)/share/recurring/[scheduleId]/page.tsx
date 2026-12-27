import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { loadFormForPage } from "../../../../load-form";
import { createAdminClient } from "@/lib/supabase/admin";
import { readableTitle } from "@/domains/logic/recall-pattern";
import { getPublishedSchema } from "@/domains/forms/queries";
import { prefillable } from "@/domains/sources/prefill";
import { listSummaries } from "@/domains/surveys/contacts";
import { inmailQuestion } from "@/domains/surveys/inmail";
import { submitEncryption } from "@/domains/encryption/state";
import { audienceOf, linkBase } from "@/domains/surveys/sends";
import { clockLabel, SendEmail } from "@/domains/surveys/model";
import {
  capWarning,
  dayLabel,
  describeRule,
  MIN_START_AHEAD_MS,
  ScheduleRule,
  trendQuestions,
  upcomingRuns,
  type Ends,
  type ScheduleSettings,
} from "@/domains/surveys/schedule-rules";
import { listWaves, recurringAllowed } from "@/domains/surveys/schedules";
import { ScheduleSetup } from "@/components/surveys/schedule-setup";
import { ScheduleView } from "@/components/surveys/schedule-view";

/** The time the page is drawn at. */
const clock = () => Date.now();

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const { form } = await loadFormForPage(id);
  return { title: `${form.title} · Recurring survey` };
}

/**
 * A recurring survey (P3 spec 42): its settings while a draft or when
 * editing, else its waves and trend (screens recur-01, recur-m1).
 */
export default async function SchedulePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; scheduleId: string }>;
  searchParams: Promise<{ edit?: string }>;
}) {
  const { id: formId, scheduleId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(scheduleId)) notFound();
  const { supabase, workspace, form, viewOnly } = await loadFormForPage(formId);
  // The member's own client: the schedule must be this workspace's form's.
  const { data: sch } = await supabase
    .from("survey_schedules")
    .select("*")
    .eq("id", scheduleId)
    .eq("form_id", formId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  if (!sch) notFound();
  const admin = createAdminClient();
  const email = SendEmail.parse(sch.email);
  const rule = ScheduleRule.safeParse(sch.rule);
  const schema = await getPublishedSchema(supabase, formId).catch(() => null);
  const back = (
    <Link
      href={`/forms/${formId}/share`}
      className="text-muted-foreground hover:text-foreground flex w-fit items-center gap-1 text-sm"
    >
      <ChevronLeft className="size-4" /> Share
    </Link>
  );
  const ends: Ends = sch.ends_on
    ? { kind: "on", date: sch.ends_on }
    : sch.max_waves
      ? { kind: "after", waves: sch.max_waves }
      : { kind: "never" };
  const query = await searchParams;
  const editing =
    !viewOnly &&
    (sch.status === "draft" || (query.edit === "1" && sch.status !== "ended"));

  if (editing) {
    const [lists, base] = await Promise.all([
      listSummaries(supabase, workspace.id),
      linkBase(admin, workspace.id),
    ]);
    const settings: ScheduleSettings = {
      name: sch.name,
      listId: sch.list_id,
      rule: rule.success ? rule.data : { every: "month", nth: 1, weekday: 2, time: 600 },
      startsOn: sch.starts_on,
      ends,
      skipRecentDays: sch.skip_recent_days,
      linkDays: (sch.link_days as 7 | 14 | 30 | null) ?? null,
      trendQuestionId: sch.trend_question_id,
      email,
    };
    return (
      <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-4 px-4 py-6">
        {sch.status === "draft" ? (
          back
        ) : (
          <Link
            href={`/forms/${formId}/share/recurring/${sch.id}`}
            className="text-muted-foreground hover:text-foreground flex w-fit items-center gap-1 text-sm"
          >
            <ChevronLeft className="size-4" /> {sch.name}
          </Link>
        )}
        <ScheduleSetup
          formId={formId}
          formTitle={form.title}
          schedule={{
            id: sch.id,
            status: sch.status,
            wavesSent: sch.waves_sent,
            timeZone: sch.time_zone,
            settings,
          }}
          lists={lists.map((l) => ({
            id: l.id,
            name: l.name,
            size: l.size,
            fieldNames: l.fieldNames,
          }))}
          hidden={(schema?.hiddenFields ?? []).map((h) => h.name)}
          questions={(schema?.questions ?? [])
            .filter((q) => prefillable(q))
            .map((q) => ({
              id: q.id,
              label: readableTitle(q.label, schema?.questions ?? [], "Untitled question"),
            }))}
          trendQuestions={schema ? trendQuestions(schema) : []}
          firstQuestion={
            schema
              ? inmailQuestion(
                  schema,
                  // An encrypted first question stays on the form (P3 spec 38).
                  (await submitEncryption(admin, formId, schema)).encryptedIds,
                )
              : { reason: "Publish the form to put its first question in the email." }
          }
          formUrl={`${base}/f/${form.slug}`}
          canEdit={!viewOnly}
        />
      </div>
    );
  }

  const now = clock();
  const [waves, list, allowed] = await Promise.all([
    listWaves(admin, sch.id, now),
    sch.list_id
      ? supabase
          .from("contact_lists")
          .select("id, name")
          .eq("id", sch.list_id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    recurringAllowed(admin, workspace.id),
  ]);
  const listSize = list.data
    ? await audienceOf(admin, list.data.id).catch(() => null)
    : null;
  const tz = sch.time_zone;
  const options = {
    startsOn: sch.starts_on,
    endsOn: sch.ends_on,
    maxWaves: sch.max_waves,
    wavesSent: sch.waves_sent,
  };
  const upcoming =
    rule.success && sch.status === "active" && sch.next_run_at
      ? [
          Date.parse(sch.next_run_at),
          ...upcomingRuns(rule.data, tz, Date.parse(sch.next_run_at), 2, {
            ...options,
            wavesSent: sch.waves_sent + 1,
          }),
        ]
      : [];
  const resumeAt =
    rule.success && sch.status === "paused"
      ? (upcomingRuns(rule.data, tz, now + MIN_START_AHEAD_MS, 1, options)[0] ?? null)
      : null;
  const trendQ = schema?.questions.find((q) => q.id === sch.trend_question_id) ?? null;
  const time = rule.success ? rule.data.time : 600;
  const settings: [string, string][] = [
    [
      "List",
      list.data
        ? `${list.data.name} · ${(listSize?.total ?? 0).toLocaleString("en-US")} contacts`
        : "None",
    ],
    ["How often", rule.success ? describeRule(rule.data) : "Check the schedule"],
    ["Time", `${clockLabel(time)}, ${tz}`],
    ["Starts", dayLabel(Date.parse(`${sch.starts_on}T12:00:00Z`), "UTC")],
    [
      "Ends",
      ends.kind === "never"
        ? "Never"
        : ends.kind === "on"
          ? dayLabel(Date.parse(`${ends.date}T12:00:00Z`), "UTC")
          : `After ${ends.waves} waves`,
    ],
    [
      "Skip people who answered recently",
      sch.skip_recent_days ? `Yes, in the last ${sch.skip_recent_days} days` : "No",
    ],
    [
      "Reminders",
      email.reminders.length
        ? `${email.reminders.length}, after ${email.reminders.map((r) => r.days).join(" and ")} days`
        : "None",
    ],
    [
      "Each wave's links close",
      sch.link_days
        ? `After ${sch.link_days} days, or when the next wave starts`
        : "When the next wave starts",
    ],
    ["Trend question", trendQ ? trendQ.label || "Untitled question" : "None"],
    ["First question in the email", email.inmail.on ? "On" : "Off"],
  ];
  const warning =
    upcoming.length >= 2 && listSize
      ? capWarning({
          waveNo: sch.waves_sent + 1,
          reach: listSize.reach,
          cap: allowed.ctx.cap,
          daysApart: Math.floor((upcoming[1]! - upcoming[0]!) / 86_400_000),
        })
      : null;
  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-4 px-4 py-6">
      {back}
      <ScheduleView
        formId={formId}
        formTitle={form.title}
        schedule={{
          id: sch.id,
          name: sch.name,
          status: sch.status,
          pausedReason: sch.paused_reason,
          missedNote: sch.missed_note,
          timeZone: tz,
          time,
          upcoming,
          resumeAt,
          settings,
        }}
        waves={waves}
        trend={{
          kind: (sch.trend_kind as "nps" | "average" | "choice" | null) ?? null,
          label: trendQ?.label ?? null,
          options:
            trendQ && trendQ.type === "single_select"
              ? trendQ.settings.options.map((o) => ({ id: o.id, label: o.label }))
              : [],
          missing: Boolean(sch.trend_question_id && schema && !trendQ),
        }}
        capWarning={warning}
        skipDays={sch.skip_recent_days}
        linksCloseOnNext={!sch.link_days}
        canEdit={!viewOnly}
      />
    </div>
  );
}
