import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthCard, AuthNotice } from "@/components/auth/auth-ui";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { StaffSignInForm } from "./sign-in-form";
import { isActiveStaffEmail } from "@/lib/admin/auth-log";
import { Brand } from "@/components/app-shell/brand";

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
  // A staff member half-way through signing in goes on to their code. A
  // customer's session in the same browser gets the staff sign-in form,
  // never the authenticator setup (phone fixes P0-6).
  const customerEmail =
    user && !(user.email && (await isActiveStaffEmail(user.email)))
      ? (user.email ?? "a customer account")
      : null;
  if (user && !customerEmail) redirect("/admin/two-factor");
  const { expired, signed_out: signedOut, locked } = await searchParams;
  return (
    <main className="[&_form_a]:text-primary [&_form_a:hover]:text-primary-hover grid min-h-dvh place-items-center px-4 py-10">
      <div className="flex w-full flex-col gap-6 sm:max-w-[420px] sm:items-center">
        <Brand href="/admin/login" className="self-start sm:self-center" />
        <AuthCard
          title="Haikuform staff"
          subtitle="For Haikuform staff accounts only. Every sign-in needs your authenticator."
        >
          {customerEmail && (
            <AuthNotice tone="info">
              You&apos;re signed in to Haikuform as {customerEmail}, which isn&apos;t a
              staff account. Sign in with your staff account to continue.
            </AuthNotice>
          )}
          {expired && (
            <AuthNotice tone="info">
              You&apos;re signed out. A session ends when you sign out (in any window,
              which signs you out everywhere), after 30 minutes without activity, or after
              12 hours. Sign in again to continue.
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
