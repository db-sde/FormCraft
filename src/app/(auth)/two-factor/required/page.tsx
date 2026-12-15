import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { requireUser } from "@/lib/auth/require-user";
import { verifiedTotpFactor } from "@/domains/identity/mfa";
import { AuthCard } from "@/components/auth/auth-ui";
import { TwoFactorSettings } from "@/components/dashboard/two-factor-settings";
import { logOutAction } from "../../actions";

export const metadata: Metadata = { title: "Set up two-factor authentication" };

/**
 * A workspace that requires 2FA for its members (P2 spec 13) sends
 * anyone without it here, at their next request. Once an authenticator
 * is set up (and the recovery codes seen), back to the app.
 */
export default async function TwoFactorRequiredPage() {
  const { supabase } = await requireUser();
  if (await verifiedTotpFactor(supabase)) redirect("/dashboard");
  return (
    <AuthCard
      title="Set up two-factor authentication"
      subtitle="Your workspace asks every member to use an authenticator app as well as their password. It takes a minute."
      icon={{ node: <ShieldCheck aria-hidden /> }}
    >
      <TwoFactorSettings enabled={false} remaining={0} />
      <form action={logOutAction} className="mt-4">
        <button
          type="submit"
          className="text-muted-foreground text-sm underline underline-offset-4"
        >
          Log out
        </button>
      </form>
    </AuthCard>
  );
}
