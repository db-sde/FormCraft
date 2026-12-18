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
 * (verifyOtp) and keeps single use; this app adds a 10-minute expiry
 * and 5 tries per code (src/app/make/actions.ts).
 *
 * The code's length is the Supabase project's setting (6 locally, 8 on
 * production), so any 6 to 10 digits are accepted (bug list HF-02: a
 * 6-only check refused every production code without a word).
 */
export const EMAIL_CODE = /^\d{6,10}$/;
/** How long a code works for, from when it was sent. */
export const EMAIL_CODE_TTL_MS = 10 * 60 * 1000;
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
  if (error || !code || !EMAIL_CODE.test(code)) {
    // The real reason goes to the server log, never to the browser.
    console.error(
      JSON.stringify({
        event: "make_code_failed",
        stage: "generate",
        error:
          error?.message ?? (code ? `unexpected code length ${code.length}` : "no code"),
      }),
    );
    return { ok: false, message: "Couldn't send a code to that address. Try again." };
  }
  const sent = await send({
    to: [email],
    subject: `${code} is your Haikuform code`,
    html: renderEmailHtml({
      tag: "Your code",
      tagColor: "#17181c",
      title: code,
      body: "Enter this code on Haikuform to save and publish your form. It works once, for 10 minutes.",
      fine: "Didn't ask for it? Ignore this email: nothing happens without the code.",
      sentTo: email,
    }),
    text: `Your Haikuform code is ${code}. Enter it on Haikuform to save and publish your form. Didn't ask for it? Ignore this email.`,
  });
  if (!sent.ok) {
    console.error(
      JSON.stringify({ event: "make_code_failed", stage: "send", error: sent.error }),
    );
    return { ok: false, message: "Couldn't send a code to that address. Try again." };
  }
  return { ok: true };
}
