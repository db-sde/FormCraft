import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  sendAppHostAuthEmail,
  type AuthEmailKind,
} from "@/domains/white-label/auth-emails";
import { currentAppHost } from "./current-app-host";

/**
 * On an agency's own sign-in address (white-label phase C), the sign-in
 * link, password reset and sign-up confirmation are made and emailed by
 * the server in the agency's name (domains/white-label/auth-emails.ts).
 * Returns null off an app host, so the caller uses Supabase's own email.
 */
export async function appHostAuthEmail(input: {
  kind: AuthEmailKind;
  email: string;
  next: string;
  password?: string;
  fullName?: string;
}): Promise<{ sent: boolean } | null> {
  const { brand } = await currentAppHost();
  if (!brand) return null;
  return sendAppHostAuthEmail(createAdminClient(), brand, input);
}
