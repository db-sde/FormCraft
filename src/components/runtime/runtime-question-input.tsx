"use client";

import { DependentDropdown } from "./dependent-dropdown";
import { SliderInput } from "./slider-input";
import { suggestedAnswer } from "@/domains/forms/defaults";
import { mayAutoFocus } from "./autofocus";
import { EmailVerifyInput } from "./email-verify-input";
import { EmailLeadInput, PhoneLeadInput } from "./lead-inputs";
import { MediaInput } from "./media-input";
import { ConsentInput, DateRangeInput } from "./range-consent-inputs";
import { RepeatGroupInput } from "./repeat-group-input";
import { useRuntimeStrings } from "./runtime-strings";
import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, ImageOff, Search, Star } from "lucide-react";
import { AddressInput, MatrixInput, RankingInput } from "./structured-inputs";
import { DateTimeInput, TimeInput } from "./time-inputs";
import { ProductsInput, SignatureInput } from "./signature-products-inputs";
import { BookingInput } from "./booking-input";
import { FileUploadInput } from "./file-upload-input";
import { DateInput } from "./date-input";
import { Checkbox as CheckboxPrimitive, RadioGroup as RadioPrimitive } from "radix-ui";
import type { QuestionV1 } from "@/domains/forms/schema/v1";
import { DEFAULT_LONG_TEXT_MAX, OTHER_PREFIX } from "@/domains/logic";
import { cn } from "cn";
import {
  CONTACT_FIELD_LABELS,
  type ContactField,
} from "@/domains/forms/schema/question-types";
import { CheckboxInput, SwitchInput } from "./toggle-inputs";
import { MultiDropdownInput } from "./multi-dropdown-input";
import { AllPlacesTaken, useOptionStates } from "./option-limits";
import type { OptionState } from "@/domains/forms/option-limits";

/** "3 left" or "Full" on the right of a choice (P2 spec 12). */
function PlacesTag({ state }: { state: OptionState }) {
  if (state.full) {
    return (
      <span className="shrink-0 text-[13px] font-semibold text-(--st-muted)">
        {state.leftLabel ?? "Full"}
      </span>
    );
  }
  if (!state.leftLabel) return null;
  return (
    <span className="shrink-0 text-[13px] font-semibold text-(--st-primary-ink)">
      {state.leftLabel}
    </span>
  );
}

/** Greyed out while full (P2 spec 12). */
const FULL_TILE =
  "data-[disabled]:cursor-not-allowed data-[disabled]:bg-(--st-hover) data-[disabled]:text-(--st-muted) data-[disabled]:hover:bg-(--st-hover)";

/** "For 3 places" when "How many people?" counts more than one. */
function PlacesNeeded({ needed }: { needed: number }) {
  if (needed <= 1) return null;
  return (
    <p data-testid="places-needed" className="text-[13.5px] text-(--st-muted)">
      For {needed} places
    </p>
  );
}

/** Radio item value for the "Other" choice only — never stored. */
const OTHER_OPTION_ID = "__other__";
const KEYS = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** Underline field (Part 6): no box, a 2px line that turns primary on focus. */
const UNDERLINE =
  "fc-input w-full min-w-0 rounded-none border-0 border-b-2 border-(--st-line) bg-transparent py-2 text-(length:--st-input) text-(--st-text) outline-none placeholder:text-(--st-muted) focus:border-(--st-primary) focus-visible:shadow-none aria-invalid:border-[#b42318]";

/**
 * A choice tile (question types §3): idle, hover (mouse only: Tailwind's
 * hover needs a hover-capable pointer, so a tap never leaves a "second
 * pick" behind), keyboard focus (an outline), and picked: a 2px border in
 * the theme's primary colour and its 16% tint, the same size as the rest
 * so the column stays lined up (phone fixes P2-4). No two states look
 * alike.
 */
const TILE =
  "fc-choice group/tile relative flex w-full cursor-pointer flex-col gap-2 rounded-(--st-tile-br) border border-(--st-line) bg-(--st-field) p-(--st-tile-pad) text-left text-(length:--st-tile) text-(--st-text) transition-[background-color,box-shadow,translate] not-data-[state=checked]:hover:bg-(--st-hover) focus-visible:shadow-none focus-visible:outline-[3px] focus-visible:outline-offset-[3px] focus-visible:outline-(--st-text) data-[state=checked]:border-(--st-primary) data-[state=checked]:bg-(--st-sel) data-[state=checked]:font-semibold data-[state=checked]:shadow-[inset_0_0_0_1px_var(--st-primary)] data-[state=checked]:focus-visible:shadow-[inset_0_0_0_1px_var(--st-primary)] data-[beat=true]:[animation:fc-beat_450ms_cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:data-[beat=true]:animate-none in-data-[mode=phone]:min-h-14 max-md:in-data-[mode=auto]:min-h-14";

/** Letter keys: only where there's a keyboard to press them (none on a
 * phone or in the phone preview). */
const KEY_ON_KEYBOARDS = "pointer-coarse:hidden in-data-[mode=phone]:hidden";

/** The picked option's check, in a badge that reads on any primary. */
function PickedCheck() {
  return (
    <span
      aria-hidden
      className="grid size-[22px] shrink-0 place-items-center rounded-full bg-(--st-primary) text-(--st-on-primary)"
    >
      <Check className="size-3.5" strokeWidth={3} />
    </span>
  );
}

const KEY =
  "grid size-6 shrink-0 place-items-center rounded-(--st-key-br) border border-(--st-line) text-xs font-bold group-data-[state=checked]/tile:border-(--st-primary) group-data-[state=checked]/tile:bg-(--st-primary) group-data-[state=checked]/tile:text-(--st-on-primary)";

/** Picture choice (F-12): image cards in a grid, two across on a phone. */
const PICTURE_GRID =
  "grid max-w-[640px] grid-cols-2 gap-2.5 sm:grid-cols-3 in-data-[mode=phone]:grid-cols-2";
const PICTURE_TILE = "justify-start p-2 pb-2.5";

/** An option's picture, or a plain placeholder when it has none (the
 * label below still names the option). */
function PictureFace({ imageUrl, imageAlt }: { imageUrl?: string; imageAlt?: string }) {
  return imageUrl ? (
    // eslint-disable-next-line @next/next/no-img-element -- creator-uploaded Supabase Storage URL
    <img
      src={imageUrl}
      alt={imageAlt ?? ""}
      loading="lazy"
      className="fc-picture aspect-[4/3] w-full rounded-[calc(var(--st-tile-br)-4px)] object-cover"
    />
  ) : (
    <span
      aria-hidden
      className="fc-picture grid aspect-[4/3] w-full place-items-center rounded-[calc(var(--st-tile-br)-4px)] bg-(--st-hover) text-(--st-muted)"
    >
      <ImageOff className="size-6" />
    </span>
  );
}

/** Pulse a tile for 350ms after it's chosen (Part 1 Motion: "Choice confirm"). */
function useBeat(): [string | null, (id: string) => void] {
  const [beat, setBeat] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);
  return [
    beat,
    (id) => {
      setBeat(id);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setBeat(null), 450);
    },
  ];
}

/** The real, working input for each question type, styled by the stage
 * (Part 6). Used by the public form, the builder's Preview and — with
 * `preview` — the builder canvas, so all three always match. */
export function RuntimeQuestionInput({
  question,
  value: given,
  onChange,
  getResponseId,
  preview = false,
  invalid = false,
  contactField,
  autoFocus,
  idPrefix,
}: {
  /** Focus the field when it appears (default: on, except in previews).
   * Off when several questions share a screen (the classic layout). */
  autoFocus?: boolean;
  /** Prefix for element ids, so two questions on one page never clash
   * (default: the question's id). */
  idPrefix?: string;
  question: QuestionV1;
  value: unknown;
  onChange: (value: unknown) => void;
  /** Only present in the real public runtime, never the builder's
   * Preview dialog — file_upload uses it to get (creating on demand) the
   * response to upload against. Preview just tracks a filename locally,
   * keeping its no-network-calls guarantee. */
  getResponseId?: () => Promise<string>;
  /** Builder canvas: drawn as respondents see it, but not interactive. */
  preview?: boolean;
  invalid?: boolean;
  /** Lead capture asked one detail at a time: only this field is shown
   * (the answer is still the one record holding every detail). */
  contactField?: ContactField;
}) {
  const strings = useRuntimeStrings();
  // Not on phones, and never for a picker (HF-61).
  const focus = (autoFocus ?? !preview) && mayAutoFocus(question);
  const ids = idPrefix ?? `fc-${question.id}`;
  // A suggested default (P1 spec 15) shows as the answer, in the normal
  // text colour, with a "Default" tag, until it's touched. A slider shows
  // its own way (the resting handle).
  const suggestion =
    given === undefined && question.type !== "slider"
      ? suggestedAnswer(question)
      : undefined;
  const value = suggestion !== undefined ? suggestion : given;
  const control =
    suggestion !== undefined ? (
      <div className="flex flex-col gap-1.5">
        {renderControl()}
        <span
          data-testid="default-tag"
          className="w-fit rounded-full border border-(--st-line) px-2 py-0.5 text-xs font-semibold text-(--st-muted)"
        >
          {strings.defaultTag}
        </span>
      </div>
    ) : (
      <>
        {/* Every option full (or hidden because it is): say so, never an
            empty question (bug list HF-89). */}
        <AllPlacesTaken question={question} />
        {renderControl()}
      </>
    );
  if (!preview) return control;
  return (
    <div aria-hidden inert className="pointer-events-none select-none">
      {control}
    </div>
  );

  function renderControl() {
    const text = typeof value === "string" ? value : "";
    switch (question.type) {
      case "welcome_screen":
      case "statement":
      case "page_break":
        return null;

      case "time":
        return (
          <TimeInput
            question={question}
            value={value}
            onChange={onChange}
            idPrefix={ids}
            autoFocus={focus}
            invalid={invalid}
          />
        );

      case "datetime":
        return (
          <DateTimeInput
            question={question}
            value={value}
            onChange={onChange}
            idPrefix={ids}
            autoFocus={focus}
            invalid={invalid}
          />
        );

      case "repeat_group":
        return (
          <RepeatGroupInput
            question={question}
            value={value}
            onChange={onChange}
            idPrefix={ids}
            autoFocus={focus}
            renderField={(field) => (
              <RuntimeQuestionInput
                question={field.question}
                value={field.value}
                onChange={field.onChange}
                idPrefix={field.idPrefix}
                autoFocus={field.autoFocus}
                getResponseId={getResponseId}
              />
            )}
          />
        );

      case "date_range":
        return (
          <DateRangeInput
            question={question}
            value={value}
            onChange={onChange}
            idPrefix={ids}
            autoFocus={focus}
            invalid={invalid}
          />
        );

      case "consent":
        return (
          <ConsentInput
            question={question}
            value={value}
            onChange={onChange}
            idPrefix={ids}
            autoFocus={focus}
            invalid={invalid}
          />
        );

      case "address":
        return (
          <AddressInput
            question={question}
            value={value}
            onChange={onChange}
            idPrefix={ids}
            autoFocus={focus}
          />
        );

      case "matrix":
        return (
          <MatrixInput
            question={question}
            value={value}
            onChange={onChange}
            idPrefix={ids}
          />
        );

      case "ranking":
        return (
          <RankingInput
            question={question}
            value={value}
            onChange={onChange}
            idPrefix={ids}
          />
        );

      case "short_text":
        return (
          <input
            autoFocus={focus}
            // Text runs in its own direction: Arabic right to left in an
            // English form, and the reverse (QA FC4-25).
            dir="auto"
            value={text}
            aria-invalid={invalid || undefined}
            aria-label={question.label}
            onChange={(e) => onChange(e.target.value)}
            placeholder={question.settings.placeholder || strings.typeAnswer}
            maxLength={question.settings.maxLength}
            className={UNDERLINE}
          />
        );

      case "long_text":
        return (
          <textarea
            autoFocus={focus}
            dir="auto"
            rows={2}
            value={text}
            aria-invalid={invalid || undefined}
            aria-label={question.label}
            onChange={(e) => onChange(e.target.value)}
            placeholder={question.settings.placeholder || strings.typeAnswer}
            maxLength={question.settings.maxLength ?? DEFAULT_LONG_TEXT_MAX}
            className={cn(
              UNDERLINE,
              "field-sizing-content min-h-(--st-long-h) resize-none leading-[1.45]",
            )}
          />
        );

      case "email":
        if (question.settings.verify) {
          return (
            <EmailVerifyInput
              question={question}
              value={value}
              onChange={onChange}
              getResponseId={getResponseId}
              autoFocus={focus}
              className={UNDERLINE}
            />
          );
        }
        // Lead checks (P2 spec 5): typo suggestions, checks on leaving the
        // field. Not on the builder's canvas (drawn, not used).
        if (!preview) {
          return (
            <EmailLeadInput
              question={question}
              text={text}
              onChange={onChange}
              autoFocus={focus}
              invalid={invalid}
              placeholder={question.settings.placeholder || "name@example.com"}
              className={UNDERLINE}
            />
          );
        }
        return (
          <input
            autoFocus={focus}
            type="email"
            autoComplete="email"
            value={text}
            aria-invalid={invalid || undefined}
            aria-label={question.label}
            onChange={(e) => onChange(e.target.value)}
            placeholder={question.settings.placeholder || "name@example.com"}
            className={UNDERLINE}
          />
        );

      case "phone":
        // One phone field everywhere (bug list HF-68): a country picker,
        // starting on the question's country or the respondent's own,
        // with lead checks (P2 spec 5) when they're on.
        if (!preview) {
          return (
            <PhoneLeadInput
              question={question}
              text={text}
              onChange={onChange}
              autoFocus={focus}
              invalid={invalid}
              placeholder={question.settings.placeholder || undefined}
              placeholderFor={nationalExample}
              className={UNDERLINE}
              selectClassName="border-b-2 border-(--st-line) py-2 text-(length:--st-input) text-(--st-text) focus-within:border-(--st-primary)"
            />
          );
        }
        return (
          <input
            autoFocus={focus}
            type="tel"
            autoComplete="tel"
            value={text}
            aria-invalid={invalid || undefined}
            aria-label={question.label}
            onChange={(e) => onChange(e.target.value)}
            placeholder={
              question.settings.placeholder ||
              phonePlaceholder(question.settings.defaultCountry)
            }
            className={UNDERLINE}
          />
        );

      case "url":
        return (
          <input
            autoFocus={focus}
            type="url"
            value={text}
            aria-invalid={invalid || undefined}
            aria-label={question.label}
            onChange={(e) => onChange(e.target.value)}
            placeholder={question.settings.placeholder || "https://example.com"}
            className={UNDERLINE}
          />
        );

      case "number": {
        // The limits show from the start, not only after a wrong answer
        // (bug list HF-57).
        const { min, max } = question.settings;
        const limits =
          min !== undefined && max !== undefined
            ? `Between ${min} and ${max}`
            : min !== undefined
              ? `${min} or more`
              : max !== undefined
                ? `Up to ${max}`
                : null;
        return (
          <div className="flex flex-col gap-1.5">
            <input
              autoFocus={focus}
              type="number"
              aria-invalid={invalid || undefined}
              aria-label={question.label}
              aria-describedby={limits ? `${ids}-limits` : undefined}
              inputMode={question.settings.decimals === 0 ? "numeric" : "decimal"}
              step={
                question.settings.decimals === undefined
                  ? "any"
                  : 10 ** -question.settings.decimals
              }
              value={typeof value === "number" ? value : ""}
              min={question.settings.min}
              max={question.settings.max}
              placeholder={question.settings.placeholder || "Type a number"}
              onChange={(e) =>
                onChange(e.target.value === "" ? undefined : Number(e.target.value))
              }
              className={cn(
                UNDERLINE,
                "[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none",
              )}
            />
            {limits && (
              <p id={`${ids}-limits`} className="text-[13.5px] text-(--st-muted)">
                {limits}
              </p>
            )}
          </div>
        );
      }

      case "date":
        return (
          <DateInput
            question={question}
            value={value}
            onChange={onChange}
            invalid={invalid}
            autoFocus={focus}
          />
        );

      case "single_select":
        // Over 300 options from a sheet: a searchable dropdown (P2 spec 11).
        if (question.settings.fromSheet && question.settings.options.length > 300)
          return (
            <Dropdown
              question={question}
              options={question.settings.options}
              value={text}
              onChange={onChange}
              label={question.label}
              autoFocus={focus}
            />
          );
        return (
          <SingleSelect
            question={question}
            value={value}
            onChange={onChange}
            preview={preview}
          />
        );

      case "multi_select":
        // The multi-select dropdown (P1 spec 16); over 300 options from a
        // sheet always (P2 spec 11).
        if (
          question.settings.layout === "dropdown" ||
          (question.settings.fromSheet && question.settings.options.length > 300)
        )
          return (
            <MultiDropdownInput
              question={question}
              value={value}
              onChange={onChange}
              autoFocus={focus}
              invalid={invalid}
            />
          );
        return (
          <MultiSelect
            question={question}
            value={value}
            onChange={onChange}
            preview={preview}
          />
        );

      case "dropdown":
        // Dependent dropdowns (P3 spec 57).
        if (question.settings.dependent)
          return (
            <DependentDropdown
              question={question}
              value={value}
              onChange={onChange}
              label={question.label}
              autoFocus={focus}
              preview={preview}
            />
          );
        return (
          <Dropdown
            question={question}
            options={question.settings.options}
            placeholder={question.settings.placeholder}
            value={text}
            onChange={onChange}
            label={question.label}
            autoFocus={focus}
          />
        );

      case "yes_no":
        // One on/off switch (P1 spec 16).
        if (question.settings.display === "switch")
          return (
            <SwitchInput
              question={question}
              value={value}
              onChange={onChange}
              autoFocus={focus}
              invalid={invalid}
            />
          );
        return <YesNo question={question} value={value} onChange={onChange} />;

      case "checkbox":
        return (
          <CheckboxInput
            question={question}
            value={value}
            onChange={onChange}
            idPrefix={ids}
            autoFocus={focus}
            invalid={invalid}
          />
        );

      case "rating":
        return (
          <Rating scale={question.settings.scale} value={value} onChange={onChange} />
        );

      case "opinion_scale":
        return <OpinionScale question={question} value={value} onChange={onChange} />;

      case "slider":
        return (
          <SliderInput
            question={question}
            value={value}
            onChange={onChange}
            autoFocus={focus}
            invalid={invalid}
            idPrefix={ids}
          />
        );

      case "file_upload":
        return (
          <FileUploadInput
            question={question}
            value={value}
            onChange={onChange}
            getResponseId={getResponseId}
          />
        );

      case "media":
        return (
          <MediaInput
            question={question}
            value={value}
            onChange={onChange}
            getResponseId={getResponseId}
            idPrefix={ids}
          />
        );
      case "signature":
        return (
          <SignatureInput
            question={question}
            value={value}
            onChange={onChange}
            getResponseId={getResponseId}
            idPrefix={ids}
          />
        );

      case "products":
        return (
          <ProductsInput
            question={question}
            value={value}
            onChange={onChange}
            idPrefix={ids}
            preview={preview}
          />
        );

      case "booking":
        return (
          <BookingInput
            question={question}
            value={value}
            onChange={onChange}
            getResponseId={getResponseId}
          />
        );

      case "contact_info":
        return (
          <ContactInfoInput
            fields={contactField ? [contactField] : question.settings.fields}
            requiredFields={question.settings.requiredFields}
            value={value}
            onChange={onChange}
            autoFocus={focus}
            idPrefix={ids}
          />
        );
    }
  }
}

function SingleSelect({
  question,
  value,
  onChange,
  preview = false,
}: {
  question: Extract<QuestionV1, { type: "single_select" }>;
  value: unknown;
  onChange: (value: unknown) => void;
  /** The builder keeps the empty picture boxes, to show where they go. */
  preview?: boolean;
}) {
  const [beat, pulse] = useBeat();
  const { stateOf, needed } = useOptionStates(question);
  const selected = typeof value === "string" ? value : "";
  // "Other" is stored as `other:<text>` from the moment it's picked
  // (never an internal sentinel), so the stored value always means
  // something and the text box stays open while typing.
  const isOther = selected.startsWith(OTHER_PREFIX);
  // Picture cards only when at least one option has a picture: with none
  // set, a grid of empty boxes reads as broken (V-2). The builder still
  // shows them.
  const pictures =
    question.settings.layout === "pictures" &&
    (preview || question.settings.options.some((o) => Boolean(o.imageUrl)));
  const options = [
    ...question.settings.options
      .map((o) => ({
        id: o.id,
        label: o.label,
        imageUrl: o.imageUrl,
        imageAlt: o.imageAlt,
        places: stateOf(o.id),
      }))
      // A full option set to hide stays while it's the answer (so it can
      // be seen and changed).
      .filter((o) => !o.places.hidden || o.id === selected),
    ...(question.settings.allowOther
      ? [
          {
            id: OTHER_OPTION_ID,
            label: question.settings.otherLabel || "Other",
            imageUrl: undefined,
            imageAlt: undefined,
            places: stateOf(OTHER_OPTION_ID),
          },
        ]
      : []),
  ];

  return (
    <>
      <PlacesNeeded needed={needed} />
      <RadioPrimitive.Root
        aria-label={question.label}
        value={isOther ? OTHER_OPTION_ID : selected}
        onValueChange={(next) => {
          pulse(next);
          onChange(next === OTHER_OPTION_ID ? OTHER_PREFIX : next);
        }}
        className={pictures ? PICTURE_GRID : "flex max-w-(--st-tile-max) flex-col gap-2"}
      >
        {options.map((o, i) => {
          const checked = (isOther ? OTHER_OPTION_ID : selected) === o.id;
          return (
            <RadioPrimitive.Item
              key={o.id}
              value={o.id}
              disabled={o.places.full && !checked}
              data-key={KEYS[i]}
              data-beat={beat === o.id || undefined}
              className={cn(TILE, pictures && PICTURE_TILE, FULL_TILE)}
            >
              {pictures && o.id !== OTHER_OPTION_ID && (
                <PictureFace imageUrl={o.imageUrl} imageAlt={o.imageAlt} />
              )}
              <span className="flex items-center gap-3">
                <span aria-hidden className={cn(KEY, KEY_ON_KEYBOARDS)}>
                  {KEYS[i]}
                </span>
                <span className="flex-1">{o.label}</span>
                <PlacesTag state={o.places} />
                {checked && <PickedCheck />}
              </span>
              {o.id === OTHER_OPTION_ID && isOther && (
                <input
                  autoFocus
                  aria-label="Your answer"
                  placeholder={question.settings.otherPlaceholder || "Type your answer"}
                  className="ml-9 border-0 border-b border-(--st-primary) bg-transparent py-1 outline-none focus-visible:shadow-none"
                  value={selected.slice(OTHER_PREFIX.length)}
                  onClick={(e) => e.stopPropagation()}
                  onKeyDown={(e) => {
                    // Typing in the box must not move the radio selection,
                    // and Enter must reach the form (it means "OK, next"):
                    // the radio item around this box cancels Enter.
                    if (e.key !== "Tab") e.stopPropagation();
                  }}
                  onChange={(e) => onChange(`${OTHER_PREFIX}${e.target.value}`)}
                />
              )}
            </RadioPrimitive.Item>
          );
        })}
      </RadioPrimitive.Root>
    </>
  );
}

function MultiSelect({
  question,
  value,
  onChange,
  preview = false,
}: {
  question: Extract<QuestionV1, { type: "multi_select" }>;
  value: unknown;
  onChange: (value: unknown) => void;
  /** The builder keeps the empty picture boxes, to show where they go. */
  preview?: boolean;
}) {
  const strings = useRuntimeStrings();
  const [beat, pulse] = useBeat();
  const { stateOf, needed } = useOptionStates(question);
  const selected = Array.isArray(value) ? (value as string[]) : [];
  const otherEntry = selected.find((v) => v.startsWith(OTHER_PREFIX));
  // "Choose up to 2": once two are ticked the rest can't be (bug list
  // HF-51); unticking one frees a place. The server checks it too.
  const { maxSelections: max } = question.settings;
  const atMax = max !== undefined && selected.length >= max;
  const [limitHit, setLimitHit] = useState(false);
  function toggle(id: string) {
    if (!selected.includes(id) && atMax) {
      setLimitHit(true);
      return;
    }
    setLimitHit(false);
    pulse(id);
    onChange(
      selected.includes(id) ? selected.filter((v) => v !== id) : [...selected, id],
    );
  }
  function toggleOther() {
    if (otherEntry === undefined && atMax) {
      setLimitHit(true);
      return;
    }
    setLimitHit(false);
    pulse(OTHER_OPTION_ID);
    onChange(
      otherEntry === undefined
        ? [...selected, OTHER_PREFIX]
        : selected.filter((v) => v !== otherEntry),
    );
  }
  const { minSelections, maxSelections } = question.settings;
  const hint =
    minSelections && maxSelections
      ? `Choose ${minSelections === maxSelections ? minSelections : `${minSelections}–${maxSelections}`}`
      : minSelections
        ? `Choose at least ${minSelections}`
        : maxSelections
          ? `Choose up to ${maxSelections}`
          : strings.chooseMany;
  // Picture cards only when at least one option has a picture: with none
  // set, a grid of empty boxes reads as broken (V-2). The builder still
  // shows them.
  const pictures =
    question.settings.layout === "pictures" &&
    (preview || question.settings.options.some((o) => Boolean(o.imageUrl)));
  const options = [
    ...question.settings.options
      .map((o) => ({
        id: o.id,
        label: o.label,
        imageUrl: o.imageUrl as string | undefined,
        imageAlt: o.imageAlt as string | undefined,
        checked: selected.includes(o.id),
        onToggle: () => toggle(o.id),
        places: stateOf(o.id),
      }))
      .filter((o) => !o.places.hidden || o.checked),
    ...(question.settings.allowOther
      ? [
          {
            id: OTHER_OPTION_ID,
            label: question.settings.otherLabel || "Other",
            imageUrl: undefined,
            imageAlt: undefined,
            checked: otherEntry !== undefined,
            onToggle: toggleOther,
            places: stateOf(OTHER_OPTION_ID),
          },
        ]
      : []),
  ];

  return (
    <div className="flex flex-col gap-(--st-gap)">
      <PlacesNeeded needed={needed} />
      <div
        role="group"
        aria-label={question.label}
        className={pictures ? PICTURE_GRID : "flex max-w-(--st-tile-max) flex-col gap-2"}
      >
        {options.map((o, i) => (
          <CheckboxPrimitive.Root
            key={o.id}
            checked={o.checked}
            // Full: can't be ticked, but a ticked one can be unticked.
            disabled={o.places.full && !o.checked}
            // At the maximum: the unticked ones can't be ticked, but stay
            // focusable so the limit can be read out.
            aria-disabled={(atMax && !o.checked) || undefined}
            onCheckedChange={o.onToggle}
            data-key={KEYS[i]}
            data-beat={beat === o.id || undefined}
            className={cn(
              TILE,
              pictures && PICTURE_TILE,
              FULL_TILE,
              atMax && !o.checked && "cursor-not-allowed opacity-50",
            )}
          >
            {pictures && o.id !== OTHER_OPTION_ID && (
              <PictureFace imageUrl={o.imageUrl} imageAlt={o.imageAlt} />
            )}
            <span className="flex items-center gap-3">
              {/* The square on the left is the checkbox, so several answers
              read differently from one (a check on the right). On a
              keyboard it also shows the letter. */}
              <span aria-hidden className={cn(KEY, "rounded-[5px]")}>
                {o.checked ? (
                  <Check className="size-3.5" strokeWidth={3} />
                ) : (
                  <span className={KEY_ON_KEYBOARDS}>{KEYS[i]}</span>
                )}
              </span>
              <span className="flex-1">{o.label}</span>
              <PlacesTag state={o.places} />
            </span>
            {o.id === OTHER_OPTION_ID && otherEntry !== undefined && (
              <input
                autoFocus
                aria-label="Your answer"
                placeholder={question.settings.otherPlaceholder || "Type your answer"}
                className="ml-9 border-0 border-b border-(--st-primary) bg-transparent py-1 outline-none focus-visible:shadow-none"
                value={otherEntry.slice(OTHER_PREFIX.length)}
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                  // Space types a space; Enter means "OK, next" — the
                  // checkbox around this box would cancel it.
                  if (e.key === " " || e.key === "Enter") e.stopPropagation();
                }}
                onChange={(e) =>
                  onChange(
                    selected.map((v) =>
                      v === otherEntry ? `${OTHER_PREFIX}${e.target.value}` : v,
                    ),
                  )
                }
              />
            )}
          </CheckboxPrimitive.Root>
        ))}
      </div>
      <p className="text-[13.5px] text-(--st-muted)">
        {hint}
        {/* "2 of 3 chosen" once there's a limit (question types §4). */}
        {maxSelections && selected.length > 0 && (
          <span aria-live="polite">
            {" · "}
            <b className="font-semibold text-(--st-text)">
              {selected.length} of {maxSelections} chosen
            </b>
          </span>
        )}
      </p>
      {limitHit && atMax && (
        <p role="status" className="text-[13.5px] font-semibold text-(--st-text)">
          You can pick up to {max}. Untick one to choose another.
        </p>
      )}
    </div>
  );
}

/** A themed dropdown with a type-to-filter box, drawn inline (not in a
 * portal) so it keeps the form's colours. */
function Dropdown({
  question,
  options: allOptions,
  placeholder,
  value,
  onChange,
  label,
  autoFocus,
}: {
  question: QuestionV1;
  options: { id: string; label: string }[];
  placeholder?: string;
  value: string;
  onChange: (value: unknown) => void;
  label: string;
  autoFocus: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const { stateOf } = useOptionStates(question);
  const options = allOptions
    .map((o) => ({ ...o, places: stateOf(o.id) }))
    .filter((o) => !o.places.hidden || o.id === value);
  const chosen = options.find((o) => o.id === value);
  // A long list from a sheet (P2 spec 11): the first 200 matches.
  const matching = options.filter((o) =>
    o.label.toLowerCase().includes(filter.trim().toLowerCase()),
  );
  const visible = matching.slice(0, 200);

  function pick(id: string) {
    // A full option can't be chosen (P2 spec 12).
    if (options.find((o) => o.id === id)?.places.full && id !== value) return;
    onChange(id);
    setOpen(false);
    setFilter("");
    triggerRef.current?.focus();
  }

  return (
    <div className="relative max-w-(--st-tile-max)">
      <button
        ref={triggerRef}
        type="button"
        autoFocus={autoFocus}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={chosen ? `${label}: ${chosen.label}` : label}
        onClick={() => {
          setOpen((o) => !o);
          setActive(
            Math.max(
              0,
              options.findIndex((o) => o.id === value),
            ),
          );
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={cn(
          "flex h-(--st-btn-h) w-full items-center gap-2.5 rounded-(--st-tile-br) border bg-(--st-field) px-3.5 text-left text-(length:--st-tile)",
          open ? "border-(--st-primary)" : "border-(--st-line)",
          chosen ? "text-(--st-text)" : "text-(--st-muted)",
        )}
      >
        <span className="flex-1 truncate">
          {chosen?.label ?? (placeholder?.trim() || "Choose an option")}
        </span>
        <ChevronDown aria-hidden className="size-[18px] text-(--st-text)" />
      </button>
      {open && (
        <div className="mt-1.5 overflow-hidden rounded-(--st-tile-br) border border-(--st-line) bg-(--st-field-solid)">
          <label className="flex items-center gap-2 border-b border-(--st-line) px-3.5 py-2.5 text-sm text-(--st-muted)">
            <Search aria-hidden className="size-[15px]" />
            <input
              autoFocus
              value={filter}
              placeholder="Type to filter"
              aria-label="Type to filter"
              aria-controls={listId}
              aria-activedescendant={
                visible[active] ? `${listId}-${visible[active].id}` : undefined
              }
              onChange={(e) => {
                setFilter(e.target.value);
                setActive(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setActive((i) => Math.min(visible.length - 1, i + 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setActive((i) => Math.max(0, i - 1));
                } else if (e.key === "Enter") {
                  // Choosing, not "next question".
                  e.preventDefault();
                  if (visible[active]) pick(visible[active].id);
                } else if (e.key === "Escape") {
                  e.stopPropagation();
                  setOpen(false);
                  triggerRef.current?.focus();
                }
              }}
              className="min-w-0 flex-1 bg-transparent text-(--st-text) outline-none placeholder:text-(--st-muted) focus-visible:shadow-none"
            />
          </label>
          {matching.length > visible.length && (
            <p className="border-b border-(--st-line) px-3.5 py-2 text-[13px] text-(--st-muted)">
              Showing 200 of {matching.length.toLocaleString("en-US")}. Type to narrow the
              list.
            </p>
          )}
          <ul
            id={listId}
            role="listbox"
            aria-label={label}
            className="max-h-64 overflow-auto"
          >
            {visible.map((o, i) => (
              <li
                key={o.id}
                id={`${listId}-${o.id}`}
                role="option"
                aria-selected={o.id === value}
                aria-disabled={(o.places.full && o.id !== value) || undefined}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(o.id)}
                className={cn(
                  "flex cursor-pointer items-center gap-2 px-3.5 py-2.5 text-[14.5px]",
                  i === active && "bg-(--st-hover)",
                  o.id === value && "font-semibold",
                  o.places.full && "cursor-not-allowed text-(--st-muted)",
                )}
              >
                <span className="flex-1">{o.label}</span>
                <PlacesTag state={o.places} />
              </li>
            ))}
            {visible.length === 0 && (
              <li className="px-3.5 py-2.5 text-[14.5px] text-(--st-muted)">
                No matches
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

function YesNo({
  question,
  value,
  onChange,
}: {
  question: Extract<QuestionV1, { type: "yes_no" }>;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const [beat, pulse] = useBeat();
  const choices = [
    { choice: true, key: "Y", label: question.settings.yesLabel || "Yes" },
    { choice: false, key: "N", label: question.settings.noLabel || "No" },
  ];
  return (
    <div
      role="radiogroup"
      aria-label={question.label}
      className="grid max-w-(--st-yn-max) grid-cols-2 gap-2.5"
    >
      {choices.map(({ choice, key, label }) => {
        const checked = value === choice;
        return (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={checked}
            data-state={checked ? "checked" : "unchecked"}
            data-key={key}
            data-beat={beat === key || undefined}
            onClick={() => {
              pulse(key);
              onChange(choice);
            }}
            className={cn(
              TILE,
              "h-(--st-yn-h) items-center justify-center gap-2.5 text-center font-semibold",
            )}
          >
            <span aria-hidden className={cn(KEY, KEY_ON_KEYBOARDS, "size-[26px]")}>
              {key}
            </span>
            {label}
          </button>
        );
      })}
    </div>
  );
}

/**
 * Arrow keys (and Home/End) move focus between a group's star or scale
 * buttons, and only one of them is a Tab stop (QA FC4-20). They don't
 * choose: choosing moves the form on, so Space or Enter does that.
 */
function moveFocusInGroup(e: React.KeyboardEvent<HTMLElement>) {
  const step: Record<string, number> = {
    ArrowRight: 1,
    ArrowDown: 1,
    ArrowLeft: -1,
    ArrowUp: -1,
  };
  if (!(e.key in step) && e.key !== "Home" && e.key !== "End") return;
  const items = Array.from(
    e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]'),
  );
  if (items.length === 0) return;
  const at = items.indexOf(document.activeElement as HTMLElement);
  // In a right-to-left form, ArrowLeft goes to the next item.
  const rtl = getComputedStyle(e.currentTarget).direction === "rtl";
  const horizontal = e.key === "ArrowLeft" || e.key === "ArrowRight";
  const by = (step[e.key] ?? 0) * (rtl && horizontal ? -1 : 1);
  const next =
    e.key === "Home"
      ? 0
      : e.key === "End"
        ? items.length - 1
        : (Math.max(at, 0) + by + items.length) % items.length;
  e.preventDefault();
  items[next].focus();
}

function Rating({
  scale,
  value,
  onChange,
}: {
  scale: number;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const rating = typeof value === "number" ? value : 0;
  const [hover, setHover] = useState(0);
  const shown = hover || rating;
  const ten = scale >= 10;
  return (
    <div
      role="radiogroup"
      aria-label="Rating"
      onKeyDown={moveFocusInGroup}
      onMouseLeave={() => setHover(0)}
      className={cn("flex flex-nowrap", ten ? "gap-1 sm:gap-2.5" : "gap-2.5")}
    >
      {Array.from({ length: scale }, (_, i) => i + 1).map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={rating === n}
          // One Tab stop: the chosen star, or the first.
          tabIndex={rating === n || (rating === 0 && n === 1) ? 0 : -1}
          aria-label={`${n} star${n === 1 ? "" : "s"}`}
          data-key={n <= 10 ? String(n) : undefined}
          onMouseEnter={() => setHover(n)}
          onClick={() => onChange(n)}
          className="flex flex-col items-center gap-1 rounded-sm data-[waiting=true]:outline-2 data-[waiting=true]:outline-offset-[3px] data-[waiting=true]:outline-(--st-text) data-[waiting=true]:outline-dashed"
        >
          <Star
            className={cn(
              ten ? "size-(--st-star-10)" : "size-(--st-star)",
              n <= shown
                ? "fill-(--st-primary) text-(--st-primary)"
                : "fill-(--st-line) text-(--st-line)",
              hover && n <= hover && n > rating && "opacity-55",
            )}
          />
          <span className="text-[11px] text-(--st-muted)">{n}</span>
        </button>
      ))}
    </div>
  );
}

function OpinionScale({
  question,
  value,
  onChange,
}: {
  question: Extract<QuestionV1, { type: "opinion_scale" }>;
  value: unknown;
  onChange: (value: unknown) => void;
}) {
  const [beat, pulse] = useBeat();
  const chosen = typeof value === "number" ? value : undefined;
  const nums = Array.from(
    { length: Math.max(0, question.settings.max - question.settings.min + 1) },
    (_, i) => question.settings.min + i,
  );
  return (
    <div className="flex flex-col gap-2">
      {/* Above the scale, each with its number, so they still read right
          when a long scale wraps to two rows (phone fixes P2-2). */}
      {(question.settings.leftLabel || question.settings.rightLabel) && (
        <div className="flex justify-between gap-4 text-[13px] text-(--st-muted)">
          <span>
            {question.settings.leftLabel && (
              <>
                <b className="text-(--st-text)">{nums[0]}</b>{" "}
                {question.settings.leftLabel}
              </>
            )}
          </span>
          <span className="text-right">
            {question.settings.rightLabel && (
              <>
                {question.settings.rightLabel}{" "}
                <b className="text-(--st-text)">{nums[nums.length - 1]}</b>
              </>
            )}
          </span>
        </div>
      )}
      <div
        role="radiogroup"
        aria-label={question.label}
        onKeyDown={moveFocusInGroup}
        // One row, always (bug list HF-64): a long scale (0–10) on a phone
        // is 11 equal columns with tight gaps, never 6 and then 5.
        style={{ gridTemplateColumns: `repeat(${nums.length}, minmax(0, 1fr))` }}
        className={cn(
          "flex gap-(--st-cell-gap)",
          nums.length > 7 &&
            "in-data-[mode=phone]:grid in-data-[mode=phone]:gap-[3px] max-[559px]:in-data-[mode=auto]:grid max-[559px]:in-data-[mode=auto]:gap-[3px]",
        )}
      >
        {nums.map((n) => {
          const checked = chosen === n;
          return (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={checked || (chosen === undefined && n === nums[0]) ? 0 : -1}
              data-key={n >= 0 && n <= 10 ? String(n) : undefined}
              data-beat={beat === String(n) || undefined}
              onClick={() => {
                pulse(String(n));
                onChange(n);
              }}
              className={cn(
                "relative grid h-(--st-cell-h) min-w-0 flex-1 place-items-center rounded-(--st-cell-br) border text-(length:--st-cell-font) font-semibold transition-[background-color,box-shadow,translate] focus-visible:shadow-none focus-visible:outline-[3px] focus-visible:outline-offset-[3px] focus-visible:outline-(--st-text) data-[beat=true]:[animation:fc-beat_450ms_cubic-bezier(0.2,0.8,0.2,1)] data-[waiting=true]:bg-(--st-hover) data-[waiting=true]:outline-2 data-[waiting=true]:outline-offset-[3px] data-[waiting=true]:outline-(--st-text) data-[waiting=true]:outline-dashed motion-reduce:data-[beat=true]:animate-none",
                nums.length > 7 &&
                  "in-data-[mode=phone]:h-12 in-data-[mode=phone]:min-w-[28px] in-data-[mode=phone]:text-[14px] max-[559px]:in-data-[mode=auto]:h-12 max-[559px]:in-data-[mode=auto]:min-w-[28px] max-[559px]:in-data-[mode=auto]:text-[14px]",
                checked
                  ? "border-(--st-primary) bg-(--st-primary) text-(--st-on-primary)"
                  : "border-(--st-line) bg-(--st-field) hover:bg-(--st-hover)",
              )}
            >
              {n}
              {checked && (
                <span
                  aria-hidden
                  className="absolute -top-[7px] -right-[7px] grid size-4 place-items-center rounded-full bg-(--st-text) text-(--st-bg)"
                >
                  <Check className="size-2.5" strokeWidth={3.5} />
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** An example number in the question's default country (QA FC15-32).
 * A short list, so the respondent's page needn't carry every country's
 * numbering rules; elsewhere it just asks for the number. None is one the
 * test-number check refuses, such as 98765 43210 (round-three retest). */
export const PHONE_EXAMPLES: Record<string, string> = {
  IN: "+91 98220 12345",
  US: "+1 555 000 0000",
  CA: "+1 555 000 0000",
  GB: "+44 7700 900123",
  AU: "+61 412 345 678",
  NZ: "+64 21 123 4567",
  IE: "+353 85 123 4567",
  DE: "+49 1512 3456789",
  FR: "+33 6 12 34 56 78",
  ES: "+34 612 34 56 78",
  IT: "+39 312 345 6789",
  NL: "+31 6 12345678",
  AE: "+971 50 123 4567",
  SA: "+966 50 123 4567",
  SG: "+65 8123 4567",
  MY: "+60 12 234 5679",
  PK: "+92 300 1234567",
  BD: "+880 1712 345678",
  NG: "+234 802 123 4567",
  ZA: "+27 71 123 4567",
  BR: "+55 11 91234 5678",
  MX: "+52 55 1234 5678",
  JP: "+81 90 2345 1678",
  PH: "+63 917 123 4567",
};

function phonePlaceholder(country: string | undefined): string {
  if (!country) return "Phone number";
  return PHONE_EXAMPLES[country.toUpperCase()] ?? "Phone number";
}

/** An example number for a country without its +code (the picker shows
 * the code), or "Phone number". */
function nationalExample(country: string | undefined): string {
  return phonePlaceholder(country).replace(/^\+\d+\s/, "");
}

const CONTACT_INPUT: Record<
  ContactField,
  { type: string; autoComplete: string; placeholder: string }
> = {
  name: { type: "text", autoComplete: "name", placeholder: "Jane Smith" },
  email: { type: "email", autoComplete: "email", placeholder: "jane@company.com" },
  phone: { type: "tel", autoComplete: "tel", placeholder: "Phone number" },
  company: { type: "text", autoComplete: "organization", placeholder: "Acme Inc." },
};

/** Lead capture: labelled fields (all of them in the builder's preview,
 * one at a time for respondents). Enter moves to the next field when
 * several are showing; on the last one the runtime's own Enter handling
 * continues the form. */
function ContactInfoInput({
  fields,
  requiredFields,
  value,
  onChange,
  autoFocus,
  idPrefix,
}: {
  fields: ContactField[];
  requiredFields: ContactField[];
  value: unknown;
  onChange: (value: unknown) => void;
  autoFocus: boolean;
  idPrefix: string;
}) {
  const record =
    value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, string>)
      : {};

  return (
    <div className="grid gap-4">
      {fields.map((field, index) => {
        const id = `${idPrefix}-${field}`;
        const required = requiredFields.includes(field);
        return (
          <div key={field} className="grid gap-1">
            <label htmlFor={id} className="text-[13px] font-semibold text-(--st-muted)">
              {CONTACT_FIELD_LABELS[field]}
              {required ? (
                <span aria-hidden className="text-(--st-primary-ink)">
                  {" "}
                  *
                </span>
              ) : (
                <span className="font-normal"> (optional)</span>
              )}
            </label>
            {field === "phone" ? (
              <PhoneLeadInput
                id={id}
                question={
                  {
                    id: `${idPrefix}-phone-field`,
                    type: "phone",
                    order: 0,
                    label: CONTACT_FIELD_LABELS.phone,
                    settings: {},
                  } as unknown as Extract<QuestionV1, { type: "phone" }>
                }
                text={record.phone ?? ""}
                onChange={(v) => {
                  const next: Record<string, string> = { ...record };
                  if (typeof v === "string" && v) next.phone = v;
                  else delete next.phone;
                  onChange(next);
                }}
                autoFocus={autoFocus && index === 0}
                placeholderFor={nationalExample}
                className={cn(UNDERLINE, "py-1.5 text-[calc(var(--st-input)*0.82)]")}
                selectClassName="border-b-2 border-(--st-line) py-1.5 text-[calc(var(--st-input)*0.82)] text-(--st-text) focus-within:border-(--st-primary)"
              />
            ) : (
              <input
                id={id}
                autoFocus={autoFocus && index === 0}
                required={required}
                {...CONTACT_INPUT[field]}
                value={record[field] ?? ""}
                onChange={(e) => {
                  const next = { ...record, [field]: e.target.value };
                  if (!e.target.value) delete next[field];
                  onChange(next);
                }}
                onKeyDown={(e) => {
                  if (e.key !== "Enter" || index === fields.length - 1) return;
                  e.preventDefault();
                  e.stopPropagation();
                  document.getElementById(`${idPrefix}-${fields[index + 1]}`)?.focus();
                }}
                className={cn(UNDERLINE, "py-1.5 text-[calc(var(--st-input)*0.82)]")}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
