import {
  isOnStep,
  SLIDER_LABEL_MAX,
  SLIDER_PREFIX_MAX,
  SLIDER_SUFFIX_MAX,
  sliderProblem,
} from "../slider";
import { canHold, VIDEO_ID_PATTERNS, VIMEO_HASH_PATTERN } from "../media";
import { EMBED_PROVIDERS, EMBED_UNSUPPORTED, validEmbedId } from "../embeds";
import { ENDING_ICONS } from "../celebration";
import { z } from "zod";
import {
  BLOCK_MAX_HEIGHT,
  BLOCK_MIN_HEIGHT,
  HTML_BLOCK_MAX_BYTES,
  MAX_ANSWERS_IN,
  byteLength,
} from "@/domains/custom-code/rules";
import {
  ADDRESS_FIELDS,
  CONTACT_FIELDS,
  LOGIC_OPERATORS,
  OPTION_BEARING_QUESTION_TYPES,
} from "./question-types";
import { customCssErrors, MAX_CUSTOM_CSS_LENGTH } from "@/domains/themes/custom-css";
import { optionalSafeText, safeText, stableId } from "./primitives";
import {
  CalculationV1,
  Condition,
  HiddenFieldV1,
  MAX_CALCULATIONS,
  OptionScoreV1,
  QuestionValidationV1,
  RuleV1,
  VariableV1,
  QuestionPoolV1,
} from "./logic-model";

/**
 * Canonical Phase 1 form schema, version 1. This is the single typed
 * contract for what a form *is* — see docs/form-schema.md for the
 * rationale (JSONB storage, strongly typed contract, stable ids).
 *
 * Stable-id fields (question.id, option.id, ending.id, logic.id) are
 * generated client-side with nanoid and must never be reused or derived
 * from array position.
 */

// Creator-supplied links rendered to respondents (ending redirect, logo,
// background image). z.url() alone accepts any scheme — including
// javascript: and data: — so restrict to plain web URLs.
const webUrl = z
  .string()
  .max(2000)
  .url()
  .refine((v) => /^https?:\/\//i.test(v), "must start with http:// or https://");

export const OptionV1 = z.object({
  id: stableId,
  label: safeText(500),
  /** Points this option adds to variables when chosen (scoring, quizzes). */
  scores: z.array(OptionScoreV1).max(10).optional(),
  /** Knowledge quizzes: marks the right answer(s). */
  correct: z.boolean().optional(),
  /** A price, points or a weight for calculations (Formflow features),
   * read only when the question's `optionValues` is on. Up to 2 decimals. */
  value: z
    .number()
    .finite()
    .min(-1_000_000_000)
    .max(1_000_000_000)
    .refine((v) => Math.abs(Math.round(v * 100) - v * 100) < 1e-6, "up to 2 decimals")
    .optional(),
  /** Picture choice (F-12): the option's image and its alt text. The
   * answer is still the option's id; the label is what exports show. */
  imageUrl: webUrl.optional(),
  imageAlt: optionalSafeText(300),
});
export type OptionV1 = z.infer<typeof OptionV1>;

// --- per-type settings -----------------------------------------------

// Optional picture on intro/informational screens (PRD P1.5), with alt
// text for screen readers (§3.4).
const screenImage = {
  imageUrl: webUrl.optional(),
  imageAlt: optionalSafeText(300),
};

const WelcomeScreenSettings = z.object({
  buttonLabel: optionalSafeText(100),
  ...screenImage,
});

const ShortTextSettings = z.object({
  placeholder: optionalSafeText(200),
  minLength: z.number().int().min(0).optional(),
  maxLength: z.number().int().min(1).max(5000).optional(),
});

const LongTextSettings = z.object({
  placeholder: optionalSafeText(200),
  /** At least this many characters (QA FC15-31). */
  minLength: z.number().int().min(0).max(50000).optional(),
  maxLength: z.number().int().min(1).max(50000).optional(),
  /** Ask one AI-written follow-up question about the answer (P3.7). */
  aiFollowUp: z.boolean().optional(),
});

/** A bare domain, like "kiranrealty.in". */
const emailDomain = z
  .string()
  .max(253)
  .regex(/^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/);

/** Lead checks on an email answer (P2 spec 5). Questions made before them
 * have none: only the typo suggestion applies. Mail server, throwaway and
 * team-address checks need Pro (they're ignored below it). */
const EmailChecks = z.object({
  /** "Did you mean …@gmail.com?" Unset: on. Never blocks. */
  typos: z.boolean().optional(),
  /** The domain must be able to receive email (MX, else A records). */
  mx: z.boolean().optional(),
  /** Refuse throwaway addresses (mailinator.com and so on). */
  disposable: z.boolean().optional(),
  /** Refuse team addresses: info@, sales@, admin@, noreply@ … */
  role: z.boolean().optional(),
  /** Refuse free providers: gmail.com, yahoo.*, outlook.com … */
  workOnly: z.boolean().optional(),
  /** Only these domains (and their subdomains). */
  allowedDomains: z.array(emailDomain).max(20).optional(),
  /** Shown when an address is refused. Unset: "Please use your work email". */
  message: optionalSafeText(120),
});

const EmailSettings = z.object({
  /** The respondent confirms the address with a code emailed to it
   * before the form can be submitted (roadmap #8). */
  verify: z.boolean().optional(),
  /** The box's text before anything's typed (P1 spec 14); pipes allowed. */
  placeholder: optionalSafeText(200),
  checks: EmailChecks.optional(),
});

/** Lead checks on a phone answer (P2 spec 5). Questions made before them
 * have none and keep the plain digit check. Mobile only needs Pro. */
const PhoneChecks = z.object({
  /** A real number for its country (libphonenumber). */
  valid: z.boolean().optional(),
  /** Only numbers from these countries. Unset: any. */
  allowedCountries: z
    .array(z.string().regex(/^[A-Z]{2}$/))
    .max(250)
    .optional(),
  mobileOnly: z.boolean().optional(),
  /** Refuse 9999999999, 1234567890 and the like. */
  blockFake: z.boolean().optional(),
});

const PhoneSettings = z.object({
  defaultCountry: z.string().length(2).optional(),
  placeholder: optionalSafeText(200),
  checks: PhoneChecks.optional(),
});
const UrlSettings = z.object({ placeholder: optionalSafeText(200) });

// Lead capture: one step asking for several contact details at once.
// Saved like any other answer as soon as the respondent moves on, so
// the lead is kept even if they never reach the end of the form.
const ContactInfoSettings = z
  .object({
    fields: z.array(z.enum(CONTACT_FIELDS)).min(1).max(CONTACT_FIELDS.length),
    requiredFields: z.array(z.enum(CONTACT_FIELDS)).default([]),
  })
  .refine(
    (v) => v.requiredFields.every((f) => v.fields.includes(f)),
    "a required contact field must also be shown",
  );

const NumberSettings = z
  .object({
    min: z.number().optional(),
    max: z.number().optional(),
    decimals: z.number().int().min(0).max(10).optional(),
    placeholder: optionalSafeText(200),
  })
  .refine(
    (v) => v.min === undefined || v.max === undefined || v.min <= v.max,
    "min can't be greater than max",
  );

/** Options carried forward from an earlier choice question (logic spec
 * phase 8): its options, kept in sync by the builder, shown filtered by
 * what the respondent picked there. */
const OptionsFrom = z.object({
  questionId: stableId,
  include: z.enum(["selected", "not_selected"]),
});

/** "pictures" shows options as image cards (picture choice, F-12).
 * "dropdown" (multiple choice only, P1 spec 16): the multi-select
 * dropdown, picks as chips in a box with a searchable list. */
const ChoiceLayout = z.enum(["list", "pictures", "dropdown"]);

/** Most options a multiple-choice question can have: 100 as a list,
 * 1,000 as a multi-select dropdown (P1 spec 16). */
export const MAX_CHOICE_OPTIONS = 100;
export const MAX_DROPDOWN_OPTIONS = 1000;

/** "Give options a value": calculations read each option's `value`. */
const optionValueSettings = {
  optionValues: z.boolean().optional(),
};

/** The "Other" choice's own text and its box's placeholder (P1 spec 14),
 * pipes allowed. Unset: "Other" and "Type your answer". */
const otherTextSettings = {
  otherLabel: optionalSafeText(100),
  otherPlaceholder: optionalSafeText(200),
};

/**
 * Places per option (P2 spec 12): "20 seats on the Saturday trek". Keyed
 * by option id, so a renamed option keeps its limit. The server takes the
 * places at submit (option_limits); this is only what the owner set.
 */
export const OptionLimitsV1 = z.object({
  enabled: z.boolean(),
  /** Option id → places. No entry: that option has no limit. */
  // 0: closed for now (retest HF-89).
  max: z.record(stableId, z.number().int().min(0).max(1_000_000)).default({}),
  /** A number question whose answer is the places this response takes
   * ("How many people?"). Unset, skipped or empty: 1. */
  countFrom: stableId.optional(),
  /** When "3 left" shows: 10 or fewer left (default), always or never. */
  showLeft: z.enum(["few", "always", "never"]).optional(),
  /** A full option is greyed with "Full" (default) or hidden. */
  whenFull: z.enum(["grey", "hide"]).optional(),
  /** Every option full: close the form with "All places are taken"
   * (default) or keep it open. */
  allFull: z.enum(["close", "open"]).optional(),
  /** Forms that take payment: places are held this long while paying. */
  holdMinutes: z.number().int().min(5).max(30).optional(),
  /** "Email me when an option fills up." */
  notifyFull: z.boolean().optional(),
});
export type OptionLimitsV1 = z.infer<typeof OptionLimitsV1>;

const optionLimitSettings = {
  limits: OptionLimitsV1.optional(),
};

const SingleSelectSettings = z.object({
  options: z.array(OptionV1).min(1).max(100),
  allowOther: z.boolean().default(false),
  ...otherTextSettings,
  ...optionValueSettings,
  layout: ChoiceLayout.optional(),
  /** Shown in a random order per respondent (answers are option ids). */
  randomizeOptions: z.boolean().optional(),
  optionsFrom: OptionsFrom.optional(),
  /** Options come from a Google Sheet or Airtable table (P2 spec 11):
   * `options` is the builder's copy; respondents get the latest snapshot. */
  fromSheet: z.boolean().optional(),
  ...optionLimitSettings,
});

const MultiSelectSettings = z
  .object({
    options: z.array(OptionV1).min(1).max(MAX_DROPDOWN_OPTIONS),
    allowOther: z.boolean().default(false),
    ...otherTextSettings,
    layout: ChoiceLayout.optional(),
    /** Multi-select dropdown: a search box in the list. Unset: on when
     * there are more than 8 options. */
    search: z.boolean().optional(),
    /** Multi-select dropdown: A to Z instead of as entered (random is
     * `randomizeOptions`). */
    sort: z.enum(["az"]).optional(),
    /** Multi-select dropdown: the box's text before anything's picked. */
    placeholder: optionalSafeText(200),
    randomizeOptions: z.boolean().optional(),
    optionsFrom: OptionsFrom.optional(),
    /** From a Google Sheet or Airtable table (P2 spec 11). */
    fromSheet: z.boolean().optional(),
    minSelections: z.number().int().min(0).optional(),
    maxSelections: z.number().int().min(1).optional(),
    ...optionValueSettings,
    /** Several picked: add their values (default), the highest or the
     * average. */
    multiValue: z.enum(["sum", "max", "avg"]).optional(),
    ...optionLimitSettings,
  })
  .refine(
    (v) =>
      v.minSelections === undefined ||
      v.maxSelections === undefined ||
      v.minSelections <= v.maxSelections,
    "min selections can't be greater than max selections",
  )
  .refine(
    (v) => v.layout === "dropdown" || v.options.length <= MAX_CHOICE_OPTIONS,
    `at most ${MAX_CHOICE_OPTIONS} options, or ${MAX_DROPDOWN_OPTIONS} as a dropdown`,
  );

/** Dependent dropdowns (P3 spec 57): Places from GeoNames, set on the
 * first level of a Places chain and read by the levels below it. */
export const PLACES_CITY_SIZES = [15000, 5000, 1000] as const;
const PlacesOptionsV1 = z.object({
  /** Cities over this many people (capitals and regional seats always). */
  cities: z.union([z.literal(15000), z.literal(5000), z.literal(1000)]).optional(),
  /** Only these countries (ISO 3166 two letters); unset: all. */
  countries: z
    .array(z.string().regex(/^[A-Z]{2}$/))
    .max(260)
    .optional(),
  /** "State or region" renamed for this form ("State", "Province"). */
  regionLabel: optionalSafeText(40),
  /** Places hidden on this form, by value. */
  hidden: z.array(z.string().min(1).max(40)).max(500).optional(),
  /** How a place shows on this form, by value. */
  renamed: z
    .record(z.string().min(1).max(40), safeText(200))
    .refine((r) => Object.keys(r).length <= 500, "at most 500 renamed places")
    .optional(),
});
export type PlacesOptionsV1 = z.infer<typeof PlacesOptionsV1>;

/** A choice the server puts in the form it serves (small lists and a
 * Places chain's countries): the values above it, its value and label. */
const InlineChoiceV1 = z.object({
  p: z.array(z.string().max(200)).max(3),
  v: z.string().max(200),
  l: z.string().max(200),
});

export const DependentV1 = z
  .object({
    source: z.enum(["list", "places"]),
    /** The workspace's list (its id, or the id it was copied from). */
    listId: z.string().uuid().optional(),
    /** 1 = the top level. */
    level: z.number().int().min(1).max(4),
    /** The question for the level above; needed below level 1. */
    parentQuestionId: stableId.optional(),
    /** "My city isn't listed": a short text box. */
    notListed: z.boolean().optional(),
    /** Shown until the level above is answered ("Choose a state first"). */
    lockedPlaceholder: optionalSafeText(60),
    /** A search box: automatic (more than 15 choices), always or never. */
    searchable: z.enum(["auto", "always", "never"]).optional(),
    places: PlacesOptionsV1.optional(),
    /** Filled by the server when it serves the form; never kept. */
    inline: z.array(InlineChoiceV1).max(2000).optional(),
  })
  .refine((d) => d.source !== "list" || !!d.listId, "a list level needs its list")
  .refine((d) => d.source !== "places" || d.level <= 3, "Places has three levels")
  .refine(
    (d) => d.level === 1 || !!d.parentQuestionId,
    "a level below the first needs its parent",
  );
export type DependentV1 = z.infer<typeof DependentV1>;

const DropdownSettings = z.object({
  /** Shown before anything is chosen (QA FC15-34). */
  placeholder: optionalSafeText(200),
  /** At least one, unless the choices depend on an earlier answer. */
  options: z.array(OptionV1).max(200),
  /** Dependent dropdowns (P3 spec 57): the choices come from a list or
   * Places and depend on the level above. The answer is then
   * `{value, label}` (or `{value, label, notListed: true}`). */
  dependent: DependentV1.optional(),
  randomizeOptions: z.boolean().optional(),
  optionsFrom: OptionsFrom.optional(),
  /** Options come from a Google Sheet or Airtable table (P2 spec 11):
   * `options` is the builder's copy; respondents get the latest snapshot. */
  fromSheet: z.boolean().optional(),
  ...optionValueSettings,
  ...optionLimitSettings,
});

const YesNoSettings = z.object({
  yesLabel: optionalSafeText(50),
  noLabel: optionalSafeText(50),
  /** "switch" (P1 spec 16): one on/off switch instead of two buttons.
   * Off is a real answer: left untouched it saves false, and a required
   * one must be on. */
  display: z.enum(["buttons", "switch"]).optional(),
  /** The switch's own label ("Yes, ₹149 per person"); unset: the
   * question's title. */
  switchLabel: optionalSafeText(80),
  /** "This is a consent question" (P2 spec 5): a switch whose answer goes
   * into the response's consent certificate. */
  consent: z.boolean().optional(),
});

/** Checkbox (P1 spec 16): one box to tick, usually an agreement. The
 * answer is the server's record of the tick: the text as shown and when. */
const CheckboxSettings = z.object({
  /** Next to the box. Light formatting: **bold**, *italic* and
   * [links](https://…). Unset: the question's title. */
  text: optionalSafeText(500),
  /** Shown when a required box isn't ticked. */
  requiredMessage: optionalSafeText(120),
  /** "This is a consent question" (P2 spec 5): its text and tick go into
   * the response's consent certificate. */
  consent: z.boolean().optional(),
});

/** Question types §6. Answers stay ISO `YYYY-MM-DD` whatever is shown. */
const DateSettings = z.object({
  minDate: z.string().optional(),
  maxDate: z.string().optional(),
  /** Box order and read-back. Unset (older forms): the respondent's region. */
  format: z.enum(["DMY", "MDY", "YMD"]).optional(),
  separator: z.enum(["/", ".", "-"]).optional(),
  /** Earliest date relative to the day someone answers; wins over minDate. */
  minRelative: z.enum(["today", "next_week"]).optional(),
  /** Latest date, this many days after the day someone answers; wins over maxDate. */
  maxInDays: z.number().int().min(1).max(3650).optional(),
  /** Weekdays people can pick, 0 = Sunday. Unset: every day. */
  allowedDays: z.array(z.number().int().min(0).max(6)).min(1).max(7).optional(),
  weekStart: z.enum(["mon", "sun"]).optional(),
});

const RatingSettings = z.object({
  scale: z.union([z.literal(5), z.literal(10)]).default(5),
});

const OpinionScaleSettings = z
  .object({
    min: z.number().int().default(0),
    max: z.number().int().default(10),
    leftLabel: optionalSafeText(100),
    rightLabel: optionalSafeText(100),
    /** Report this 0–10 scale as a Net Promoter Score (QA FC11-13).
     * Unset: only when the question asks how likely they are to
     * recommend (the standard NPS wording). */
    nps: z.boolean().optional(),
  })
  .refine((v) => v.min < v.max, "min must be less than max");

// --- Phase 1 types (master spec, 2026-10-29) ---------------------------

/** 24-hour "HH:mm", the canonical stored time (F-20). */
export const TIME_OF_DAY = /^([01]\d|2[0-3]):[0-5]\d$/;
const timeOfDay = z.string().regex(TIME_OF_DAY, "use HH:mm (24-hour)");
const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use YYYY-MM-DD");
/** Minutes between the times offered; each divides an hour. */
export const TIME_STEPS = [1, 5, 10, 15, 20, 30, 60] as const;
const timeStep = z
  .number()
  .int()
  .refine((v) => (TIME_STEPS as readonly number[]).includes(v), "choose a listed step");

const timeWindow = {
  minTime: timeOfDay.optional(),
  maxTime: timeOfDay.optional(),
  stepMinutes: timeStep.optional(),
  /** How times are shown; answers are always stored as 24-hour HH:mm. */
  hourCycle: z.enum(["12", "24"]).optional(),
};
const windowInOrder = (v: { minTime?: string; maxTime?: string }) =>
  !v.minTime || !v.maxTime || v.minTime <= v.maxTime;

const TimeSettings = z
  .object(timeWindow)
  .refine(windowInOrder, "the earliest time can't be after the latest");

const DateTimeSettings = z
  .object({
    minDate: isoDay.optional(),
    maxDate: isoDay.optional(),
    ...timeWindow,
    /** An IANA zone the times are in (e.g. an event's venue). Unset: the
     * respondent's own zone. Answers always carry their UTC offset. */
    timeZone: z.string().min(1).max(64).optional(),
  })
  .refine(windowInOrder, "the earliest time can't be after the latest")
  .refine(
    (v) => !v.minDate || !v.maxDate || v.minDate <= v.maxDate,
    "the earliest date can't be after the latest",
  );

const AddressSettings = z
  .object({
    fields: z.array(z.enum(ADDRESS_FIELDS)).min(1).max(ADDRESS_FIELDS.length),
    requiredFields: z.array(z.enum(ADDRESS_FIELDS)).default([]),
    /** Address suggestions as they type (F-65), from Google Places,
     * through Haikuform's server (the key never reaches the browser).
     * Typing the address by hand always works. Countries: ISO 3166-1
     * alpha-2 codes to limit suggestions to (up to 15). */
    autocomplete: z
      .object({
        countries: z
          .array(z.string().regex(/^[A-Z]{2}$/))
          .max(15)
          .optional(),
      })
      .optional(),
  })
  .refine(
    (v) => v.requiredFields.every((f) => v.fields.includes(f)),
    "a required address part must also be shown",
  );

const RankingSettings = z
  .object({
    options: z.array(OptionV1).min(2).max(20),
    /** Rank only the top N (F-18); every option when unset. */
    rankCount: z.number().int().min(1).optional(),
    randomizeOptions: z.boolean().optional(),
  })
  .refine(
    (v) => v.rankCount === undefined || v.rankCount <= v.options.length,
    "can't rank more options than there are",
  );

export const MatrixItemV1 = z.object({ id: stableId, label: safeText(300) });
export type MatrixItemV1 = z.infer<typeof MatrixItemV1>;

const MatrixSettings = z.object({
  rows: z.array(MatrixItemV1).min(1).max(30),
  columns: z.array(MatrixItemV1).min(2).max(10),
  /** Several columns per row (checkboxes) instead of one. */
  multiple: z.boolean().default(false),
});

/** Splits the classic layout into pages (F-01); its label and
 * description head the page that follows. Never asked, never answered. */
const PageBreakSettings = z.object({});

const FileUploadSettings = z.object({
  acceptedMimeTypes: z.array(z.string()).min(1),
  maxSizeMb: z.number().int().min(1).max(100).default(10),
  /** Photos over the size limit are made smaller (at most 3000 px on the
   * longest side) in the browser before uploading. On unless set to
   * false (question types §5). */
  shrinkLargePhotos: z.boolean().optional(),
});

/** E-signature (F-10): drawn with a finger, stylus or mouse, or typed
 * when drawing isn't possible. The answer is the id of the PNG the
 * browser uploaded for this question; when it was signed is the upload's
 * time. Never described as a certified signature. */
const SignatureSettings = z.object({
  /** Let the respondent type their name instead of drawing. On unless
   * turned off; keyboard and screen-reader users need it. */
  allowTyped: z.boolean().optional(),
  /** Shown above the pad ("By signing, I agree to the terms above"). */
  consentText: optionalSafeText(500),
});

/** A video or audio answer recorded in the browser (roadmap #21). The
 * answer is the id of the recording the browser uploaded, like a file
 * question's. The recording's length is capped by `maxSeconds` in the
 * browser and by a size worked out from it on the server. */
export const MEDIA_KINDS = ["audio", "video"] as const;
export const MediaSettings = z.object({
  kind: z.enum(MEDIA_KINDS).default("audio"),
  maxSeconds: z.number().int().min(5).max(300).default(60),
  /** What they agree to before the camera or microphone turns on. */
  consentText: optionalSafeText(300),
});

/** Slider (P1 spec 4): a number picked on a scale. Positions are
 * `min + k × step`; the step must divide the range into at most 1,000
 * steps. A start value is where the handle sits; it isn't an answer
 * until the respondent touches the slider. Room is kept for a range
 * mode (`{ from, to }` answers) later. */
export const SliderSettings = z
  .object({
    mode: z.literal("single").optional(),
    min: z.number().finite().default(0),
    max: z.number().finite().default(100),
    step: z.number().finite().positive().default(1),
    prefix: optionalSafeText(SLIDER_PREFIX_MAX),
    suffix: optionalSafeText(SLIDER_SUFFIX_MAX),
    format: z
      .object({
        kind: z.enum(["plain", "currency"]),
        currency: z.enum(["INR", "USD"]).optional(),
        decimals: z.union([z.literal(0), z.literal(1), z.literal(2)]),
      })
      .default({ kind: "plain", decimals: 0 }),
    leftLabel: optionalSafeText(SLIDER_LABEL_MAX),
    rightLabel: optionalSafeText(SLIDER_LABEL_MAX),
    showValue: z.boolean().default(true),
    start: z.number().finite().nullable().optional(),
    typeable: z.boolean().default(false),
    topIsOrMore: z.boolean().default(false),
    /** A value from the form's link counts as an answer (today's
     * prefill), rather than only placing the handle. */
    prefillCounts: z.boolean().optional(),
  })
  .superRefine((v, ctx) => {
    const problem = sliderProblem(v);
    if (problem) ctx.addIssue({ code: "custom", message: problem });
    else if (v.start !== null && v.start !== undefined && !isOnStep(v, v.start))
      ctx.addIssue({ code: "custom", message: "The starting value must be on a step." });
  });

/** A currency's ISO 4217 code; one per form (product owner, 2026-10-30). */
export const CurrencyCode = z.string().regex(/^[A-Z]{3}$/);

export const ProductItemV1 = z.object({
  id: stableId,
  label: safeText(200),
  description: optionalSafeText(500),
  imageUrl: webUrl.optional(),
  imageAlt: optionalSafeText(300),
  /** Price in the currency's minor units (cents), so no float rounding. */
  price: z.number().int().min(0).max(100_000_000),
  /** Most of this item one respondent can order; 10 when unset. */
  maxQuantity: z.number().int().min(1).max(999).optional(),
});
export type ProductItemV1 = z.infer<typeof ProductItemV1>;

/** Product / order block (F-04). The answer is `{ itemId: quantity }`;
 * the server works out prices and the total from the published form. */
const ProductsSettings = z
  .object({
    currency: CurrencyCode,
    items: z.array(ProductItemV1).min(1).max(50),
  })
  .refine(
    (v) => new Set(v.items.map((i) => i.id)).size === v.items.length,
    "two products share an id",
  );

/** Booking (F-27): the respondent picks a time from a booking type's
 * free slots. The answer is `{ start, timeZone? }` (the slot's start in
 * UTC, and the zone they saw it in); the server holds the slot before
 * the response completes and confirms it after. Contact details for the
 * booking come from the questions named here. */
const BookingSettings = z.object({
  bookingTypeId: z.string().uuid().optional(),
  nameQuestionId: stableId.optional(),
  emailQuestionId: stableId.optional(),
});

/** Date range (F-58): one start and one end date, both inclusive. The
 * answer is `{ start, end, days }` (YYYY-MM-DD); `days` is the length,
 * worked out again by the server, counted as days (start and end both
 * count) or nights (end − start). Plain calendar days: no time zone. */
const DateRangeSettings = z
  .object({
    minDate: isoDay.optional(),
    maxDate: isoDay.optional(),
    /** Shortest and longest range, in the unit below. */
    minDays: z.number().int().min(0).max(3660).optional(),
    maxDays: z.number().int().min(1).max(3660).optional(),
    count: z.enum(["days", "nights"]).default("days"),
    /** Days of the week neither date may fall on (0 = Sunday). */
    disabledWeekdays: z.array(z.number().int().min(0).max(6)).max(6).optional(),
    /** Single days neither date may fall on (holidays, closures). */
    disabledDates: z.array(isoDay).max(200).optional(),
    startLabel: optionalSafeText(60),
    endLabel: optionalSafeText(60),
  })
  .refine(
    (v) => !v.minDate || !v.maxDate || v.minDate <= v.maxDate,
    "the earliest date can't be after the latest",
  )
  .refine(
    (v) => v.minDays === undefined || v.maxDays === undefined || v.minDays <= v.maxDays,
    "the shortest range can't be longer than the longest",
  );

/** The question types a repeatable group's fields can be (F-56): the
 * ones that are a single typed or chosen value. Files, signatures and
 * other multi-part answers aren't offered inside a group. */
export const GROUP_FIELD_TYPES = [
  "short_text",
  "long_text",
  "email",
  "phone",
  "url",
  "number",
  "date",
  "dropdown",
  "yes_no",
] as const;

export const GroupFieldV1 = z
  .object({
    id: stableId,
    type: z.enum(GROUP_FIELD_TYPES),
    label: safeText(300),
    required: z.boolean().default(false),
    placeholder: optionalSafeText(200),
    /** A dropdown's choices. */
    options: z.array(OptionV1).max(50).optional(),
    /** Shown only when another field of the same entry says so, so each
     * entry's logic is its own. */
    showIf: z
      .object({
        fieldId: stableId,
        op: z.enum(["equals", "not_equals", "is_filled", "is_empty"]),
        value: z.union([z.string().max(500), z.boolean(), z.number()]).optional(),
      })
      .optional(),
  })
  .refine(
    (f) => f.type !== "dropdown" || (f.options?.length ?? 0) > 0,
    "a dropdown field needs at least one option",
  );
export type GroupFieldV1 = z.infer<typeof GroupFieldV1>;

/** Repeatable field group (F-56): the same few fields asked once per
 * entry (each guest, each child, each job), as many times as the
 * respondent adds, within limits. The answer is a list, in the order
 * entered: `[{ id, values: { fieldId: value } }]`; entry ids are made by
 * the browser so a removed entry can't be confused with the next. */
const RepeatGroupSettings = z
  .object({
    fields: z.array(GroupFieldV1).min(1).max(10),
    minEntries: z.number().int().min(0).max(50).default(1),
    maxEntries: z.number().int().min(1).max(50).default(10),
    /** What one entry is called ("Guest" → "Guest 1", "Guest 2"). */
    entryLabel: optionalSafeText(60),
    addLabel: optionalSafeText(60),
  })
  .refine(
    (v) => v.minEntries <= v.maxEntries,
    "the fewest entries can't be more than the most",
  )
  .refine(
    (v) => new Set(v.fields.map((f) => f.id)).size === v.fields.length,
    "two fields share an id",
  )
  .refine(
    (v) =>
      v.fields.every(
        (f, i) =>
          !f.showIf || v.fields.slice(0, i).some((g) => g.id === f.showIf!.fieldId),
      ),
    "a field can only depend on a field above it",
  );

/** A disclosure and consent page (F-62): a notice to read, a box that
 * must be ticked to go on (when required), and an optional opt-in that
 * never is. The answer the browser sends is `{ acknowledged, optIn? }`;
 * the server adds which notice it was (`version`, a hash of the
 * published wording) and when (`acceptedAt`). That is a record of what
 * was shown and ticked, not proof that any law was complied with. */
/** What a consent page's notice is (QA FC11-09), kept with each answer. */
export const CONSENT_KINDS = [
  "privacy",
  "terms",
  "data_sharing",
  "marketing",
  "medical",
  "other",
] as const;

const ConsentSettings = z.object({
  kind: z.enum(CONSENT_KINDS).optional(),
  /** The notice. Plain text with light formatting: paragraphs, **bold**,
   * *italic*, "- " lists, "## " headings and [links](https://…). */
  content: safeText(20000),
  acknowledgeLabel: safeText(300),
  /** An optional extra opt-in (marketing emails, say). Never required. */
  optInLabel: optionalSafeText(300),
  /** The creator's own name for this version ("Privacy notice v3"),
   * kept with each answer next to the hash. */
  versionLabel: optionalSafeText(80),
});

/** A Summary screen (Formflow features): lines of calculations, then a
 * bold total, worked out again as answers change. Labels take recall. */
export const SummaryLineV1 = z.object({
  id: stableId,
  label: safeText(200),
  calcId: stableId,
});
export type SummaryLineV1 = z.infer<typeof SummaryLineV1>;

const StatementSettings = z.object({
  buttonLabel: optionalSafeText(100),
  ...screenImage,
  summary: z
    .object({
      lines: z.array(SummaryLineV1).max(20),
      total: SummaryLineV1.optional(),
    })
    .optional(),
});

// --- media on a question, welcome screen, statement or ending ----------

export const MediaLayoutV1 = z.enum(["above", "left", "right", "background"]);

/**
 * A picture, an animated GIF or a video link (P1 spec 2, phase 1). A
 * video is a provider and an id, never a URL: the form can only frame
 * YouTube (no-cookie), Vimeo or Loom. Left and right stack above on
 * phones; a background is for pictures and GIFs only.
 */
export const QuestionMediaV1 = z
  .discriminatedUnion("kind", [
    z.object({
      kind: z.literal("image"),
      url: webUrl,
      alt: optionalSafeText(300),
      layout: MediaLayoutV1.default("above"),
    }),
    z.object({
      kind: z.literal("gif"),
      url: webUrl,
      /** The first frame, shown instead when motion is reduced. */
      posterUrl: webUrl.optional(),
      alt: optionalSafeText(300),
      layout: MediaLayoutV1.default("above"),
    }),
    z.object({
      kind: z.literal("video_link"),
      provider: z.enum(["youtube", "vimeo", "loom"]),
      videoId: z.string().max(64),
      /** Vimeo's unlisted-video key. */
      hash: z.string().regex(VIMEO_HASH_PATTERN).optional(),
      startSeconds: z.number().int().min(0).max(86_400).optional(),
      aspect: z.enum(["16:9", "9:16", "4:3"]).default("16:9"),
      /** From the provider's oEmbed when the link was added. */
      title: optionalSafeText(200),
      durationSeconds: z.number().int().min(0).max(360_000).optional(),
      play: z.enum(["tap", "autoplay_muted"]).default("tap"),
      /** A nudge, not enforced by the server. YouTube and Vimeo only. */
      holdUntilEnded: z.boolean().default(false),
      /** Shown under "Show transcript"; read by screen readers. */
      transcript: optionalSafeText(5000),
      layout: z.enum(["above", "left", "right"]).default("above"),
    }),
  ])
  .superRefine((media, ctx) => {
    if (media.kind !== "video_link") return;
    if (!VIDEO_ID_PATTERNS[media.provider].test(media.videoId)) {
      ctx.addIssue({
        code: "custom",
        path: ["videoId"],
        message: "Paste a YouTube, Vimeo or Loom link",
      });
    }
    if (media.hash !== undefined && media.provider !== "vimeo") {
      ctx.addIssue({
        code: "custom",
        path: ["hash"],
        message: "Only Vimeo links have a key.",
      });
    }
    if (media.holdUntilEnded && !canHold(media.provider)) {
      ctx.addIssue({
        code: "custom",
        path: ["holdUntilEnded"],
        message: "Loom videos can't hold Next until they end.",
      });
    }
  });
export type QuestionMediaV1 = z.infer<typeof QuestionMediaV1>;

// --- content blocks under the title (P1 spec 13) --------------------------

export const MAX_CONTENT_BLOCKS = 6;
export const MAX_BLOCK_TEXT = 2000;

/**
 * Supporting content between a question's (or an ending's) title and
 * its answers: light-formatted text (**bold**, *italic*, [links](…) and
 * "- " lists, pipes allowed), a picture with its alt text, media from a
 * link on one of 17 services (a provider and an id, never the URL; see
 * domains/forms/embeds.ts), or a divider. Never an answer.
 */
export const ContentBlockV1 = z.discriminatedUnion("kind", [
  z.object({
    id: stableId,
    kind: z.literal("text"),
    text: safeText(MAX_BLOCK_TEXT),
  }),
  z.object({
    id: stableId,
    kind: z.literal("image"),
    /** Empty while the draft has no picture yet (publishing refuses it). */
    url: z.union([z.literal(""), webUrl]),
    /** Required to publish. */
    alt: safeText(300),
    fit: z.enum(["width", "original"]).default("width"),
  }),
  z
    .object({
      id: stableId,
      kind: z.literal("embed"),
      provider: z.enum(EMBED_PROVIDERS),
      /** Empty while the draft has no link yet (publishing refuses it). */
      embedId: z.string().max(300),
      size: z.enum(["width", "small"]).default("width"),
      /** Fetched when the link was added: shown on the facade. */
      preview: z
        .object({
          title: optionalSafeText(200),
          author: optionalSafeText(100),
          /** A picture is served from our own server. */
          thumb: z.boolean().optional(),
        })
        .default({}),
    })
    .refine((b) => b.embedId === "" || validEmbedId(b.provider, b.embedId), {
      message: EMBED_UNSUPPORTED,
      path: ["embedId"],
    }),
  z.object({ id: stableId, kind: z.literal("divider") }),
  /** The owner's own HTML, CSS and JavaScript (P2 spec 7), run in a
   * sandboxed frame from /b/… that can't reach the form. Business and
   * up. Only the answers listed in `answersIn` are sent in. */
  z.object({
    id: stableId,
    kind: z.literal("html"),
    code: z
      .string()
      .max(HTML_BLOCK_MAX_BYTES)
      .refine((c) => byteLength(c) <= HTML_BLOCK_MAX_BYTES, {
        message: "An HTML block can hold up to 50 KB.",
      }),
    height: z
      .discriminatedUnion("mode", [
        z.object({ mode: z.literal("auto") }),
        z.object({
          mode: z.literal("fixed"),
          px: z.number().int().min(BLOCK_MIN_HEIGHT).max(BLOCK_MAX_HEIGHT),
        }),
      ])
      .default({ mode: "auto" }),
    showOnPhones: z.boolean().default(true),
    answersIn: z.array(stableId).max(MAX_ANSWERS_IN).default([]),
  }),
]);
export type ContentBlockV1 = z.infer<typeof ContentBlockV1>;

const contentBlocks = z
  .array(ContentBlockV1)
  .max(MAX_CONTENT_BLOCKS, `At most ${MAX_CONTENT_BLOCKS} blocks.`)
  .refine((list) => new Set(list.map((b) => b.id)).size === list.length, {
    message: "Two blocks share the same id.",
  });

// --- discriminated question union --------------------------------------

/**
 * Quiz timer (P3 spec 49): a time limit on the whole quiz, on each
 * question, or both. Only used on forms with quiz scoring, on Starter and
 * up; the server keeps the time (src/domains/quiz).
 */
export const QuizTimerV1 = z.object({
  mode: z.enum(["quiz", "question", "both"]),
  /** Whole quiz, in whole minutes. */
  quizMinutes: z.number().int().min(1).max(180).default(20),
  /** Each question, in seconds; a question can set its own. */
  questionSeconds: z.number().int().min(5).max(600).default(30),
  /** When a question's time runs out: the next question, or submit. */
  onQuestionEnd: z.enum(["next", "submit"]).default("next"),
  /** The countdown always shows, or only in the last 2 minutes. */
  countdown: z.enum(["always", "last2"]).default("always"),
  /** Answers that reach the server this long after zero still count. */
  graceSeconds: z.number().int().min(0).max(30).default(10),
  extra: z
    .object({
      /** "I need extra time": a tick box under Start quiz. */
      ask: z.boolean().default(false),
      /** Extra-time links for named people (Pro). */
      links: z.boolean().default(false),
      factor: z.union([z.literal(1.25), z.literal(1.5), z.literal(2)]).default(1.5),
    })
    .default({ ask: false, links: false, factor: 1.5 }),
});
export type QuizTimerV1 = z.infer<typeof QuizTimerV1>;

const baseQuestionFields = {
  id: stableId,
  order: z.number().int().min(0),
  label: safeText(1000),
  description: optionalSafeText(2000),
  /** Quizzes: why the right answer is right, shown with the answer
   * review at the end (template library stage 3). Kept on the server
   * until the response is submitted. */
  explanation: optionalSafeText(1000),
  /** A picture shown above the question (QA FC15-34). Welcome and
   * statement screens keep theirs in their settings. */
  image: z.object({ url: webUrl, alt: optionalSafeText(300) }).optional(),
  /** A picture, GIF or video link (P1 spec 2). When set it replaces
   * `image` (and a welcome screen's or statement's own picture). */
  media: QuestionMediaV1.optional(),
  /** Text, pictures, media and dividers under the title (P1 spec 13). */
  blocks: contentBlocks.optional(),
  required: z.boolean().default(false),
  /** Shown only when this holds; otherwise skipped (never required). */
  visibleIf: Condition.optional(),
  /** Conditional and cross-field checks, run when leaving the question. */
  validations: z.array(QuestionValidationV1).max(10).optional(),
  /** Shown as dots on the review screen (F-60): an ID number, say, that
   * someone looking over the respondent's shoulder shouldn't read. */
  sensitive: z.boolean().optional(),
  /** Moves on as soon as it's answered (F-63). Unset: the form's own
   * setting. Only single-choice questions ever move on by themselves. */
  autoAdvance: z.boolean().optional(),
  /** The OK / Submit button's text on this question's step (P1 spec 14),
   * pipes allowed: "Send me homes in {{answer:q5}}". Unset: OK or Submit.
   * Welcome and statement screens keep theirs in their settings. */
  buttonLabel: optionalSafeText(60),
  /** Taken off the live form for now (P1 spec 10): kept in the builder,
   * with its answers, but never shown, never required, and its answer
   * read as empty. On a page break, hides the whole page after it. A
   * link value for it is still saved. */
  hiddenFromRespondents: z.boolean().optional(),
  /** Multiplies the option scores this question adds (default 1). On an
   * outcome quiz (P3 spec 56) it also multiplies the outcome points, and
   * is 1, 2 or 3. */
  weight: z.number().finite().min(0).max(100).optional(),
  /** Outcome quizzes (P3 spec 56): the points each answer gives each
   * outcome, by answer (an option's id; "yes"/"no"; a rating or scale
   * value) and then by outcome id. Whole numbers from -5 to 10. */
  outcomePoints: z
    .record(
      z.string().min(1).max(64),
      z.record(stableId, z.number().int().min(-5).max(10)),
    )
    .refine((m) => Object.keys(m).length <= 200, {
      message: "Too many answers with points.",
    })
    .optional(),
  /** Quiz timer (P3 spec 49): this question's own time, in seconds,
   * instead of the form's "Each question" time. */
  timeLimitSeconds: z.number().int().min(5).max(600).optional(),
  /** "Ask once per person" (phase 23): skipped for a visitor who already
   * answered a question with this key on any form in the workspace. */
  profileKey: z
    .string()
    .regex(/^[a-z][a-z0-9_]{0,39}$/)
    .optional(),
  /** Visible-answer prefill (F-28): `?<key>=value` on the form's link
   * fills this question in (still editable, still validated). */
  prefillKey: z
    .string()
    .regex(/^[a-z][a-z0-9_]{0,39}$/)
    .optional(),
  /** Default answer (P1 spec 15): the question starts with it filled in.
   * "save": kept as their answer when left as it is (logic sees it from
   * the start; the server stores it if nothing is sent). "suggest": shown
   * but saves nothing until touched. A date can default to "today" (the
   * respondent's date). Checked against the question when the draft is
   * saved (src/domains/forms/defaults.ts). */
  default: z
    .object({
      value: z.union([
        z.object({ kind: z.literal("today") }).strict(),
        z.string().max(5000),
        z.number().finite(),
        z.boolean(),
        z.array(z.string().max(200)).max(100),
      ]),
      mode: z.enum(["save", "suggest"]),
    })
    .optional(),
  /** A copy of a shared question block (F-09): which block, the version
   * copied, which insertion it belongs to, and the block's own id for
   * this question. Its content is locked; detaching removes this. */
  block: z
    .object({
      id: z.string().uuid(),
      version: z.number().int().min(1),
      instance: stableId,
      source: stableId,
    })
    .optional(),
};

export const QuestionV1 = z.discriminatedUnion("type", [
  z.object({
    ...baseQuestionFields,
    type: z.literal("welcome_screen"),
    settings: WelcomeScreenSettings,
  }),
  z.object({
    ...baseQuestionFields,
    type: z.literal("short_text"),
    settings: ShortTextSettings,
  }),
  z.object({
    ...baseQuestionFields,
    type: z.literal("long_text"),
    settings: LongTextSettings,
  }),
  z.object({ ...baseQuestionFields, type: z.literal("email"), settings: EmailSettings }),
  z.object({ ...baseQuestionFields, type: z.literal("phone"), settings: PhoneSettings }),
  z.object({ ...baseQuestionFields, type: z.literal("url"), settings: UrlSettings }),
  z.object({
    ...baseQuestionFields,
    type: z.literal("contact_info"),
    settings: ContactInfoSettings,
  }),
  z.object({
    ...baseQuestionFields,
    type: z.literal("number"),
    settings: NumberSettings,
  }),
  z.object({
    ...baseQuestionFields,
    type: z.literal("single_select"),
    settings: SingleSelectSettings,
  }),
  z.object({
    ...baseQuestionFields,
    type: z.literal("multi_select"),
    settings: MultiSelectSettings,
  }),
  z.object({
    ...baseQuestionFields,
    type: z.literal("dropdown"),
    settings: DropdownSettings.refine(
      (v) => v.options.length > 0 || !!v.dependent,
      "a dropdown needs at least one option",
    ),
  }),
  z.object({ ...baseQuestionFields, type: z.literal("yes_no"), settings: YesNoSettings }),
  z.object({
    ...baseQuestionFields,
    type: z.literal("checkbox"),
    settings: CheckboxSettings,
  }),
  z.object({ ...baseQuestionFields, type: z.literal("date"), settings: DateSettings }),
  z.object({
    ...baseQuestionFields,
    type: z.literal("rating"),
    settings: RatingSettings,
  }),
  z.object({
    ...baseQuestionFields,
    type: z.literal("opinion_scale"),
    settings: OpinionScaleSettings,
  }),
  z.object({
    ...baseQuestionFields,
    type: z.literal("file_upload"),
    settings: FileUploadSettings,
  }),
  z.object({
    ...baseQuestionFields,
    type: z.literal("statement"),
    settings: StatementSettings,
  }),
  z.object({
    ...baseQuestionFields,
    type: z.literal("page_break"),
    settings: PageBreakSettings,
  }),
  z.object({ ...baseQuestionFields, type: z.literal("time"), settings: TimeSettings }),
  z.object({
    ...baseQuestionFields,
    type: z.literal("datetime"),
    settings: DateTimeSettings,
  }),
  z.object({
    ...baseQuestionFields,
    type: z.literal("address"),
    settings: AddressSettings,
  }),
  z.object({
    ...baseQuestionFields,
    type: z.literal("ranking"),
    settings: RankingSettings,
  }),
  z.object({
    ...baseQuestionFields,
    type: z.literal("matrix"),
    settings: MatrixSettings,
  }),
  z.object({
    ...baseQuestionFields,
    type: z.literal("signature"),
    settings: SignatureSettings,
  }),
  z.object({
    ...baseQuestionFields,
    type: z.literal("media"),
    settings: MediaSettings,
  }),
  z.object({
    ...baseQuestionFields,
    type: z.literal("products"),
    settings: ProductsSettings,
  }),
  z.object({
    ...baseQuestionFields,
    type: z.literal("booking"),
    settings: BookingSettings,
  }),
  z.object({
    ...baseQuestionFields,
    type: z.literal("date_range"),
    settings: DateRangeSettings,
  }),
  z.object({
    ...baseQuestionFields,
    type: z.literal("consent"),
    settings: ConsentSettings,
  }),
  z.object({
    ...baseQuestionFields,
    type: z.literal("repeat_group"),
    settings: RepeatGroupSettings,
  }),
  z.object({
    ...baseQuestionFields,
    type: z.literal("slider"),
    settings: SliderSettings,
  }),
]);
export type QuestionV1 = z.infer<typeof QuestionV1>;

// --- endings -------------------------------------------------------------

export const EndingV1 = z.object({
  id: stableId,
  title: safeText(200),
  description: optionalSafeText(2000),
  buttonLabel: optionalSafeText(100),
  redirectUrl: webUrl.optional(),
  /** Seconds the ending shows before redirecting (P2.9); 3 when unset. */
  redirectDelaySeconds: z.number().int().min(0).max(30).optional(),
  isDefault: z.boolean().default(false),
  /** The "Made with Haikuform" badge on this ending; shown unless false. */
  showMadeWith: z.boolean().optional(),
  /** A Calendly / Cal.com booking page shown on this ending (P2.16). */
  scheduler: z.object({ provider: z.enum(["calendly", "cal"]), url: webUrl }).optional(),
  /** A picture, GIF or video link above the title (P1 spec 2). */
  media: QuestionMediaV1.optional(),
  /** Under the title (P1 spec 13). Media from a link here needs Pro. */
  blocks: contentBlocks.optional(),
  /** Confetti, a tick (the default), an icon or nothing (P1 spec 17). */
  celebration: z
    .object({
      kind: z.enum(["confetti", "tick", "icon", "none"]),
      icon: z.enum(ENDING_ICONS).optional(),
    })
    .optional(),
  /** Whether the button's link (`redirectUrl`) opens by itself after the
   * countdown (P1 spec 17). Unset: yes, as endings always did. */
  autoRedirect: z.boolean().optional(),
});
export type EndingV1 = z.infer<typeof EndingV1>;

// --- theme -----------------------------------------------------------------

export const ThemeV1 = z.object({
  primaryColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default("#0f172a"),
  backgroundColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default("#ffffff"),
  textColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .optional(),
  /** Built-in fonts and the font library are on every plan; an uploaded
   * font ("custom") needs Starter and up (pricing doc) — the server shows
   * Inter instead when the plan lacks it. */
  fontFamily: z
    .enum([
      "inter",
      "system",
      "georgia",
      "mono",
      "poppins",
      "lora",
      "playfair",
      "nunito",
      "dm_serif",
      "custom",
      "library",
    ])
    .default("inter"),
  /** A font library family (with fontFamily "library"): letters, digits
   * and spaces only, so it's safe in CSS; served from /fonts. */
  libraryFont: z
    .string()
    .regex(/^[A-Za-z0-9 ]{2,60}$/)
    .optional(),
  /** A separate font library family for titles and question labels
   * (developer spec item 3); the body font when unset. */
  headingFont: z
    .string()
    .regex(/^[A-Za-z0-9 ]{2,60}$/)
    .optional(),
  headingWeight: z.union([z.literal(400), z.literal(600), z.literal(700)]).optional(),
  /** A background gradient, under any background image. */
  backgroundGradient: z
    .object({
      from: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      to: z.string().regex(/^#[0-9a-fA-F]{6}$/),
      angle: z.number().int().min(0).max(360).default(180),
    })
    .optional(),
  /** Corner radius of fields and choice tiles, in pixels (rounded buttons
   * follow it too). */
  cornerRadius: z.number().int().min(0).max(24).optional(),
  /** Space between a question's parts. */
  spacing: z.enum(["compact", "comfortable", "spacious"]).optional(),
  /** An uploaded, licensed WOFF2 font (with fontFamily "custom"). */
  customFont: z.object({ name: safeText(60), url: webUrl }).optional(),
  buttonStyle: z.enum(["rounded", "square", "pill"]).default("rounded"),
  /** The bar across the top showing how far through the form they are;
   * shown unless switched off (QA FC5-18). */
  showProgress: z.boolean().optional(),
  /** Words beside the bar (F-51): a percentage, "Question 3 of 8" or
   * "5 questions left", counted along the way the logic sends them.
   * None when unset. */
  progressLabel: z.enum(["none", "percent", "count", "remaining"]).optional(),
  logoUrl: webUrl.optional(),
  backgroundImageUrl: webUrl.optional(),
  preset: z.string().max(50).optional(),
  /** The brand theme this look came from (P1 spec 12: the brand kit's
   * "used in 31 forms"). Cleared when a preset is picked. */
  brandThemeId: z.string().uuid().optional(),
  /** The creator's own CSS (F-14), scoped to the form when rendered. */
  customCss: z
    .string()
    .max(MAX_CUSTOM_CSS_LENGTH)
    .superRefine((css, ctx) => {
      for (const message of customCssErrors(css)) {
        ctx.addIssue({ code: "custom", message: `Custom CSS: ${message}` });
      }
    })
    .optional(),
});
export type ThemeV1 = z.infer<typeof ThemeV1>;

/** What a link may name with ?theme=: lower-case letters, digits and
 * dashes, nothing else (F-66). */
export const THEME_VARIANT_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** A look the creator saved for links to choose (F-66): `?theme=<id>`
 * on the form's link or `data-theme` on an embed. The form's own custom
 * CSS still applies; a link can only pick one of these, never bring its
 * own styling. */
export const ThemeVariantV1 = z.object({
  id: z.string().regex(THEME_VARIANT_ID),
  name: safeText(60),
  theme: ThemeV1.omit({ customCss: true }),
});
export type ThemeVariantV1 = z.infer<typeof ThemeVariantV1>;

// --- logic -----------------------------------------------------------------

export const LogicActionV1 = z.discriminatedUnion("type", [
  z.object({ type: z.literal("jump_to_question"), questionId: stableId }),
  z.object({ type: z.literal("jump_to_ending"), endingId: stableId }),
]);
export type LogicActionV1 = z.infer<typeof LogicActionV1>;

export const LogicRuleV1 = z.object({
  id: stableId,
  questionId: stableId,
  operator: z.enum(LOGIC_OPERATORS),
  value: z.unknown().optional(),
  action: LogicActionV1,
});
export type LogicRuleV1 = z.infer<typeof LogicRuleV1>;

// --- top-level form schema ---------------------------------------------

// --- languages (P2.21) ------------------------------------------------------

const languageCode = z.enum([
  "en",
  "es",
  "fr",
  "de",
  "pt",
  "it",
  "nl",
  "hi",
  "ja",
  "zh",
  "ar",
  // P2 spec 10.
  "mr",
  "gu",
  "bn",
  "ta",
  "te",
  "kn",
  "ml",
  "pa",
  "ur",
  "he",
]);
const translatedText = (max: number) => safeText(max).optional();

export const TranslationV1 = z.object({
  meta: z
    .object({ title: translatedText(200), description: translatedText(2000) })
    .optional(),
  questions: z
    .record(
      stableId,
      z.object({
        label: translatedText(1000),
        description: translatedText(2000),
        placeholder: translatedText(200),
        buttonLabel: translatedText(100),
        yesLabel: translatedText(50),
        noLabel: translatedText(50),
        options: z.record(stableId, safeText(500)).optional(),
        /** Matrix rows and columns, by their ids. */
        rows: z.record(stableId, safeText(300)).optional(),
        columns: z.record(stableId, safeText(300)).optional(),
        /** Every other piece of text in the question, by its path
         * ("settings.otherLabel", "blocks.b2.text"): see
         * translation-paths.ts (P2 spec 10). */
        fields: z
          .record(z.string().regex(/^[A-Za-z0-9_.-]{1,150}$/), safeText(20000))
          .optional(),
      }),
    )
    .optional(),
  endings: z
    .record(
      stableId,
      z.object({
        title: translatedText(200),
        description: translatedText(2000),
        buttonLabel: translatedText(100),
      }),
    )
    .optional(),
  /** Outcome quizzes (P3 spec 56): each outcome's name and description,
   * by outcome id. */
  outcomes: z
    .record(
      stableId,
      z.object({ label: translatedText(60), description: translatedText(300) }),
    )
    .optional(),
});
export type TranslationV1 = z.infer<typeof TranslationV1>;

/** An in-form A/B variant (master spec F-29): other wording (by question
 * and option id), another question order, or another layout. Applied on
 * top of the published version for the visitors a test sends to it;
 * answers, ids and logic are the original's. */
export const VariantV1 = z.object({
  id: stableId,
  name: safeText(80),
  questions: z
    .record(
      stableId,
      z.object({
        label: optionalSafeText(1000),
        description: optionalSafeText(2000),
        options: z.record(stableId, safeText(500)).optional(),
      }),
    )
    .optional(),
  /** Every question id once, welcome screen first. */
  order: z.array(stableId).max(200).optional(),
  layout: z.enum(["conversational", "classic"]).optional(),
});
export type VariantV1 = z.infer<typeof VariantV1>;

/** Questions side by side in the classic layout (P1 spec 7): two or
 * three questions next to each other in the form's order, on one page.
 * Every other question is a row of its own and isn't stored. The server
 * keeps only rows that hold (see domains/forms/rows.ts). */
export const RowV1 = z.object({
  id: stableId,
  items: z.array(stableId).min(1).max(3),
  widths: z.enum(["equal", "wide-left", "wide-right"]).default("equal"),
  /** Phones: side by side while each column fits, or always stacked. */
  phone: z.enum(["fit", "stack"]).default("fit"),
  /** Smallest column width before the row stacks. */
  minColumnPx: z.number().int().min(100).max(240).default(140),
});
export type RowV1 = z.infer<typeof RowV1>;

/** One outcome of an outcome quiz (P3 spec 56). Points refer to it by
 * its id; the key is what integrations and exports see. */
export const OutcomeV1 = z.object({
  id: stableId,
  /** `explorer`: fixed once the form has responses with it. */
  key: z
    .string()
    .regex(/^[a-z0-9_]{1,40}$/, "lower-case letters, numbers and _")
    // "none" filters responses with no clear outcome.
    .refine((k) => k !== "none", "“none” can't be an outcome's key."),
  label: safeText(60).refine((v) => v.trim().length > 0, "Give the outcome a name."),
  description: optionalSafeText(300),
  /** An emoji, or an image (the image wins). */
  emoji: z.string().max(16).optional(),
  imageUrl: webUrl.optional(),
  /** The ending it opens. Two outcomes may share one. */
  endingId: stableId.optional(),
  /** Left out of scoring, kept for the responses that have it. */
  hidden: z.boolean().optional(),
});
export type OutcomeV1 = z.infer<typeof OutcomeV1>;

export const OUTCOME_TIE_BREAKS = ["deciding", "first", "all", "random"] as const;

export const OutcomesV1 = z.object({
  /** "Outcomes" scoring. Off: the outcomes are kept (hidden) for 30 days
   * after `offSince`, then dropped. */
  on: z.boolean(),
  offSince: z.string().max(40).optional(),
  list: z
    .array(OutcomeV1)
    .max(12)
    .refine((list) => new Set(list.map((o) => o.id)).size === list.length, {
      message: "Two outcomes share the same id.",
    })
    .refine((list) => new Set(list.map((o) => o.key)).size === list.length, {
      message: "Two outcomes have the same key.",
    }),
  /** When outcomes tie: a deciding question then list order (default),
   * the one listed first, all of them, or one at random. */
  tie: z.enum(OUTCOME_TIE_BREAKS).default("deciding"),
  /** A single-choice question; among the tied outcomes, the one that
   * got the most points from it wins. */
  decidingQuestionId: stableId.optional(),
  /** "No clear outcome": a winning total under this opens the fallback
   * ending. */
  minimum: z
    .object({ total: z.number().int().min(1).max(100), endingId: stableId })
    .optional(),
  /** "Show how you scored" on the outcome's ending. */
  showScores: z.boolean().optional(),
});
export type OutcomesV1 = z.infer<typeof OutcomesV1>;

export const FormSchemaV1 = z.object({
  schemaVersion: z.literal(1),
  meta: z.object({
    title: safeText(200),
    description: optionalSafeText(2000),
    /** IANA zone for date logic ("today", "this week"); UTC when unset. */
    timezone: z.string().max(64).optional(),
    /** One question per screen (the default), or classic pages of several
     * questions split by page breaks (F-01). The logic is the same. */
    layout: z.enum(["conversational", "classic"]).optional(),
    /** A review of every answer before submitting, each with Edit
     * (F-60). Off unless switched on. */
    reviewStep: z.boolean().optional(),
    /** Choosing an answer on a single-choice question moves on by itself
     * (F-63); on unless switched off. A question can say otherwise. */
    autoAdvance: z.boolean().optional(),
    /** Polls (template library stage 3): show respondents the totals for
     * the choice questions on the ending ("after_submit"), or once the
     * form has closed ("after_close"). Unset: never. */
    liveResults: z.enum(["after_submit", "after_close"]).optional(),
    /** One completed response per browser (its visitor cookie). */
    oneResponsePerPerson: z.boolean().optional(),
    /** "Made with Haikuform" on a plan that can remove it (growth
     * flywheel v1): the form's own switch, off unless set. Unset, an
     * ending switched on the older way still counts. Free plans always
     * show it; white-label never (domains/flywheel/branding.ts). */
    showBadge: z.boolean().optional(),
    /** Quizzes: the ending lists each scored question with the right
     * answer and its explanation. */
    answerReview: z.boolean().optional(),
    /** Quiz timer (P3 spec 49). Unset: no time limit. */
    quizTimer: QuizTimerV1.optional(),
    /** Where people go after any ending without its own redirect (P2.9). */
    defaultRedirect: z
      .object({
        url: webUrl.refine((v) => /^https:\/\//i.test(v), "must start with https://"),
        delaySeconds: z.number().int().min(0).max(30).default(3),
      })
      .optional(),
  }),
  theme: ThemeV1,
  endings: z.array(EndingV1).min(1).max(20),
  questions: z.array(QuestionV1).min(1).max(200),
  /** Rows of the classic layout (P1 spec 7). */
  rows: z.array(RowV1).max(100).optional(),
  /** Legacy single-question rules; still evaluated (as rules) forever. */
  logic: z.array(LogicRuleV1).max(500),
  variables: z.array(VariableV1).max(100).optional(),
  /** Named calculations (Formflow features, stage 2). */
  calculations: z
    .array(CalculationV1)
    .max(MAX_CALCULATIONS)
    .refine((list) => new Set(list.map((c) => c.id)).size === list.length, {
      message: "Two calculations share the same id.",
    })
    .optional(),
  rules: z.array(RuleV1).max(500).optional(),
  /** Outcome quizzes (P3 spec 56): "Which one are you?" */
  outcomes: OutcomesV1.optional(),
  hiddenFields: z.array(HiddenFieldV1).max(20).optional(),
  /** Ask a random few of a group of questions (logic spec phase 19). */
  pools: z.array(QuestionPoolV1).max(20).optional(),
  /** The language the form is written in, and the others it offers. */
  languages: z
    .object({ default: languageCode, others: z.array(languageCode).max(10) })
    .optional(),
  /** Text in the other languages, by stable id (P2.21). */
  translations: z.partialRecord(languageCode, TranslationV1).optional(),
  /** In-form A/B variants (F-29). */
  variants: z.array(VariantV1).max(3).optional(),
  /** Where the owner moved nodes on the Build tab's flow map
   * (Formflow features, stage 4). Builder only: never changes the
   * question order, and anything without a position is laid out
   * automatically. "Tidy up" clears it. */
  mapLayout: z
    .object({
      positions: z
        .record(
          stableId,
          z.object({
            x: z.number().finite().min(-100000).max(100000),
            y: z.number().finite().min(-100000).max(100000),
          }),
        )
        .refine((p) => Object.keys(p).length <= 400, {
          message: "Too many saved map positions.",
        }),
      updatedAt: z.string().max(40),
    })
    .optional(),
  /** Saved looks a link can pick with ?theme= (F-66). */
  themeVariants: z
    .array(ThemeVariantV1)
    .max(10)
    .refine((list) => new Set(list.map((v) => v.id)).size === list.length, {
      message: "Two link themes have the same name in the link.",
    })
    .optional(),
});
export type FormSchemaV1 = z.infer<typeof FormSchemaV1>;

export const OPTION_BEARING_TYPES = new Set<string>(OPTION_BEARING_QUESTION_TYPES);
