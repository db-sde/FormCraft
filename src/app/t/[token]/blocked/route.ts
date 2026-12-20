import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveTestToken } from "@/domains/testing/links";
import { headerCountry } from "@/domains/geo/countries";
import { COUNTRY_HEADER } from "@/domains/geo/server";
import { testLinkBlockedPage } from "@/domains/geo/test-gate";

/**
 * The blocked page on a test link (bug list HF-108), as a visitor the
 * form keeps out sees it on the live link: 403, never cached or
 * indexed. Anyone the rule lets in goes back to the form.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  const admin = createAdminClient();
  const link = await resolveTestToken(admin, token);
  const back = new URL(`/t/${token}`, request.url);
  if (!link) return NextResponse.redirect(back);
  const html = await testLinkBlockedPage(admin, link.form, {
    country: headerCountry(request.headers.get(COUNTRY_HEADER)),
    preview: request.nextUrl.searchParams.get("country_preview") === "1",
    lang: request.nextUrl.searchParams.get("lang"),
  });
  if (!html) return NextResponse.redirect(back);
  return new NextResponse(html, {
    status: 403,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "private, no-store",
      "x-robots-tag": "noindex, nofollow",
      "referrer-policy": "no-referrer",
      "content-security-policy":
        "default-src 'none'; img-src https:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors *",
    },
  });
}
