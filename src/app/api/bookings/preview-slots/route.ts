import { z } from "zod";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { hitRateLimit } from "@/domains/abuse";
import { atLength, loadBookingType, slotsBetween } from "@/domains/bookings/server";

const Query = z.object({
  type: z.string().uuid(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  days: z.coerce.number().int().min(1).max(14).default(7),
  duration: z.coerce.number().int().min(5).max(480).optional(),
});

function addDays(date: string, days: number) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

/**
 * Free times for the builder's Preview (QA FC17-P11): the same slots the
 * live form shows, for a booking type in the signed-in creator's own
 * workspace (row-level security decides that). Nothing is held or booked.
 */
export async function GET(request: NextRequest) {
  const parsed = Query.safeParse(Object.fromEntries(request.nextUrl.searchParams));
  if (!parsed.success) {
    return NextResponse.json({ message: "Invalid request." }, { status: 400 });
  }
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ message: "Sign in again." }, { status: 401 });
  const { data: visible } = await supabase
    .from("booking_types")
    .select("id")
    .eq("id", parsed.data.type)
    .maybeSingle();
  if (!visible) {
    return NextResponse.json({ message: "Booking type not found." }, { status: 404 });
  }
  const admin = createAdminClient();
  const limited = await hitRateLimit(
    admin,
    `preview-slots:${user.id}`,
    120,
    10 * 60 * 1000,
  );
  if (!limited.allowed) {
    return NextResponse.json({ message: "Too many requests." }, { status: 429 });
  }
  const loaded = await loadBookingType(admin, parsed.data.type);
  const type = loaded ? atLength(loaded, parsed.data.duration) : null;
  if (!type) {
    return NextResponse.json({ message: "Booking type not found." }, { status: 404 });
  }
  const to = addDays(parsed.data.from, parsed.data.days - 1);
  const slots = await slotsBetween(admin, type, parsed.data.from, to);
  return NextResponse.json(
    {
      timeZone: type.rules.timeZone,
      durationMinutes: type.rules.durationMinutes,
      lengths: type.lengths,
      slots: slots.map((s) => s.start),
      maxDaysAhead: type.rules.maxDaysAhead,
    },
    { headers: { "cache-control": "no-store" } },
  );
}
