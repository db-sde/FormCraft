import type { Metadata } from "next";
import Link from "next/link";
import { ChevronLeft } from "lucide-react";
import { requestNow } from "@/lib/time/now";
import { cn } from "cn";
import { loadFormForPage } from "../../../load-form";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasPermission } from "@/domains/workspaces/permissions";
import { canEdit } from "@/domains/workspaces";
import { getWorkspacePlan } from "@/domains/billing/entitlements";
import {
  readRecoverySettings,
  recoveryStats,
  unfinishedList,
} from "@/domains/recovery/server";
import { SKIP_REASONS } from "@/domains/recovery/model";
import { FormSectionHeader } from "@/components/forms/form-top-bar";
import { FormPageActions } from "@/components/forms/form-page-actions";
import { PlanBadge } from "@/components/shared/plan-badge";
import { Button } from "@/components/ui/button";
import { RecoveryChart, UnfinishedTable } from "@/components/responses/recovery-views";
import { formatDateTime } from "@/lib/time/format";
import { reportedViewer } from "@/lib/time/viewer-server";

/** Responses → Recovery (P3 spec 62, screen recover-02): what recovery
 * emails brought back, what was skipped and why, and who left an email
 * without finishing. */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const { form } = await loadFormForPage(id);
  return { title: `${form.title} · Recovery` };
}

const RANGES = [7, 30, 90] as const;

const when = (iso: string, zone: { timeZone: string; locale: string }) =>
  `${formatDateTime(iso, { ...zone, style: "dayMonth" })}, ${formatDateTime(iso, { ...zone, style: "time" })}`;

export default async function RecoveryPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ days?: string }>;
}) {
  const { id: formId } = await params;
  const { days: rawDays } = await searchParams;
  const days = RANGES.find((d) => String(d) === rawDays) ?? 30;
  const { supabase, workspace, form, publishState, hasUnpublishedChanges, isLive } =
    await loadFormForPage(formId);
  const canView = await hasPermission(supabase, workspace.id, "view_responses");
  const admin = createAdminClient();
  const [{ entitlements }, settings, { data: ws }] = await Promise.all([
    getWorkspacePlan(admin, workspace.id),
    readRecoverySettings(admin, formId),
    admin.from("workspaces").select("time_zone").eq("id", workspace.id).single(),
  ]);
  // The viewer's own zone (bug list HF-38); the workspace's until their
  // browser has said.
  const timeZone = ws?.time_zone ?? "UTC";
  const zone = (await reportedViewer()) ?? { timeZone, locale: "en-GB" };
  const now = requestNow();
  const [stats, unfinished] = canView
    ? await Promise.all([
        recoveryStats(admin, formId, {
          from: new Date(now - days * 86_400_000),
          to: new Date(now + 60_000),
          timeZone,
        }),
        unfinishedList(admin, formId),
      ])
    : [null, []];
  const rate = stats && stats.emailed ? (stats.recovered / stats.emailed) * 100 : 0;
  const funnel = stats
    ? ([
        ["Started with an email", stats.started],
        ["Left without submitting", stats.left],
        ["Emailed", stats.emailed],
        ["Opened the link", stats.opened],
        ["Recovered", stats.recovered],
      ] as const)
    : [];
  const skippedTotal = stats?.skipped.reduce((n, s) => n + s.count, 0) ?? 0;

  return (
    <div className="flex flex-col gap-5">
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
      <div className="flex flex-wrap items-center gap-3">
        <Link
          href={`/forms/${formId}/responses`}
          className="fc-focus text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-[13.5px]"
        >
          <ChevronLeft className="size-4" aria-hidden />
          Responses
        </Link>
        <h2 className="font-heading text-[20px] font-bold">Recovery</h2>
        <span className="grow" />
        <nav aria-label="Range" className="flex gap-1">
          {RANGES.map((d) => (
            <Link
              key={d}
              href={`/forms/${formId}/responses/recovery?days=${d}`}
              aria-current={d === days ? "page" : undefined}
              className={cn(
                "fc-focus rounded-full px-3 py-1.5 text-[13px]",
                d === days
                  ? "bg-secondary text-secondary-foreground font-semibold"
                  : "border-input bg-card border",
              )}
            >
              Last {d} days
            </Link>
          ))}
        </nav>
      </div>

      {!canView ? (
        <p className="text-muted-foreground text-sm">
          You don&apos;t have permission to see this form&apos;s responses.
        </p>
      ) : !entitlements.recovery_emails && !stats?.started ? (
        <section className="bg-card flex flex-col items-start gap-2 rounded-lg border p-5">
          <PlanBadge plan="Pro" />
          <h3 className="font-heading text-[16px] font-bold">
            Bring back people who didn&apos;t finish
          </h3>
          <p className="text-muted-foreground max-w-[520px] text-[13.5px]">
            When someone types their email and leaves, we email them a link to finish.
            Available on Pro and up.
          </p>
          <Button asChild size="sm">
            <Link href="/settings?tab=plan&plan=pro#upgrade">Upgrade to Pro</Link>
          </Button>
        </section>
      ) : (
        <>
          {!settings.enabled && (
            <p className="bg-hover-wash rounded-md px-3 py-2.5 text-[13.5px]">
              Recovery emails are off for this form.{" "}
              <Link
                href={`/forms/${formId}/settings?section=recovery`}
                className="font-semibold underline underline-offset-2"
              >
                Turn them on in Settings
              </Link>
            </p>
          )}
          <section
            aria-label="Funnel"
            className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5"
            data-testid="recovery-funnel"
          >
            {funnel.map(([label, value]) => (
              <div key={label} className="bg-card rounded-lg border p-4">
                <div className="text-muted-foreground text-[12.5px]">{label}</div>
                <div className="font-heading mt-1 text-[24px] font-bold tabular-nums">
                  {value.toLocaleString("en")}
                </div>
              </div>
            ))}
          </section>
          <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <section className="bg-card rounded-lg border p-4">
              <h3 className="text-sm font-semibold">
                Emails sent and responses recovered
              </h3>
              <RecoveryChart daily={stats!.daily} />
            </section>
            <div className="flex flex-col gap-4">
              <section
                className="bg-card rounded-lg border p-4"
                data-testid="recovery-rate"
              >
                <h3 className="text-sm font-semibold">Recovery rate</h3>
                <div className="font-heading mt-1 text-[28px] font-bold tabular-nums">
                  {rate.toFixed(1)}%
                </div>
                <p className="text-muted-foreground text-[13px]">
                  {stats!.recovered} recovered of {stats!.emailed} emailed. First reminder{" "}
                  {stats!.firstReminder}, second {stats!.secondReminder}.
                </p>
              </section>
              <section
                className="bg-card rounded-lg border p-4"
                data-testid="recovery-skipped"
              >
                <h3 className="text-sm font-semibold">Skipped · {skippedTotal}</h3>
                {stats!.skipped.length ? (
                  <ul className="mt-2 flex flex-col gap-1 text-[13.5px]">
                    {stats!.skipped.map((s) => (
                      <li key={s.reason} className="flex justify-between gap-3">
                        <span>{SKIP_REASONS[s.reason] ?? s.reason}</span>
                        <span className="tabular-nums">{s.count}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-muted-foreground mt-1 text-[13px]">None.</p>
                )}
              </section>
            </div>
          </div>
          {stats!.recent.length > 0 && (
            <section className="bg-card overflow-x-auto rounded-lg border">
              <table className="w-full text-[13.5px]" data-testid="recovered-list">
                <thead className="text-muted-foreground text-left text-[12.5px]">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Respondent</th>
                    <th className="px-4 py-2.5 font-medium">Came back after</th>
                    <th className="px-4 py-2.5 font-medium">Submitted</th>
                  </tr>
                </thead>
                <tbody>
                  {stats!.recent.map((r, i) => (
                    <tr key={i} className="border-t">
                      <td className="px-4 py-2.5 break-all">{r.email}</td>
                      <td className="px-4 py-2.5">{r.after}</td>
                      <td className="px-4 py-2.5 whitespace-nowrap">
                        {when(r.at, zone)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          )}
          <section className="flex flex-col gap-2">
            <h3 className="font-heading text-[16px] font-bold">
              Unfinished · {unfinished.length}
            </h3>
            <p className="text-muted-foreground text-[13px]">
              People who left their email and haven&apos;t finished. Delete removes their
              answers and files at once, for example when they ask.
            </p>
            <UnfinishedTable
              formId={formId}
              canDelete={canEdit(workspace.role)}
              items={unfinished.map((u) => ({
                ...u,
                lastActive: when(u.lastActiveAt, zone),
              }))}
            />
          </section>
        </>
      )}
    </div>
  );
}
