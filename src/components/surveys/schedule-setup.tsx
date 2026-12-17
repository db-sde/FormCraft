"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Play, Send, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { confirmDialog } from "@/components/ui/confirm";
import { toast } from "@/lib/toast";
import { clockLabel, localParts, type SendEmail } from "@/domains/surveys/model";
import {
  capWarning,
  describeRuns,
  MIN_START_AHEAD_MS,
  NTH_LABELS,
  upcomingRuns,
  WEEKDAYS,
  type Ends,
  type ScheduleRule,
  type ScheduleSettings,
} from "@/domains/surveys/schedule-rules";
import {
  saveScheduleAction,
  scheduleAction,
  scheduleAudienceAction,
  startScheduleAction,
  testScheduleAction,
} from "@/app/(form)/forms/[id]/(sections)/share/recurring/actions";
import type { FirstQuestion } from "./inmail-panel";
import {
  EmailPreviewCard,
  EmailSections,
  Field,
  RemindersSection,
  Section,
  selectClass as select,
} from "./email-step";

type ListChoice = { id: string; name: string; size: number; fieldNames: string[] };

export type ScheduleDraft = {
  id: string;
  status: string;
  wavesSent: number;
  timeZone: string;
  settings: ScheduleSettings;
};

/**
 * A recurring survey's settings (P3 spec 42): who, how often, when it
 * ends, who is skipped, when links close, the trend question, and the
 * same email step as a one-off send.
 */
export function ScheduleSetup({
  formId,
  formTitle,
  schedule,
  lists,
  hidden,
  questions,
  trendQuestions,
  firstQuestion,
  formUrl,
  canEdit,
}: {
  formId: string;
  formTitle: string;
  schedule: ScheduleDraft;
  lists: ListChoice[];
  hidden: string[];
  questions: { id: string; label: string }[];
  trendQuestions: { id: string; label: string }[];
  firstQuestion: FirstQuestion;
  formUrl: string;
  canEdit: boolean;
}) {
  const router = useRouter();
  const s0 = schedule.settings;
  const [name, setName] = useState(s0.name);
  const [listId, setListId] = useState(s0.listId ?? lists[0]?.id ?? "");
  const [rule, setRule] = useState<ScheduleRule>(s0.rule);
  const [startsOn, setStartsOn] = useState(s0.startsOn);
  const [ends, setEnds] = useState<Ends>(s0.ends);
  const [skipOn, setSkipOn] = useState(s0.skipRecentDays !== null);
  const [skipDays, setSkipDays] = useState(s0.skipRecentDays ?? 30);
  const [linkDays, setLinkDays] = useState<7 | 14 | 30 | null>(s0.linkDays);
  const [trend, setTrend] = useState(s0.trendQuestionId ?? "");
  const [email, setEmail] = useState<SendEmail>(s0.email);
  const [audience, setAudience] = useState<{
    audience: string;
    reach: number;
    cap: number | null;
  } | null>(null);
  const [busy, start] = useTransition();
  // When the page opened: the dates shown count from here.
  const [now] = useState(() => Date.now());
  const tz = schedule.timeZone;
  const list = lists.find((l) => l.id === listId) ?? null;
  const draft = schedule.status === "draft";
  const today = localParts(now, tz).date;

  useEffect(() => {
    if (!listId) return;
    let live = true;
    scheduleAudienceAction(formId, listId).then((r) => {
      if (live && r.ok) setAudience(r);
    });
    return () => {
      live = false;
    };
  }, [formId, listId]);

  const runs = useMemo(() => {
    try {
      return upcomingRuns(rule, tz, now + MIN_START_AHEAD_MS, 3, {
        startsOn,
        endsOn: ends.kind === "on" ? ends.date : null,
        maxWaves: ends.kind === "after" ? ends.waves : null,
        wavesSent: schedule.wavesSent,
      });
    } catch {
      return [];
    }
  }, [now, rule, tz, startsOn, ends, schedule.wavesSent]);

  const warning =
    audience && runs.length >= 2
      ? capWarning({
          waveNo: schedule.wavesSent + 1,
          reach: audience.reach,
          cap: audience.cap,
          daysApart: Math.floor((runs[1]! - runs[0]!) / 86_400_000),
        })
      : null;

  const settings = (): ScheduleSettings => ({
    name: name.trim(),
    listId: listId || null,
    rule,
    startsOn,
    ends,
    skipRecentDays: skipOn ? skipDays : null,
    linkDays,
    trendQuestionId: trend || null,
    email,
  });

  const save = async (quiet = false) => {
    const r = await saveScheduleAction(formId, schedule.id, settings());
    if (!r.ok) {
      toast.error(r.message);
      return false;
    }
    if (!quiet) toast.success("Saved.");
    return true;
  };

  const monthly = rule.every !== "week";
  const byDay = rule.day !== undefined;

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">
          {draft ? `Send ${formTitle} on a schedule` : `Edit ${s0.name}`}
        </h1>
        <p className="text-muted-foreground text-sm">
          Each run is a wave. Everyone gets their own link per wave, and you see how the
          answers move from one wave to the next.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="flex flex-col gap-5">
          <Section title="Who gets it">
            <Field label="Name (only you see it)">
              <Input
                value={name}
                maxLength={80}
                onChange={(e) => setName(e.target.value)}
                data-testid="schedule-name"
              />
            </Field>
            {lists.length ? (
              <Field label="List">
                <select
                  className={select}
                  value={listId}
                  onChange={(e) => setListId(e.target.value)}
                  data-testid="schedule-list"
                >
                  {lists.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name} ({l.size.toLocaleString("en-US")})
                    </option>
                  ))}
                </select>
              </Field>
            ) : (
              <p className="text-muted-foreground text-sm">
                No lists yet.{" "}
                <Link href="/contacts" className="underline">
                  Add contacts
                </Link>{" "}
                first.
              </p>
            )}
            {audience && (
              <p className="text-sm font-medium" data-testid="schedule-audience">
                {audience.audience}
              </p>
            )}
            <p className="text-muted-foreground text-xs">
              The list is read again at the start of each wave, so new contacts join the
              next one.
            </p>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <label className="flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={skipOn}
                  onChange={(e) => setSkipOn(e.target.checked)}
                  data-testid="schedule-skip"
                />
                Skip people who answered in the last
              </label>
              <Input
                type="number"
                min={7}
                max={365}
                className="w-20"
                disabled={!skipOn}
                value={skipDays}
                aria-label="Days"
                onChange={(e) =>
                  setSkipDays(Math.max(7, Math.min(365, Number(e.target.value) || 7)))
                }
                data-testid="schedule-skip-days"
              />
              days
            </div>
            <p className="text-muted-foreground -mt-2 text-xs">
              Counts answers to any wave, and any send of this form.
            </p>
          </Section>

          <Section title="How often">
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Every">
                <select
                  className={select}
                  value={rule.every}
                  data-testid="schedule-every"
                  onChange={(e) => {
                    const every = e.target.value as ScheduleRule["every"];
                    setRule(
                      every === "week"
                        ? { every, weekday: rule.weekday ?? 2, time: rule.time }
                        : {
                            every,
                            time: rule.time,
                            ...(rule.day !== undefined
                              ? { day: rule.day }
                              : { nth: rule.nth ?? 1, weekday: rule.weekday ?? 2 }),
                          },
                    );
                  }}
                >
                  <option value="week">Week</option>
                  <option value="month">Month</option>
                  <option value="quarter">Quarter</option>
                </select>
              </Field>
              {!monthly && (
                <Field label="On">
                  <select
                    className={select}
                    value={rule.weekday ?? 1}
                    onChange={(e) =>
                      setRule({ ...rule, weekday: Number(e.target.value) })
                    }
                    aria-label="Day of the week"
                  >
                    {WEEKDAYS.map((d, i) => (
                      <option key={d} value={i}>
                        {d}
                      </option>
                    ))}
                  </select>
                </Field>
              )}
              <Field label="Time">
                <select
                  className={select}
                  value={rule.time}
                  onChange={(e) => setRule({ ...rule, time: Number(e.target.value) })}
                  data-testid="schedule-time"
                >
                  {Array.from({ length: 96 }, (_, i) => i * 15).map((m) => (
                    <option key={m} value={m}>
                      {clockLabel(m)}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            {monthly && (
              <div className="flex flex-col gap-2 text-sm">
                {rule.every === "quarter" && (
                  <p className="text-muted-foreground text-xs">
                    In the first month of each quarter: January, April, July and October.
                  </p>
                )}
                <label className="flex flex-wrap items-center gap-2">
                  <input
                    type="radio"
                    name="monthly"
                    checked={byDay}
                    onChange={() =>
                      setRule({ every: rule.every, time: rule.time, day: rule.day ?? 1 })
                    }
                  />
                  Day
                  <select
                    className={select}
                    disabled={!byDay}
                    value={rule.day ?? 1}
                    aria-label="Day of the month"
                    onChange={(e) =>
                      setRule({
                        every: rule.every,
                        time: rule.time,
                        day: Number(e.target.value),
                      })
                    }
                  >
                    {Array.from({ length: 28 }, (_, i) => i + 1).map((d) => (
                      <option key={d} value={d}>
                        {d}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="flex flex-wrap items-center gap-2">
                  <input
                    type="radio"
                    name="monthly"
                    checked={!byDay}
                    onChange={() =>
                      setRule({ every: rule.every, time: rule.time, nth: 1, weekday: 2 })
                    }
                  />
                  The
                  <select
                    className={select}
                    disabled={byDay}
                    value={rule.nth ?? 1}
                    aria-label="Which week"
                    onChange={(e) => setRule({ ...rule, nth: Number(e.target.value) })}
                  >
                    {[1, 2, 3, 4, -1].map((n) => (
                      <option key={n} value={n}>
                        {NTH_LABELS[String(n)]}
                      </option>
                    ))}
                  </select>
                  <select
                    className={select}
                    disabled={byDay}
                    value={rule.weekday ?? 2}
                    aria-label="Weekday"
                    onChange={(e) =>
                      setRule({ ...rule, weekday: Number(e.target.value) })
                    }
                  >
                    {WEEKDAYS.map((d, i) => (
                      <option key={d} value={i}>
                        {d}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Starts">
                <Input
                  type="date"
                  value={startsOn}
                  min={today}
                  onChange={(e) => setStartsOn(e.target.value)}
                  data-testid="schedule-starts"
                />
              </Field>
              <Field label="Ends">
                <select
                  className={select}
                  value={ends.kind}
                  data-testid="schedule-ends"
                  onChange={(e) => {
                    const kind = e.target.value as Ends["kind"];
                    setEnds(
                      kind === "never"
                        ? { kind }
                        : kind === "on"
                          ? { kind, date: startsOn }
                          : { kind, waves: Math.max(12, schedule.wavesSent + 1) },
                    );
                  }}
                >
                  <option value="never">Never</option>
                  <option value="on">On a date</option>
                  <option value="after">After a number of waves</option>
                </select>
              </Field>
              {ends.kind === "on" && (
                <Field label="Last date">
                  <Input
                    type="date"
                    value={ends.date}
                    min={startsOn}
                    onChange={(e) => setEnds({ kind: "on", date: e.target.value })}
                  />
                </Field>
              )}
              {ends.kind === "after" && (
                <Field label="Waves">
                  <Input
                    type="number"
                    min={2}
                    max={52}
                    className="w-24"
                    value={ends.waves}
                    onChange={(e) =>
                      setEnds({
                        kind: "after",
                        waves: Math.max(2, Math.min(52, Number(e.target.value) || 2)),
                      })
                    }
                  />
                </Field>
              )}
            </div>
            <p className="text-muted-foreground text-xs">Times are in {tz}.</p>
            <p className="text-sm font-medium" data-testid="schedule-runs">
              {describeRuns(runs, tz, rule.time)}
            </p>
            {warning && (
              <p
                className="rounded-sm border border-[var(--alert-warning-border)] bg-[var(--alert-warning-bg)] px-3 py-2 text-sm text-[var(--alert-warning-fg)]"
                data-testid="schedule-cap-warning"
              >
                {warning}
              </p>
            )}
          </Section>

          <Section title="Each wave's links close">
            <select
              className={select}
              value={linkDays ?? ""}
              data-testid="schedule-link-days"
              onChange={(e) =>
                setLinkDays(
                  e.target.value ? (Number(e.target.value) as 7 | 14 | 30) : null,
                )
              }
            >
              <option value="">When the next wave starts</option>
              <option value="7">After 7 days, if sooner</option>
              <option value="14">After 14 days, if sooner</option>
              <option value="30">After 30 days, if sooner</option>
            </select>
          </Section>

          <Section
            title="Trend question"
            hint="Followed from wave to wave: NPS for a 0 to 10 scale, the average for a rating, each option's share for a single choice."
          >
            {trendQuestions.length ? (
              <select
                className={select}
                value={trend}
                onChange={(e) => setTrend(e.target.value)}
                data-testid="schedule-trend"
              >
                <option value="">No trend</option>
                {trendQuestions.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.label}
                  </option>
                ))}
              </select>
            ) : (
              <p className="text-muted-foreground text-sm">
                Add an opinion scale, rating or single choice question to follow a trend.
              </p>
            )}
          </Section>

          <EmailSections
            email={email}
            onChange={setEmail}
            fieldNames={list?.fieldNames ?? []}
            hidden={hidden}
            questions={questions}
            firstQuestion={firstQuestion}
            formUrl={formUrl}
          />

          <RemindersSection
            email={email}
            onChange={setEmail}
            hint="Only to people who haven't completed it, counted from their own invite. A reminder never goes out after the next wave has started."
          />
        </div>

        <aside className="flex flex-col gap-4 lg:sticky lg:top-4 lg:self-start">
          <EmailPreviewCard email={email} firstQuestion={firstQuestion} />
          {canEdit && (
            <div className="border-border flex flex-col gap-2 rounded-md border p-4">
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() =>
                  start(async () => {
                    if (!(await save(true))) return;
                    const r = await testScheduleAction(formId, schedule.id);
                    if (!r.ok) toast.error(r.message);
                    else toast.success(`Test sent to ${r.to}.`);
                  })
                }
              >
                <Send /> Send me a test
              </Button>
              <Button
                variant={draft ? "outline" : "default"}
                size="sm"
                disabled={busy}
                data-testid="schedule-save"
                onClick={() =>
                  start(async () => {
                    if (!(await save(draft))) return;
                    if (draft) toast.success("Draft saved.");
                    else router.push(`/forms/${formId}/share/recurring/${schedule.id}`);
                    router.refresh();
                  })
                }
              >
                {draft ? "Save draft" : "Save changes"}
              </Button>
              {draft && (
                <Button
                  size="sm"
                  disabled={busy || !listId || runs.length === 0}
                  data-testid="schedule-start"
                  onClick={() =>
                    start(async () => {
                      if (!(await save(true))) return;
                      const ok = await confirmDialog({
                        title: "Turn on this schedule?",
                        description: describeRuns(runs, tz, rule.time),
                        confirmLabel: "Turn on",
                      });
                      if (!ok) return;
                      const r = await startScheduleAction(formId, schedule.id);
                      if (!r.ok) return void toast.error(r.message);
                      toast.success("The schedule is on.");
                      router.refresh();
                    })
                  }
                >
                  <Play /> Turn on
                </Button>
              )}
              {draft && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={async () => {
                    const ok = await confirmDialog({
                      title: "Delete this draft?",
                      confirmLabel: "Delete",
                      destructive: true,
                    });
                    if (ok)
                      start(async () => {
                        const r = await scheduleAction(formId, schedule.id, "delete");
                        if (r && !r.ok) toast.error(r.message);
                      });
                  }}
                >
                  <Trash2 /> Delete draft
                </Button>
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
