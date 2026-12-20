"use client";

/**
 * Encrypted forms (P3 spec 38, bug list HF-106): an unlocked form stays
 * unlocked on this device across reloads until it has been idle for the
 * form's relock time. What's kept is the reader's personal key as a
 * non-extractable CryptoKey in IndexedDB: the browser can use it, but no
 * script can read its bytes, and the passphrase is never kept. It's
 * dropped when it expires, on lock, on log out, and when the key on the
 * account is a different one (another person signed in).
 */

const DB = "haikuform-vault";
const STORE = "unlocked";

export type KeptKey = {
  key: CryptoKey;
  /** The personal key's fingerprint, to match the signed-in reader's. */
  fingerprint: string;
  /** Locks at this time (ms) unless there's activity before it. */
  expiresAt: number;
};

function open(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE))
        request.result.createObjectStore(STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
    request.onblocked = () => resolve(null);
  });
}

async function run<T>(
  mode: IDBTransactionMode,
  work: (store: IDBObjectStore) => IDBRequest<T> | null,
): Promise<T | null> {
  const db = await open();
  if (!db) return null;
  try {
    return await new Promise<T | null>((resolve) => {
      const tx = db.transaction(STORE, mode);
      const request = work(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(request ? request.result : null);
      tx.onerror = () => resolve(null);
      tx.onabort = () => resolve(null);
    });
  } catch {
    return null;
  } finally {
    db.close();
  }
}

/** The kept key for a form, when there is one and it hasn't expired. */
export async function readKeptKey(
  formId: string,
  now = Date.now(),
): Promise<KeptKey | null> {
  const kept = (await run("readonly", (s) => s.get(formId))) as
    KeptKey | null | undefined;
  if (!kept || !(kept.key instanceof CryptoKey) || typeof kept.expiresAt !== "number")
    return null;
  if (kept.expiresAt <= now) {
    await forgetKeptKey(formId);
    return null;
  }
  return kept;
}

export async function keepKey(formId: string, kept: KeptKey): Promise<void> {
  // Only a key no script can read is ever kept.
  if (kept.key.extractable) return;
  await run("readwrite", (s) => s.put(kept, formId));
}

export async function forgetKeptKey(formId: string): Promise<void> {
  await run("readwrite", (s) => s.delete(formId));
}

/** On log out: every form locks. */
export async function forgetAllKeptKeys(): Promise<void> {
  await run("readwrite", (s) => s.clear());
}
