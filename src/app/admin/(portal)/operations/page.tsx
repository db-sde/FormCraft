import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { adminCall, requireStaff } from "@/lib/admin/staff";
import { VIEWER_COOKIE, parseViewer } from "@/lib/time/viewer";
import { getBackupStatus } from "@/domains/observability/backups";
import { count, plural } from "@/lib/admin/format";
import { cronInWords, jobName } from "@/lib/admin/cron";
import {
  healthChecks,
  isOneOff,
  overdueDrillAlert,
  restoreDrillDue,
  type Alert,
  type OpsHealth,
  type OpsJobs,
} from "@/lib/admin/health";
import { AdminTime } from "@/components/admin/admin-time";
import {
  Card,
  Empty,
  PageHead,
  Pill,
  SectionTitle,
  buttonClass,
  stack,
  td,
  th,
} from "@/components/admin/ui";
import { SentryTest } from "./sentry-test";
import { FeatureFlags, type FlagRow, type OverrideRow } from "./feature-flags";
import { ItWasMe, RecordDrill } from "./ops-dialogs";
import { DRILL_LABEL } from "./labels";
import { cn } from "cn";

export const metadata: Metadata = { title: "Operations" };

type Health = OpsHealth & {
  failing_endpoints: {
    endpoint_id: string;
    kind: string;
    form_title: string;
    workspace_name: string;
    workspace_id: string;
    failures: number;
    last_error: string | null;
  }[];
  restore_tests: {
    tested_at: string;
    backup_time: string | null;
    restored_to: string;
    checks: string;
    evidence_url: string | null;
    succeeded: boolean;
  }[];
};

type Drill = {
  id: number;
  kind: string;
  ran_at: string;
  scenario: string;
  outcome: string;
  succeeded: boolean;
  follow_ups: string | null;
  recorded_by: string | null;
};

function duration(ms: number | null): string {
  if (ms === null) return "";
  if (ms < 1000) return `${Math.max(1, Math.round(ms))} ms`;
  if (ms < 60_000) return `${Math.round(ms / 1000)} s`;
  return `${Math.round(ms / 60_000)} min`;
}

/** Operations (admin handoff §5.6): health in a glance, alerts to act on,
 * emergency switches, scheduled jobs in words, backups and drills. */
export default async function OperationsPage() {
  const { staff } = await requireStaff("ops.read");
  const canRecord = staff.permissions.includes("ops.record");
  const viewer = parseViewer((await cookies()).get(VIEWER_COOKIE)?.value) ?? {
    timeZone: "UTC",
    locale: "en-US",
  };
  const [health, jobs, alertData, backups, drills, flagData] = await Promise.all([
    adminCall<Health>("admin_ops_health"),
    adminCall<OpsJobs>("admin_ops_jobs"),
    adminCall<{ alerts: Alert[] }>("admin_open_alerts"),
    getBackupStatus(),
    adminCall<{ drills: Drill[] }>("admin_list_drills"),
    adminCall<{ flags: FlagRow[]; overrides: OverrideRow[] }>("admin_list_feature_flags"),
  ]);
  const lastRestore = health.ok ? health.restore_tests[0] : undefined;
  // Past due: said, and raised with the alerts (retest HF-95).
  const { due: nextDrillDue, overdue: drillOverdue } = restoreDrillDue(lastRestore);
  const alerts: Alert[] = [
    ...(drillOverdue ? [overdueDrillAlert(nextDrillDue!)] : []),
    ...(alertData.ok ? alertData.alerts : []),
  ];
  const checks = healthChecks(health.ok ? health : null, jobs.ok ? jobs : null, alerts);
  const toCheck = checks.filter((c) => c.degraded).length + alerts.length;

  return (
    <>
      <PageHead
        crumbs={[{ label: "Platform" }, { label: "Operations" }]}
        title="Operations"
        subtitle={
          toCheck === 0
            ? "Everything is running."
            : `${checks.some((c) => c.tone === "bad") ? "Something needs attention." : "Everything is running."} ${plural(toCheck, "thing")} to check.`
        }
      />

      <section
        aria-label="System health"
        className="grid grid-cols-2 gap-4 max-[820px]:hidden md:grid-cols-3 xl:grid-cols-6"
      >
        {checks.map((c) => (
          <Card key={c.key} className="flex flex-col gap-2 p-4">
            <span className="text-[13px] font-bold text-[#5E626B]">{c.label}</span>
            <Pill tone={c.tone} className="self-start">
              {c.state}
            </Pill>
            <span className="text-[13px] text-[#3D4048]">{c.detail}</span>
          </Card>
        ))}
      </section>

      <section
        id="alerts"
        aria-labelledby="alerts-title"
        className="flex scroll-mt-24 flex-col gap-3"
      >
        <SectionTitle id="alerts-title">Alerts</SectionTitle>
        {!alertData.ok ? (
          <Card>
            <Empty>Couldn&apos;t load alerts. Refresh to try again.</Empty>
          </Card>
        ) : alerts.length === 0 ? (
          <Card className="p-5 text-sm text-[#3D4048]">
            No open alerts. Checks run every 5 minutes; owners and admins are emailed.
          </Card>
        ) : (
          <ul className="flex flex-col gap-3">
            {alerts.map((a) => (
              <li
                key={a.id}
                className={cn(
                  "flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[12px] border px-[18px] py-3.5",
                  a.severity === "critical"
                    ? "border-[#B42318] bg-[#FEF5F3]"
                    : "border-[#E0A100] bg-[#FFF8E6]",
                )}
              >
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <b className="text-sm">
                    {a.severity === "critical"
                      ? "Critical"
                      : a.severity === "warning"
                        ? "Warning"
                        : "Notice"}
                  </b>
                  <span className="text-sm [overflow-wrap:anywhere]">{a.message}</span>
                  <span className="text-[13px] text-[#5E626B]">
                    Since <AdminTime iso={a.first_seen_at} mode="day" />
                    {a.seen > 1 ? `, seen ${count(a.seen)} times` : ""}
                  </span>
                </div>
                {isOneOff(a.kind) ? (
                  canRecord && <ItWasMe id={a.id} what={a.message} />
                ) : (
                  <span className="text-[13px] text-[#5E626B]">
                    Closes on its own once fixed.
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Phones (P1-10): alerts first, then health as rows. */}
      <Card
        as="section"
        aria-labelledby="health-phone"
        className="overflow-hidden min-[820px]:hidden"
      >
        <SectionTitle id="health-phone" className="px-4 pt-4 pb-1">
          System health
        </SectionTitle>
        <ul>
          {checks.map((c) => (
            <li
              key={c.key}
              className="flex items-start justify-between gap-3 border-b border-[#E6E3DD] px-4 py-3 last:border-b-0"
            >
              <span className="flex min-w-0 flex-col gap-0.5">
                <b className="text-sm font-medium">{c.label}</b>
                <span className="text-[13px] text-[#5E626B]">{c.detail}</span>
              </span>
              <Pill tone={c.tone}>{c.state}</Pill>
            </li>
          ))}
        </ul>
      </Card>

      {flagData.ok ? (
        <FeatureFlags
          flags={flagData.flags}
          overrides={flagData.overrides}
          canChange={canRecord}
        />
      ) : (
        <Card>
          <Empty>Couldn&apos;t load the feature switches.</Empty>
        </Card>
      )}

      <Card as="section" aria-labelledby="jobs" className="overflow-hidden">
        <SectionTitle id="jobs" className="scroll-mt-24 px-5 pt-5 pb-2">
          Scheduled jobs
        </SectionTitle>
        {!jobs.ok ? (
          <Empty>Couldn&apos;t load the jobs.</Empty>
        ) : jobs.jobs.length === 0 ? (
          <Empty>
            No scheduled jobs here. The database scheduler runs them on the live site.
          </Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className={cn("w-full min-w-[640px] border-collapse", stack.table)}>
              <thead className={stack.head}>
                <tr>
                  <th className={th}>Job</th>
                  <th className={th}>Runs</th>
                  <th className={th}>Last run</th>
                  <th className={th}>Result</th>
                </tr>
              </thead>
              <tbody className={stack.body}>
                {jobs.jobs.map((j) => {
                  const failed = j.last_status === "failed";
                  const slow = !failed && j.last_ms !== null && j.last_ms > 60_000;
                  return (
                    <tr key={j.name} className={stack.row}>
                      <td
                        className={cn(td, stack.cell, "font-medium max-[820px]:order-1")}
                      >
                        {jobName(j.name)}
                      </td>
                      <td
                        className={cn(
                          td,
                          stack.cell,
                          stack.full,
                          "max-[820px]:order-3 max-[820px]:text-[13px]",
                        )}
                      >
                        <span title={`Schedule: ${j.schedule} (UTC)`}>
                          {j.active
                            ? cronInWords(j.schedule, viewer.timeZone, viewer.locale)
                            : "Paused"}
                        </span>
                      </td>
                      <td
                        className={cn(
                          td,
                          stack.cell,
                          stack.full,
                          "text-[#3D4048] max-[820px]:order-4 max-[820px]:text-[13px]",
                        )}
                      >
                        <span className={stack.label}>Last run </span>
                        {j.last_start ? (
                          <AdminTime iso={j.last_start} mode="day" />
                        ) : (
                          "Not yet"
                        )}
                      </td>
                      <td className={cn(td, stack.cell, "max-[820px]:order-2")}>
                        {j.last_status === null ? (
                          <span className="text-[#5E626B]">None yet</span>
                        ) : (
                          <Pill tone={failed ? "bad" : slow ? "warn" : "good"}>
                            {failed
                              ? "Failed"
                              : j.last_status === "running"
                                ? "Running"
                                : `${slow ? "Slow" : "Done"} in ${duration(j.last_ms)}`}
                          </Pill>
                        )}
                        {j.failed_24h > 0 && !failed && (
                          <span className="ml-2 text-[13px] text-[#B42318]">
                            Failed {plural(j.failed_24h, "time")} today
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      {health.ok && health.failing_endpoints.length > 0 && (
        <Card as="section" aria-labelledby="failing" className="flex flex-col gap-2 p-5">
          <SectionTitle id="failing" className="scroll-mt-24 text-base">
            Failing webhooks, last day
          </SectionTitle>
          <ul className="flex flex-col text-sm">
            {health.failing_endpoints.map((e) => (
              <li
                key={e.endpoint_id}
                className="border-b border-[#E6E3DD] py-2 [overflow-wrap:anywhere] last:border-b-0"
              >
                <b>{plural(e.failures, "failure")}</b> sending “{e.form_title}” to{" "}
                {e.kind} in{" "}
                <Link
                  className="hk-focus rounded-xs underline"
                  href={`/admin/customers/${e.workspace_id}`}
                >
                  {e.workspace_name}
                </Link>
                {e.last_error && (
                  <div className="text-[13px] text-[#5E626B]">
                    Last error: {e.last_error}
                  </div>
                )}
              </li>
            ))}
          </ul>
          <p className="text-[13px] text-[#5E626B]">
            Failed deliveries retry for about a day; the response&apos;s timeline can send
            one again.
          </p>
        </Card>
      )}

      <Card as="section" aria-labelledby="backups" className="flex flex-col gap-4 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-1">
            <SectionTitle id="backups" className="scroll-mt-24">
              Backups and restore drills
            </SectionTitle>
            <p className="max-w-[70ch] text-sm text-[#3D4048]">
              {!backups.configured ? (
                "Backup status isn't connected yet; see the setup guide."
              ) : !backups.ok ? (
                `Couldn't check backups: ${backups.error}.`
              ) : backups.latestBackupAt ? (
                <>
                  Last backup <AdminTime iso={backups.latestBackupAt} mode="day" />
                  {backups.pitrEnabled ? ", with point-in-time recovery on" : ""}.
                  {backups.stale ? " Nothing recent: check the database plan." : ""}
                </>
              ) : (
                "No backups found."
              )}{" "}
              {lastRestore ? (
                <>
                  Last restore drill <AdminTime iso={lastRestore.tested_at} mode="date" />
                  {lastRestore.succeeded ? "" : " (it failed)"}.{" "}
                  {drillOverdue ? "Overdue since " : "Next one due "}
                  {nextDrillDue && <AdminTime iso={nextDrillDue} mode="date" />}.
                </>
              ) : (
                "No restore drill recorded yet."
              )}
            </p>
          </div>
          <span className="flex flex-wrap gap-2.5">
            <Link href="/admin/operations/setup" className={buttonClass()}>
              Setup guide
            </Link>
            {canRecord && <RecordDrill />}
          </span>
        </div>
        {drills.ok &&
          (drills.drills.length > 0 ||
            (health.ok && health.restore_tests.length > 0)) && (
            <details className="group">
              <summary className="hk-focus inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-[12px] text-sm font-bold">
                Past drills
                <span aria-hidden className="text-[#5E626B] group-open:rotate-180">
                  ▾
                </span>
              </summary>
              <ul className="mt-2 flex flex-col text-sm">
                {[
                  ...(health.ok ? health.restore_tests : []).map((t) => ({
                    key: `r-${t.tested_at}`,
                    at: t.tested_at,
                    label: "Restore from a backup",
                    ok: t.succeeded,
                    text: `Into ${t.restored_to}. Checked: ${t.checks}`,
                    by: null as string | null,
                  })),
                  ...drills.drills.map((d) => ({
                    key: `d-${d.id}`,
                    at: d.ran_at,
                    label: DRILL_LABEL[d.kind] ?? d.kind,
                    ok: d.succeeded,
                    text: `${d.scenario} → ${d.outcome}${d.follow_ups ? ` Follow-ups: ${d.follow_ups}` : ""}`,
                    by: d.recorded_by,
                  })),
                ]
                  .sort((a, b) => b.at.localeCompare(a.at))
                  .map((d) => (
                    <li
                      key={d.key}
                      className="flex flex-col gap-0.5 border-b border-[#E6E3DD] py-2.5 last:border-b-0"
                    >
                      <span className="flex flex-wrap items-center gap-2">
                        <b>{d.label}</b>
                        <Pill tone={d.ok ? "good" : "warn"}>
                          {d.ok ? "Worked" : "Needs work"}
                        </Pill>
                        <span className="text-[13px] text-[#5E626B]">
                          <AdminTime iso={d.at} mode="date" />
                          {d.by ? ` · ${d.by}` : ""}
                        </span>
                      </span>
                      <span className="text-[13px] [overflow-wrap:anywhere] text-[#3D4048]">
                        {d.text}
                      </span>
                    </li>
                  ))}
              </ul>
            </details>
          )}
      </Card>

      {canRecord && (
        <SentryTest configured={Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN)} />
      )}
    </>
  );
}
