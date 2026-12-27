"use client";

import { EmailTemplateButton } from "@/components/integrations/email-template-editor";
import { useState, useTransition } from "react";
import { Check, Lock } from "lucide-react";
import { toast } from "@/lib/toast";
import {
  setNotificationsAction,
  setOpeningEmailAction,
} from "@/app/(form)/forms/[id]/(sections)/settings/actions";
import { setEmailRecipientsAction } from "@/app/(form)/forms/[id]/(sections)/integrations/notification-actions";
import { Switch } from "@/components/ui/switch";
import { NotSetUpYet } from "@/components/not-set-up-yet";
import { useLiveStatus } from "./live-status";
import { cn } from "cn";

/**
 * "Email me about new responses" (OWNER-EMAILS.md §5): the switch, and
 * who gets it: the owner always, plus teammates who can see responses
 * (plans with team notifications). The email has the first answers and
 * a link to the response; a confidential form's has the link only.
 */
export function NotificationsPanel({
  formId,
  initialEnabled,
  ownerEmail,
  emailConfigured,
  teammates = [],
  initialRecipientIds = [],
  teammatesLocked = null,
  confidential = false,
  opening = null,
}: {
  /** "Email me when it opens" (P1 spec 5): shown while an opening
   * date is set; null hides it. */
  opening?: { enabled: boolean; when: string } | null;
  formId: string;
  initialEnabled: boolean;
  ownerEmail: string;
  emailConfigured: boolean;
  teammates?: { id: string; label: string }[];
  initialRecipientIds?: string[];
  teammatesLocked?: string | null;
  confidential?: boolean;
}) {
  const [enabled, setEnabled] = useState(initialEnabled);
  const showStatus = useLiveStatus("email");
  const [pending, startTransition] = useTransition();
  const [recipients, setRecipients] = useState<string[]>(initialRecipientIds);
  const [saving, startSaving] = useTransition();
  const [openingOn, setOpeningOn] = useState(opening?.enabled ?? true);
  const [openingPending, startOpening] = useTransition();

  function saveOpening(next: boolean) {
    setOpeningOn(next);
    startOpening(async () => {
      const result = await setOpeningEmailAction(formId, next);
      if (!result.ok) {
        setOpeningOn(!next);
        toast.error("Couldn't save that.", { description: result.message });
      }
    });
  }

  function save(next: boolean) {
    setEnabled(next);
    startTransition(async () => {
      const result = await setNotificationsAction(formId, next);
      if (result.ok) {
        showStatus(
          next,
          emailConfigured
            ? { text: "Sending", tone: "ok", active: true }
            : { text: "Not sending", tone: "err", active: true },
        );
        toast.success(next ? "Notifications on." : "Notifications off.");
      } else {
        setEnabled(!next);
        toast.error("Couldn't save that.", { description: result.message });
      }
    });
  }

  function toggle(id: string) {
    const before = recipients;
    const next = before.includes(id) ? before.filter((r) => r !== id) : [...before, id];
    setRecipients(next);
    startSaving(async () => {
      const result = await setEmailRecipientsAction(formId, next);
      if (!result.ok) {
        setRecipients(before);
        toast.error("Couldn't save that.", { description: result.message });
      }
    });
  }

  return (
    <div className="border-ink bg-card flex flex-col gap-3 rounded-lg border p-3.5">
      <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4">
        <span className="flex flex-col gap-0.5">
          <b className="text-[14.5px]">Email me about new responses</b>
          <span className="text-muted-foreground text-[12.5px]">
            {confidential
              ? "This form is confidential, so the email has a link to the response and no answers"
              : "The first 5 answers and a link to the full response"}
          </span>
        </span>
        <Switch checked={enabled} disabled={pending} onCheckedChange={save} />
      </label>
      {opening && (
        <label className="border-border flex min-h-11 cursor-pointer items-center justify-between gap-4 border-t pt-3">
          <span className="flex flex-col gap-0.5">
            <b className="text-[14.5px]">Email me when it opens</b>
            <span className="text-muted-foreground text-[12.5px]">
              One email at {opening.when}, to the people below
            </span>
          </span>
          <Switch
            checked={openingOn}
            disabled={openingPending}
            onCheckedChange={saveOpening}
            aria-label="Email me when it opens"
          />
        </label>
      )}
      <div className="flex flex-col gap-1.5">
        <span className="text-[13.5px] font-semibold">Send to</span>
        <div className="flex flex-wrap gap-2">
          <span className="border-border bg-background flex h-7 items-center rounded-full border px-2.5 text-[13px] font-semibold max-md:h-11 max-md:px-3.5">
            {ownerEmail || "The form owner"}
          </span>
          {teammates.map((t) => {
            const on = recipients.includes(t.id);
            return (
              <button
                key={t.id}
                type="button"
                aria-pressed={on}
                disabled={saving || (!on && Boolean(teammatesLocked)) || !enabled}
                onClick={() => toggle(t.id)}
                className={cn(
                  "flex h-7 items-center gap-1 rounded-full border px-2.5 text-[13px] font-semibold disabled:opacity-60 max-md:h-11 max-md:px-3.5",
                  on
                    ? "border-foreground bg-foreground text-background"
                    : "border-border bg-background text-muted-foreground border-dashed",
                )}
              >
                {on ? <Check className="size-3.5" /> : null}
                {t.label}
              </button>
            );
          })}
        </div>
        {teammates.length > 0 && (
          <span className="text-muted-foreground flex items-center gap-1 text-xs">
            {teammatesLocked ? (
              <>
                <Lock className="size-3" /> {teammatesLocked}
              </>
            ) : (
              "Tap a teammate to add or remove them. Only teammates who can see responses are listed."
            )}
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <EmailTemplateButton target={{ kind: "owner_notification", formId }} />
        <span className="text-muted-foreground text-xs">Your own words and brand.</span>
      </div>
      {!emailConfigured && (
        <NotSetUpYet feature="Email notifications" plural>
          Every response is still saved and waiting for you in Responses.
        </NotSetUpYet>
      )}
    </div>
  );
}
