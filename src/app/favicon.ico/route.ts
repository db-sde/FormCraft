import { NextResponse, type NextRequest } from "next/server";

/**
 * Crawlers and some browsers ask for /favicon.ico whatever the page
 * links to (QA FC15-11). They're sent to Haikuform's favicon file (16, 32
 * and 48 px in one .ico); pages link the SVG icon (app/icon.svg).
 */
export function GET(request: NextRequest) {
  return NextResponse.redirect(new URL("/brand/haikuform-favicon.ico", request.url), {
    status: 308,
    headers: { "Cache-Control": "public, max-age=86400" },
  });
}
