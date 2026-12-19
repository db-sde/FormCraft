"use client";

import { EmailTemplateButton } from "@/components/integrations/email-template-editor";
import { useState, useTransition } from "react";
import { saveConfirmationAction } from "@/app/(form)/forms/[id]/(sections)/integrations/actions";
import type { ConfirmationSettings } from "@/domains/notifications/confirmation";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/lib/toast";
import { NotSetUpYet } from "@/components/not-set-up-yet";
import { notOnPlanMessage } from "@/domains/billing/entitlements";

/** Confirmation emails to respondents (P2.18): to the address they gave
 * in the chosen question, once per response. */
export function ConfirmationPanel({
  formId,
  initial,
  emailQuestions,
  allowed,
  emailConfigured,
  customDesign = false,
}: {
  formId: string;
  initial: ConfirmationSettings;
  emailQuestions: { id: string; label: string }[];
  allowed: boolean;
  emailConfigured: boolean;
  /** A saved design (Starter and up) sets the subject and message, so
   * these fields aren't shown twice (bug list HF-87). */
  customDesign?: boolean;
}) {
  const [settings, setSettings] = useState(initial);
  const [pending, start] = useTransition();
  const set = (patch: Partial<ConfirmationSettings>) =>
    setSettings((s) => ({ ...s, ...patch }));

  if (!allowed && !initial.enabled) {
    return (
      <p className="text-muted-foreground text-sm">
        {notOnPlanMessage("confirmation_emails")} See Settings → Plan.
      </p>
    );
  }
  if (emailQuestions.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        Add an Email question (or a Contact info block that asks for email) to send
        respondents a confirmation.
      </p>
    );
  }

  // Said on the page, not in the browser's own bubble (QA FC24-06).
  const ctaUrl = settings.ctaUrl?.trim() ?? "";
  const ctaUrlInvalid = ctaUrl !== "" && !/^https?:\/\/[^\s/]+\.[^\s]+$/i.test(ctaUrl);

  return (
    <form
      className="flex flex-col gap-3.5"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        if (ctaUrlInvalid) {
          document.getElementById("confirm-cta-url")?.focus();
          return;
        }
        start(async () => {
          const result = await saveConfirmationAction(formId, settings);
          if (result.ok) toast.success("Saved.");
          else toast.error(result.message);
        });
      }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <EmailTemplateButton target={{ kind: "confirmation", formId }} />
        <span className="text-muted-foreground text-xs">
          Design the email with blocks, your logo and answers (Starter and up).
        </span>
      </div>
      {!emailConfigured && (
        <NotSetUpYet feature="Confirmation email">
          You can set it up now; emails start going out once it&apos;s switched on.
        </NotSetUpYet>
      )}
      <label className="bg-background flex items-center justify-between gap-3 rounded-sm px-3 py-2.5">
        <b className="text-sm">Send respondents a confirmation</b>
        <Switch
          checked={settings.enabled}
          onCheckedChange={(enabled) => set({ enabled })}
        />
      </label>
      <div className="grid gap-1.5">
        <Label htmlFor="confirm-to">Send to the address from</Label>
        <Select
          value={settings.recipientQuestionId ?? ""}
          onValueChange={(recipientQuestionId) => set({ recipientQuestionId })}
        >
          <SelectTrigger id="confirm-to" className="w-full">
            <SelectValue placeholder="Choose a question" />
          </SelectTrigger>
          <SelectContent>
            {emailQuestions.map((q) => (
              <SelectItem key={q.id} value={q.id}>
                {q.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {customDesign ? (
        <p className="text-muted-foreground bg-background rounded-sm px-3 py-2.5 text-sm">
          The subject and message come from your email design. Change them with
          &ldquo;Customise email&rdquo; above.
        </p>
      ) : (
        <>
          <div className="grid gap-1.5">
            <Label htmlFor="confirm-subject">Subject</Label>
            <Input
              id="confirm-subject"
              value={settings.subject}
              maxLength={150}
              onChange={(e) => set({ subject: e.target.value })}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="confirm-body">Message</Label>
            <Textarea
              id="confirm-body"
              rows={5}
              value={settings.body}
              maxLength={4000}
              onChange={(e) => set({ body: e.target.value })}
            />
            <span className="text-muted-foreground text-xs">
              Plain text. Use {"{{answer:question-id}}"} or a variable like {"{{score}}"}{" "}
              to include answers.
            </span>
          </div>
        </>
      )}
      <div className="grid gap-2 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="confirm-cta-label">Button (optional)</Label>
          <Input
            id="confirm-cta-label"
            value={settings.ctaLabel ?? ""}
            maxLength={60}
            placeholder="Book a call"
            onChange={(e) => set({ ctaLabel: e.target.value || null })}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="confirm-cta-url">Button link</Label>
          <Input
            id="confirm-cta-url"
            type="url"
            value={settings.ctaUrl ?? ""}
            placeholder="https://example.com/book"
            aria-invalid={ctaUrlInvalid || undefined}
            aria-describedby={ctaUrlInvalid ? "confirm-cta-url-error" : undefined}
            onChange={(e) => set({ ctaUrl: e.target.value || null })}
          />
          {ctaUrlInvalid && (
            <p
              id="confirm-cta-url-error"
              role="alert"
              className="text-destructive text-xs"
            >
              Enter a full web address, like https://example.com/book.
            </p>
          )}
        </div>
      </div>
      <Button type="submit" className="self-start" disabled={pending}>
        {pending && <ButtonSpinner />}
        Save
      </Button>
    </form>
  );
}
