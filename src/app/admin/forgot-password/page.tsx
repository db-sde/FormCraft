import type { Metadata } from "next";
import Link from "next/link";
import { AuthCard, AuthNotice } from "@/components/auth/auth-ui";
import { ForgotForm } from "./forgot-form";

export const metadata: Metadata = { title: "Reset your password" };

/** Staff "Forgot password?" (decided 1 Dec 2026). */
export default async function StaffForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ expired?: string }>;
}) {
  const { expired } = await searchParams;
  return (
    <main className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="w-full sm:max-w-[420px]">
        <AuthCard
          title="Reset your password"
          subtitle="Enter your staff email. We'll email a link; after it, you'll confirm with your authenticator and choose a new password."
        >
          {expired && (
            <AuthNotice tone="error">
              That reset link has expired or was already used. Ask for a new one.
            </AuthNotice>
          )}
          <ForgotForm />
          <p className="text-muted-foreground text-center text-sm">
            <Link href="/admin/login" className="underline underline-offset-2">
              Back to sign in
            </Link>
          </p>
        </AuthCard>
      </div>
    </main>
  );
}
