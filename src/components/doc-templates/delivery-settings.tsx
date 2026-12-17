"use client";

import type { ReactNode } from "react";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  DEFAULT_BUTTON_TEXT,
  type DocTemplateSettings,
} from "@/domains/doc-templates/settings";
import { ConditionEditor } from "@/components/builder/logic/condition-editor";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

/** The settings document templates (spec 29) and fillable PDFs (spec 30)
 * share: when one is made, its file name, and where it goes. */
export type DeliveryFields = Pick<
  DocTemplateSettings,
  | "trigger"
  | "condition"
  | "fileName"
  | "respondentDownload"
  | "buttonText"
  | "attachConfirmation"
  | "attachOwner"
  | "drive"
  | "driveByDate"
  | "remakeOnEdit"
>;

export function Toggle({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="flex items-start justify-between gap-3 text-sm">
      <span className="flex flex-col">
        <span>{label}</span>
        {hint && <span className="text-muted-foreground text-xs">{hint}</span>}
      </span>
      <Switch checked={checked} disabled={disabled} onCheckedChange={onChange} />
    </label>
  );
}

export function DeliverySettings({
  settings,
  onChange,
  schema,
  hasEmailQuestion,
  confirmationOn,
  driveLinked,
  makeLabel,
  children,
}: {
  settings: DeliveryFields;
  onChange: (patch: Partial<DeliveryFields>) => void;
  schema: FormSchemaV1;
  hasEmailQuestion: boolean;
  confirmationOn: boolean;
  driveLinked: boolean;
  /** "Make a document", "Fill the PDF". */
  makeLabel: string;
  /** Settings of one kind only, after the trigger. */
  children?: ReactNode;
}) {
  const set = onChange;
  const triggerLabel =
    settings.trigger === "every"
      ? "Every new response"
      : settings.trigger === "matching"
        ? "Responses that match"
        : "Only by hand";
  return (
    <div className="bg-card flex flex-col gap-3 rounded-lg border p-3">
      <h2 className="text-sm font-semibold">Settings</h2>
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="doc-trigger">{makeLabel}</Label>
        <Select
          value={settings.trigger}
          onValueChange={(v) => set({ trigger: v as DeliveryFields["trigger"] })}
        >
          <SelectTrigger id="doc-trigger" className="w-full">
            <SelectValue>{triggerLabel}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="every">Every new response</SelectItem>
            <SelectItem value="matching">Responses that match</SelectItem>
            <SelectItem value="manual">Only by hand</SelectItem>
          </SelectContent>
        </Select>
      </div>
      {settings.trigger === "matching" && (
        <ConditionEditor
          schema={schema}
          value={settings.condition}
          onChange={(condition) => set({ condition })}
          label="Only when"
        />
      )}
      {children}
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="doc-file-name">File name</Label>
        <Input
          id="doc-file-name"
          maxLength={120}
          value={settings.fileName}
          onChange={(e) => set({ fileName: e.target.value })}
        />
      </div>
      <Toggle
        label="Respondent can download it"
        hint="A button on the ending page; the link works for 24 hours."
        checked={settings.respondentDownload}
        onChange={(respondentDownload) => set({ respondentDownload })}
      />
      {settings.respondentDownload && (
        <Input
          aria-label="Button text"
          maxLength={60}
          value={settings.buttonText}
          placeholder={DEFAULT_BUTTON_TEXT}
          onChange={(e) => set({ buttonText: e.target.value })}
        />
      )}
      <Toggle
        label="Attach to the confirmation email"
        hint={
          !hasEmailQuestion
            ? "Needs an email question on the form."
            : !confirmationOn
              ? "Turn on the confirmation email in Email notifications too."
              : "Up to 10 MB attached; bigger ones go as a link."
        }
        checked={settings.attachConfirmation}
        disabled={!hasEmailQuestion}
        onChange={(attachConfirmation) => set({ attachConfirmation })}
      />
      <Toggle
        label="Attach to new-response emails"
        checked={settings.attachOwner}
        onChange={(attachOwner) => set({ attachOwner })}
      />
      <Toggle
        label="Save to Google Drive"
        hint={
          driveLinked
            ? "In the form's Drive folder."
            : "Link Google Drive on the Integrations page first."
        }
        checked={settings.drive}
        disabled={!driveLinked && !settings.drive}
        onChange={(drive) => set({ drive })}
      />
      {settings.drive && (
        <Toggle
          label="A folder for each day"
          checked={settings.driveByDate}
          onChange={(driveByDate) => set({ driveByDate })}
        />
      )}
      <Toggle
        label="Make it again when the response is edited"
        hint="Old versions stay on the response."
        checked={settings.remakeOnEdit}
        onChange={(remakeOnEdit) => set({ remakeOnEdit })}
      />
    </div>
  );
}
