"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { Lock } from "lucide-react";
import { keyringAction } from "@/app/(form)/forms/[id]/(sections)/encryption-actions";
import {
  WrongPassphraseError,
  decryptAnswers,
  unlockMemberKey,
  unwrapFormKey,
  type EncryptedContent,
  type Envelope,
  type PrivateJwk,
  unwrapFormKeyJwk,
} from "@/domains/encryption/crypto";
import type { FormKeyring } from "@/domains/encryption/state";
import { Button, ButtonSpinner } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { KeyDialogs } from "./key-dialogs";
import { forgetKeptKey, keepKey, readKeptKey } from "./kept-key";
import { Label } from "@/components/ui/label";

/**
 * Encrypted forms (P3 spec 38): the reader's unlocked key, for one form.
 * The passphrase unlocks the personal key (a non-extractable CryptoKey)
 * and that unwraps the form's keys; nothing unlocked is ever sent. The
 * personal key is kept on this device (kept-key.ts) so a reload stays
 * unlocked (HF-106); it locks again after the form's idle time.
 */

export type VaultContent = EncryptedContent | "locked" | "failed";

type Vault = {
  formId: string;
  formTitle: string;
  /** The form has (or had) encryption: there is something to unlock. */
  active: boolean;
  unlocked: boolean;
  relockMinutes: number;
  /** Opens the unlock dialog; `then` runs once it's unlocked. */
  requestUnlock: (then?: () => void) => void;
  lock: () => void;
  /** Envelopes on this page, by response id. */
  register: (envelopes: Record<string, Envelope | null>) => void;
  content: (responseId: string) => VaultContent | undefined;
  decrypt: (envelope: Envelope) => Promise<EncryptedContent>;
  /** The form's private keys as JWK, for sharing them on (only while
   * unlocked, never kept). */
  formKeysForSharing: () => Promise<{ formKeyId: string; jwk: PrivateJwk }[]>;
  ring: FormKeyring | null;
};

const VaultContext = createContext<Vault | null>(null);

export function useVault(): Vault | null {
  return useContext(VaultContext);
}

const ACTIVITY = ["pointerdown", "keydown", "scroll", "touchstart"] as const;

export function EncryptionVault({
  formId,
  formTitle,
  myName,
  active,
  relockMinutes,
  children,
}: {
  formId: string;
  formTitle: string;
  /** For the recovery file's name. */
  myName: string;
  active: boolean;
  relockMinutes: number;
  children: React.ReactNode;
}) {
  const memberKey = useRef<CryptoKey | null>(null);
  const formKeys = useRef(new Map<number, CryptoKey>());
  const [ring, setRing] = useState<FormKeyring | null>(null);
  const [unlocked, setUnlocked] = useState(false);
  const [envelopes, setEnvelopes] = useState<Record<string, Envelope | null>>({});
  const [contents, setContents] = useState<Record<string, VaultContent>>({});
  const [dialog, setDialog] = useState(false);
  const afterUnlock = useRef<(() => void) | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const kept = useRef<{ fingerprint: string; savedAt: number } | null>(null);

  const lock = useCallback(() => {
    void forgetKeptKey(formId);
    kept.current = null;
    memberKey.current = null;
    formKeys.current = new Map();
    setUnlocked(false);
    setContents({});
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, [formId]);

  // Idle relock: any activity on the page starts the clock again.
  useEffect(() => {
    if (!unlocked) return;
    const restart = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(lock, relockMinutes * 60_000);
      // The kept key's lock time moves on too, at most every 30 seconds.
      const now = Date.now();
      const key = memberKey.current;
      if (key && kept.current && now - kept.current.savedAt > 30_000) {
        kept.current = { ...kept.current, savedAt: now };
        void keepKey(formId, {
          key,
          fingerprint: kept.current.fingerprint,
          expiresAt: now + relockMinutes * 60_000,
        });
      }
    };
    restart();
    for (const name of ACTIVITY)
      window.addEventListener(name, restart, { passive: true });
    return () => {
      for (const name of ACTIVITY) window.removeEventListener(name, restart);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [unlocked, relockMinutes, lock, formId]);

  // After a reload: unlocked again with the key kept on this device, if
  // it hasn't expired and it's still the signed-in reader's key.
  useEffect(() => {
    if (!active) return;
    let live = true;
    void (async () => {
      const saved = await readKeptKey(formId);
      if (!saved || !live) return;
      const result = await keyringAction(formId);
      if (!live) return;
      if (!result.ok || result.keyring.memberKey?.fingerprint !== saved.fingerprint) {
        await forgetKeptKey(formId);
        return;
      }
      try {
        const keys = new Map<number, CryptoKey>();
        for (const grant of result.keyring.grants)
          keys.set(grant.version, await unwrapFormKey(grant, saved.key));
        if (!live) return;
        memberKey.current = saved.key;
        formKeys.current = keys;
        kept.current = { fingerprint: saved.fingerprint, savedAt: 0 };
        setRing(result.keyring);
        setUnlocked(true);
      } catch {
        await forgetKeptKey(formId);
      }
    })();
    return () => {
      live = false;
    };
  }, [active, formId]);

  const decrypt = useCallback(async (envelope: Envelope) => {
    const key = formKeys.current.get(envelope.kid);
    if (!key) throw new Error("no_key_for_version");
    return decryptAnswers(envelope, key);
  }, []);

  // Decrypt what's on the page once unlocked (and whatever arrives later).
  useEffect(() => {
    if (!unlocked) return;
    let live = true;
    const todo = Object.entries(envelopes).filter(([id]) => !(id in contents));
    if (todo.length === 0) return;
    void (async () => {
      const done: Record<string, VaultContent> = {};
      for (const [id, envelope] of todo) {
        if (!envelope) {
          done[id] = { answers: {} };
          continue;
        }
        try {
          done[id] = await decrypt(envelope);
        } catch {
          done[id] = "failed";
        }
      }
      if (live) setContents((c) => ({ ...c, ...done }));
    })();
    return () => {
      live = false;
    };
  }, [unlocked, envelopes, contents, decrypt]);

  const register = useCallback((more: Record<string, Envelope | null>) => {
    setEnvelopes((e) => {
      const next = { ...e };
      let changed = false;
      for (const [id, envelope] of Object.entries(more)) {
        if (!(id in next)) {
          next[id] = envelope;
          changed = true;
        }
      }
      return changed ? next : e;
    });
  }, []);

  const content = useCallback(
    (responseId: string): VaultContent | undefined =>
      unlocked ? contents[responseId] : "locked",
    [unlocked, contents],
  );

  const requestUnlock = useCallback(
    (then?: () => void) => {
      if (unlocked) {
        then?.();
        return;
      }
      afterUnlock.current = then ?? null;
      setDialog(true);
    },
    [unlocked],
  );

  const formKeysForSharing = useCallback(async () => {
    const key = memberKey.current;
    if (!key || !ring) throw new Error("locked");
    return Promise.all(
      ring.grants.map(async (g) => ({
        formKeyId: g.formKeyId,
        jwk: await unwrapFormKeyJwk(g, key),
      })),
    );
  }, [ring]);

  async function unlockWith(passphrase: string, loaded: FormKeyring) {
    if (!loaded.memberKey) throw new Error("no_member_key");
    const key = await unlockMemberKey(loaded.memberKey, passphrase);
    const keys = new Map<number, CryptoKey>();
    for (const grant of loaded.grants) {
      keys.set(grant.version, await unwrapFormKey(grant, key));
    }
    memberKey.current = key;
    formKeys.current = keys;
    kept.current = { fingerprint: loaded.memberKey.fingerprint, savedAt: Date.now() };
    await keepKey(formId, {
      key,
      fingerprint: loaded.memberKey.fingerprint,
      expiresAt: Date.now() + relockMinutes * 60_000,
    });
    setRing(loaded);
    setUnlocked(true);
  }

  const value = useMemo<Vault>(
    () => ({
      formId,
      formTitle,
      active,
      unlocked,
      relockMinutes,
      requestUnlock,
      lock,
      register,
      content,
      decrypt,
      formKeysForSharing,
      ring,
    }),
    [
      formId,
      formTitle,
      active,
      unlocked,
      relockMinutes,
      requestUnlock,
      lock,
      register,
      content,
      decrypt,
      formKeysForSharing,
      ring,
    ],
  );

  return (
    <VaultContext.Provider value={value}>
      {children}
      {dialog && (
        <UnlockDialog
          formId={formId}
          formTitle={formTitle}
          myName={myName}
          relockMinutes={relockMinutes}
          onClose={() => setDialog(false)}
          onUnlock={async (passphrase, loaded) => {
            await unlockWith(passphrase, loaded);
            setDialog(false);
            const then = afterUnlock.current;
            afterUnlock.current = null;
            then?.();
          }}
        />
      )}
    </VaultContext.Provider>
  );
}

/** Screen enc-02: "Unlock encrypted answers". */
function UnlockDialog({
  formId,
  formTitle,
  myName,
  relockMinutes,
  onClose,
  onUnlock,
}: {
  formId: string;
  formTitle: string;
  myName: string;
  relockMinutes: number;
  onClose: () => void;
  onUnlock: (passphrase: string, ring: FormKeyring) => Promise<void>;
}) {
  const [ring, setRing] = useState<FormKeyring | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [passphrase, setPassphrase] = useState("");
  const [busy, setBusy] = useState(false);
  const [setup, setSetup] = useState(false);

  // The locked key is fetched before anything is typed: the passphrase
  // itself never goes anywhere.
  useEffect(() => {
    let live = true;
    void keyringAction(formId).then((result) => {
      if (!live) return;
      if (!result.ok) setProblem(result.message);
      else setRing(result.keyring);
    });
    return () => {
      live = false;
    };
  }, [formId]);

  const active = ring?.grants.find((g) => g.status === "active") ?? ring?.grants.at(-1);
  const noKey = ring !== null && !ring.memberKey;
  const noAccess = ring !== null && !!ring.memberKey && ring.grants.length === 0;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!ring || !passphrase) return;
    setBusy(true);
    setProblem(null);
    try {
      await onUnlock(passphrase, ring);
    } catch (error) {
      setProblem(
        error instanceof WrongPassphraseError
          ? "That passphrase didn't unlock your key."
          : "Your key couldn't open this form's answers. Ask a teammate to share access again.",
      );
    } finally {
      setBusy(false);
    }
  }

  if (setup)
    return <KeyDialogs open="setup" onClose={onClose} formId={formId} myName={myName} />;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent data-testid="unlock-dialog">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Lock aria-hidden className="size-4" /> Unlock encrypted answers
            </DialogTitle>
            <DialogDescription>
              Type your passphrase to read answers on this device. It never leaves this
              browser, and we can&apos;t reset it.
            </DialogDescription>
          </DialogHeader>
          {noKey ? (
            <div className="flex flex-col items-start gap-2 text-sm">
              <p>
                You haven&apos;t set up a personal key yet. Set one up, then ask a
                teammate who can read this form to share access with you.
              </p>
              <Button type="button" size="sm" onClick={() => setSetup(true)}>
                Set up your key
              </Button>
            </div>
          ) : noAccess ? (
            <p className="text-sm">
              Your key hasn&apos;t been given access to this form. Ask a teammate who can
              read it to share access with you.
            </p>
          ) : (
            <>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="unlock-passphrase">Passphrase</Label>
                <Input
                  id="unlock-passphrase"
                  type="password"
                  autoComplete="off"
                  autoFocus
                  value={passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  aria-invalid={problem ? true : undefined}
                />
              </div>
              {ring?.memberKey && (
                <p className="text-muted-foreground text-[13px]">
                  Your key <span className="font-mono">{ring.memberKey.fingerprint}</span>{" "}
                  · {formTitle}
                  {active ? `, key version ${active.version}` : ""}
                </p>
              )}
              <p className="text-muted-foreground text-[13px]">
                Answers relock after {relockMinutes} minutes without activity or when you
                close this tab.
              </p>
            </>
          )}
          {problem && (
            <p role="alert" className="text-destructive text-sm">
              {problem}
            </p>
          )}
          <DialogFooter className="items-center sm:justify-between">
            <Link
              className="text-[13px] underline underline-offset-2"
              href={`/forms/${formId}/settings?section=encryption&recover=1`}
            >
              Forgot it? Use your recovery file
            </Link>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={busy || !ring?.memberKey || noAccess || !passphrase}
              >
                {busy && <ButtonSpinner />} Unlock
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
