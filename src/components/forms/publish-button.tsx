"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/lib/toast";
import { publishAction } from "@/app/(form)/forms/[id]/actions";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { useMemberCan } from "@/components/shared/member-permissions";

/** Publishes the saved draft from pages other than the builder (the
 * builder has its own, which first flushes unsaved edits). */
export function PublishButton({
  formId,
  label = "Publish",
  size,
}: {
  formId: string;
  label?: string;
  size?: "default" | "lg";
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  // Not for a member who can't publish (bug list HF-25).
  if (!useMemberCan("publish")) return null;

  return (
    <Button
      type="button"
      size={size}
      className={size ? undefined : "h-[38px]"}
      data-loading={pending || undefined}
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await publishAction(formId);
          if (result.ok) {
            toast.success("Published.", { description: "Your form is live." });
            router.refresh();
          } else {
            toast.error("Couldn't publish.", { description: result.message });
          }
        })
      }
    >
      {pending && <ButtonSpinner />}
      {pending ? "Publishing…" : label}
    </Button>
  );
}
