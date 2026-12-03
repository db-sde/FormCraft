import "server-only";
import { headers } from "next/headers";
import { createAdminClient } from "@/lib/supabase/admin";
import { getClientIpFromHeaders } from "@/lib/http/client-ip";

export type StaffAuthEvent =
  "staff.sign_in" | "staff.step_up" | "staff.sign_out" | "staff.locked_out";

/**
 * Writes a staff sign-in event to the platform audit trail (QA AR1-06):
 * wrong passwords, wrong codes, lock-outs, sign-ins and sign-outs. These
 * happen before or outside a staff session, so the server records them
 * with the service role (staff_log_auth_event, nothing else). A failure
 * to log never stops the sign-in itself.
 */
export async function logStaffAuth(
  event: StaffAuthEvent,
  outcome: "succeeded" | "failed" | "denied",
  email: string | null | undefined,
  details: Record<string, string> = {},
): Promise<void> {
  try {
    const h = await headers();
    const { error } = await createAdminClient().rpc("staff_log_auth_event", {
      p_event: event,
      p_outcome: outcome,
      p_email: email ?? "",
      p_ip: await getClientIpFromHeaders(),
      p_user_agent: (h.get("user-agent") ?? "").slice(0, 300),
      p_details: details,
    });
    if (error) throw error;
  } catch (error) {
    console.error(
      JSON.stringify({
        event: "staff_auth_log_failed",
        action: event,
        error: String(error),
      }),
    );
  }
}

/** Whether an email belongs to active staff (service-role-only function). */
export async function isActiveStaffEmail(email: string): Promise<boolean> {
  const { data } = await createAdminClient().rpc("staff_email_active", {
    p_email: email,
  });
  return data === true;
}
