import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { parseFormSchema } from "@/domains/forms/schema";
import { limitedQuestions } from "@/domains/forms/option-limits";
import { loadCredential } from "@/domains/integrations/credentials";
import { razorpayCall, type RazorpaySecrets } from "@/domains/payments/razorpay";
import { stripeApiBase, type StripeSecrets } from "@/domains/payments/stripe";
import { formatAmount } from "@/domains/payments/config";
import { logResponseEvent } from "@/domains/responses/timeline";
import { renderEmailHtml } from "@/domains/notifications/email-layout";
import { cleanAddress, defaultSender, type Send } from "@/domains/notifications/mailer";
import { ownerEmailRecipients } from "@/domains/notifications/owner-queue";
import { workspaceEmailBrand } from "@/domains/notifications/branding";
import { appBaseUrlFor } from "@/domains/white-label/app-host";
import { takeQuota } from "@/domains/billing/quotas";
import { reportError } from "@/lib/observability/report";

type Client = SupabaseClient<Database>;

/**
 * A payment confirmed (P2 spec 12): its held places are taken. If its
 * hold ran out (a slow webhook) and the option filled meanwhile, the
 * payment is refunded automatically and the owner and respondent are
 * emailed. Never throws: the payment itself is already recorded.
 */
export async function placesPaid(
  admin: Client,
  responseId: string,
  options: { fetchImpl?: typeof fetch; send?: Send | null } = {},
): Promise<"ok" | "none" | "refunded" | "refund_failed"> {
  try {
    const { data, error } = await admin.rpc("pay_option_places", {
      p_response: responseId,
    });
    if (error) throw error;
    if (data !== "full") return data === "ok" ? "ok" : "none";
    const refunded = await refundPayment(admin, responseId, options.fetchImpl ?? fetch);
    await logResponseEvent(admin, {
      responseId,
      kind: "payment",
      outcome: "failed",
      detail: {
        reason: refunded
          ? "Paid, no place left: the option filled before the payment arrived, so it was refunded automatically."
          : "Paid, no place left: the option filled before the payment arrived. The automatic refund didn't go through; refund it in your payment provider's dashboard.",
      },
    });
    await emailNoPlace(admin, responseId, refunded, options.send);
    return refunded ? "refunded" : "refund_failed";
  } catch (error) {
    reportError(error, { operation: "limits.paid", responseId });
    return "none";
  }
}

/** Refunds the response's whole payment with its provider. */
async function refundPayment(
  admin: Client,
  responseId: string,
  fetchImpl: typeof fetch,
): Promise<boolean> {
  const { data: payment } = await admin
    .from("payments")
    .select("provider, provider_payment_id, amount, status, forms!inner(workspace_id)")
    .eq("response_id", responseId)
    .maybeSingle();
  if (!payment?.provider_payment_id || payment.status !== "paid") return false;
  const workspaceId = (payment.forms as { workspace_id: string }).workspace_id;
  let ok = false;
  if (payment.provider === "stripe") {
    const secrets = await loadCredential<StripeSecrets>(admin, workspaceId, "stripe");
    if (secrets && /^pi_[A-Za-z0-9_]+$/.test(payment.provider_payment_id)) {
      const res = await fetchImpl(`${stripeApiBase()}/v1/refunds`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${secrets.secretKey}`,
          "Content-Type": "application/x-www-form-urlencoded",
          // A second confirmation of the same payment can't refund twice.
          "Idempotency-Key": `no-place-${responseId}`,
        },
        body: new URLSearchParams({
          payment_intent: payment.provider_payment_id,
          "metadata[reason]": "no_place_left",
        }).toString(),
      }).catch(() => null);
      ok = Boolean(res?.ok);
    }
  } else if (payment.provider === "razorpay") {
    const secrets = await loadCredential<RazorpaySecrets>(admin, workspaceId, "razorpay");
    if (secrets && /^pay_[A-Za-z0-9]+$/.test(payment.provider_payment_id)) {
      const res = await razorpayCall(
        secrets,
        `/v1/payments/${payment.provider_payment_id}/refund`,
        { method: "POST", body: { notes: { reason: "no_place_left" } } },
        fetchImpl,
      );
      ok = res.ok;
    }
  }
  if (ok) {
    // The provider's refund event says the same later; this shows it now.
    await admin
      .from("payments")
      .update({
        status: "refunded",
        refunded_amount: payment.amount,
        updated_at: new Date().toISOString(),
      })
      .eq("response_id", responseId);
  }
  return ok;
}

/** The respondent's address: the confirmation email's question, else the
 * first email answer. */
async function respondentAddress(
  admin: Client,
  formId: string,
  responseId: string,
  schema: ReturnType<typeof parseFormSchema>,
): Promise<string | null> {
  const [{ data: settings }, { data: answers }] = await Promise.all([
    admin
      .from("confirmation_emails")
      .select("recipient_question_id")
      .eq("form_id", formId)
      .maybeSingle(),
    admin.from("answers").select("question_id, value").eq("response_id", responseId),
  ]);
  const byId = new Map((answers ?? []).map((a) => [a.question_id, a.value]));
  const ordered = [
    ...(settings?.recipient_question_id ? [settings.recipient_question_id] : []),
    ...schema.questions
      .filter((q) => q.type === "email" || q.type === "contact_info")
      .map((q) => q.id),
  ];
  for (const id of ordered) {
    const raw = byId.get(id);
    const value =
      raw && typeof raw === "object" && !Array.isArray(raw)
        ? (raw as { email?: unknown }).email
        : raw;
    const address = cleanAddress(value);
    if (address) return address;
  }
  return null;
}

async function emailNoPlace(
  admin: Client,
  responseId: string,
  refunded: boolean,
  sendOverride: Send | null | undefined,
) {
  const send = sendOverride === undefined ? defaultSender() : sendOverride;
  if (!send) return;
  const { data: response } = await admin
    .from("responses")
    .select("form_id, form_versions!inner(schema), forms!inner(title, workspace_id)")
    .eq("id", responseId)
    .single();
  if (!response) return;
  const form = response.forms as { title: string; workspace_id: string };
  const schema = parseFormSchema((response.form_versions as { schema: unknown }).schema);
  const { data: payment } = await admin
    .from("payments")
    .select("amount, currency")
    .eq("response_id", responseId)
    .maybeSingle();
  const { data: places } = await admin
    .from("option_places")
    .select("question_id, option_id, state")
    .eq("response_id", responseId);
  const lapsed = (places ?? []).filter((p) => p.state === "lapsed");
  const names = lapsed
    .map(
      (p) =>
        limitedQuestions(schema)
          .find((q) => q.id === p.question_id)
          ?.settings.options.find((o) => o.id === p.option_id)?.label,
    )
    .filter(Boolean)
    .join(", ");
  const what = names || "your choice";
  const money = payment ? formatAmount(payment.amount, payment.currency) : "the payment";
  const title = form.title || "Untitled form";
  const { brand, fromName, from } = await workspaceEmailBrand(admin, form.workspace_id);
  const dashboard = await appBaseUrlFor(admin, form.workspace_id);

  const owners = await ownerEmailRecipients(admin, response.form_id, {
    evenWhenOff: true,
  });
  const ownerTo = owners?.recipients ?? [];
  const respondent = await respondentAddress(admin, response.form_id, responseId, schema);
  const count = ownerTo.length + (respondent ? 1 : 0);
  if (count === 0 || !(await takeQuota(admin, form.workspace_id, "emails", count)))
    return;

  if (ownerTo.length > 0) {
    const subject = `Paid, but no place left: “${title}”`;
    const body = refunded
      ? `A payment of ${money} arrived after ${what} had filled up, so it was refunded automatically.`
      : `A payment of ${money} arrived after ${what} had filled up. The automatic refund didn't go through, so please refund it in your payment provider's dashboard.`;
    const url = `${dashboard}/forms/${response.form_id}/responses/${responseId}`;
    await send({
      to: ownerTo,
      subject,
      html: renderEmailHtml({
        tag: "No place left",
        tagColor: "#fde8e4",
        title: subject,
        body,
        button: { label: "Open the response", href: url },
        fine: "You're getting this because this form limits the places on its options.",
        brand,
      }),
      text: [subject, "", body, `Open the response: ${url}`].join("\n"),
      fromName,
      from,
      idempotencyKey: `no-place-owner-${responseId}`,
    }).catch(() => null);
  }
  if (respondent) {
    const subject = refunded
      ? `Your payment for “${title}” was refunded`
      : `About your payment for “${title}”`;
    const body = refunded
      ? `Sorry: ${what} filled up before your payment of ${money} came through, so you don't have a place. Your payment has been refunded in full; it can take a few days to show.`
      : `Sorry: ${what} filled up before your payment of ${money} came through, so you don't have a place. The organiser has been told and will refund you.`;
    await send({
      to: [respondent],
      subject,
      html: renderEmailHtml({
        tag: refunded ? "Refunded" : "No place left",
        tagColor: "#fde8e4",
        title: subject,
        body,
        fine: "You're getting this because you paid on this form.",
        brand,
      }),
      text: [subject, "", body].join("\n"),
      fromName,
      from,
      idempotencyKey: `no-place-respondent-${responseId}`,
    }).catch(() => null);
  }
}
