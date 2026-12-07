import type { Metadata } from "next";
import { Send } from "lucide-react";
import { AuthCard, AuthFooter } from "@/components/auth/auth-ui";
import { safeNextPath } from "@/lib/http/safe-next-path";
import { MagicLinkForm } from "./magic-link-form";

export const metadata: Metadata = { title: "Email me a sign-in link" };

/** Log in with a link by email, no password (phone fixes P2-13). */
export default async function MagicLinkPage({
  searchParams,
}: {
  searchParams: Promise<{ sent?: string; next?: string }>;
}) {
  const { sent, next: rawNext } = await searchParams;
  const next = rawNext ? safeNextPath(rawNext) : null;
  const back = next ? `/login?next=${encodeURIComponent(next)}` : "/login";
  if (sent) {
    return (
      <AuthCard
        icon={{ node: <Send /> }}
        title="Check your email"
        subtitle="If an account exists for that address, we've sent a link that signs you in. It works once and expires in 1 hour."
      >
        <AuthFooter text="Back to" link={{ href: back, label: "Log in" }} />
      </AuthCard>
    );
  }
  return (
    <AuthCard
      title="Email me a sign-in link"
      subtitle="We'll send a link that signs you in, no password needed."
    >
      <MagicLinkForm next={next} back={back} />
    </AuthCard>
  );
}
