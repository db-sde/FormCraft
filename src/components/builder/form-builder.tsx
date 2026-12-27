"use client";

import { endingListName } from "./logic/logic-ui";

import { checkLogic } from "./logic/check-logic";
import { questionNumbers } from "@/domains/forms/question-numbers";

import { OutcomesEditor } from "./outcomes-editor";
import { ChainDialogLoader } from "./dependent-settings";
import {
  chainQuestions,
  levelTags,
  type ChainSource,
} from "@/domains/choice-lists/builder";
import { OutcomePointsSettings } from "./outcome-points-settings";
import {
  givesPoints,
  MAX_OUTCOMES,
  POINTS_TYPES,
  prunedPoints,
  rareOutcomeWarnings,
} from "@/domains/quiz/outcomes";
import { addOutcome } from "@/domains/quiz/outcome-builder";
import { badgeSwitchOn } from "@/domains/flywheel/branding";
import { readableRecall, readableTitle } from "@/domains/logic/recall-pattern";
import type { RuleProposal } from "@/domains/ai/rule-draft";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { draftPlanWarning } from "@/domains/billing/schema-features";
import { minimumPlan, type Entitlements } from "@/domains/billing/entitlements";
import { PlanBadge } from "@/components/shared/plan-badge";
import { PlanLockPopover } from "@/components/shared/plan-lock-popover";
import { isQuizForm } from "@/domains/quiz/timer";
import { QuizTimerSettings } from "./quiz-timer-settings";
import { useArchiveForm } from "@/components/forms/use-archive-form";
import { recallChoices, unknownRecallTokens } from "@/domains/logic/recall";
import { pipeTexts } from "@/domains/logic/pipes";
import { BuilderCapabilitiesContext } from "./builder-capabilities";
import { SaveTemplateDialog } from "@/components/dashboard/save-template-dialog";
import {
  AlertTriangle,
  Check,
  ChevronRight,
  Contact,
  Ellipsis,
  Eye,
  EyeOff,
  Flag,
  GitBranch,
  Languages,
  Palette,
  Plus,
  Split,
  Trash2,
  X,
  Calculator,
  Sparkles,
  Undo2,
  Redo2,
  ChevronLeft,
  Share2,
  LayoutTemplate,
  ChevronDown,
  FlaskConical,
  History as HistoryIcon,
  MousePointer2,
} from "lucide-react";
import {
  FormSchemaV1,
  type QuestionV1,
  type EndingV1,
  type ThemeV1,
} from "@/domains/forms/schema/v1";
import type { QuestionType } from "@/domains/forms/schema/question-types";
import { sameFormSchema } from "@/domains/forms/schema/validate";
import {
  createQuestion,
  insertQuestion,
  removeQuestion,
  canDeleteQuestion,
  duplicateQuestion as duplicateQuestionAt,
  moveQuestion as moveQuestionAt,
  reorderQuestions,
  createEnding,
  canDeleteEnding,
  removeEnding,
  hasLeadCapture,
  insertLeadCapture,
  convertQuestion,
  rulesBrokenByTypeChange,
  questionsWithPlaceholders,
  pictureChoiceQuestion,
  npsQuestion,
  switchQuestion,
  multiDropdownQuestion,
  summaryQuestion,
  welcomeTakesNewName,
} from "@/domains/forms/builder";
import {
  describeSchemaProblem,
  type SchemaProblem,
} from "@/domains/forms/schema/validate";
import { toast } from "@/lib/toast";
import { notSetUpMessage } from "@/lib/not-set-up";
import { type PublishResult } from "@/app/(form)/forms/[id]/actions";
import {
  SAVE_TIMEOUT_MS,
  dropStash,
  readDraftRequest,
  saveDraftRequest,
  sendBuilderEvent,
  stashUnsaved,
  takeStash,
} from "./draft-requests";
import { QuestionList } from "./question-list";
import {
  QUESTION_TYPE_META,
  TypeTile,
  questionTypeLabel,
  type AddKind,
  addKindOf,
} from "./question-meta";
import { AddQuestionMenu } from "./add-question-menu";
import { BlockNotice, SaveBlockDialog, type BlockStatus } from "./block-controls";
import { ImportReportNotice } from "./import-report";
import { AiEditDialog } from "./ai-edit-dialog";
import type { ImportReport } from "@/domains/forms/import/report";
import { pollQuestions } from "@/domains/responses/after-submit";
import {
  SETUP_NEED_COPY,
  setupNeeds,
  type WorkspaceSetup,
} from "@/domains/templates/setup";
import {
  blockStatusAction,
  getBlockVersionAction,
  listBlocksAction,
} from "@/app/(dashboard)/blocks/actions";
import { instantiate, sameContent } from "@/domains/blocks/content";
import { SettingsPanel } from "./settings-panel";
import { EndingSettingsPanel } from "./ending-editor";
import { CHOICE_TYPES, syncCarriedOptions } from "@/domains/forms/options";
import { themeForPlan } from "@/domains/themes/fonts";
import { PhoneDesign } from "./phone-design";
import { ThemeSettingsPanel } from "./theme-settings-panel";
import type { CopilotSuggestion } from "@/domains/ai/response-analysis";
import { LogicEditor } from "./logic-editor";
import { CalculationEditor } from "./calculation-editor";
import { nanoid } from "nanoid";
import { evaluateCalculations, formatCalculation } from "@/domains/logic/calculations";
import { calculationIssues } from "@/domains/logic/calculation-issues";
import { newCalculation, testAnswers } from "@/domains/logic/calculation-builder";
import { MAX_CALCULATIONS, type CalculationV1 } from "@/domains/forms/schema/logic-model";
import { TranslationsEditor } from "./translations-editor";
import { useTranslationRun } from "./use-translation-run";
import { staleCounts } from "@/domains/forms/translation-units";
import { LANGUAGE_ENGLISH_NAMES, type LanguageCode } from "@/domains/forms/i18n";
import { confirmDialog } from "@/components/ui/confirm";
import { QuestionLogicPanel } from "./logic/question-logic-panel";
import {
  describeCondition,
  describeRule,
  numberedQuestions,
  questionKind,
  questionName,
} from "./logic/logic-ui";
import {
  allRules,
  conditionUsesQuestion,
  endingReferences,
  jumpsBrokenByReorder,
  questionReferences,
  removeEndingReferences,
  removeQuestionReferences,
  removeRules,
  detachOptionsFrom,
  rulesBrokenByOptionChange,
} from "@/domains/forms/references";
import { jumpsLeftUnset, unsetJumps, unsetJumpsTo } from "@/domains/forms/answer-jumps";
import type { QuestionLogicMarks } from "./question-list";
import { FirstQuestionCard, ReadyChecklist } from "./first-question";
import { PreviewDialog } from "./preview-dialog";
import { SaveStatus, type SaveState } from "./save-status";
import { FormTitleInput } from "./form-title-input";
import { BuilderCanvas } from "./builder-canvas";
import { NotSavedAlert, PanelHeader } from "./panel-ui";
import { FormTabs } from "@/components/forms/form-tabs";
import { ProductMark } from "@/components/app-shell/brand";
import { useProductBrand } from "@/components/app-shell/product-brand";
import { opensIn } from "@/domains/forms/schedule";
import { SharePopover } from "@/components/forms/share-popover";
import { usePublicFormUrl } from "@/components/forms/live-link-actions";
import { useMemberCan } from "@/components/shared/member-permissions";
import { PUBLISH_DENIED } from "@/domains/workspaces/permissions";
import { useRouter } from "next/navigation";
import { Button, ButtonSpinner } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogMedia,
} from "@/components/ui/alert-dialog";
import { cn } from "cn";
import { createEditHistory } from "./edit-history";
import { useMediaQuery } from "@/lib/use-media-query";
import { PhoneQuestionList } from "./phone-question-list";
import {
  revealFocusedField,
  usePhoneKeyboard,
} from "@/components/shared/use-phone-keyboard";
import { PhoneQuestionEditor } from "./phone-question-editor";
import { buildFlowGraph } from "./flow/graph";
import type { MapSelection } from "./flow/flow-map";
import { MapIssuesList, MapNodeSheet, MapRulePanel } from "./flow/map-panels";
import { BottomSheet } from "@/components/ui/bottom-sheet";
import { BuildViewSwitch, useBuildView } from "./flow/build-view";
import { PublishedSheet } from "@/components/forms/share-now";
import {
  FormPhoneHeader,
  FormPhoneStatusLine,
  FormPhoneTabs,
  type FormPhoneStatus,
} from "@/components/forms/form-phone-nav";
import { HiddenBanner, HiddenSection } from "./hidden-question";
import {
  hiddenQuestionIds,
  hidingLeavesNothing,
  LAST_SHOWN_MESSAGE,
} from "@/domains/forms/hidden-ids";
import { draftChangeCount } from "@/domains/forms/changes";
import {
  moveToOwnRow,
  normalizeRows,
  putBeside,
  questionAbove,
  rowOf,
  rowTags,
  withNormalizedRows,
} from "@/domains/forms/rows";
import { PageBoard } from "./page-board";
import { QuestionRowSection, RowLayoutPanel } from "./row-settings";
import { embedKey, embedsIn } from "@/domains/forms/embeds";
import { embedStatusAction } from "@/app/(form)/forms/[id]/asset-actions";
import { testDraftAction } from "@/app/(form)/forms/[id]/(sections)/share/actions";
import { optionPlacesAction } from "@/app/(form)/forms/[id]/actions";
import {
  BuilderLimitsContext,
  draftLimitCounts,
  type PlacesTaken,
} from "./option-limits-settings";
import { OptionLimitsProvider } from "@/components/runtime/option-limits";
import { HtmlBlocksBuilderProvider } from "./html-block-settings";
import { passableQuestion } from "@/domains/custom-code/rules";
import { useBuilderCoedit } from "./coedit/use-builder-coedit";
import { CursorLayer, FaceStack } from "./coedit/presence";
import { ConflictDialog, LockedBanner } from "./coedit/locked";
import { CommentThreads } from "./coedit/comments";
import { HistoryOverlay } from "./coedit/history";
import { MentionsBell } from "./coedit/mentions-bell";
import { deleteRefusedMessage, targetLabel } from "@/domains/coedit/rules";

type Selection =
  | { kind: "question"; id: string }
  | { kind: "ending"; id: string }
  | { kind: "theme" }
  | { kind: "logic" }
  | { kind: "languages" }
  | { kind: "calculation"; id: string }
  // Outcome quizzes (P3 spec 56).
  | { kind: "outcomes" };

// The flow map (Formflow features, stage 4) and its libraries load only
// when someone opens the Map view.
const FlowMap = dynamic(() => import("./flow/flow-map"), {
  ssr: false,
  loading: () => (
    <p className="text-muted-foreground grid h-full place-items-center text-sm">
      Drawing the map…
    </p>
  ),
});

const AUTOSAVE_DEBOUNCE_MS = 800;
const SAVE_RETRY_MS = 5000;

export type PublishInfo = {
  isPublished: boolean;
  publishedAt: string | null;
  publishedVersionNumber: number | null;
  hasUnpublishedChanges: boolean;
};

function deleteSummary(pending: {
  kind: "question" | "ending";
  ruleIds: string[];
  questionIds: string[];
  unsetIds?: string[];
}): string {
  const rules = pending.ruleIds.length;
  const ruleText = `${rules} logic rule${rules === 1 ? "" : "s"}`;
  if (pending.kind === "ending") {
    return `${ruleText} ${rules === 1 ? "goes" : "go"} to this ending. Deleting it also removes ${rules === 1 ? "that rule" : "those rules"}.`;
  }
  const parts = [
    rules > 0 ? ruleText : null,
    pending.questionIds.length > 0
      ? `${pending.questionIds.length} other question${pending.questionIds.length === 1 ? "" : "s"}`
      : null,
  ].filter(Boolean);
  const unset = pending.unsetIds?.length ?? 0;
  const keep =
    unset > 0
      ? `${unset} jump${unset === 1 ? " goes" : "s go"} to it: ${unset === 1 ? "that rule stays" : "those rules stay"}, marked to fix, until you pick a new place.`
      : "";
  if (parts.length === 0) return keep;
  return `It's used by ${parts.join(" and ")}. Deleting the question also removes what depends on it.${keep ? ` ${keep}` : ""}`;
}

/** When a save still hasn't come back, the pill says it's taking long. */
const SLOW_SAVE_MS = 15_000;

/** What a form is called until someone names it (see createFormAction). */
const UNNAMED_FORM = "Untitled form";

/** For useSyncExternalStore: nothing to subscribe to, only "has this
 * page hydrated?" (false on the server, true in the browser). */
function noSubscribe() {
  return () => {};
}

/** "Page break after question 2", or "Page break at the start". */
function pageBreakPlace(
  questions: FormSchemaV1["questions"],
  id: string,
  numbers: Map<string, number>,
): string {
  const sorted = [...questions].sort((a, b) => a.order - b.order);
  const at = sorted.findIndex((q) => q.id === id);
  for (let i = at - 1; i >= 0; i -= 1) {
    const n = numbers.get(sorted[i].id);
    if (n !== undefined) return `Page break after question ${n}`;
  }
  return "Page break at the start";
}

/** What the live version hides, from its stored schema. */
function liveHidden(published: unknown): ReadonlySet<string> {
  const questions = (published as { questions?: unknown } | null)?.questions;
  return Array.isArray(questions)
    ? hiddenQuestionIds({ questions: questions as QuestionV1[] })
    : new Set();
}

/**
 * "Test the draft" (P3 spec 55): a 24-hour test link to the saved draft,
 * opened in a new tab. The tab is opened at once, before the link is
 * made, so a popup blocker lets it through.
 */
async function testTheDraft(formId: string) {
  const tab = window.open("", "_blank");
  const result = await testDraftAction(formId);
  if (!result.ok) {
    tab?.close();
    toast.error(result.message);
    return;
  }
  const url = `/t/${result.token}`;
  if (tab) {
    tab.opener = null;
    tab.location.replace(url);
  } else {
    // A blocked popup: the link opens here instead.
    window.location.assign(new URL(url, window.location.origin).href);
  }
}

/** Co-editing (P3 spec 50): the panel's banner when someone else is
 * editing what it shows. */
function PanelLockBanner({
  cb,
  coedit,
  schema,
}: {
  cb: ReturnType<typeof useBuilderCoedit>;
  coedit: ReturnType<typeof useBuilderCoedit>["coedit"];
  schema: FormSchemaV1;
}) {
  const lock = cb.panelLock;
  const target = cb.panelTarget;
  if (!lock || !target) return null;
  const bundle = cb.commentsBundle;
  return (
    <LockedBanner
      holder={lock.name}
      colour={coedit.people.find((p) => p.userId === lock.userId)?.colour ?? "#5A6B1F"}
      what={target.startsWith("q:") ? "this question" : targetLabel(target, schema)}
      asking={cb.asking === target}
      canAsk={lock.target !== "*"}
      onComment={
        bundle && !bundle.gate
          ? () => cb.commentsRef.current?.querySelector("textarea")?.focus()
          : undefined
      }
      onAsk={() => void cb.askToEdit(target)}
    />
  );
}

export function FormBuilder({
  formTitle,
  workspaceId,
  formId,
  repeatQuestionId,
  slug,
  draftVersionId,
  initialRevision,
  initialSchema,
  archived = false,
  initialPlanWarning = null,
  entitlements,
  usedOutcomeKeys = [],
  initialPublishInfo,
  publishedSchema,
  onPublish,
  onUnpublish,
  onRename,
  addLeadCaptureOnOpen = false,
  openPreviewOnLoad = false,
  selectQuestionOnOpen,
  aiEnabled = false,
  placesAvailable = false,
  emailCodesAvailable = false,
  onProposeRule,
  onReviewForm,
  brandingRemovable = true,
  customFonts = true,
  multilingual = true,
  importReport = null,
  onDismissImportReport,
  onProposeEdit,
  responseCount = 0,
  initialPane,
  workspaceSetup,
  opensAt = null,
  takesPayment = false,
}: {
  /** The form takes payment: limits per option can hold places while
   * paying (P2 spec 12). */
  takesPayment?: boolean;
  /** A set opening time still ahead (P1 spec 5): the pill shows when. */
  opensAt?: string | null;
  /** What the workspace has set up: a form with a Products or Booking
   * question asks to connect what's missing (library README §5). */
  workspaceSetup?: WorkspaceSetup;
  /** Completed responses, for the phone tab bar (phone fixes P1-3). */
  responseCount?: number;
  /** `?pane=design`, from the phone tab bar: opens Design. */
  initialPane?: string;
  /** "Edit with AI" (F-23): a reviewable change set for this draft. */
  onProposeEdit?: (
    formId: string,
    instruction: string,
    schema: FormSchemaV1,
  ) => Promise<
    | { ok: true; schema: FormSchemaV1; changes: string[]; summary: string }
    | { ok: false; message: string }
  >;
  /** What an import from a public link brought over (F-05), until
   * dismissed. */
  importReport?: ImportReport | null;
  onDismissImportReport?: (formId: string) => Promise<void>;
  /** The plan shows more than one language on the live form. */
  multilingual?: boolean;
  /** The plan allows switching off the "Made with Haikuform" badge. */
  brandingRemovable?: boolean;
  /** The plan includes paid and uploaded fonts. */
  customFonts?: boolean;
  /** AI is configured on the server ("Describe a rule"). */
  aiEnabled?: boolean;
  /** Address suggestions need a Google Places key on the server. */
  placesAvailable?: boolean;
  /** Email codes can be sent (roadmap #8). */
  emailCodesAvailable?: boolean;
  onProposeRule?: (
    formId: string,
    instruction: string,
    schema: FormSchemaV1,
  ) => Promise<{ ok: true; proposal: RuleProposal } | { ok: false; message: string }>;
  /** Copilot review of the whole form (P3.2). */
  onReviewForm?: (
    formId: string,
    schema: FormSchemaV1,
  ) => Promise<
    { ok: true; suggestions: CopilotSuggestion[] } | { ok: false; message: string }
  >;
  /** Opened from a dashboard "Preview" (`?preview=1`). */
  openPreviewOnLoad?: boolean;
  /** Opened from "Edit question" on the responses summary (`?question=`). */
  selectQuestionOnOpen?: string;
  /** Opened from "Add lead capture" elsewhere (`?leadCapture=1`). */
  addLeadCaptureOnOpen?: boolean;
  formTitle: string;
  workspaceId: string;
  formId: string;
  /** Duplicate blocking matches on this question (P1 spec 8): hiding
   * it is warned about. */
  repeatQuestionId?: string;
  slug: string;
  appUrl: string;
  draftVersionId: string;
  initialRevision: number;
  initialSchema: FormSchemaV1;
  /** The form is archived: it can't be published until it's restored
   * (QA FC17-01). */
  archived?: boolean;
  /** Paid features in the draft its plan lacks (see draftPlanWarning). */
  initialPlanWarning?: string | null;
  /** The workspace's plan, to recheck that as the form changes. */
  entitlements?: Entitlements;
  /** Outcome quizzes (P3 spec 56): outcome keys responses have, which
   * can't change or be deleted. */
  usedOutcomeKeys?: string[];
  initialPublishInfo: PublishInfo;
  /** What respondents see now (null before the first publish). */
  publishedSchema?: unknown;
  onPublish: (formId: string) => Promise<PublishResult>;
  onUnpublish: (formId: string) => Promise<{ ok: true } | { ok: false; message: string }>;
  onRename: (
    formId: string,
    title: string,
  ) => Promise<
    { ok: true; title: string; slug?: string } | { ok: false; message: string }
  >;
}) {
  // Arriving via "Add lead capture" inserts the block straight away (it
  // autosaves like any other edit) and selects it.
  const productName = useProductBrand().name;
  const [opening] = useState(() => {
    if (addLeadCaptureOnOpen && !hasLeadCapture(initialSchema.questions)) {
      const { questions, id } = insertLeadCapture(initialSchema.questions);
      return { schema: { ...initialSchema, questions }, selectedId: id, added: true };
    }
    const asked = initialSchema.questions.find((q) => q.id === selectQuestionOnOpen);
    return {
      schema: initialSchema,
      selectedId: asked?.id ?? initialSchema.questions[0]?.id,
      added: false,
    };
  });
  // Co-editing (P3 spec 50): says no to an edit of a part someone else
  // is editing (or to any edit while viewing). Set once co-editing joins.
  const editGuardRef = useRef<
    ((current: FormSchemaV1, next: FormSchemaV1) => boolean) | null
  >(null);
  const [schema, setRawSchema] = useState(opening.schema);
  // Every edit goes through here, so carried-forward options always
  // match the question they come from (domains/forms/options.ts).
  const setSchema = useCallback(
    (update: FormSchemaV1 | ((current: FormSchemaV1) => FormSchemaV1)) => {
      // Rows that no longer hold go (P1 spec 7): a question moved off its
      // row's page or between its neighbours leaves it.
      setRawSchema((current) => {
        const next = withNormalizedRows(
          syncCarriedOptions(typeof update === "function" ? update(current) : update),
        );
        // Co-editing (P3 spec 50): a part someone else is editing (or the
        // whole form, while viewing) stays as it is.
        return editGuardRef.current?.(current, next) ? current : next;
      });
      // Not "Saved" while an edit waits to be sent (QA FC18-04): Publish
      // pressed then looked safe when it wasn't.
      setSaveState((state) => (state === "saved" || state === "idle" ? "saving" : state));
    },
    [],
  );
  // AI translation (P2 spec 10): kept here, so a run carries on whatever
  // the builder shows.
  const translationRun = useTranslationRun(
    formId,
    setSchema,
    (schema.languages?.others.length ?? 0) > 0,
  );
  // Undo and redo for every kind of edit (QA FC4-22), recorded as the
  // form changes; an undo or redo itself isn't recorded.
  const [history] = useState(() => createEditHistory<FormSchemaV1>());
  const historyCounts = useSyncExternalStore(
    history.subscribe,
    history.snapshot,
    () => "0:0",
  );
  const [undoCount, redoCount] = historyCounts.split(":").map(Number);
  const recordedSchemaRef = useRef(opening.schema);
  const travellingRef = useRef(false);
  // A teammate's change (P3 spec 50) isn't this person's step to undo.
  const remoteRef = useRef(false);
  useEffect(() => {
    if (schema === recordedSchemaRef.current) return;
    const previous = recordedSchemaRef.current;
    recordedSchemaRef.current = schema;
    if (travellingRef.current) {
      travellingRef.current = false;
      return;
    }
    if (remoteRef.current) {
      remoteRef.current = false;
      return;
    }
    // A change that leaves the form as it was isn't a step: Undo would
    // seem to do nothing (QA FC15-23).
    if (sameFormSchema(previous, schema)) return;
    // Adding, removing or moving a question or ending is always its own
    // step, so Undo takes it back on its own.
    history.record(previous, Date.now(), structureOf(previous) !== structureOf(schema));
  }, [schema, history]);
  function travel(direction: "undo" | "redo") {
    const target = direction === "undo" ? history.undo(schema) : history.redo(schema);
    if (!target) return;
    travellingRef.current = true;
    setSchema(target);
  }
  const travelRef = useRef(travel);
  useEffect(() => {
    travelRef.current = travel;
  });
  // Ctrl/Cmd+Z and Ctrl/Cmd+Shift+Z (or Ctrl+Y), outside text fields:
  // inside one, the browser's own undo for the typing stays.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (!(e.metaKey || e.ctrlKey) || e.altKey) return;
      const key = e.key.toLowerCase();
      if (key !== "z" && key !== "y") return;
      const target = e.target as HTMLElement | null;
      if (
        target?.closest("input, textarea, select, [contenteditable='true']") ||
        target?.isContentEditable
      )
        return;
      e.preventDefault();
      travelRef.current(key === "y" || e.shiftKey ? "redo" : "undo");
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  const [publishInfo, setPublishInfo] = useState(initialPublishInfo);
  // The live version, so an edit undone (a setting turned on and back
  // off) doesn't leave "Publish changes" asking for a publish (QA FC11-06).
  const publishedSchemaRef = useRef<unknown>(publishedSchema ?? null);
  // The same, for rendering: what the live form hides (P1 spec 10).
  const [liveSchema, setLiveSchema] = useState<unknown>(publishedSchema ?? null);
  const [publishing, setPublishing] = useState(false);
  // Publish waits for the editor to be ready: a click before the page
  // has hydrated did nothing at all (QA FC4-24).
  const ready = useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );
  const [previewOpen, setPreviewOpen] = useState(openPreviewOnLoad);
  // Setup banners the creator closed (they come back on the next visit).
  const [closedNeeds, setClosedNeeds] = useState<string[]>([]);
  const [pendingTypeChange, setPendingTypeChange] = useState<{
    question: QuestionV1;
    to: QuestionType;
    lossy: boolean;
    brokenRuleIds: string[];
  } | null>(null);
  // A link can open a panel (bug list HF-76): ?pane= or ?panel=, with
  // "design" or "theme" for Design, "logic", "languages".
  const [selection, setSelection] = useState<Selection>(
    initialPane === "design"
      ? { kind: "theme" }
      : initialPane === "logic"
        ? { kind: "logic" }
        : initialPane === "languages"
          ? { kind: "languages" }
          : { kind: "question", id: opening.selectedId },
  );
  // On a phone (below 1024px, phone fixes P1-3) the builder is one list:
  // a question opens in place there. "More settings", an ending, Logic
  // and Languages open full screen over it, and Design is its own tab.
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [mobilePane, setMobilePane] = useState<
    "questions" | "edit" | "settings" | "design"
  >(initialPane === "design" ? "design" : "questions");
  const narrow = useMediaQuery("(max-width: 1023px)");
  // Phone typing fix (8 Dec 2026): the keyboard is up.
  const keyboardOpen = usePhoneKeyboard(narrow);
  // List or Map on the Build tab (Formflow features, stage 4), remembered
  // per form in this browser.
  const [buildView, setBuildView] = useBuildView(formId);
  // What the map's right panel shows: the selected question or ending
  // ("item"), a rule, or nothing.
  const [mapPanel, setMapPanel] = useState<null | "item" | { rule: string }>(null);
  // The page view's Row settings, open for the selected question's row
  // (P1 spec 7).
  const [rowPanelOpen, setRowPanelOpen] = useState(false);
  const [mapIssuesOpen, setMapIssuesOpen] = useState(false);
  const [mapFocus, setMapFocus] = useState<{ id: string; tick: number } | null>(null);
  const [mapSheetNode, setMapSheetNode] = useState<string | null>(null);
  const [logicRequest, setLogicRequest] = useState<{
    kind: "focus" | "add" | "check";
    id: string;
    tick: number;
  } | null>(null);
  // Design on a phone (P1-5) is a live preview with the common settings;
  // "Logo, background and custom CSS" opens the full panel over it.
  const [designMore, setDesignMore] = useState(false);
  if (designMore && mobilePane !== "design") setDesignMore(false);
  // The question the phone Design preview shows: the last one opened.
  const [previewQuestionId, setPreviewQuestionId] = useState<string | null>(null);
  if (selection.kind === "question" && selection.id !== previewQuestionId) {
    setPreviewQuestionId(selection.id);
  }
  // The phone list opens with every card closed, unless a question was
  // asked for (`?question=`, a lead capture just added).
  const [phoneCardOpen, setPhoneCardOpen] = useState(
    () => Boolean(selectQuestionOnOpen) || opening.added,
  );
  // On a phone a calculation opens in a bottom sheet over the list,
  // with Done (Formflow calc-m1; QA NF26-12).
  const [calcSheetOpen, setCalcSheetOpen] = useState(false);
  // Compared with the last selection rather than a "first run" flag, so
  // the effect running twice in development changes nothing.
  const lastSelectionRef = useRef(selection);
  useEffect(() => {
    if (lastSelectionRef.current === selection) return;
    lastSelectionRef.current = selection;
    // On a phone a calculation opens in a sheet over the list.
    const inSheet = selection.kind === "calculation" && narrow;
    setPhoneCardOpen(true);
    setCalcSheetOpen(inSheet);
    setMobilePane(
      selection.kind === "question" || inSheet
        ? "questions"
        : selection.kind === "theme"
          ? "design"
          : "edit",
    );
  }, [selection, narrow]);
  function calculationEditor(calcId: string, phone: boolean) {
    return (
      <CalculationEditor
        phone={phone}
        schema={schema}
        calcId={calcId}
        editedTests={editedTests}
        onEditTests={setEditedTests}
        onChange={updateCalculation}
        onReplace={(next, undoMessage) => {
          const before = schema;
          setSchema(next);
          const nextCalc = next.calculations?.[0];
          const firstQuestion = next.questions.find((q) => q.type !== "welcome_screen");
          setSelection(
            nextCalc
              ? { kind: "calculation", id: nextCalc.id }
              : firstQuestion
                ? { kind: "question", id: firstQuestion.id }
                : { kind: "theme" },
          );
          announceWithUndo(undoMessage, before, next);
        }}
        onSelectQuestion={(id) => setSelection({ kind: "question", id })}
        onSelectCalculation={(id) => setSelection({ kind: "calculation", id })}
      />
    );
  }
  // The question whose text takes focus (selected) when it reaches the
  // stage: one just added or duplicated, so typing names it right away.
  // A form nobody has named yet opens with its title selected.
  const [focusLabelId, setFocusLabelId] = useState<string | null>(() => {
    const welcome = initialSchema.questions.find((q) => q.type === "welcome_screen");
    return formTitle === UNNAMED_FORM && welcome?.label === formTitle ? welcome.id : null;
  });
  // The form's name (top bar, dashboard) and the welcome screen's title
  // are separate (QA FC5-17). The one exception: a form nobody has named
  // yet is named by typing its welcome title, for that first session.
  const [formName, setFormName] = useState(formTitle);
  // The public link: until a form is first published it follows the name.
  const [liveSlug, setLiveSlug] = useState(slug);
  const formUrlOf = usePublicFormUrl();
  const mayPublish = useMemberCan("publish");
  const maySeeResponses = useMemberCan("view_responses");
  const nameLinkedRef = useRef(formTitle.trim() === UNNAMED_FORM);
  const renameTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const renameInFlightRef = useRef<Promise<unknown>>(Promise.resolve());
  const clearFocusLabel = useCallback(() => setFocusLabelId(null), []);
  const router = useRouter();
  const announcedLeadCaptureRef = useRef(false);

  useEffect(() => {
    if (!opening.added || announcedLeadCaptureRef.current) return;
    announcedLeadCaptureRef.current = true;
    toast.success("Lead capture added", {
      description: "It sits before your last question — adjust the fields on the right.",
    });
    router.replace(`/forms/${formId}`);
  }, [opening.added, router, formId]);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  // Each completed draft save, so a changed HTML block reloads (P2 spec 7).
  const [savedCount, setSavedCount] = useState(0);
  // Shared blocks this form uses (F-09): their latest versions, so the
  // builder can offer updates.
  const [blockStatus, setBlockStatus] = useState<Map<string, BlockStatus>>(new Map());
  const blockKey = [
    ...new Set(schema.questions.map((q) => q.block?.id).filter(Boolean) as string[]),
  ]
    .sort()
    .join(",");
  useEffect(() => {
    if (!blockKey) return;
    let cancelled = false;
    void blockStatusAction(blockKey.split(",")).then((list) => {
      if (!cancelled) setBlockStatus(new Map(list.map((b) => [b.id, b])));
    });
    return () => {
      cancelled = true;
    };
  }, [blockKey]);
  const [savingBlockFrom, setSavingBlockFrom] = useState<string | null>(null);
  const lockedToastRef = useRef<string | null>(null);

  /** Inserts the latest version of a library block after the selection. */
  async function handleAddBlock(blockId: string) {
    const result = await getBlockVersionAction(blockId);
    if (!result.ok) {
      toast.error("Couldn't add the block.", { description: result.message });
      return;
    }
    const copies = instantiate(
      { id: blockId, version: result.version },
      result.questions,
    );
    track("question_added", "block");
    setSchema((s) => {
      // At the end, like every add from the menu under the list (HF-71).
      let questions = s.questions;
      let at = questions.length;
      for (const copy of copies) questions = insertQuestion(questions, copy, at++);
      return { ...s, questions };
    });
    if (copies[0]) setSelection({ kind: "question", id: copies[0].id });
  }

  const [confirmIssues, setConfirmIssues] = useState(false);
  const [welcomeOpened, setWelcomeOpened] = useState(false);
  const [pendingDelete, setPendingDelete] = useState<
    | {
        kind: "question";
        id: string;
        label: string;
        ruleIds: string[];
        questionIds: string[];
        /** Rules that only go to it: they stay, with a jump to fix. */
        unsetIds: string[];
      }
    | {
        kind: "ending";
        id: string;
        label: string;
        ruleIds: string[];
        questionIds: string[];
      }
    | null
  >(null);

  const revisionRef = useRef(initialRevision);
  const savedSchemaRef = useRef(initialSchema);
  const latestSchemaRef = useRef(initialSchema);
  const isSavingRef = useRef(false);
  const needsResaveRef = useRef(false);
  const staleRef = useRef(false);
  // Saves whose reply never came (timed out, connection lost): one may
  // still have landed, so a "stale" answer is checked against them before
  // calling it someone else's edit (QA FC17-B01).
  const unconfirmedRef = useRef<FormSchemaV1[]>([]);
  const lastSaveCodeRef = useRef<"ok" | "stale" | "invalid" | "unknown">("ok");
  const retryTimerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [saveProblem, setSaveProblem] = useState<SchemaProblem | null>(null);
  const [savedPlanWarning, setPlanWarning] = useState<string | null>(initialPlanWarning);
  // Worked out as the form changes, so removing a paid feature clears the
  // banner at once, not when the save lands (QA FC17-23).
  const livePlanWarning = useMemo(
    () => (entitlements ? draftPlanWarning(schema, entitlements) : undefined),
    [entitlements, schema],
  );
  const planWarning = livePlanWarning === undefined ? savedPlanWarning : livePlanWarning;
  // Linked posts the checks found gone (P1 spec 13): flagged in the
  // panel. Asked again whenever the form's links change.
  const embedList = useMemo(
    () => embedsIn(schema).filter((e) => e.embedId !== ""),
    [schema],
  );
  const embedSignature = embedList.map((e) => embedKey(e.provider, e.embedId)).join(" ");
  const [unavailableEmbeds, setUnavailableEmbeds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  useEffect(() => {
    if (!embedSignature) return;
    let cancelled = false;
    const items = embedSignature.split(" ").map((key) => {
      const i = key.indexOf(":");
      return { provider: key.slice(0, i), embedId: key.slice(i + 1) };
    });
    embedStatusAction(items)
      .then((keys) => {
        if (!cancelled) setUnavailableEmbeds(new Set(keys));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [embedSignature]);

  useEffect(() => () => clearTimeout(retryTimerRef.current), []);
  // Back online (a phone leaving a tunnel, F-52): save what's waiting now
  // rather than at the next retry.
  useEffect(() => {
    function onOnline() {
      if (latestSchemaRef.current !== savedSchemaRef.current) {
        void performSaveRef.current(latestSchemaRef.current);
      }
    }
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, []);

  // Leaving with edits that haven't reached the server — still in the
  // autosave debounce, mid-save, failing, or invalid — must not be
  // silent (PRD §3.2). Closing/reloading the tab gets the browser's
  // "leave site?" prompt; navigating within the app flushes the save
  // on the way out instead.
  useEffect(() => {
    const unsaved = () =>
      !staleRef.current &&
      (isSavingRef.current || latestSchemaRef.current !== savedSchemaRef.current);
    function onBeforeUnload(event: BeforeUnloadEvent) {
      if (!unsaved()) return;
      event.preventDefault();
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      if (unsaved()) void performSaveRef.current(latestSchemaRef.current);
    };
  }, []);

  // On opening: a page restored by Back can hold an older draft than the
  // server has, and its first save would then be refused as "edited
  // elsewhere" (QA FC17-B01). Take the stored one if nothing's been
  // edited here yet. Then offer back edits a stale tab couldn't save.
  useEffect(() => {
    let cancelled = false;
    const opened = latestSchemaRef.current;
    void readDraftRequest(formId, draftVersionId).then((stored) => {
      if (cancelled || !stored || stored.revision <= revisionRef.current) return;
      if (latestSchemaRef.current !== opened || isSavingRef.current) return;
      const parsed = FormSchemaV1.safeParse(stored.schema);
      if (!parsed.success) return;
      revisionRef.current = stored.revision;
      savedSchemaRef.current = parsed.data;
      setRawSchema(parsed.data);
    });
    const stash = takeStash(formId);
    if (stash && !sameFormSchema(stash.schema, opened)) {
      const parsed = FormSchemaV1.safeParse(stash.schema);
      if (parsed.success) {
        toast("Restore your unsaved changes?", {
          description:
            "This form changed somewhere else before your last edits here could be saved.",
          duration: Infinity,
          action: {
            label: "Restore",
            onClick: () => {
              dropStash(formId);
              setSchema(parsed.data);
            },
          },
          cancel: { label: "Discard", onClick: () => dropStash(formId) },
        });
      } else dropStash(formId);
    } else if (stash) dropStash(formId);
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  latestSchemaRef.current = schema;

  // Co-editing (P3 spec 50): faces, cursors, locks, comments, history,
  // and saves as commands merged on the server.
  const cb = useBuilderCoedit({
    formId,
    draftVersionId,
    selection,
    revisionRef,
    savedSchemaRef,
    latestSchemaRef,
    isSavingRef,
    remoteRef,
    editGuardRef,
    setRawSchema,
    setSaveState,
    history,
    flushPendingSave: () => flushPendingSave(),
  });
  const coedit = cb.coedit;
  const coeditRef = cb.coeditRef;

  async function performSave(schemaToSave: FormSchemaV1) {
    if (staleRef.current) {
      // Edits made after the conflict are kept too, for after the reload.
      stashUnsaved(formId, schemaToSave);
      return;
    }
    if (isSavingRef.current) {
      needsResaveRef.current = true;
      return;
    }
    clearTimeout(retryTimerRef.current);

    // The same content as what's saved, in a new object (a panel filling
    // in its defaults, say): nothing to send — and nothing new to publish,
    // so a just-published form doesn't show "Unpublished changes".
    if (JSON.stringify(schemaToSave) === JSON.stringify(savedSchemaRef.current)) {
      savedSchemaRef.current = schemaToSave;
      setSaveState("saved");
      return;
    }

    // An invalid draft (e.g. min > max) would only bounce off the server
    // with a structural error, so explain it here and wait for the next
    // edit instead of sending it.
    const problem = describeSchemaProblem(schemaToSave);
    if (problem) {
      setSaveProblem(problem);
      setSaveState("invalid");
      return;
    }
    setSaveProblem(null);

    isSavingRef.current = true;
    setSaveState("saving");

    // Slow, not lost: after a while say so. Not retried meanwhile, since
    // the first save may still land (a second would then look stale).
    const slowTimer = setTimeout(() => setSaveState("slow"), SLOW_SAVE_MS);
    // Never throws: a lost connection or a timeout is "unknown" (retried).
    let result: Awaited<ReturnType<typeof saveDraftRequest>>;
    if (coeditRef.current.usesCommands) {
      // Co-editing (P3 spec 50): merged on the server, part by part.
      const sent = await cb.saveAsCommands(schemaToSave);
      result = sent.result;
      schemaToSave = sent.saved;
    } else {
      result = await saveDraftRequest(
        formId,
        draftVersionId,
        revisionRef.current,
        schemaToSave,
      );
    }
    clearTimeout(slowTimer);

    // "Stale", but what's stored is a save of ours whose reply was lost:
    // carry on from it rather than stopping as if edited elsewhere.
    if (!result.ok && result.code === "stale" && result.current) {
      const stored = result.current;
      const ours = [schemaToSave, ...unconfirmedRef.current].find((sent) =>
        sameFormSchema(sent, stored.schema),
      );
      if (ours) {
        revisionRef.current = stored.revision;
        result = { ok: true, revision: stored.revision };
        // What landed may be an older copy than this one: send the newest.
        if (ours !== latestSchemaRef.current) needsResaveRef.current = true;
        schemaToSave = ours;
      } else if (sameFormSchema(savedSchemaRef.current, stored.schema)) {
        // The content is what this tab last saved: only the revision moved
        // (a save this page sent as it was left, say). Nobody's edit is in
        // the way, so send ours again on the stored revision.
        revisionRef.current = stored.revision;
        isSavingRef.current = false;
        void performSave(latestSchemaRef.current);
        return;
      }
    }
    lastSaveCodeRef.current = result.ok ? "ok" : result.code;

    if (result.ok) {
      unconfirmedRef.current = [];
      revisionRef.current = result.revision;
      savedSchemaRef.current = schemaToSave;
      setSaveState("saved");
      setSavedCount((n) => n + 1);
      if (result.planWarning !== undefined) setPlanWarning(result.planWarning);
      setPublishInfo((p) =>
        p.isPublished
          ? {
              ...p,
              hasUnpublishedChanges: !sameFormSchema(
                publishedSchemaRef.current,
                schemaToSave,
              ),
            }
          : p,
      );
    } else if (result.code === "stale") {
      staleRef.current = true;
      // Kept in this browser and offered back after the reload, so the
      // edit isn't lost (QA FC17-B01).
      stashUnsaved(formId, latestSchemaRef.current);
      setSaveState("stale");
    } else if (result.code === "invalid") {
      // The client check passed but the server disagreed — retrying the
      // same content can't help, so wait for the next edit.
      setSaveProblem({
        message: "Some settings are invalid. Check your recent changes.",
      });
      setSaveState("invalid");
    } else {
      unconfirmedRef.current = [schemaToSave, ...unconfirmedRef.current].slice(0, 5);
      setSaveState("error");
      retryTimerRef.current = setTimeout(() => {
        if (latestSchemaRef.current !== savedSchemaRef.current) {
          void performSave(latestSchemaRef.current);
        }
      }, SAVE_RETRY_MS);
    }

    isSavingRef.current = false;
    if (needsResaveRef.current) {
      needsResaveRef.current = false;
      void performSave(latestSchemaRef.current);
    }
    // A teammate's change came in while this save was out.
    cb.afterSave();
  }

  const performSaveRef = useRef(performSave);
  useEffect(() => {
    performSaveRef.current = performSave;
  });

  useEffect(() => {
    if (schema === savedSchemaRef.current) return;
    if (staleRef.current) {
      stashUnsaved(formId, schema);
      return;
    }
    const timer = setTimeout(() => void performSave(schema), AUTOSAVE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [schema]);

  /** Edits from the canvas and settings: a shared block's copy keeps its
   * content (F-09) — only the form's own parts may change. */
  function updateQuestionChecked(next: QuestionV1) {
    const current = schema.questions.find((q) => q.id === next.id);
    if (current?.block && !sameContent(current, next)) {
      if (lockedToastRef.current !== next.id) {
        lockedToastRef.current = next.id;
        toast("This question comes from a shared block", {
          description: "Edit the block itself, or detach it to change it here.",
        });
      }
      return;
    }
    updateQuestion(next);
  }

  function updateQuestion(changed: QuestionV1) {
    // An outcome quiz (P3 spec 56): a deleted option's points go with it.
    let next = changed;
    if (next.outcomePoints) {
      const pruned = prunedPoints(
        next,
        new Set((schema.outcomes?.list ?? []).map((o) => o.id)),
      );
      if (JSON.stringify(pruned) !== JSON.stringify(next.outcomePoints))
        next = { ...next, outcomePoints: pruned } as QuestionV1;
    }
    // Deleting an option a logic rule checks would leave the rule
    // pointing at nothing, so those rules go with it (and we say so).
    const remaining = (next.settings as { options?: { id: string }[] }).options;
    const removed = remaining
      ? rulesBrokenByOptionChange(schema, next.id, new Set(remaining.map((o) => o.id)))
      : [];
    if (removed.length > 0) {
      toast(
        removed.length === 1
          ? "1 logic rule removed"
          : `${removed.length} logic rules removed`,
        { description: "They checked an option you just deleted." },
      );
      setSchema((s) =>
        removeRules(
          { ...s, questions: s.questions.map((q) => (q.id === next.id ? next : q)) },
          removed,
        ),
      );
      return;
    }
    const title = next.type === "welcome_screen" ? next.label.trim().slice(0, 200) : "";
    const followsTitle = nameLinkedRef.current && title !== "" && title !== formName;
    if (followsTitle) {
      setFormName(title);
      if (renameTimerRef.current) clearTimeout(renameTimerRef.current);
      renameTimerRef.current = setTimeout(
        () =>
          void onRename(formId, title).then((r) => {
            if (r.ok && r.slug) setLiveSlug(r.slug);
          }),
        600,
      );
    }
    setSchema((s) => ({
      ...s,
      ...(followsTitle ? { meta: { ...s.meta, title } } : {}),
      questions: s.questions.map((q) => (q.id === next.id ? next : q)),
    }));
  }

  function updateEnding(next: EndingV1) {
    setSchema((s) => ({
      ...s,
      endings: s.endings.map((e) => (e.id === next.id ? next : e)),
    }));
  }

  function updateTheme(next: ThemeV1 | ((current: ThemeV1) => ThemeV1)) {
    setSchema((s) => ({
      ...s,
      theme: typeof next === "function" ? next(s.theme) : next,
    }));
  }

  function updateLogic(patch: Partial<FormSchemaV1>) {
    setSchema((s) => ({ ...s, ...patch }));
  }

  /** Rules a type change would break: legacy ones the old rules decided,
   * plus any rule comparing this question's answer as a different kind. */
  function rulesBrokenByTypeChangeAll(question: QuestionV1, to: QuestionType): string[] {
    const legacy = rulesBrokenByTypeChange(
      schema.logic,
      question.id,
      question.type,
      to,
    ).map((r) => r.id);
    const converted = convertQuestion(question, to).question;
    const kindChanges = questionKind(question) !== questionKind(converted);
    const modern = kindChanges
      ? (schema.rules ?? [])
          .filter((r) => r.when && conditionUsesQuestion(r.when, question.id))
          .map((r) => r.id)
      : [];
    return [...new Set([...legacy, ...modern])];
  }

  function track(eventType: "question_added" | "form_previewed", questionType?: string) {
    sendBuilderEvent(formId, eventType, questionType);
  }

  // Dependent dropdowns (P3 spec 57): where the choices come from first.
  const [chainOpen, setChainOpen] = useState(false);
  function addChain(chain: ChainSource) {
    track("question_added", "dependent_dropdowns");
    const made = chainQuestions(
      chain,
      (order) => createQuestion("dropdown", order),
      schema.questions.length,
    );
    // At the end, like every add from the menu under the list (HF-71).
    let at = schema.questions.length;
    setSchema((s) => {
      let questions = s.questions;
      for (const q of made) questions = insertQuestion(questions, q, at++);
      return { ...s, questions };
    });
    if (made[0]) setSelection({ kind: "question", id: made[0].id });
    setChainOpen(false);
  }

  function handleAdd(kind: AddKind) {
    if (kind === "dependent_dropdowns") return setChainOpen(true);
    track("question_added", kind);
    const question =
      kind === "picture_choice"
        ? pictureChoiceQuestion(schema.questions.length)
        : kind === "nps"
          ? npsQuestion(schema.questions.length)
          : kind === "switch"
            ? switchQuestion(schema.questions.length)
            : kind === "multi_dropdown"
              ? multiDropdownQuestion(schema.questions.length)
              : kind === "summary"
                ? summaryQuestion(schema.questions.length, schema.calculations ?? [])
                : createQuestion(kind, schema.questions.length);
    // A new phone question saves no country: each respondent starts on
    // their own (retest HF-68; the creator's used to be saved).
    // The mail-server check starts on where the plan has it (Pro and up,
    // bug list HF-12); below it there's nothing to switch on.
    if (question.type === "email" && (entitlements?.lead_checks ?? false)) {
      question.settings = {
        ...question.settings,
        checks: { ...question.settings.checks, mx: true },
      };
    }
    // "Add question" sits under the list, so what it adds goes at the
    // end of the list whatever is selected (bug list HF-71; it went after
    // the selected question, so above the last one). Endings are kept
    // apart from questions, so they never shift this.
    setSchema((s) => ({
      ...s,
      questions: insertQuestion(s.questions, question, s.questions.length),
    }));
    setSelection({ kind: "question", id: question.id });
    setFocusLabelId(question.id);
  }

  function applyTypeChange(question: QuestionV1, to: QuestionType) {
    const converted = convertQuestion(question, to).question;
    const broken = rulesBrokenByTypeChangeAll(question, to);
    setSchema((s) => {
      const next = removeRules(
        {
          ...s,
          questions: s.questions.map((q) => (q.id === question.id ? converted : q)),
        },
        broken,
      );
      // No longer a choice question: anything carrying its options forward
      // keeps the options it had, as its own.
      return CHOICE_TYPES.has(to) ? next : detachOptionsFrom(next, question.id);
    });
  }

  function requestTypeChange(question: QuestionV1, to: QuestionType) {
    if (question.type === to) return;
    const { lossy } = convertQuestion(question, to);
    const brokenRuleIds = rulesBrokenByTypeChangeAll(question, to);
    if (lossy || brokenRuleIds.length > 0) {
      setPendingTypeChange({ question, to, lossy, brokenRuleIds });
    } else {
      applyTypeChange(question, to);
    }
  }

  function handleAddLeadCapture() {
    track("question_added", "contact_info");
    const { questions, id } = insertLeadCapture(schema.questions);
    setSchema((s) => ({ ...s, questions }));
    setSelection({ kind: "question", id });
  }

  function requestDeleteQuestion(id: string) {
    // Co-editing (P3 spec 50): not while someone else is editing it.
    const holder = coedit.heldByOther(`q:${id}`);
    if (holder) {
      toast.error(deleteRefusedMessage(holder.name));
      return;
    }
    const question = schema.questions.find((q) => q.id === id);
    if (!question || !canDeleteQuestion(schema.questions, id)) return;
    const unsetIds = jumpsLeftUnset(schema, id);
    const refs = questionReferences(unsetJumpsTo(schema, id), id);
    if (refs.ruleIds.length > 0 || refs.questionIds.length > 0 || unsetIds.length > 0) {
      setPendingDelete({
        kind: "question",
        id,
        label: question.label,
        ...refs,
        unsetIds,
      });
      return;
    }
    commitDeleteQuestion(id);
  }

  const [aiEditOpen, setAiEditOpen] = useState(false);
  /** An AI edit (F-23) replaces the draft like any edit (autosaved and
   * checked on save), with Undo for a while after. */
  function applyAiEdit(next: FormSchemaV1, summary: string) {
    const before = latestSchemaRef.current;
    const selectionBefore = selection;
    setSchema(next);
    toast(summary || "Changes applied", {
      duration: 10000,
      action: {
        label: "Undo",
        onClick: () => {
          if (latestSchemaRef.current !== next) {
            toast.error("Couldn't undo", {
              description: "The form has changed since. Use version history instead.",
            });
            return;
          }
          setSchema(before);
          setSelection(selectionBefore);
        },
      },
    });
  }

  /** A delete can be taken back for a few seconds: Undo puts the form
   * back exactly as it was — the item, its place and any logic that went
   * with it — unless it has been edited again since. */
  function offerUndo(what: string, before: FormSchemaV1, after: FormSchemaV1) {
    announceWithUndo(`${what} deleted`, before, after);
  }

  /** The phone menu's "Put beside the question above" and "Move to its
   * own row" (P1 spec 7), in the classic layout. */
  function phoneRowActions(id: string) {
    if (schema.meta.layout !== "classic") return undefined;
    const above = questionAbove(schema, id);
    const inRow = rowOf(normalizeRows(schema.questions, schema.rows), id);
    if (!above && !inRow) return undefined;
    const label = (qid: string) =>
      schema.questions.find((q) => q.id === qid)?.label.trim() || "Untitled";
    return {
      besideAbove: above
        ? () => {
            const next = putBeside(schema, id, above, "right");
            if (next) {
              setSchema(next);
              announceWithUndo(`Put beside “${label(above)}”.`, schema, next);
            }
          }
        : undefined,
      ownRow: inRow
        ? () => {
            const next = moveToOwnRow(schema, id);
            setSchema(next);
            announceWithUndo("Moved to its own row.", schema, next);
          }
        : undefined,
    };
  }

  function announceWithUndo(message: string, before: FormSchemaV1, after: FormSchemaV1) {
    const selectionBefore = selection;
    toast(message, {
      duration: 8000,
      action: {
        label: "Undo",
        onClick: () => {
          if (latestSchemaRef.current !== after) {
            toast.error("Couldn't undo", {
              description: "The form has changed since. Add it again instead.",
            });
            return;
          }
          setSchema(before);
          setSelection(selectionBefore);
        },
      },
    });
  }

  function commitDeleteQuestion(id: string) {
    const question = schema.questions.find((q) => q.id === id);
    // A block's copy goes with the rest of its insertion: a form holds
    // all of a block version's questions or none (F-09).
    const group = question?.block
      ? schema.questions.filter((q) => q.block?.instance === question.block!.instance)
      : question
        ? [question]
        : [];
    let after: FormSchemaV1 = schema;
    for (const q of group) {
      const kept = unsetJumpsTo(after, q.id);
      after = removeQuestionReferences(
        { ...kept, questions: removeQuestion(kept.questions, q.id) },
        q.id,
      );
    }
    if (after.questions.length === 0) return;
    setSchema(after);
    offerUndo(
      question?.type === "welcome_screen"
        ? "Welcome screen"
        : question?.type === "statement"
          ? "Statement"
          : "Question",
      schema,
      after,
    );
    if (selection.kind === "question" && selection.id === id) {
      const remaining = removeQuestion(schema.questions, id);
      setSelection(
        remaining.length > 0
          ? { kind: "question", id: remaining[0].id }
          : { kind: "ending", id: schema.endings[0].id },
      );
    }
  }

  function requestDeleteEnding(id: string) {
    if (!canDeleteEnding(schema.endings, id)) return;
    const ending = schema.endings.find((e) => e.id === id);
    if (!ending) return;
    const ruleIds = endingReferences(schema, id);
    if (ruleIds.length > 0) {
      setPendingDelete({
        kind: "ending",
        id,
        label: endingListName(schema, ending),
        ruleIds,
        questionIds: [],
      });
      return;
    }
    commitDeleteEnding(id);
  }

  function commitDeleteEnding(id: string) {
    const after = removeEndingReferences(
      { ...schema, endings: removeEnding(schema.endings, id) },
      id,
    );
    setSchema(after);
    offerUndo("Ending", schema, after);
    if (selection.kind === "ending" && selection.id === id) {
      const remaining =
        schema.endings.find((e) => e.isDefault && e.id !== id) ?? schema.endings[0];
      setSelection({ kind: "ending", id: remaining.id });
    }
  }

  function confirmPendingDelete() {
    if (!pendingDelete) return;
    if (pendingDelete.kind === "question") commitDeleteQuestion(pendingDelete.id);
    else commitDeleteEnding(pendingDelete.id);
    setPendingDelete(null);
  }

  function handleAddCalculation() {
    if ((schema.calculations ?? []).length >= MAX_CALCULATIONS) {
      toast.error(`A form can have up to ${MAX_CALCULATIONS} calculations.`);
      return;
    }
    const calc = newCalculation(schema, `calc_${nanoid(10)}`);
    setSchema((s) => ({ ...s, calculations: [...(s.calculations ?? []), calc] }));
    setSelection({ kind: "calculation", id: calc.id });
  }

  function updateCalculation(calcId: string, patch: Partial<CalculationV1>) {
    setSchema((s) => ({
      ...s,
      calculations: (s.calculations ?? []).map((c) =>
        c.id === calcId ? { ...c, ...patch } : c,
      ),
    }));
  }

  function handleAddEnding() {
    const ending = createEnding(`Ending ${schema.endings.length + 1}`);
    setSchema((s) => ({ ...s, endings: [...s.endings, ending] }));
    setSelection({ kind: "ending", id: ending.id });
    setFocusLabelId(ending.id);
  }

  function handleDuplicate(id: string) {
    setSchema((s) => {
      const questions = duplicateQuestionAt(s.questions, id);
      if (questions === s.questions) return s; // e.g. the pinned welcome screen
      const original = s.questions.findIndex((q) => q.id === id);
      const copy = questions[original + 1];
      if (copy) {
        setSelection({ kind: "question", id: copy.id });
        setFocusLabelId(copy.id);
      }
      return { ...s, questions };
    });
  }

  /** Hide from respondents, or show again (P1 spec 10). Applies on the
   * next publish, like any edit. The form keeps one question shown. */
  function toggleHidden(id: string) {
    const question = schema.questions.find((q) => q.id === id);
    if (!question) return;
    const hide = !question.hiddenFromRespondents;
    if (hide && hidingLeavesNothing(schema, [id])) {
      toast.error(LAST_SHOWN_MESSAGE);
      return;
    }
    // Not a content edit: a shared block's question can be hidden too.
    updateQuestion({ ...question, hiddenFromRespondents: hide || undefined });
  }

  function handleMove(id: string, direction: "up" | "down") {
    const moved = moveQuestionAt(schema.questions, id, direction);
    // A rule may only jump forward. If this move would turn one into a
    // jump back, refuse rather than quietly rewriting the creator's logic.
    const broken = jumpsBrokenByReorder(schema, moved);
    if (broken.length > 0) {
      toast.error("Can't move it there", {
        description:
          "A logic rule would then jump back to an earlier question. Change that rule first.",
      });
      return;
    }
    setSchema((s) => ({ ...s, questions: moveQuestionAt(s.questions, id, direction) }));
  }

  function handleReorder(fromIndex: number, toIndex: number) {
    const moved = reorderQuestions(schema.questions, fromIndex, toIndex);
    if (moved === schema.questions) return;
    const broken = jumpsBrokenByReorder(schema, moved);
    if (broken.length > 0) {
      toast.error("Can't move it there", {
        description:
          "A logic rule would then jump back to an earlier question. Change that rule first.",
      });
      return;
    }
    setSchema((s) => ({
      ...s,
      questions: reorderQuestions(s.questions, fromIndex, toIndex),
    }));
  }

  /** Publish reads the draft from the database, so any edit still
   * sitting in the autosave debounce (or mid-save) must land first —
   * otherwise "edit, then quickly Publish" publishes without the edit. */
  async function flushPendingSave(): Promise<boolean> {
    // Waits out a slow save, and tries again after a failed one, for up
    // to two save time limits, rather than refusing at once (QA FC17-B02,
    // B04).
    const deadline = Date.now() + SAVE_TIMEOUT_MS * 2;
    while (!staleRef.current && Date.now() < deadline) {
      if (isSavingRef.current) {
        await new Promise((r) => setTimeout(r, 100));
        continue;
      }
      if (latestSchemaRef.current === savedSchemaRef.current) return true;
      if (describeSchemaProblem(latestSchemaRef.current)) return false;
      await performSave(latestSchemaRef.current);
      if (lastSaveCodeRef.current === "invalid") return false;
      if (lastSaveCodeRef.current === "unknown") {
        await new Promise((r) => setTimeout(r, 1000));
      }
    }
    return !staleRef.current && latestSchemaRef.current === savedSchemaRef.current;
  }

  const [sharingSheet, setSharingSheet] = useState<{ republished: boolean } | null>(null);

  async function handlePublish() {
    setPublishing(true);
    await renameInFlightRef.current;
    if (!(await flushPendingSave())) {
      setPublishing(false);
      toast.error("Couldn't publish.", {
        description:
          describeSchemaProblem(latestSchemaRef.current)?.message ??
          "Your latest changes haven't saved yet. Please try again in a moment.",
      });
      return;
    }
    // Co-editing (P3 spec 50): publishing takes everyone's saved draft;
    // say so if someone is mid-edit.
    const stillEditing = coeditRef.current.heldLocks[0];
    if (stillEditing) {
      const ok = await confirmDialog({
        title: `${stillEditing.name} is still editing ${targetLabel(
          stillEditing.target,
          latestSchemaRef.current,
        )}. Publish anyway?`,
        description: "Publishing takes everyone's saved changes so far.",
        confirmLabel: "Publish anyway",
      });
      if (!ok) {
        setPublishing(false);
        return;
      }
    }
    // Translations made from older text (P2 spec 10): the live form would
    // keep showing them, so say so first.
    const stale = Object.entries(
      staleCounts(latestSchemaRef.current, translationRun.rows),
    );
    if (stale.length > 0) {
      const lines = stale.reduce((sum, [, n]) => sum + n, 0);
      const ok = await confirmDialog({
        title: `${stale
          .map(
            ([lang, n]) => `${n} ${LANGUAGE_ENGLISH_NAMES[lang as LanguageCode] ?? lang}`,
          )
          .join(" and ")} line${lines === 1 ? " is" : "s are"} out of date`,
        description:
          "You changed the text they were translated from. The live form shows the older translation until you translate or edit them in Languages.",
        confirmLabel: "Publish anyway",
        cancelLabel: "Review them",
      });
      if (!ok) {
        setPublishing(false);
        setSelection({ kind: "languages" });
        return;
      }
    }
    let result: Awaited<ReturnType<typeof onPublish>>;
    try {
      result = await onPublish(formId);
    } catch {
      setPublishing(false);
      toast.error("Couldn't publish.", {
        description: "We couldn't reach the server. Check your connection and try again.",
      });
      return;
    }
    setPublishing(false);

    if (result.ok) {
      publishedSchemaRef.current = savedSchemaRef.current;
      setLiveSchema(savedSchemaRef.current);
      // Nothing left unsaved: no "leave site?" warning and no dot in the
      // tab after publishing (HF-124).
      if (!isSavingRef.current && latestSchemaRef.current === savedSchemaRef.current)
        setSaveState("saved");
      setPublishInfo({
        isPublished: true,
        publishedAt: new Date().toISOString(),
        publishedVersionNumber: result.publishedVersionNumber,
        hasUnpublishedChanges: false,
      });
      // Starter wording that slipped through ("Option 2"): say so, and
      // take them to it — it's live, but one click from fixed.
      const leftovers = questionsWithPlaceholders(latestSchemaRef.current.questions);
      if (leftovers.length > 0) {
        const first = leftovers[0];
        toast.warning(
          leftovers.length === 1
            ? "One question still has starter wording"
            : `${leftovers.length} questions still have starter wording`,
          {
            description: `“${readableRecall(first.label.trim(), latestSchemaRef.current.questions) || "Untitled"}” looks unfinished. Respondents will see it as it is.`,
            duration: 10_000,
            action: {
              label: "Show me",
              onClick: () => setSelection({ kind: "question", id: first.id }),
            },
          },
        );
      }
      // A phone gets the "Your form is live" sheet with the ways to send
      // it, rather than a toast (phone fixes P1-6).
      if (narrow) {
        setSharingSheet({ republished: publishInfo.isPublished });
        return;
      }
      // The link is what's needed next. The first publish puts it on the
      // clipboard; later ones offer it (never overwriting the clipboard
      // unasked a second time).
      const link = formUrlOf(liveSlug);
      const copy = () => navigator.clipboard.writeText(link);
      const viewLive = {
        label: "View live",
        onClick: () => window.open(`/f/${liveSlug}`, "_blank", "noopener"),
      };
      const copied = publishInfo.isPublished
        ? false
        : await copy().then(
            () => true,
            () => false,
          );
      if (copied) {
        toast.success("Published.", {
          description: "Link copied. Paste it anywhere to share.",
          action: viewLive,
        });
      } else {
        toast.success(publishInfo.isPublished ? "Republished." : "Published.", {
          description: "Your form is live.",
          action: {
            label: "Copy link",
            onClick: () =>
              void copy().then(
                () => toast.success("Link copied."),
                () => toast.error("Couldn't copy the link."),
              ),
          },
          cancel: viewLive,
        });
      }
    } else {
      toast.error("Couldn't publish.", { description: result.message });
    }
  }

  const [confirmUnpublish, setConfirmUnpublish] = useState(false);

  async function handleUnpublish() {
    setConfirmUnpublish(false);
    setPublishing(true);
    const result = await onUnpublish(formId);
    setPublishing(false);

    if (result.ok) {
      setPublishInfo((p) => ({ ...p, isPublished: false }));
      toast("Unpublished.", {
        description: "The link now says this form isn't available.",
      });
    } else {
      toast.error("Couldn't unpublish.", { description: result.message });
    }
  }

  const selectedQuestion =
    selection.kind === "question"
      ? schema.questions.find((q) => q.id === selection.id)
      : undefined;
  const selectedEnding =
    selection.kind === "ending"
      ? schema.endings.find((e) => e.id === selection.id)
      : undefined;

  // Only the part after "Question 3: " — the alert already sits beside it.
  const selectedProblem =
    saveState === "invalid" &&
    saveProblem &&
    ((selectedQuestion && saveProblem.questionId === selectedQuestion.id) ||
      (selectedEnding && saveProblem.endingId === selectedEnding.id))
      ? saveProblem.message
          .replace(/^[^:]+:\s*/, "")
          .replace(/^./, (c) => c.toUpperCase())
      : null;

  function showProblem() {
    if (saveProblem?.questionId) {
      setSelection({ kind: "question", id: saveProblem.questionId });
    } else if (saveProblem?.endingId) {
      setSelection({ kind: "ending", id: saveProblem.endingId });
    }
  }

  const isLive = publishInfo.isPublished;
  // Edits still on their way to the server count as changes too, so the
  // button doesn't flip back and forth while each one saves.
  const hasChanges =
    publishInfo.hasUnpublishedChanges ||
    (isLive &&
      (saveState === "saving" ||
        saveState === "slow" ||
        saveState === "error" ||
        saveState === "invalid"));
  // One label per state: there's nothing to publish when the live form
  // is already up to date.
  const upToDate = isLive && !hasChanges && !publishing;
  const changeCount = useMemo(
    () =>
      isLive && publishInfo.hasUnpublishedChanges
        ? draftChangeCount(liveSchema, schema)
        : 0,
    [isLive, publishInfo.hasUnpublishedChanges, liveSchema, schema],
  );
  const publishLabel = publishing
    ? saveState === "saving" || saveState === "slow"
      ? "Saving…"
      : "Publishing…"
    : !isLive
      ? "Publish"
      : hasChanges
        ? "Publish changes"
        : "Published";

  // Respondent-facing numbers: every step after the welcome screen
  // (page breaks aren't steps).
  const numbers = new Map<string, number>();
  for (const q of schema.questions) {
    if (q.type !== "welcome_screen" && q.type !== "page_break")
      numbers.set(q.id, numbers.size + 1);
  }
  const stepCount = numbers.size;
  // The number each one shows, as respondents see it: only what takes an
  // answer (bug list HF-59). `numbers` stays the steps, for previews.
  const questionNo = questionNumbers(schema.questions);
  const answerCount = questionNo.size;
  // Hidden on the live form (P1 spec 10): in the draft, and in the live
  // version (which is what respondents get until the next publish).
  const hiddenIds = hiddenQuestionIds(schema);
  const hiddenCount = schema.questions.filter(
    (q) => q.type !== "page_break" && q.type !== "welcome_screen" && hiddenIds.has(q.id),
  ).length;
  const liveHiddenIds = liveHidden(liveSchema);
  const previewQuestion =
    schema.questions.find((q) => q.id === previewQuestionId && numbers.has(q.id)) ??
    schema.questions.find((q) => numbers.has(q.id)) ??
    null;
  const ruleCount = schema.logic.length + (schema.rules?.length ?? 0);
  // A brand-new form (builder fixes §9): the first-question card and the
  // setup checklist, until a question is added or the welcome screen is
  // opened from the list.
  const starter = stepCount === 0 && !welcomeOpened && selection.kind === "question";
  // The page view (P1 spec 7): the classic layout, on a wide screen.
  const pageAvailable = schema.meta.layout === "classic" && !narrow;
  const pageMode =
    buildView === "page" &&
    pageAvailable &&
    !starter &&
    (selection.kind === "question" ||
      selection.kind === "ending" ||
      selection.kind === "theme");
  const rowPanelShown = pageMode && rowPanelOpen && !!selectedQuestion;
  const panelQuestion = starter || rowPanelShown ? undefined : selectedQuestion;
  // Jumps with nowhere to go (builder fixes §8): counted in the header,
  // marked in the list, confirmed before publishing.
  const logicIssues = unsetJumps(schema);
  // GIFs with no text alternative (P1 spec 2): a warning, not a block.
  const gifsMissingAlt = [...schema.questions, ...schema.endings].filter(
    (item) => item.media?.kind === "gif" && !item.media.alt?.trim(),
  );
  const publishWarnings = logicIssues.length + gifsMissingAlt.length;
  // The flow map (Formflow features, stage 4) and its issues: questions
  // nobody can reach, jumps that go nowhere, endings never used. Counted
  // in the header in both views; none of them blocks publishing.
  const flowGraph = useMemo(() => buildFlowGraph(schema), [schema]);
  const mapIssues = flowGraph.issues;
  // Rule and path problems together, as the Check tab lists them (HF-73).
  const logicCheck = useMemo(() => checkLogic(schema, mapIssues), [schema, mapIssues]);
  const canvasShown =
    !starter &&
    (selection.kind === "question" ||
      selection.kind === "ending" ||
      selection.kind === "theme");
  const mapMode = buildView === "map" && canvasShown;
  /** The switch shows List when the page view isn't available here. */
  const shownView = buildView === "page" && !pageAvailable ? "list" : buildView;
  const mapRule =
    mapPanel &&
    typeof mapPanel === "object" &&
    allRules(schema).some((r) => r.id === mapPanel.rule)
      ? mapPanel.rule
      : null;
  const mapSelection: MapSelection | null = mapRule
    ? { kind: "rule", id: mapRule }
    : mapPanel === "item" &&
        (selection.kind === "question" || selection.kind === "ending")
      ? { kind: selection.kind, id: selection.id }
      : null;
  const mapPanelShown = mapMode && !narrow && mapSelection !== null;
  function selectOnMap(next: MapSelection | null) {
    if (!next) {
      setMapPanel(null);
      return;
    }
    if (narrow) {
      // Phones: view only. A question or ending opens its sheet; a rule
      // opens in the Logic panel.
      if (next.kind === "rule") {
        setLogicRequest({ kind: "focus", id: next.id, tick: Date.now() });
        setSelection({ kind: "logic" });
      } else setMapSheetNode(next.id);
      return;
    }
    if (next.kind === "rule") {
      setMapPanel({ rule: next.id });
      return;
    }
    setSelection({ kind: next.kind, id: next.id });
    setMapPanel("item");
  }
  function showOnMap(id: string) {
    setMapFocus({ id, tick: Date.now() });
    const ending = schema.endings.some((e) => e.id === id);
    selectOnMap({ kind: ending ? "ending" : "question", id });
  }
  /** "Move it after 6" for a question nobody can reach. */
  function moveQuestionAfter(id: string, afterId: string) {
    const from = schema.questions.findIndex((q) => q.id === id);
    const after = schema.questions.findIndex((q) => q.id === afterId);
    if (from === -1 || after === -1) return;
    handleReorder(from, from < after ? after : after + 1);
  }
  function goToMapIssue() {
    if (buildView === "map" && !narrow && mapIssues.length > 0) {
      if (!canvasShown) setSelection({ kind: "theme" });
      setMapIssuesOpen(true);
      return;
    }
    // Every issue is listed in Logic's Check tab, with a way to each
    // (retest HF-73: jumping to an already-open question looked like
    // nothing happened).
    setSelection({ kind: "logic" });
    setLogicRequest({ kind: "check", id: "", tick: Date.now() });
  }
  // Calculations (Formflow features, stage 2): their values with test
  // answers in the list, and what's wrong with them in the header. None
  // of it blocks publishing.
  const calcIssues = useMemo(() => calculationIssues(schema), [schema]);
  // The test answers changed with "Edit test answers" (NF26-07), for
  // this visit to the builder only; they're never saved with the form.
  const [editedTests, setEditedTests] = useState<Record<string, unknown>>({});
  const calcValues = useMemo(
    () =>
      schema.calculations?.length
        ? evaluateCalculations(schema, { answers: testAnswers(schema, editedTests) })
        : {},
    [schema, editedTests],
  );
  function goToCalculationIssue() {
    const first = calcIssues[0];
    if (first) setSelection({ kind: "calculation", id: first.calcId });
  }
  const logicMarks = new Map<string, QuestionLogicMarks>();
  {
    const rules = allRules(schema);
    for (const q of schema.questions) {
      const jumps = rules.filter(
        (r) =>
          !r.disabled &&
          r.on.event === "question_answered" &&
          r.on.questionId === q.id &&
          r.then.some(
            (a) =>
              a.type === "jump_to_question" ||
              a.type === "jump_to_ending" ||
              a.type === "jump_unset",
          ),
      ).length;
      const toFix = logicIssues.filter((i) => i.questionId === q.id).length;
      const shownWhen = q.visibleIf
        ? `Shown only when ${describeCondition(q.visibleIf, schema)}`
        : null;
      const settings = q.settings as {
        optionValues?: boolean;
        summary?: { lines: unknown[]; total?: unknown };
      };
      const calc =
        q.type === "statement" &&
        (settings.summary?.total || settings.summary?.lines.length)
          ? ("total" as const)
          : settings.optionValues
            ? ("values" as const)
            : undefined;
      if (jumps || toFix || shownWhen || calc)
        logicMarks.set(q.id, { jumps, toFix, shownWhen, calc });
    }
  }
  function goToLogicIssue() {
    if (logicIssues.length === 0 && gifsMissingAlt[0]) {
      const item = gifsMissingAlt[0];
      setSelection(
        schema.questions.some((q) => q.id === item.id)
          ? { kind: "question", id: item.id }
          : { kind: "ending", id: item.id },
      );
      return;
    }
    const first = logicIssues[0];
    if (first?.questionId) setSelection({ kind: "question", id: first.questionId });
    else setSelection({ kind: "logic" });
  }
  // The form's name, as the name box shows it: a rename from the dashboard
  // changes that, not the draft's own title (QA FC17-P01).
  const currentTitle = formName.trim() || schema.meta.title || formTitle;

  // Tab title: "• " while edits haven't reached the server (Part 8).
  const dirty =
    saveState === "saving" ||
    saveState === "slow" ||
    saveState === "error" ||
    saveState === "invalid";
  useEffect(() => {
    document.title = `${dirty ? "• " : ""}${currentTitle} · Build · ${productName}`;
  }, [dirty, currentTitle, productName]);

  const panelTile = (children: React.ReactNode, tint: string) => (
    <span
      aria-hidden
      className="border-ink grid size-[34px] shrink-0 place-items-center rounded-[8px] border"
      style={{ background: `var(--qt-${tint}-bg)`, color: `var(--qt-${tint}-fg)` }}
    >
      {children}
    </span>
  );

  // The line under the name in the phone header: the form's state and
  // whether everything is saved (phone fixes P1-3).
  const stateWord = archived ? "Archived" : isLive ? "Live" : "Draft";
  const phoneStatus: FormPhoneStatus =
    saveState === "saving"
      ? { text: `${stateWord} · Saving…`, tone: "muted" }
      : saveState === "slow"
        ? { text: "Still saving… keep this page open", tone: "warn" }
        : saveState === "error"
          ? { text: "Not saved yet · trying again", tone: "bad" }
          : saveState === "stale"
            ? { text: "Changed somewhere else · tap to reload", tone: "bad" }
            : saveState === "invalid"
              ? { text: "Not saved · tap to see why", tone: "bad" }
              : isLive && hasChanges
                ? { text: "Live · Changes not published yet", tone: "warn" }
                : {
                    text: `${stateWord} · All changes saved`,
                    tone: isLive && !archived ? "good" : "muted",
                  };

  // One name field: in the phone header or the desktop one, never both.
  const titleInput = (
    <FormTitleInput
      className={narrow ? "-ml-2 h-7 w-full px-2 max-xl:w-full" : "xl:min-w-[110px]"}
      // Remounts when the name changes from outside the field (it
      // follows the welcome screen's title until renamed here).
      key={formName}
      title={formName}
      onRename={async (title) => {
        if (renameTimerRef.current) clearTimeout(renameTimerRef.current);
        // Publish waits for this, so a form isn't published under its
        // old name while a slow rename is on its way (QA FC18-03).
        const pending = onRename(formId, title);
        renameInFlightRef.current = pending.catch(() => undefined);
        const result = await pending;
        if (result.ok) {
          if (result.slug) setLiveSlug(result.slug);
          const welcome = schema.questions.find((q) => q.type === "welcome_screen");
          // Only a welcome title still showing the placeholder, or the
          // name of the form this was copied from, takes the new name;
          // otherwise it's its own text.
          const welcomeFollows =
            !!welcome && welcomeTakesNewName(welcome.label, formName);
          if (welcome && welcomeFollows) {
            setSchema((s) => ({
              ...s,
              questions: s.questions.map((q) =>
                q.id === welcome.id ? { ...q, label: result.title } : q,
              ),
            }));
          }
          // Named in the top bar: the welcome title no longer names it.
          nameLinkedRef.current = false;
          setFormName(result.title);
        }
        return result;
      }}
      onTitleChange={(title) => setSchema((s) => ({ ...s, meta: { ...s.meta, title } }))}
    />
  );

  const selectedIndex = selectedQuestion
    ? schema.questions.findIndex((q) => q.id === selectedQuestion.id)
    : -1;

  // A question is open in place in the phone list.
  const phoneCardShown =
    narrow &&
    phoneCardOpen &&
    selection.kind === "question" &&
    !starter &&
    mobilePane === "questions";

  // Limits per option (P2 spec 12): places taken on the live form, read
  // when the builder opens and when it's back in focus.
  // Edit with AI is a Starter feature (retest HF-11): badged, and a tap
  // says so with Upgrade instead of opening.
  const aiEditPlan =
    entitlements && !entitlements.ai_form_tools ? minimumPlan("ai_form_tools") : null;
  const blocksLocked =
    entitlements && !entitlements.block_library ? minimumPlan("block_library") : null;
  function openAiEdit() {
    // Locked: the dialog shows the badge, the reason and Upgrade.
    if (aiEditPlan || aiEnabled) setAiEditOpen(true);
    else toast.info(notSetUpMessage("Editing with AI"));
  }
  const [placesTaken, setPlacesTaken] = useState<PlacesTaken | null>(null);
  const hasLimits = schema.questions.some(
    (q) =>
      (q.type === "single_select" ||
        q.type === "multi_select" ||
        q.type === "dropdown") &&
      q.settings.limits?.enabled,
  );
  useEffect(() => {
    if (!hasLimits) return;
    const load = () => optionPlacesAction(formId).then(setPlacesTaken, () => undefined);
    load();
    // Back from the live form in another tab: counts as they are now
    // (retest HF-89).
    const onVisible = () => {
      if (document.visibilityState === "visible") load();
    };
    window.addEventListener("focus", load);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.removeEventListener("focus", load);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [formId, hasLimits]);
  const limitsContext = useMemo(
    () => ({ taken: placesTaken, takesPayment }),
    [placesTaken, takesPayment],
  );
  // HTML blocks (P2 spec 7): the answers a block may be sent.
  const htmlBlockQuestions = useMemo(
    () =>
      numberedQuestions(schema).map(({ question: q, number }) => ({
        id: q.id,
        // Pipes read as the questions they recall (retest N-1).
        label: `${number} · ${readableRecall(q.label.trim(), schema.questions) || "Untitled"}`,
        passable: passableQuestion(q),
      })),
    [schema],
  );
  const hasHtmlBlocks = useMemo(
    () =>
      [...schema.questions, ...schema.endings].some((h) =>
        h.blocks?.some((b) => b.kind === "html"),
      ),
    [schema.questions, schema.endings],
  );
  const canvasCounts = useMemo(
    () => (hasLimits ? draftLimitCounts(schema.questions, placesTaken) : null),
    [hasLimits, schema.questions, placesTaken],
  );

  return (
    <BuilderCapabilitiesContext.Provider
      value={{ placesAvailable, emailCodesAvailable, entitlements: entitlements ?? null }}
    >
      <HtmlBlocksBuilderProvider
        formId={formId}
        allowed={entitlements?.custom_code ?? false}
        questions={htmlBlockQuestions}
        hasBlocks={hasHtmlBlocks}
        savedCount={savedCount}
      >
        <BuilderLimitsContext.Provider value={limitsContext}>
          <OptionLimitsProvider formId={null} initialCounts={canvasCounts}>
            {/* The 600px floor is for desktops only: on a short phone screen (or
          a zoomed-in window) it made the page taller than the screen, so the
          pinned tab bar sat over the Add question button (QA FC11-06). */}
            {/* On a phone, the height left above the keyboard (--vvh): iOS keeps
          100dvh at full height, so the bottom of the builder sat behind it. */}
            <div className="bg-background flex h-dvh flex-col max-lg:h-[var(--vvh,100dvh)] lg:min-h-[600px]">
              <FormPhoneHeader
                className="lg:hidden"
                title={
                  narrow ? (
                    titleInput
                  ) : (
                    <h1 className="truncate text-[17px] leading-tight font-bold">
                      {currentTitle}
                    </h1>
                  )
                }
                status={
                  saveState === "invalid" || saveState === "stale" ? (
                    <button
                      type="button"
                      role="status"
                      data-save-state={narrow ? saveState : undefined}
                      onClick={() =>
                        saveState === "stale" ? window.location.reload() : showProblem()
                      }
                      className="fc-focus self-start rounded-xs text-left"
                    >
                      <FormPhoneStatusLine status={phoneStatus} className="underline" />
                    </button>
                  ) : (
                    <FormPhoneStatusLine
                      role="status"
                      data-save-state={narrow ? saveState : undefined}
                      status={phoneStatus}
                    />
                  )
                }
                actions={
                  <>
                    <button
                      type="button"
                      aria-label="Preview"
                      onClick={() => {
                        setPreviewOpen(true);
                        track("form_previewed");
                      }}
                      className="fc-focus hover:bg-hover-wash grid size-11 shrink-0 place-items-center rounded-full"
                    >
                      <Eye className="size-[22px]" />
                    </button>
                    <Button
                      data-loading={publishing || undefined}
                      variant={upToDate ? "outline" : "default"}
                      aria-label={upToDate ? "Published" : undefined}
                      title={
                        upToDate
                          ? "Published: respondents see the latest version"
                          : undefined
                      }
                      className={cn(
                        "h-11 shrink-0 rounded-full px-4 text-[15px] font-bold",
                        // Up to date: just a tick, so the name keeps its room (the
                        // line under it already says "Live").
                        upToDate && "border-input w-11 px-0 shadow-none",
                      )}
                      disabled={
                        !ready || publishing || upToDate || archived || stepCount === 0
                      }
                      onClick={() =>
                        publishWarnings > 0
                          ? setConfirmIssues(true)
                          : void handlePublish()
                      }
                    >
                      {publishing && <ButtonSpinner />}
                      {upToDate ? (
                        <Check className="size-5" />
                      ) : archived ? (
                        "Archived"
                      ) : publishing ? (
                        // Pressed mid-save: it waits for the save, then
                        // publishes (HF-124).
                        saveState === "saving" || saveState === "slow" ? (
                          "Saving…"
                        ) : (
                          "Publishing…"
                        )
                      ) : (
                        "Publish"
                      )}
                    </Button>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <button
                          type="button"
                          aria-label="More for this form"
                          className="fc-focus hover:bg-hover-wash data-[state=open]:bg-hover-wash relative grid size-11 shrink-0 place-items-center rounded-full"
                        >
                          <Ellipsis className="size-5" />
                          {mapIssues.length > 0 && (
                            <span className="bg-destructive absolute top-2 right-2 size-2 rounded-full" />
                          )}
                        </button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end" className="w-[240px]">
                        <DropdownMenuItem
                          className="min-h-11"
                          disabled={undoCount === 0}
                          onSelect={() => travel("undo")}
                        >
                          <Undo2 /> Undo
                        </DropdownMenuItem>
                        <DropdownMenuItem
                          className="min-h-11"
                          disabled={redoCount === 0}
                          onSelect={() => travel("redo")}
                        >
                          <Redo2 /> Redo
                        </DropdownMenuItem>
                        {isLive && (
                          <DropdownMenuItem asChild className="min-h-11">
                            <Link href={`/forms/${formId}/share`}>
                              <Share2 /> Share
                            </Link>
                          </DropdownMenuItem>
                        )}
                        {onProposeEdit && (
                          <DropdownMenuItem
                            className="min-h-11"
                            aria-disabled={aiEditPlan ? true : undefined}
                            onSelect={openAiEdit}
                          >
                            <Sparkles /> Edit with AI
                            {aiEditPlan && (
                              <PlanBadge plan={aiEditPlan} className="ml-auto" />
                            )}
                          </DropdownMenuItem>
                        )}
                        {logicCheck.count > 0 && (
                          <DropdownMenuItem
                            variant="destructive"
                            className="min-h-11"
                            onSelect={goToMapIssue}
                          >
                            <AlertTriangle /> {logicCheck.count} logic issue
                            {logicCheck.count === 1 ? "" : "s"} to fix
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuItem
                          className="min-h-11"
                          onSelect={() => setSavingTemplate(true)}
                        >
                          <LayoutTemplate /> Save as template
                        </DropdownMenuItem>
                        {isLive && (
                          <DropdownMenuItem
                            variant="destructive"
                            className="min-h-11"
                            disabled={publishing}
                            onSelect={() => setConfirmUnpublish(true)}
                          >
                            <EyeOff /> Unpublish
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </>
                }
              />
              <header className="shadow-pill relative z-20 mx-3 mt-2.5 grid h-14 shrink-0 grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-4 rounded-full border border-[rgba(23,24,28,.08)] bg-white/[.86] pr-2 pl-1.5 backdrop-blur-[18px] backdrop-saturate-150 max-2xl:gap-2.5 max-lg:mx-2 max-lg:hidden max-lg:h-auto max-lg:grid-cols-1 max-lg:gap-y-2 max-lg:rounded-[22px] max-lg:px-2 max-lg:py-2 dark:border-white/10 dark:bg-[rgba(27,29,34,.86)]">
                {/* Clipped, not drawn under the tabs, when the header is
                    busy (round-two retest: "Builder header at 1280 px").
                    The name keeps its room: "Saved" and the changes chip
                    shorten first, by the space this side really has
                    (round-three retest). */}
                <div className="@container/name flex min-w-0 items-center gap-2.5 overflow-clip [overflow-clip-margin:6px] max-2xl:gap-1.5">
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Link
                        href="/dashboard"
                        aria-label="Back to forms"
                        className="fc-focus hover:bg-silk grid size-11 shrink-0 place-items-center rounded-full dark:hover:bg-white/10"
                      >
                        <ProductMark size={30} />
                      </Link>
                    </TooltipTrigger>
                    <TooltipContent>Back to forms</TooltipContent>
                  </Tooltip>
                  {!narrow && titleInput}
                  <span className="flex shrink-0 items-center">
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-7"
                      aria-label="Undo last change"
                      title="Undo (Ctrl+Z)"
                      disabled={undoCount === 0}
                      onClick={() => travel("undo")}
                    >
                      <Undo2 className="size-4" />
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-7"
                      aria-label="Redo last change"
                      title="Redo (Ctrl+Shift+Z)"
                      disabled={redoCount === 0}
                      onClick={() => travel("redo")}
                    >
                      <Redo2 className="size-4" />
                    </Button>
                  </span>
                  {!narrow && (
                    <SaveStatus
                      state={saveState}
                      problem={saveProblem?.message}
                      onProblemClick={showProblem}
                    />
                  )}
                  {/* Who else is here (P3 spec 50). */}
                  {!narrow && (
                    <FaceStack
                      people={coedit.people}
                      me={coedit.me?.userId ?? null}
                      schema={schema}
                    />
                  )}
                  {!narrow && changeCount > 0 && (
                    // P1 spec 10: what the next publish will change.
                    <span
                      data-testid="changes-to-publish"
                      className="shrink-0 rounded-full bg-[#FDF3D7] px-2.5 py-0.5 text-[12px] font-bold text-[#6B4E00]"
                    >
                      {changeCount}
                      <span className="@max-[21rem]/name:sr-only">
                        {" "}
                        change{changeCount === 1 ? "" : "s"}
                      </span>
                      <span className="max-2xl:hidden"> to publish</span>
                    </span>
                  )}
                  {saveState === "stale" && (
                    <Button
                      size="sm"
                      variant="secondary"
                      className="h-7 shrink-0 px-3 text-[12.5px]"
                      onClick={() => window.location.reload()}
                    >
                      Reload
                    </Button>
                  )}
                </div>

                <div className="max-lg:order-last max-lg:col-span-full max-lg:flex max-lg:justify-center">
                  <FormTabs
                    formId={formId}
                    active="build"
                    hideResponses={!maySeeResponses}
                  />
                </div>

                <div className="flex min-w-0 items-center justify-end gap-2 max-2xl:gap-1 max-lg:justify-start">
                  {isLive && opensAt && ready && Date.parse(opensAt) > Date.now() && (
                    <Link
                      href={`/forms/${formId}/settings?section=open`}
                      className="fc-focus flex h-9 shrink-0 items-center rounded-full bg-[var(--chip-progress-bg)] px-3 text-[13px] font-semibold text-[var(--chip-progress-fg)] max-xl:hidden"
                      title={`Opens ${new Date(opensAt).toLocaleString()}`}
                    >
                      {opensIn(opensAt)}
                    </Link>
                  )}
                  {isLive && (
                    <>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <span
                            tabIndex={0}
                            className="fc-focus flex h-9 items-center rounded-sm px-1.5"
                          >
                            <span
                              className={cn(
                                "size-2.5 rounded-full",
                                hasChanges
                                  ? "bg-[var(--chip-changes-dot)] shadow-[0_0_0_3px_var(--chip-changes-bg)]"
                                  : "bg-[var(--chip-live-dot)] shadow-[0_0_0_3px_var(--chip-live-bg)]",
                              )}
                            />
                            <span className="sr-only">
                              {hasChanges ? "Unpublished changes" : "Live"}
                            </span>
                          </span>
                        </TooltipTrigger>
                        <TooltipContent className="max-w-[230px]">
                          {hasChanges
                            ? "Unpublished changes. Respondents still see the last published version."
                            : "Live. Respondents see the latest version."}
                        </TooltipContent>
                      </Tooltip>
                      <SharePopover
                        formId={formId}
                        slug={liveSlug}
                        title={currentTitle}
                        description={schema.meta.description}
                        primaryColor={schema.theme.primaryColor}
                        popupEmbeds={entitlements?.popup_embeds ?? true}
                        exitIntent={entitlements?.exit_intent ?? false}
                      />
                    </>
                  )}
                  {onProposeEdit &&
                    (aiEditPlan ? (
                      // Locked: the reason and Upgrade at the button itself
                      // (round-three retest HF-11).
                      <PlanLockPopover feature="ai_form_tools" label="Edit with AI">
                        <Button variant="outline" className="h-9 px-3 max-lg:hidden">
                          <Sparkles />{" "}
                          <span className="max-2xl:sr-only">Edit with AI</span>
                          <PlanBadge plan={aiEditPlan} />
                        </Button>
                      </PlanLockPopover>
                    ) : (
                      <Button
                        variant="outline"
                        className="h-9 px-3 max-lg:hidden"
                        onClick={openAiEdit}
                      >
                        <Sparkles /> <span className="max-2xl:sr-only">Edit with AI</span>
                      </Button>
                    ))}
                  {coedit.coEditing && coedit.others.length > 0 && (
                    <Button
                      size="icon"
                      variant="ghost"
                      className="size-9 max-lg:hidden"
                      aria-pressed={coedit.hideCursors}
                      aria-label={
                        coedit.hideCursors
                          ? "Show others' cursors"
                          : "Hide others' cursors"
                      }
                      title={
                        coedit.hideCursors
                          ? "Show others' cursors"
                          : "Hide others' cursors"
                      }
                      onClick={() => coedit.setHideCursors((v) => !v)}
                    >
                      <MousePointer2 className={cn(coedit.hideCursors && "opacity-40")} />
                    </Button>
                  )}
                  {/* Version history (P3 spec 50). */}
                  <Button
                    variant="outline"
                    className="h-9 px-3 max-lg:hidden"
                    data-testid="open-history"
                    onClick={() => cb.setHistoryOpen(true)}
                  >
                    <HistoryIcon /> <span className="max-2xl:sr-only">History</span>
                  </Button>
                  <MentionsBell className="max-lg:hidden" />
                  {/* Preview, or test the draft for real (P3 spec 55). */}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" className="h-9 px-3">
                        <Eye /> <span className="max-2xl:sr-only">Preview</span>
                        <ChevronDown className="size-3.5 opacity-70" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-[250px]">
                      <DropdownMenuItem
                        onSelect={() => {
                          setPreviewOpen(true);
                          track("form_previewed");
                        }}
                      >
                        <Eye /> Preview (nothing is saved)
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        disabled={archived}
                        onSelect={() => void testTheDraft(formId)}
                      >
                        <FlaskConical /> Test the draft
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  {logicCheck.count > 0 && (
                    <Button
                      variant="outline"
                      className="border-destructive text-destructive hover:bg-destructive/8 h-9 px-3 whitespace-nowrap"
                      title={`${logicCheck.count} logic issue${logicCheck.count === 1 ? "" : "s"}`}
                      onClick={goToMapIssue}
                    >
                      <AlertTriangle />
                      <span>
                        {logicCheck.count}
                        <span className="max-2xl:sr-only">
                          {" "}
                          logic issue{logicCheck.count === 1 ? "" : "s"}
                        </span>
                      </span>
                    </Button>
                  )}
                  {calcIssues.length > 0 && (
                    <Button
                      variant="outline"
                      className="h-9 border-[var(--alert-warning-border,var(--border))] px-3 whitespace-nowrap"
                      title={`${calcIssues.length} calculation issue${calcIssues.length === 1 ? "" : "s"}`}
                      onClick={goToCalculationIssue}
                    >
                      <Calculator />
                      <span>
                        {calcIssues.length}
                        <span className="max-2xl:sr-only">
                          {" "}
                          calculation issue{calcIssues.length === 1 ? "" : "s"}
                        </span>
                      </span>
                    </Button>
                  )}
                  {/* A member who can't publish gets no Publish button,
                      just why (bug list HF-25). */}
                  {!mayPublish ? (
                    <span
                      className="text-muted-foreground px-1 text-[13px] font-semibold"
                      title={PUBLISH_DENIED}
                    >
                      {isLive && hasChanges ? "Changes not published" : "Can't publish"}
                    </span>
                  ) : (
                    <Button
                      data-loading={publishing || undefined}
                      variant={
                        isLive && !hasChanges && !publishing ? "outline" : "default"
                      }
                      className={cn(
                        "h-9 px-4 whitespace-nowrap",
                        isLive &&
                          !hasChanges &&
                          !publishing &&
                          "border-input shadow-none",
                        publishing && "bg-accent shadow-none",
                      )}
                      disabled={
                        !ready || publishing || upToDate || archived || stepCount === 0
                      }
                      title={stepCount === 0 ? "Add a question first" : undefined}
                      onClick={() =>
                        publishWarnings > 0
                          ? setConfirmIssues(true)
                          : void handlePublish()
                      }
                    >
                      {publishing && <ButtonSpinner />}
                      {upToDate && <Check />}
                      {archived ? (
                        "Archived"
                      ) : publishLabel === "Publish changes" ? (
                        // The chip beside the name says how many.
                        <span>
                          Publish<span className="max-2xl:sr-only"> changes</span>
                        </span>
                      ) : (
                        publishLabel
                      )}
                    </Button>
                  )}
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        size="icon"
                        variant="outline"
                        className="border-border data-[state=open]:bg-hover-wash size-9"
                        aria-label="More publishing options"
                      >
                        <Ellipsis />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-[220px]">
                      {/* QA FC11-11: from the form itself, not only the dashboard. */}
                      <DropdownMenuItem onSelect={() => setSavingTemplate(true)}>
                        <LayoutTemplate /> Save as template
                      </DropdownMenuItem>
                      {/* Only a live form can be unpublished (QA FC17-22). */}
                      {isLive && mayPublish && (
                        <>
                          <DropdownMenuItem
                            variant="destructive"
                            disabled={publishing}
                            onSelect={() => setConfirmUnpublish(true)}
                          >
                            <EyeOff /> Unpublish
                          </DropdownMenuItem>
                          <p className="text-muted-foreground px-2.5 pt-1 pb-1.5 text-xs leading-[1.4]">
                            The link stops working until you publish again. Responses are
                            kept.
                          </p>
                        </>
                      )}
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </header>

              {archived && <ArchivedNotice formId={formId} />}

              {planWarning && (
                <div
                  role="status"
                  className="border-ink bg-accent text-foreground shrink-0 border-b px-4 py-2 text-[13px]"
                >
                  {planWarning}{" "}
                  <Link href="/settings?tab=plan" className="font-semibold underline">
                    See plans
                  </Link>
                </div>
              )}

              {workspaceSetup &&
                setupNeeds(
                  schema.questions.map((q) => q.type),
                  workspaceSetup,
                )
                  .filter((need) => !closedNeeds.includes(need))
                  .map((need) => (
                    <div
                      key={need}
                      role="status"
                      className="border-ink bg-accent text-foreground flex shrink-0 items-center gap-2 border-b py-1 pr-1 pl-4 text-[13px]"
                    >
                      <span className="min-w-0 flex-1 py-1">
                        {SETUP_NEED_COPY[need].text}{" "}
                        <Link
                          href={SETUP_NEED_COPY[need].href}
                          className="font-semibold underline"
                        >
                          {SETUP_NEED_COPY[need].link}
                        </Link>
                      </span>
                      <button
                        type="button"
                        onClick={() => setClosedNeeds((c) => [...c, need])}
                        aria-label="Close this notice"
                        className="fc-focus hover:bg-background/60 grid size-9 shrink-0 place-items-center rounded-sm"
                      >
                        <X aria-hidden className="size-4" />
                      </button>
                    </div>
                  ))}

              {(aiEnabled || aiEditPlan) && onProposeEdit && (
                <AiEditDialog
                  locked={Boolean(aiEditPlan)}
                  open={aiEditOpen}
                  onOpenChange={setAiEditOpen}
                  propose={(instruction) => onProposeEdit(formId, instruction, schema)}
                  onApply={applyAiEdit}
                />
              )}
              <PreviewDialog
                formId={formId}
                schema={{
                  ...schema,
                  theme: themeForPlan(
                    schema.theme,
                    customFonts,
                    process.env.NEXT_PUBLIC_SUPABASE_URL,
                  ),
                }}
                open={previewOpen}
                onOpenChange={setPreviewOpen}
                onShowProblem={(target) => {
                  if (target.questionId)
                    setSelection({ kind: "question", id: target.questionId });
                  else if (target.endingId)
                    setSelection({ kind: "ending", id: target.endingId });
                }}
              />

              {coedit.readOnly && (
                <div
                  role="status"
                  data-testid="coedit-view-only"
                  className="mx-3 mt-2 rounded-[12px] bg-[var(--chip-progress-bg)] px-4 py-2 text-[13.5px] font-semibold text-[var(--chip-progress-fg)]"
                >
                  {coedit.viewMessage}
                </div>
              )}
              <div
                onPointerMove={(e) => {
                  // Live cursors (P3 spec 50), as a share of the board.
                  const box = e.currentTarget.getBoundingClientRect();
                  if (box.width === 0 || box.height === 0) return;
                  coedit.sendCursor(
                    ((e.clientX - box.left) / box.width) * 100,
                    ((e.clientY - box.top) / box.height) * 100,
                  );
                }}
                className={cn(
                  "relative grid min-h-0 flex-1 max-lg:flex max-lg:flex-col",
                  // Room for the tab bar, which hides while typing.
                  !keyboardOpen && "max-lg:pb-[calc(60px+env(safe-area-inset-bottom))]",
                  mapMode
                    ? mapIssuesOpen
                      ? mapPanelShown
                        ? "grid-cols-[300px_minmax(0,1fr)_360px]"
                        : "grid-cols-[300px_minmax(0,1fr)]"
                      : mapPanelShown
                        ? "grid-cols-[minmax(0,1fr)_360px]"
                        : "grid-cols-[minmax(0,1fr)]"
                    : selection.kind === "logic" ||
                        selection.kind === "languages" ||
                        selection.kind === "calculation" ||
                        selection.kind === "outcomes"
                      ? "grid-cols-[280px_minmax(0,1fr)] max-xl:grid-cols-[248px_minmax(0,1fr)]"
                      : "grid-cols-[280px_minmax(0,1fr)_300px] max-xl:grid-cols-[248px_minmax(0,1fr)_300px]",
                )}
              >
                <aside
                  className={cn(
                    "border-ink bg-card max-lg:bg-background flex min-h-0 flex-col border-r max-lg:flex-1 max-lg:border-r-0",
                    mobilePane !== "questions" && "max-lg:hidden",
                    mapMode && !narrow && "hidden",
                  )}
                >
                  {narrow && canvasShown && !keyboardOpen && (
                    <div className="flex shrink-0 px-4 pt-3">
                      <BuildViewSwitch
                        view={shownView}
                        onChange={setBuildView}
                        pageAvailable={pageAvailable}
                      />
                    </div>
                  )}
                  {narrow && mapMode ? (
                    <div className="relative min-h-0 flex-1">
                      <FlowMap
                        schema={schema}
                        graph={flowGraph}
                        narrow
                        selected={
                          mapSheetNode
                            ? {
                                kind: schema.endings.some((e) => e.id === mapSheetNode)
                                  ? "ending"
                                  : "question",
                                id: mapSheetNode,
                              }
                            : null
                        }
                        onSelect={selectOnMap}
                        onSchema={setSchema}
                        viewSwitch={null}
                        onOpenIssues={() => setMapIssuesOpen(true)}
                        focus={mapFocus}
                      />
                    </div>
                  ) : (
                    <div
                      // A field in the open card comes up into view, clear of
                      // the keyboard, once it has opened (phone typing fix).
                      onFocus={narrow ? (e) => revealFocusedField(e.target) : undefined}
                      className="flex flex-1 scroll-pt-3 scroll-pb-6 flex-col gap-4 overflow-y-auto px-2.5 pt-3.5 pb-2.5 max-lg:px-4"
                    >
                      <div className="flex flex-col gap-0.5">
                        <div className="flex items-center justify-between px-2 pb-1.5 max-lg:hidden">
                          <span className="text-muted-foreground text-[11.5px] font-bold tracking-[0.1em] uppercase">
                            Questions · {stepCount}
                            {hiddenCount > 0 && ` · ${hiddenCount} hidden`}
                          </span>
                          <span className="text-muted-foreground text-[11.5px]">
                            Drag to reorder
                          </span>
                        </div>
                        {narrow ? (
                          <PhoneQuestionList
                            questions={schema.questions}
                            selectedId={
                              phoneCardOpen &&
                              selection.kind === "question" &&
                              !starter &&
                              mobilePane === "questions"
                                ? selection.id
                                : null
                            }
                            invalidId={
                              saveState === "invalid" ? saveProblem?.questionId : null
                            }
                            onSelect={(id) => {
                              setSelection({ kind: "question", id });
                              setWelcomeOpened(true);
                            }}
                            onReorder={handleReorder}
                            logic={logicMarks}
                            renderEditor={(question, number) => {
                              const index = schema.questions.findIndex(
                                (q) => q.id === question.id,
                              );
                              const firstMovable =
                                schema.questions[0]?.type === "welcome_screen" ? 1 : 0;
                              return (
                                <PhoneQuestionEditor
                                  question={question}
                                  recall={recallChoices(schema, question.id)}
                                  number={number}
                                  problem={selectedProblem}
                                  onChange={updateQuestion}
                                  onChangeType={(to) => requestTypeChange(question, to)}
                                  onMove={(direction) =>
                                    handleMove(question.id, direction)
                                  }
                                  canMoveUp={index > firstMovable}
                                  canMoveDown={index < schema.questions.length - 1}
                                  onDuplicate={() => handleDuplicate(question.id)}
                                  onToggleHidden={() => toggleHidden(question.id)}
                                  rows={phoneRowActions(question.id)}
                                  onPage={
                                    !question.hiddenFromRespondents &&
                                    hiddenIds.has(question.id)
                                  }
                                  onDelete={() => requestDeleteQuestion(question.id)}
                                  canDelete={schema.questions.length > 1}
                                  onOpenSettings={() => setMobilePane("settings")}
                                  onOpenStage={() => setMobilePane("edit")}
                                  onClose={() => setPhoneCardOpen(false)}
                                  focusLabel={focusLabelId === question.id}
                                  onLabelFocused={clearFocusLabel}
                                />
                              );
                            }}
                          />
                        ) : (
                          <QuestionList
                            questions={schema.questions}
                            selectedId={
                              selection.kind === "question" && !starter
                                ? selection.id
                                : null
                            }
                            invalidId={
                              saveState === "invalid" ? saveProblem?.questionId : null
                            }
                            onSelect={(id) => {
                              setSelection({ kind: "question", id });
                              setWelcomeOpened(true);
                            }}
                            onMove={handleMove}
                            onReorder={handleReorder}
                            onDuplicate={handleDuplicate}
                            onDelete={requestDeleteQuestion}
                            onToggleHidden={toggleHidden}
                            logic={logicMarks}
                            rowTags={
                              new Map([
                                ...(schema.meta.layout === "classic"
                                  ? rowTags(schema)
                                  : []),
                                // Dependent dropdowns (P3 spec 57).
                                ...levelTags(schema),
                              ])
                            }
                            pointsQuestionIds={
                              schema.outcomes?.on
                                ? new Set(
                                    schema.questions.filter(givesPoints).map((q) => q.id),
                                  )
                                : undefined
                            }
                            presence={cb.listMarks}
                          />
                        )}
                        {stepCount === 0 && (
                          <p className="text-muted-foreground px-2 py-2 text-[12.5px] leading-snug">
                            No questions yet. They show up here as you add them
                            {narrow ? "." : ", and you can drag to reorder."}
                          </p>
                        )}
                        {/* On a phone it stays in sight at the bottom of the list,
                    however long the list is (QA FC11-06, run 12), but not
                    while a question is open or the keyboard is up: then it
                    sat over the card being edited (phone typing fix). */}
                        <div
                          data-add-question-bar
                          className={cn(
                            !phoneCardShown &&
                              !keyboardOpen &&
                              "max-lg:bg-background max-lg:sticky max-lg:bottom-0 max-lg:z-10 max-lg:pt-1 max-lg:pb-2",
                            (phoneCardShown || keyboardOpen) && "max-lg:pb-2",
                          )}
                        >
                          <AddQuestionMenu
                            onAdd={handleAdd}
                            library={{
                              load: listBlocksAction,
                              onPick: (id) => void handleAddBlock(id),
                            }}
                            canAddWelcome={
                              !schema.questions.some((q) => q.type === "welcome_screen")
                            }
                            canAddPageBreak={schema.meta.layout === "classic"}
                            onSwitchToClassic={() => {
                              setSchema((s) => ({
                                ...s,
                                meta: { ...s.meta, layout: "classic" },
                              }));
                              handleAdd("page_break");
                            }}
                          />
                        </div>
                      </div>

                      {!hasLeadCapture(schema.questions) && (
                        <div className="border-input bg-background flex flex-col gap-1.5 rounded-sm border border-dashed p-3">
                          <p className="flex items-center gap-1.5 text-[13.5px] font-bold">
                            <Contact className="size-4" />
                            Capture leads
                          </p>
                          <p className="text-muted-foreground text-xs leading-[1.45]">
                            Ask for name, email and phone before your last question.{" "}
                            {entitlements?.partial_responses !== false
                              ? "Details are saved the moment they're entered, even if the person never submits."
                              : "Details are saved when the form is submitted."}
                          </p>
                          <Button
                            size="sm"
                            variant="outline"
                            className="mt-1 self-start"
                            onClick={handleAddLeadCapture}
                          >
                            <Plus /> Add lead capture
                          </Button>
                        </div>
                      )}

                      <div className="flex flex-col gap-0.5">
                        <div className="flex items-center justify-between px-2 pb-1.5">
                          <span className="text-muted-foreground text-[11.5px] font-bold tracking-[0.1em] uppercase">
                            Endings
                          </span>
                          <button
                            type="button"
                            onClick={handleAddEnding}
                            aria-label="Add ending"
                            title="Add ending"
                            className="fc-focus border-ink bg-card hover:bg-hover-wash grid size-6 place-items-center rounded-[5px] border"
                          >
                            <Plus className="size-[13px]" />
                          </button>
                        </div>
                        <ol className="flex flex-col gap-0.5" aria-label="Endings">
                          {schema.endings.map((ending) => {
                            const on =
                              selection.kind === "ending" && selection.id === ending.id;
                            const label = endingListName(schema, ending);
                            return (
                              <li
                                key={ending.id}
                                className={cn(
                                  "group relative flex h-10 items-center gap-2 rounded-sm pr-1.5 pl-2.5",
                                  on
                                    ? "bg-secondary text-secondary-foreground"
                                    : "hover:bg-hover-wash",
                                )}
                              >
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSelection({ kind: "ending", id: ending.id })
                                  }
                                  aria-current={on || undefined}
                                  className="focus-visible:after:shadow-focus flex min-w-0 flex-1 items-center gap-2 self-stretch text-left outline-none after:absolute after:inset-0 after:rounded-sm"
                                >
                                  <span
                                    aria-hidden
                                    className="border-ink grid size-6 shrink-0 place-items-center rounded-[6px] border bg-[var(--qt-screens-bg)] text-[var(--qt-screens-fg)]"
                                  >
                                    <Flag className="size-[13px]" />
                                  </span>
                                  <span
                                    className={cn(
                                      "min-w-0 flex-1 truncate text-[13.5px]",
                                      on ? "font-bold" : "font-medium",
                                    )}
                                  >
                                    {label}
                                  </span>
                                  {ending.isDefault && (
                                    <span
                                      className={cn(
                                        "rounded-full border px-[7px] py-px text-[10.5px] font-bold",
                                        on
                                          ? "border-[#5e626b] text-[#e6e3dd]"
                                          : "border-input text-muted-foreground",
                                      )}
                                    >
                                      default
                                    </span>
                                  )}
                                </button>
                                {canDeleteEnding(schema.endings, ending.id) && (
                                  <button
                                    type="button"
                                    onClick={() => requestDeleteEnding(ending.id)}
                                    aria-label={`Delete ending "${label}"`}
                                    className={cn(
                                      "fc-focus hover:bg-hover-wash-strong relative grid size-6 place-items-center rounded-xs",
                                      !on &&
                                        "opacity-0 group-focus-within:opacity-100 group-hover:opacity-100",
                                    )}
                                  >
                                    <X className="size-[13px]" />
                                  </button>
                                )}
                              </li>
                            );
                          })}
                        </ol>
                      </div>

                      {schema.outcomes?.on && (
                        // Outcome quizzes (P3 spec 56).
                        <div
                          className="flex flex-col gap-0.5"
                          data-testid="outcomes-list"
                        >
                          <div className="flex items-center justify-between px-2 pb-1.5">
                            <span className="text-muted-foreground text-[11.5px] font-bold tracking-[0.1em] uppercase">
                              Outcomes · {schema.outcomes.list.length}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setSchema((s) => addOutcome(s));
                                setSelection({ kind: "outcomes" });
                              }}
                              disabled={schema.outcomes.list.length >= MAX_OUTCOMES}
                              aria-label="Add outcome"
                              title="Add outcome"
                              className="fc-focus border-ink bg-card hover:bg-hover-wash grid size-6 place-items-center rounded-[5px] border disabled:opacity-40"
                            >
                              <Plus className="size-[13px]" />
                            </button>
                          </div>
                          <ol className="flex flex-col gap-0.5" aria-label="Outcomes">
                            {schema.outcomes.list.map((o) => (
                              <li key={o.id}>
                                <button
                                  type="button"
                                  onClick={() => setSelection({ kind: "outcomes" })}
                                  className={cn(
                                    "fc-focus flex h-10 w-full items-center gap-2 rounded-sm pr-2 pl-2.5 text-left max-lg:h-[52px]",
                                    selection.kind === "outcomes"
                                      ? "bg-hover-wash"
                                      : "hover:bg-hover-wash",
                                    o.hidden && "opacity-60",
                                  )}
                                >
                                  <span
                                    aria-hidden
                                    className="border-ink grid size-6 shrink-0 place-items-center rounded-[6px] border text-[13px]"
                                  >
                                    {o.emoji || "★"}
                                  </span>
                                  <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium">
                                    {o.label || "Untitled outcome"}
                                  </span>
                                  <span className="text-muted-foreground font-mono text-[11.5px]">
                                    {o.key}
                                  </span>
                                </button>
                              </li>
                            ))}
                          </ol>
                          {rareOutcomeWarnings(schema).map((w) => (
                            <p
                              key={w.outcomeId}
                              role="note"
                              className="px-2 text-[12.5px] leading-[1.45] text-[var(--alert-warning-fg)]"
                            >
                              {w.message}
                            </p>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-col gap-0.5">
                        <div className="flex items-center justify-between px-2 pb-1.5">
                          <span className="text-muted-foreground text-[11.5px] font-bold tracking-[0.1em] uppercase">
                            Calculations
                            {schema.calculations?.length
                              ? ` · ${schema.calculations.length}`
                              : ""}
                          </span>
                          <button
                            type="button"
                            onClick={handleAddCalculation}
                            aria-label="Add calculation"
                            title="Add calculation"
                            className="fc-focus border-ink bg-card hover:bg-hover-wash grid size-6 place-items-center rounded-[5px] border"
                          >
                            <Plus className="size-[13px]" />
                          </button>
                        </div>
                        {schema.calculations?.length ? (
                          <ol className="flex flex-col gap-0.5" aria-label="Calculations">
                            {schema.calculations.map((calc) => {
                              const on =
                                selection.kind === "calculation" &&
                                selection.id === calc.id;
                              const issues = calcIssues.filter(
                                (i) => i.calcId === calc.id,
                              ).length;
                              return (
                                <li key={calc.id}>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelection({ kind: "calculation", id: calc.id });
                                      if (narrow) setCalcSheetOpen(true);
                                    }}
                                    aria-current={on || undefined}
                                    className={cn(
                                      "fc-focus flex h-10 w-full items-center gap-2 rounded-sm pr-2 pl-2.5 text-left max-lg:h-[52px]",
                                      on
                                        ? "bg-secondary text-secondary-foreground"
                                        : "hover:bg-hover-wash",
                                    )}
                                  >
                                    <span
                                      aria-hidden
                                      className="border-ink grid size-6 shrink-0 place-items-center rounded-[6px] border bg-[var(--qt-other-bg)] text-[var(--qt-other-fg)]"
                                    >
                                      <Calculator className="size-[13px]" />
                                    </span>
                                    <span
                                      className={cn(
                                        "min-w-0 flex-1 truncate font-mono text-[13px]",
                                        on ? "font-bold" : "font-medium",
                                      )}
                                    >
                                      {calc.name}
                                    </span>
                                    {issues > 0 ? (
                                      <span className="text-destructive text-xs font-semibold">
                                        {issues} issue{issues === 1 ? "" : "s"}
                                      </span>
                                    ) : calc.expr ? (
                                      <span className="text-xs tabular-nums opacity-75">
                                        {formatCalculation(
                                          calcValues[calc.id] ?? 0,
                                          calc.format,
                                        )}
                                      </span>
                                    ) : null}
                                  </button>
                                </li>
                              );
                            })}
                          </ol>
                        ) : (
                          <p className="text-muted-foreground px-2 text-[12.5px] leading-[1.45]">
                            Work out a price, total or score from answers.
                          </p>
                        )}
                      </div>

                      <div className="border-border flex flex-col gap-0.5 border-t pt-2.5">
                        {[
                          {
                            kind: "theme" as const,
                            label: "Design",
                            icon: <Palette className="size-[13px]" />,
                            tint: "scale",
                            meta: null,
                          },
                          {
                            kind: "languages" as const,
                            label: "Languages",
                            icon: <Languages className="size-[13px]" />,
                            tint: "choice",
                            meta: schema.languages?.others.length
                              ? `${schema.languages.others.length + 1} languages`
                              : null,
                          },
                          {
                            kind: "outcomes" as const,
                            label: "Quiz scoring",
                            icon: <Sparkles className="size-[13px]" />,
                            tint: "scale",
                            meta: schema.outcomes?.on
                              ? `${schema.outcomes.list.length} outcome${schema.outcomes.list.length === 1 ? "" : "s"}`
                              : null,
                          },
                          {
                            kind: "logic" as const,
                            label: "Logic",
                            icon: <Split className="size-[13px]" />,
                            tint: "other",
                            meta:
                              ruleCount > 0
                                ? `${ruleCount} rule${ruleCount === 1 ? "" : "s"}${logicIssues.length ? ` · ${logicIssues.length} to fix` : ""}`
                                : "No rules",
                            issue: logicIssues.length > 0,
                          },
                        ].map((row) => {
                          const on = selection.kind === row.kind;
                          return (
                            <button
                              key={row.kind}
                              type="button"
                              aria-current={on || undefined}
                              onClick={() => setSelection({ kind: row.kind })}
                              className={cn(
                                "fc-focus flex h-[42px] items-center gap-2.5 rounded-sm px-2.5 text-left text-sm font-semibold max-lg:h-[52px] max-lg:text-[15px]",
                                row.kind === "theme" && "max-lg:hidden",
                                on
                                  ? "bg-secondary text-secondary-foreground"
                                  : "hover:bg-hover-wash",
                              )}
                            >
                              <span
                                aria-hidden
                                className="border-ink grid size-6 shrink-0 place-items-center rounded-[6px] border"
                                style={{
                                  background: `var(--qt-${row.tint}-bg)`,
                                  color: `var(--qt-${row.tint}-fg)`,
                                }}
                              >
                                {row.icon}
                              </span>
                              <span className="flex-1">{row.label}</span>
                              {row.meta && (
                                <span
                                  className={cn(
                                    "text-xs font-medium",
                                    "issue" in row && row.issue
                                      ? "text-destructive font-semibold"
                                      : "opacity-75",
                                  )}
                                >
                                  {row.meta}
                                </span>
                              )}
                              {!row.meta && (
                                <ChevronRight className="size-4 opacity-40" />
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </aside>

                {mapMode && !narrow && mapIssuesOpen && (
                  <aside className="border-ink bg-card min-h-0 overflow-y-auto border-r p-4">
                    <MapIssuesList
                      issues={mapIssues}
                      onShow={showOnMap}
                      onMoveAfter={moveQuestionAfter}
                      onFixRule={(ruleId) => selectOnMap({ kind: "rule", id: ruleId })}
                      onDeleteEnding={requestDeleteEnding}
                      onClose={() => setMapIssuesOpen(false)}
                    />
                  </aside>
                )}

                <main
                  className={cn(
                    "bg-board relative min-h-0 min-w-0 overflow-auto bg-[radial-gradient(var(--board-dot)_1px,transparent_1px)] bg-size-[18px_18px] max-lg:flex-1",
                    mobilePane !== "edit" && "max-lg:hidden",
                  )}
                >
                  {narrow && mobilePane === "edit" && (
                    <PhoneBackBar onBack={() => setMobilePane("questions")}>
                      {selection.kind === "logic"
                        ? "Logic"
                        : selection.kind === "outcomes"
                          ? "Quiz scoring"
                          : selection.kind === "calculation"
                            ? "Calculation"
                            : selection.kind === "languages"
                              ? "Languages"
                              : selectedEnding
                                ? "Ending"
                                : "As respondents see it"}
                    </PhoneBackBar>
                  )}
                  {importReport && onDismissImportReport && (
                    <ImportReportNotice
                      report={importReport}
                      onDismiss={() => onDismissImportReport(formId)}
                    />
                  )}
                  {narrow && mobilePane !== "edit" ? null : mapMode && !narrow ? (
                    <FlowMap
                      schema={schema}
                      graph={flowGraph}
                      narrow={false}
                      selected={mapSelection}
                      onSelect={selectOnMap}
                      onSchema={setSchema}
                      viewSwitch={
                        <BuildViewSwitch
                          view={shownView}
                          onChange={setBuildView}
                          pageAvailable={pageAvailable}
                        />
                      }
                      addQuestion={
                        <AddQuestionMenu
                          compact
                          onAdd={(kind) => {
                            handleAdd(kind);
                            setMapPanel("item");
                          }}
                          canAddWelcome={
                            !schema.questions.some((q) => q.type === "welcome_screen")
                          }
                          canAddPageBreak={schema.meta.layout === "classic"}
                        />
                      }
                      onAddEnding={() => {
                        handleAddEnding();
                        setMapPanel("item");
                      }}
                      onOpenIssues={() => setMapIssuesOpen((o) => !o)}
                      focus={mapFocus}
                    />
                  ) : selection.kind === "languages" ? (
                    <TranslationsEditor
                      formId={formId}
                      schema={schema}
                      onChange={updateLogic}
                      allowed={multilingual}
                      run={translationRun}
                      flush={flushPendingSave}
                    />
                  ) : selection.kind === "outcomes" ? (
                    <OutcomesEditor
                      schema={schema}
                      allowed={entitlements?.outcome_quiz ?? true}
                      timerAllowed={entitlements?.quiz_timer ?? true}
                      usedKeys={usedOutcomeKeys}
                      onChange={(next, message) => {
                        const before = schema;
                        setSchema(next);
                        if (message) announceWithUndo(message, before, next);
                      }}
                    />
                  ) : selection.kind === "calculation" ? (
                    calculationEditor(selection.id, false)
                  ) : selection.kind === "logic" ? (
                    <LogicEditor
                      schema={schema}
                      pathIssues={mapIssues}
                      onChange={updateLogic}
                      request={logicRequest}
                      onSelectQuestion={(id) => setSelection({ kind: "question", id })}
                      ai={
                        onProposeRule
                          ? {
                              enabled: aiEnabled,
                              propose: (instruction) =>
                                onProposeRule(formId, instruction, schema),
                              review: onReviewForm
                                ? () => onReviewForm(formId, schema)
                                : undefined,
                            }
                          : undefined
                      }
                    />
                  ) : starter ? (
                    <FirstQuestionCard
                      onAdd={handleAdd}
                      onDescribe={onProposeEdit ? openAiEdit : undefined}
                      describeLocked={Boolean(aiEditPlan)}
                    />
                  ) : pageMode ? (
                    <div className="relative min-h-0 overflow-y-auto">
                      <div className="bg-background/90 sticky top-0 z-20 flex justify-end px-5 pt-4 pb-2 backdrop-blur-sm">
                        <BuildViewSwitch
                          view={shownView}
                          pageAvailable={pageAvailable}
                          onChange={setBuildView}
                        />
                      </div>
                      <PageBoard
                        schema={schema}
                        selectedId={selectedQuestion?.id ?? null}
                        rowSelected={rowPanelShown}
                        onSelectQuestion={(id) => {
                          setSelection({ kind: "question", id });
                          setRowPanelOpen(false);
                        }}
                        onSelectRow={(id) => {
                          setSelection({ kind: "question", id });
                          setRowPanelOpen(true);
                        }}
                        onChange={(next, message) => {
                          const before = schema;
                          setSchema(next);
                          if (message) announceWithUndo(message, before, next);
                        }}
                      />
                    </div>
                  ) : (
                    <BuilderCanvas
                      theme={themeForPlan(
                        schema.theme,
                        customFonts,
                        process.env.NEXT_PUBLIC_SUPABASE_URL,
                      )}
                      item={
                        selectedQuestion
                          ? {
                              kind: "question",
                              question: selectedQuestion,
                              number: questionNo.get(selectedQuestion.id) ?? 0,
                              total: stepCount,
                              isLast: selectedIndex === schema.questions.length - 1,
                            }
                          : selectedEnding
                            ? { kind: "ending", ending: selectedEnding }
                            : { kind: "theme" }
                      }
                      onChangeQuestion={updateQuestionChecked}
                      onChangeEnding={updateEnding}
                      schema={schema}
                      onCommit={(next, undoMessage) => {
                        const before = schema;
                        setSchema(next);
                        if (undoMessage) announceWithUndo(undoMessage, before, next);
                      }}
                      onOpenLogic={() => setSelection({ kind: "logic" })}
                      toolbar={
                        narrow ? undefined : (
                          <BuildViewSwitch
                            view={shownView}
                            pageAvailable={pageAvailable}
                            onChange={setBuildView}
                            className="shrink-0"
                          />
                        )
                      }
                      recall={recallChoices(schema, selectedQuestion?.id)}
                      recallWarning={
                        selectedQuestion
                          ? recallWarningFor(schema, selectedQuestion)
                          : null
                      }
                      focusLabelId={focusLabelId}
                      onLabelFocused={clearFocusLabel}
                      banner={
                        selectedQuestion && hiddenIds.has(selectedQuestion.id) ? (
                          <HiddenBanner
                            formId={formId}
                            question={selectedQuestion}
                            live={liveHiddenIds.has(selectedQuestion.id)}
                            onPage={!selectedQuestion.hiddenFromRespondents}
                            onShow={() => toggleHidden(selectedQuestion.id)}
                          />
                        ) : undefined
                      }
                    />
                  )}
                </main>

                {mapPanelShown && mapRule && (
                  <aside className="border-ink bg-card min-h-0 overflow-y-auto border-l px-[18px] pt-[18px] pb-10">
                    <MapRulePanel
                      key={mapRule}
                      schema={schema}
                      ruleId={mapRule}
                      onRules={(rules) => updateLogic({ logic: [], rules })}
                      onSelectRule={(id) => setMapPanel({ rule: id })}
                      onClose={() => setMapPanel(null)}
                      onUndo={() => travel("undo")}
                      canUndo={undoCount > 0}
                    />
                  </aside>
                )}

                {selection.kind !== "logic" &&
                  selection.kind !== "languages" &&
                  selection.kind !== "calculation" &&
                  (!mapMode || narrow || (mapPanelShown && !mapRule)) &&
                  (!narrow || mobilePane === "settings" || mobilePane === "design") && (
                    <aside
                      className={cn(
                        "border-ink bg-card relative min-h-0 overflow-y-auto border-l max-lg:flex-1 max-lg:border-l-0",
                        mobilePane !== "settings" &&
                          mobilePane !== "design" &&
                          "max-lg:hidden",
                      )}
                    >
                      {narrow && mobilePane === "design" && !designMore && (
                        <PhoneDesign
                          theme={schema.theme}
                          question={previewQuestion}
                          title={readableTitle(
                            previewQuestion?.label ?? "",
                            schema.questions,
                            "",
                          )}
                          number={
                            previewQuestion ? (numbers.get(previewQuestion.id) ?? 1) : 1
                          }
                          total={stepCount}
                          onChange={updateTheme}
                          onBack={() => setMobilePane("questions")}
                          onUndo={() => travel("undo")}
                          canUndo={undoCount > 0}
                          onMore={() => setDesignMore(true)}
                        />
                      )}
                      {narrow && mobilePane === "design" && designMore && (
                        <PhoneBackBar
                          label="Back to design"
                          onBack={() => setDesignMore(false)}
                        >
                          Logo, background and custom CSS
                        </PhoneBackBar>
                      )}
                      {narrow && mobilePane === "settings" && (
                        <PhoneBackBar onBack={() => setMobilePane("questions")}>
                          {selectedEnding
                            ? "Ending settings"
                            : panelQuestion && questionNo.get(panelQuestion.id)
                              ? `Question ${questionNo.get(panelQuestion.id)} settings`
                              : "Settings"}
                        </PhoneBackBar>
                      )}
                      {mapPanelShown && (
                        <button
                          type="button"
                          onClick={() => setMapPanel(null)}
                          aria-label="Close the panel"
                          className="fc-focus border-ink bg-card hover:bg-hover-wash absolute top-[18px] right-[18px] z-10 grid size-9 place-items-center rounded-full border"
                        >
                          <X className="size-4" />
                        </button>
                      )}
                      {cb.panelLock && cb.panelTarget && (
                        <div className="px-[18px] pt-[18px]">
                          <PanelLockBanner cb={cb} coedit={coedit} schema={schema} />
                        </div>
                      )}
                      <fieldset
                        disabled={Boolean(cb.panelLock) || coedit.readOnly}
                        className="contents"
                        aria-label={
                          cb.panelLock ? "Being edited by someone else" : undefined
                        }
                      >
                        <div
                          className={cn(
                            "flex flex-col gap-[18px] px-[18px] pt-[18px] pb-10",
                            narrow && mobilePane === "design" && !designMore && "hidden",
                            mapPanelShown && "[&>*:first-child]:pr-11",
                          )}
                        >
                          {starter && (
                            <ReadyChecklist
                              formName={currentTitle}
                              hasQuestion={stepCount > 0}
                              endingTitle={
                                (
                                  schema.endings.find((e) => e.isDefault) ??
                                  schema.endings[0]
                                )?.title ?? ""
                              }
                              published={isLive}
                            />
                          )}
                          {rowPanelShown && selectedQuestion && (
                            <RowLayoutPanel
                              schema={schema}
                              questionId={selectedQuestion.id}
                              onClose={() => setRowPanelOpen(false)}
                              onChange={(next, message) => {
                                const before = schema;
                                setSchema(next);
                                if (message) announceWithUndo(message, before, next);
                              }}
                            />
                          )}
                          {panelQuestion && (
                            <PanelHeader
                              tile={
                                <TypeTile type={addKindOf(panelQuestion)} size={34} />
                              }
                              title={questionTypeLabel(panelQuestion)}
                              subtitle={
                                panelQuestion.type === "welcome_screen"
                                  ? "Always shown first"
                                  : panelQuestion.type === "page_break"
                                    ? // Not numbered (QA FC17-P02): say where it falls.
                                      pageBreakPlace(
                                        schema.questions,
                                        panelQuestion.id,
                                        questionNo,
                                      )
                                    : questionNo.has(panelQuestion.id)
                                      ? `Question ${questionNo.get(panelQuestion.id)} of ${answerCount}`
                                      : "Not numbered: it doesn't take an answer"
                              }
                            />
                          )}
                          {selectedEnding && (
                            <PanelHeader
                              tile={panelTile(
                                <Flag className="size-[17px]" />,
                                "screens",
                              )}
                              title={
                                selectedEnding.isDefault ? "Default ending" : "Ending"
                              }
                              subtitle={
                                selectedEnding.isDefault
                                  ? "Shown when no rule picks another ending"
                                  : "Reached through logic rules"
                              }
                            />
                          )}
                          {selection.kind === "theme" && (
                            <PanelHeader
                              tile={panelTile(
                                <Palette className="size-[17px]" />,
                                "scale",
                              )}
                              title="Design"
                              subtitle="Applies to the whole form"
                            />
                          )}
                          {selectedProblem && (
                            <NotSavedAlert>{selectedProblem}</NotSavedAlert>
                          )}
                          {panelQuestion?.block && (
                            <BlockNotice
                              question={panelQuestion}
                              status={blockStatus.get(panelQuestion.block.id)}
                              schema={schema}
                              onSchema={setSchema}
                            />
                          )}
                          {panelQuestion && panelQuestion.type !== "welcome_screen" && (
                            <HiddenSection
                              schema={schema}
                              question={panelQuestion}
                              onPage={
                                !panelQuestion.hiddenFromRespondents &&
                                hiddenIds.has(panelQuestion.id)
                              }
                              numberOf={(id) => String(questionNo.get(id) ?? "")}
                              onToggle={() => toggleHidden(panelQuestion.id)}
                              repeatsHref={
                                panelQuestion.id === repeatQuestionId
                                  ? `/forms/${formId}/settings?section=duplicates`
                                  : undefined
                              }
                            />
                          )}
                          {panelQuestion && (
                            <fieldset
                              disabled={!!panelQuestion.block}
                              className="contents"
                              aria-label={
                                panelQuestion.block ? "Locked by its block" : undefined
                              }
                            >
                              <SettingsPanel
                                workspaceId={workspaceId}
                                leadChecksAllowed={entitlements?.lead_checks ?? true}
                                uploadMaxMb={Math.min(
                                  entitlements?.upload_mb ?? 100,
                                  100,
                                )}
                                unavailableEmbeds={unavailableEmbeds}
                                formId={formId}
                                layout={schema.meta.layout ?? "conversational"}
                                formAutoAdvance={schema.meta.autoAdvance}
                                allQuestions={numberedQuestions(schema).map(
                                  ({ question: q, number }) => ({
                                    id: q.id,
                                    type: q.type,
                                    label: `${number} · ${readableRecall(q.label.trim(), schema.questions) || "Untitled"}`,
                                  }),
                                )}
                                question={panelQuestion}
                                formQuestions={schema.questions}
                                recall={recallChoices(schema, panelQuestion.id)}
                                calculations={schema.calculations ?? []}
                                onAddCalculation={handleAddCalculation}
                                invalid={!!selectedProblem}
                                aiAvailable={aiEnabled}
                                onChange={updateQuestion}
                                onChangeType={(to) =>
                                  requestTypeChange(panelQuestion, to)
                                }
                                earlierChoices={numberedQuestions(schema)
                                  .filter(
                                    ({ question: q }) =>
                                      CHOICE_TYPES.has(q.type) &&
                                      q.order < panelQuestion.order,
                                  )
                                  .map(({ question: q, number }) => ({
                                    id: q.id,
                                    number,
                                    label: readableTitle(q.label, schema.questions),
                                  }))}
                              />
                            </fieldset>
                          )}
                          {panelQuestion && (
                            <QuestionRowSection
                              schema={schema}
                              question={panelQuestion}
                              onChange={(next, message) => {
                                const before = schema;
                                setSchema(next);
                                if (message) announceWithUndo(message, before, next);
                              }}
                            />
                          )}
                          {panelQuestion && isQuizForm(schema) && (
                            <QuizTimerSettings
                              schema={schema}
                              question={panelQuestion}
                              allowed={entitlements?.quiz_timer ?? true}
                              linksAllowed={entitlements?.quiz_extra_time_links ?? true}
                              onChange={(next, message) => {
                                const before = schema;
                                setSchema(next);
                                if (message) announceWithUndo(message, before, next);
                              }}
                            />
                          )}
                          {panelQuestion &&
                            !panelQuestion.block &&
                            panelQuestion.type !== "welcome_screen" &&
                            (blocksLocked ? (
                              // The plan it needs, not a dialog the server
                              // then refuses (round-four retest).
                              <PlanLockPopover
                                feature="block_library"
                                label="Save to block library"
                              >
                                <button
                                  type="button"
                                  className="fc-focus text-muted-foreground flex items-center gap-1.5 self-start text-[13px] font-semibold"
                                >
                                  Save to block library
                                  <PlanBadge plan={blocksLocked} />
                                </button>
                              </PlanLockPopover>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setSavingBlockFrom(panelQuestion.id)}
                                className="fc-focus text-muted-foreground hover:text-foreground flex items-center gap-1.5 self-start text-[13px] font-semibold underline underline-offset-2"
                              >
                                Save to block library
                              </button>
                            ))}
                          {savingBlockFrom && (
                            <SaveBlockDialog
                              schema={schema}
                              initialIds={[savingBlockFrom]}
                              onClose={() => setSavingBlockFrom(null)}
                              onSaved={(next) => {
                                setSchema(next);
                                setSavingBlockFrom(null);
                              }}
                            />
                          )}
                          {panelQuestion &&
                            schema.outcomes?.on &&
                            POINTS_TYPES.has(panelQuestion.type) && (
                              <OutcomePointsSettings
                                schema={schema}
                                question={panelQuestion}
                                onChange={(next, message) => {
                                  const before = schema;
                                  updateQuestion(next);
                                  if (message)
                                    announceWithUndo(message, before, {
                                      ...schema,
                                      questions: schema.questions.map((q) =>
                                        q.id === next.id ? next : q,
                                      ),
                                    });
                                }}
                              />
                            )}
                          {panelQuestion && (
                            <QuestionLogicPanel
                              schema={schema}
                              question={panelQuestion}
                              onChange={updateQuestion}
                              onSchemaChange={updateLogic}
                            />
                          )}
                          {selectedEnding && (
                            <EndingSettingsPanel
                              key={selectedEnding.id}
                              ending={selectedEnding}
                              onChange={updateEnding}
                              recall={recallChoices(schema)}
                              meta={schema.meta}
                              onMetaChange={(meta) => setSchema((s) => ({ ...s, meta }))}
                              brandingRemovable={brandingRemovable}
                              badgeOn={badgeSwitchOn(schema)}
                              workspaceId={workspaceId}
                              formId={formId}
                              endingMediaAllowed={entitlements?.ending_media ?? true}
                              unavailableEmbeds={unavailableEmbeds}
                            />
                          )}
                          {selection.kind === "theme" && (
                            <ThemeSettingsPanel
                              theme={schema.theme}
                              branding={{
                                removable: brandingRemovable,
                                on: badgeSwitchOn(schema),
                                onChange: (on) =>
                                  setSchema((s) => ({
                                    ...s,
                                    meta: { ...s.meta, showBadge: on },
                                  })),
                              }}
                              workspaceId={workspaceId}
                              formId={formId}
                              onChange={updateTheme}
                              linkThemesAllowed={entitlements?.dynamic_themes ?? true}
                              linkThemes={{
                                variants: schema.themeVariants ?? [],
                                formUrl: formUrlOf(liveSlug),
                                onChange: (themeVariants) =>
                                  setSchema((s) => ({
                                    ...s,
                                    themeVariants: themeVariants.length
                                      ? themeVariants
                                      : undefined,
                                  })),
                              }}
                              customFonts={customFonts}
                              formTitle={schema.meta.title}
                              languages={[
                                schema.languages?.default ?? "en",
                                ...(schema.languages?.others ?? []),
                              ]}
                              layout={schema.meta.layout ?? "conversational"}
                              onLayoutChange={(layout) =>
                                setSchema((s) => ({
                                  ...s,
                                  meta: {
                                    ...s.meta,
                                    layout:
                                      layout === "conversational" ? undefined : layout,
                                  },
                                }))
                              }
                              reviewStep={schema.meta.reviewStep}
                              onReviewStepChange={(on) =>
                                setSchema((s) => ({
                                  ...s,
                                  meta: { ...s.meta, reviewStep: on || undefined },
                                }))
                              }
                              autoAdvance={schema.meta.autoAdvance}
                              onAutoAdvanceChange={(on) =>
                                setSchema((s) => ({
                                  ...s,
                                  meta: {
                                    ...s.meta,
                                    autoAdvance: on ? undefined : false,
                                  },
                                }))
                              }
                              afterSubmit={{
                                liveResults: schema.meta.liveResults,
                                answerReview: schema.meta.answerReview,
                                duplicatesHref: `/forms/${formId}/settings?section=duplicates`,
                                hasChoices: pollQuestions(schema).length > 0,
                                hasRightAnswers: schema.questions.some(
                                  (q) =>
                                    "options" in q.settings &&
                                    Array.isArray(q.settings.options) &&
                                    (q.settings.options as { correct?: boolean }[]).some(
                                      (o) => o.correct,
                                    ),
                                ),
                                onChange: (patch) =>
                                  setSchema((s) => ({
                                    ...s,
                                    meta: { ...s.meta, ...patch },
                                  })),
                              }}
                            />
                          )}
                        </div>
                      </fieldset>
                      {cb.panelTarget && cb.commentsBundle && !cb.commentsBundle.gate && (
                        <div
                          ref={cb.commentsRef}
                          className="border-border mx-[18px] mb-10 border-t pt-4"
                        >
                          <CommentThreads
                            formId={formId}
                            target={cb.panelTarget}
                            bundle={cb.commentsBundle}
                            onChanged={cb.refreshComments}
                          />
                        </div>
                      )}
                    </aside>
                  )}
                <CursorLayer cursors={coedit.cursors} />
                {cb.historyOpen && (
                  <HistoryOverlay
                    formId={formId}
                    draftVersionId={draftVersionId}
                    sessionId={coedit.sessionId}
                    current={schema}
                    readOnly={coedit.readOnly || archived}
                    onRestored={(restored, revision, when) => {
                      cb.takeServerDraft(restored, revision, true);
                      // The header says "Unpublished changes" at once,
                      // not "Published" (HF-125).
                      setPublishInfo((info) =>
                        info.isPublished
                          ? { ...info, hasUnpublishedChanges: true }
                          : info,
                      );
                      toast.success(
                        `You restored the version from ${when}. It isn't published.`,
                      );
                    }}
                    onClose={() => cb.setHistoryOpen(false)}
                  />
                )}
              </div>
              <ConflictDialog
                conflict={cb.conflict}
                onClose={() => cb.setConflict(null)}
              />

              {/* Phones: the map's sheets (Formflow features, stage 4). */}
              {narrow && (
                <>
                  <MapNodeSheet
                    schema={schema}
                    graph={flowGraph}
                    nodeId={mapSheetNode}
                    onClose={() => setMapSheetNode(null)}
                    onOpenRule={(ruleId) => {
                      setMapSheetNode(null);
                      setLogicRequest({ kind: "focus", id: ruleId, tick: Date.now() });
                      setSelection({ kind: "logic" });
                    }}
                    onAddRule={(questionId) => {
                      setMapSheetNode(null);
                      setLogicRequest({ kind: "add", id: questionId, tick: Date.now() });
                      setSelection({ kind: "logic" });
                    }}
                    onEditQuestion={(questionId) => {
                      setMapSheetNode(null);
                      setBuildView("list");
                      setSelection({ kind: "question", id: questionId });
                    }}
                    onEditEnding={(endingId) => {
                      setMapSheetNode(null);
                      setSelection({ kind: "ending", id: endingId });
                    }}
                  />
                  <BottomSheet
                    open={mapIssuesOpen && mapMode}
                    onOpenChange={setMapIssuesOpen}
                    title="Map issues"
                  >
                    <MapIssuesList
                      issues={mapIssues}
                      onShow={(id) => {
                        setMapIssuesOpen(false);
                        setMapFocus({ id, tick: Date.now() });
                      }}
                      onMoveAfter={(id, afterId) => {
                        setMapIssuesOpen(false);
                        moveQuestionAfter(id, afterId);
                      }}
                      onFixRule={(ruleId) => {
                        setMapIssuesOpen(false);
                        selectOnMap({ kind: "rule", id: ruleId });
                      }}
                      onDeleteEnding={(id) => {
                        setMapIssuesOpen(false);
                        requestDeleteEnding(id);
                      }}
                    />
                  </BottomSheet>
                </>
              )}

              {/* Phones: one tab bar for the whole form (phone fixes P1-3). */}
              <FormPhoneTabs
                // Hidden while typing: on iOS it rode up over the card (phone
                // typing fix).
                className={cn("lg:hidden", keyboardOpen && "hidden")}
                formId={formId}
                active={mobilePane === "design" ? "design" : "questions"}
                responseCount={responseCount}
                onPick={(tab) => {
                  if (tab === "design") setSelection({ kind: "theme" });
                  else setMobilePane("questions");
                }}
              />

              {narrow && selection.kind === "calculation" && (
                <BottomSheet
                  open={calcSheetOpen}
                  onOpenChange={setCalcSheetOpen}
                  title="Calculation"
                  className="h-[92dvh]"
                  footer={
                    <Button
                      className="h-12 w-full"
                      onClick={() => setCalcSheetOpen(false)}
                    >
                      Done
                    </Button>
                  }
                >
                  {calculationEditor(selection.id, true)}
                </BottomSheet>
              )}

              <PublishedSheet
                open={sharingSheet !== null}
                onOpenChange={(open) => !open && setSharingSheet(null)}
                formId={formId}
                slug={liveSlug}
                title={currentTitle}
                republished={sharingSheet?.republished ?? false}
              />

              <SaveTemplateDialog
                formId={formId}
                formTitle={currentTitle}
                open={savingTemplate}
                onOpenChange={setSavingTemplate}
              />

              {chainOpen && (
                <ChainDialogLoader
                  sheetAllowed={Boolean(entitlements?.data_lookups)}
                  onCreate={addChain}
                  onClose={() => setChainOpen(false)}
                />
              )}
              <AlertDialog open={confirmUnpublish} onOpenChange={setConfirmUnpublish}>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogMedia>
                      <EyeOff />
                    </AlertDialogMedia>
                    <AlertDialogTitle>Unpublish this form?</AlertDialogTitle>
                    <AlertDialogDescription>
                      Its public link and any embeds stop working straight away. Your form
                      and its responses are kept, and you can publish it again whenever
                      you like.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Keep it live</AlertDialogCancel>
                    <AlertDialogAction onClick={() => void handleUnpublish()}>
                      Unpublish
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>

              <AlertDialog
                open={pendingTypeChange !== null}
                onOpenChange={(open) => !open && setPendingTypeChange(null)}
              >
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>
                      Change to{" "}
                      {pendingTypeChange &&
                        QUESTION_TYPE_META[pendingTypeChange.to].label}
                      ?
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                      {pendingTypeChange?.lossy &&
                        "This question's settings (options, limits, validation) will reset. "}
                      {pendingTypeChange &&
                        pendingTypeChange.brokenRuleIds.length > 0 &&
                        `${pendingTypeChange.brokenRuleIds.length} logic rule${pendingTypeChange.brokenRuleIds.length === 1 ? "" : "s"} based on its answer will be removed. `}
                      Responses you&apos;ve already collected keep their answers.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={() => {
                        if (pendingTypeChange) {
                          applyTypeChange(
                            pendingTypeChange.question,
                            pendingTypeChange.to,
                          );
                        }
                        setPendingTypeChange(null);
                      }}
                    >
                      Change type
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>

              <AlertDialog open={confirmIssues} onOpenChange={setConfirmIssues}>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogMedia>
                      <AlertTriangle />
                    </AlertDialogMedia>
                    <AlertDialogTitle>
                      {logicIssues.length > 0 ? (
                        <>
                          Publish with {logicIssues.length} logic issue
                          {logicIssues.length === 1 ? "" : "s"}?
                        </>
                      ) : (
                        <>
                          Publish with {gifsMissingAlt.length} GIF
                          {gifsMissingAlt.length === 1 ? "" : "s"} not described?
                        </>
                      )}
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                      {logicIssues.length > 0 && (
                        <>
                          {logicIssues.length === 1 ? "A jump has" : "Some jumps have"}{" "}
                          nowhere to go. Until{" "}
                          {logicIssues.length === 1 ? "it's" : "they're"} fixed, people
                          who reach {logicIssues.length === 1 ? "it" : "them"} carry on to
                          the next question.{" "}
                        </>
                      )}
                      {gifsMissingAlt.length > 0 && (
                        <>
                          {gifsMissingAlt.length === 1 ? "A GIF has" : "Some GIFs have"}{" "}
                          no text alternative, so screen readers can&apos;t say what{" "}
                          {gifsMissingAlt.length === 1 ? "it shows" : "they show"}. Add
                          one in Media.
                        </>
                      )}
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel onClick={goToLogicIssue}>
                      Fix it first
                    </AlertDialogCancel>
                    <AlertDialogAction onClick={() => void handlePublish()}>
                      Publish anyway
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>

              <AlertDialog
                open={pendingDelete !== null}
                onOpenChange={(open) => !open && setPendingDelete(null)}
              >
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogMedia>
                      <GitBranch />
                    </AlertDialogMedia>
                    <AlertDialogTitle>
                      {pendingDelete?.kind === "ending"
                        ? `Delete the ending “${pendingDelete.label || "Untitled ending"}”?`
                        : `Delete “${pendingDelete?.label || "Untitled question"}”?`}
                    </AlertDialogTitle>
                    <AlertDialogDescription>
                      {pendingDelete && deleteSummary(pendingDelete)}
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  {pendingDelete && (
                    <ul className="flex max-h-56 flex-col gap-1.5 overflow-y-auto">
                      {allRules(schema)
                        .map((rule, i) => ({ rule, n: i + 1 }))
                        .filter(
                          ({ rule }) =>
                            pendingDelete.ruleIds.includes(rule.id) ||
                            (pendingDelete.kind === "question" &&
                              pendingDelete.unsetIds.includes(rule.id)),
                        )
                        .map(({ rule, n }) => (
                          <li
                            key={rule.id}
                            className="bg-background flex items-center gap-2 rounded-sm px-2.5 py-[7px] text-[13px]"
                          >
                            <b className="bg-secondary text-primary grid size-5 shrink-0 place-items-center rounded-full text-[11px]">
                              {n}
                            </b>
                            <span className="min-w-0 flex-1">
                              {describeRule(rule, schema)}
                            </span>
                            {pendingDelete.kind === "question" &&
                              pendingDelete.unsetIds.includes(rule.id) && (
                                <span className="text-destructive shrink-0 text-xs font-medium">
                                  Stays, to fix
                                </span>
                              )}
                          </li>
                        ))}
                      {pendingDelete.questionIds.map((qid) => (
                        <li
                          key={qid}
                          className="bg-background flex items-center gap-2 rounded-sm px-2.5 py-[7px] text-[13px]"
                        >
                          <span className="min-w-0">
                            {questionName(schema, qid)}: its show condition or check uses
                            this, so that part goes too.
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction
                      variant="destructive"
                      onClick={confirmPendingDelete}
                    >
                      <Trash2 /> Delete
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          </OptionLimitsProvider>
        </BuilderLimitsContext.Provider>
      </HtmlBlocksBuilderProvider>
    </BuilderCapabilitiesContext.Provider>
  );
}

/** Which questions and endings a form has, in order: what Undo treats as
 * structure (QA FC15-23). */
function structureOf(schema: FormSchemaV1): string {
  const questions = [...schema.questions]
    .sort((a, b) => a.order - b.order)
    .map((q) => q.id)
    .join(",");
  return `${questions}|${schema.endings.map((e) => e.id).join(",")}`;
}

/** What to say under a question whose text has placeholders that show
 * as blank (QA FC15-41), or null. */
function recallWarningFor(schema: FormSchemaV1, question: QuestionV1): string | null {
  const unknown = [
    ...new Set([
      // Choices, placeholders and the button too (P1 spec 14).
      ...pipeTexts(question).flatMap((text) =>
        unknownRecallTokens(text, schema, question.id),
      ),
    ]),
  ];
  if (unknown.length === 0) return null;
  return `${unknown.join(", ")} ${unknown.length === 1 ? "doesn't" : "don't"} match an earlier answer, a score or a URL field, so ${unknown.length === 1 ? "it shows" : "they show"} as blank. Type @ to pick one.`;
}

/** An archived form's builder: say so, and restore it here (it comes
 * back unpublished) rather than offering Publish (QA FC17-01). */
function ArchivedNotice({ formId }: { formId: string }) {
  const router = useRouter();
  const archive = useArchiveForm(() => router.refresh());
  return (
    <div
      role="status"
      className="border-ink bg-accent text-foreground flex shrink-0 flex-wrap items-center gap-3 border-b px-4 py-2 text-[13px]"
    >
      <span>
        This form is archived: its link says it&apos;s no longer available. Restore it to
        publish again.
      </span>
      <Button
        size="sm"
        variant="outline"
        className="h-7"
        disabled={archive.pending}
        onClick={() => archive.run(formId, false)}
      >
        Restore
      </Button>
    </div>
  );
}

/** The top of a full-screen pane on a phone: back to the questions. */
function PhoneBackBar({
  onBack,
  children,
  label = "Back to questions",
}: {
  onBack: () => void;
  children: React.ReactNode;
  label?: string;
}) {
  return (
    <div className="border-border bg-card sticky top-0 z-10 flex h-[52px] items-center gap-1 border-b pr-4 pl-1 lg:hidden">
      <button
        type="button"
        onClick={onBack}
        aria-label={label}
        className="fc-focus hover:bg-hover-wash grid size-11 place-items-center rounded-full"
      >
        <ChevronLeft className="size-[22px]" />
      </button>
      <h2 className="truncate text-[16px] font-bold">{children}</h2>
    </div>
  );
}
