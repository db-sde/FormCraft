"use client";

import { useState } from "react";

/**
 * A list the server sends, kept right at once after this screen makes or
 * removes an item (bug list HF-123): counts like "1 of 5" change with the
 * action's own answer, not on the next reload. Once the server's list has
 * caught up, it alone is shown.
 */
export function useLiveList<T extends { id: string }>(fromServer: readonly T[]) {
  const [added, setAdded] = useState<T[]>([]);
  const [removed, setRemoved] = useState<ReadonlySet<string>>(() => new Set());
  const known = new Set(fromServer.map((x) => x.id));
  const list = [...added.filter((x) => !known.has(x.id)), ...fromServer].filter(
    (x) => !removed.has(x.id),
  );
  return {
    list,
    add: (item: T) => setAdded((a) => [item, ...a.filter((x) => x.id !== item.id)]),
    remove: (id: string) => setRemoved((r) => new Set([...r, id])),
  };
}
