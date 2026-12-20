"use client";

import { PlanLockNote } from "@/components/shared/plan-gate";
import { useState, useTransition } from "react";
import { Info, Mail, Server, X } from "lucide-react";
import {
  saveRecoveryAction,
  testRecoveryAction,
} from "@/app/(form)/forms/[id]/(sections)/settings/recovery-actions";
import { SettingsSection } from "@/components/dashboard/account-settings";
import { selectClass } from "@/components/surveys/email-step";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/lib/toast";
import {
  DEFAULT_MESSAGE,
  DEFAULT_SUBJECT,
  DEFAULT_TICKBOX,
  defaultNotice,
  DELAY_CHOICES,
  DELAY_LABELS,
  fillRecovery,
  FORM_DAILY_LIMIT,
  KEEP_DAY_CHOICES,
  LINK_DAY_CHOICES,
  type ConsentMode,
  type RecoverySettingsInput,
} from "@/domains/recovery/model";

type Question = { id: string; label: string };

/**
 * Settings → Recovery emails (P3 spec 62, screen recover-01): when
 * someone types their email and leaves without submitting, their answers
 * are kept and they're emailed a link to finish.
 */
export function RecoveryPanel({
  formId,
  initial,
  emailQuestions,
  questions,
  neverSaved,
  upgrade,
  canManage,
  smtpHost,
  formTitle,
  workspaceName,
}: {
  formId: string;
  initial: RecoverySettingsInput;
  emailQuestions: Question[];
  /** Questions the owner may leave out of saved answers. */
  questions: Question[];
  /** Always left out: payments and signatures, by title. */
  neverSaved: string[];
  upgrade: string | null;
  canManage: boolean;
  /** The workspace's own mail server, when it's on (P3 spec 39). */
  smtpHost: string | null;
  formTitle: string;
  workspaceName: string;
}) {
  const [s, setS] = useState<RecoverySettingsInput>(() => ({
    ...initial,
    emailQuestionId: initial.emailQuestionId ?? emailQuestions[0]?.id ?? null,
  }));
  const [pending, start] = useTransition();
  const set = <K extends keyof RecoverySettingsInput>(
    key: K,
    value: RecoverySettingsInput[K],
  ) => setS((prev) => ({ ...prev, [key]: value }));
  const noEmail = emailQuestions.length === 0;
  const disabled = !canManage || pending || upgrade !== null;
  const second = s.secondAfterHours !== null;

  function save(next: RecoverySettingsInput, done?: string) {
    start(async () => {
      const result = await saveRecoveryAction(formId, next);
      if (!result.ok) {
        toast.error(result.message);
        setS((prev) => ({ ...prev, enabled: initial.enabled }));
        return;
      }
      toast.success(done ?? "Saved.");
    });
  }

  function toggle(on: boolean) {
    const next = { ...s, enabled: on };
    setS(next);
    save(
      next,
      on
        ? "On. People who leave their email and don't finish get a link."
        : "Off. Queued recovery emails won't go.",
    );
  }

  const excluded = new Set(s.excludedQuestionIds);
  const addable = questions.filter((q) => !excluded.has(q.id));
  const sample = {
    "first name": "Meera",
    "form title": formTitle,
    "start date": "15 Dec",
  };

  return (
    <SettingsSection
      title="Recovery emails"
      description="When someone types their email and leaves without submitting, we save their answers and email them a link to finish. It stops if they submit."
      wide
    >
      <div className="flex flex-col gap-6" data-testid="recovery-settings">
        <div className="flex items-center justify-between gap-3">
          <Label htmlFor="recovery-on" className="text-[15px] font-bold">
            Send recovery emails
          </Label>
          <Switch
            id="recovery-on"
            data-testid="recovery-on"
            checked={s.enabled && !upgrade}
            disabled={disabled || (noEmail && !s.enabled)}
            onCheckedChange={toggle}
          />
        </div>
        {upgrade && <PlanLockNote feature="recovery_emails" reason={upgrade} />}
        {!upgrade && noEmail && (
          <p className="bg-hover-wash text-muted-foreground flex items-start gap-2 rounded-md px-3 py-2.5 text-[13px]">
            <Info aria-hidden className="mt-0.5 size-3.5 shrink-0" />
            Add an email question so we know where to send the reminder.
          </p>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Email question">
            <select
              className={selectClass}
              data-testid="recovery-question"
              value={s.emailQuestionId ?? ""}
              disabled={disabled || noEmail}
              onChange={(e) => set("emailQuestionId", e.target.value || null)}
            >
              {emailQuestions.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Send after">
            <select
              className={selectClass}
              data-testid="recovery-delay"
              value={s.delayMinutes}
              disabled={disabled}
              onChange={(e) =>
                set(
                  "delayMinutes",
                  Number(e.target.value) as RecoverySettingsInput["delayMinutes"],
                )
              }
            >
              {DELAY_CHOICES.map((m) => (
                <option key={m} value={m}>
                  {DELAY_LABELS[m]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Resume link works for">
            <select
              className={selectClass}
              value={s.linkDays}
              disabled={disabled}
              onChange={(e) =>
                set(
                  "linkDays",
                  Number(e.target.value) as RecoverySettingsInput["linkDays"],
                )
              }
            >
              {LINK_DAY_CHOICES.map((d) => (
                <option key={d} value={d}>
                  {d} days
                </option>
              ))}
            </select>
          </Field>
          <Field label="Second reminder">
            <select
              className={selectClass}
              data-testid="recovery-second"
              value={s.secondAfterHours ?? ""}
              disabled={disabled}
              onChange={(e) =>
                set(
                  "secondAfterHours",
                  e.target.value ? (Number(e.target.value) as 24 | 48) : null,
                )
              }
            >
              <option value="">Off</option>
              <option value="24">24 hours later</option>
              <option value="48">48 hours later</option>
            </select>
          </Field>
          <Field label="Keep unfinished answers">
            <select
              className={selectClass}
              value={s.keepDays}
              disabled={disabled}
              onChange={(e) =>
                set(
                  "keepDays",
                  Number(e.target.value) as RecoverySettingsInput["keepDays"],
                )
              }
            >
              {KEEP_DAY_CHOICES.map((d) => (
                <option key={d} value={d}>
                  {d} days
                </option>
              ))}
            </select>
          </Field>
          <div className="text-muted-foreground flex flex-col justify-end text-[13px]">
            <span className="text-foreground font-medium">Limits</span>2 emails per
            unfinished response, 1 per address per 7 days, {FORM_DAILY_LIMIT} a day per
            form
          </div>
        </div>

        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">How we ask</h3>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="How we ask">
            {(
              [
                ["auto", "Automatic"],
                ["notice", "Notice for everyone"],
                ["tickbox", "Tickbox for everyone"],
              ] as [ConsentMode, string][]
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                role="radio"
                aria-checked={s.consentMode === mode}
                data-testid={`recovery-ask-${mode}`}
                disabled={disabled}
                onClick={() => set("consentMode", mode)}
                className={`rounded-full border px-3 py-1.5 text-[13px] font-medium ${
                  s.consentMode === mode
                    ? "border-foreground bg-foreground text-background"
                    : "border-border"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            {s.consentMode !== "tickbox" && (
              <Field
                label={s.consentMode === "auto" ? "Notice · most visitors" : "Notice"}
              >
                <Textarea
                  rows={3}
                  maxLength={200}
                  value={s.noticeText ?? ""}
                  placeholder={defaultNotice(second)}
                  disabled={disabled}
                  onChange={(e) => set("noticeText", e.target.value || null)}
                />
              </Field>
            )}
            {s.consentMode !== "notice" && (
              <Field
                label={s.consentMode === "auto" ? "Tickbox · EU, EEA and UK" : "Tickbox"}
              >
                <Textarea
                  rows={3}
                  maxLength={200}
                  value={s.tickboxText ?? ""}
                  placeholder={DEFAULT_TICKBOX}
                  disabled={disabled}
                  onChange={(e) => set("tickboxText", e.target.value || null)}
                />
              </Field>
            )}
          </div>
          {s.consentMode === "auto" && (
            <p className="text-muted-foreground text-[12.5px]">
              Country comes from Vercel&apos;s country header. VPNs can change it. No
              country means the tickbox.
            </p>
          )}
        </section>

        <section className="flex flex-col gap-2">
          <h3 className="text-sm font-semibold">Answers not saved</h3>
          <div className="flex flex-wrap gap-2" data-testid="recovery-unsaved">
            {neverSaved.map((label, i) => (
              <span
                key={`n${i}`}
                className="bg-hover-wash rounded-full px-3 py-1 text-[13px]"
              >
                {label}
              </span>
            ))}
            {questions
              .filter((q) => excluded.has(q.id))
              .map((q) => (
                <span
                  key={q.id}
                  className="bg-hover-wash flex items-center gap-1 rounded-full py-1 pr-1.5 pl-3 text-[13px]"
                >
                  {q.label}
                  <button
                    type="button"
                    aria-label={`Save answers to ${q.label} again`}
                    disabled={disabled}
                    onClick={() =>
                      set(
                        "excludedQuestionIds",
                        s.excludedQuestionIds.filter((id) => id !== q.id),
                      )
                    }
                    className="rounded-full p-0.5 hover:bg-black/10"
                  >
                    <X aria-hidden className="size-3" />
                  </button>
                </span>
              ))}
            {addable.length > 0 && (
              <select
                className={selectClass}
                aria-label="Add a question"
                data-testid="recovery-unsaved-add"
                value=""
                disabled={disabled}
                onChange={(e) =>
                  e.target.value &&
                  set("excludedQuestionIds", [...s.excludedQuestionIds, e.target.value])
                }
              >
                <option value="">Add a question</option>
                {addable.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.label}
                  </option>
                ))}
              </select>
            )}
          </div>
        </section>

        <section className="flex flex-col gap-3">
          <h3 className="text-sm font-semibold">The email</h3>
          <Field label="Subject">
            <Input
              maxLength={120}
              value={s.subject ?? ""}
              placeholder={DEFAULT_SUBJECT}
              disabled={disabled}
              data-testid="recovery-subject"
              onChange={(e) => set("subject", e.target.value || null)}
            />
          </Field>
          <Field label="Message">
            <Textarea
              rows={4}
              maxLength={1000}
              value={s.message ?? ""}
              placeholder={DEFAULT_MESSAGE}
              disabled={disabled}
              onChange={(e) => set("message", e.target.value || null)}
            />
          </Field>
          <p className="text-muted-foreground text-[12.5px]">
            Pipe answers with their question&apos;s title in braces, like {"{First name}"}
            , and {"{form title}"} or {"{start date}"}. One with no answer goes with the
            space before it.
          </p>
          <div
            className="rounded-[12px] border bg-[#f6f4f1] p-4 text-[#17181c]"
            data-testid="recovery-preview"
          >
            <p className="text-[12px] text-[#6b6a66]">{workspaceName} &lt;forms@…&gt;</p>
            <p className="mt-1 font-semibold">
              {fillRecovery(s.subject || DEFAULT_SUBJECT, sample)}
            </p>
            <div className="mt-3 rounded-[10px] border bg-white p-4 text-[14px]">
              <p className="whitespace-pre-line">
                {fillRecovery(s.message || DEFAULT_MESSAGE, sample)}
              </p>
              <p className="mt-3 text-[13px] text-[#55534e]">
                You&apos;re 3 of 5 pages in
              </p>
              <span className="mt-3 inline-block rounded-[10px] bg-[#17181c] px-4 py-2 text-[13px] font-semibold text-white">
                Pick up where you left off
              </span>
            </div>
            <p className="mt-2 text-center text-[11.5px] text-[#8a8883]">
              You&apos;re getting this because you started this form on 15 Dec and left
              your email. Don&apos;t email me about this form again.
            </p>
          </div>
        </section>

        <p className="text-muted-foreground flex items-start gap-2 text-[13px]">
          {smtpHost ? (
            <>
              <Server aria-hidden className="mt-0.5 size-3.5 shrink-0" />
              <span>
                Sent through your SMTP server, {smtpHost}. Doesn&apos;t count towards the
                daily cap. Fallback: Haikuform&apos;s email.
              </span>
            </>
          ) : (
            <>
              <Mail aria-hidden className="mt-0.5 size-3.5 shrink-0" />
              <span>
                Sent through Haikuform&apos;s email. Counts towards your daily email cap.
              </span>
            </>
          )}
        </p>
        <p className="text-muted-foreground text-[13px]">
          Unticked boxes mean no email is sent. Test responses are never emailed. The
          notice or tickbox each person saw is kept with their unfinished response.
        </p>

        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            data-testid="recovery-save"
            disabled={disabled}
            onClick={() => save(s)}
          >
            Save
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={disabled}
            onClick={() =>
              start(async () => {
                const r = await testRecoveryAction(formId);
                if (r.ok) toast.success(`Sent a test to ${r.to}.`);
                else toast.error(r.message);
              })
            }
          >
            Send me a test
          </Button>
        </div>
      </div>
    </SettingsSection>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 text-[13px] font-medium">
      {label}
      {children}
    </label>
  );
}
