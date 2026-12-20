import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { removeUploadFiles } from "@/domains/uploads/cleanup";
import { DEFAULT_TEST_SETTINGS, readTestSettings } from "./settings";

type Client = SupabaseClient<Database>;

/**
 * Test responses (P3 spec 55) are deleted for good, never moved to
 * Trash: "Clear test responses", the 1,000-per-form cap and each link's
 * keep period. Their uploaded files go first, as the database cascade
 * doesn't reach storage.
 */

export const MAX_STORED_TESTS = 1000;
const BATCH = 500;

async function deleteTests(admin: Client, ids: string[]): Promise<number> {
  if (ids.length === 0) return 0;
  await removeUploadFiles(admin, { responseIds: ids });
  const { error } = await admin
    .from("responses")
    .delete()
    .in("id", ids)
    // Only ever a test, whatever the caller passed.
    .eq("is_test", true);
  if (error) throw error;
  return ids.length;
}

/** "Clear test responses": every test response of the form; how many,
 * and how many of them were finished (HF-123: the dialog counts those). */
export async function clearTestResponses(
  admin: Client,
  formId: string,
): Promise<{ deleted: number; finished: number }> {
  let deleted = 0;
  let finished = 0;
  for (;;) {
    const { data, error } = await admin
      .from("responses")
      .select("id, status")
      .eq("form_id", formId)
      .eq("is_test", true)
      .limit(BATCH);
    if (error) throw error;
    const rows = data ?? [];
    const gone = await deleteTests(
      admin,
      rows.map((r) => r.id),
    );
    deleted += gone;
    finished += Math.min(gone, rows.filter((r) => r.status === "completed").length);
    if (rows.length < BATCH) return { deleted, finished };
  }
}

/** Keeps a form's newest 1,000 test responses; older ones go. */
export async function trimTestResponses(admin: Client, formId: string): Promise<number> {
  const { data, error } = await admin
    .from("responses")
    .select("id")
    .eq("form_id", formId)
    .eq("is_test", true)
    .order("created_at", { ascending: false })
    .range(MAX_STORED_TESTS, MAX_STORED_TESTS + BATCH - 1);
  if (error) throw error;
  return deleteTests(
    admin,
    (data ?? []).map((r) => r.id),
  );
}

/**
 * The nightly job: test responses older than their link's keep period
 * (7, 30 or 90 days; 30 when the link is gone).
 */
export async function purgeExpiredTestResponses(
  admin: Client,
  now: Date = new Date(),
): Promise<{ deleted: number }> {
  // The shortest keep period: nothing younger can be due.
  const floor = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  let deleted = 0;
  for (;;) {
    const { data, error } = await admin
      .from("responses")
      .select("id, created_at, form_test_links(settings)")
      .eq("is_test", true)
      .lt("created_at", floor)
      .order("created_at", { ascending: true })
      .limit(BATCH);
    if (error) throw error;
    const rows = data ?? [];
    const due = rows
      .filter((r) => {
        const link = r.form_test_links as { settings: unknown } | null;
        const keepDays = link
          ? readTestSettings(link.settings as never).keepDays
          : DEFAULT_TEST_SETTINGS.keepDays;
        return new Date(r.created_at).getTime() < now.getTime() - keepDays * 86_400_000;
      })
      .map((r) => r.id);
    deleted += await deleteTests(admin, due);
    // A page with nothing due yet is a page of longer-kept ones: stop,
    // they're picked up on a later night.
    if (rows.length < BATCH || due.length === 0) return { deleted };
  }
}
