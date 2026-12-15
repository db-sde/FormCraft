import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { hitRateLimit } from "@/domains/abuse";
import { reportData, ReportUnavailableError } from "@/domains/reports/load";
import { getClientIp } from "../../../responses/shared";
import { openReport, PRIVATE_HEADERS } from "../shared";

/**
 * A shared report's aggregates (P2 spec 9): counts, percentages and
 * averages per question, and only the open-text answers the owner chose
 * to show. Never response rows or anything about a respondent.
 * `?f_<questionId>=<value>` applies the viewer filters the owner allowed.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  const opened = await openReport(request, slug);
  if ("error" in opened) return opened.error;
  const { admin, found, filters } = opened;
  const { allowed } = await hitRateLimit(
    admin,
    `report-data:${found.report.id}:${getClientIp(request)}`,
    120,
    60_000,
  );
  if (!allowed)
    return NextResponse.json(
      {
        error: { code: "rate_limited", message: "Too many requests. Try again shortly." },
      },
      { status: 429, headers: PRIVATE_HEADERS },
    );
  try {
    const { data, computedAt } = await reportData(admin, found.report, filters);
    return NextResponse.json(
      { title: found.report.title, updatedAt: computedAt, filters, ...data },
      { headers: PRIVATE_HEADERS },
    );
  } catch (error) {
    if (error instanceof ReportUnavailableError)
      return NextResponse.json(
        { error: { code: "revoked", message: "This report is no longer shared." } },
        { status: 410, headers: PRIVATE_HEADERS },
      );
    throw error;
  }
}
