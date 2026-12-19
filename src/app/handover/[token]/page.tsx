import type { Metadata } from "next";
import Link from "next/link";
import { Brand } from "@/components/app-shell/brand";
import { Button } from "@/components/ui/button";
import { createAdminClient } from "@/lib/supabase/admin";
import { createServerSupabaseClient } from "@/lib/supabase/server";
import { findHandover, handoverOpen, handoverReplaced } from "@/domains/agencies";
import { billingProviders } from "@/domains/billing/checkout/config";
import { featureEnabled } from "@/domains/flags";
import { requestCurrency } from "@/lib/http/visitor-currency";
import { PLAN_PRICES, PLAN_PRICES_INR } from "@/domains/billing/catalog";
import { HandoverPlans, type HandoverPlan } from "./handover-plans";
import { openHandedOverAction } from "../actions";

export const metadata: Metadata = {
  title: "Take over a workspace",
  robots: { index: false },
  // The token is in this URL: don't leak it to other sites.
  referrer: "no-referrer",
};

const PICKABLE = ["free", "starter", "pro", "business"] as const;

/** The handover link (P1 spec 1, screen agency-04's other end). */
export default async function HandoverPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const admin = createAdminClient();
  const {
    data: { user },
  } = await (await createServerSupabaseClient()).auth.getUser();
  // A link from the email, or the handover's id from the dashboard
  // (only for the address it was sent to, signed in).
  const h = await findHandover(admin, token, user?.email);
  const replaced = !h && (await handoverReplaced(admin, token));
  const here = `/handover/${token}`;
  const [ws, agency] = h
    ? await Promise.all([
        admin
          .from("workspaces")
          .select("id, name, owner_id")
          .eq("id", h.workspace_id)
          .maybeSingle(),
        admin.from("agencies").select("name").eq("id", h.agency_id).maybeSingle(),
      ])
    : [null, null];
  const name = ws?.data?.name ?? "the workspace";
  const agencyName = agency?.data?.name ?? "The agency";
  const open = h ? handoverOpen(h) : false;
  const signedInRight = !!user && (user.email ?? "").toLowerCase() === h?.to_email;

  let body: React.ReactNode;
  if (h?.status === "accepted" && signedInRight && ws?.data?.owner_id === user?.id) {
    body = (
      <>
        <h1 className="font-heading text-[26px] leading-tight font-bold">
          {name} is yours
        </h1>
        <p className="text-[15px] leading-normal">
          Its forms, responses, files and connections are all there.
        </p>
        <form action={openHandedOverAction.bind(null, h.workspace_id)}>
          <Button type="submit">Open {name}</Button>
        </form>
      </>
    );
  } else if (!h && replaced) {
    body = (
      <>
        <h1 className="font-heading text-[26px] leading-tight font-bold">
          This link was replaced
        </h1>
        <p className="text-muted-foreground text-[15px] leading-normal">
          The agency sent a newer one. Use the latest email, or sign in with the address
          it was sent to and take it over from your dashboard.
        </p>
      </>
    );
  } else if (!h || !open) {
    body = (
      <>
        <h1 className="font-heading text-[26px] leading-tight font-bold">
          This link doesn&apos;t work
        </h1>
        <p className="text-muted-foreground text-[15px] leading-normal">
          It may have expired (handover links last 14 days), been used already, or been
          cancelled. Ask the agency for a new one.
        </p>
      </>
    );
  } else if (!user) {
    body = (
      <>
        <h1 className="font-heading text-[26px] leading-tight font-bold">
          Take over {name}
        </h1>
        <p className="text-[15px] leading-normal">
          {agencyName} is handing {name} over to you. Sign in or create an account with{" "}
          <b>{h.to_email}</b> to choose its plan.
        </p>
        <div className="flex flex-wrap gap-2.5">
          <Button asChild>
            <Link href={`/login?next=${encodeURIComponent(here)}`}>Log in</Link>
          </Button>
          <Button asChild variant="outline">
            <Link href={`/signup?next=${encodeURIComponent(here)}`}>
              Create an account
            </Link>
          </Button>
        </div>
      </>
    );
  } else if (!signedInRight) {
    body = (
      <>
        <h1 className="font-heading text-[26px] leading-tight font-bold">
          Take over {name}
        </h1>
        <p className="text-sm text-[var(--alert-error-fg)]">
          This handover is for <b>{h.to_email}</b>, but you&apos;re signed in as{" "}
          <b>{user.email}</b>. Sign in with that address to take it over.
        </p>
      </>
    );
  } else {
    const [{ data: rows }, checkoutOn, currency] = await Promise.all([
      admin.rpc("public_plans"),
      featureEnabled("checkout", h.workspace_id),
      requestCurrency(),
    ]);
    const providers = checkoutOn ? billingProviders() : [];
    const plans: HandoverPlan[] = PICKABLE.map((id) => {
      const row = (rows ?? []).find((r) => r.id === id);
      return {
        id,
        name: row?.name ?? id,
        tagline: row?.tagline ?? "",
        usd:
          id === "free"
            ? { monthly: 0, annual: 0 }
            : row
              ? { monthly: Number(row.monthly_usd), annual: Number(row.annual_usd) }
              : PLAN_PRICES[id],
        inr:
          id === "free"
            ? { monthly: 0, annual: 0 }
            : row
              ? { monthly: Number(row.monthly_inr), annual: Number(row.annual_inr) }
              : PLAN_PRICES_INR[id],
      };
    });
    const { data: waiting } = await admin
      .from("billing_subscriptions")
      .select("id")
      .eq("workspace_id", h.workspace_id)
      .eq("status", "pending")
      .limit(1);
    body = (
      <>
        <h1 className="font-heading text-[26px] leading-tight font-bold">
          Take over {name}
        </h1>
        <p className="text-[15px] leading-normal">
          {agencyName} is handing {name} over to you. Its forms, responses, files, domains
          and connections come with it. Choose its plan: you can change it later.
          {h.keep_agency_access
            ? ` ${agencyName}'s team stays in as editors; you can remove them.`
            : ""}
        </p>
        {(waiting?.length ?? 0) > 0 && (
          <p className="rounded-sm bg-[var(--alert-warning-bg)] px-3 py-2.5 text-[13.5px] text-[var(--alert-warning-fg)]">
            A payment was started. If you&apos;ve paid, the workspace becomes yours as
            soon as it&apos;s confirmed: reload this page in a minute.
          </p>
        )}
        <HandoverPlans
          token={token}
          plans={plans}
          providers={providers}
          initialCurrency={currency}
        />
      </>
    );
  }

  return (
    <div className="bg-background flex min-h-dvh flex-col items-center gap-6 px-5 py-14">
      <Brand />
      <main className="border-ink bg-card shadow-card flex w-full max-w-[720px] flex-col gap-4 rounded-lg border p-7">
        {body}
      </main>
    </div>
  );
}
