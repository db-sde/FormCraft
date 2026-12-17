"use client";

import { useTransition } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { StatusChip } from "@/components/ui/status-chip";
import { toast } from "@/lib/toast";
import { newScheduleAction } from "@/app/(form)/forms/[id]/(sections)/share/recurring/actions";
import { SCHEDULE_STATUS } from "./schedule-view";

export type ScheduleItem = {
  id: string;
  name: string;
  status: string;
  /** "Monthly, first Tuesday". */
  rule: string;
  listName: string | null;
  wavesSent: number;
  /** "Next wave Tue 5 Jan 2027". */
  next: string | null;
};

/** Share → Recurring surveys (P3 spec 42). */
export function SchedulesCard({
  formId,
  schedules,
  canEdit,
  locked,
}: {
  formId: string;
  schedules: ScheduleItem[];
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
        <Button
          size="sm"
          className="w-fit"
          disabled={busy}
          onClick={() =>
            start(async () => {
              const r = await newScheduleAction(
                formId,
                Intl.DateTimeFormat().resolvedOptions().timeZone,
              );
              // Success redirects to the new schedule.
              if (r && !r.ok) toast.error(r.message);
            })
          }
        >
          <Plus /> New recurring survey
        </Button>
      )}
      {schedules.length > 0 ? (
        <ul
          className="divide-border border-border divide-y rounded-md border"
          data-testid="schedules-list"
        >
          {schedules.map((s) => {
            const status = SCHEDULE_STATUS[s.status] ?? SCHEDULE_STATUS.ended!;
            return (
              <li key={s.id}>
                <Link
                  href={`/forms/${formId}/share/recurring/${s.id}`}
                  className="hover:bg-muted/50 flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-sm"
                >
                  <span className="min-w-0 flex-1 truncate font-medium">{s.name}</span>
                  <StatusChip tone={status.tone} size="sm">
                    {status.label}
                  </StatusChip>
                  <span className="text-muted-foreground text-xs">
                    {s.rule} · {s.listName ?? "No list yet"} · {s.wavesSent}{" "}
                    {s.wavesSent === 1 ? "wave" : "waves"}
                    {s.next ? ` · ${s.next}` : ""}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-muted-foreground text-[13.5px]">
          No recurring surveys yet. Send this form to a list every week, month or quarter,
          and follow how the answers move.
        </p>
      )}
    </div>
  );
}
