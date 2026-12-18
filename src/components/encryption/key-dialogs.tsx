"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, Download, TriangleAlert } from "lucide-react";
import {
  keyringAction,
  relockKeyAction,
  resetKeyAction,
  setUpKeyAction,
} from "@/app/(form)/forms/[id]/(sections)/encryption-actions";
import {
  BadRecoveryFileError,
  WrongPassphraseError,
  changePassphrase,
  createMemberKey,
  createRecoveryCode,
  createRecoveryFile,
  exportMemberKey,
  parseRecoveryFile,
  recoveryFileName,
  restoreFromRecoveryFile,
  type NewMemberKey,
  type PrivateJwk,
  type StoredMemberKey,
} from "@/domains/encryption/crypto";
import { passphraseProblem, passphraseStrength } from "@/domains/encryption/passphrase";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/lib/toast";
import { cn } from "cn";

/**
 * Encrypted forms (P3 spec 38): the member's personal key. Everything
 * here runs in the browser: the passphrase, the private key and the
 * recovery code never leave it. The recovery file is locked with its
 * own recovery code (the product owner's choice for the pack), shown
 * once, and must be downloaded before the key is saved.
 */

export type KeyDialog = "setup" | "change" | "restore" | "recovery" | "reset" | null;

function today(): string {
  return new Date().toISOString().slice(0, 10);
}

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

async function ownStoredKey(formId: string): Promise<StoredMemberKey> {
  const result = await keyringAction(formId);
  if (!result.ok) throw new Error(result.message);
  if (!result.keyring.memberKey) throw new Error("Set up your key first.");
  return result.keyring.memberKey;
}

/** A new passphrase: twice, the tick, and a strength meter. */
function PassphraseFields({
  value,
  onChange,
  label = "Passphrase",
}: {
  value: { passphrase: string; confirm: string; notPassword: boolean };
  onChange: (next: { passphrase: string; confirm: string; notPassword: boolean }) => void;
  label?: string;
}) {
  const strength = passphraseStrength(value.passphrase);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="pp-new">{label}</Label>
        <Input
          id="pp-new"
          type="password"
          autoComplete="new-password"
          value={value.passphrase}
          onChange={(e) => onChange({ ...value, passphrase: e.target.value })}
        />
        <div className="flex items-center gap-2" aria-live="polite">
          <div className="flex flex-1 gap-1" aria-hidden>
            {[1, 2, 3, 4].map((n) => (
              <span
                key={n}
                className={cn(
                  "h-1 flex-1 rounded-full",
                  strength.score >= n
                    ? strength.score >= 3
                      ? "bg-[#1f7a4d]"
                      : "bg-[#b7791f]"
                    : "bg-border",
                )}
              />
            ))}
          </div>
          <span className="text-muted-foreground text-[12px]">{strength.label}</span>
        </div>
        <p className="text-muted-foreground text-[12.5px]">
          At least 12 characters. Four or more ordinary words work well, like &ldquo;river
          candle orange window&rdquo;.
        </p>
      </div>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="pp-confirm">Type it again</Label>
        <Input
          id="pp-confirm"
          type="password"
          autoComplete="new-password"
          value={value.confirm}
          onChange={(e) => onChange({ ...value, confirm: e.target.value })}
        />
      </div>
      <label className="flex items-center gap-2 text-[13.5px]">
        <Checkbox
          checked={value.notPassword}
          onCheckedChange={(c) => onChange({ ...value, notPassword: c === true })}
        />
        This is not my Haikuform password
      </label>
    </div>
  );
}

const EMPTY = { passphrase: "", confirm: "", notPassword: false };

function newPassphraseProblem(v: typeof EMPTY): string | null {
  return passphraseProblem(v.passphrase, {
    confirm: v.confirm,
    notAccountPassword: v.notPassword,
  });
}

/** The recovery code and file, shown once. */
function RecoveryStep({
  code,
  fileName,
  fileText,
  downloaded,
  onDownloaded,
}: {
  code: string;
  fileName: string;
  fileText: string;
  downloaded: boolean;
  onDownloaded: () => void;
}) {
  return (
    <div className="flex flex-col gap-3" data-testid="recovery-step">
      <p className="text-[13.5px]">
        Keep this file offline, like a spare house key. Anyone with it and the code below
        can read the forms you can read.
      </p>
      <div className="bg-hover-wash flex items-center gap-2 rounded-md px-3 py-2.5">
        <code
          className="flex-1 font-mono text-[15px] font-bold"
          data-testid="recovery-code"
        >
          {code}
        </code>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => {
            void navigator.clipboard?.writeText(code);
            toast.success("Recovery code copied.");
          }}
        >
          <Copy aria-hidden /> Copy
        </Button>
      </div>
      <p className="text-muted-foreground text-[12.5px]">
        Write the recovery code down and keep it apart from the file. You need both to get
        back in if you forget your passphrase. We can&apos;t show the code again.
      </p>
      <Button
        type="button"
        variant={downloaded ? "outline" : "default"}
        onClick={() => {
          download(fileName, fileText);
          onDownloaded();
        }}
      >
        <Download aria-hidden /> Download {fileName}
      </Button>
    </div>
  );
}

async function recoveryFor(key: PrivateJwk, name: string) {
  const code = createRecoveryCode();
  const file = await createRecoveryFile(key, code);
  return {
    code,
    fileName: recoveryFileName(name, today()),
    fileText: JSON.stringify(file, null, 2),
  };
}

export function KeyDialogs({
  open,
  onClose,
  formId,
  myName,
}: {
  open: KeyDialog;
  onClose: () => void;
  formId: string;
  myName: string;
}) {
  if (!open) return null;
  if (open === "setup" || open === "reset")
    return (
      <NewKeyDialog
        formId={formId}
        myName={myName}
        reset={open === "reset"}
        onClose={onClose}
      />
    );
  if (open === "change") return <ChangeDialog formId={formId} onClose={onClose} />;
  if (open === "restore") return <RestoreDialog formId={formId} onClose={onClose} />;
  return <NewRecoveryDialog formId={formId} myName={myName} onClose={onClose} />;
}

/** First key, or "Lost both: reset your key". */
function NewKeyDialog({
  formId,
  myName,
  reset,
  onClose,
}: {
  formId: string;
  myName: string;
  reset: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [fields, setFields] = useState(EMPTY);
  const [typed, setTyped] = useState("");
  const [made, setMade] = useState<{
    key: NewMemberKey;
    code: string;
    fileName: string;
    fileText: string;
  } | null>(null);
  const [downloaded, setDownloaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function make() {
    const p = newPassphraseProblem(fields);
    if (p) return setProblem(p);
    if (reset && typed !== "RESET") return setProblem("Type RESET to reset your key.");
    setBusy(true);
    setProblem(null);
    try {
      const key = await createMemberKey(fields.passphrase);
      setMade({ key, ...(await recoveryFor(key.privateJwk, myName)) });
    } catch {
      setProblem("This browser couldn't make a key. Try another browser.");
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!made) return;
    setBusy(true);
    const result = reset
      ? await resetKeyAction(formId, made.key.stored, typed)
      : await setUpKeyAction(formId, made.key.stored);
    setBusy(false);
    if (!result.ok) return setProblem(result.message);
    toast.success(
      reset
        ? "Your key was reset. Ask a teammate to share each form with you again."
        : `Your key is set up: ${made.key.stored.fingerprint}`,
    );
    onClose();
    router.refresh();
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent data-testid={reset ? "reset-key-dialog" : "setup-key-dialog"}>
        <DialogHeader>
          <DialogTitle>{reset ? "Reset your key" : "Set up your key"}</DialogTitle>
          <DialogDescription>
            {made
              ? "Download your recovery file before you continue."
              : "Your passphrase locks your personal key in this browser. It never leaves it, and we can't reset it."}
          </DialogDescription>
        </DialogHeader>
        {!made ? (
          <div className="flex flex-col gap-4">
            {reset && (
              <p className="text-destructive flex gap-2 rounded-md border border-current px-3 py-2.5 text-[13.5px]">
                <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />A new key
                can&apos;t read anything your old key could. Every form shared with you
                must be shared again by a teammate who still has access. If nobody has
                access, those answers can&apos;t be recovered by anyone, Haikuform
                included.
              </p>
            )}
            <PassphraseFields value={fields} onChange={setFields} />
            {reset && (
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="reset-typed">Type RESET</Label>
                <Input
                  id="reset-typed"
                  value={typed}
                  onChange={(e) => setTyped(e.target.value)}
                />
              </div>
            )}
          </div>
        ) : (
          <RecoveryStep
            code={made.code}
            fileName={made.fileName}
            fileText={made.fileText}
            downloaded={downloaded}
            onDownloaded={() => setDownloaded(true)}
          />
        )}
        {problem && (
          <p role="alert" className="text-destructive text-sm">
            {problem}
          </p>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
          {!made ? (
            <Button
              type="button"
              variant={reset ? "destructive" : "default"}
              disabled={busy}
              onClick={make}
            >
              {busy && <ButtonSpinner />} {reset ? "Reset my key" : "Make my key"}
            </Button>
          ) : (
            <Button type="button" disabled={busy || !downloaded} onClick={save}>
              {busy && <ButtonSpinner />} Continue
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ChangeDialog({ formId, onClose }: { formId: string; onClose: () => void }) {
  const [old, setOld] = useState("");
  const [fields, setFields] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function save() {
    const p = newPassphraseProblem(fields);
    if (p) return setProblem(p);
    setBusy(true);
    setProblem(null);
    try {
      const stored = await ownStoredKey(formId);
      const next = await changePassphrase(stored, old, fields.passphrase);
      const result = await relockKeyAction(formId, next, "change");
      if (!result.ok) return setProblem(result.message);
      toast.success("Passphrase changed.");
      onClose();
    } catch (error) {
      setProblem(
        error instanceof WrongPassphraseError
          ? error.message
          : error instanceof Error
            ? error.message
            : "Couldn't change it.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Change passphrase</DialogTitle>
          <DialogDescription>
            Your key stays the same; only the passphrase that locks it changes.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="pp-old">Current passphrase</Label>
          <Input
            id="pp-old"
            type="password"
            autoComplete="off"
            value={old}
            onChange={(e) => setOld(e.target.value)}
          />
        </div>
        <PassphraseFields value={fields} onChange={setFields} label="New passphrase" />
        {problem && (
          <p role="alert" className="text-destructive text-sm">
            {problem}
          </p>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="button" onClick={save} disabled={busy || !old}>
            {busy && <ButtonSpinner />} Change passphrase
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** "Forgot passphrase": the recovery file, its code, a new passphrase. */
function RestoreDialog({ formId, onClose }: { formId: string; onClose: () => void }) {
  const [fileText, setFileText] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [fields, setFields] = useState(EMPTY);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function save() {
    const p = newPassphraseProblem(fields);
    if (p) return setProblem(p);
    if (!fileText) return setProblem("Choose your recovery file.");
    setBusy(true);
    setProblem(null);
    try {
      const file = parseRecoveryFile(fileText);
      const next = await restoreFromRecoveryFile(file, code, fields.passphrase);
      const result = await relockKeyAction(formId, next, "restore");
      if (!result.ok) return setProblem(result.message);
      toast.success("Your key is back. Use your new passphrase to unlock.");
      onClose();
    } catch (error) {
      setProblem(
        error instanceof BadRecoveryFileError ? error.message : "Couldn't restore it.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent data-testid="restore-key-dialog">
        <DialogHeader>
          <DialogTitle>Forgot your passphrase?</DialogTitle>
          <DialogDescription>
            Upload your recovery file, type its recovery code and set a new passphrase.
            Nothing else changes.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="recovery-file">Recovery file (.hkkey)</Label>
          <Input
            id="recovery-file"
            type="file"
            accept=".hkkey,application/json"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (!f) return setFileText(null);
              void f.text().then(setFileText);
            }}
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="recovery-code">Recovery code</Label>
          <Input
            id="recovery-code"
            autoComplete="off"
            className="font-mono"
            value={code}
            onChange={(e) => setCode(e.target.value)}
          />
        </div>
        <PassphraseFields value={fields} onChange={setFields} label="New passphrase" />
        {problem && (
          <p role="alert" className="text-destructive text-sm">
            {problem}
          </p>
        )}
        <DialogFooter>
          <Button type="button" variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="button" onClick={save} disabled={busy || !code}>
            {busy && <ButtonSpinner />} Restore my key
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** A fresh recovery file and code (the old ones keep working). */
function NewRecoveryDialog({
  formId,
  myName,
  onClose,
}: {
  formId: string;
  myName: string;
  onClose: () => void;
}) {
  const [passphrase, setPassphrase] = useState("");
  const [made, setMade] = useState<{
    code: string;
    fileName: string;
    fileText: string;
  } | null>(null);
  const [downloaded, setDownloaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function make() {
    setBusy(true);
    setProblem(null);
    try {
      const jwk = await exportMemberKey(await ownStoredKey(formId), passphrase);
      setMade(await recoveryFor(jwk, myName));
    } catch (error) {
      setProblem(
        error instanceof WrongPassphraseError
          ? error.message
          : error instanceof Error
            ? error.message
            : "Couldn't make it.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && !busy && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New recovery file</DialogTitle>
          <DialogDescription>
            Type your passphrase to make a new recovery file and code. Earlier files still
            work with their own codes.
          </DialogDescription>
        </DialogHeader>
        {made ? (
          <RecoveryStep
            {...made}
            downloaded={downloaded}
            onDownloaded={() => setDownloaded(true)}
          />
        ) : (
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="pp-recovery">Passphrase</Label>
            <Input
              id="pp-recovery"
              type="password"
              autoComplete="off"
              value={passphrase}
              onChange={(e) => setPassphrase(e.target.value)}
            />
          </div>
        )}
        {problem && (
          <p role="alert" className="text-destructive text-sm">
            {problem}
          </p>
        )}
        <DialogFooter>
          {made ? (
            <Button type="button" disabled={!downloaded} onClick={onClose}>
              Done
            </Button>
          ) : (
            <>
              <Button type="button" variant="outline" onClick={onClose}>
                Cancel
              </Button>
              <Button type="button" onClick={make} disabled={busy || !passphrase}>
                {busy && <ButtonSpinner />} Make a recovery file
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
