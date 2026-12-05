"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { buttonClass } from "@/components/admin/ui";
import { exportCustomersAction } from "../../actions";

/** "Export CSV": the current filter, recorded in the audit trail. */
export function ExportCustomers({
  filter,
}: {
  filter: { q?: string; view?: string; plan?: string; since?: string };
}) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      className={buttonClass()}
      disabled={pending}
      onClick={() =>
        start(async () => {
          const result = await exportCustomersAction(filter);
          if (!result.ok) {
            toast.error(result.error);
            return;
          }
          const blob = new Blob([result.csv], { type: "text/csv;charset=utf-8" });
          const url = URL.createObjectURL(blob);
          const a = document.createElement("a");
          a.href = url;
          a.download = `haikuform-customers-${new Date().toISOString().slice(0, 10)}.csv`;
          a.click();
          URL.revokeObjectURL(url);
          toast.success(
            `Exported ${result.rows.toLocaleString("en-US")} rows. The export is in the audit trail.`,
          );
        })
      }
    >
      {pending ? "Exporting…" : "Export CSV"}
    </button>
  );
}
