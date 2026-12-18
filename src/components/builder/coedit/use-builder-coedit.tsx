"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Dispatch, ReactNode, RefObject, SetStateAction } from "react";
import { MessageSquare } from "lucide-react";
import { toast } from "sonner";
import { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  applyCommands,
  commandTargets,
  diffCommands,
  editedParts,
  rebase,
  selectionTarget,
  withoutTargets,
} from "@/domains/coedit/commands";
import {
  HANDOVER_AFTER_MS,
  deleteRefusedMessage,
  editingMessage,
  restoredMessage,
  targetLabel,
  typedText,
} from "@/domains/coedit/rules";
import type { EditHistory } from "../edit-history";
import type { SaveState } from "../save-status";
import { readDraftRequest, type saveDraftRequest } from "../draft-requests";
import { useCoEditing, type DraftEvent } from "./use-coedit";
import { saveCommandsRequest } from "./requests";
import { QuestionRings } from "./presence";
import { openCounts, useComments } from "./comments";

type SaveResult = Awaited<ReturnType<typeof saveDraftRequest>>;

/** The parts the settings panel shows, which someone else can hold. */
function panelTargetOf(target: string | null): string | null {
  if (!target) return null;
  return target.startsWith("q:") || target.startsWith("ending:") || target === "design"
    ? target
    : null;
}

/**
 * Co-editing in the builder (P3 spec 50), the builder's side: faces,
 * cursors and locks come over the form's private channel (useCoEditing);
 * saves go as commands the server merges onto the stored draft, so two
 * people editing different questions both keep their changes; others'
 * changes are taken in with this tab's unsaved edits kept on top, and
 * Undo is rewritten so it only takes back this person's own steps.
 */
export function useBuilderCoedit({
  formId,
  draftVersionId,
  selection,
  revisionRef,
  savedSchemaRef,
  latestSchemaRef,
  isSavingRef,
  remoteRef,
  editGuardRef,
  setRawSchema,
  setSaveState,
  history,
  flushPendingSave,
}: {
  formId: string;
  draftVersionId: string;
  selection: Parameters<typeof selectionTarget>[0];
  revisionRef: RefObject<number>;
  savedSchemaRef: RefObject<FormSchemaV1>;
  latestSchemaRef: RefObject<FormSchemaV1>;
  isSavingRef: RefObject<boolean>;
  remoteRef: RefObject<boolean>;
  editGuardRef: RefObject<
    ((current: FormSchemaV1, next: FormSchemaV1) => boolean) | null
  >;
  setRawSchema: Dispatch<SetStateAction<FormSchemaV1>>;
  setSaveState: Dispatch<SetStateAction<SaveState>>;
  history: EditHistory<FormSchemaV1>;
  flushPendingSave: () => Promise<boolean>;
}) {
  const selectedTarget = selectionTarget(selection);
  const pendingRemoteRef = useRef(false);
  const [conflict, setConflict] = useState<{ holder: string; text: string } | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [asking, setAsking] = useState<string | null>(null);
  const flushRef = useRef(flushPendingSave);
  useEffect(() => {
    flushRef.current = flushPendingSave;
  });

  /** A newer stored draft, with this tab's unsaved edits kept on top (or
   * dropped, after a restore). */
  function takeServerDraft(server: FormSchemaV1, revision: number, discardLocal = false) {
    const base = savedSchemaRef.current;
    const local = latestSchemaRef.current;
    const next = discardLocal ? server : rebase(server, base, local);
    history.transform((step) => rebase(server, base, step));
    revisionRef.current = revision;
    savedSchemaRef.current = server;
    if (next !== local) {
      remoteRef.current = true;
      latestSchemaRef.current = next;
      setRawSchema(next);
    }
  }

  /** Reads the stored draft (a gap in revisions, someone else's restore). */
  async function catchUpWithServer(discardLocal = false) {
    const stored = await readDraftRequest(formId, draftVersionId);
    if (!stored || (!discardLocal && stored.revision <= revisionRef.current)) return;
    if (isSavingRef.current) {
      pendingRemoteRef.current = true;
      return;
    }
    const parsed = FormSchemaV1.safeParse(stored.schema);
    if (parsed.success) takeServerDraft(parsed.data, stored.revision, discardLocal);
  }

  function handleRemoteDraft(event: DraftEvent) {
    if (!event || typeof event.rev !== "number" || event.rev <= revisionRef.current)
      return;
    if (isSavingRef.current) {
      pendingRemoteRef.current = true;
      return;
    }
    if (!event.reload && event.ops && event.rev === revisionRef.current + 1) {
      try {
        takeServerDraft(applyCommands(savedSchemaRef.current, event.ops), event.rev);
        return;
      } catch {
        // Fall through to reading the stored draft.
      }
    }
    void catchUpWithServer();
  }

  const coedit = useCoEditing({
    formId,
    selected: selectedTarget,
    onDraft: (event) => handleRemoteDraft(event),
    onRestored: (event, by) => {
      void catchUpWithServer(true);
      toast(
        restoredMessage(
          by,
          new Intl.DateTimeFormat(undefined, {
            day: "numeric",
            month: "short",
            hour: "numeric",
            minute: "2-digit",
          }).format(Date.parse(event.snapshot_at)),
        ),
      );
    },
    onAsked: (event, by) => {
      const what = targetLabel(event.target, latestSchemaRef.current);
      toast(`${by} wants to edit ${what}`, {
        id: `coedit-ask-${event.target}`,
        duration: HANDOVER_AFTER_MS,
        action: {
          label: "Hand over",
          onClick: () => {
            // What's typed so far lands first.
            void flushRef
              .current()
              .then(() => coeditRef.current.lock(event.target, "handover"));
          },
        },
        cancel: {
          label: "Keep editing",
          onClick: () => void coeditRef.current.lock(event.target, "keep"),
        },
      });
    },
    onHandedOver: (target, got) => {
      setAsking((a) => (a === target ? null : a));
      if (got) {
        toast.success(
          `You can edit ${targetLabel(target, latestSchemaRef.current)} now.`,
        );
      } else toast("They're still editing. Try again in a moment.");
    },
  });
  const coeditRef = useRef(coedit);
  useEffect(() => {
    coeditRef.current = coedit;
  });

  const panelTarget = panelTargetOf(selectedTarget);
  const panelLock = panelTarget ? coedit.heldByOther(panelTarget) : null;
  const commentsRef = useRef<HTMLDivElement>(null);
  const { bundle: commentsBundle, refresh: refreshComments } = useComments(formId);
  const commentCounts = useMemo(
    () => openCounts(commentsBundle?.comments ?? []),
    [commentsBundle],
  );
  /** Rings on questions others have open, and open-comment counts. */
  const listMarks = useMemo(() => {
    const marks = new Map<string, ReactNode>();
    const ids = new Set<string>();
    for (const p of coedit.others) {
      for (const t of p.selected) if (t.startsWith("q:")) ids.add(t.slice(2));
    }
    for (const [target] of commentCounts)
      if (target.startsWith("q:")) ids.add(target.slice(2));
    for (const id of ids) {
      const here = coedit.others.filter((p) => p.selected.includes(`q:${id}`));
      const count = commentCounts.get(`q:${id}`) ?? 0;
      marks.set(
        id,
        <>
          {count > 0 && (
            <span
              title={`${count} comment${count === 1 ? "" : "s"}`}
              className="text-muted-foreground ml-auto flex shrink-0 items-center gap-0.5 text-[11px] font-semibold"
            >
              <MessageSquare className="size-3" />
              {count}
            </span>
          )}
          <QuestionRings people={here} />
        </>,
      );
    }
    return marks;
  }, [coedit.others, commentCounts]);

  /** Asks for a part someone else holds; it moves after 15 seconds
   * without an answer. */
  async function askToEdit(target: string) {
    setAsking(target);
    const first = await coeditRef.current.lock(target, "ask");
    if (first?.ok) {
      coeditRef.current.holdLocally([target]);
      setAsking(null);
      return;
    }
    await new Promise((r) => setTimeout(r, HANDOVER_AFTER_MS + 500));
    const second = await coeditRef.current.lock(target, "take");
    setAsking((a) => (a === target ? null : a));
    if (second?.ok) {
      coeditRef.current.holdLocally([target]);
      toast.success(`You can edit ${targetLabel(target, latestSchemaRef.current)} now.`);
    }
  }

  // Says no to an edit of a part someone else is editing (or to any edit
  // while viewing), with the spec's words.
  const blockedRef = useRef<{ message: string; at: number } | null>(null);
  useEffect(() => {
    editGuardRef.current = (current, next) => {
      const c = coeditRef.current;
      let message: string | null = null;
      if (c.readOnly) {
        message = c.viewMessage ?? "You're viewing this form.";
      } else if (c.mode === "edit") {
        const { targets, deleted } = commandTargets(diffCommands(current, next), current);
        for (const part of deleted) {
          const held = c.heldByOther(part);
          if (held) {
            message = deleteRefusedMessage(held.name);
            break;
          }
        }
        for (const part of message ? [] : targets) {
          const held = c.heldByOther(part);
          if (held) {
            message = `${editingMessage(held.name, targetLabel(part, current))}.`;
            break;
          }
        }
      }
      if (!message) return false;
      const said = message;
      queueMicrotask(() => {
        const last = blockedRef.current;
        if (!last || last.message !== said || Date.now() - last.at > 4000) {
          blockedRef.current = { message: said, at: Date.now() };
          toast.error(said);
        }
        setSaveState((s) =>
          s === "saving" && latestSchemaRef.current === savedSchemaRef.current
            ? "saved"
            : s,
        );
      });
      return true;
    };
    return () => {
      editGuardRef.current = null;
    };
  }, [editGuardRef, latestSchemaRef, savedSchemaRef, setSaveState]);

  /** Saves as commands: what changed since the draft this tab last had
   * from the server. */
  async function saveAsCommands(
    sent: FormSchemaV1,
  ): Promise<{ result: SaveResult; saved: FormSchemaV1 }> {
    const base = savedSchemaRef.current;
    const commands = diffCommands(base, sent);
    if (commands.length === 0) {
      return { result: { ok: true, revision: revisionRef.current }, saved: sent };
    }
    const reply = await saveCommandsRequest(formId, {
      draftVersionId,
      baseRevision: revisionRef.current,
      sessionId: coeditRef.current.sessionId,
      commands,
    });
    if (reply.ok) {
      coeditRef.current.holdLocally(commandTargets(commands, base).targets);
      if (!reply.schema) {
        return { result: { ok: true, revision: reply.revision }, saved: sent };
      }
      // Others' changes came with it: keep them, and this tab's later
      // edits on top.
      const server = reply.schema;
      const local = latestSchemaRef.current;
      const view = rebase(server, sent, local);
      history.transform((step) => rebase(server, sent, step));
      if (view !== local) {
        remoteRef.current = true;
        latestSchemaRef.current = view;
        setRawSchema(view);
      }
      return { result: { ok: true, revision: reply.revision }, saved: server };
    }
    if (reply.code === "held") {
      // Someone else has those parts now, or changed them while this tab
      // was offline (a lapsed lock, a refused delete, a restore): their
      // version stays; the rest of this tab's edits still go.
      const server = reply.schema;
      const local = latestSchemaRef.current;
      const parts = new Set(reply.targets?.length ? reply.targets : [reply.target]);
      const kept = withoutTargets(diffCommands(base, local), parts, base);
      const view = kept.length > 0 ? applyCommands(server, kept) : server;
      remoteRef.current = true;
      latestSchemaRef.current = view;
      setRawSchema(view);
      // A restore ('*') took everything back: show all this tab had typed.
      const lost = parts.has("*") ? editedParts(base, local) : [...parts];
      const typed = [...new Set(lost)]
        .map((t) => typedText(local, t))
        .filter(Boolean)
        .join("\n\n");
      if (reply.deleting) toast.error(deleteRefusedMessage(reply.holder));
      else if (parts.has("*") && !typed) {
        toast.error(
          `${reply.holder} restored an earlier version while you were offline. Your unsaved changes weren't kept.`,
        );
      } else setConflict({ holder: reply.holder, text: typed });
      return { result: { ok: true, revision: reply.revision }, saved: server };
    }
    return {
      result: {
        ok: false,
        code: reply.code === "invalid" ? "invalid" : "unknown",
        message: reply.message,
      },
      saved: sent,
    };
  }

  /** After a save: a teammate's change that came in meanwhile. */
  function afterSave() {
    if (pendingRemoteRef.current) {
      pendingRemoteRef.current = false;
      void catchUpWithServer();
    }
  }

  return {
    coedit,
    coeditRef,
    panelTarget,
    panelLock,
    commentsRef,
    commentsBundle,
    refreshComments,
    listMarks,
    askToEdit,
    takeServerDraft,
    saveAsCommands,
    afterSave,
    conflict,
    setConflict,
    historyOpen,
    setHistoryOpen,
    asking,
  };
}
