"use server";

import { hitRateLimit } from "@/domains/abuse";
import { verifyCertificate, type VerifyOutcome } from "@/domains/leads/certificates";
import { getClientIpFromHeaders } from "@/lib/http/client-ip";
import { createAdminClient } from "@/lib/supabase/admin";

export type VerifyState = {
  outcome: VerifyOutcome | "rate_limited" | "no_file";
  id: string;
} | null;

const MAX_FILE_BYTES = 512 * 1024;

/**
 * The public certificate check (P2 spec 5): does this file match the
 * certificate we sealed under this id? The answer is yes or no, and
 * nothing else about the response. 20 checks an hour per address.
 */
export async function verifyCertificateAction(
  _previous: VerifyState,
  formData: FormData,
): Promise<VerifyState> {
  const id = String(formData.get("id") ?? "")
    .trim()
    .toUpperCase();
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { outcome: "no_file", id };
  const admin = createAdminClient();
  const ip = await getClientIpFromHeaders();
  if (!(await hitRateLimit(admin, `consent-verify:${ip}`, 20, 60 * 60 * 1000)).allowed) {
    return { outcome: "rate_limited", id };
  }
  if (file.size > MAX_FILE_BYTES) return { outcome: "unreadable", id };
  return { outcome: await verifyCertificate(admin, id, await file.text()), id };
}
