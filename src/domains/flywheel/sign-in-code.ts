import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { renderEmailHtml } from "@/domains/notifications/email-layout";
import { defaultSender, type Send } from "@/domains/notifications/mailer";

type Client = SupabaseClient<Database>;

/**
 * "Email me a code" at Publish on /make (growth flywheel v1, screen 06b):
 * one step that makes a free account, or signs in to an existing one.
 * The server asks Supabase Auth for a one-time code (admin generateLink,
 * which creates the account if there isn't one and sends nothing) and
 * emails it from Haikuform; the person types it on the same page, so the
 * draft kept in this browser is still there. Supabase checks the code
 * (verifyOtp) and keeps its own expiry and single use.
 */
export async function sendSignInCode(
  admin: Client,
  email: string,
  send: Send | null = defaultSender(),
): Promise<{ ok: true } | { ok: false; message: string }> {
  if (!send) {
    return {
      ok: false,
      message: "Email codes aren't available right now. Continue with Google instead.",
    };
  }
  const { data, error } = await admin.auth.admin.generateLink({
    type: "magiclink",
    email,
  });
  const code = data?.properties?.email_otp;
  if (error || !code || !/^\d{6}$/.test(code)) {
    return { ok: false, message: "Couldn't send a code to that address. Try again." };
  }
  const sent = await send({
    to: [email],
    subject: `${code} is your Haikuform code`,
    html: renderEmailHtml({
      tag: "Your code",
      tagColor: "#17181c",
      title: code,
      body: "Enter this code on Haikuform to save and publish your form. It works once, for a short while.",
      fine: "Didn't ask for it? Ignore this email: nothing happens without the code.",
      sentTo: email,
    }),
    text: `Your Haikuform code is ${code}. Enter it on Haikuform to save and publish your form. Didn't ask for it? Ignore this email.`,
  });
  return sent.ok
    ? { ok: true }
    : { ok: false, message: "Couldn't send a code to that address. Try again." };
}
