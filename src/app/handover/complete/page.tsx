import type { Metadata } from "next";
import { z } from "zod";
import { Brand } from "@/components/app-shell/brand";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/lib/auth/require-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { syncStripeCheckout } from "@/domains/billing/checkout/stripe";
import { openHandedOverAction } from "../actions";

export const metadata: Metadata = {
  title: "Take over a workspace",
  robots: { index: false },
};

/** Back from paying for a handed-over workspace (P1 spec 1). */
export default async function HandoverCompletePage({
  searchParams,
}: {
  searchParams: Promise<{ ws?: string; session_id?: string; cancelled?: string }>;
}) {
  const { ws, session_id: sessionId, cancelled } = await searchParams;
  const { user } = await requireUser();
  const admin = createAdminClient();
  const id = z.string().uuid().safeParse(ws).success ? ws! : null;
  // Only the person who claimed the handover gets anything here.
  const { data: h } = id
    ? await admin
        .from("workspace_handovers")
        .select("status")
        .eq("workspace_id", id)
        .eq("claimed_by", user.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle()
    : { data: null };
  if (h && h.status === "pending" && sessionId && !cancelled)
    // Ask Stripe (the browser's return proves nothing); the webhook does
    // the same, and whichever is first applies.
    await syncStripeCheckout(admin, sessionId, id!).catch(() => false);
  const { data: now } = id
    ? await admin
        .from("workspace_handovers")
        .select("status")
        .eq("workspace_id", id)
        .eq("claimed_by", user.id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle()
    : { data: null };
  const { data: wsRow } =
    id && now?.status === "accepted"
      ? await admin.from("workspaces").select("name, owner_id").eq("id", id).maybeSingle()
      : { data: null };
  const yours = wsRow?.owner_id === user.id;

  return (
    <div className="bg-background flex min-h-dvh flex-col items-center gap-6 px-5 py-14">
      <Brand />
      <main className="border-ink bg-card shadow-card flex w-full max-w-[460px] flex-col gap-4 rounded-lg border p-7">
        {yours ? (
          <>
            <h1 className="font-heading text-[26px] leading-tight font-bold">
              {wsRow?.name} is yours
            </h1>
            <p className="text-[15px] leading-normal">
              Payment received. Its forms, responses, files and connections are all there.
            </p>
            <form action={openHandedOverAction.bind(null, id!)}>
              <Button type="submit">Open {wsRow?.name}</Button>
            </form>
          </>
        ) : !now ? (
          <>
            <h1 className="font-heading text-[26px] leading-tight font-bold">
              Nothing to show here
            </h1>
            <p className="text-muted-foreground text-[15px]">
              Open the handover link from your email again.
            </p>
          </>
        ) : cancelled ? (
          <>
            <h1 className="font-heading text-[26px] leading-tight font-bold">
              Payment not finished
            </h1>
            <p className="text-muted-foreground text-[15px]">
              Nothing was charged and nothing changed. Open the handover link from your
              email to choose again.
            </p>
          </>
        ) : (
          <>
            <h1 className="font-heading text-[26px] leading-tight font-bold">
              Waiting for the payment
            </h1>
            <p className="text-muted-foreground text-[15px]">
              The workspace becomes yours as soon as the payment is confirmed, usually
              within a minute. Reload this page to check.
            </p>
          </>
        )}
      </main>
    </div>
  );
}
