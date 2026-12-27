"use client";

import type { QuestionV1 } from "@/domains/forms/schema/v1";
import { CHECKBOX_REQUIRED_MESSAGE } from "@/domains/forms/toggles";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  PANEL_INPUT,
  PanelField,
  PanelNote,
  SectionHead,
  Segmented,
  SwitchRow,
} from "./panel-ui";

/**
 * Settings for the switch, the checkbox and the multi-select dropdown
 * (P1 spec 16, screen fields-01).
 */

type YesNo = Extract<QuestionV1, { type: "yes_no" }>;
type Checkbox = Extract<QuestionV1, { type: "checkbox" }>;
type Multi = Extract<QuestionV1, { type: "multi_select" }>;

/** Yes/no: two buttons or one switch; a switch has its own label and
 * starts off or on (its default, spec 15). */
export function SwitchSettings({
  question,
  title,
  onChange,
}: {
  question: YesNo;
  /** The question's title, with pipes in words. */
  title: string;
  onChange: (next: QuestionV1) => void;
}) {
  const s = question.settings;
  const isSwitch = s.display === "switch";
  return (
    <>
      <SwitchRow
        label="Show as a switch"
        hint="One on/off switch instead of Yes and No buttons. Off is saved as no."
        checked={isSwitch}
        onCheckedChange={(on) =>
          onChange({
            ...question,
            settings: { ...s, display: on ? "switch" : undefined },
            // A switch's default is "starts on"; buttons start empty.
            default:
              on && question.default?.value !== true ? undefined : question.default,
          })
        }
      />
      {isSwitch && (
        <>
          <SectionHead>Switch</SectionHead>
          <PanelField label="Label next to the switch">
            <Input
              className={PANEL_INPUT}
              aria-label="Label next to the switch"
              value={s.switchLabel ?? ""}
              placeholder={title || "Yes, ₹149 per person"}
              maxLength={80}
              onChange={(e) =>
                onChange({
                  ...question,
                  settings: { ...s, switchLabel: e.target.value || undefined },
                })
              }
            />
          </PanelField>
          <Segmented<"off" | "on">
            label="Starts"
            value={question.default?.value === true ? "on" : "off"}
            options={[
              { value: "off", label: "Off" },
              { value: "on", label: "On" },
            ]}
            onChange={(v) =>
              onChange({
                ...question,
                default: v === "on" ? { value: true, mode: "save" } : undefined,
              })
            }
          />
          {question.required && (
            <PanelNote>
              Required means the switch has to be on to go on. For agreeing to something,
              a Checkbox reads better.
            </PanelNote>
          )}
          <ConsentQuestionSwitch
            checked={!!s.consent}
            onCheckedChange={(consent) =>
              onChange({ ...question, settings: { ...s, consent: consent || undefined } })
            }
          />
        </>
      )}
    </>
  );
}

export function CheckboxSettings({
  question,
  onChange,
}: {
  question: Checkbox;
  onChange: (next: QuestionV1) => void;
}) {
  const s = question.settings;
  return (
    <>
      <SectionHead>Checkbox</SectionHead>
      <PanelField
        label="Text next to the box"
        hint="**bold**, *italic* and [links](https://…) work. Links open in a new tab and don't tick the box."
      >
        <Textarea
          aria-label="Text next to the box"
          className="min-h-20 text-sm"
          value={s.text ?? ""}
          placeholder="I've read the trek safety rules and I'm fit for a 12 km hike."
          maxLength={500}
          onChange={(e) =>
            onChange({
              ...question,
              settings: { ...s, text: e.target.value || undefined },
            })
          }
        />
      </PanelField>
      {question.required && (
        <PanelField label="Message when it isn't ticked">
          <Input
            className={PANEL_INPUT}
            aria-label="Message when it isn't ticked"
            value={s.requiredMessage ?? ""}
            placeholder={CHECKBOX_REQUIRED_MESSAGE}
            maxLength={120}
            onChange={(e) =>
              onChange({
                ...question,
                settings: { ...s, requiredMessage: e.target.value || undefined },
              })
            }
          />
        </PanelField>
      )}
      <PanelNote>
        Each response keeps the text as shown and when it was ticked. A link can&apos;t
        tick it: a person has to.
      </PanelNote>
      <ConsentQuestionSwitch
        checked={!!s.consent}
        onCheckedChange={(consent) =>
          onChange({ ...question, settings: { ...s, consent: consent || undefined } })
        }
      />
    </>
  );
}

/** "This is a consent question" (P2 spec 5): its wording and tick go into
 * the response's consent certificate. For a checkbox or a switch. */
export function ConsentQuestionSwitch({
  checked,
  onCheckedChange,
}: {
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
}) {
  return (
    <SwitchRow
      label="This is a consent question"
      hint="Its exact wording and the tick go into each response's consent certificate, when the form keeps them (Settings, Consent certificates)."
      checked={checked}
      onCheckedChange={onCheckedChange}
    />
  );
}

/** The multi-select dropdown's own settings: searching, order and the
 * box's placeholder. */
export function MultiDropdownSettings({
  question,
  onChange,
}: {
  question: Multi;
  onChange: (next: QuestionV1) => void;
}) {
  const s = question.settings;
  const searchOn = s.search ?? s.options.length > 8;
  const order: "entered" | "az" | "random" = s.randomizeOptions
    ? "random"
    : s.sort === "az"
      ? "az"
      : "entered";
  return (
    <>
      <SwitchRow
        label="Allow searching"
        hint="A search box in the list. On by itself when there are more than 8 choices."
        checked={searchOn}
        onCheckedChange={(search) =>
          onChange({ ...question, settings: { ...s, search } })
        }
      />
      <Segmented<"entered" | "az" | "random">
        label="Sort"
        value={order}
        options={[
          { value: "entered", label: "As entered" },
          { value: "az", label: "A to Z" },
          { value: "random", label: "Random" },
        ]}
        onChange={(v) =>
          onChange({
            ...question,
            settings: {
              ...s,
              sort: v === "az" ? "az" : undefined,
              randomizeOptions: v === "random" ? true : undefined,
            },
          })
        }
      />
      <PanelField label="Placeholder">
        <Input
          className={PANEL_INPUT}
          aria-label="Placeholder"
          value={s.placeholder ?? ""}
          placeholder="Search or pick"
          maxLength={200}
          onChange={(e) =>
            onChange({
              ...question,
              settings: { ...s, placeholder: e.target.value || undefined },
            })
          }
        />
      </PanelField>
      <PanelNote>
        Up to 1,000 choices. Paste a list, one per line, to add many at once.
      </PanelNote>
    </>
  );
}
