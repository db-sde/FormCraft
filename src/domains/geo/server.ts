import "server-only";
import { after, NextResponse, type NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { resolveClientIp } from "@/lib/http/ip";
import { isWorkspaceMemberVisit } from "@/lib/auth/member-visit";
import { headerCountry } from "./countries";
import { COUNTRY_BLOCKED, isBlocked, textFor } from "./rule";
import { countryRuleFor } from "./lookup";
import { logCountryBlock, type BlockKind } from "./visit";

export { countryRuleFor, forgetCountryRule } from "./lookup";

/**
 * Restrict by country (P3 spec 54) on the server. The proxy keeps a
 * blocked visitor's browser away from the form; these checks are the
 * rule: starting, saving, uploading and sending each check the country
 * again (and sending checks phone numbers: ./lookup).
 */

type Admin = SupabaseClient<Database>;

function getClientIp(request: NextRequest): string {
  return resolveClientIp((name) => request.headers.get(name));
}
export const COUNTRY_HEADER = "x-vercel-ip-country";

/**
 * 403 `country_blocked` with the owner's message when the form keeps
 * this visitor's country out; null otherwise. A signed-in member of the
 * form's workspace is never blocked. The block is logged after the
 * reply, except on a test (it never counts in the form's numbers).
 */
export async function countryRefusal(
  request: NextRequest,
  admin: Admin,
  ref: { formId: string } | { responseId: string },
  kind: BlockKind = "submit",
): Promise<NextResponse | null> {
  const found = await countryRuleFor(admin, ref);
  // A test is checked like a live response (HF-108); members never are.
  if (!found?.rule) return null;
  const country = headerCountry(request.headers.get(COUNTRY_HEADER));
  if (!isBlocked(found.rule, country)) return null;
  if (await isWorkspaceMemberVisit(admin, found.workspaceId)) return null;
  const ip = getClientIp(request);
  const userAgent = request.headers.get("user-agent");
  if (!found.isTest)
    after(() => logCountryBlock({ formId: found.formId, country, kind, ip, userAgent }));
  // The API's error shape (docs/api.md).
  return NextResponse.json(
    {
      error: {
        code: "country_blocked",
        message: textFor(found.rule.message, null, found.language, COUNTRY_BLOCKED),
      },
    },
    { status: 403 },
  );
}

/** Logs a phone number refused for its country (after the reply). */
export function logPhoneBlock(request: NextRequest, formId: string): void {
  const country = headerCountry(request.headers.get(COUNTRY_HEADER));
  const ip = getClientIp(request);
  const userAgent = request.headers.get("user-agent");
  after(() => logCountryBlock({ formId, country, kind: "phone", ip, userAgent }));
}
