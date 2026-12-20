import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { captureServerEvent } from "@/lib/analytics/posthog-server";
import { cardWords, type CardWords } from "./headlines";
import type { SignupSource } from "./source";

type Client = SupabaseClient<Database>;

/**
 * The growth flywheel's server side (version 1): which template a form's
 * "Make one like this" card opens, where a new account came from, and
 * how many people a creator's forms brought. Service role: the caller
 * has already decided the visitor may see the form, or established the
 * signed-in person and their workspace.
 */

export const FLYWHEEL_EVENTS = [
  "badge_view",
  "badge_click",
  "endcard_view",
  "endcard_click",
  "endcard_dismiss",
  "make_open",
  "make_publish_prompt",
] as const;
export type FlywheelEvent = (typeof FLYWHEEL_EVENTS)[number];

/** To PostHog only (product analytics), never our funnel tables. Never
 * throws. */
export async function trackFlywheel(
  event: FlywheelEvent,
  distinctId: string,
  properties: Record<string, string | number | boolean | null>,
): Promise<void> {
  await captureServerEvent({ distinctId, event, properties }).catch(() => {});
}

export type MakeCard = { templateSlug: string; words: CardWords };

/** A form of no particular kind gets this one, chosen on purpose
 * ("Simple contact form"), not whichever contact template sorts first
 * (retest HF-81: every blank form got a sales enquiry form). */
export const GENERAL_TEMPLATE = "website-contact-form";

/**
 * The card for a form: the template it started from if that's still in
 * the library, else the first template of its kind (featured first),
 * else a general one. Never the form's own questions. Null when the
 * library has no templates at all.
 */
export async function makeCardFor(
  admin: Client,
  form: { category: string | null; sourceTemplateSlug: string | null },
): Promise<MakeCard | null> {
  const words = cardWords(form.category);
  if (form.sourceTemplateSlug) {
    const { data } = await admin
      .from("templates")
      .select("slug")
      .eq("slug", form.sourceTemplateSlug)
      .eq("published", true)
      .maybeSingle();
    if (data?.slug) return { templateSlug: data.slug, words };
  }
  const pick = async (category: string | null) => {
    let query = admin
      .from("templates")
      .select("slug")
      .eq("published", true)
      .eq("kind", "form")
      .not("slug", "is", null);
    if (category) query = query.eq("category", category);
    const { data } = await query
      .order("featured", { ascending: false })
      .order("sort_order", { ascending: true })
      .limit(1)
      .maybeSingle();
    return data?.slug ?? null;
  };
  const general = async () => {
    const { data } = await admin
      .from("templates")
      .select("slug")
      .eq("slug", GENERAL_TEMPLATE)
      .eq("published", true)
      .maybeSingle();
    return data?.slug ?? null;
  };
  const slug =
    (form.category ? await pick(form.category) : null) ??
    (await general()) ??
    (await pick("contact-website")) ??
    (await pick(null));
  return slug ? { templateSlug: slug, words } : null;
}

/** The form's kind, for the card and the `t` on its links. */
export async function formOrigin(
  admin: Client,
  formId: string,
): Promise<{ category: string | null; sourceTemplateSlug: string | null }> {
  const { data } = await admin
    .from("forms")
    .select("category, source_template_slug")
    .eq("id", formId)
    .maybeSingle();
  return {
    category: data?.category ?? null,
    sourceTemplateSlug: data?.source_template_slug ?? null,
  };
}

export const HEARD_FROM = ["form", "search", "social", "friend", "ai", "other"] as const;
export type HeardFrom = (typeof HEARD_FROM)[number];

/**
 * Copies where a new account came from onto it, once (part 5). The
 * creator is the owner of the source form's workspace; a link from one's
 * own form isn't counted as theirs. Accounts older than a day are left
 * alone: signing in again through a form's link isn't a sign-up.
 */
export async function recordSignupSource(
  admin: Client,
  input: {
    userId: string;
    userCreatedAt: string | null | undefined;
    source: SignupSource | null;
    heardFrom?: HeardFrom | null;
  },
): Promise<void> {
  const created = input.userCreatedAt ? Date.parse(input.userCreatedAt) : NaN;
  if (!Number.isFinite(created) || Date.now() - created > 24 * 60 * 60 * 1000) return;
  if (!input.source && !input.heardFrom) return;
  let formId = input.source?.formId ?? null;
  let ownerId: string | null = null;
  if (formId) {
    const { data } = await admin
      .from("forms")
      .select("id, workspaces!inner(owner_id)")
      .eq("id", formId)
      .maybeSingle();
    const owner = (data?.workspaces as { owner_id: string } | null)?.owner_id ?? null;
    if (!data || owner === input.userId) formId = null;
    else ownerId = owner;
  }
  await admin.from("signup_sources").upsert(
    {
      user_id: input.userId,
      signup_source_form_id: formId,
      signup_source_owner_id: ownerId,
      signup_src: formId ? (input.source?.src ?? null) : null,
      signup_template_slug: input.source?.templateSlug ?? null,
      signup_referrer_domain: input.source?.referrerDomain ?? null,
      heard_from: input.heardFrom ?? null,
    },
    { onConflict: "user_id", ignoreDuplicates: true },
  );
}

/** Their first form went live: from now on they count for the creator
 * whose form brought them. */
export async function markFirstPublished(
  admin: Client,
  userId: string,
): Promise<{ sourceFormId: string | null; src: string | null } | null> {
  const { data } = await admin
    .from("signup_sources")
    .update({ first_published_at: new Date().toISOString() })
    .eq("user_id", userId)
    .is("first_published_at", null)
    .select("signup_source_form_id, signup_src")
    .maybeSingle();
  return data ? { sourceFormId: data.signup_source_form_id, src: data.signup_src } : null;
}

export type Referrals = {
  total: number;
  forms: { formId: string; title: string; count: number }[];
};

/**
 * "Your forms are spreading the word" (part 5, screen 07): people who
 * signed up from one of this workspace's forms and have published a form
 * of their own, since the given time. Numbers only, never who. With the
 * signed-in member's own client (workspace_referrals checks membership).
 */
export async function referralsFor(
  supabase: Client,
  workspaceId: string,
  since: Date,
): Promise<Referrals> {
  const { data, error } = await supabase.rpc("workspace_referrals", {
    p_workspace_id: workspaceId,
    p_since: since.toISOString(),
  });
  if (error) throw error;
  const forms = (data ?? []).map((row) => ({
    formId: row.form_id,
    title: row.title,
    count: Number(row.people),
  }));
  return { total: forms.reduce((n, f) => n + f.count, 0), forms };
}
