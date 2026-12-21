import { EMBED_FRAME_ORIGINS } from "@/domains/forms/embeds";
import { VIDEO_FRAME_ORIGINS } from "@/domains/forms/media";
import { hostSources } from "@/domains/custom-code/rules";

/**
 * The Content-Security-Policy for every page, built per request with a
 * fresh nonce (see src/proxy.ts). Scripts run only if they carry the
 * nonce — Next.js adds it to its own — or were loaded by one that did
 * ('strict-dynamic', for tag managers). Everything else is limited to
 * this site plus the few services the app really talks to.
 *
 * Styles allow 'unsafe-inline': React writes `style` attributes (theme
 * colours, progress bars), which a nonce can't cover. Injected styles
 * can't run code, and scripts are what this policy is for.
 */

const PIXEL_SCRIPT_HOSTS = [
  "https://www.googletagmanager.com",
  "https://connect.facebook.net",
  "https://snap.licdn.com",
  "https://analytics.tiktok.com",
];
const PIXEL_CONNECT_HOSTS = [
  "https://www.google-analytics.com",
  "https://*.google-analytics.com",
  "https://*.analytics.google.com",
  "https://www.googletagmanager.com",
  "https://www.facebook.com",
  "https://px.ads.linkedin.com",
  "https://analytics.tiktok.com",
];
const PIXEL_IMG_HOSTS = [
  "https://www.google-analytics.com",
  "https://www.googletagmanager.com",
  "https://www.facebook.com",
  "https://px.ads.linkedin.com",
  "https://analytics.tiktok.com",
];
/** Cloudflare Turnstile, for forms that require a CAPTCHA (F-26): its
 * script, and the frame the challenge runs in. */
const CAPTCHA_HOST = "https://challenges.cloudflare.com";
/** Razorpay Checkout (F-35), opened over a published form's payment
 * step: its script, the frames it runs in, and the calls it makes. */
const RAZORPAY_SCRIPT = "https://checkout.razorpay.com";
const RAZORPAY_FRAMES = ["https://api.razorpay.com", "https://checkout.razorpay.com"];
const RAZORPAY_CONNECT = ["https://api.razorpay.com", "https://lumberjack.razorpay.com"];
const RAZORPAY_IMG = ["https://cdn.razorpay.com"];
/** Booking pages shown on endings (scheduler.ts allows only these). */
const SCHEDULER_FRAMES = [
  "https://calendly.com",
  "https://www.calendly.com",
  "https://cal.com",
  "https://app.cal.com",
];

export type CspOptions = {
  nonce: string;
  /** The Supabase project (storage images and fonts, browser auth calls). */
  supabaseUrl: string;
  /** A published form: may be framed by any site, and may run the
   * creator's analytics pixels (P2.12). */
  publicForm: boolean;
  /** Sites allowed to frame a published form (its embed_origins); null
   * or absent: any site. */
  frameAncestors?: string[] | null;
  /** The staff portal: it talks only to its own server (no browser
   * Supabase client, no files, no embeds), so it loads nothing else. */
  admin?: boolean;
  /** Development needs eval for React's tooling and plain-http reloads. */
  dev?: boolean;
  /** The browser error-tracking DSN (Sentry): only its ingest host is
   * allowed to receive reports. */
  sentryDsn?: string | null;
  /** Served over HTTPS: any stray http:// subresource is upgraded.
   * (Never over plain http, where the upgrade would break every asset.) */
  https?: boolean;
  /**
   * A form page whose owner's custom code runs here (P2 spec 7, on their
   * custom domain): the domains they allowed. Scripts then load only
   * from this site, the built-in services and these domains (no
   * 'strict-dynamic', which would let any script the code adds load from
   * anywhere); the owner's inline code runs with the nonce.
   */
  customCodeHosts?: string[] | null;
  /** HTML blocks served from a separate address (NEXT_PUBLIC_BLOCKS_ORIGIN). */
  blocksOrigin?: string | null;
};

/** The https origin a Sentry DSN reports to, if it's a Sentry host. */
function sentryIngest(dsn: string): string | null {
  try {
    const url = new URL(dsn);
    return url.protocol === "https:" && /(^|\.)sentry\.io$/.test(url.hostname)
      ? `https://${url.hostname}`
      : null;
  } catch {
    return null;
  }
}

function origin(url: string): string | null {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

export function buildCsp({
  nonce,
  supabaseUrl,
  publicForm,
  frameAncestors,
  admin = false,
  dev = false,
  https = true,
  sentryDsn = null,
  customCodeHosts = null,
  blocksOrigin = null,
}: CspOptions) {
  const supabase = admin ? null : origin(supabaseUrl);
  // Browser error reports go to the DSN's own host, nothing broader.
  const sentry = !admin && sentryDsn ? sentryIngest(sentryDsn) : null;
  const supabaseHosts = supabase
    ? [supabase, supabase.replace(/^http/, "ws")] // realtime/auth sockets
    : [];
  const pixels = publicForm;
  const owner = publicForm && customCodeHosts ? hostSources(customCodeHosts) : [];
  const blocks = blocksOrigin ? [blocksOrigin] : [];

  const directives: Record<string, string[]> = {
    "default-src": ["'self'"],
    "script-src": [
      "'self'",
      `'nonce-${nonce}'`,
      ...(publicForm && customCodeHosts ? owner : ["'strict-dynamic'"]),
      ...(pixels ? PIXEL_SCRIPT_HOSTS : []),
      ...(publicForm ? [CAPTCHA_HOST, RAZORPAY_SCRIPT] : []),
      ...(dev ? ["'unsafe-eval'"] : []),
    ],
    "style-src": ["'self'", "'unsafe-inline'", ...owner],
    "img-src": [
      "'self'",
      "data:",
      "blob:",
      ...(supabase ? [supabase] : []),
      ...(pixels ? PIXEL_IMG_HOSTS : []),
      ...(publicForm ? RAZORPAY_IMG : []),
      ...owner,
    ],
    "font-src": ["'self'", "data:", ...(supabase ? [supabase] : []), ...owner],
    "connect-src": [
      "'self'",
      ...supabaseHosts,
      ...(sentry ? [sentry] : []),
      ...(pixels ? PIXEL_CONNECT_HOSTS : []),
      ...(publicForm ? RAZORPAY_CONNECT : []),
      ...owner,
      ...(dev ? ["ws:"] : []),
    ],
    "media-src": ["'self'", ...(supabase ? [supabase] : []), ...owner],
    "frame-src": [
      "'self'",
      ...SCHEDULER_FRAMES,
      // Video links on questions (P1 spec 2): these players only. The
      // builder's Preview plays them too.
      ...VIDEO_FRAME_ORIGINS,
      // Media blocks (P1 spec 13): on form pages only, after a tap.
      ...(publicForm ? [CAPTCHA_HOST, ...RAZORPAY_FRAMES, ...EMBED_FRAME_ORIGINS] : []),
      // HTML blocks (P2 spec 7) come from this site unless moved.
      ...blocks,
      ...owner,
      // PDF previews the app makes in the browser (template editor,
      // round-two retest HF-101): signed-in pages only.
      ...(publicForm ? [] : ["blob:"]),
    ],
    "worker-src": ["'self'", "blob:"],
    "manifest-src": ["'self'"],
    // The browser's PDF viewer counts as an object: the same previews,
    // and nothing else.
    "object-src": publicForm ? ["'none'"] : ["blob:"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    // Published forms are made to be embedded (Share → Embed); nothing
    // else may be framed (clickjacking).
    "frame-ancestors": publicForm
      ? frameAncestors
        ? ["'self'", ...frameAncestors]
        : ["*"]
      : ["'none'"],
  };

  if (admin) {
    directives["frame-src"] = ["'none'"];
    directives["object-src"] = ["'none'"];
  }

  const policy = Object.entries(directives).map(
    ([name, values]) => `${name} ${values.join(" ")}`,
  );
  if (https && !dev) policy.push("upgrade-insecure-requests");
  return policy.join("; ");
}

/** A random nonce for one response. */
export function newNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes));
}

/** API responses are data, never pages: they load and frame nothing. */
export const API_CSP = "default-src 'none'; frame-ancestors 'none'";

/**
 * The marketing website's static pages (public/site, src/lib/site): they
 * load only their own scripts, styles, font and images, and post their
 * forms only here. No nonce: the build moved every inline script to a
 * file (scripts/build-website.ts).
 */
export function siteCsp(https: boolean): string {
  return [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "connect-src 'self'",
    "media-src 'self' blob:",
    "frame-src 'none'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    ...(https ? ["upgrade-insecure-requests"] : []),
  ].join("; ");
}
