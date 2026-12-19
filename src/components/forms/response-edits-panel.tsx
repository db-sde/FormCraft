"use client";

import { useState, useTransition } from "react";
import { Info, Lock, Plus } from "lucide-react";
import { setResponseEditsAction } from "@/app/(form)/forms/[id]/(sections)/settings/actions";
import {
  EDIT_WINDOWS,
  EDIT_WINDOW_LABELS,
  LOCK_REASON_TEXT,
  type EditSettings,
  type EditWindow,
  type LockReason,
} from "@/domains/responses/edit-settings";
import { SettingsSection } from "@/components/dashboard/account-settings";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { toast } from "@/lib/toast";

export type EditQuestion = {
  id: string;
  label: string;
  /** Locked whatever the owner picks, and why; null when it's theirs to
   * choose. */
  lock: Exclude<LockReason, "owner"> | null;
};

const DEFAULTS: EditSettings = {
  enabled: false,
  viaEnding: true,
  viaEmail: true,
  window: "7d",
  locked: [],
  notify: true,
  integrations: true,
};

/** "2026-12-21T18:00" for a datetime-local input, in this browser's time. */
function localInput(iso: string | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}`;
}

/** Respondents edit after sending (P2 spec 6): Settings → Editing after
 * sending. */
export function ResponseEditsPanel({
  formId,
  initial,
  questions,
  recipient,
  unavailable,
  upgrade,
  canManage,
  stats,
}: {
  formId: string;
  initial: EditSettings | null;
  questions: EditQuestion[];
  /** The confirmation email's recipient question, when emails are on. */
  recipient: string | null;
  /** Why the form can't offer edits (a quiz), or null. */
  unavailable: string | null;
  /** The plan's message when it doesn't include edits, or null. */
  upgrade: string | null;
  canManage: boolean;
  stats: { edited: number; total: number };
}) {
  const [settings, setSettings] = useState<EditSettings>(initial ?? DEFAULTS);
  const [adding, setAdding] = useState(false);
  const [pending, start] = useTransition();
  const blocked = unavailable ?? upgrade;
  const set = (patch: Partial<EditSettings>) => setSettings((s) => ({ ...s, ...patch }));

  const save = (next: EditSettings, done?: string) =>
    start(async () => {
      const result = await setResponseEditsAction(formId, next);
      if (result.ok) toast.success(done ?? "Saved. It applies straight away.");
      else toast.error(result.message);
    });

  // The recipient is locked only while the link goes by email.
  const autoLock = (q: EditQuestion) =>
    q.lock === "recipient" && !(settings.viaEmail && recipient) ? null : q.lock;
  const fixed = questions.filter((q) => autoLock(q) !== null);
  const picked = questions.filter(
    (q) => autoLock(q) === null && settings.locked.includes(q.id),
  );
  const free = questions.filter(
    (q) => autoLock(q) === null && !settings.locked.includes(q.id),
  );
  const viaEmail = settings.viaEmail && recipient !== null;
  const noWay = !settings.viaEnding && !viaEmail;

  return (
    <SettingsSection
      title="Editing after sending"
      description="Each respondent gets a private link to change what they sent. Edits replace the answers and keep the old ones in history."
      wide
    >
      <div className="flex flex-col gap-5" data-testid="response-edits">
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="edits-on" className="text-[15px] font-bold">
            Let people edit their response
          </Label>
          <Switch
            id="edits-on"
            checked={settings.enabled && !blocked}
            disabled={!canManage || pending || blocked !== null}
            onCheckedChange={(enabled) => {
              set({ enabled });
              if (!enabled && initial?.enabled)
                save(
                  { ...settings, enabled: false },
                  "Turned off. Links already sent no longer work.",
                );
            }}
          />
        </div>
        {blocked && (
          <p className="bg-hover-wash text-muted-foreground flex items-start gap-2 rounded-md px-3 py-2.5 text-[13px]">
            <Info aria-hidden className="mt-0.5 size-3.5 shrink-0" />
            {blocked}
          </p>
        )}

        {settings.enabled && !blocked && (
          <fieldset disabled={!canManage} className="flex flex-col gap-5">
            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold">Where they get their edit link</h3>
              <Label className="flex items-center gap-2.5 font-normal">
                <Checkbox
                  checked={settings.viaEnding}
                  onCheckedChange={(v) => set({ viaEnding: v === true })}
                />
                A box on the ending page
              </Label>
              <Label className="flex items-start gap-2.5 font-normal">
                <Checkbox
                  checked={viaEmail}
                  disabled={recipient === null}
                  onCheckedChange={(v) => set({ viaEmail: v === true })}
                  className="mt-0.5"
                />
                <span>
                  In the confirmation email
                  {recipient ? (
                    <>
                      , sent to the answer of <strong>{recipient}</strong>
                    </>
                  ) : (
                    <span className="text-muted-foreground block text-xs">
                      Turn on confirmation emails to an email question in Notifications
                      first.
                    </span>
                  )}
                </span>
              </Label>
              {noWay && (
                <p className="text-xs text-[#6B4E00]" role="alert">
                  Pick at least one, or nobody gets a link.
                </p>
              )}
            </section>

            <div className="grid gap-4 md:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="edits-window">They can edit for</Label>
                <select
                  id="edits-window"
                  className="border-input bg-field h-9 rounded-sm border px-2 text-sm"
                  value={settings.window}
                  onChange={(e) => set({ window: e.target.value as EditWindow })}
                >
                  {EDIT_WINDOWS.map((w) => (
                    <option key={w} value={w}>
                      {EDIT_WINDOW_LABELS[w]}
                    </option>
                  ))}
                </select>
                {settings.window === "date" && (
                  <input
                    type="datetime-local"
                    aria-label="Last moment to edit"
                    className="border-input bg-field h-9 rounded-sm border px-2 text-sm"
                    value={localInput(settings.until)}
                    onChange={(e) =>
                      set({
                        until: e.target.value
                          ? new Date(e.target.value).toISOString()
                          : undefined,
                      })
                    }
                  />
                )}
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="edits-max">Each person can edit</Label>
                <select
                  id="edits-max"
                  className="border-input bg-field h-9 rounded-sm border px-2 text-sm"
                  value={settings.maxEdits ?? ""}
                  onChange={(e) =>
                    set({ maxEdits: e.target.value ? Number(e.target.value) : undefined })
                  }
                >
                  <option value="">As often as they like</option>
                  {Array.from({ length: 20 }, (_, i) => i + 1).map((n) => (
                    <option key={n} value={n}>
                      {n === 1 ? "Once" : `Up to ${n} times`}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <section className="flex flex-col gap-2">
              <h3 className="text-sm font-semibold">Questions they can&apos;t change</h3>
              <ul className="flex flex-col gap-2">
                {fixed.map((q) => (
                  <li
                    key={q.id}
                    className="flex items-center justify-between gap-3 rounded-md border px-3 py-2.5 text-sm"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <Lock aria-hidden className="size-3.5 shrink-0" />
                      <span className="truncate">{q.label}</span>
                    </span>
                    <span className="text-muted-foreground shrink-0 text-xs">
                      always locked: {LOCK_REASON_TEXT[autoLock(q)!]}
                    </span>
                  </li>
                ))}
                {picked.map((q) => (
                  <li
                    key={q.id}
                    className="flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <Lock aria-hidden className="size-3.5 shrink-0" />
                      <span className="truncate">{q.label}</span>
                    </span>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        set({ locked: settings.locked.filter((id) => id !== q.id) })
                      }
                    >
                      Unlock
                    </Button>
                  </li>
                ))}
              </ul>
              {free.length > 0 &&
                (adding ? (
                  <select
                    aria-label="Question to lock"
                    autoFocus
                    className="border-input bg-field h-9 rounded-sm border px-2 text-sm md:max-w-sm"
                    value=""
                    onBlur={() => setAdding(false)}
                    onChange={(e) => {
                      if (e.target.value)
                        set({ locked: [...settings.locked, e.target.value] });
                      setAdding(false);
                    }}
                  >
                    <option value="">Choose a question</option>
                    {free.map((q) => (
                      <option key={q.id} value={q.id}>
                        {q.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <button
                    type="button"
                    onClick={() => setAdding(true)}
                    className="flex w-fit items-center gap-1.5 px-1 text-sm font-semibold"
                  >
                    <Plus aria-hidden className="size-4" />
                    Lock another question
                  </button>
                ))}
            </section>

            <section className="flex flex-col gap-3 border-t pt-4">
              <h3 className="text-muted-foreground text-[11px] font-bold tracking-[0.09em] uppercase">
                After an edit
              </h3>
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="edits-notify" className="font-normal">
                  Email me what changed
                </Label>
                <Switch
                  id="edits-notify"
                  checked={settings.notify}
                  onCheckedChange={(notify) => set({ notify })}
                />
              </div>
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="edits-integrations" className="font-normal">
                  Send it to my integrations
                </Label>
                <Switch
                  id="edits-integrations"
                  checked={settings.integrations}
                  onCheckedChange={(integrations) => set({ integrations })}
                />
              </div>
              <p className="text-muted-foreground text-xs">
                Google Sheets updates the same row. Webhooks that ask for “Response
                edited” get a <code>response.updated</code> event with all the new
                answers.
              </p>
            </section>

            <p className="bg-hover-wash text-muted-foreground flex items-start gap-2 rounded-md px-3 py-2.5 text-[13px]">
              <Info aria-hidden className="mt-0.5 size-3.5 shrink-0" />
              Edits replace the answers in your responses table. Earlier versions are kept
              for you to see. Partial responses can&apos;t be edited, and a response with
              a limited option keeps its place unless they pick another.
            </p>

            <div>
              <Button
                size="sm"
                disabled={pending || noWay}
                onClick={() => save({ ...settings, enabled: true })}
              >
                {pending && <ButtonSpinner />}
                Save
              </Button>
            </div>
          </fieldset>
        )}

        <section
          className="border-border flex flex-col gap-1 border-t pt-4"
          data-testid="edit-stats"
        >
          <h3 className="text-muted-foreground text-[11px] font-bold tracking-[0.09em] uppercase">
            Last 30 days
          </h3>
          <p className="text-sm">
            <span className="font-heading mr-1.5 text-2xl font-bold">{stats.edited}</span>{" "}
            of {stats.total} {stats.total === 1 ? "response was" : "responses were"}{" "}
            edited
          </p>
        </section>
      </div>
    </SettingsSection>
  );
}
