import type { Metadata } from "next";
import { AuthCard } from "@/components/auth/auth-ui";
import Link from "next/link";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { signInAgain } from "@/lib/admin/staff";
import { isActiveStaffEmail } from "@/lib/admin/auth-log";
import { redirect } from "next/navigation";
import { Button } from "@/components/ui/button";
import { cancelSignInAction } from "../actions";
import { CodeForm, AuthenticatorSetup } from "./two-factor-forms";

export const metadata: Metadata = { title: "Authenticator" };

/**
 * Staff always need their authenticator: to finish signing in, and again
 * (a fresh code) before a high-risk action, which the portal sends here
 * with `next`.
 */
export default async function StaffTwoFactorPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return signInAgain();
  // Authenticator setup only after a staff password check: a customer's
  // session goes to the staff sign-in form instead (phone fixes P0-6).
  if (!user.email || !(await isActiveStaffEmail(user.email))) redirect("/admin/login");
  const { data: factors } = await supabase.auth.mfa.listFactors();
  const hasFactor = Boolean(factors?.totp?.some((f) => f.status === "verified"));
  const { next } = await searchParams;
  const stepUp = Boolean(next);
  const back = next && /^\/admin(\/[\w\-/]*)?$/.test(next) ? next : "/admin";
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full sm:max-w-[420px]">
        <AuthCard
          title={
            hasFactor
              ? stepUp
                ? "Confirm it's you"
                : "Enter your code"
              : "Set up your authenticator"
          }
          subtitle={
            hasFactor
              ? stepUp
                ? "This action needs a fresh code from your authenticator app."
                : "Open your authenticator app and enter the 6-digit code."
              : "Staff accounts always use an authenticator app (like 1Password, Google Authenticator or Authy)."
          }
        >
          {hasFactor ? <CodeForm next={next} /> : <AuthenticatorSetup />}
          {stepUp ? (
            <Link className="mt-4 block text-center text-sm underline" href={back}>
              Not now, go back
            </Link>
          ) : (
            // A half-finished sign-in can be dropped (QA RT-04).
            <form action={cancelSignInAction} className="mt-4 text-center">
              <Button type="submit" variant="link" size="sm">
                Cancel and sign in with a different account
              </Button>
            </form>
          )}
        </AuthCard>
      </div>
    </main>
  );
}
