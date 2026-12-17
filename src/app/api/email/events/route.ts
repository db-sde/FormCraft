import { NextResponse, type NextRequest } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { readEmailEvent, verifyEmailEvent } from "@/domains/notifications/email-events";
import { suppressedMessage } from "@/domains/notifications/owner-rules";
import { defaultSender } from "@/domains/notifications/mailer";
import { recordDomainEvent } from "@/domains/white-label/email-domains";
import { applySurveyEvent } from "@/domains/surveys/events";
import { applyRecoveryBounce } from "@/domains/recovery/server";

/**
 * Bounces and complaints from the email provider (OWNER-EMAILS.md §8).
 * Set up in Resend → Webhooks with this URL and the events
 * email.bounced, email.complained, email.delivered and email.opened; its signing
 * secret is RESEND_WEBHOOK_SECRET. After a hard bounce or a complaint
 * the address gets no more new-response emails, and the form's email
 * status says why.
 */
export async function POST(request: NextRequest) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret) {
    console.error(JSON.stringify({ event: "email_events_not_configured" }));
    return NextResponse.json({ error: "not configured" }, { status: 503 });
  }
  const body = await request.text();
  if (body.length > 256 * 1024) {
    return NextResponse.json({ error: "too large" }, { status: 413 });
  }
  const ok = verifyEmailEvent(
    body,
    {
      id: request.headers.get("svix-id"),
      timestamp: request.headers.get("svix-timestamp"),
      signature: request.headers.get("svix-signature"),
    },
    secret,
  );
  if (!ok) return NextResponse.json({ error: "bad signature" }, { status: 401 });

  let payload: unknown;
  try {
    payload = JSON.parse(body);
  } catch {
    return NextResponse.json({ error: "bad body" }, { status: 400 });
  }
  const event = readEmailEvent(payload);
  if (event.kind === "ignored") return NextResponse.json({ ok: true });

  const admin = createAdminClient();
  // Survey emails' opens (P3 spec 40) concern nothing else.
  if (event.kind === "opened") {
    await applySurveyEvent(admin, request.headers.get("svix-id"), {
      kind: "opened",
      messageId: event.messageId,
    }).catch((error) =>
      console.error(
        JSON.stringify({ event: "survey_event_failed", error: String(error) }),
      ),
    );
    return NextResponse.json({ ok: true });
  }
  // Sending health of an agency's own domain (white-label phase B): more
  // than 5% bounces in a day pauses it. Never stops the rest.
  if (event.kind !== "soft_bounce") {
    const kind =
      event.kind === "delivered"
        ? "delivered"
        : event.kind === "hard_bounce"
          ? "bounced"
          : "complained";
    await recordDomainEvent(admin, defaultSender(), event.from, kind).catch((error) =>
      console.error(
        JSON.stringify({ event: "email_domain_event_failed", error: String(error) }),
      ),
    );
  }
  // A survey email's bounce or complaint (P3 spec 40) moves its recipient
  // and contact on; it's not an owner email, so nothing below applies.
  if (event.kind === "hard_bounce" || event.kind === "complaint") {
    const applied = await applySurveyEvent(
      admin,
      request.headers.get("svix-id"),
      event.kind === "hard_bounce"
        ? { kind: "hard_bounce", messageId: event.messageId, message: event.message }
        : { kind: "complaint", messageId: event.messageId },
    ).catch((error) => {
      console.error(
        JSON.stringify({ event: "survey_event_failed", error: String(error) }),
      );
      return false;
    });
    if (applied) return NextResponse.json({ ok: true });
    // …or a recovery email's (P3 spec 62): the address is suppressed.
    const recovery = await applyRecoveryBounce(admin, event.messageId, event.kind).catch(
      () => false,
    );
    if (recovery) return NextResponse.json({ ok: true });
  }
  const { data: row } = await admin
    .from("owner_email_log")
    .select("id, recipient")
    .eq("provider_message_id", event.messageId)
    .maybeSingle();

  // A signer's email bounced (P3 spec 28): their request pauses.
  if (event.kind === "hard_bounce") {
    const { pauseForBounce } = await import("@/domains/signatures/engine");
    await pauseForBounce(admin, event.messageId).catch((error) =>
      console.error(
        JSON.stringify({ event: "signature_bounce_failed", error: String(error) }),
      ),
    );
  }
  if (event.kind === "hard_bounce" || event.kind === "complaint") {
    const addresses = [...new Set([...event.to, ...(row ? [row.recipient] : [])])];
    if (addresses.length > 0) {
      await admin.from("email_suppressions").upsert(
        addresses.map((email) => ({
          email,
          reason: event.kind === "hard_bounce" ? "hard_bounce" : "complaint",
          provider_message_id: event.messageId,
        })),
        { onConflict: "email", ignoreDuplicates: true },
      );
    }
    if (row) {
      await admin
        .from("owner_email_log")
        .update(
          event.kind === "hard_bounce"
            ? { status: "bounced", last_error: suppressedMessage(row.recipient) }
            : {
                last_error: `${row.recipient} marked it as spam, so no more emails go there.`,
              },
        )
        .eq("id", row.id);
    }
  } else if (event.kind === "soft_bounce" && row) {
    await admin
      .from("owner_email_log")
      .update({
        last_error: `Delayed: ${event.message ?? "the inbox didn't take it yet"}`.slice(
          0,
          500,
        ),
      })
      .eq("id", row.id);
  }
  return NextResponse.json({ ok: true });
}
