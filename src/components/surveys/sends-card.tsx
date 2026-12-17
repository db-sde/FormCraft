"use client";

import { useTransition } from "react";
import Link from "next/link";
import { Mail, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusChip, type ChipTone } from "@/components/ui/status-chip";
import { LocalTime } from "@/components/local-time";
import { toast } from "@/lib/toast";
import {
  responseRate,
  SEND_STATUS_LABEL,
  type SendStatus,
} from "@/domains/surveys/model";
import { newSendAction } from "@/app/(form)/forms/[id]/(sections)/share/email/actions";

export type SendItem = {
  id: string;
  name: string;
  status: string;
  listName: string | null;
  at: string;
  total: number;
  completed: number;
};

export const SEND_TONE: Record<SendStatus, ChipTone> = {
  draft: "draft",
  scheduled: "pending",
  sending: "progress",
  paused: "changes",
  sent: "live",
  cancelled: "default",
};

/** Share → Email to a list (P3 spec 40): "Sends on this form" and a new
 * send. */
export function SendsCard({
  formId,
  sends,
  canEdit,
  locked,
}: {
  formId: string;
  sends: SendItem[];
  canEdit: boolean;
  locked: string | null;
}) {
  const [busy, start] = useTransition();
  if (locked)
    return (
      <div className="flex flex-col items-start gap-2 text-[13.5px]">
        <p className="text-muted-foreground">{locked}</p>
        <Button asChild variant="outline" size="sm">
          <Link href="/settings?tab=billing">See plans</Link>
        </Button>
      </div>
    );
  return (
    <div className="flex flex-col gap-3">
      {canEdit && (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            disabled={busy}
            onClick={() =>
              start(async () => {
                const r = await newSendAction(
                  formId,
                  Intl.DateTimeFormat().resolvedOptions().timeZone,
                );
                // Success redirects to the new send.
                if (r && !r.ok) toast.error(r.message);
              })
            }
          >
            <Plus /> New send
          </Button>
          <Button asChild variant="outline" size="sm">
            <Link href="/contacts">
              <Mail /> Contacts
            </Link>
          </Button>
        </div>
      )}
      {sends.length > 0 ? (
        <div className="flex flex-col">
          <h3 className="text-muted-foreground mb-1 text-xs font-semibold">
            Sends on this form
          </h3>
          <ul className="divide-border border-border divide-y rounded-md border">
            {sends.map((s) => {
              const status = s.status as SendStatus;
              return (
                <li key={s.id}>
                  <Link
                    href={`/forms/${formId}/share/email/${s.id}`}
                    className="hover:bg-muted/50 flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-sm"
                  >
                    <span className="min-w-0 flex-1 truncate font-medium">{s.name}</span>
                    <StatusChip tone={SEND_TONE[status] ?? "default"} size="sm">
                      {SEND_STATUS_LABEL[status] ?? s.status}
                    </StatusChip>
                    <span className="text-muted-foreground text-xs">
                      {s.listName ?? "No list yet"}
                      {s.status !== "draft" && (
                        <>
                          {" · "}
                          {s.total.toLocaleString("en-US")} people ·{" "}
                          {responseRate(s.completed, s.total)}% answered
                        </>
                      )}
                      {" · "}
                      <LocalTime iso={s.at} variant="date" />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      ) : (
        <p className="text-muted-foreground text-[13.5px]">
          No sends yet. Add people on the Contacts page, then start a send here.
        </p>
      )}
    </div>
  );
}
