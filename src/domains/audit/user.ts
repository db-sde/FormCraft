import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { audit, type AuditAction } from "./log";

/** An account-level security event, recorded in every workspace the
 * person belongs to so each workspace's admins can see it. */
export async function auditUser(
  admin: SupabaseClient<Database>,
  userId: string,
  action: AuditAction,
  extra: { actorEmail?: string | null; outcome?: "succeeded" | "failed" | "denied" } = {},
): Promise<void> {
  const { data } = await admin
    .from("workspace_members")
    .select("workspace_id")
    .eq("user_id", userId);
  await Promise.all(
    (data ?? []).map((m) =>
      audit(admin, {
        workspaceId: m.workspace_id,
        actorId: userId,
        action,
        target: { type: "user", id: userId },
        actorEmail: extra.actorEmail,
        outcome: extra.outcome,
      }),
    ),
  );
}

/** Sign-in events (P2 spec 13), in every workspace of the account they
 * concern. A failed sign-in is recorded against the account the email
 * belongs to, if any; nothing is recorded for unknown emails, and the
 * person signing in sees the same answer either way. Never throws. */
export async function auditSignIn(
  admin: SupabaseClient<Database>,
  email: string,
  action: "auth.signed_in" | "auth.sign_in_failed" | "auth.signed_out",
  userId?: string,
): Promise<void> {
  try {
    let id = userId;
    if (!id) {
      const { data } = await admin
        .from("profiles")
        .select("id")
        .eq("email", email.trim().toLowerCase())
        .maybeSingle();
      id = data?.id;
    }
    if (!id) return;
    await auditUser(admin, id, action, {
      actorEmail: email.trim().toLowerCase(),
      outcome: action === "auth.sign_in_failed" ? "failed" : "succeeded",
    });
  } catch {
    // Recording a sign-in never gets in the way of one.
  }
}
