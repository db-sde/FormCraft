"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import {
  CURSOR_FADE_MS,
  CURSOR_INTERVAL_MS,
  LOCK_RENEW_MS,
  peopleFrom,
  type Person,
  type PresenceEntry,
} from "@/domains/coedit/rules";
import type { Command } from "@/domains/coedit/commands";
import {
  coeditRequest,
  leaveRequest,
  type JoinReply,
  type LockReply,
  type LockView,
} from "./requests";

export type DraftEvent = {
  rev: number;
  session?: string;
  user?: string;
  ops?: Command[];
  reload?: boolean;
};
export type RestoredEvent = {
  rev: number;
  user: string;
  session: string;
  snapshot_at: string;
};
export type AskEvent = {
  target: string;
  holder_session: string;
  user: string;
  session: string;
};
export type Cursor = {
  session: string;
  userId: string;
  name: string;
  colour: string;
  x: number;
  y: number;
  at: number;
};

type LockEvent = {
  target?: string;
  user?: string;
  session?: string;
  expires_at?: string;
  released?: boolean;
  handed_over?: boolean;
  declined_session?: string;
};

function newSessionId(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export type CoEditing = ReturnType<typeof useCoEditing>;

/**
 * Co-editing in the builder (P3 spec 50), the browser's half: joins the
 * form (a seat, or view-only as the 11th person), the private Realtime
 * channel `form:{id}` for faces and cursors and the listen-only
 * `form-server:{id}` for the server's broadcasts (draft changes, locks,
 * asks, restores: no browser can post there), and keeps the seat, the
 * channel token and the selected part's lock fresh every 10 seconds.
 */
export function useCoEditing({
  formId,
  selected,
  onDraft,
  onRestored,
  onAsked,
  onHandedOver,
}: {
  formId: string;
  /** The part this tab has open ("q:{id}", "design", ...). */
  selected: string | null;
  onDraft: (event: DraftEvent) => void;
  onRestored: (event: RestoredEvent, by: string) => void;
  /** Someone asked for a lock this tab holds. */
  onAsked: (event: AskEvent, by: string) => void;
  /** A lock this tab asked for moved to it, or the ask was declined. */
  onHandedOver: (target: string, got: boolean) => void;
}) {
  const [sessionId] = useState(newSessionId);
  const [joinedAt] = useState(() => Date.now());
  const [mode, setMode] = useState<"joining" | "edit" | "view" | "solo">("joining");
  const [viewMessage, setViewMessage] = useState<string | null>(null);
  const [coEditing, setCoEditing] = useState(false);
  const [me, setMe] = useState<{ userId: string; name: string } | null>(null);
  const [entries, setEntries] = useState<PresenceEntry[]>([]);
  const [locks, setLocks] = useState<Map<string, LockView>>(new Map());
  const [cursors, setCursors] = useState<Map<string, Cursor>>(new Map());
  const [hideCursors, setHideCursors] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const channelRef = useRef<RealtimeChannel | null>(null);
  const serverChannelRef = useRef<RealtimeChannel | null>(null);
  const clientRef = useRef<SupabaseClient | null>(null);
  const lastCursorRef = useRef(0);
  const namesRef = useRef(new Map<string, string>());
  const callbacks = useRef({ onDraft, onRestored, onAsked, onHandedOver });
  useEffect(() => {
    callbacks.current = { onDraft, onRestored, onAsked, onHandedOver };
  });
  const selectedRef = useRef(selected);
  const modeRef = useRef(mode);
  useEffect(() => {
    selectedRef.current = selected;
    modeRef.current = mode;
  });

  const nameOf = useCallback((userId: string | undefined) => {
    if (!userId) return "A teammate";
    return namesRef.current.get(userId) ?? "A teammate";
  }, []);

  const applyLockEvent = useCallback((e: LockEvent) => {
    setLocks((current) => {
      const next = new Map(current);
      if (e.released) {
        for (const [target, lock] of next) {
          if (lock.sessionId === e.session && (!e.target || e.target === target)) {
            next.delete(target);
          }
        }
        return next;
      }
      if (e.target && e.user && e.session && e.expires_at) {
        next.set(e.target, {
          target: e.target,
          userId: e.user,
          name: namesRef.current.get(e.user) ?? "A teammate",
          sessionId: e.session,
          expiresAt: e.expires_at,
        });
      }
      return next;
    });
  }, []);

  // Join, then the channel.
  useEffect(() => {
    let cancelled = false;
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    async function connect(reply: JoinReply) {
      if (!reply.token) return;
      const client = clientRef.current ?? createClient();
      clientRef.current = client;
      await client.realtime.setAuth(reply.token);
      const channel = client.channel(`form:${formId}`, {
        config: {
          private: true,
          presence: { key: sessionId },
          broadcast: { self: false },
        },
      });
      channelRef.current = channel;
      channel
        .on("presence", { event: "sync" }, () => {
          const state = channel.presenceState<PresenceEntry>();
          const list: PresenceEntry[] = [];
          for (const metas of Object.values(state)) {
            const last = metas[metas.length - 1];
            if (last) {
              list.push(last);
              namesRef.current.set(last.userId, last.name);
            }
          }
          setEntries(list);
        })
        .on("broadcast", { event: "cursor" }, ({ payload }) => {
          const c = payload as Omit<Cursor, "at">;
          if (!c?.session || c.session === sessionId) return;
          setCursors((current) =>
            new Map(current).set(c.session, { ...c, at: Date.now() }),
          );
        })
        .subscribe((status) => {
          if (status === "SUBSCRIBED" && joined.current) {
            void channel.track(presencePayload());
          }
        });
      // The server's events: only the database posts on this topic.
      const server = client.channel(`form-server:${formId}`, {
        config: { private: true },
      });
      serverChannelRef.current = server;
      server
        .on("broadcast", { event: "draft" }, ({ payload }) => {
          const d = payload as DraftEvent;
          if (d?.session === sessionId) return;
          callbacks.current.onDraft(d);
        })
        .on("broadcast", { event: "locks" }, ({ payload }) => {
          const e = payload as LockEvent;
          applyLockEvent(e);
          if (e.handed_over && e.session === sessionId && e.target) {
            callbacks.current.onHandedOver(e.target, true);
          }
          if (e.declined_session === sessionId && e.target) {
            callbacks.current.onHandedOver(e.target, false);
          }
        })
        .on("broadcast", { event: "ask" }, ({ payload }) => {
          const a = payload as AskEvent;
          if (a?.holder_session === sessionId)
            callbacks.current.onAsked(a, nameOf(a.user));
        })
        .on("broadcast", { event: "restored" }, ({ payload }) => {
          const r = payload as RestoredEvent;
          setLocks(new Map());
          if (r?.session !== sessionId) callbacks.current.onRestored(r, nameOf(r.user));
        })
        .subscribe();
    }
    const joined = { current: null as { userId: string; name: string } | null };
    const presencePayload = (): PresenceEntry => ({
      userId: joined.current?.userId ?? "",
      name: joined.current?.name ?? "",
      sessionId,
      joinedAt,
      selected: selectedRef.current,
      mode: modeRef.current === "view" ? "view" : "edit",
    });
    void coeditRequest<JoinReply>(formId, { action: "join", sessionId }).then((reply) => {
      if (cancelled) return;
      if (!reply) {
        // The co-editing service didn't answer: edit alone, as before.
        setMode("solo");
        return;
      }
      joined.current = reply.me;
      namesRef.current.set(reply.me.userId, reply.me.name);
      for (const l of reply.locks) namesRef.current.set(l.userId, l.name);
      setMe(reply.me);
      setCoEditing(reply.coEditing);
      setMode(reply.mode);
      modeRef.current = reply.mode;
      setViewMessage(reply.message);
      setLocks(new Map(reply.locks.map((l) => [l.target, l])));
      void connect(reply);
      heartbeat = setInterval(() => {
        void coeditRequest<Omit<JoinReply, "me" | "locks">>(formId, {
          action: "heartbeat",
          sessionId,
        }).then((beat) => {
          if (!beat || cancelled) return;
          if (beat.token) void clientRef.current?.realtime.setAuth(beat.token);
          // A place came free: this tab may edit now.
          if (beat.mode !== modeRef.current) {
            setMode(beat.mode);
            setViewMessage(beat.message);
            void channelRef.current?.track(presencePayload());
          }
        });
      }, LOCK_RENEW_MS);
    });
    function onLeave() {
      leaveRequest(formId, sessionId);
    }
    window.addEventListener("pagehide", onLeave);
    return () => {
      cancelled = true;
      clearInterval(heartbeat);
      window.removeEventListener("pagehide", onLeave);
      onLeave();
      for (const ref of [channelRef, serverChannelRef]) {
        const channel = ref.current;
        ref.current = null;
        if (channel) void clientRef.current?.removeChannel(channel);
      }
    };
  }, [formId, sessionId, joinedAt, applyLockEvent, nameOf]);

  // Presence follows the selection.
  useEffect(() => {
    const channel = channelRef.current;
    if (!channel || !me) return;
    void channel.track({
      userId: me.userId,
      name: me.name,
      sessionId,
      joinedAt,
      selected,
      mode: mode === "view" ? "view" : "edit",
    } satisfies PresenceEntry);
  }, [selected, me, mode, sessionId, joinedAt]);

  // A clock for lapsing locks and fading cursors.
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  /** Locks this tab holds, renewed every 10 seconds while its part is
   * open and the page has focus; others it held are let go. */
  const mineRef = useRef(new Set<string>());
  useEffect(() => {
    const mine = new Set<string>();
    for (const [target, lock] of locks) {
      if (lock.sessionId === sessionId && Date.parse(lock.expiresAt) > now)
        mine.add(target);
    }
    mineRef.current = mine;
  }, [locks, now, sessionId]);
  useEffect(() => {
    const timer = setInterval(() => {
      for (const target of mineRef.current) {
        if (target === selectedRef.current && document.hasFocus()) {
          void coeditRequest<LockReply>(formId, {
            action: "lock",
            sessionId,
            target,
            lock: "renew",
          }).then((r) => {
            if (r?.ok && r.expiresAt) {
              applyLockEvent({
                target,
                user: me?.userId,
                session: sessionId,
                expires_at: r.expiresAt,
              });
            }
          });
        }
      }
    }, LOCK_RENEW_MS);
    return () => clearInterval(timer);
  }, [formId, sessionId, me, applyLockEvent]);
  useEffect(() => {
    for (const target of mineRef.current) {
      if (target !== selected) {
        void coeditRequest(formId, {
          action: "lock",
          sessionId,
          target,
          lock: "release",
        });
      }
    }
  }, [selected, formId, sessionId]);

  const people: Person[] = useMemo(() => {
    const list = [...entries];
    if (me && !list.some((e) => e.sessionId === sessionId)) {
      list.push({
        userId: me.userId,
        name: me.name,
        sessionId,
        joinedAt,
        selected,
        mode: mode === "view" ? "view" : "edit",
      });
    }
    return peopleFrom(list);
  }, [entries, me, sessionId, joinedAt, selected, mode]);

  const colourOf = useCallback(
    (userId: string) => people.find((p) => p.userId === userId)?.colour ?? "#5A6B1F",
    [people],
  );

  /** Who else holds a part's lock now, if anyone. */
  const heldByOther = useCallback(
    (target: string): LockView | null => {
      const all = locks.get("*");
      if (all && all.sessionId !== sessionId && Date.parse(all.expiresAt) > now)
        return all;
      const lock = locks.get(target);
      if (!lock || lock.sessionId === sessionId) return null;
      if (Date.parse(lock.expiresAt) <= now) return null;
      return { ...lock, name: namesRef.current.get(lock.userId) ?? lock.name };
    },
    [locks, now, sessionId],
  );

  /** Locks other tabs hold now (for the publish warning). */
  const heldLocks = useMemo(
    () =>
      [...locks.values()].filter(
        (l) =>
          l.sessionId !== sessionId && l.target !== "*" && Date.parse(l.expiresAt) > now,
      ),
    [locks, now, sessionId],
  );

  const sendCursor = useCallback(
    (x: number, y: number) => {
      const channel = channelRef.current;
      if (!channel || !me || !coEditing || mode === "view") return;
      const t = Date.now();
      if (t - lastCursorRef.current < CURSOR_INTERVAL_MS) return;
      lastCursorRef.current = t;
      void channel.send({
        type: "broadcast",
        event: "cursor",
        payload: {
          session: sessionId,
          userId: me.userId,
          name: me.name,
          colour: colourOf(me.userId),
          x: Math.round(x * 10) / 10,
          y: Math.round(y * 10) / 10,
        },
      });
    },
    [me, coEditing, mode, sessionId, colourOf],
  );

  const liveCursors = useMemo(
    () =>
      hideCursors
        ? []
        : [...cursors.values()].filter(
            (c) =>
              now - c.at < CURSOR_FADE_MS &&
              people.some((p) => p.sessions.includes(c.session)),
          ),
    [cursors, now, hideCursors, people],
  );

  const lock = useCallback(
    (target: string, action: "take" | "ask" | "handover" | "keep" | "release") =>
      coeditRequest<LockReply>(formId, {
        action: "lock",
        sessionId,
        target,
        lock: action,
      }),
    [formId, sessionId],
  );

  /** A commit took (or renewed) these parts' locks for this tab. */
  const holdLocally = useCallback(
    (targets: string[]) => {
      const expires = new Date(Date.now() + 30_000).toISOString();
      for (const target of targets) {
        applyLockEvent({
          target,
          user: me?.userId,
          session: sessionId,
          expires_at: expires,
        });
      }
    },
    [applyLockEvent, me, sessionId],
  );

  return {
    sessionId,
    mode,
    viewMessage,
    coEditing,
    me,
    people,
    others: people.filter((p) => p.userId !== me?.userId),
    cursors: liveCursors,
    hideCursors,
    setHideCursors,
    heldByOther,
    heldLocks,
    sendCursor,
    lock,
    holdLocally,
    nameOf,
    /** Saves go as commands once joined with a seat. */
    usesCommands: mode === "edit",
    readOnly: mode === "view",
  };
}
