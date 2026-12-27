"use client";

import { PlanGate, PlanLockNote } from "@/components/shared/plan-gate";
import { PlanBadge } from "@/components/shared/plan-badge";
import { readableTitle } from "@/domains/logic/recall-pattern";
import { mediaOf, type ResolvedMedia } from "@/domains/forms/media";
import { SheetChoicesPanel } from "./sheet-choices-panel";
import { MediaSettings } from "./media-settings";
import { editsOptionsOnCanvas } from "./canvas-options";
import { useState } from "react";
import { DependentSettings } from "./dependent-settings";
import { useBuilderCapabilities } from "./builder-capabilities";
import { AUTO_ADVANCE_TYPES } from "@/domains/forms/auto-advance";
import { isNpsQuestion } from "@/domains/responses/nps";
import { NON_ANSWERABLE_TYPES } from "@/domains/forms/schema/question-types";
import type { ContentBlockV1, QuestionV1 } from "@/domains/forms/schema/v1";
import { OptionsEditor } from "./options-editor";
import { OptionLimitsSettings } from "./option-limits-settings";
import { EmailCheckSettings, PhoneCheckSettings } from "./lead-check-settings";
import { OptionValuesSettings, SummarySettings } from "./calculation-settings";
import type { CalculationV1 } from "@/domains/forms/schema/logic-model";
import { ConsentSettingsPanel, DateRangeSettingsPanel } from "./range-consent-settings";
import { DateSettingsPanel } from "./date-settings";
import { SliderSettingsPanel } from "./slider-settings";
import { RepeatGroupSettingsPanel } from "./repeat-group-settings";
import {
  ADDABLE_QUESTION_TYPES,
  QUESTION_TYPE_META,
  questionTypeLabel,
  TypeTile,
  addKindOf,
} from "./question-meta";
import {
  ChipToggles,
  PANEL_INPUT,
  PanelField,
  PanelNote,
  SectionHead,
  Segmented,
  SwitchRow,
} from "./panel-ui";
import type { QuestionType } from "@/domains/forms/schema/question-types";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "cn";
import {
  CONTACT_FIELDS,
  CONTACT_FIELD_LABELS,
  type ContactField,
} from "@/domains/forms/schema/question-types";
import {
  PROFILE_KEY_PATTERN,
  PROFILE_QUESTION_TYPES,
  profileKeyFromLabel,
} from "@/domains/responses/profile";
import {
  AddressSettingsPanel,
  MatrixSettingsPanel,
  PictureOptionsEditor,
  DefaultAnswerSetting,
  PrefillSetting,
  RankingSettingsPanel,
  TimeSettingsPanel,
} from "./structured-settings";
import { BookingSettingsPanel } from "./booking-settings";
import {
  ProductsSettingsPanel,
  SignatureSettingsPanel,
  MediaSettingsPanel,
} from "./signature-products-settings";
import { DEFAULT_LONG_TEXT_MAX } from "@/domains/logic/validate-answer";
import {
  MAX_CHOICE_OPTIONS,
  MAX_CONTENT_BLOCKS,
  MAX_DROPDOWN_OPTIONS,
} from "@/domains/forms/schema/v1";
import { isSwitch } from "@/domains/forms/toggles";
import {
  CheckboxSettings,
  MultiDropdownSettings,
  SwitchSettings,
} from "./toggle-settings";
import { PipeField, PipesSection } from "./pipe-fields";
import type { RecallChoice } from "./recall-menu";
import { ContentBlocksSettings } from "./content-blocks-settings";

/** Accepted-file chips → the MIME patterns uploads are checked against.
 * Only types the server can verify from the file's bytes are offered. */
const FILE_KINDS = [
  { label: "Images", mime: "image/*" },
  { label: "PDF", mime: "application/pdf" },
] as const;

const num = (v: string) => (v === "" ? undefined : Number(v));

/** Type-specific settings for the selected question (Part 4, right
 * panel). `onChange` receives a fully-formed replacement question (the
 * caller owns persisting it) — kept as one function rather than
 * per-field setters so each branch can update `settings` immutably
 * without a generic/unsafe partial-merge helper fighting the
 * discriminated union. */
export function SettingsPanel({
  question,
  onChange,
  onChangeType,
  workspaceId,
  formId,
  invalid = false,
  earlierChoices = [],
  aiAvailable = false,
  layout = "conversational",
  formAutoAdvance,
  allQuestions = [],
  uploadMaxMb = 100,
  calculations = [],
  onAddCalculation,
  recall = [],
  unavailableEmbeds,
  leadChecksAllowed = true,
  formQuestions,
}: {
  /** The whole form's questions, for dependent dropdowns (P3 spec 57). */
  formQuestions?: QuestionV1[];
  /** The workspace has the Pro lead checks (P2 spec 5). */
  leadChecksAllowed?: boolean;
  /** Linked posts the checks found gone (P1 spec 13), for flags. */
  unavailableEmbeds?: ReadonlySet<string>;
  /** What "@" offers here (P1 spec 14): answers before this question,
   * scores and URL values. */
  recall?: RecallChoice[];
  /** The form's calculations, for a summary screen's lines. */
  calculations?: CalculationV1[];
  /** Adds a calculation and opens it. */
  onAddCalculation?: () => void;
  /** The largest file the workspace's plan takes, in MB (QA FC17-B08). */
  uploadMaxMb?: number;
  /** Every question, for settings that point at others (booking). */
  allQuestions?: { id: string; label: string; type: string }[];
  /** The form's layout (F-01): page breaks only matter in "classic". */
  layout?: "conversational" | "classic";
  /** The form's own auto-advance setting, for "Form default" (F-63). */
  formAutoAdvance?: boolean;
  /** The server has an AI key (AI features are hidden otherwise). */
  aiAvailable?: boolean;
  /** Earlier choice questions this one could take its options from. */
  earlierChoices?: { id: string; number: number; label: string }[];
  /** For uploading a welcome/statement image. */
  workspaceId: string;
  formId: string;
  question: QuestionV1;
  onChange: (next: QuestionV1) => void;
  /** Convert to another type (the builder confirms lossy changes). */
  onChangeType?: (type: QuestionType) => void;
  /** Outline the fields involved in a "Not saved" problem. */
  invalid?: boolean;
}) {
  // A max file size typed past the plan's limit, shown as a note.
  const [cappedFrom, setCappedFrom] = useState<number | null>(null);
  const bad = invalid ? "border-destructive" : "";
  const capabilities = useBuilderCapabilities();
  // "Add it as a content block instead" from the Video box (P1 spec 13).
  const addBlock =
    (question.blocks?.length ?? 0) < MAX_CONTENT_BLOCKS
      ? (block: ContentBlockV1) =>
          onChange({ ...question, blocks: [...(question.blocks ?? []), block] })
      : undefined;

  return (
    <div className="grid grid-cols-2 gap-x-3 gap-y-4">
      {question.type !== "welcome_screen" && onChangeType && (
        <PanelField label="Question type">
          <Select
            value={question.type}
            onValueChange={(value) => onChangeType(value as QuestionType)}
          >
            <SelectTrigger className="h-[38px] w-full" aria-label="Question type">
              {/* The name the panel's title uses: "Picture choice", not
                  its stored type "Multiple choice" (QA FC24-23). */}
              <SelectValue>
                <TypeTile type={addKindOf(question)} size={22} />
                {questionTypeLabel(question)}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {ADDABLE_QUESTION_TYPES.map((type) => (
                <SelectItem key={type} value={type}>
                  <TypeTile type={type} size={22} />
                  {QUESTION_TYPE_META[type].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </PanelField>
      )}

      {question.type !== "welcome_screen" &&
        question.type !== "statement" &&
        question.type !== "page_break" &&
        question.type !== "address" &&
        question.type !== "contact_info" && (
          <SwitchRow
            label="Required"
            hint="Respondents can't skip it"
            checked={question.required}
            onCheckedChange={(required) => onChange({ ...question, required })}
          />
        )}

      {question.type === "email" && (
        <>
          {/* Pro and up (bug list HF-11): badge, reason and Upgrade. One
              that's already on can still be switched off. */}
          <PlanGate
            feature="email_otp"
            allowed={
              capabilities.entitlements?.email_otp !== false || !!question.settings.verify
            }
          >
            <SwitchRow
              label="Confirm with a code"
              badge={
                capabilities.entitlements ? (
                  <PlanBadge plan="Pro" locked={!capabilities.entitlements.email_otp} />
                ) : undefined
              }
              hint="We email a 6-digit code to the address; the form can't be submitted until it's entered."
              checked={!!question.settings.verify}
              disabled={!capabilities.emailCodesAvailable && !question.settings.verify}
              onCheckedChange={(verify) =>
                onChange({
                  ...question,
                  settings: { ...question.settings, verify: verify || undefined },
                })
              }
            />
          </PlanGate>
          {capabilities.entitlements?.email_otp === false &&
            !!question.settings.verify && (
              <PlanLockNote
                feature="email_otp"
                reason="Confirm with a code is on Pro and up: switch it off or upgrade to publish."
              />
            )}
          {!capabilities.emailCodesAvailable && (
            <PanelNote>
              Email isn&apos;t set up on this site yet, so no code is asked for until it
              is.
            </PanelNote>
          )}
        </>
      )}

      {(PROFILE_QUESTION_TYPES as readonly string[]).includes(question.type) && (
        <>
          <SwitchRow
            label="Ask once per person"
            hint="Skip this for someone who already answered it on any of your forms (same browser). Their earlier answer is filled in."
            checked={!!question.profileKey}
            onCheckedChange={(on) =>
              onChange({
                ...question,
                profileKey: on ? profileKeyFromLabel(question.label) : undefined,
              })
            }
          />
          {question.profileKey && (
            <PanelField
              label="Remembered as"
              hint="Questions with the same name share one answer across your forms. Lowercase letters, numbers and _."
            >
              <Input
                className={PANEL_INPUT}
                aria-label="Remembered as"
                value={question.profileKey}
                maxLength={40}
                onChange={(e) => {
                  const key = e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, "");
                  if (PROFILE_KEY_PATTERN.test(key))
                    onChange({ ...question, profileKey: key });
                }}
              />
            </PanelField>
          )}
        </>
      )}

      {!NON_ANSWERABLE_TYPES.has(question.type) && (
        <PipeField
          label="Button text"
          hint="On this question's OK or Submit button. Leave empty for the usual."
          value={question.buttonLabel}
          placeholder="OK"
          maxLength={60}
          recall={recall}
          onChange={(buttonLabel) => onChange({ ...question, buttonLabel })}
        />
      )}
      <PipesSection question={question} recall={recall} onChange={onChange} />

      <DefaultAnswerSetting question={question} onChange={onChange} />
      <PrefillSetting question={question} onChange={onChange} />

      {!NON_ANSWERABLE_TYPES.has(question.type) && question.type !== "consent" && (
        <SwitchRow
          label="Sensitive answer"
          hint="Shown as dots on the review before submitting, for things like ID numbers."
          checked={!!question.sensitive}
          onCheckedChange={(on) => onChange({ ...question, sensitive: on || undefined })}
        />
      )}

      {AUTO_ADVANCE_TYPES.has(question.type) &&
        !isSwitch(question) &&
        layout !== "classic" && (
          <PanelField
            label="After choosing"
            hint="Moving on by itself saves a step. Checkboxes and typed answers always wait for OK."
          >
            <Select
              value={
                question.autoAdvance === undefined
                  ? "form"
                  : question.autoAdvance
                    ? "advance"
                    : "wait"
              }
              onValueChange={(value) =>
                onChange({
                  ...question,
                  autoAdvance: value === "form" ? undefined : value === "advance",
                })
              }
            >
              <SelectTrigger className="h-[38px] w-full" aria-label="After choosing">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="form">
                  Form default ({formAutoAdvance === false ? "wait for OK" : "move on"})
                </SelectItem>
                <SelectItem value="advance">Move on</SelectItem>
                <SelectItem value="wait">Wait for OK</SelectItem>
              </SelectContent>
            </Select>
          </PanelField>
        )}

      {question.type === "page_break" && (
        <PanelNote>
          {layout === "classic"
            ? "Starts a new page. Its title and description head the page; leave the title empty for none."
            : "This form shows one question at a time, so page breaks are ignored. Switch to the classic layout in Design to use pages."}
        </PanelNote>
      )}

      {question.type === "address" && (
        <AddressSettingsPanel question={question} onChange={onChange} />
      )}

      {(question.type === "time" || question.type === "datetime") && (
        <TimeSettingsPanel key={question.id} question={question} onChange={onChange} />
      )}

      {question.type === "ranking" && (
        <RankingSettingsPanel question={question} onChange={onChange} />
      )}

      {question.type === "matrix" && (
        <MatrixSettingsPanel question={question} onChange={onChange} />
      )}

      {question.type === "booking" && (
        <BookingSettingsPanel
          question={question}
          onChange={onChange}
          questions={allQuestions}
        />
      )}

      {question.type === "signature" && (
        <SignatureSettingsPanel question={question} onChange={onChange} />
      )}

      {question.type === "media" && (
        <MediaSettingsPanel question={question} onChange={onChange} />
      )}

      {question.type === "products" && (
        <ProductsSettingsPanel
          key={question.id}
          question={question}
          onChange={onChange}
          workspaceId={workspaceId}
          formId={formId}
        />
      )}

      {(question.type === "welcome_screen" || question.type === "statement") && (
        <>
          <PipeField
            label="Button label"
            value={question.settings.buttonLabel}
            placeholder={question.type === "welcome_screen" ? "Start" : "Continue"}
            maxLength={100}
            recall={recall}
            onChange={(buttonLabel) =>
              onChange({ ...question, settings: { ...question.settings, buttonLabel } })
            }
          />
          <ContentBlocksSettings
            blocks={question.blocks}
            onChange={(blocks) => onChange({ ...question, blocks })}
            workspaceId={workspaceId}
            formId={formId}
            unavailable={unavailableEmbeds}
          />
          <MediaSettings
            media={mediaOf(question)}
            onChange={(media) => onChange(withMedia(question, media))}
            workspaceId={workspaceId}
            formId={formId}
            onAddBlock={addBlock}
          />
        </>
      )}

      {question.type === "statement" && (
        <SummarySettings
          question={question}
          calculations={calculations}
          onChange={onChange}
          onAddCalculation={onAddCalculation}
        />
      )}

      {question.type === "short_text" && (
        <>
          <SectionHead>Answer</SectionHead>
          <PipeField
            label="Placeholder"
            value={question.settings.placeholder}
            placeholder="Type your answer here…"
            maxLength={200}
            recall={recall}
            onChange={(placeholder) =>
              onChange({ ...question, settings: { ...question.settings, placeholder } })
            }
          />
          <PanelField label="Min length" half>
            <Input
              className={cn(PANEL_INPUT, bad)}
              type="number"
              min={0}
              value={question.settings.minLength ?? ""}
              onChange={(e) =>
                onChange({
                  ...question,
                  settings: { ...question.settings, minLength: num(e.target.value) },
                })
              }
            />
          </PanelField>
          <PanelField label="Max length" half>
            <Input
              className={cn(PANEL_INPUT, bad)}
              type="number"
              min={1}
              value={question.settings.maxLength ?? ""}
              onChange={(e) =>
                onChange({
                  ...question,
                  settings: { ...question.settings, maxLength: num(e.target.value) },
                })
              }
            />
          </PanelField>
          <LengthRangeError
            min={question.settings.minLength}
            max={question.settings.maxLength}
          />
        </>
      )}

      {question.type === "long_text" && (
        <>
          <SectionHead>Answer</SectionHead>
          <PipeField
            label="Placeholder"
            value={question.settings.placeholder}
            placeholder="Type your answer here…"
            maxLength={200}
            recall={recall}
            onChange={(placeholder) =>
              onChange({ ...question, settings: { ...question.settings, placeholder } })
            }
          />
          <PanelField label="Min length" hint="Characters. Leave empty for none.">
            <Input
              className={PANEL_INPUT}
              type="number"
              min={0}
              value={question.settings.minLength ?? ""}
              onChange={(e) =>
                onChange({
                  ...question,
                  settings: { ...question.settings, minLength: num(e.target.value) },
                })
              }
            />
          </PanelField>
          <PanelField
            label="Max length"
            hint={`Characters. Leave empty for the default, ${DEFAULT_LONG_TEXT_MAX.toLocaleString("en")}.`}
          >
            <Input
              className={PANEL_INPUT}
              type="number"
              min={1}
              placeholder={DEFAULT_LONG_TEXT_MAX.toLocaleString("en")}
              value={question.settings.maxLength ?? ""}
              onChange={(e) =>
                onChange({
                  ...question,
                  settings: { ...question.settings, maxLength: num(e.target.value) },
                })
              }
            />
          </PanelField>
          <LengthRangeError
            min={question.settings.minLength}
            max={question.settings.maxLength}
          />
          {/* Shown when AI is set up, or to switch off one that's on. */}
          {(aiAvailable || question.settings.aiFollowUp) && (
            <SwitchRow
              label="AI follow-up"
              hint="Ask one optional follow-up about what they wrote. Uses an AI credit each time; their answer is sent to the AI."
              checked={question.settings.aiFollowUp ?? false}
              onCheckedChange={(aiFollowUp) =>
                onChange({
                  ...question,
                  settings: { ...question.settings, aiFollowUp: aiFollowUp || undefined },
                })
              }
            />
          )}
        </>
      )}

      {question.type === "contact_info" && (
        <ContactInfoSettings question={question} onChange={onChange} />
      )}

      {question.type === "email" && (
        <>
          <PipeField
            label="Placeholder"
            value={question.settings.placeholder}
            placeholder="name@example.com"
            maxLength={200}
            recall={recall}
            onChange={(placeholder) =>
              onChange({ ...question, settings: { ...question.settings, placeholder } })
            }
          />
          <PanelNote>
            Answers are checked automatically to make sure they look like an email
            address.
          </PanelNote>
          <EmailCheckSettings
            question={question}
            onChange={onChange}
            allowed={leadChecksAllowed}
          />
        </>
      )}
      {question.type === "url" && (
        <PipeField
          label="Placeholder"
          value={question.settings.placeholder}
          placeholder="https://example.com"
          maxLength={200}
          recall={recall}
          onChange={(placeholder) =>
            onChange({ ...question, settings: { ...question.settings, placeholder } })
          }
        />
      )}
      {question.type === "url" && (
        <PanelNote>
          Answers are checked automatically to make sure they look like a web address.
          “example.com” is fine.
        </PanelNote>
      )}

      {question.type === "phone" && (
        <>
          <SectionHead>Answer</SectionHead>
          <PipeField
            label="Placeholder"
            value={question.settings.placeholder}
            placeholder="Your phone number"
            maxLength={200}
            recall={recall}
            onChange={(placeholder) =>
              onChange({ ...question, settings: { ...question.settings, placeholder } })
            }
          />
          <PanelField
            label="Default country"
            hint="Two-letter code, like US or GB. Empty: each person starts on their own country, and can change it."
          >
            <Input
              className={cn(PANEL_INPUT, "uppercase")}
              placeholder="US"
              maxLength={2}
              value={question.settings.defaultCountry ?? ""}
              onChange={(e) =>
                onChange({
                  ...question,
                  settings: {
                    ...question.settings,
                    defaultCountry: e.target.value.toUpperCase() || undefined,
                  },
                })
              }
            />
          </PanelField>
          <PhoneCheckSettings
            question={question}
            onChange={onChange}
            allowed={leadChecksAllowed}
          />
        </>
      )}

      {question.type === "number" && (
        <>
          <SectionHead>Answer</SectionHead>
          <PipeField
            label="Placeholder"
            value={question.settings.placeholder}
            placeholder="Type a number"
            maxLength={200}
            recall={recall}
            onChange={(placeholder) =>
              onChange({ ...question, settings: { ...question.settings, placeholder } })
            }
          />
          <PanelField label="Min" half>
            <Input
              className={cn(PANEL_INPUT, bad)}
              type="number"
              value={question.settings.min ?? ""}
              onChange={(e) =>
                onChange({
                  ...question,
                  settings: { ...question.settings, min: num(e.target.value) },
                })
              }
            />
          </PanelField>
          <PanelField label="Max" half>
            <Input
              className={cn(PANEL_INPUT, bad)}
              type="number"
              value={question.settings.max ?? ""}
              onChange={(e) =>
                onChange({
                  ...question,
                  settings: { ...question.settings, max: num(e.target.value) },
                })
              }
            />
          </PanelField>
          <PanelField label="Decimal places">
            <Select
              value={
                question.settings.decimals === undefined
                  ? "any"
                  : String(question.settings.decimals)
              }
              onValueChange={(value) =>
                onChange({
                  ...question,
                  settings: {
                    ...question.settings,
                    decimals: value === "any" ? undefined : Number(value),
                  },
                })
              }
            >
              <SelectTrigger className="h-[38px] w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="any">Any</SelectItem>
                <SelectItem value="0">Whole numbers only</SelectItem>
                <SelectItem value="1">Up to 1</SelectItem>
                <SelectItem value="2">Up to 2</SelectItem>
                <SelectItem value="3">Up to 3</SelectItem>
              </SelectContent>
            </Select>
          </PanelField>
        </>
      )}

      {question.type === "dropdown" && formQuestions && !question.settings.fromSheet && (
        <DependentSettings
          question={question}
          questions={formQuestions}
          onChange={onChange}
        />
      )}

      {(question.type === "single_select" ||
        question.type === "multi_select" ||
        (question.type === "dropdown" && !question.settings.dependent)) && (
        <>
          <SectionHead>Choices</SectionHead>
          {/* Typed, or from a Google Sheet / Airtable (P2 spec 11). */}
          {!question.settings.optionsFrom && (
            <SheetChoicesPanel formId={formId} question={question} onChange={onChange} />
          )}
          {earlierChoices.length > 0 && !question.settings.fromSheet && (
            <PanelField
              label="Options come from"
              hint={
                question.settings.optionsFrom
                  ? "People see only what applies to them; if nothing does, the question is skipped."
                  : undefined
              }
            >
              <Select
                value={
                  question.settings.optionsFrom
                    ? `${question.settings.optionsFrom.include}:${question.settings.optionsFrom.questionId}`
                    : "own"
                }
                onValueChange={(value) => {
                  const settings = { ...question.settings };
                  if (value === "own") {
                    delete settings.optionsFrom;
                  } else {
                    const [include, questionId] = value.split(/:(.+)/) as [
                      "selected" | "not_selected",
                      string,
                    ];
                    settings.optionsFrom = { questionId, include };
                  }
                  onChange({ ...question, settings } as QuestionV1);
                }}
              >
                <SelectTrigger className="h-[38px] w-full" aria-label="Options come from">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="own">This question&apos;s own list</SelectItem>
                  {earlierChoices.flatMap((c) => [
                    <SelectItem key={`s-${c.id}`} value={`selected:${c.id}`}>
                      What they picked in {c.number} · {c.label.slice(0, 24)}
                    </SelectItem>,
                    <SelectItem key={`n-${c.id}`} value={`not_selected:${c.id}`}>
                      What they didn&apos;t pick in {c.number} · {c.label.slice(0, 24)}
                    </SelectItem>,
                  ])}
                </SelectContent>
              </Select>
            </PanelField>
          )}
          {question.settings.fromSheet ? null : question.settings.optionsFrom ? (
            <p className="text-muted-foreground col-span-full text-[12.5px]">
              Options are kept in step with question{" "}
              {earlierChoices.find(
                (c) => c.id === question.settings.optionsFrom?.questionId,
              )?.number ?? "?"}
              : edit them there.
            </p>
          ) : (
            <PanelField label="Options">
              <OptionsEditor
                options={question.settings.options}
                recall={recall}
                maxCount={
                  question.type === "multi_select" &&
                  question.settings.layout === "dropdown"
                    ? MAX_DROPDOWN_OPTIONS
                    : question.type === "dropdown"
                      ? 200
                      : MAX_CHOICE_OPTIONS
                }
                onChange={(options) =>
                  onChange({
                    ...question,
                    settings: { ...question.settings, options },
                  } as QuestionV1)
                }
              />
              {editsOptionsOnCanvas(question) && (
                <p className="text-muted-foreground text-[12px]">
                  Also editable right on the question. Both places stay in sync.
                </p>
              )}
            </PanelField>
          )}
          {question.type === "multi_select" && question.settings.layout === "dropdown" ? (
            <MultiDropdownSettings question={question} onChange={onChange} />
          ) : (
            <SwitchRow
              label="Shuffle options"
              hint="Each respondent sees them in a different order"
              checked={!!question.settings.randomizeOptions}
              onCheckedChange={(randomizeOptions) =>
                onChange({
                  ...question,
                  settings: { ...question.settings, randomizeOptions },
                } as QuestionV1)
              }
            />
          )}
          {question.type === "multi_select" &&
            question.settings.layout !== "pictures" && (
              <SwitchRow
                label="Show as a dropdown"
                hint={
                  question.settings.layout === "dropdown" &&
                  question.settings.options.length > MAX_CHOICE_OPTIONS
                    ? `A list shows up to ${MAX_CHOICE_OPTIONS} options; remove some to turn this off.`
                    : "A compact box with a searchable list, for long lists"
                }
                checked={question.settings.layout === "dropdown"}
                disabled={
                  question.settings.layout === "dropdown" &&
                  question.settings.options.length > MAX_CHOICE_OPTIONS
                }
                onCheckedChange={(on) =>
                  onChange({
                    ...question,
                    settings: {
                      ...question.settings,
                      layout: on ? "dropdown" : undefined,
                    },
                  })
                }
              />
            )}
          {question.type !== "dropdown" &&
            !(
              question.type === "multi_select" && question.settings.layout === "dropdown"
            ) && (
              <SwitchRow
                label="Show as pictures"
                hint="Picture choice: each option is a card with an image"
                checked={question.settings.layout === "pictures"}
                onCheckedChange={(on) =>
                  onChange({
                    ...question,
                    settings: {
                      ...question.settings,
                      layout: on ? "pictures" : undefined,
                    },
                  } as QuestionV1)
                }
              />
            )}
          {question.type !== "dropdown" &&
            question.settings.layout === "pictures" &&
            !question.settings.optionsFrom && (
              <PictureOptionsEditor
                question={question}
                onChange={onChange}
                workspaceId={workspaceId}
                formId={formId}
              />
            )}
          {question.type !== "dropdown" && (
            <SwitchRow
              label="Allow “Other”"
              hint={
                question.type === "single_select"
                  ? "Adds a tile that opens a text field"
                  : undefined
              }
              checked={question.settings.allowOther}
              onCheckedChange={(allowOther) =>
                onChange({
                  ...question,
                  settings: { ...question.settings, allowOther },
                } as QuestionV1)
              }
            />
          )}
          {question.type !== "dropdown" && question.settings.allowOther && (
            <>
              <PipeField
                label="“Other” text"
                value={question.settings.otherLabel}
                placeholder="Other"
                maxLength={100}
                recall={recall}
                onChange={(otherLabel) =>
                  onChange({
                    ...question,
                    settings: { ...question.settings, otherLabel },
                  } as QuestionV1)
                }
              />
              <PipeField
                label="“Other” box placeholder"
                value={question.settings.otherPlaceholder}
                placeholder="Type your answer"
                maxLength={200}
                recall={recall}
                onChange={(otherPlaceholder) =>
                  onChange({
                    ...question,
                    settings: { ...question.settings, otherPlaceholder },
                  } as QuestionV1)
                }
              />
            </>
          )}
          {!question.settings.optionsFrom && (
            <OptionValuesSettings question={question} onChange={onChange} />
          )}
          {/* Seats, slots or stock per option (P2 spec 12). */}
          {!question.settings.optionsFrom && (
            <OptionLimitsSettings
              question={question}
              onChange={onChange}
              numberQuestions={allQuestions
                .filter((q) => q.type === "number" && q.id !== question.id)
                .map((q) => ({ id: q.id, label: readableTitle(q.label, allQuestions) }))}
            />
          )}
          {question.type === "multi_select" && (
            <>
              <PanelField label="Min selections" half>
                <Input
                  className={cn(PANEL_INPUT, bad)}
                  type="number"
                  min={0}
                  value={question.settings.minSelections ?? ""}
                  onChange={(e) =>
                    onChange({
                      ...question,
                      settings: {
                        ...question.settings,
                        minSelections: num(e.target.value),
                      },
                    })
                  }
                />
              </PanelField>
              <PanelField label="Max selections" half>
                <Input
                  className={cn(PANEL_INPUT, bad)}
                  type="number"
                  min={1}
                  value={question.settings.maxSelections ?? ""}
                  onChange={(e) =>
                    onChange({
                      ...question,
                      settings: {
                        ...question.settings,
                        maxSelections: num(e.target.value),
                      },
                    })
                  }
                />
              </PanelField>
            </>
          )}
          {question.type === "dropdown" && (
            <>
              <PipeField
                label="Placeholder"
                value={question.settings.placeholder}
                placeholder="Choose an option"
                maxLength={200}
                recall={recall}
                onChange={(placeholder) =>
                  onChange({
                    ...question,
                    settings: { ...question.settings, placeholder },
                  })
                }
              />
              {!question.settings.fromSheet && (
                <PanelNote>
                  Tip: paste a list with one option per line to add many at once.
                </PanelNote>
              )}
            </>
          )}
        </>
      )}

      {question.type === "yes_no" && (
        <SwitchSettings
          question={question}
          title={readableTitle(question.label, allQuestions, "")}
          onChange={onChange}
        />
      )}

      {question.type === "checkbox" && (
        <CheckboxSettings question={question} onChange={onChange} />
      )}

      {question.type === "yes_no" && question.settings.display !== "switch" && (
        <>
          <SectionHead>Labels</SectionHead>
          <PanelField label="Yes label" half>
            <Input
              className={PANEL_INPUT}
              value={question.settings.yesLabel ?? ""}
              placeholder="Yes"
              onChange={(e) =>
                onChange({
                  ...question,
                  settings: { ...question.settings, yesLabel: e.target.value },
                })
              }
            />
          </PanelField>
          <PanelField label="No label" half>
            <Input
              className={PANEL_INPUT}
              value={question.settings.noLabel ?? ""}
              placeholder="No"
              onChange={(e) =>
                onChange({
                  ...question,
                  settings: { ...question.settings, noLabel: e.target.value },
                })
              }
            />
          </PanelField>
        </>
      )}

      {question.type === "date" && (
        <DateSettingsPanel question={question} onChange={onChange} />
      )}

      {question.type === "date_range" && (
        <DateRangeSettingsPanel question={question} onChange={onChange} />
      )}

      {question.type === "repeat_group" && (
        <RepeatGroupSettingsPanel question={question} onChange={onChange} />
      )}

      {question.type === "consent" && (
        <ConsentSettingsPanel question={question} onChange={onChange} />
      )}

      {question.type === "rating" && (
        <>
          <SectionHead>Scale</SectionHead>
          <Segmented
            label="Scale"
            value={String(question.settings.scale) as "5" | "10"}
            options={[
              { value: "5", label: "5" },
              { value: "10", label: "10" },
            ]}
            onChange={(value) =>
              onChange({
                ...question,
                settings: { ...question.settings, scale: Number(value) as 5 | 10 },
              })
            }
          />
        </>
      )}

      {question.type === "opinion_scale" && (
        <>
          <SectionHead>Scale</SectionHead>
          {question.settings.min === 0 && question.settings.max === 10 && (
            <SwitchRow
              label="Report as NPS"
              hint="Summary shows a Net Promoter Score: 9–10 promoters, 0–6 detractors. On by default when the question asks how likely they are to recommend."
              checked={isNpsQuestion(question)}
              onCheckedChange={(nps) =>
                onChange({ ...question, settings: { ...question.settings, nps } })
              }
            />
          )}
          {question.settings.nps === true && isNpsQuestion(question) ? (
            // NPS is 0–10 by definition; turn reporting off to change it.
            <PanelNote>
              Net Promoter Score runs 0–10. Turn off Report as NPS to change the range.
            </PanelNote>
          ) : (
            <>
              <PanelField label="Min" half>
                <Input
                  className={cn(PANEL_INPUT, bad)}
                  type="number"
                  value={question.settings.min}
                  onChange={(e) =>
                    onChange({
                      ...question,
                      settings: { ...question.settings, min: Number(e.target.value) },
                    })
                  }
                />
              </PanelField>
              <PanelField label="Max" half>
                <Input
                  className={cn(PANEL_INPUT, bad)}
                  type="number"
                  value={question.settings.max}
                  onChange={(e) =>
                    onChange({
                      ...question,
                      settings: { ...question.settings, max: Number(e.target.value) },
                    })
                  }
                />
              </PanelField>
            </>
          )}
          <PanelField label="Left label" half>
            <Input
              className={PANEL_INPUT}
              value={question.settings.leftLabel ?? ""}
              placeholder="Not likely"
              onChange={(e) =>
                onChange({
                  ...question,
                  settings: { ...question.settings, leftLabel: e.target.value },
                })
              }
            />
          </PanelField>
          <PanelField label="Right label" half>
            <Input
              className={PANEL_INPUT}
              value={question.settings.rightLabel ?? ""}
              placeholder="Very likely"
              onChange={(e) =>
                onChange({
                  ...question,
                  settings: { ...question.settings, rightLabel: e.target.value },
                })
              }
            />
          </PanelField>
        </>
      )}

      {question.type === "slider" && (
        <SliderSettingsPanel question={question} onChange={onChange} />
      )}

      {question.type === "file_upload" && (
        <>
          <SectionHead>Files</SectionHead>
          <ChipToggles
            label="Accepted file types"
            options={FILE_KINDS.map((kind) => {
              const accepted = question.settings.acceptedMimeTypes;
              const on = accepted.includes(kind.mime);
              return {
                label: kind.label,
                on,
                onToggle: () => {
                  const next = on
                    ? accepted.filter((m) => m !== kind.mime)
                    : [...accepted, kind.mime];
                  // At least one type stays on — the schema needs one.
                  if (next.length === 0) return;
                  onChange({
                    ...question,
                    settings: { ...question.settings, acceptedMimeTypes: next },
                  });
                },
              };
            })}
          />
          <PanelField label="Max size" hint={`In MB, up to ${uploadMaxMb} on your plan.`}>
            <Input
              className={cn(PANEL_INPUT, bad)}
              type="number"
              min={1}
              max={uploadMaxMb}
              value={question.settings.maxSizeMb}
              onChange={(e) => {
                const typed = Number(e.target.value);
                // Never past the plan's limit, so the preview can't promise
                // more than an upload can be (QA FC17-B08, run 18); and it
                // says so when it caps (run 19).
                setCappedFrom(typed > uploadMaxMb ? typed : null);
                onChange({
                  ...question,
                  settings: {
                    ...question.settings,
                    maxSizeMb: Math.min(typed, uploadMaxMb),
                  },
                });
              }}
            />
            {cappedFrom !== null && (
              <p role="status" className="text-muted-foreground text-xs">
                {cappedFrom.toLocaleString("en-US")} MB is over your plan&apos;s limit, so
                it&apos;s set to {uploadMaxMb} MB.
              </p>
            )}
          </PanelField>
          {question.settings.acceptedMimeTypes.some((m) => m.startsWith("image/")) && (
            <SwitchRow
              label="Shrink large photos"
              hint="Phone photos over the size limit are made smaller before they upload, instead of being refused"
              checked={question.settings.shrinkLargePhotos !== false}
              onCheckedChange={(shrinkLargePhotos) =>
                onChange({
                  ...question,
                  settings: { ...question.settings, shrinkLargePhotos },
                })
              }
            />
          )}
        </>
      )}
      {question.type !== "welcome_screen" &&
        question.type !== "statement" &&
        question.type !== "page_break" && (
          <>
            {/* Text, pictures and media under the title (P1 spec 13). */}
            <ContentBlocksSettings
              blocks={question.blocks}
              onChange={(blocks) => onChange({ ...question, blocks })}
              workspaceId={workspaceId}
              formId={formId}
              unavailable={unavailableEmbeds}
            />
            {/* A picture, GIF or video (QA FC15-34, P1 spec 2). */}
            <MediaSettings
              media={mediaOf(question)}
              onChange={(media) => onChange(withMedia(question, media))}
              workspaceId={workspaceId}
              formId={formId}
              onAddBlock={addBlock}
            />
          </>
        )}
    </div>
  );
}

type ContactQuestion = Extract<QuestionV1, { type: "contact_info" }>;

/** Which contact fields to ask for, and which are required. At least
 * one field stays on; turning a field off also drops its "required". */
function ContactInfoSettings({
  question,
  onChange,
}: {
  question: ContactQuestion;
  onChange: (next: QuestionV1) => void;
}) {
  const { fields, requiredFields } = question.settings;
  // Unfinished answers are kept from Starter up (HF-10): on Free the
  // lead is only kept when the form is submitted.
  const keepsUnfinished =
    useBuilderCapabilities().entitlements?.partial_responses !== false;

  function update(nextFields: ContactField[], nextRequired: ContactField[]) {
    // Keep the canonical field order regardless of click order.
    const ordered = CONTACT_FIELDS.filter((f) => nextFields.includes(f));
    const required = ordered.filter((f) => nextRequired.includes(f));
    onChange({
      ...question,
      required: required.length > 0,
      settings: { fields: ordered, requiredFields: required },
    });
  }

  return (
    <>
      <SectionHead>Lead details</SectionHead>
      <div className="col-span-full flex flex-col gap-2">
        <p className="text-muted-foreground text-[12.5px]">
          Each detail is asked on its own screen, in this order.
          {keepsUnfinished
            ? " They're saved as the respondent moves on, so you keep the lead even if they don't finish the form."
            : " They're saved when the form is submitted."}
        </p>
        <div className="divide-border border-border bg-card divide-y overflow-hidden rounded-sm border">
          {CONTACT_FIELDS.map((field) => {
            const shown = fields.includes(field);
            const isOnlyField = shown && fields.length === 1;
            return (
              <div
                key={field}
                className="flex items-center justify-between gap-3 px-3 py-2"
              >
                <label className="flex items-center gap-2 text-sm font-medium">
                  <Checkbox
                    checked={shown}
                    disabled={isOnlyField}
                    onCheckedChange={(checked) =>
                      update(
                        checked ? [...fields, field] : fields.filter((f) => f !== field),
                        requiredFields.filter((f) => f !== field || checked),
                      )
                    }
                  />
                  {CONTACT_FIELD_LABELS[field]}
                </label>
                <label
                  // Dimmed because its switch is off-limits until the field is
                  // shown; aria-disabled tells tools that's deliberate.
                  aria-disabled={!shown}
                  className={cn(
                    "text-muted-foreground flex items-center gap-2 text-xs",
                    !shown && "opacity-40",
                  )}
                >
                  Required
                  <Switch
                    size="sm"
                    // Four of these sit side by side: each says which field.
                    aria-label={`${CONTACT_FIELD_LABELS[field]} required`}
                    disabled={!shown}
                    checked={requiredFields.includes(field)}
                    onCheckedChange={(checked) =>
                      update(
                        fields,
                        checked
                          ? [...requiredFields, field]
                          : requiredFields.filter((f) => f !== field),
                      )
                    }
                  />
                </label>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}

/** Said as soon as a minimum length passes the maximum (QA FC17-07). */
function LengthRangeError({ min, max }: { min?: number; max?: number }) {
  if (min === undefined || max === undefined || min <= max) return null;
  return (
    <p role="alert" className="text-destructive col-span-full text-[12.5px]">
      The minimum ({min}) is more than the maximum ({max}), so no answer could fit. Lower
      the minimum or raise the maximum.
    </p>
  );
}

/** A question with this media, and without the picture it had before
 * media existed (P1 spec 2). */
function withMedia(question: QuestionV1, media: ResolvedMedia | undefined): QuestionV1 {
  const next = { ...question, media, image: undefined } as QuestionV1;
  if (next.type === "welcome_screen" || next.type === "statement") {
    next.settings = { ...next.settings, imageUrl: undefined, imageAlt: undefined };
  }
  return next;
}
