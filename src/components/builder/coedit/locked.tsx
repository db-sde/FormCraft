"use client";

import { Hand, MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { conflictMessage, editingMessage, initialsOf } from "@/domains/coedit/rules";
import { Face } from "./presence";

/** "Ravi Kumar is editing this question", with Comment and Ask to edit
 * (screen coedit-01): the panel under it is read-only. */
export function LockedBanner({
  holder,
  colour,
  what = "this question",
  asking,
  canAsk,
  onComment,
  onAsk,
}: {
  holder: string;
  colour: string;
  what?: string;
  asking: boolean;
  canAsk: boolean;
  onComment?: () => void;
  onAsk: () => void;
}) {
  return (
    <div
      role="status"
      data-testid="coedit-locked"
      className="flex flex-col gap-2.5 rounded-[12px] border p-3"
      style={{ borderColor: colour, background: `${colour}12` }}
    >
      <div className="flex items-center gap-2.5">
        <Face person={{ initials: initialsOf(holder), colour, name: holder }} size={28} />
        <div className="min-w-0 text-[13.5px] leading-snug">
          <b>{editingMessage(holder, what)}</b>
          <div className="text-muted-foreground text-[12.5px]">
            You can view it and comment.
          </div>
        </div>
      </div>
      <div className="flex gap-2">
        {onComment && (
          <Button size="sm" variant="outline" onClick={onComment}>
            <MessageSquare /> Comment
          </Button>
        )}
        {canAsk && (
          <Button size="sm" variant="outline" disabled={asking} onClick={onAsk}>
            <Hand /> {asking ? "Asked…" : "Ask to edit"}
          </Button>
        )}
      </div>
    </div>
  );
}

/** A lock lapsed and someone else changed the part (spec step 4): the
 * server's version stays; the person's text is shown to copy. */
export function ConflictDialog({
  conflict,
  onClose,
}: {
  conflict: { holder: string; text: string } | null;
  onClose: () => void;
}) {
  return (
    <AlertDialog open={conflict !== null} onOpenChange={(open) => !open && onClose()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Your change wasn&apos;t saved</AlertDialogTitle>
          <AlertDialogDescription>
            {conflict ? conflictMessage(conflict.holder) : ""}
          </AlertDialogDescription>
        </AlertDialogHeader>
        {conflict?.text ? (
          <textarea
            readOnly
            aria-label="Your text"
            value={conflict.text}
            className="border-input bg-background min-h-28 w-full rounded-[10px] border p-3 text-[14px]"
            onFocus={(e) => e.currentTarget.select()}
          />
        ) : null}
        <AlertDialogFooter>
          <AlertDialogAction onClick={onClose}>OK</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
