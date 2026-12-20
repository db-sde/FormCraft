import type { NextRequest } from "next/server";
import { countOf } from "@/lib/format/count";
import { NextResponse } from "next/server";
import { hitRateLimit } from "@/domains/abuse";
import { reportData, ReportUnavailableError } from "@/domains/reports/load";
import { renderReportPdf } from "@/domains/reports/pdf";
import { updatedAgo } from "@/domains/reports/aggregate";
import { openReport, PRIVATE_HEADERS } from "../shared";

/**
 * A shared report as a PDF (P2 spec 9), when the owner allows it: A4, the
 * same numbers as the page. 20 an hour per report.
 */
export const runtime = "nodejs";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const opened = await openReport(request, slug);
  if ("error" in opened) return opened.error;
  const { admin, found, filters } = opened;
  const { report, brand } = found;
  if (!report.config.allowPdf)
    return NextResponse.json(
      { error: { code: "pdf_off", message: "This report can't be downloaded." } },
      { status: 403, headers: PRIVATE_HEADERS },
    );
  const { allowed } = await hitRateLimit(admin, `report-pdf:${report.id}`, 20, 3600_000);
  if (!allowed)
    return NextResponse.json(
      {
        error: {
          code: "rate_limited",
          message:
            "This report has been downloaded a lot in the last hour. Try again later.",
        },
      },
      { status: 429, headers: PRIVATE_HEADERS },
    );
  try {
    const { data, computedAt } = await reportData(admin, report, filters);
    const pdf = await renderReportPdf({
      title: report.title,
      subtitle: [
        brand.name,
        countOf(data.total, "response", "responses", "en-IN"),
        updatedAgo(computedAt),
      ].join(" · "),
      data,
      accent: brand.accent,
      text: brand.text,
      producer: brand.showMark ? "Haikuform" : brand.name,
    });
    const name =
      report.title
        .replace(/[^\p{L}\p{N} _-]+/gu, "")
        .trim()
        .slice(0, 60) || "report";
    return new NextResponse(Buffer.from(pdf), {
      headers: {
        ...PRIVATE_HEADERS,
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${name.replace(/[^\x20-\x7e]/g, "_")}.pdf"`,
      },
    });
  } catch (error) {
    if (error instanceof ReportUnavailableError)
      return NextResponse.json(
        { error: { code: "revoked", message: "This report is no longer shared." } },
        { status: 410, headers: PRIVATE_HEADERS },
      );
    throw error;
  }
}
