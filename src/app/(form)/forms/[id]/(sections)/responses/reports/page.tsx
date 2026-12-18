import type { Metadata } from "next";
import Link from "next/link";
import { requestNow } from "@/lib/time/now";
import { BarChart3, ChevronLeft } from "lucide-react";
import { loadFormForPage } from "../../../load-form";
import { createAdminClient } from "@/lib/supabase/admin";
import { hasPermission } from "@/domains/workspaces/permissions";
import { getWorkspacePlan } from "@/domains/billing/entitlements";
import { MAX_REPORTS_PER_FORM } from "@/domains/reports/config";
import { FormSectionHeader } from "@/components/forms/form-top-bar";
import { FormPageActions } from "@/components/forms/form-page-actions";
import { EmptyState } from "@/components/shared/empty-state";
import { PlanBadge } from "@/components/shared/plan-badge";
import { Button } from "@/components/ui/button";
import { NewReportButton } from "@/components/reports/new-report-button";

/** A form's results reports (P2 spec 9): Responses → Reports. */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const { form } = await loadFormForPage(id);
  return { title: `${form.title} · Reports` };
}

const ACCESS: Record<string, string> = {
  link: "Anyone with the link",
  password: "Password",
  emails: "Emails on a list",
};

const dateFmt = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

export default async function ReportsPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id: formId } = await params;
  const { supabase, workspace, form, publishState, hasUnpublishedChanges, isLive } =
    await loadFormForPage(formId);
  const canView = await hasPermission(supabase, workspace.id, "view_responses");
  const admin = createAdminClient();
  const { entitlements } = await getWorkspacePlan(admin, workspace.id);
  const { data: reports } = canView
    ? await supabase
        .from("reports")
        .select("id, title, access, revoked_at, expires_at, created_at")
        .eq("form_id", formId)
        .order("created_at", { ascending: true })
    : { data: [] };
  const since = new Date(requestNow() - 7 * 86_400_000).toISOString();
  const views = new Map<string, number>();
  if (reports?.length) {
    const { data } = await supabase
      .from("report_views")
      .select("report_id")
      .in(
        "report_id",
        reports.map((r) => r.id),
      )
      .gte("viewed_at", since)
      .limit(10_000);
    for (const v of data ?? []) views.set(v.report_id, (views.get(v.report_id) ?? 0) + 1);
  }
  const full = (reports?.length ?? 0) >= MAX_REPORTS_PER_FORM;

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
        <h2 className="font-heading text-[20px] font-bold">Reports</h2>
        <span className="grow" />
        {canView && entitlements.shared_reports && !full && (
          <NewReportButton formId={formId} />
        )}
      </div>

      {!canView ? (
        <p className="text-muted-foreground text-sm">
          You don&apos;t have permission to see this form&apos;s responses.
        </p>
      ) : !entitlements.shared_reports ? (
        <section className="bg-card flex flex-col items-start gap-2 rounded-lg border p-5">
          <PlanBadge plan="Pro" />
          <h3 className="font-heading text-[16px] font-bold">
            Share live results with a link
          </h3>
          <p className="text-muted-foreground max-w-[520px] text-[13.5px]">
            Reports show charts and counts for each question to people without a Haikuform
            login: a client, a class or a sponsor. Available on Pro and up.
          </p>
          <Button asChild size="sm">
            <Link href="/settings?tab=plan&plan=pro#upgrade">Upgrade to Pro</Link>
          </Button>
          {(reports?.length ?? 0) > 0 && (
            <p className="text-muted-foreground text-[13px]">
              This form&apos;s {reports!.length} report links are paused until the plan
              comes back.
            </p>
          )}
        </section>
      ) : !reports?.length ? (
        <EmptyState
          icon={BarChart3}
          title="No reports yet"
          description="A report is a live summary of this form's results, with its own link. Names, emails and phone numbers are never shown."
          actions={<NewReportButton formId={formId} />}
        />
      ) : (
        <ul className="flex flex-col gap-2">
          {reports.map((r) => {
            const ended = r.expires_at && Date.parse(r.expires_at) <= requestNow();
            const state = r.revoked_at ? "Link off" : ended ? "Ended" : "Shared";
            return (
              <li key={r.id}>
                <Link
                  href={`/forms/${formId}/responses/reports/${r.id}`}
                  className="fc-focus bg-card hover:bg-hover-wash flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border px-4 py-3"
                >
                  <b className="min-w-0 flex-1 text-[14.5px] break-words">{r.title}</b>
                  <span className="text-muted-foreground text-[13px]">
                    {ACCESS[r.access]}
                  </span>
                  <span className="text-muted-foreground text-[13px]">
                    {views.get(r.id) ?? 0} views in 7 days
                  </span>
                  <span
                    className={
                      state === "Shared"
                        ? "rounded-full bg-[var(--chip-live-bg,#e6f4ea)] px-2 py-0.5 text-[12px] font-semibold"
                        : "bg-muted rounded-full px-2 py-0.5 text-[12px] font-semibold"
                    }
                  >
                    {state}
                  </span>
                  <span className="text-muted-foreground text-[12.5px]">
                    Made {dateFmt.format(new Date(r.created_at))}
                  </span>
                </Link>
              </li>
            );
          })}
          {full && (
            <li className="text-muted-foreground text-[13px]">
              A form can have up to {MAX_REPORTS_PER_FORM} reports.
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
