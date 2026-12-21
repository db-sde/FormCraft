"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { cn } from "cn";
import { Check, FolderInput, Link2, Share2, TriangleAlert } from "lucide-react";
import { toast } from "@/lib/toast";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  moveFormAction,
  moveFormPreviewAction,
  type MovePreview,
} from "@/app/(dashboard)/move-form-actions";

/**
 * Move to workspace… (P1 spec 12, screen kit-02): pick another of the
 * agency's workspaces; responses move with the form unless left behind.
 */
export function MoveFormDialog({
  formId,
  open,
  onOpenChange,
}: {
  formId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog open={open} onOpenChange={(v) => !busy && onOpenChange(v)}>
      <DialogContent className="gap-0 p-0 sm:max-w-[640px]">
        {open && (
          <MoveBody formId={formId} onBusy={setBusy} onDone={() => onOpenChange(false)} />
        )}
      </DialogContent>
    </Dialog>
  );
}

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`;

function MoveBody({
  formId,
  onBusy,
  onDone,
}: {
  formId: string;
  onBusy: (busy: boolean) => void;
  onDone: () => void;
}) {
  const router = useRouter();
  const [preview, setPreview] = useState<MovePreview | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [targetId, setTargetId] = useState<string | null>(null);
  const [leave, setLeave] = useState(false);
  const [pending, start] = useTransition();

  useEffect(() => {
    let live = true;
    moveFormPreviewAction(formId)
      .then((r) => {
        if (!live) return;
        if (r.ok) setPreview(r.preview);
        else setFailed(r.message);
      })
      .catch(() => live && setFailed("Couldn't load your workspaces. Try again."));
    return () => {
      live = false;
    };
  }, [formId]);

  const target = preview?.targets.find((t) => t.id === targetId) ?? null;

  function move() {
    if (!target || !preview) return;
    onBusy(true);
    start(async () => {
      try {
        const result = await moveFormAction(formId, target.id, leave).catch(() => null);
        if (!result?.ok) {
          toast.error(result?.message ?? "Couldn't move the form. Try again.");
          return;
        }
        toast.success(`Moved to ${result.targetName}.`, {
          description: result.turnedOff.length
            ? `Turned off until you reconnect: ${result.turnedOff.join(", ")}.`
            : undefined,
          duration: 8000,
        });
        onDone();
        router.refresh();
      } finally {
        onBusy(false);
      }
    });
  }

  const oldPath = preview?.sourceDomain
    ? `${preview.sourceDomain}/${preview.slug}`
    : null;
  const newPath = target
    ? target.domain
      ? `${target.domain}/${preview!.slug}`
      : `${preview!.appHost}/f/${preview!.slug}`
    : null;

  return (
    <>
      <DialogHeader className="border-border flex-row items-center gap-2.5 border-b px-6 py-4">
        <FolderInput className="size-[18px] shrink-0" aria-hidden />
        <DialogTitle className="text-[17px]">
          Move “{preview?.formTitle ?? "this form"}” to another workspace
        </DialogTitle>
        <DialogDescription className="sr-only">
          Choose the workspace this form moves to.
        </DialogDescription>
      </DialogHeader>
      <div className="flex max-h-[65vh] flex-col gap-4 overflow-y-auto px-6 py-5">
        {failed ? (
          <p role="alert" className="text-destructive text-sm">
            {failed}
          </p>
        ) : !preview ? (
          <p className="text-muted-foreground text-sm">Loading your workspaces…</p>
        ) : (
          <>
            <div className="flex flex-col gap-2">
              <span id="move-to" className="text-[13.5px] font-semibold">
                Move to
              </span>
              <div
                role="radiogroup"
                aria-labelledby="move-to"
                className="flex flex-col gap-2"
              >
                {preview.targets.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="radio"
                    aria-checked={targetId === t.id}
                    onClick={() => setTargetId(t.id)}
                    className={cn(
                      "fc-focus flex items-center gap-3 rounded-[12px] border px-3 py-2.5 text-left text-[14px]",
                      targetId === t.id
                        ? "border-foreground bg-accent ring-foreground ring-1"
                        : "border-input",
                    )}
                  >
                    <span
                      aria-hidden
                      className="grid size-8 shrink-0 place-items-center rounded-[8px] text-[12px] font-bold text-white"
                      style={{ background: t.colour }}
                    >
                      {t.initials}
                    </span>
                    <span className="min-w-0 flex-1 truncate">
                      <b className={targetId === t.id ? "" : "font-normal"}>{t.name}</b>
                      {t.home && (
                        <span className="text-muted-foreground text-[12.5px]">
                          {" "}
                          (your workspace)
                        </span>
                      )}
                    </span>
                    {t.domain && (
                      <span className="text-muted-foreground shrink-0 text-[12.5px]">
                        has its own domain
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
            <ul className="border-border flex flex-col gap-2.5 border-t pt-4 text-[13.5px]">
              <li className="flex gap-2.5">
                <Check className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>
                  <b>Moves with it:</b> questions, theme, logic, calculations
                  {preview.responses === 0
                    ? " and files."
                    : leave
                      ? " and files. The finished responses stay behind."
                      : `, files and ${preview.responses === 1 ? "its response" : `all ${plural(preview.responses, "response")}`}.`}
                </span>
              </li>
              <li className="flex gap-2.5">
                <Link2 className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>
                  <b>Links keep working.</b> The Haikuform link stays the same.
                  {oldPath && newPath && (
                    <>
                      {" "}
                      <code className="text-[12.5px]">{oldPath}</code> redirects to{" "}
                      <code className="text-[12.5px]">{newPath}</code>.
                    </>
                  )}
                  {oldPath && !newPath && (
                    <> {oldPath} redirects to its new address for 12 months.</>
                  )}
                </span>
              </li>
              <li className="flex gap-2.5">
                <Share2 className="mt-0.5 size-4 shrink-0" aria-hidden />
                <span>
                  <b>Shared brand kit items</b> stay linked.
                  {target && target.copies > 0
                    ? ` ${plural(target.copies, "item")} that ${target.copies === 1 ? "is" : "are"} only in ${preview.sourceName} ${target.copies === 1 ? "is" : "are"} copied across.`
                    : ""}
                </span>
              </li>
              {preview.turnedOff.length > 0 && (
                <li className="flex gap-2.5 text-[#7a5200]">
                  <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <span>
                    <b>Turned off until you reconnect:</b> {preview.turnedOff.join(", ")}.
                    They belong to {preview.sourceName}.
                  </span>
                </li>
              )}
              {preview.responses > 0 && (
                <li>
                  <label className="flex items-center gap-2.5">
                    <Checkbox
                      checked={leave}
                      onCheckedChange={(v) => setLeave(v === true)}
                    />
                    Leave the responses behind in {preview.sourceName}
                  </label>
                </li>
              )}
            </ul>
          </>
        )}
      </div>
      <DialogFooter className="border-border bg-muted/40 flex-row items-center gap-2.5 border-t px-6 py-3.5 sm:justify-between">
        <span className="text-muted-foreground hidden text-[12.5px] sm:block">
          The form stays live during the move.
        </span>
        <div className="flex gap-2.5">
          <Button variant="outline" disabled={pending} onClick={onDone}>
            Cancel
          </Button>
          <Button disabled={!target || pending} onClick={move}>
            {pending ? "Moving…" : "Move form"}
          </Button>
        </div>
      </DialogFooter>
    </>
  );
}
