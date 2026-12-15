import { z } from "zod";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { hitRateLimit } from "@/domains/abuse";
import { createAdminClient } from "@/lib/supabase/admin";
import { runPrefill } from "@/domains/sources/prefill-run";
import "@/domains/connectors/registry";
import { apiError, getClientIp, readJsonBody } from "../shared";

/**
 * Prefill from a sheet (P2 spec 11): the public form asks here once, as
 * it opens, with the key from its link. The answer is only the mapped
 * answers of one row (never the row), or nothing: anything wrong, slow
 * (3 seconds) or over the rate limit opens the form empty. Keys are
 * personal data: they aren't logged.
 */
const Body = z.object({
  formId: z.string().uuid(),
  pf: z.string().max(1200).optional(),
  params: z.record(z.string().max(40), z.string().max(320)).optional(),
  hidden: z.record(z.string().max(40), z.string().max(320)).optional(),
});

const EMPTY = { status: "off", answers: {}, locked: [] };

export async function POST(request: NextRequest) {
  const parsed = Body.safeParse(await readJsonBody(request));
  if (!parsed.success) return apiError("invalid_body", "Invalid request.", 400);
  const id = parsed.data.formId;
  if (
    Object.keys(parsed.data.params ?? {}).length > 30 ||
    Object.keys(parsed.data.hidden ?? {}).length > 30
  )
    return apiError("invalid_body", "Invalid request.", 400);
  const admin = createAdminClient();
  // 30 a minute per form per address, 600 a minute per form.
  const [mine, all] = await Promise.all([
    hitRateLimit(admin, `prefill:${id}:${getClientIp(request)}`, 30, 60_000),
    hitRateLimit(admin, `prefill:${id}`, 600, 60_000),
  ]);
  if (!mine.allowed || !all.allowed) return NextResponse.json(EMPTY);
  try {
    const outcome = await runPrefill(admin, id, parsed.data);
    return NextResponse.json(outcome, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json(EMPTY);
  }
}
