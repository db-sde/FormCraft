import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { listWorkspacesForCurrentUser } from "@/domains/workspaces";
import { logOutAction } from "../actions";
import { AuthActions, AuthCard } from "@/components/auth/auth-ui";
import { Button } from "@/components/ui/button";
import { currentAppHost } from "@/lib/white-label/current-app-host";

export const metadata: Metadata = { title: "Switch account", robots: { index: false } };

/**
 * Where the app sends a session that has no customer workspace and
 * can't get one, such as a Haikuform staff account opening /dashboard
 * (phone fixes P0-4). Never throws: it shows who is signed in and the
 * ways out (sign in with another account, or the staff portal).
 */
export default async function SwitchAccountPage() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  const all = await listWorkspacesForCurrentUser(supabase, user.id).catch(() => []);
  // On an agency's own sign-in address, only that agency's workspaces
  // count (white-label phase C).
  const { brand } = await currentAppHost();
  const workspaces = brand ? all.filter((w) => w.agencyId === brand.agencyId) : all;
  const hasWorkspace = workspaces.length > 0;
  if (brand && !hasWorkspace) {
    return (
      <AuthCard
        title="No access here"
        subtitle={`You're signed in as ${user.email ?? "an account"}, which doesn't have access to ${brand.whiteLabel.productName}. Ask the person who invited you, or sign in with another account.`}
      >
        <AuthActions>
          <form action={logOutAction} className="w-full">
            <Button type="submit" size="auth" className="h-[52px] w-full sm:h-[46px]">
              Sign in with another account
            </Button>
          </form>
        </AuthActions>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title={hasWorkspace ? "Your account" : "This account has no forms"}
      subtitle={
        hasWorkspace
          ? `You're signed in as ${user.email ?? "this account"}.`
          : `You're signed in as ${user.email ?? "an account"}, which isn't part of a customer workspace. A Haikuform staff account can't build forms: use the staff portal, or sign in with your own account.`
      }
    >
      <AuthActions>
        {hasWorkspace && (
          <Button asChild size="auth" className="h-[52px] w-full sm:h-[46px]">
            <Link href="/dashboard">Go to your forms</Link>
          </Button>
        )}
        <form action={logOutAction} className="w-full">
          <Button
            type="submit"
            size="auth"
            variant={hasWorkspace ? "outline" : "default"}
            className="h-[52px] w-full sm:h-[46px]"
          >
            Sign in with another account
          </Button>
        </form>
        {!hasWorkspace && (
          <Button
            asChild
            size="auth"
            variant="outline"
            className="h-[52px] w-full sm:h-[46px]"
          >
            <Link href="/admin">Go to the staff portal</Link>
          </Button>
        )}
      </AuthActions>
    </AuthCard>
  );
}
