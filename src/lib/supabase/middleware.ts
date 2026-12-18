import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import type { Database } from "./database.types";
import { sessionCookieOptions, supabaseEnv } from "./env";
import { safeNextPath } from "@/lib/http/safe-next-path";
import { needsSecondFactor } from "@/lib/auth/second-factor";

const PROTECTED_PREFIXES = [
  "/dashboard",
  "/forms",
  "/leads",
  "/templates",
  "/settings",
  "/bookings",
  // Shared blocks: back here after signing in (QA FC15-10).
  "/blocks",
  // An agency's clients (P1 spec 1).
  "/clients",
  // The shared brand kit (P1 spec 12).
  "/brand-kit",
  // Trash (P1 spec 11).
  "/trash",
];
// Exact paths, not prefixes: `/signup` and `/forgot-password` each have
// a "check your email" sub-page (`/signup/check-email`,
// `/forgot-password/check-email`) that must stay reachable even for an
// already-authenticated visitor (e.g. local/dev Supabase configs that
// auto-confirm on signUp() establish a session immediately, so the
// very user this page is instructing would otherwise never see it — a
// real bug caught by an E2E test, not a hypothetical). A prefix match
// here would swallow those sub-paths into the redirect-away-from-auth
// rule below, which is meant only for the entry forms themselves.
//
// /reset-password is deliberately absent: the recovery link signs the
// user in first (see /auth/confirm), so redirecting signed-in users
// away from it would make resetting a password impossible.
const AUTH_PAGES = ["/login", "/signup", "/forgot-password"];

/** Refreshes the Supabase session cookie when it's due and redirects
 * unauthenticated users away from protected routes. This is a UX
 * convenience, not the authorization boundary — every server
 * action/route handler still re-establishes identity itself. */
export async function updateSession(
  request: NextRequest,
  /** Extra request headers for the page (the CSP nonce). */
  extraHeaders: Record<string, string> = {},
) {
  const forward = () => {
    const headers = new Headers(request.headers);
    for (const [name, value] of Object.entries(extraHeaders)) headers.set(name, value);
    return NextResponse.next({ request: { headers } });
  };
  let response = forward();

  const supabase = createServerClient<Database>(supabaseEnv.url, supabaseEnv.anonKey, {
    cookieOptions: sessionCookieOptions,
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet) {
        for (const { name, value } of cookiesToSet) {
          request.cookies.set(name, value);
        }
        response = forward();
        for (const { name, value, options } of cookiesToSet) {
          response.cookies.set(name, value, options);
        }
      },
    },
  });

  const path = request.nextUrl.pathname;

  // A template's own page, /templates/<slug>, is public (library stage
  // 2); /templates itself is the app's for the signed in (see below).
  const isProtected =
    PROTECTED_PREFIXES.some((p) => path.startsWith(p)) && !path.startsWith("/templates/");
  const isAuthPage = AUTH_PAGES.includes(path);

  // Everywhere but the sign-in pages, the session token is checked here
  // without a round trip to Supabase when it can be (getClaims verifies
  // the signature locally for asymmetric keys, and asks Supabase
  // otherwise). That's enough for a redirect: the page itself still
  // asks Supabase who this is (requireUser). The sign-in pages do ask,
  // because a token that still verifies but whose session was revoked
  // would otherwise bounce between /login and /dashboard.
  let signedIn: boolean;
  if (isAuthPage) {
    signedIn = Boolean((await supabase.auth.getUser()).data.user);
  } else {
    const { data: verified, error } = await supabase.auth.getClaims();
    signedIn = verified
      ? true
      : error
        ? Boolean((await supabase.auth.getUser()).data.user)
        : false;
  }
  const data = { user: signedIn };

  // The whole address, query included, so /settings?tab=api comes back
  // to the API tab after signing in (QA FC16-A05).
  const back = `${path}${request.nextUrl.search}`;
  // Visitors who aren't signed in get the public gallery at /templates,
  // not a sign-in wall (phone fixes P2-12). Signed in, it's the app's.
  if (path === "/templates" && !data.user) {
    const gallery = request.nextUrl.clone();
    gallery.pathname = "/gallery";
    const headers = new Headers(request.headers);
    for (const [name, value] of Object.entries(extraHeaders)) headers.set(name, value);
    return NextResponse.rewrite(gallery, { request: { headers } });
  }
  if (isProtected && !data.user) {
    const redirectUrl = new URL("/login", request.url);
    redirectUrl.searchParams.set("next", back);
    return NextResponse.redirect(redirectUrl);
  }

  if (isAuthPage && data.user) {
    // Signed in already: where they were going (a plan's checkout from
    // Pricing, P0-3), else their forms.
    return NextResponse.redirect(
      new URL(safeNextPath(request.nextUrl.searchParams.get("next")), request.url),
    );
  }

  // Signed in with a password but not yet the second factor (P3.13).
  // A recovery code counts too (bug list HF-01).
  if (isProtected && data.user) {
    if (await needsSecondFactor(supabase)) {
      const redirectUrl = new URL("/two-factor", request.url);
      redirectUrl.searchParams.set("next", back);
      return NextResponse.redirect(redirectUrl);
    }
  }

  // Sign-in cookies left by another Supabase project (an earlier set-up
  // on this domain) are cleared: they're no use here, and one wasn't
  // even Secure (QA FC17-19).
  const ownRef = new URL(supabaseEnv.url).hostname.split(".")[0];
  for (const { name } of request.cookies.getAll()) {
    if (/^sb-[a-z0-9]+-auth-token/.test(name) && !name.startsWith(`sb-${ownRef}-`)) {
      response.cookies.delete(name);
    }
  }

  return response;
}
