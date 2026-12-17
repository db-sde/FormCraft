import * as Sentry from "@sentry/nextjs";
import { scrubEvent } from "@/lib/observability/scrub";
import { z } from "zod";

// Runs in the browser before the app's own code (Next.js loads this
// first). zod's fast path compiles parsers with `new Function`, and just
// probing for it is reported as a Content-Security-Policy violation
// (eval is blocked — see src/lib/http/csp.ts). Parsing works the same
// without it; it's a little slower, which no form here would notice.
z.config({ jitless: true });

// Browser errors, when a DSN is configured: errors only — no session
// replay, no tracing.
if (process.env.NEXT_PUBLIC_SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
    tracesSampleRate: 0,
    // Personal links' keys never reach a report.
    beforeSend: scrubEvent,
    // Reports go to this site, which passes them on (src/app/monitoring),
    // so no page's security policy has to allow another host (QA AR1-16).
    tunnel: "/monitoring",
  });
}
