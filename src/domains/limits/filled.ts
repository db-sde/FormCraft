import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { parseFormSchema } from "@/domains/forms/schema";
import { activeLimits, limitedQuestions } from "@/domains/forms/option-limits";
import { deliverQueuedNow, endpointEvents } from "@/domains/webhooks/queries";
import { stableEventId } from "@/domains/webhooks/partial";
import { renderEmailHtml } from "@/domains/notifications/email-layout";
import { defaultSender, type Send } from "@/domains/notifications/mailer";
import { ownerEmailRecipients } from "@/domains/notifications/owner-queue";
import { workspaceEmailBrand } from "@/domains/notifications/branding";
import { appBaseUrlFor } from "@/domains/white-label/app-host";
import { takeQuota } from "@/domains/billing/quotas";

type Client = SupabaseClient<Database>;

/** What an endpoint receives when an option fills (`option.full`): ids,
 * the option's name and its limit, never anyone's answers. */
export type OptionFullPayload = {
  eventId: string;
  eventType: "option.full";
  formId: string;
  responseId: string;
  questionId: string;
  optionId: string;
  option: string;
  limit: number;
  occurredAt: string;
};

/**
 * After places are taken (P2 spec 12): each option of the form that has
 * just filled is announced once per filling: the `option.full` webhook
 * event to endpoints that chose it, and "Email me when an option fills
 * up". Never throws.
 */
export async function notifyFilledOptions(
  admin: Client,
  formId: string,
  responseId: string,
  options: { send?: Send | null } = {},
): Promise<number> {
  try {
    const { data: rows } = await admin
      .from("option_limits")
      .select("question_id, option_id, max_count, filled_at, fill_notified_at")
      .eq("form_id", formId)
      .not("filled_at", "is", null);
    const due = (rows ?? []).filter(
      (r) => r.filled_at && (!r.fill_notified_at || r.fill_notified_at < r.filled_at),
    );
    if (due.length === 0) return 0;

    // Claim each one, so two submits filling options at once announce
    // each filling only once.
    const now = new Date().toISOString();
    const claimed: typeof due = [];
    for (const r of due) {
      let claim = admin
        .from("option_limits")
        .update({ fill_notified_at: now })
        .eq("form_id", formId)
        .eq("question_id", r.question_id)
        .eq("option_id", r.option_id)
        .eq("filled_at", r.filled_at!);
      claim = r.fill_notified_at
        ? claim.eq("fill_notified_at", r.fill_notified_at)
        : claim.is("fill_notified_at", null);
      const { data } = await claim.select("option_id");
      if (data?.length) claimed.push(r);
    }
    if (claimed.length === 0) return 0;

    const { data: form } = await admin
      .from("forms")
      .select("title, workspace_id, form_versions!inner(schema, status)")
      .eq("id", formId)
      .eq("form_versions.status", "published")
      .maybeSingle();
    if (!form) return 0;
    const schema = parseFormSchema(
      (form.form_versions as { schema: unknown }[])[0]?.schema,
    );
    const limited = limitedQuestions(schema);
    const named = claimed.map((r) => {
      const q = limited.find((x) => x.id === r.question_id);
      return {
        ...r,
        label:
          q?.settings.options.find((o) => o.id === r.option_id)?.label ?? "An option",
        question: q?.label ?? "",
        notify: Boolean(q && activeLimits(q)?.notifyFull),
      };
    });

    await queueOptionFull(admin, formId, responseId, named);

    const toEmail = named.filter((n) => n.notify);
    if (toEmail.length > 0) {
      const send = options.send === undefined ? defaultSender() : options.send;
      const people = await ownerEmailRecipients(admin, formId, { evenWhenOff: true });
      const to = people?.recipients ?? [];
      if (
        send &&
        to.length > 0 &&
        (await takeQuota(admin, form.workspace_id, "emails", to.length))
      ) {
        const { brand, fromName, from } = await workspaceEmailBrand(
          admin,
          form.workspace_id,
        );
        const dashboard = await appBaseUrlFor(admin, form.workspace_id);
        const title = form.title || "Untitled form";
        const list = toEmail.map((n) => n.label).join(", ");
        const subject =
          toEmail.length === 1
            ? `“${toEmail[0].label}” is full on “${title}”`
            : `${toEmail.length} options are full on “${title}”`;
        const body = `${list} ${toEmail.length === 1 ? "has" : "have"} no places left (${toEmail
          .map((n) => `${n.max_count} of ${n.max_count} taken`)
          .join(
            ", ",
          )}). People can't pick ${toEmail.length === 1 ? "it" : "them"} any more. Raise the limit in the form's builder to open more places.`;
        const url = `${dashboard}/forms/${formId}`;
        await send({
          to,
          subject,
          html: renderEmailHtml({
            tag: "Option full",
            tagColor: "#e3eaf3",
            title: subject,
            body,
            button: { label: "Open the form", href: url },
            fine: "You're getting this because “Email me when an option fills up” is on for this question.",
            brand,
          }),
          text: [subject, "", body, `Open the form: ${url}`].join("\n"),
          fromName,
          from,
          idempotencyKey: `option-full-${formId}-${toEmail
            .map((n) => `${n.question_id}.${n.option_id}`)
            .join("-")}-${now}`,
        }).catch(() => null);
      }
    }
    return claimed.length;
  } catch {
    return 0;
  }
}

async function queueOptionFull(
  admin: Client,
  formId: string,
  responseId: string,
  options: {
    question_id: string;
    option_id: string;
    max_count: number;
    filled_at: string | null;
    label: string;
  }[],
) {
  const { data: endpoints } = await admin
    .from("webhook_endpoints")
    .select("id, config")
    .eq("form_id", formId)
    .eq("enabled", true)
    .in("kind", ["webhook", "n8n"]);
  const rows = [];
  const occurredAt = new Date().toISOString();
  for (const endpoint of endpoints ?? []) {
    if (!endpointEvents(endpoint.config).includes("option.full")) continue;
    for (const o of options) {
      const eventId = stableEventId([
        endpoint.id,
        "option.full",
        formId,
        o.question_id,
        o.option_id,
        o.filled_at ?? "",
      ]);
      const payload: OptionFullPayload = {
        eventId,
        eventType: "option.full",
        formId,
        responseId,
        questionId: o.question_id,
        optionId: o.option_id,
        option: o.label,
        limit: o.max_count,
        occurredAt,
      };
      rows.push({
        endpoint_id: endpoint.id,
        response_id: responseId,
        event_id: eventId,
        event_type: "option.full",
        dedupe_key: eventId,
        payload: payload as unknown as Json,
        status: "pending" as const,
        next_attempt_at: occurredAt,
      });
    }
  }
  if (rows.length === 0) return;
  const { data } = await admin
    .from("webhook_deliveries")
    .upsert(rows, {
      onConflict: "endpoint_id,response_id,event_type,dedupe_key",
      ignoreDuplicates: true,
    })
    .select("id");
  await deliverQueuedNow(
    admin,
    (data ?? []).map((r) => r.id),
  );
}
