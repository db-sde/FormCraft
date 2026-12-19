import type { NextRequest } from "next/server";
import { NextResponse, after } from "next/server";
import { readSource } from "@/domains/flywheel/source";
import { trackFlywheel } from "@/domains/flywheel/server";
import { rememberSource } from "@/lib/flywheel/source-cookie";
import { isLikelyBot } from "@/lib/http/bots";

/** Campaign values a link may carry, kept as they came if they look
 * like ordinary words. */
const UTM = ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term"];
const UTM_VALUE = /^[\w.+-]{1,100}$/;

/**
 * Where a form's "Made with Haikuform" badge goes (growth flywheel v1,
 * part 5): `/made-with?form=…&t=…&src=badge`. Keeps the form, the link
 * and the category in a first-party cookie for 30 days, so they can be
 * copied onto the account if this visitor signs up, then shows the
 * "Made with Haikuform" page with the same values (bug list HF-81: it
 * went to the home page and lost them). Nothing about the visitor is
 * stored.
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
  const to = new URL("/made-with/welcome", request.url);
  if (source?.formId) to.searchParams.set("form", source.formId);
  if (source?.category) to.searchParams.set("t", source.category);
  if (source?.src) to.searchParams.set("src", source.src);
  // Campaign values: the link's own, else ones that say where it came from.
  const params = request.nextUrl.searchParams;
  const own = UTM.filter((key) => UTM_VALUE.test(params.get(key) ?? ""));
  for (const key of own) to.searchParams.set(key, params.get(key)!);
  if (own.length === 0) {
    to.searchParams.set("utm_source", "haikuform");
    to.searchParams.set("utm_medium", source?.src ?? "badge");
    to.searchParams.set("utm_campaign", "made-with");
  }
  return NextResponse.redirect(to, { status: 303 });
}
