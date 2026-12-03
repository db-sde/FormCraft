import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthCard, AuthNotice } from "@/components/auth/auth-ui";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { StaffSignInForm } from "./sign-in-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function StaffLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ expired?: string; signed_out?: string; locked?: string }>;
}) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user) redirect("/admin/two-factor");
  const { expired, signed_out: signedOut, locked } = await searchParams;
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full sm:max-w-[420px]">
        <AuthCard
          title="FormCraft staff"
          subtitle="For FormCraft staff accounts only. Every sign-in needs your authenticator."
        >
          {expired && (
            <AuthNotice tone="info">
              Your session ended: after 30 minutes without activity, after 12 hours, or
              because you signed out in another window. Sign in again to continue.
            </AuthNotice>
          )}
          {signedOut && (
            <AuthNotice tone="info">
              You&apos;re signed out, here and in every other window or device where you
              were signed in.
            </AuthNotice>
          )}
          {locked && (
            <AuthNotice tone="error">
              Too many wrong codes, so that sign-in was stopped. Wait 15 minutes, then
              sign in again.
            </AuthNotice>
          )}
          <StaffSignInForm />
        </AuthCard>
      </div>
    </main>
  );
}
