import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthCard } from "@/components/auth/auth-ui";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { NewPasswordForm } from "./new-password-form";

export const metadata: Metadata = { title: "Choose a new password" };

/**
 * Where a staff reset link lands (through /auth/confirm, which signs them
 * in for this). A code from the authenticator comes first, so the email
 * alone never resets a staff password (decided 1 Dec 2026).
 */
export default async function StaffResetPasswordPage() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/admin/forgot-password?expired=1");
  const [{ data: aal }, { data: factors }] = await Promise.all([
    supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
    supabase.auth.mfa.listFactors(),
  ]);
  const hasFactor = Boolean(factors?.totp?.some((f) => f.status === "verified"));
  if (hasFactor && aal?.currentLevel !== "aal2") {
    redirect(`/admin/two-factor?next=${encodeURIComponent("/admin/reset-password")}`);
  }
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full sm:max-w-[420px]">
        <AuthCard
          title="Choose a new password"
          subtitle={`For ${user.email}. Your other sessions are signed out when you save it.`}
        >
          <NewPasswordForm />
        </AuthCard>
      </div>
    </main>
  );
}
