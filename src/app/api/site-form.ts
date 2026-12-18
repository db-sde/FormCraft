import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveClientIp } from "@/lib/http/ip";
import { defaultSender } from "@/domains/notifications/mailer";
import { SENT_PAGE, type SiteFormKind } from "@/domains/site/submissions";
import { MAX_SITE_FORM_BYTES, handleSiteForm, siteInbox } from "@/domains/site/server";

/**
 * The POST handler for one of the marketing website's forms (newsletter,
 * contact, support, report-abuse, feature-request). The pages are static
 * HTML posting ordinary form data, so every answer is a 303 to one of the
 * site's /sent pages. Posts from another site's page are refused.
 */
export function siteFormRoute(kind: SiteFormKind) {
  return async function POST(request: NextRequest) {
    const back = (path: string) => NextResponse.redirect(new URL(path, request.url), 303);
    if (!sameSite(request.headers.get("origin"), request.nextUrl.host)) {
      return back(SENT_PAGE.invalid);
    }
    if (Number(request.headers.get("content-length") ?? 0) > MAX_SITE_FORM_BYTES) {
      return back(SENT_PAGE.invalid);
    }
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return back(SENT_PAGE.invalid);
    }
    const page = await handleSiteForm(
      kind,
      form,
      resolveClientIp((name) => request.headers.get(name)),
      { admin: createAdminClient(), send: defaultSender(), inbox: siteInbox() },
    );
    return back(page);
  };
}

/** No Origin (an old browser) or this host's own. */
function sameSite(origin: string | null, host: string): boolean {
  if (!origin) return true;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}
