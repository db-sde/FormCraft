"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus, Send, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { confirmDialog } from "@/components/ui/confirm";
import { toast } from "@/lib/toast";
import {
  clockLabel,
  DEFAULT_REMINDER_SUBJECT,
  fieldKey,
  fillTemplate,
  MAX_REMINDERS,
  messageHtml,
  type PrefillRule,
  type SendEmail,
} from "@/domains/surveys/model";
import {
  confirmSendAction,
  previewSendAction,
  saveSendAction,
  sendAction,
  testSendAction,
  type SendPreview,
} from "@/app/(form)/forms/[id]/(sections)/share/email/actions";
import { InmailPreview, InmailSection, type FirstQuestion } from "./inmail-panel";

const select = "border-border bg-background h-9 rounded-md border px-2 text-sm";
const HOURS = Array.from({ length: 25 }, (_, i) => i * 60);

type ListChoice = { id: string; name: string; size: number; fieldNames: string[] };

function timeZones(current: string): string[] {
  const all =
    typeof Intl.supportedValuesOf === "function"
      ? Intl.supportedValuesOf("timeZone")
      : [];
  return all.includes(current) ? all : [current, ...all];
}

/** Today's date in a time zone, YYYY-MM-DD. */
function todayIn(timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(new Date());
}

/**
 * A send's settings (P3 spec 40, screen list-01): the list, the email,
 * what it fills in, when it goes and its reminders, with a preview and a
 * test to yourself. "Review and send" shows who it reaches and how it
 * spreads over days before anything goes.
 */
export function SendSetup({
  formId,
  formTitle,
  send,
  lists,
  hidden,
  questions,
  workspaceTimeZone,
  usage,
  canEdit,
  stopped,
  firstQuestion,
  formUrl,
}: {
  formId: string;
  formTitle: string;
  send: {
    id: string;
    name: string;
    listId: string | null;
    email: SendEmail;
    timeZone: string;
    windowStart: number;
    windowEnd: number;
  };
  lists: ListChoice[];
  hidden: string[];
  questions: { id: string; label: string }[];
  workspaceTimeZone: string | null;
  usage: { used: number; cap: number | null; planName: string };
  canEdit: boolean;
  stopped: string | null;
  /** The form's first question for the email, or why it can't go (P3
   * spec 41). */
  firstQuestion: FirstQuestion;
  /** The form's public link, for Copy HTML. */
  formUrl: string;
}) {
  const router = useRouter();
  const [name, setName] = useState(send.name);
  const [listId, setListId] = useState(send.listId ?? lists[0]?.id ?? "");
  const [email, setEmail] = useState<SendEmail>(send.email);
  const [timeZone, setTimeZone] = useState(workspaceTimeZone ?? send.timeZone);
  const [windowStart, setWindowStart] = useState(send.windowStart);
  const [windowEnd, setWindowEnd] = useState(send.windowEnd);
  const [when, setWhen] = useState<"now" | "schedule">("now");
  const [date, setDate] = useState(() => todayIn(workspaceTimeZone ?? send.timeZone));
  const [time, setTime] = useState(9 * 60);
  const [preview, setPreview] = useState<SendPreview | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, start] = useTransition();
  const list = lists.find((l) => l.id === listId) ?? null;
  const set = <K extends keyof SendEmail>(key: K, value: SendEmail[K]) =>
    setEmail((e) => ({ ...e, [key]: value }));

  const contactFields = useMemo(
    () => [
      { key: "email", label: "Email" },
      { key: "first_name", label: "First name" },
      { key: "last_name", label: "Last name" },
      ...(list?.fieldNames ?? []).map((f) => ({ key: fieldKey(f), label: f })),
    ],
    [list],
  );

  // Who the list reaches, refreshed as the list and timing change.
  useEffect(() => {
    if (!listId) return;
    let live = true;
    previewSendAction(formId, {
      listId,
      when,
      date,
      time,
      timeZone,
      windowStart,
      windowEnd,
    }).then((r) => {
      if (live && r.ok) setPreview(r);
    });
    return () => {
      live = false;
    };
  }, [formId, listId, when, date, time, timeZone, windowStart, windowEnd]);

  const draft = () => ({
    name,
    listId: listId || null,
    email,
    timeZone,
    windowStart,
    windowEnd,
  });

  const save = async (quiet = false) => {
    const r = await saveSendAction(formId, send.id, draft());
    if (!r.ok) {
      toast.error(r.message);
      return false;
    }
    if (!quiet) toast.success("Draft saved.");
    return true;
  };

  const ruleFor = (key: string) => email.prefill.find((r) => r.field === key) ?? null;
  const setRule = (key: string, rule: PrefillRule | null) =>
    set("prefill", [
      ...email.prefill.filter((r) => r.field !== key),
      ...(rule ? [rule] : []),
    ]);

  const sample = {
    email: "ananya@example.com",
    first_name: "Ananya",
    last_name: "Rao",
  };

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-bold">Email {formTitle} to a list</h1>
        <p className="text-muted-foreground text-sm">
          Each person gets their own link. You&apos;ll see who opened, started and
          completed it.
        </p>
      </div>
      {stopped && (
        <p role="alert" className="text-destructive text-sm">
          {stopped}
        </p>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="flex flex-col gap-5">
          <Section title="Who gets it">
            <Field label="Send name (only you see it)">
              <Input
                value={name}
                maxLength={80}
                onChange={(e) => setName(e.target.value)}
              />
            </Field>
            {lists.length ? (
              <Field label="List">
                <select
                  className={select}
                  value={listId}
                  onChange={(e) => setListId(e.target.value)}
                  data-testid="send-list"
                >
                  {lists.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name} ({l.size.toLocaleString("en-US")})
                    </option>
                  ))}
                </select>
              </Field>
            ) : (
              <p className="text-muted-foreground text-sm">
                No lists yet.{" "}
                <Link href="/contacts" className="underline">
                  Add contacts
                </Link>{" "}
                first.
              </p>
            )}
            {preview && (
              <p className="text-sm font-medium" data-testid="send-audience">
                {preview.audience}
              </p>
            )}
          </Section>

          <Section title="The email">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="From name">
                <Input
                  value={email.fromName}
                  maxLength={60}
                  onChange={(e) => set("fromName", e.target.value)}
                />
              </Field>
              <Field label="Reply-to">
                <Input
                  type="email"
                  value={email.replyTo}
                  maxLength={254}
                  onChange={(e) => set("replyTo", e.target.value)}
                />
              </Field>
            </div>
            <Field label="Subject">
              <Input
                value={email.subject}
                maxLength={120}
                onChange={(e) => set("subject", e.target.value)}
              />
            </Field>
            <Field label="Message">
              <Textarea
                rows={6}
                value={email.message}
                maxLength={5000}
                onChange={(e) => set("message", e.target.value)}
              />
              <span className="text-muted-foreground text-xs">
                Add a contact&apos;s details with {"{{first_name|there}}"} (the part after
                | is used when it&apos;s empty). **bold** and [text](https://link) work.
              </span>
            </Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Button">
                <Input
                  value={email.button}
                  maxLength={40}
                  onChange={(e) => set("button", e.target.value)}
                />
              </Field>
              <Field label="Postal address in the footer (optional)">
                <Input
                  value={email.postalAddress}
                  maxLength={200}
                  onChange={(e) => set("postalAddress", e.target.value)}
                />
              </Field>
            </div>
          </Section>

          <InmailSection
            question={firstQuestion}
            settings={email.inmail}
            onChange={(next) => set("inmail", next)}
            formUrl={formUrl}
            hasEmailField={hidden.includes("email")}
          />

          <Section
            title="Fill in what you know"
            hint="The link fills these in for each person. A hidden field is never shown; a question can be filled in or filled in and locked."
          >
            {contactFields.map((f) => {
              const rule = ruleFor(f.key);
              const value = rule
                ? rule.target.kind === "hidden"
                  ? `hidden:${rule.target.name}`
                  : `question:${rule.target.id}`
                : "";
              return (
                <div key={f.key} className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="w-32 shrink-0">{f.label}</span>
                  <select
                    className={select}
                    value={value}
                    aria-label={`What ${f.label} fills in`}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (!v) return setRule(f.key, null);
                      const [kind, ...rest] = v.split(":");
                      const target = rest.join(":");
                      setRule(
                        f.key,
                        kind === "hidden"
                          ? { field: f.key, target: { kind: "hidden", name: target } }
                          : {
                              field: f.key,
                              target: { kind: "question", id: target, locked: false },
                            },
                      );
                    }}
                  >
                    <option value="">Nothing</option>
                    {hidden.length > 0 && (
                      <optgroup label="Hidden fields">
                        {hidden.map((h) => (
                          <option key={h} value={`hidden:${h}`}>
                            {h}
                          </option>
                        ))}
                      </optgroup>
                    )}
                    {questions.length > 0 && (
                      <optgroup label="Questions">
                        {questions.map((q) => (
                          <option key={q.id} value={`question:${q.id}`}>
                            {q.label}
                          </option>
                        ))}
                      </optgroup>
                    )}
                  </select>
                  {rule?.target.kind === "question" && (
                    <label className="flex items-center gap-1.5">
                      <input
                        type="checkbox"
                        checked={rule.target.locked}
                        onChange={(e) =>
                          setRule(f.key, {
                            field: f.key,
                            target: {
                              kind: "question",
                              id: (rule.target as { id: string }).id,
                              locked: e.target.checked,
                            },
                          })
                        }
                      />
                      Locked
                    </label>
                  )}
                </div>
              );
            })}
            {rulesMissing(email.prefill, hidden) && (
              <p className="text-muted-foreground text-xs">
                Some hidden fields aren&apos;t on the published form, so they&apos;re left
                out.
              </p>
            )}
          </Section>

          <Section title="When">
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-1.5">
                <input
                  type="radio"
                  name="when"
                  checked={when === "now"}
                  onChange={() => setWhen("now")}
                />
                Send now
              </label>
              <label className="flex items-center gap-1.5">
                <input
                  type="radio"
                  name="when"
                  checked={when === "schedule"}
                  onChange={() => setWhen("schedule")}
                />
                Schedule
              </label>
            </div>
            {when === "schedule" && (
              <div className="flex flex-wrap gap-3">
                <Field label="Date">
                  <Input
                    type="date"
                    value={date}
                    min={todayIn(timeZone)}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </Field>
                <Field label="Time">
                  <select
                    className={select}
                    value={time}
                    onChange={(e) => setTime(Number(e.target.value))}
                  >
                    {Array.from({ length: 96 }, (_, i) => i * 15).map((m) => (
                      <option key={m} value={m}>
                        {clockLabel(m)}
                      </option>
                    ))}
                  </select>
                </Field>
              </div>
            )}
            <div className="flex flex-wrap items-end gap-3">
              <Field label="Only send between">
                <div className="flex items-center gap-2">
                  <select
                    className={select}
                    value={windowStart}
                    onChange={(e) => setWindowStart(Number(e.target.value))}
                    aria-label="Window starts"
                  >
                    {HOURS.slice(0, 24).map((m) => (
                      <option key={m} value={m}>
                        {clockLabel(m)}
                      </option>
                    ))}
                  </select>
                  and
                  <select
                    className={select}
                    value={windowEnd}
                    onChange={(e) => setWindowEnd(Number(e.target.value))}
                    aria-label="Window ends"
                  >
                    {HOURS.slice(1).map((m) => (
                      <option key={m} value={m}>
                        {m === 1440 ? "midnight" : clockLabel(m)}
                      </option>
                    ))}
                  </select>
                </div>
              </Field>
              <Field label="Time zone">
                <select
                  className={select}
                  value={timeZone}
                  disabled={Boolean(workspaceTimeZone)}
                  onChange={(e) => setTimeZone(e.target.value)}
                >
                  {timeZones(timeZone).map((tz) => (
                    <option key={tz}>{tz}</option>
                  ))}
                </select>
              </Field>
            </div>
            {workspaceTimeZone && (
              <p className="text-muted-foreground text-xs">
                Your workspace sends in {workspaceTimeZone}.
              </p>
            )}
            {preview?.spread && (
              <p className="text-sm" data-testid="send-spread">
                {preview.spread}
              </p>
            )}
          </Section>

          <Section
            title="Reminders"
            hint="Only to people who haven't completed it, counted from their own invite."
          >
            {email.reminders.map((r, i) => (
              <div key={i} className="flex flex-wrap items-end gap-2">
                <Field label={`Reminder ${i + 1}, days after the invite`}>
                  <Input
                    type="number"
                    min={1}
                    max={14}
                    value={r.days}
                    className="w-24"
                    onChange={(e) =>
                      set(
                        "reminders",
                        email.reminders.map((x, j) =>
                          j === i
                            ? {
                                ...x,
                                days: Math.max(
                                  1,
                                  Math.min(14, Number(e.target.value) || 1),
                                ),
                              }
                            : x,
                        ),
                      )
                    }
                  />
                </Field>
                <Field label="Subject" className="min-w-[220px] flex-1">
                  <Input
                    value={r.subject}
                    maxLength={120}
                    onChange={(e) =>
                      set(
                        "reminders",
                        email.reminders.map((x, j) =>
                          j === i ? { ...x, subject: e.target.value } : x,
                        ),
                      )
                    }
                  />
                </Field>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={`Remove reminder ${i + 1}`}
                  onClick={() =>
                    set(
                      "reminders",
                      email.reminders.filter((_, j) => j !== i),
                    )
                  }
                >
                  <X />
                </Button>
              </div>
            ))}
            {email.reminders.length < MAX_REMINDERS && (
              <Button
                variant="outline"
                size="sm"
                className="w-fit"
                onClick={() =>
                  set("reminders", [
                    ...email.reminders,
                    {
                      days: (email.reminders.at(-1)?.days ?? 0) + 2,
                      subject: DEFAULT_REMINDER_SUBJECT,
                    },
                  ])
                }
              >
                <Plus /> Add a reminder
              </Button>
            )}
          </Section>
        </div>

        <aside className="flex flex-col gap-4">
          <div className="border-border bg-card rounded-md border p-4">
            <h2 className="mb-2 text-sm font-semibold">Preview</h2>
            <p className="text-muted-foreground text-xs">
              From {email.fromName || "…"} · Reply-to {email.replyTo || "…"}
            </p>
            <p className="mt-1 text-sm font-semibold">
              {fillTemplate(email.subject, sample)}
            </p>
            {email.inmail.on && !("reason" in firstQuestion) ? (
              <div className="mt-3">
                <InmailPreview
                  question={firstQuestion}
                  settings={email.inmail}
                  contact={sample}
                  postalAddress={email.postalAddress}
                />
              </div>
            ) : (
              <>
                <div
                  className="mt-3 text-sm"
                  // messageHtml escapes the text first; only bold, links and
                  // paragraphs are added.
                  dangerouslySetInnerHTML={{
                    __html: messageHtml(fillTemplate(email.message, sample)),
                  }}
                />
                <span className="mt-2 inline-block rounded-md bg-[#17181c] px-4 py-2 text-sm font-semibold text-white">
                  {email.button}
                </span>
                <p className="text-muted-foreground mt-3 text-xs">
                  This link is just for you. Please don&apos;t forward it.
                </p>
                <p className="text-muted-foreground mt-2 border-t pt-2 text-xs">
                  {email.postalAddress ? `${email.postalAddress} · ` : ""}Unsubscribe
                </p>
              </>
            )}
          </div>
          <div className="border-border rounded-md border p-4 text-sm">
            <p data-testid="send-usage">
              Today {usage.used.toLocaleString("en-US")}
              {usage.cap !== null ? ` of ${usage.cap.toLocaleString("en-US")}` : ""} sent
              · {usage.planName} plan
            </p>
            <p className="text-muted-foreground mt-1 text-xs">
              Invites and reminders both count. Test emails don&apos;t.
            </p>
          </div>
          {canEdit && (
            <div className="flex flex-col gap-2">
              <Button
                disabled={busy || !listId || Boolean(stopped)}
                onClick={() =>
                  start(async () => {
                    if (!(await save(true))) return;
                    const r = await previewSendAction(formId, {
                      listId,
                      when,
                      date,
                      time,
                      timeZone,
                      windowStart,
                      windowEnd,
                    });
                    if (!r.ok) return void toast.error(r.message);
                    setPreview(r);
                    setConfirming(true);
                  })
                }
              >
                <Send /> Review and send
              </Button>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() =>
                  start(async () => {
                    if (!(await save(true))) return;
                    const r = await testSendAction(formId, send.id);
                    if (!r.ok) return void toast.error(r.message);
                    toast.success(`Test sent to ${r.to}.`);
                  })
                }
              >
                Send a test to me
              </Button>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => start(async () => void (await save()))}
              >
                Save draft
              </Button>
              <Button
                variant="ghost"
                disabled={busy}
                onClick={async () => {
                  const ok = await confirmDialog({
                    title: "Delete this draft?",
                    confirmLabel: "Delete",
                    destructive: true,
                  });
                  if (!ok) return;
                  const r = await sendAction(formId, send.id, "delete");
                  if (!r.ok) return void toast.error(r.message);
                  router.push(`/forms/${formId}/share`);
                }}
              >
                <Trash2 /> Delete draft
              </Button>
            </div>
          )}
        </aside>
      </div>

      {confirming && preview && (
        <Dialog open onOpenChange={(open) => !open && setConfirming(false)}>
          <DialogContent className="sm:max-w-[460px]">
            <DialogHeader>
              <DialogTitle>
                Send to {preview.reach.toLocaleString("en-US")}{" "}
                {preview.reach === 1 ? "person" : "people"}?
              </DialogTitle>
              <DialogDescription>{preview.audience}</DialogDescription>
            </DialogHeader>
            {preview.spread && <p className="text-sm">{preview.spread}</p>}
            {when === "schedule" && (
              <p className="text-sm">
                Starts {date} at {clockLabel(time)} ({timeZone}).
              </p>
            )}
            <DialogFooter>
              <Button variant="outline" onClick={() => setConfirming(false)}>
                Cancel
              </Button>
              <Button
                disabled={busy || preview.reach === 0}
                data-testid="send-confirm"
                onClick={() =>
                  start(async () => {
                    const r = await confirmSendAction(formId, send.id, {
                      when,
                      date,
                      time,
                      timeZone,
                    });
                    if (!r.ok) return void toast.error(r.message);
                    toast.success(
                      when === "now"
                        ? `Sending to ${r.recipients.toLocaleString("en-US")} people.`
                        : "Scheduled.",
                    );
                    setConfirming(false);
                    router.refresh();
                  })
                }
              >
                {when === "now" ? "Send now" : "Schedule"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}

function rulesMissing(rules: PrefillRule[], hidden: string[]) {
  return rules.some((r) => r.target.kind === "hidden" && !hidden.includes(r.target.name));
}

function Section({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <section className="border-border flex flex-col gap-3 rounded-md border p-4">
      <div>
        <h2 className="text-base font-semibold">{title}</h2>
        {hint && <p className="text-muted-foreground text-xs">{hint}</p>}
      </div>
      {children}
    </section>
  );
}

function Field({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={`flex flex-col gap-1 text-sm ${className ?? ""}`}>
      {label}
      {children}
    </label>
  );
}
