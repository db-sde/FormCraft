import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { resolveClientIp } from "@/lib/http/ip";
import type { Database } from "@/lib/supabase/database.types";
import { isWriteSecretFor, WRITE_SECRET_COOKIE } from "@/domains/responses/write-secret";

/** Consistent error shape across every route handler — see docs/api.md. */
export function apiError(code: string, message: string, status: number) {
  return NextResponse.json({ error: { code, message } }, { status });
}

/** 403 before a form opens (P1 spec 5), with when it opens and the
 * server's clock, so the page can count down from the right time. */
export function notOpenResponse(opensAt: string) {
  return NextResponse.json(
    {
      error: {
        code: "form_not_open",
        message: "This form isn't open yet.",
        opensAt,
        serverNow: new Date().toISOString(),
      },
    },
    { status: 403 },
  );
}

/** The client address for rate-limit keying — see @/lib/http/ip for how
 * it is chosen and why the first X-Forwarded-For entry isn't trusted. */
export function getClientIp(request: NextRequest): string {
  return resolveClientIp((name) => request.headers.get(name));
}

const MAX_BODY_BYTES = 200_000;
/** Answers can be long (10,000 characters per long answer by default):
 * saving and submitting take up to 1 MB, so an over-long answer reaches
 * validation and is named ("Enter at most…") rather than refused whole
 * (QA FC5-05). */
export const ANSWERS_BODY_BYTES = 1_000_000;

/** Parses the request body as JSON, rejecting oversized payloads before
 * ever handing them to Zod — a public endpoint must not let an
 * arbitrarily large body reach validation. */
export async function readJsonBody(
  request: NextRequest,
  maxBytes = MAX_BODY_BYTES,
): Promise<unknown | null> {
  const contentLength = request.headers.get("content-length");
  if (contentLength && Number(contentLength) > maxBytes) return null;

  const text = await request.text();
  if (text.length > maxBytes) return null;
  if (text.length === 0) return {};

  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

/**
 * Refuses a write to a response from anyone without its write secret
 * (QA FC4-14). Null when the write may go ahead: the cookie matches, the
 * response predates secrets, or it doesn't exist (the route's own 404).
 */
export async function writeDenied(
  request: NextRequest,
  admin: SupabaseClient<Database>,
  responseId: string,
): Promise<NextResponse | null> {
  if (isWriteSecretFor(responseId, request.cookies.get(WRITE_SECRET_COOKIE)?.value)) {
    return null;
  }
  const { data } = await admin
    .from("responses")
    .select("write_protected")
    .eq("id", responseId)
    .maybeSingle();
  if (!data || !data.write_protected) return null;
  return apiError(
    "forbidden",
    "This response can only be changed from the browser that started it.",
    403,
  );
}

/** A timed quiz's window id (P3 spec 49), from the X-Quiz-Tab header. */
export function quizTab(request: NextRequest): string | null {
  const tab = request.headers.get("x-quiz-tab");
  return tab && /^[A-Za-z0-9_-]{8,64}$/.test(tab) ? tab : null;
}
