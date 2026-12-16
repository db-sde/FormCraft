import { z } from "zod";
import type { Json } from "@/lib/supabase/database.types";

/**
 * Test links' settings and words (P3 spec 55), for the server and the
 * browser alike. The links themselves are in ./links (server only).
 */

export const MAX_ACTIVE_TEST_LINKS = 5;
export const TEST_LINK_PATH = "/t/";

export const TEST_EXPIRY = ["24h", "7d", "14d", "30d", "never"] as const;
export type TestExpiry = (typeof TEST_EXPIRY)[number];
export const TEST_EXPIRY_LABEL: Record<TestExpiry, string> = {
  "24h": "24 hours",
  "7d": "7 days",
  "14d": "14 days",
  "30d": "30 days",
  never: "Never",
};
const EXPIRY_MS: Record<TestExpiry, number | null> = {
  "24h": 86_400_000,
  "7d": 7 * 86_400_000,
  "14d": 14 * 86_400_000,
  "30d": 30 * 86_400_000,
  never: null,
};

export function expiresAt(expiry: TestExpiry, now = Date.now()): string | null {
  const ms = EXPIRY_MS[expiry];
  return ms === null ? null : new Date(now + ms).toISOString();
}

export const KEEP_DAYS = [7, 30, 90] as const;

export const TestLinkSettings = z.object({
  /** Email the owner's notifications, with "[Test]" in the subject. */
  notify: z.boolean().default(true),
  /** The confirmation email: only to members of the workspace, or off. */
  confirmation: z.enum(["members", "off"]).default("members"),
  /** Send to webhooks and Zapier, marked as a test. */
  webhooks: z.boolean().default(false),
  /** Test responses are deleted for good after this many days. */
  keepDays: z
    .number()
    .int()
    .refine((n) => (KEEP_DAYS as readonly number[]).includes(n))
    .default(30),
});
export type TestLinkSettings = z.infer<typeof TestLinkSettings>;

export const DEFAULT_TEST_SETTINGS: TestLinkSettings = TestLinkSettings.parse({});

export function readTestSettings(raw: Json | null | undefined): TestLinkSettings {
  const parsed = TestLinkSettings.safeParse(raw ?? {});
  return parsed.success ? parsed.data : DEFAULT_TEST_SETTINGS;
}

export const TEST_LINK_EXPIRED =
  "This test link has expired. Ask the form owner for a new one.";
export const TEST_LINKS_FULL = `A form can have ${MAX_ACTIVE_TEST_LINKS} test links at once. Revoke one to make another.`;
export const TOO_MANY_TESTS =
  "Too many test responses today. Try again tomorrow or clear some.";

export type TestLinkRow = {
  id: string;
  workspace_id: string;
  form_id: string;
  name: string;
  target: "live" | "draft";
  settings: TestLinkSettings;
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
};

/** The name "Test the draft" in the builder gives its links. */
export const BUILDER_DRAFT_LINK = "Test the draft";

export function isActive(
  link: Pick<TestLinkRow, "revoked_at" | "expires_at">,
  now = Date.now(),
): boolean {
  return (
    !link.revoked_at && (!link.expires_at || new Date(link.expires_at).getTime() > now)
  );
}

/** "v12" for a published version, "draft:14" for the draft. */
export function formRevision(
  target: "live" | "draft",
  version: { version_number: number; revision: number },
): string {
  return target === "draft" ? `draft:${version.revision}` : `v${version.version_number}`;
}

/** How Responses shows it: "Draft r14", "v12". */
export function revisionLabel(revision: string | null): string | null {
  if (!revision) return null;
  const draft = /^draft:(\d+)$/.exec(revision);
  return draft ? `Draft r${draft[1]}` : revision;
}
