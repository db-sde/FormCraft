import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { hitRateLimit } from "@/domains/abuse/shared-rate-limit";
import { cleanAddress, type Send } from "@/domains/notifications/mailer";
import { LEGAL } from "@/domains/marketing/legal";
import {
  SENT_PAGE,
  parseSiteForm,
  teamEmail,
  type SiteFormKind,
  type SiteSubmission,
} from "./submissions";

/** Posts one address may send to one form in an hour. */
export const SITE_FORM_LIMIT = 5;
const HOUR_MS = 60 * 60 * 1000;
/** A form post is a few kilobytes at most. */
export const MAX_SITE_FORM_BYTES = 32 * 1024;

/** Where the team reads website messages: SITE_FORMS_EMAIL, else the
 * legal contact address. */
export function siteInbox(env: NodeJS.ProcessEnv = process.env): string {
  return cleanAddress(env.SITE_FORMS_EMAIL) ?? LEGAL.contactEmail;
}

export type SiteFormDeps = {
  admin: SupabaseClient<Database>;
  send: Send | null;
  inbox: string;
};

/**
 * Handles one post from a website form and says which /sent page the
 * visitor sees. Saved first; the team email is a side effect whose
 * failure never loses the submission (emailed_at stays null).
 */
export async function handleSiteForm(
  kind: SiteFormKind,
  form: FormData,
  clientIp: string,
  deps: SiteFormDeps,
): Promise<string> {
  const parsed = parseSiteForm(kind, form);
  if (!parsed.ok) return parsed.reason === "bot" ? SENT_PAGE[kind] : SENT_PAGE.invalid;
  const { allowed } = await hitRateLimit(
    deps.admin,
    `site-form:${kind}:${clientIp}`,
    SITE_FORM_LIMIT,
    HOUR_MS,
  );
  if (!allowed) return SENT_PAGE.busy;

  const saved = await save(deps.admin, parsed.submission);
  if (!saved.ok) return SENT_PAGE.invalid;
  if (saved.id && kind !== "newsletter")
    await emailTeam(deps, saved.id, parsed.submission);
  return SENT_PAGE[kind];
}

async function save(
  admin: SupabaseClient<Database>,
  s: SiteSubmission,
): Promise<{ ok: true; id: string | null } | { ok: false }> {
  const { data, error } = await admin
    .from("site_submissions")
    .insert({ kind: s.kind, email: s.email, fields: s.fields })
    .select("id")
    .single();
  // Signing up to the newsletter again: already on the list.
  if (error?.code === "23505" && s.kind === "newsletter") return { ok: true, id: null };
  if (error || !data) {
    console.error(
      JSON.stringify({
        event: "site_form_save_failed",
        kind: s.kind,
        error: error?.message,
      }),
    );
    return { ok: false };
  }
  return { ok: true, id: data.id };
}

async function emailTeam(deps: SiteFormDeps, id: string, s: SiteSubmission) {
  if (!deps.send) return;
  const email = teamEmail(s);
  const result = await deps.send({
    to: [deps.inbox],
    subject: email.subject,
    text: email.text,
    html: email.html,
    idempotencyKey: `site-submission-${id}`,
    ...(s.email ? { replyTo: s.email } : {}),
  });
  if (result.ok) {
    await deps.admin
      .from("site_submissions")
      .update({ emailed_at: new Date().toISOString() })
      .eq("id", id);
  } else {
    console.error(
      JSON.stringify({
        event: "site_form_email_failed",
        kind: s.kind,
        id,
        error: result.error,
      }),
    );
  }
}
