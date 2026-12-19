import {
  Mic,
  AlignLeft,
  AtSign,
  Calendar,
  CalendarClock,
  CircleDot,
  Clock,
  Grid3x3,
  Images,
  ListOrdered,
  MapPin,
  SeparatorHorizontal,
  Contact,
  DoorOpen,
  Gauge,
  Hash,
  Link2,
  Paperclip,
  PenLine,
  CalendarCheck,
  CalendarRange,
  CopyPlus,
  ShieldCheck,
  ShoppingCart,
  Phone,
  Quote,
  SquareCheckBig,
  SquareChevronDown,
  Star,
  TextCursorInput,
  ToggleRight,
  Calculator,
  type LucideIcon,
  SlidersHorizontal,
  SquareCheck,
  ToggleLeft,
  ListChecks,
  ListTree,
} from "lucide-react";
import { QUESTION_TYPES, type QuestionType } from "@/domains/forms/schema/question-types";
import type { QuestionV1 } from "@/domains/forms/schema/v1";

/** Question-type groups, one tint each (Part 1 §1 "Question-type icons"). */
export type QuestionGroup = "Screens" | "Text" | "Choice" | "Scale" | "Other";

export const GROUP_TINT: Record<QuestionGroup, { bg: string; fg: string }> = {
  Screens: { bg: "var(--qt-screens-bg)", fg: "var(--qt-screens-fg)" },
  Text: { bg: "var(--qt-text-bg)", fg: "var(--qt-text-fg)" },
  Choice: { bg: "var(--qt-choice-bg)", fg: "var(--qt-choice-fg)" },
  Scale: { bg: "var(--qt-scale-bg)", fg: "var(--qt-scale-fg)" },
  Other: { bg: "var(--qt-other-bg)", fg: "var(--qt-other-fg)" },
};

type TypeMeta = {
  label: string;
  icon: LucideIcon;
  group: "screen" | "answer";
  tint: QuestionGroup;
  /** One line for the Add question menu. */
  description: string;
};

export const QUESTION_TYPE_META: Record<QuestionType, TypeMeta> = {
  welcome_screen: {
    label: "Welcome screen",
    icon: DoorOpen,
    group: "screen",
    tint: "Screens",
    description: "The first thing people see",
  },
  statement: {
    label: "Statement",
    icon: Quote,
    group: "screen",
    tint: "Screens",
    description: "Text and a continue button",
  },
  short_text: {
    label: "Short text",
    icon: TextCursorInput,
    group: "answer",
    tint: "Text",
    description: "One line",
  },
  long_text: {
    label: "Long text",
    icon: AlignLeft,
    group: "answer",
    tint: "Text",
    description: "Paragraphs, grows as they type",
  },
  email: {
    label: "Email",
    icon: AtSign,
    group: "answer",
    tint: "Text",
    description: "Checked automatically",
  },
  phone: {
    label: "Phone",
    icon: Phone,
    group: "answer",
    tint: "Text",
    description: "With a country code",
  },
  url: {
    label: "Website URL",
    icon: Link2,
    group: "answer",
    tint: "Text",
    description: "Checked automatically",
  },
  number: {
    label: "Number",
    icon: Hash,
    group: "answer",
    tint: "Text",
    description: "Min, max and decimals",
  },
  contact_info: {
    label: "Contact info (lead)",
    icon: Contact,
    group: "answer",
    tint: "Text",
    description: "Name, email and phone in one step",
  },
  single_select: {
    label: "Multiple choice",
    icon: CircleDot,
    group: "answer",
    tint: "Choice",
    description: "Pick one",
  },
  multi_select: {
    label: "Checkboxes",
    icon: SquareCheckBig,
    group: "answer",
    tint: "Choice",
    description: "Pick several",
  },
  dropdown: {
    label: "Dropdown",
    icon: SquareChevronDown,
    group: "answer",
    tint: "Choice",
    description: "For long lists",
  },
  yes_no: {
    label: "Yes / No",
    icon: ToggleRight,
    group: "answer",
    tint: "Choice",
    description: "Two big buttons",
  },
  date: {
    label: "Date",
    icon: Calendar,
    group: "answer",
    tint: "Other",
    description: "With earliest and latest",
  },
  rating: {
    label: "Rating",
    icon: Star,
    group: "answer",
    tint: "Scale",
    description: "5 or 10 stars",
  },
  slider: {
    label: "Slider",
    icon: SlidersHorizontal,
    group: "answer",
    tint: "Scale",
    description: "Drag to pick a number, such as a budget",
  },
  opinion_scale: {
    label: "Opinion scale",
    icon: Gauge,
    group: "answer",
    tint: "Scale",
    description: "Numbered cells with labels",
  },
  file_upload: {
    label: "File upload",
    icon: Paperclip,
    group: "answer",
    tint: "Other",
    description: "Images and PDFs",
  },
  page_break: {
    label: "Page break",
    icon: SeparatorHorizontal,
    group: "screen",
    tint: "Screens",
    description: "Starts a new page (classic layout)",
  },
  time: {
    label: "Time",
    icon: Clock,
    group: "answer",
    tint: "Other",
    description: "12 or 24 hour, with steps",
  },
  datetime: {
    label: "Date & time",
    icon: CalendarClock,
    group: "answer",
    tint: "Other",
    description: "A moment, with its time zone",
  },
  address: {
    label: "Address",
    icon: MapPin,
    group: "answer",
    tint: "Text",
    description: "Street, city, postcode, country",
  },
  ranking: {
    label: "Ranking",
    icon: ListOrdered,
    group: "answer",
    tint: "Choice",
    description: "Put options in order",
  },
  matrix: {
    label: "Matrix",
    icon: Grid3x3,
    group: "answer",
    tint: "Choice",
    description: "Rows rated on the same columns",
  },
  signature: {
    label: "Signature",
    icon: PenLine,
    group: "answer",
    tint: "Other",
    description: "Draw or type a signature",
  },
  media: {
    label: "Video or audio",
    icon: Mic,
    group: "answer",
    tint: "Other",
    description: "Record an answer in the browser",
  },
  products: {
    label: "Products",
    icon: ShoppingCart,
    group: "answer",
    tint: "Other",
    description: "Items, prices and a total",
  },
  booking: {
    label: "Booking",
    icon: CalendarCheck,
    group: "answer",
    tint: "Other",
    description: "Pick a free time from your calendar",
  },
  date_range: {
    label: "Date range",
    icon: CalendarRange,
    group: "answer",
    tint: "Other",
    description: "A start and an end date",
  },
  repeat_group: {
    label: "Repeating group",
    icon: CopyPlus,
    group: "answer",
    tint: "Text",
    description: "The same fields, once per person or item",
  },
  consent: {
    label: "Consent",
    icon: ShieldCheck,
    group: "answer",
    tint: "Screens",
    description: "A notice to read and accept",
  },
  checkbox: {
    label: "Checkbox",
    icon: SquareCheck,
    group: "answer",
    tint: "Choice",
    description: "One box to tick, such as agreeing to rules",
  },
};

/** What the Add question menu can add: every type, plus "Picture
 * choice" — a multiple-choice question shown as image cards (F-12) —
 * and "Net Promoter Score", a 0–10 scale reported as NPS. */
export type AddKind =
  | QuestionType
  | "picture_choice"
  | "nps"
  | "summary"
  | "switch"
  | "multi_dropdown"
  | "dependent_dropdowns";

export const ADD_KIND_META: Record<AddKind, TypeMeta> = {
  ...QUESTION_TYPE_META,
  picture_choice: {
    label: "Picture choice",
    icon: Images,
    group: "answer",
    tint: "Choice",
    description: "Options with images",
  },
  nps: {
    label: "Net Promoter Score",
    icon: Gauge,
    group: "answer",
    tint: "Scale",
    description: "How likely they are to recommend you, 0–10",
  },
  switch: {
    label: "Switch",
    icon: ToggleLeft,
    group: "answer",
    tint: "Choice",
    description: "Yes or no in one tap, for add-ons",
  },
  multi_dropdown: {
    label: "Multi-select dropdown",
    icon: ListChecks,
    group: "answer",
    tint: "Choice",
    description: "Several picks from a long list, compactly",
  },
  dependent_dropdowns: {
    label: "Dependent dropdowns",
    icon: ListTree,
    group: "answer",
    tint: "Choice",
    description: "Country, state and city; or product, then model",
  },
  summary: {
    label: "Summary",
    icon: Calculator,
    group: "screen",
    tint: "Screens",
    description: "A quote or total from your calculations",
  },
};

export const ADDABLE_QUESTION_TYPES: QuestionType[] = QUESTION_TYPES.filter(
  (t) => t !== "welcome_screen",
);

/** The Add question menu's columns (Part 4). */
export const ADD_GROUPS: { name: string; types: AddKind[] }[] = [
  {
    name: "Screens",
    types: ["welcome_screen", "statement", "summary", "page_break", "consent"],
  },
  {
    name: "Text",
    types: [
      "short_text",
      "long_text",
      "email",
      "phone",
      "url",
      "number",
      "contact_info",
      "address",
      "repeat_group",
    ],
  },
  {
    name: "Choice",
    types: [
      "single_select",
      "multi_select",
      "picture_choice",
      "dropdown",
      "multi_dropdown",
      "dependent_dropdowns",
      "yes_no",
      "switch",
      "checkbox",
      "ranking",
      "matrix",
    ],
  },
  {
    name: "Scale & other",
    types: [
      "rating",
      "opinion_scale",
      "nps",
      "slider",
      "date",
      "date_range",
      "time",
      "datetime",
      "file_upload",
      "media",
      "signature",
      "products",
      "booking",
    ],
  },
];

/** A question type's icon on its group's tinted tile. */
export function TypeTile({
  type,
  size = 24,
  bordered = true,
  className,
}: {
  type: AddKind;
  size?: 20 | 22 | 24 | 30 | 34;
  /** The canvas chip draws the tile without its ink outline. */
  bordered?: boolean;
  className?: string;
}) {
  const meta = ADD_KIND_META[type];
  const Icon = meta.icon;
  const tint = GROUP_TINT[meta.tint];
  const icon = size >= 34 ? 17 : size >= 30 ? 15 : size >= 24 ? 13 : 12;
  return (
    <span
      aria-hidden
      className={`grid shrink-0 place-items-center ${bordered ? "border-ink border" : ""} ${className ?? ""}`}
      style={{
        width: size,
        height: size,
        borderRadius: size >= 30 ? (size >= 34 ? 8 : 7) : size >= 24 ? 6 : 5,
        background: tint.bg,
        color: tint.fg,
      }}
    >
      <Icon style={{ width: icon, height: icon }} strokeWidth={1.75} />
    </span>
  );
}

/** The Add question kind a question was made as: "switch" for a yes/no
 * shown as a switch, "picture_choice" for pictures… (its icon and name). */
export function addKindOf(question: QuestionV1): AddKind {
  if (
    (question.type === "single_select" || question.type === "multi_select") &&
    question.settings.layout === "pictures"
  )
    return "picture_choice";
  if (question.type === "multi_select" && question.settings.layout === "dropdown")
    return "multi_dropdown";
  if (question.type === "yes_no" && question.settings.display === "switch")
    return "switch";
  if (question.type === "opinion_scale" && question.settings.nps === true) return "nps";
  if (question.type === "statement" && question.settings.summary) return "summary";
  return question.type;
}

/** The name a question goes by in the builder: "Picture choice" for a
 * multiple-choice question shown as pictures (QA FC4-26), otherwise its
 * type's label. */
export function questionTypeLabel(question: QuestionV1): string {
  if (
    (question.type === "single_select" || question.type === "multi_select") &&
    question.settings.layout === "pictures"
  ) {
    return ADD_KIND_META.picture_choice.label;
  }
  if (question.type === "multi_select" && question.settings.layout === "dropdown")
    return ADD_KIND_META.multi_dropdown.label;
  if (question.type === "yes_no" && question.settings.display === "switch")
    return ADD_KIND_META.switch.label;
  if (question.type === "opinion_scale" && question.settings.nps === true)
    return ADD_KIND_META.nps.label;
  if (question.type === "statement" && question.settings.summary)
    return ADD_KIND_META.summary.label;
  return QUESTION_TYPE_META[question.type].label;
}

/** Types added on a date, tagged "New" in the Add question menu for 30
 * days (P1 specs 4 and 16). */
const ADDED_ON: Partial<Record<AddKind, string>> = {
  switch: "2026-12-12",
  checkbox: "2026-12-12",
  multi_dropdown: "2026-12-12",
  // P1 spec 4, the day before; it had no tag (bug list HF-79).
  slider: "2026-12-11",
};

export function isNewKind(kind: AddKind, now: Date = new Date()): boolean {
  const added = ADDED_ON[kind];
  if (!added) return false;
  const age = now.getTime() - new Date(`${added}T00:00:00Z`).getTime();
  // No lower bound: west of UTC the release day is still the day before.
  return age < 30 * 24 * 60 * 60 * 1000;
}

/** How many kinds the Add question menu offers, for its search box. */
export const ADD_KIND_COUNT = new Set(ADD_GROUPS.flatMap((g) => g.types)).size;
