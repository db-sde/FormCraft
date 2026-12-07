import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

type Client = SupabaseClient<Database>;

/** What a workspace has set up that some templates need (library
 * README §5): a payment account (Razorpay or Stripe, working), and at
 * least one booking type. */
export type WorkspaceSetup = { payments: boolean; bookings: boolean };

export async function workspaceSetup(
  supabase: Client,
  workspaceId: string,
): Promise<WorkspaceSetup> {
  const [{ data: connections }, { count }] = await Promise.all([
    supabase.rpc("integration_status", { p_workspace_id: workspaceId }),
    supabase
      .from("booking_types")
      .select("id", { count: "exact", head: true })
      .eq("workspace_id", workspaceId)
      .is("archived_at", null),
  ]);
  return {
    payments: (connections ?? []).some(
      (c) => (c.provider === "razorpay" || c.provider === "stripe") && c.status === "ok",
    ),
    bookings: (count ?? 0) > 0,
  };
}

export type SetupNeed = "payments" | "bookings";

/** What's still to set up for a form with these question types: a
 * Products question needs a payment account, a Booking question a
 * booking type. The form is made (and works) either way; this is what
 * the banner asks the owner to connect. */
export function setupNeeds(
  questionTypes: Iterable<string>,
  setup: WorkspaceSetup,
): SetupNeed[] {
  const types = new Set(questionTypes);
  const needs: SetupNeed[] = [];
  if (types.has("products") && !setup.payments) needs.push("payments");
  if (types.has("booking") && !setup.bookings) needs.push("bookings");
  return needs;
}

/** The same, from a library template's `requires` list. */
export function templateSetupNeeds(
  requires: readonly string[],
  setup: WorkspaceSetup,
): SetupNeed[] {
  return setupNeeds(
    [
      ...(requires.includes("payments") ? ["products"] : []),
      ...(requires.includes("bookings") ? ["booking"] : []),
    ],
    setup,
  );
}

export const SETUP_NEED_COPY: Record<
  SetupNeed,
  { text: string; link: string; href: string }
> = {
  payments: {
    text: "This form takes payments. Connect Razorpay or Stripe so orders are charged.",
    link: "Connect payments",
    href: "/settings?tab=connections",
  },
  bookings: {
    text: "This form books appointments. Make a booking type, then pick it in the booking question.",
    link: "Set up bookings",
    href: "/bookings",
  },
};
