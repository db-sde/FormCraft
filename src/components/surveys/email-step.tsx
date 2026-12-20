"use client";

import { useMemo } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  DEFAULT_REMINDER_SUBJECT,
  fieldKey,
  fillTemplate,
  MAX_REMINDERS,
  messageHtml,
  type PrefillRule,
  type SendEmail,
} from "@/domains/surveys/model";
import { InmailPreview, InmailSection, type FirstQuestion } from "./inmail-panel";

/**
 * The email step shared by a one-off send (P3 spec 40) and a recurring
 * survey (spec 42): the email, the first question inside it (spec 41),
 * what each contact field fills in, reminders, and the preview.
 */

export const selectClass =
  "border-border bg-background h-9 rounded-md border px-2 text-sm";
const select = selectClass;

const PARTS = ["name", "email", "phone", "company"] as const;

/** "q1" fills a question; "q1#email" fills one part of a contact question
 * (HF-109), which is never locked. */
function questionTarget(value: string) {
  const [id, part] = value.split("#");
  const known = PARTS.find((p) => p === part);
  return known
    ? { kind: "question" as const, id, locked: false, part: known }
    : { kind: "question" as const, id, locked: false };
}

export const SAMPLE_CONTACT = {
  email: "ananya@example.com",
  first_name: "Ananya",
  last_name: "Rao",
};

export function EmailSections({
  email,
  onChange,
  fieldNames,
  hidden,
  questions,
  firstQuestion,
  formUrl,
}: {
  email: SendEmail;
  onChange: (next: SendEmail) => void;
  /** The list's custom fields. */
  fieldNames: string[];
  hidden: string[];
  questions: { id: string; label: string }[];
  firstQuestion: FirstQuestion;
  formUrl: string;
}) {
  const set = <K extends keyof SendEmail>(key: K, value: SendEmail[K]) =>
    onChange({ ...email, [key]: value });
  const contactFields = useMemo(
    () => [
      { key: "email", label: "Email" },
      { key: "first_name", label: "First name" },
      { key: "last_name", label: "Last name" },
      ...fieldNames.map((f) => ({ key: fieldKey(f), label: f })),
    ],
    [fieldNames],
  );
  const ruleFor = (key: string) => email.prefill.find((r) => r.field === key) ?? null;
  const setRule = (key: string, rule: PrefillRule | null) =>
    set("prefill", [
      ...email.prefill.filter((r) => r.field !== key),
      ...(rule ? [rule] : []),
    ]);

  return (
    <>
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
            Add a contact&apos;s details with {"{{first_name|there}}"} (the part after |
            is used when it&apos;s empty). **bold** and [text](https://link) work.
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
              : `question:${rule.target.id}${rule.target.part ? `#${rule.target.part}` : ""}`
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
                          target: questionTarget(target),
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
              {rule?.target.kind === "question" && !rule.target.part && (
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
    </>
  );
}

export function RemindersSection({
  email,
  onChange,
  hint = "Only to people who haven't completed it, counted from their own invite.",
}: {
  email: SendEmail;
  onChange: (next: SendEmail) => void;
  hint?: string;
}) {
  const set = <K extends keyof SendEmail>(key: K, value: SendEmail[K]) =>
    onChange({ ...email, [key]: value });
  return (
    <Section title="Reminders" hint={hint}>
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
                          days: Math.max(1, Math.min(14, Number(e.target.value) || 1)),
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
  );
}

export function EmailPreviewCard({
  email,
  firstQuestion,
}: {
  email: SendEmail;
  firstQuestion: FirstQuestion;
}) {
  const sample = SAMPLE_CONTACT;
  return (
    <div className="border-border bg-card rounded-md border p-4">
      <h2 className="mb-2 text-sm font-semibold">Preview</h2>
      <p className="text-muted-foreground text-xs">
        From {email.fromName || "…"} · Reply-to {email.replyTo || "…"}
      </p>
      <p className="mt-1 text-sm font-semibold">{fillTemplate(email.subject, sample)}</p>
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
  );
}

export function rulesMissing(rules: PrefillRule[], hidden: string[]) {
  return rules.some((r) => r.target.kind === "hidden" && !hidden.includes(r.target.name));
}

export function Section({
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

export function Field({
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
