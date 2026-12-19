import type { Metadata } from "next";
import { effectiveWhiteLabel } from "@/domains/white-label";
import { BLANK_ICON } from "@/app/f/[slug]/respondent-metadata";
import { cookies, headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { isLikelyBot } from "@/lib/http/bots";
import { rangeBounds } from "@/domains/reports/config";
import {
  countView,
  filterChoices,
  loadPublicReport,
  parseFilters,
  reportData,
  reportSchema,
  ReportUnavailableError,
} from "@/domains/reports/load";
import { accessCookieName, hasAccess } from "@/domains/reports/access";
import {
  ReportView,
  updatedAgo,
  type FilterChips,
} from "@/components/reports/report-view";
import { ReportGate } from "./report-gate";

/**
 * A shared results report (P2 spec 9): charts and counts, never anyone's
 * details. No sign-in, no editor links. The proxy sends it with no
 * Referer and noindex; the link is long and random.
 */
export const dynamic = "force-dynamic";

const REPORT_METADATA: Metadata = {
  title: "Results report",
  referrer: "no-referrer",
  robots: { index: false, follow: false },
};

/** With white-label on, the tab says the agency's product and shows its
 * mark, never Haikuform (bug list HF-21). */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const admin = createAdminClient();
  const { data } = await admin
    .from("reports")
    .select("workspace_id")
    .eq("slug", slug)
    .maybeSingle();
  const wl = data
    ? await effectiveWhiteLabel(admin, data.workspace_id).catch(() => null)
    : null;
  if (!wl) return REPORT_METADATA;
  const icon = wl.markUrl ?? BLANK_ICON;
  return {
    ...REPORT_METADATA,
    title: { absolute: `Results report · ${wl.productName}` },
    icons: { icon, shortcut: icon, apple: icon },
  };
}

function Notice({ title, body }: { title: string; body: string }) {
  return (
    <main className="grid min-h-dvh place-items-center bg-[#f6f4f1] p-6">
      <div className="bg-card max-w-md rounded-[18px] border p-7 text-center">
        <h1 className="text-[20px] font-bold">{title}</h1>
        <p className="text-muted-foreground mt-2 text-[14px]">{body}</p>
      </div>
    </main>
  );
}

const dateFmt = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export default async function SharedReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const admin = createAdminClient();
  const found = await loadPublicReport(admin, slug);
  if (found.state === "missing" || found.state === "revoked")
    return (
      <Notice
        title="This report is no longer shared"
        body="Ask the person who sent you the link for a new one."
      />
    );
  if (found.state === "ended")
    return (
      <Notice
        title="This report has ended"
        body="Its link stopped working on the date its owner set."
      />
    );
  if (found.state === "paused")
    return (
      <Notice
        title="This report is paused"
        body="It will be back when its owner's plan includes shared reports again."
      />
    );

  const { report, brand, workspaceName } = found;
  const jar = await cookies();
  if (!hasAccess(report, jar.get(accessCookieName(report.id))?.value)) {
    return (
      <ReportGate
        slug={slug}
        access={report.access === "password" ? "password" : "emails"}
        title={report.title}
        brand={brand}
      />
    );
  }

  const read = (name: string) => {
    const v = sp[name];
    return typeof v === "string" ? v : null;
  };
  const filters = parseFilters(report.config, read);
  const h = await headers();
  let result;
  try {
    result = await reportData(admin, report, filters);
  } catch (error) {
    if (error instanceof ReportUnavailableError)
      return (
        <Notice
          title="This report is no longer shared"
          body="Ask the person who sent you the link for a new one."
        />
      );
    throw error;
  }
  if (!isLikelyBot(h.get("user-agent")))
    await countView(admin, report.id, h.get("x-vercel-ip-country")).catch(
      () => undefined,
    );

  const schema = await reportSchema(admin, report.form_id);
  const base = `/r/${slug}`;
  const hrefWith = (questionId: string, value: string | null) => {
    const next = new URLSearchParams();
    for (const [k, v] of Object.entries(filters))
      if (k !== questionId) next.set(`f_${k}`, v);
    if (value !== null) next.set(`f_${questionId}`, value);
    const qs = next.toString();
    return qs ? `${base}?${qs}` : base;
  };
  const chips: FilterChips = filterChoices(schema, report.config).map((f) => ({
    questionId: f.questionId,
    label: f.label,
    allHref: hrefWith(f.questionId, null),
    allOn: !filters[f.questionId],
    choices: f.choices.map((c) => ({
      label: c.label,
      href: hrefWith(f.questionId, c.value),
      on: filters[f.questionId] === c.value,
    })),
  }));

  const bounds = rangeBounds(report.config.dateRange, new Date());
  const from =
    bounds.from ?? (result.data.firstAt ? new Date(result.data.firstAt) : null);
  const to = bounds.to ?? (result.data.lastAt ? new Date(result.data.lastAt) : null);
  const total = result.data.total;
  const parts = [
    brand.showMark ? workspaceName : brand.name,
    `${new Intl.NumberFormat("en-IN").format(total)} ${total === 1 ? "response" : "responses"}`,
    from && to ? `${dateFmt.format(from)} to ${dateFmt.format(to)}` : null,
    updatedAgo(result.computedAt),
  ].filter(Boolean);
  const qs = new URLSearchParams(
    Object.entries(filters).map(([k, v]) => [`f_${k}`, v]),
  ).toString();

  return (
    <ReportView
      title={report.title}
      subtitle={parts.join(" · ")}
      brand={brand}
      data={result.data}
      chips={chips}
      pdfHref={report.config.allowPdf ? `/api/r/${slug}/pdf${qs ? `?${qs}` : ""}` : null}
    />
  );
}
