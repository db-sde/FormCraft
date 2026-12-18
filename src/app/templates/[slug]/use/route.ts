import { NextResponse, type NextRequest } from "next/server";
import { templatePagePath } from "@/lib/site/pages";
import { hasSessionCookie } from "@/lib/site/route";
import { websiteSource } from "@/domains/site/template-use";

/**
 * "Use this template" on the website (/templates/<slug>/use?src=…).
 * Visitors without a session sign up first and come back to the copy;
 * signed in, straight to it. The copy itself is made behind the app's
 * sign-in and two-factor checks, at /forms/from-template/<slug>.
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> },
) {
  const { slug } = await params;
  if (!templatePagePath(slug)) {
    return NextResponse.redirect(new URL("/templates", request.url));
  }
  const src = websiteSource(request.nextUrl.searchParams.get("src"));
  const copy = `/forms/from-template/${slug}${src ? `?src=${src}` : ""}`;
  const signedIn = hasSessionCookie(request.cookies.getAll().map((c) => c.name));
  const to = signedIn ? copy : `/signup?next=${encodeURIComponent(copy)}`;
  return NextResponse.redirect(new URL(to, request.url), 303);
}
