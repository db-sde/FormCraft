import type { NextRequest } from "next/server";
import { NextResponse, after } from "next/server";
import { readSource } from "@/domains/flywheel/source";
import { trackFlywheel } from "@/domains/flywheel/server";
import { rememberSource } from "@/lib/flywheel/source-cookie";
import { isLikelyBot } from "@/lib/http/bots";

/**
 * Where a form's "Made with Haikuform" badge goes (growth flywheel v1,
 * part 5): `/made-with?form=…&t=…&src=badge`. Keeps the form, the link
 * and the category in a first-party cookie for 30 days, so they can be
 * copied onto the account if this visitor signs up, then shows the home
 * page. Nothing about the visitor is stored.
 */
export async function GET(request: NextRequest) {
  const source = readSource(Object.fromEntries(request.nextUrl.searchParams));
  await rememberSource(source);
  if (source?.formId && !isLikelyBot(request.headers.get("user-agent"))) {
    const formId = source.formId;
    after(() =>
      trackFlywheel("badge_click", formId, {
        formId,
        src: source.src,
        t: source.category,
        ref: source.referrerDomain,
      }),
    );
  }
  return NextResponse.redirect(new URL("/", request.url), { status: 303 });
}
