import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { takeQuota } from "@/domains/billing/quotas";
import { describeInZone } from "@/domains/forms/schedule";
import { workspaceEmailBrand } from "./branding";
import { customDomainOf } from "@/domains/domains/custom-domains";
import { appBaseUrlFor } from "@/domains/white-label/app-host";
import { renderEmailHtml, type EmailBrand } from "./email-layout";
import { defaultSender, type Send } from "./mailer";
import { ownerEmailRecipients } from "./owner-queue";

type Client = SupabaseClient<Database>;

/** Openings older than this are not announced (a missed run, a form
 * scheduled long ago): the email is only useful on the day. */
const LATE_LIMIT_MS = 24 * 60 * 60 * 1000;
const BATCH = 50;

export function openingEmail(input: {
  formTitle: string;
  opensAt: string;
  timeZone: string;
  formUrl: string;
  responsesUrl: string;
  settingsUrl: string;
  brand?: EmailBrand;
}) {
  const title = input.formTitle || "Untitled form";
  const subject = `Your form “${title}” is now open`;
  const when = describeInZone(input.opensAt, input.timeZone);
  const body = `“${title}” opened on ${when} and is taking answers.`;
  return {
    subject,
    html: renderEmailHtml({
      tag: "Now open",
      tagColor: "#e3eaf3",
      title: subject,
      body,
      meta: [{ label: "Form link", value: input.formUrl, href: input.formUrl }],
      button: { label: "See responses", href: input.responsesUrl },
      fine: "You're getting this because this form was set to open on a date.",
      footerLink: { label: "Notification settings", href: input.settingsUrl },
      brand: input.brand,
    }),
    text: [
      subject,
      "",
      body,
      `Form link: ${input.formUrl}`,
      `See responses: ${input.responsesUrl}`,
      `Notification settings: ${input.settingsUrl}`,
    ].join("\n"),
  };
}

/**
 * The owner's "now open" email (P1 spec 5), from the once-a-minute
 * email job. Each opening is claimed (`opened_notified_at`) before
 * sending, so two runs never send it twice; moving `opens_at` clears the
 * claim (migration 114). Off per form in Integrations → Email.
 */
export async function sendOpeningEmails(
  admin: Client,
  options: { now?: Date; send?: Send | null } = {},
): Promise<{ sent: number; skipped: number }> {
  const now = options.now ?? new Date();
  const send = options.send === undefined ? defaultSender() : options.send;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
  let sent = 0;
  let skipped = 0;
  const { data: due } = await admin
    .from("forms")
    .select("id, title, slug, workspace_id, opens_at, schedule_tz")
    .is("opened_notified_at", null)
    .is("deleted_at", null)
    .is("archived_at", null)
    .not("opens_at", "is", null)
    .lte("opens_at", now.toISOString())
    .gt("opens_at", new Date(now.getTime() - LATE_LIMIT_MS).toISOString())
    .order("opens_at")
    .limit(BATCH);
  for (const form of due ?? []) {
    const { data: claimed } = await admin
      .from("forms")
      .update({ opened_notified_at: now.toISOString() })
      .eq("id", form.id)
      .is("opened_notified_at", null)
      .select("id");
    if (!claimed?.length) continue;

    const [{ data: live }, { data: settings }] = await Promise.all([
      admin
        .from("form_versions")
        .select("id")
        .eq("form_id", form.id)
        .eq("status", "published")
        .maybeSingle(),
      admin
        .from("notification_settings")
        .select("opening_email")
        .eq("form_id", form.id)
        .maybeSingle(),
    ]);
    if (!live || settings?.opening_email === false || !send || !form.opens_at) {
      skipped += 1;
      continue;
    }
    const people = await ownerEmailRecipients(admin, form.id, { evenWhenOff: true });
    const to = people?.recipients ?? [];
    if (
      to.length === 0 ||
      !(await takeQuota(admin, form.workspace_id, "emails", to.length))
    ) {
      skipped += 1;
      continue;
    }
    const { brand, fromName, from, whiteLabel } = await workspaceEmailBrand(
      admin,
      form.workspace_id,
    );
    const dashboard = await appBaseUrlFor(admin, form.workspace_id);
    const customHost = whiteLabel
      ? await customDomainOf(admin, form.workspace_id).catch(() => null)
      : null;
    const email = openingEmail({
      formTitle: form.title,
      opensAt: form.opens_at,
      timeZone: form.schedule_tz || "UTC",
      // White-label: the form's link on the workspace's own domain.
      formUrl:
        whiteLabel && customHost
          ? `https://${customHost}/${form.slug}`
          : `${appUrl}/f/${form.slug}`,
      responsesUrl: `${dashboard}/forms/${form.id}/responses`,
      settingsUrl: `${dashboard}/forms/${form.id}/integrations?section=email`,
      brand,
    });
    const result = await send({
      to,
      subject: email.subject,
      html: email.html,
      text: email.text,
      fromName,
      from,
      idempotencyKey: `form-opened/${form.id}/${form.opens_at}`,
    });
    if (result.ok) sent += 1;
    else skipped += 1;
  }
  return { sent, skipped };
}
