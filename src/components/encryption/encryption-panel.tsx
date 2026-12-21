"use client";

import { PlanLockNote } from "@/components/shared/plan-gate";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Info, KeyRound, Lock, RotateCw, ShieldAlert } from "lucide-react";
import {
  askToSetUpKeyAction,
  removeAccessAction,
  rotateFormKeyAction,
  saveEncryptionSettingsAction,
  shareAccessAction,
  turnOnEncryptionAction,
} from "@/app/(form)/forms/[id]/(sections)/encryption-actions";
import { createFormKey, wrapFormKey, type PublicJwk } from "@/domains/encryption/crypto";
import { RELOCK_CHOICES } from "@/domains/encryption/limits";
import type { EncryptionSettings, EncryptableRow } from "@/domains/encryption/rules";
import { SettingsSection } from "@/components/dashboard/account-settings";
import { PlanBadge } from "@/components/shared/plan-badge";
import { LocalTime } from "@/components/local-time";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { toast } from "@/lib/toast";
import { cn } from "cn";
import { useVault } from "./vault";
import { KeyDialogs, type KeyDialog } from "./key-dialogs";

/**
 * Settings → Encryption (P3 spec 38, screen enc-01): what to encrypt,
 * what stops working, the member's own key and who can read. Keys are
 * made and wrapped here, in the browser; the server only stores them.
 */

export type PanelMember = {
  id: string;
  name: string;
  role: string;
  fingerprint: string | null;
  publicKey: PublicJwk | null;
  canRead: boolean;
};

const STOPS: [string, string][] = [
  ["Search, filters and sorting", "Not available until unlocked"],
  ["Integrations, Google Sheets, HubSpot, Zapier", 'Get the text "Encrypted"'],
  ["Webhooks", '{ "encrypted": true } plus the envelope'],
  ["Notification emails", '"Encrypted answer. Open Haikuform to read it."'],
  ["AI features", "Skip encrypted answers"],
  ["Charts and shareable reports", "Response counts only"],
  ["Documents and fillable PDFs", "Leave encrypted fields blank"],
  ["Edit after submitting", "Off for this form"],
  ["Partial saving and recovery emails", "Encrypted answers aren't saved before submit"],
  ["Custom code and tracking pixels", "Off for this form"],
  ["Survey emails", "An encrypted first question is answered on the form"],
  ["Google Drive", "Encrypted files aren't copied"],
  ["CSV export", "Works: decrypted in your browser"],
];

function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join("") || "?"
  );
}

function shortPrint(fingerprint: string): string {
  return fingerprint.split(" ").slice(0, 2).join(" ");
}

export function EncryptionPanel({
  formId,
  me,
  initial,
  activeKey,
  members,
  questions,
  plainCount,
  upgrade,
  canManage,
  isAdmin,
  recover,
}: {
  formId: string;
  me: {
    id: string;
    name: string;
    key: { fingerprint: string; createdAt: string } | null;
  };
  initial: EncryptionSettings | null;
  activeKey: { id: string; version: number; fingerprint: string } | null;
  members: PanelMember[];
  questions: EncryptableRow[];
  /** Completed responses kept without encryption. */
  plainCount: number;
  /** Why the plan can't (null: it can). */
  upgrade: string | null;
  canManage: boolean;
  isAdmin: boolean;
  /** Opened from "Forgot it?": the restore dialog first. */
  recover: boolean;
}) {
  const router = useRouter();
  const vault = useVault();
  const [dialog, setDialog] = useState<KeyDialog>(recover && me.key ? "restore" : null);
  const [enabled, setEnabled] = useState(initial?.enabled ?? false);
  const [scope, setScope] = useState<"chosen" | "whole">(initial?.scope ?? "chosen");
  const [chosen, setChosen] = useState<Set<string>>(new Set(initial?.questionIds ?? []));
  const [relock, setRelock] = useState<number>(initial?.relockMinutes ?? 30);
  const [understood, setUnderstood] = useState(initial?.acknowledged ?? false);
  const [busy, setBusy] = useState<string | null>(null);
  const [rotateHint, setRotateHint] = useState(false);
  const amReader = members.some((m) => m.id === me.id && m.canRead);
  const readers = members.filter((m) => m.canRead);
  const locked = upgrade !== null && !initial?.enabled;

  function settings(on: boolean): EncryptionSettings {
    return {
      enabled: on,
      scope,
      questionIds: scope === "chosen" ? [...chosen] : [],
      relockMinutes: relock,
      acknowledged: understood,
    };
  }

  async function save(on: boolean) {
    setBusy("save");
    try {
      if (on && !activeKey) {
        // The form's first key, wrapped for you.
        const self = members.find((m) => m.id === me.id);
        if (!me.key || !self?.publicKey) {
          setDialog("setup");
          toast("Set up your key first. Then turn encryption on.");
          return;
        }
        const key = await createFormKey();
        const grant = await wrapFormKey(key.privateJwk, self.publicKey);
        const result = await turnOnEncryptionAction(formId, {
          settings: settings(true),
          key: { publicKey: key.publicKey, fingerprint: key.fingerprint },
          grant: { memberId: me.id, ...grant },
        });
        if (!result.ok) return void toast.error(result.message);
        toast.success("Encryption is on. New answers are encrypted.");
      } else {
        const result = await saveEncryptionSettingsAction(formId, settings(on));
        if (!result.ok) return void toast.error(result.message);
        toast.success(
          on
            ? "Saved. Changes apply to new responses."
            : "Encryption is off for new responses. Earlier encrypted answers still need a key.",
        );
      }
      setEnabled(on);
      router.refresh();
    } catch {
      toast.error("This browser couldn't make the form's key. Try another browser.");
    } finally {
      setBusy(null);
    }
  }

  function shareWith(member: PanelMember) {
    if (!vault || !member.publicKey) return;
    vault.requestUnlock(async () => {
      setBusy(`share:${member.id}`);
      try {
        const keys = await vault.formKeysForSharing();
        const grants = await Promise.all(
          keys.map(async (k) => ({
            formKeyId: k.formKeyId,
            memberId: member.id,
            ...(await wrapFormKey(k.jwk, member.publicKey!)),
          })),
        );
        const result = await shareAccessAction(formId, grants);
        if (!result.ok) return void toast.error(result.message);
        toast.success(`${member.name} can read this form's answers now.`);
        router.refresh();
      } catch {
        toast.error("Couldn't share access. Unlock again and retry.");
      } finally {
        setBusy(null);
      }
    });
  }

  async function removeFrom(member: PanelMember) {
    setBusy(`remove:${member.id}`);
    const result = await removeAccessAction(formId, member.id);
    setBusy(null);
    if (!result.ok) return void toast.error(result.message);
    toast.success(`${member.name} can't read new or old answers with this form's keys.`);
    setRotateHint(true);
    router.refresh();
  }

  async function rotateKey() {
    setBusy("rotate");
    try {
      const key = await createFormKey();
      const grants = await Promise.all(
        readers
          .filter((m) => m.publicKey)
          .map(async (m) => ({
            memberId: m.id,
            ...(await wrapFormKey(key.privateJwk, m.publicKey!)),
          })),
      );
      const result = await rotateFormKeyAction(formId, {
        key: { publicKey: key.publicKey, fingerprint: key.fingerprint },
        grants,
      });
      if (!result.ok) return void toast.error(result.message);
      toast.success(
        `New form key, version ${result.version}. Old responses keep theirs.`,
      );
      setRotateHint(false);
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  async function ask(member: PanelMember) {
    setBusy(`ask:${member.id}`);
    const result = await askToSetUpKeyAction(formId, member.id);
    setBusy(null);
    if (!result.ok) return void toast.error(result.message);
    toast.success(`We emailed ${member.name} to set up a key.`);
  }

  const choosable = questions.filter((q) => q.reason === null);

  return (
    <div className="flex flex-col gap-7" data-testid="encryption-panel">
      <SettingsSection
        title="Encryption"
        description={
          <>
            Answers are encrypted in the respondent&apos;s browser. Only people on the
            list below can read them, in their own browser.
          </>
        }
        wide
      >
        <div className="flex flex-col gap-5">
          <div className="flex items-center justify-between gap-3">
            <Label
              htmlFor="encrypt-on"
              className="flex items-center gap-2 text-[15px] font-bold"
            >
              Encrypt answers {upgrade && <PlanBadge plan="Business" />}
            </Label>
            <Switch
              id="encrypt-on"
              checked={enabled}
              disabled={!canManage || locked || busy !== null}
              onCheckedChange={(on) => {
                if (!on && initial?.enabled) void save(false);
                else setEnabled(on);
              }}
            />
          </div>
          {upgrade && <PlanLockNote feature="encrypted_forms" reason={upgrade} />}
          {enabled && (
            <>
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-1 text-sm font-semibold">What to encrypt</legend>
                <div className="flex gap-2" role="radiogroup">
                  {(
                    [
                      ["chosen", "Chosen questions"],
                      ["whole", "Whole form"],
                    ] as const
                  ).map(([value, label]) => (
                    <button
                      key={value}
                      type="button"
                      role="radio"
                      aria-checked={scope === value}
                      disabled={!canManage}
                      onClick={() => setScope(value)}
                      className={cn(
                        "fc-focus rounded-sm border px-3 py-1.5 text-[13.5px] font-semibold",
                        scope === value
                          ? "border-primary bg-secondary text-secondary-foreground"
                          : "border-input",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </fieldset>

              <ul className="border-border divide-border divide-y rounded-md border">
                {questions.map((q) => {
                  const on = q.reason === null && (scope === "whole" || chosen.has(q.id));
                  return (
                    <li
                      key={q.id}
                      className={cn(
                        "flex items-start gap-3 px-3 py-2.5",
                        q.reason && "opacity-70",
                      )}
                    >
                      <Checkbox
                        id={`enc-${q.id}`}
                        aria-label={`Encrypt ${q.label}`}
                        checked={on}
                        disabled={!canManage || q.reason !== null || scope === "whole"}
                        onCheckedChange={(c) =>
                          setChosen((s) => {
                            const next = new Set(s);
                            if (c === true) next.add(q.id);
                            else next.delete(q.id);
                            return next;
                          })
                        }
                      />
                      <label
                        htmlFor={`enc-${q.id}`}
                        className="flex min-w-0 flex-1 flex-col"
                      >
                        <span className="text-[14px] font-semibold">{q.label}</span>
                        {q.reason && (
                          <span
                            className="text-muted-foreground text-[12.5px]"
                            data-testid="encrypt-reason"
                          >
                            {q.reason}
                          </span>
                        )}
                      </label>
                      {on && (
                        <span className="text-muted-foreground inline-flex items-center gap-1 text-[12px] font-semibold">
                          <Lock aria-hidden className="size-3" /> Encrypted
                        </span>
                      )}
                    </li>
                  );
                })}
                {questions.length === 0 && (
                  <li className="text-muted-foreground px-3 py-2.5 text-sm">
                    Add questions to the form first.
                  </li>
                )}
              </ul>
              {choosable.length === 0 && questions.length > 0 && (
                <p className="text-muted-foreground text-[13px]">
                  None of this form&apos;s questions can be encrypted.
                </p>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold">Relock after</span>
                {RELOCK_CHOICES.map((m) => (
                  <button
                    key={m}
                    type="button"
                    disabled={!canManage}
                    aria-pressed={relock === m}
                    onClick={() => setRelock(m)}
                    className={cn(
                      "fc-focus rounded-sm border px-2.5 py-1 text-[13px] font-semibold",
                      relock === m ? "border-primary bg-secondary" : "border-input",
                    )}
                  >
                    {m} min
                  </button>
                ))}
                <span className="text-muted-foreground text-[13px]">idle</span>
              </div>

              <section className="flex flex-col gap-2">
                <h3 className="text-sm font-semibold">
                  What stops working on encrypted questions
                </h3>
                <dl className="border-border divide-border divide-y rounded-md border text-[13px]">
                  {STOPS.map(([what, how]) => (
                    <div
                      key={what}
                      className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)] gap-3 px-3 py-2"
                    >
                      <dt className="font-semibold">{what}</dt>
                      <dd className="text-muted-foreground">{how}</dd>
                    </div>
                  ))}
                </dl>
                <label className="flex items-center gap-2 text-[13.5px] font-semibold">
                  <Checkbox
                    checked={understood}
                    disabled={!canManage}
                    onCheckedChange={(c) => setUnderstood(c === true)}
                  />
                  I understand
                </label>
              </section>

              {canManage && (
                <div className="flex gap-2">
                  <Button
                    disabled={busy !== null || !understood || locked}
                    onClick={() => void save(true)}
                    data-testid="save-encryption"
                  >
                    {busy === "save" && <ButtonSpinner />}{" "}
                    {initial?.enabled ? "Save changes" : "Turn on encryption"}
                  </Button>
                </div>
              )}
              {initial?.enabled && !amReader && canManage && (
                <p className="text-muted-foreground text-[13px]">
                  Only people who can read this form&apos;s answers can change its
                  encryption.
                </p>
              )}
            </>
          )}
          {plainCount > 0 && initial?.enabled && (
            <p className="bg-hover-wash flex items-start gap-2 rounded-md px-3 py-2.5 text-[13px]">
              <Info aria-hidden className="mt-0.5 size-3.5 shrink-0" />
              {plainCount.toLocaleString("en")} earlier{" "}
              {plainCount === 1 ? "response is" : "responses are"} not encrypted. Delete
              them if they should not stay readable.
            </p>
          )}
          <p className="text-muted-foreground flex items-start gap-2 text-[12.5px]">
            <ShieldAlert aria-hidden className="mt-0.5 size-3.5 shrink-0" />
            Haikuform serves this page&apos;s code. Encryption protects stored answers
            (against a database leak, backups and our staff), not a compromised Haikuform.
            The page loads no third-party scripts, except Cloudflare&apos;s bot check when
            bot protection is on.
          </p>
        </div>
      </SettingsSection>

      {/* Not on the plan and no key yet: nothing to set up here (round-two
          retest); the lock above says why. */}
      {(!locked || me.key) && (
        <SettingsSection
          title="Your key"
          description="Your personal key, locked with a passphrase only you know. Teammates compare fingerprints to be sure they share with the right key."
          wide
        >
          <div className="flex flex-col gap-3" data-testid="your-key">
            {me.key ? (
              <>
                <div className="flex flex-wrap items-center gap-3">
                  <KeyRound aria-hidden className="size-4" />
                  <span
                    className="font-mono text-[15px] font-bold"
                    data-testid="my-fingerprint"
                  >
                    {me.key.fingerprint}
                  </span>
                  <span className="text-muted-foreground text-[13px]">
                    Set up <LocalTime variant="day" iso={me.key.createdAt} />
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setDialog("recovery")}
                  >
                    Recovery file
                  </Button>
                  <Button size="sm" variant="outline" onClick={() => setDialog("change")}>
                    Change passphrase
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setDialog("restore")}
                  >
                    Forgot passphrase
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setDialog("reset")}>
                    Lost both? Reset key
                  </Button>
                </div>
              </>
            ) : (
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-[13.5px]">
                  You haven&apos;t set up a key. You need one to turn encryption on or to
                  read encrypted answers.
                </p>
                <Button
                  size="sm"
                  onClick={() => setDialog("setup")}
                  disabled={locked}
                  data-testid="set-up-key"
                >
                  Set up your key
                </Button>
              </div>
            )}
          </div>
        </SettingsSection>
      )}

      {activeKey && (
        <SettingsSection
          title="Who can read"
          description={
            <>
              Form key version {activeKey.version} ·{" "}
              <span className="font-mono">{activeKey.fingerprint}</span>. Workspace owners
              and admins can&apos;t read encrypted answers unless they&apos;re on this
              list.
            </>
          }
          wide
          last
        >
          <div className="flex flex-col gap-3" data-testid="readers">
            {rotateHint && (
              <p className="bg-hover-wash flex flex-wrap items-center gap-2 rounded-md px-3 py-2.5 text-[13px]">
                They may have kept what they read already. Rotate the form key so new
                responses use a key they never had.
                <Button size="sm" onClick={rotateKey} disabled={busy !== null}>
                  Rotate the form key
                </Button>
              </p>
            )}
            <ul className="border-border divide-border divide-y rounded-md border">
              {members.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5">
                  <span className="bg-accent flex size-8 items-center justify-center rounded-full text-[12px] font-bold">
                    {initials(m.name)}
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="text-[14px] font-semibold">
                      {m.name}
                      {m.id === me.id ? " (you)" : ""}
                    </span>
                    <span className="text-muted-foreground text-[12.5px] capitalize">
                      {m.role}
                      {m.fingerprint ? ` · key ${shortPrint(m.fingerprint)}` : ""}
                    </span>
                  </span>
                  {m.canRead ? (
                    <>
                      <span className="text-[12.5px] font-bold text-[#1f7a4d]">
                        Can read
                      </span>
                      {(amReader || isAdmin) && (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy !== null}
                          onClick={() => void removeFrom(m)}
                        >
                          {busy === `remove:${m.id}` && <ButtonSpinner />} Remove
                        </Button>
                      )}
                    </>
                  ) : !m.fingerprint ? (
                    <>
                      <span className="text-muted-foreground text-[12.5px]">
                        Needs to set up a key
                      </span>
                      {m.id !== me.id && (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy !== null}
                          onClick={() => void ask(m)}
                        >
                          Ask them
                        </Button>
                      )}
                    </>
                  ) : amReader ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy !== null}
                      onClick={() => shareWith(m)}
                      data-testid={`share-${m.id}`}
                    >
                      {busy === `share:${m.id}` && <ButtonSpinner />}
                      {vault?.unlocked ? "Share access" : `Unlock to share`}
                    </Button>
                  ) : (
                    <span className="text-muted-foreground text-[12.5px]">No access</span>
                  )}
                </li>
              ))}
            </ul>
            {amReader && (
              <div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={rotateKey}
                  disabled={busy !== null}
                  data-testid="rotate-key"
                >
                  <RotateCw aria-hidden /> Rotate the form key
                </Button>
              </div>
            )}
          </div>
        </SettingsSection>
      )}

      <KeyDialogs
        open={dialog}
        onClose={() => setDialog(null)}
        formId={formId}
        myName={me.name}
      />
    </div>
  );
}
