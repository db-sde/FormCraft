"use client";

import { useState, useTransition } from "react";
import { deleteUnfinishedAction } from "@/app/(form)/forms/[id]/(sections)/settings/recovery-actions";
import { Button } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/confirm";
import { toast } from "@/lib/toast";

/** Recovery emails (P3 spec 62): the Recovery page's chart and its
 * Unfinished list. */

export function RecoveryChart({
  daily,
}: {
  daily: { day: string; sent: number; recovered: number }[];
}) {
  const W = 560;
  const H = 180;
  const pad = { l: 28, r: 8, t: 10, b: 22 };
  const max = Math.max(1, ...daily.map((d) => Math.max(d.sent, d.recovered)));
  const step = (W - pad.l - pad.r) / Math.max(1, daily.length);
  const bar = Math.max(1.5, step / 2 - 1);
  const y = (v: number) => pad.t + (H - pad.t - pad.b) * (1 - v / max);
  const every = Math.ceil(daily.length / 6);
  return (
    <div className="mt-3">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="h-auto w-full"
        role="img"
        aria-label="Emails sent and responses recovered by day"
        data-testid="recovery-chart"
      >
        <line x1={pad.l} x2={W - pad.r} y1={y(0)} y2={y(0)} stroke="#e6e3dd" />
        <text x={pad.l - 6} y={y(max) + 4} fontSize="11" textAnchor="end" fill="#8a8883">
          {max}
        </text>
        <text x={pad.l - 6} y={y(0) + 4} fontSize="11" textAnchor="end" fill="#8a8883">
          0
        </text>
        {daily.map((d, i) => {
          const x = pad.l + i * step;
          return (
            <g key={d.day}>
              <rect
                x={x}
                y={y(d.sent)}
                width={bar}
                height={y(0) - y(d.sent)}
                fill="#c9c5bd"
              >
                <title>{`${d.day}: ${d.sent} sent`}</title>
              </rect>
              <rect
                x={x + bar + 1}
                y={y(d.recovered)}
                width={bar}
                height={y(0) - y(d.recovered)}
                fill="#1f7a4d"
              >
                <title>{`${d.day}: ${d.recovered} recovered`}</title>
              </rect>
              {i % every === 0 && (
                <text
                  x={x + bar}
                  y={H - 6}
                  fontSize="11"
                  textAnchor="middle"
                  fill="#8a8883"
                >
                  {d.day.slice(5).replace("-", "/")}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      <div className="text-muted-foreground mt-1 flex gap-4 text-[12.5px]">
        <span className="flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-sm bg-[#c9c5bd]" /> Sent
        </span>
        <span className="flex items-center gap-1.5">
          <span className="inline-block size-2.5 rounded-sm bg-[#1f7a4d]" /> Recovered
        </span>
      </div>
    </div>
  );
}

export type UnfinishedRow = {
  responseId: string;
  email: string;
  reached: string;
  lastActive: string;
  emailsSent: number;
};

export function UnfinishedTable({
  formId,
  items,
  canDelete,
}: {
  formId: string;
  items: UnfinishedRow[];
  canDelete: boolean;
}) {
  const [rows, setRows] = useState(items);
  const [pending, start] = useTransition();
  if (!rows.length)
    return <p className="text-muted-foreground text-[13.5px]">Nobody right now.</p>;
  async function remove(row: UnfinishedRow) {
    const ok = await confirmDialog({
      title: `Delete ${row.email}'s unfinished answers?`,
      description: "Their answers and files are deleted now. This can't be undone.",
      destructive: true,
    });
    if (!ok) return;
    start(async () => {
      const result = await deleteUnfinishedAction(formId, row.responseId);
      if (!result.ok) {
        toast.error(result.message);
        return;
      }
      setRows((prev) => prev.filter((r) => r.responseId !== row.responseId));
      toast.success("Deleted.");
    });
  }
  return (
    <div className="bg-card overflow-x-auto rounded-lg border">
      <table className="w-full text-[13.5px]" data-testid="unfinished-list">
        <thead className="text-muted-foreground text-left text-[12.5px]">
          <tr>
            <th className="px-4 py-2.5 font-medium">Email</th>
            <th className="px-4 py-2.5 font-medium max-sm:hidden">Last page</th>
            <th className="px-4 py-2.5 font-medium">Last active</th>
            <th className="px-4 py-2.5 font-medium max-sm:hidden">Emails sent</th>
            {canDelete && <th className="px-4 py-2.5" />}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.responseId} className="border-t">
              <td className="px-4 py-2.5 break-all">{r.email}</td>
              <td className="px-4 py-2.5 max-sm:hidden">{r.reached}</td>
              <td className="px-4 py-2.5 whitespace-nowrap">{r.lastActive}</td>
              <td className="px-4 py-2.5 tabular-nums max-sm:hidden">{r.emailsSent}</td>
              {canDelete && (
                <td className="px-4 py-2.5 text-right">
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={pending}
                    onClick={() => void remove(r)}
                  >
                    Delete
                  </Button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
