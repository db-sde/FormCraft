import type { MetadataRoute } from "next";
import { SITE_ORIGIN } from "@/lib/site/pages";

/** Search and AI crawlers the website welcomes by name (website/src/build.py). */
const AI_CRAWLERS = [
  "GPTBot",
  "OAI-SearchBot",
  "ChatGPT-User",
  "ClaudeBot",
  "Claude-SearchBot",
  "PerplexityBot",
  "Google-Extended",
  "Applebot-Extended",
  "Bingbot",
];

/** Signed-in areas, the API, sign-in pages and invitation links. */
const PRIVATE = [
  "/api/",
  "/login",
  "/signup",
  "/dashboard",
  "/forms",
  "/leads",
  "/settings",
  "/bookings",
  "/blocks",
  "/trash",
  "/invite/",
  "/auth/",
  "/booking/",
  "/site/",
];

/** robots.txt (QA FC4-30, website 18 Dec 2026): the website's pages and
 * published forms may be indexed (forms decide for themselves with their
 * own robots meta); the app's private areas may not. */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: "*", allow: "/", disallow: PRIVATE },
      { userAgent: AI_CRAWLERS, allow: "/", disallow: PRIVATE },
    ],
    sitemap: `${SITE_ORIGIN}/sitemap.xml`,
  };
}
