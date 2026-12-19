"use client";

import { useEffect, useTransition } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { confirmDialog } from "@/components/ui/confirm";
import { toast } from "@/lib/toast";
import { deleteReportAction } from "../report-actions";

/**
 * A report that can't be shown still leaves its owner a way out (bug
 * list HF-40): try again, go back to the reports, or delete it.
 */
export default function ReportError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const { id: formId, reportId } = useParams<{ id: string; reportId: string }>();
  const router = useRouter();
  const [deleting, start] = useTransition();

  const remove = async () => {
    const ok = await confirmDialog({
      title: "Delete this report?",
      description: "Its shared link stops working. Your responses aren't touched.",
      confirmLabel: "Delete report",
      destructive: true,
    });
    if (!ok) return;
    start(async () => {
      const result = await deleteReportAction(formId, reportId);
      if (!result.ok) return void toast.error(result.message);
      toast.success("Report deleted.");
      router.push(`/forms/${formId}/responses/reports`);
    });
  };

  return (
    <div role="alert" className="mx-auto flex max-w-[520px] flex-col gap-3 py-12">
      <h1 className="font-heading text-[20px] font-bold">
        This report couldn&apos;t open
      </h1>
      <p className="text-muted-foreground text-sm">
        Try again. If it keeps happening, you can delete it and make a new one; your
        responses aren&apos;t touched.
        {error.digest ? ` Error ID: ${error.digest}.` : ""}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button onClick={reset}>Try again</Button>
        <Button asChild variant="outline">
          <Link href={`/forms/${formId}/responses/reports`}>All reports</Link>
        </Button>
        <Button variant="outline" disabled={deleting} onClick={() => void remove()}>
          {deleting && <ButtonSpinner />}
          Delete report
        </Button>
      </div>
    </div>
  );
}
