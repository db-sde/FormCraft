"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { buttonClass } from "@/components/admin/ui";
import { exportAuditAction } from "../../actions";

/** "Export": the trail as filtered, up to 5,000 entries; the export is
 * itself recorded. */
export function ExportAudit({
  filter,
}: {
  filter: {
    q?: string;
    staff?: string;
    changesOnly: boolean;
    since?: string;
    workspace?: string;
  };
}) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      className={buttonClass()}
      disabled={pending}
      onClick={() =>
        start(async () => {
          const result = await exportAuditAction(filter);
          if (!result.ok) {
            toast.error(result.error);
            return;
          }
          const blob = new Blob([result.csv], { type: "text/csv;charset=utf-8" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `haikuform-audit-${new Date().toISOString().slice(0, 10)}.csv`;
          a.click();
          URL.revokeObjectURL(url);
          toast.success(
            `Exported ${result.rows.toLocaleString("en-US")} entries${result.rows >= 5000 ? " (the most at once)" : ""}.`,
          );
        })
      }
    >
      {pending ? "Exporting…" : "Export"}
    </button>
  );
}
