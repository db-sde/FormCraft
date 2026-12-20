"use client";

import { useMemberCan } from "@/components/shared/member-permissions";
import { createContext, useContext, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "@/lib/toast";
import {
  Archive,
  ArchiveRestore,
  Copy,
  Ellipsis,
  EllipsisVertical,
  Eye,
  EyeOff,
  Inbox,
  Link2,
  Link2Off,
  PencilLine,
  Rocket,
  Send,
  TextCursorInput,
  Trash2,
  FolderInput,
  LayoutTemplate,
  UsersRound,
} from "lucide-react";
import {
  publishAction,
  renameFormAction,
  unpublishAction,
} from "@/app/(form)/forms/[id]/actions";
import {
  duplicateFormAction,
  formLeadCountAction,
  moveFormToFolderAction,
} from "@/app/(dashboard)/actions";
import type { FormListItem } from "@/domains/forms";
import { Input } from "@/components/ui/input";
import { Button, ButtonSpinner } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { cn } from "cn";
import { useArchiveForm } from "@/components/forms/use-archive-form";
import { SaveTemplateDialog } from "./save-template-dialog";
import { MoveFormDialog } from "./move-form-dialog";
import { deleteFormWithUndo } from "./pending-form-delete";

/**
 * The ⋯ menu on a form card or row, with its rename and delete dialogs.
 * `onDuplicating` lets the list show a "Duplicating…" placeholder card
 * while the copy is made.
 */
/** Viewers get the read-only parts of the menu (set by FormsBrowser). */
export const CanEditContext = createContext(true);
/** Whether "Move to workspace…" is offered (P1 spec 12). */
export const CanMoveContext = createContext(false);
/** The workspace's folders, for "Move to folder". */
export const FoldersContext = createContext<{ id: string; name: string }[]>([]);
/** Changes shown in the list straight away, before the refreshed list
 * arrives (QA FC15-28): a form archived or deleted, or renamed. */
export const ListEditsContext = createContext<{
  hide: (id: string) => void;
  /** Back in the list: a delete was undone or failed. */
  show: (id: string) => void;
  rename: (id: string, title: string) => void;
}>({ hide: () => undefined, show: () => undefined, rename: () => undefined });

export function FormActionsMenu({
  form,
  vertical = false,
  onDuplicating,
  className,
}: {
  form: FormListItem;
  vertical?: boolean;
  /** Called with true when a copy starts; then false, with the copy's id
   * when it was made. */
  onDuplicating?: (pending: boolean, copyId?: string) => void;
  className?: string;
}) {
  const router = useRouter();
  const canEdit = useContext(CanEditContext);
  const folders = useContext(FoldersContext);
  const canMove = useContext(CanMoveContext);
  const [moving, setMoving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmUnpublish, setConfirmUnpublish] = useState(false);
  // Only what this member may do (retest HF-25).
  const seeResponses = useMemberCan("view_responses");
  const canPublish = useMemberCan("publish");
  // Leads go with the form, so the delete dialog says how many.
  const [leadCount, setLeadCount] = useState<number | null>(null);
  const [renaming, setRenaming] = useState(false);
  // "Save as template" (F-61).
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [newTitle, setNewTitle] = useState(form.title);
  const [pending, startTransition] = useTransition();
  const edits = useContext(ListEditsContext);
  const archive = useArchiveForm(() => {
    edits.hide(form.id);
    router.refresh();
  });

  function copyLink() {
    const url = `${window.location.origin}/f/${form.slug}`;
    navigator.clipboard.writeText(url).then(
      () => toast.success("Link copied.", { description: "Paste it anywhere to share." }),
      () =>
        toast.error("Couldn't copy the link.", {
          description: "Your browser blocked the clipboard.",
          duration: 8000,
        }),
    );
  }

  function rename() {
    startTransition(async () => {
      const result = await renameFormAction(form.id, newTitle, { syncWelcome: true });
      if (result.ok) {
        setRenaming(false);
        edits.rename(form.id, result.title);
        toast.success("Renamed.");
        router.refresh();
      } else {
        toast.error(result.message, { duration: 8000 });
      }
    });
  }

  function askToDelete() {
    setLeadCount(null);
    setConfirmDelete(true);
    if (form.responseCount > 0 || form.incompleteCount > 0) {
      void formLeadCountAction(form.id).then(setLeadCount);
    }
  }

  function togglePublished() {
    startTransition(async () => {
      if (form.publishState === "live") {
        const result = await unpublishAction(form.id);
        setConfirmUnpublish(false);
        if (result.ok) toast("Unpublished.", { description: "The public link is off." });
        else toast.error(result.message, { duration: 8000 });
      } else {
        const result = await publishAction(form.id);
        if (result.ok) toast.success("Published.", { description: "Your form is live." });
        else
          toast.error("Couldn't publish.", {
            description: result.message,
            duration: 8000,
          });
      }
      router.refresh();
    });
  }

  function duplicate() {
    onDuplicating?.(true);
    startTransition(async () => {
      const result = await duplicateFormAction(form.id);
      onDuplicating?.(false, result.ok ? result.id : undefined);
      if (result.ok) {
        toast.success("Duplicated.", {
          description: `“${form.title} (copy)” is in your drafts.`,
          action: { label: "Open", onClick: () => router.push(`/forms/${result.id}`) },
        });
        router.refresh();
      } else {
        toast.error("Couldn't duplicate.", {
          description: "Check your connection and try again.",
          duration: 8000,
          action: { label: "Retry", onClick: duplicate },
        });
      }
    });
  }

  // Still confirmed first; then 5 seconds to undo (phone fixes P3).
  function remove() {
    setConfirmDelete(false);
    edits.hide(form.id);
    deleteFormWithUndo({
      formId: form.id,
      title: form.title,
      onUndo: () => edits.show(form.id),
      onDeleted: () => router.refresh(),
      onFailed: () => edits.show(form.id),
    });
  }

  const Icon = vertical ? EllipsisVertical : Ellipsis;
  const responses =
    form.responseCount === 1
      ? "1 response"
      : `${form.responseCount.toLocaleString()} responses`;

  return (
    <>
      {archive.dialog}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            aria-label={`Actions for “${form.title}”`}
            disabled={pending}
            className={cn(
              "fc-focus hover:bg-hover-wash aria-expanded:bg-hover-wash-strong relative z-10 grid size-8 shrink-0 place-items-center rounded-sm disabled:opacity-50",
              vertical && "size-11",
              className,
            )}
          >
            <Icon className="size-[18px]" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-[200px]">
          {canEdit && (
            <DropdownMenuItem asChild>
              <Link href={`/forms/${form.id}`}>
                <PencilLine /> Edit
              </Link>
            </DropdownMenuItem>
          )}
          {seeResponses && (
            <DropdownMenuItem asChild>
              <Link href={`/forms/${form.id}/responses`}>
                <Inbox /> Responses
              </Link>
            </DropdownMenuItem>
          )}
          {form.hasPublishedVersion && (
            <DropdownMenuItem onSelect={copyLink}>
              <Link2 /> Copy link
            </DropdownMenuItem>
          )}
          {canEdit && (
            <DropdownMenuItem asChild>
              <Link href={`/forms/${form.id}?preview=1`}>
                <Eye /> Preview
              </Link>
            </DropdownMenuItem>
          )}
          <DropdownMenuItem asChild>
            <Link href={`/forms/${form.id}/share`}>
              <Send /> Share
            </Link>
          </DropdownMenuItem>
          {canEdit && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                onSelect={() => {
                  setNewTitle(form.title);
                  setRenaming(true);
                }}
              >
                <TextCursorInput /> Rename
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={duplicate}>
                <Copy /> Duplicate
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setSavingTemplate(true)}>
                <LayoutTemplate /> Save as template
              </DropdownMenuItem>
              <DropdownMenuItem onSelect={() => archive.run(form.id, !form.archived)}>
                {form.archived ? (
                  <>
                    <ArchiveRestore /> Restore
                  </>
                ) : (
                  <>
                    <Archive /> Archive
                  </>
                )}
              </DropdownMenuItem>
              {folders.length > 0 && (
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger>
                    <FolderInput /> Move to folder
                  </DropdownMenuSubTrigger>
                  <DropdownMenuSubContent>
                    {[{ id: null, name: "No folder" }, ...folders].map((f) => (
                      <DropdownMenuItem
                        key={f.id ?? "none"}
                        disabled={(form.folderId ?? null) === f.id}
                        onSelect={async () => {
                          const result = await moveFormToFolderAction(form.id, f.id);
                          if (result.ok) {
                            toast.success(
                              f.id ? `Moved to ${f.name}.` : "Moved out of its folder.",
                            );
                            router.refresh();
                          } else {
                            toast.error(result.message);
                          }
                        }}
                      >
                        {f.name}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              )}
              {canMove && !form.archived && (
                <DropdownMenuItem onSelect={() => setMoving(true)}>
                  <FolderInput /> Move to workspace…
                </DropdownMenuItem>
              )}
              {/* An archived form is restored first, then published (QA
                  FC15-29): Restore is the action offered for it above. */}
              {!form.archived && canPublish && (
                <DropdownMenuItem
                  onSelect={() =>
                    form.publishState === "live"
                      ? setConfirmUnpublish(true)
                      : togglePublished()
                  }
                >
                  {form.publishState === "live" ? (
                    <>
                      <EyeOff /> Unpublish
                    </>
                  ) : (
                    <>
                      <Rocket /> Publish
                    </>
                  )}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem variant="destructive" onSelect={askToDelete}>
                <Trash2 /> Delete
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>

      {canMove && (
        <MoveFormDialog formId={form.id} open={moving} onOpenChange={setMoving} />
      )}

      <SaveTemplateDialog
        formId={form.id}
        formTitle={form.title}
        open={savingTemplate}
        onOpenChange={setSavingTemplate}
      />

      <Dialog open={renaming} onOpenChange={setRenaming}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename form</DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              rename();
            }}
          >
            <Input
              aria-label="Form name"
              value={newTitle}
              maxLength={200}
              onChange={(e) => setNewTitle(e.target.value)}
              autoFocus
            />
            <DialogFooter className="mt-5">
              <Button type="button" variant="outline" onClick={() => setRenaming(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={pending || !newTitle.trim()}
                data-loading={pending || undefined}
              >
                {pending && <ButtonSpinner />}
                {pending ? "Saving…" : "Save"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogMedia>
              <Trash2 />
            </AlertDialogMedia>
            <AlertDialogTitle>Delete &ldquo;{form.title}&rdquo;?</AlertDialogTitle>
            <AlertDialogDescription>
              The form
              {form.responseCount > 0 ? ` and its ${responses}` : ""} go
              {form.responseCount > 0 ? "" : "es"} to Trash for 30 days. You can restore
              {form.responseCount > 0 ? " them" : " it"} from there.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {form.hasPublishedVersion && (
            <div className="flex gap-2.5 rounded-sm border border-[var(--alert-error-border)] bg-[var(--alert-error-bg)] px-3 py-2.5 text-[13.5px] leading-[1.45] text-[var(--alert-error-fg)]">
              <Link2Off className="mt-px size-4 shrink-0" />
              <span>This form is live. Its public link stops working.</span>
            </div>
          )}
          {!!leadCount && (
            <div className="flex gap-2.5 rounded-sm border border-[var(--alert-error-border)] bg-[var(--alert-error-bg)] px-3 py-2.5 text-[13.5px] leading-[1.45] text-[var(--alert-error-fg)]">
              <UsersRound className="mt-px size-4 shrink-0" />
              <span>
                Its{" "}
                {leadCount === 1 ? "lead is" : `${leadCount.toLocaleString()} leads are`}{" "}
                removed from Leads too. Export them first if you want to keep them.
              </span>
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={pending}
              data-loading={pending || undefined}
              onClick={(e) => {
                e.preventDefault();
                remove();
              }}
            >
              {pending && <ButtonSpinner />}
              {pending ? "Deleting…" : "Delete form"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmUnpublish} onOpenChange={setConfirmUnpublish}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogMedia>
              <EyeOff />
            </AlertDialogMedia>
            <AlertDialogTitle>Unpublish &ldquo;{form.title}&rdquo;?</AlertDialogTitle>
            <AlertDialogDescription>
              Its public link and any embeds stop working straight away; people who open
              them see that the form isn&apos;t available. Your form and its responses are
              kept, and you can publish it again whenever you like.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Keep it live</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending}
              data-loading={pending || undefined}
              onClick={(e) => {
                e.preventDefault();
                togglePublished();
              }}
            >
              {pending && <ButtonSpinner />}
              {pending ? "Unpublishing…" : "Unpublish"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
