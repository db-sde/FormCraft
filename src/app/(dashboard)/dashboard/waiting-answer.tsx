"use client";

import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { answerInvitationAction } from "@/app/(dashboard)/settings/team-actions";
import { declineHandoverAction } from "@/app/handover/actions";

/** One invitation or handover, with its answers (HF-23). */
export function WaitingAnswer({
  kind,
  id,
  text,
}: {
  kind: "invite" | "handover";
  id: string;
  text: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const decline = () =>
    start(async () => {
      const r =
        kind === "invite"
          ? await answerInvitationAction(id, false)
          : await declineHandoverAction(id);
      if (!r.ok) return void toast.error(r.message);
      toast.success("Declined.");
      router.refresh();
    });
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-[14px]">
      <span className="min-w-0 flex-1">{text}</span>
      {kind === "invite" ? (
        <Button
          size="sm"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await answerInvitationAction(id, true);
              if (r && !r.ok) toast.error(r.message);
            })
          }
        >
          Accept
        </Button>
      ) : (
        <Button size="sm" asChild>
          <Link href={`/handover/${id}`}>Take it over</Link>
        </Button>
      )}
      <Button size="sm" variant="outline" disabled={pending} onClick={decline}>
        Decline
      </Button>
    </div>
  );
}
