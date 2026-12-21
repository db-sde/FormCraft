"use client";

import { useState, useTransition } from "react";
import { toast } from "@/lib/toast";
import {
  updateUnfinishedSettingsAction,
  setResumeLinksAction,
} from "@/app/(form)/forms/[id]/(sections)/settings/actions";
import type { FormSettings } from "@/domains/forms";
import { SettingsSection } from "@/components/dashboard/account-settings";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { PlanLockNote } from "@/components/shared/plan-gate";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const RETENTION_OPTIONS = [
  { value: "keep", label: "Keep until I delete them" },
  { value: "30", label: "Delete after 30 days" },
  { value: "90", label: "Delete after 90 days" },
  { value: "180", label: "Delete after 180 days" },
  { value: "365", label: "Delete after 1 year" },
];

/** Unfinished responses: saving answers as people go, finishing later,
 * and how long they're kept. (The link is in Link & URL; email
 * notifications live on the Integrations page.) */
export function FormSettingsPanel({
  formId,
  initial,
  locked = false,
}: {
  formId: string;
  initial: FormSettings;
  /** Not on this plan (retest HF-10 / D-11): off, whatever was saved. */
  locked?: boolean;
}) {
  const [pending, startTransition] = useTransition();
  const [savePartial, setSavePartial] = useState(initial.savePartialResponses && !locked);
  const [retention, setRetention] = useState<number | null>(initial.partialRetentionDays);
  const [resumeLinks, setResumeLinks] = useState(initial.resumeLinksEnabled);

  function saveResumeLinks(enabled: boolean) {
    setResumeLinks(enabled);
    startTransition(async () => {
      const result = await setResumeLinksAction(formId, enabled);
      if (result.ok) {
        toast.success("Saved.");
      } else {
        setResumeLinks(!enabled);
        toast.error("Couldn't save that.", { description: result.message });
      }
    });
  }
  function saveUnfinished(next: {
    savePartialResponses: boolean;
    partialRetentionDays: number | null;
  }) {
    const previous = { savePartial, retention };
    setSavePartial(next.savePartialResponses);
    setRetention(next.partialRetentionDays);
    startTransition(async () => {
      const result = await updateUnfinishedSettingsAction(formId, next);
      if (result.ok) {
        toast.success("Saved.");
      } else {
        setSavePartial(previous.savePartial);
        setRetention(previous.retention);
        toast.error("Couldn't save that.", { description: result.message });
      }
    });
  }

  return (
    <div className="flex flex-col gap-[26px]">
      <SettingsSection
        title="Unfinished responses"
        description="Answers from people who start but don't submit, including lead contact details."
      >
        <div className="flex flex-col gap-5">
          {locked && <PlanLockNote feature="partial_responses" />}
          <label className="bg-background flex cursor-pointer items-start justify-between gap-4 rounded-sm px-3 py-2.5">
            <span className="flex flex-col gap-0.5">
              <b className="text-sm">Save answers as people go</b>
              <span className="text-muted-foreground text-[12.5px] leading-normal">
                {savePartial
                  ? "On: you'll see unfinished responses and capture leads who don't finish. Respondents are told their answers are saved as they go."
                  : "Off: nothing is stored until someone submits. Use this for sensitive forms; unfinished responses and drop-off won't be available."}
              </span>
            </span>
            <Switch
              checked={savePartial}
              disabled={pending || locked}
              onCheckedChange={(checked) =>
                saveUnfinished({
                  savePartialResponses: checked,
                  partialRetentionDays: retention,
                })
              }
            />
          </label>
          <label className="bg-background flex cursor-pointer items-start justify-between gap-4 rounded-sm px-3 py-2.5">
            <span className="flex flex-col gap-0.5">
              <b className="text-sm">Let people finish later</b>
              <span className="text-muted-foreground text-[12.5px] leading-normal">
                {!savePartial
                  ? "Needs answers to be saved as people go."
                  : resumeLinks
                    ? "On: respondents can get a private link to pick up where they left off, on any device, for 30 days."
                    : "Off: respondents can only continue in the same browser."}
              </span>
            </span>
            <Switch
              checked={resumeLinks && savePartial}
              disabled={pending || !savePartial}
              onCheckedChange={saveResumeLinks}
            />
          </label>
          <div className="grid gap-1.5 sm:max-w-xs">
            <Label htmlFor="retention">Automatically delete unfinished responses</Label>
            <Select
              value={retention === null ? "keep" : String(retention)}
              disabled={pending || locked}
              onValueChange={(value) =>
                saveUnfinished({
                  savePartialResponses: savePartial,
                  partialRetentionDays: value === "keep" ? null : Number(value),
                })
              }
            >
              <SelectTrigger id="retention" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {RETENTION_OPTIONS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-muted-foreground text-xs">
              Counted from their last activity. Completed responses are never deleted
              automatically.
            </p>
          </div>
        </div>
      </SettingsSection>
    </div>
  );
}
