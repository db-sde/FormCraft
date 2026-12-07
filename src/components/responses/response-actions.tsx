"use client";

import { useEffect, useOptimistic, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MoreVertical, Star, Trash2 } from "lucide-react";
import {
  markSeenAction,
  setStarredAction,
} from "@/app/(form)/forms/[id]/(sections)/responses/records-actions";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/lib/toast";
import { deleteWithUndo } from "./pending-delete";
import { cn } from "cn";

/** Once the response is on screen, it's no longer new (P1-7). From the
 * page, not the server render, so a prefetched link marks nothing. */
export function MarkSeen({ formId, responseId }: { formId: string; responseId: string }) {
  useEffect(() => {
    void markSeenAction(formId, responseId);
  }, [formId, responseId]);
  return null;
}

/** Star a response to find it again under Starred (P1-7). */
export function StarButton({
  formId,
  responseId,
  starred,
  className,
}: {
  formId: string;
  responseId: string;
  starred: boolean;
  className?: string;
}) {
  const [shown, setShown] = useOptimistic(starred);
  const [, startTransition] = useTransition();
  return (
    <button
      type="button"
      aria-pressed={shown}
      aria-label="Star"
      title={shown ? "Starred" : "Star"}
      onClick={() =>
        startTransition(async () => {
          setShown(!shown);
          const result = await setStarredAction(formId, responseId, !shown);
          if (!result.ok) toast.error(result.message);
        })
      }
      className={cn(
        "fc-focus hover:bg-hover-wash grid size-11 shrink-0 place-items-center rounded-full",
        className,
      )}
    >
      <Star
        className={cn("size-5", shown && "fill-current text-[var(--chip-changes-fg)]")}
      />
    </button>
  );
}

/** A phone's "more" menu on a response: delete, with five seconds to
 * undo instead of a confirmation (P1-7). */
export function ResponsePhoneMenu({
  formId,
  responseId,
  listHref,
  noun = "Response",
}: {
  formId: string;
  responseId: string;
  listHref: string;
  noun?: "Response" | "Lead";
}) {
  const router = useRouter();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={`More for this ${noun.toLowerCase()}`}
        className="fc-focus hover:bg-hover-wash grid size-11 shrink-0 place-items-center rounded-full"
      >
        <MoreVertical className="size-5" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          variant="destructive"
          className="min-h-11"
          onSelect={() => {
            deleteWithUndo({
              formId,
              responseId,
              noun,
              onDeleted: () => router.refresh(),
            });
            router.push(listHref);
          }}
        >
          <Trash2 /> Delete {noun.toLowerCase()}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
