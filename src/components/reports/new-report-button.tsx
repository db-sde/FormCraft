"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { createReportAction } from "@/app/(form)/forms/[id]/(sections)/responses/reports/report-actions";

/** "New report": makes one with every chart-friendly question and opens it. */
export function NewReportButton({ formId }: { formId: string }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const result = await createReportAction(formId);
          if (!result.ok) toast.error(result.message);
          else router.push(`/forms/${formId}/responses/reports/${result.id}`);
        })
      }
    >
      <Plus className="size-4" aria-hidden />
      New report
    </Button>
  );
}
