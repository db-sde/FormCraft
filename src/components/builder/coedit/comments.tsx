"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Check, MessageSquare, SendHorizontal, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  addCommentAction,
  deleteCommentAction,
  listCommentsAction,
  resolveCommentAction,
  type CommentsBundle,
} from "@/app/(form)/forms/[id]/coedit-actions";
import {
  COMMENT_MAX,
  commentPieces,
  initialsOf,
  mentionQuery,
  PRESENCE_COLOURS,
} from "@/domains/coedit/rules";
import type { CommentItem } from "@/domains/coedit/server";
import { Face } from "./presence";
import { cn } from "cn";
import { browserZone, formatDateTime } from "@/lib/time/format";

const REFRESH_MS = 20_000;

/** A stable colour per author (not presence order: they may be away). */
export function colourFor(id: string | null): string {
  if (!id) return PRESENCE_COLOURS[7];
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return PRESENCE_COLOURS[h % PRESENCE_COLOURS.length];
}

function timeOf(iso: string, now: number): string {
  if (now - Date.parse(iso) < 60_000) return "now";
  const sameDay = new Date(iso).toDateString() === new Date(now).toDateString();
  const zone = browserZone();
  const time = formatDateTime(iso, { ...zone, style: "time" });
  return sameDay
    ? time
    : `${formatDateTime(iso, { ...zone, style: "dayMonth" })}, ${time}`;
}

/** The form's comments, loaded and refreshed every 20 seconds. */
export function useComments(formId: string, initial?: CommentsBundle) {
  const [bundle, setBundle] = useState<CommentsBundle | null>(initial ?? null);
  const refresh = useCallback(async () => {
    const r = await listCommentsAction(formId).catch(() => null);
    if (r?.ok) setBundle(r);
  }, [formId]);
  useEffect(() => {
    let alive = true;
    const load = () => {
      void listCommentsAction(formId)
        .then((r) => {
          if (alive && r.ok) setBundle(r);
        })
        .catch(() => undefined);
    };
    if (!initial) load();
    const timer = setInterval(load, REFRESH_MS);
    window.addEventListener("focus", load);
    return () => {
      alive = false;
      clearInterval(timer);
      window.removeEventListener("focus", load);
    };
  }, [formId, initial]);
  return { bundle, refresh };
}

/** Open comments per part, for the speech-bubble counts. */
export function openCounts(comments: CommentItem[]): Map<string, number> {
  const open = new Set(
    comments.filter((c) => !c.parentId && !c.resolvedAt).map((c) => c.id),
  );
  const counts = new Map<string, number>();
  for (const c of comments) {
    const root = c.parentId ?? c.id;
    if (open.has(root)) counts.set(c.target, (counts.get(c.target) ?? 0) + 1);
  }
  return counts;
}

function Body({ body, names }: { body: string; names: string[] }) {
  return (
    <>
      {commentPieces(body, names).map((p, i) =>
        p.mention ? (
          <span key={i} className="font-bold text-[var(--hk-indigo,#3B4BC8)]">
            {p.text}
          </span>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}

function CommentRow({
  comment,
  names,
  now,
  mine,
  large,
  onDelete,
}: {
  comment: CommentItem;
  names: string[];
  now: number;
  mine: boolean;
  large?: boolean;
  onDelete: () => void;
}) {
  return (
    <div className="group flex items-start gap-2.5" data-testid="coedit-comment">
      <Face
        person={{
          initials: initialsOf(comment.author),
          colour: colourFor(comment.authorId),
          name: comment.author,
        }}
        size={large ? 32 : 28}
      />
      <div
        className={cn(
          "min-w-0 flex-1 leading-snug",
          large ? "text-[15px]" : "text-[13.5px]",
        )}
      >
        <b>{comment.author}</b>{" "}
        <span className="text-muted-foreground text-[12px]">
          {timeOf(comment.createdAt, now)}
        </span>
        <div className="break-words whitespace-pre-wrap">
          <Body body={comment.body} names={names} />
        </div>
      </div>
      {mine && (
        <button
          type="button"
          onClick={onDelete}
          aria-label="Delete this comment"
          className="fc-focus text-muted-foreground hover:text-foreground rounded p-1 opacity-0 group-hover:opacity-100 focus:opacity-100"
        >
          <Trash2 className="size-3.5" />
        </button>
      )}
    </div>
  );
}

/** "Reply, or @ to mention", with member suggestions. */
export function CommentInput({
  members,
  placeholder,
  disabled,
  large,
  onSend,
}: {
  members: { userId: string; name: string }[];
  placeholder: string;
  disabled?: boolean;
  large?: boolean;
  onSend: (body: string) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState("");
  const [pending, startTransition] = useTransition();
  const ref = useRef<HTMLTextAreaElement>(null);
  const query = mentionQuery(draft);
  const suggestions = useMemo(
    () =>
      query === null
        ? []
        : members
            .filter((m) => m.name.toLowerCase().includes(query.toLowerCase()))
            .slice(0, 5),
    [members, query],
  );
  function pick(name: string) {
    setDraft((d) => d.replace(/@([^@]*)$/, `@${name} `));
    ref.current?.focus();
  }
  function send() {
    const body = draft.trim();
    if (!body || pending) return;
    startTransition(async () => {
      if (await onSend(body)) setDraft("");
    });
  }
  return (
    <div className="relative">
      {suggestions.length > 0 && (
        <ul
          role="listbox"
          aria-label="Mention someone"
          className="bg-card border-border absolute bottom-full left-0 z-20 mb-1 w-full overflow-hidden rounded-[10px] border shadow-md"
        >
          {suggestions.map((m) => (
            <li key={m.userId}>
              <button
                type="button"
                role="option"
                aria-selected={false}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(m.name)}
                className="hover:bg-hover-wash flex w-full items-center gap-2 px-3 py-2 text-left text-[13.5px]"
              >
                <Face
                  person={{
                    initials: initialsOf(m.name),
                    colour: colourFor(m.userId),
                    name: m.name,
                  }}
                  size={22}
                />
                {m.name}
              </button>
            </li>
          ))}
        </ul>
      )}
      <div
        className={cn(
          "border-input bg-background flex items-end gap-2 rounded-[10px] border px-3 py-2",
          large && "min-h-12",
        )}
      >
        <textarea
          ref={ref}
          value={draft}
          disabled={disabled}
          rows={1}
          maxLength={COMMENT_MAX}
          aria-label={placeholder}
          placeholder={placeholder}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && suggestions.length === 0) {
              e.preventDefault();
              send();
            }
          }}
          className={cn(
            "placeholder:text-muted-foreground field-sizing-content max-h-32 min-h-6 flex-1 resize-none bg-transparent outline-none",
            large ? "text-[16px]" : "text-[13.5px]",
          )}
        />
        <button
          type="button"
          onClick={send}
          disabled={disabled || pending || !draft.trim()}
          aria-label="Send"
          className="fc-focus text-muted-foreground hover:text-foreground rounded p-0.5 disabled:opacity-40"
        >
          <SendHorizontal className="size-4" />
        </button>
      </div>
    </div>
  );
}

/**
 * The comments on one part (question, ending, Design): open threads with
 * their replies, Resolve, and a box to reply or start a thread.
 */
export function CommentThreads({
  formId,
  target,
  bundle,
  onChanged,
  large = false,
  hideInput = false,
}: {
  formId: string;
  target: string;
  bundle: CommentsBundle | null;
  onChanged: () => Promise<void> | void;
  large?: boolean;
  hideInput?: boolean;
}) {
  const [now] = useState(() => Date.now());
  const [showResolved, setShowResolved] = useState(false);
  if (!bundle) return null;
  if (bundle.gate) {
    return (
      <p
        className="text-muted-foreground text-[12.5px]"
        data-testid="coedit-comments-gate"
      >
        <MessageSquare className="mr-1 inline size-3.5" />
        {bundle.gate}
      </p>
    );
  }
  const names = bundle.members.map((m) => m.name);
  const roots = bundle.comments.filter((c) => c.target === target && !c.parentId);
  const open = roots.filter((c) => !c.resolvedAt);
  const resolved = roots.filter((c) => c.resolvedAt);
  const repliesOf = (id: string) => bundle.comments.filter((c) => c.parentId === id);
  const count = open.reduce((n, r) => n + 1 + repliesOf(r.id).length, 0);
  const current = open[open.length - 1] ?? null;

  async function send(body: string, parentId: string | null) {
    const r = await addCommentAction(formId, { target, parentId, body });
    if (!r.ok) {
      toast.error(r.message);
      return false;
    }
    await onChanged();
    return true;
  }
  async function resolve(id: string, resolvedNow: boolean) {
    const r = await resolveCommentAction(formId, id, resolvedNow);
    if (!r.ok) toast.error(r.message);
    await onChanged();
  }
  async function remove(id: string) {
    const r = await deleteCommentAction(formId, id);
    if (!r.ok) toast.error(r.message);
    await onChanged();
  }

  return (
    <section
      aria-label="Comments"
      className="flex flex-col gap-3"
      data-testid="coedit-comments"
    >
      <div className="flex items-center gap-2">
        <span className="text-muted-foreground text-[12px] font-bold">
          Comments{count > 0 ? ` · ${count}` : ""}
        </span>
        <span className="grow" />
        {current && bundle.canComment && (
          <Button
            size="sm"
            variant="ghost"
            className="h-7 px-2 text-[12.5px]"
            onClick={() => void resolve(current.id, true)}
          >
            <Check className="size-3.5" /> Resolve
          </Button>
        )}
      </div>
      {open.map((root) => (
        <div key={root.id} className="flex flex-col gap-3">
          {[root, ...repliesOf(root.id)].map((c) => (
            <CommentRow
              key={c.id}
              comment={c}
              names={names}
              now={now}
              large={large}
              mine={c.authorId === bundle.me}
              onDelete={() => void remove(c.id)}
            />
          ))}
          {root !== current && bundle.canComment && (
            <button
              type="button"
              className="text-muted-foreground self-start text-[12px] font-semibold hover:underline"
              onClick={() => void resolve(root.id, true)}
            >
              Resolve this thread
            </button>
          )}
        </div>
      ))}
      {!hideInput && bundle.canComment && (
        <CommentInput
          members={bundle.members.filter((m) => m.userId !== bundle.me)}
          placeholder={current ? "Reply, or @ to mention" : "Comment, or @ to mention"}
          large={large}
          onSend={(body) => send(body, current?.id ?? null)}
        />
      )}
      {resolved.length > 0 && (
        <button
          type="button"
          className="text-muted-foreground self-start text-[12px] font-semibold hover:underline"
          onClick={() => setShowResolved((v) => !v)}
        >
          {showResolved ? "Hide" : "Show"} resolved ({resolved.length})
        </button>
      )}
      {showResolved &&
        resolved.map((root) => (
          <div key={root.id} className="flex flex-col gap-2 opacity-70">
            {[root, ...repliesOf(root.id)].map((c) => (
              <CommentRow
                key={c.id}
                comment={c}
                names={names}
                now={now}
                mine={false}
                onDelete={() => undefined}
              />
            ))}
            {bundle.canComment && (
              <button
                type="button"
                className="text-muted-foreground self-start text-[12px] font-semibold hover:underline"
                onClick={() => void resolve(root.id, false)}
              >
                Reopen
              </button>
            )}
          </div>
        ))}
    </section>
  );
}
