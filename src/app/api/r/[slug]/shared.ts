import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { loadPublicReport, parseFilters } from "@/domains/reports/load";
import { accessCookieName, hasAccess } from "@/domains/reports/access";

/** Headers on every answer about a shared report (P2 spec 9). */
export const PRIVATE_HEADERS = {
  "Cache-Control": "private, no-store",
  "X-Robots-Tag": "noindex, nofollow",
  "Referrer-Policy": "no-referrer",
};

const MESSAGES: Record<string, [number, string]> = {
  missing: [404, "This report is no longer shared."],
  revoked: [410, "This report is no longer shared."],
  ended: [410, "This report has ended."],
  paused: [403, "This report is paused."],
};

/** The report a public route asks about, if the visitor may see it. */
export async function openReport(request: NextRequest, slug: string) {
  const admin = createAdminClient();
  const found = await loadPublicReport(admin, slug);
  if (found.state !== "open") {
    const [status, message] = MESSAGES[found.state]!;
    return {
      error: NextResponse.json(
        { error: { code: found.state, message } },
        { status, headers: PRIVATE_HEADERS },
      ),
    } as const;
  }
  if (
    !hasAccess(
      found.report,
      request.cookies.get(accessCookieName(found.report.id))?.value,
    )
  )
    return {
      error: NextResponse.json(
        {
          error: {
            code: "locked",
            message: "Open the report's page to unlock it first.",
          },
        },
        { status: 401, headers: PRIVATE_HEADERS },
      ),
    } as const;
  const filters = parseFilters(found.report.config, (name) =>
    request.nextUrl.searchParams.get(name),
  );
  return { admin, found, filters } as const;
}
