import type { Metadata } from "next";
import { countOf } from "@/lib/format/count";
import Link from "next/link";
import { requestNow } from "@/lib/time/now";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { loadFormForPage } from "../../../../load-form";
import { createAdminClient } from "@/lib/supabase/admin";
import { readableTitle } from "@/domains/logic/recall-pattern";
import { hasPermission } from "@/domains/workspaces/permissions";
import { getWorkspacePlan } from "@/domains/billing/entitlements";
import { appBaseUrlFor } from "@/domains/white-label/app-host";
import { questionTypeLabel } from "@/components/builder/question-meta";
import {
  FILTER_TYPES,
  rangeBounds,
  ReportConfig,
  reportKind,
} from "@/domains/reports/config";
import {
  reportBrand,
  reportData,
  reportSchema,
  type ReportRow,
} from "@/domains/reports/load";
import { ReportView } from "@/components/reports/report-view";
import { ReportBuilder, type BuilderQuestion } from "@/components/reports/report-builder";

/** One results report (P2 spec 9): a live preview on the left, settings
 * on the right, Share at the top (screen report-01). */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const { form } = await loadFormForPage(id);
  return { title: `${form.title} · Report` };
}

const dateFmt = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export default async function ReportBuilderPage({
  params,
}: {
  params: Promise<{ id: string; reportId: string }>;
}) {
  const { id: formId, reportId } = await params;
  const { supabase, workspace, form } = await loadFormForPage(formId);
  if (!(await hasPermission(supabase, workspace.id, "view_responses"))) notFound();
  if (!/^[0-9a-f-]{36}$/i.test(reportId)) notFound();
  const admin = createAdminClient();
  const { data } = await admin
    .from("reports")
    .select(
      "id, workspace_id, form_id, slug, title, config, access, password_hash, allowed_emails, expires_at, revoked_at, updated_at",
    )
    .eq("id", reportId)
    .eq("form_id", formId)
    .eq("workspace_id", workspace.id)
    .maybeSingle();
  const config = ReportConfig.safeParse(data?.config);
  if (!data || !config.success) notFound();
  const report = { ...(data as unknown as ReportRow), config: config.data };

  const [plan, schema, baseUrl] = await Promise.all([
    getWorkspacePlan(admin, workspace.id),
    reportSchema(admin, formId),
    appBaseUrlFor(admin, workspace.id),
  ]);
  const [{ data: preview, computedAt }, brand, { count: views }] = await Promise.all([
    reportData(admin, report, {}, { forOwner: true }),
    reportBrand(
      admin,
      workspace.id,
      workspace.name,
      schema,
      plan.entitlements.white_label,
    ),
    supabase
      .from("report_views")
      .select("id", { count: "exact", head: true })
      .eq("report_id", report.id)
      .gte("viewed_at", new Date(requestNow() - 7 * 86_400_000).toISOString()),
  ]);
  void computedAt;

  const questions: BuilderQuestion[] = (schema?.questions ?? []).flatMap((q) => {
    const kind = reportKind(q);
    if (kind === "none") return [];
    return [
      {
        id: q.id,
        label: readableTitle(q.label, schema?.questions ?? [], "Untitled question"),
        type: questionTypeLabel(q),
        kind,
        filterable: FILTER_TYPES.has(q.type),
      },
    ];
  });
  const textAnswers = Object.fromEntries(
    preview.cards.flatMap((c) =>
      c.kind === "text"
        ? [[c.questionId, c.answers.map((a) => ({ id: a.id!, text: a.text }))]]
        : [],
    ),
  );

  const bounds = rangeBounds(report.config.dateRange, new Date());
  const from = bounds.from ?? (preview.firstAt ? new Date(preview.firstAt) : null);
  const to = bounds.to ?? (preview.lastAt ? new Date(preview.lastAt) : null);
  const subtitle = [
    countOf(preview.total, "response", "responses", "en-IN"),
    from && to ? `${dateFmt.format(from)} to ${dateFmt.format(to)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const { count: siblings } = await supabase
    .from("reports")
    .select("id", { count: "exact", head: true })
    .eq("form_id", formId);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3">
        <Link
          href={`/forms/${formId}/responses/reports`}
          className="fc-focus text-muted-foreground hover:text-foreground inline-flex items-center gap-1 text-[13.5px]"
        >
          <ChevronLeft className="size-4" aria-hidden />
          {form.title} · Reports
        </Link>
        <span className="text-muted-foreground text-[13px]">
          {siblings ?? 1} {siblings === 1 ? "report" : "reports"} on this form
        </span>
      </div>
      <ReportBuilder
        formId={formId}
        report={{
          id: report.id,
          title: report.title,
          config: report.config,
          access: report.access,
          hasPassword: Boolean(report.password_hash),
          emails: report.allowed_emails ?? [],
          expiresOn: report.expires_at ? report.expires_at.slice(0, 10) : "",
          revoked: Boolean(report.revoked_at),
          link: `${baseUrl}/r/${report.slug}`,
          views: views ?? 0,
        }}
        questions={questions}
        textAnswers={textAnswers}
        allowed={plan.entitlements.shared_reports}
        preview={
          <div className="overflow-hidden rounded-lg border">
            <ReportView
              preview
              title={report.title}
              subtitle={subtitle}
              brand={brand}
              data={preview}
              chips={[]}
              pdfHref={null}
            />
          </div>
        }
      />
    </div>
  );
}
