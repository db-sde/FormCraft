import { readableTitle } from "@/domains/logic/recall-pattern";
import { upgradeDefaultTheme } from "@/domains/themes/presets";
import { withChoiceSnapshots } from "@/domains/sources/serve";
import { withDependentChoices } from "@/domains/choice-lists/queries";
import { HAIKUFORM_DEFAULT } from "@/domains/themes/presets";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { customAlphabet, nanoid } from "nanoid";
import { slugify } from "@/domains/workspaces";
import {
  parseFormSchema,
  sameFormSchema,
  validateForPublish,
  validateSemantics,
} from "./schema/validate";
import { compileFormSchema, type CompiledFormV1 } from "./schema/compile";
import { FormSchemaError } from "./schema/validate";
import type { FormSchemaV1 } from "./schema/v1";
import { availabilityOf } from "./availability";
import { readKioskConfig, type KioskConfig } from "./kiosk";
import { readSeoLive, type FormSeoLive } from "./seo";
import { assertBlockLocks } from "@/domains/blocks/queries";
import { publishedVersionNumber } from "./versions/history";
import { getWorkspacePlan } from "@/domains/billing/entitlements";
import { publishBlockedBy } from "@/domains/billing/schema-features";
import { TYPE_HELPER_TEXT, welcomeTakesNewName } from "./builder";
import { readDuplicateBlocking, type DuplicateBlocking } from "./duplicate-blocking";

type Client = SupabaseClient<Database>;

/** 6 chars of [a-z0-9] ≈ 2.2 billion combinations per title prefix. */
const slugSuffix = customAlphabet("abcdefghijklmnopqrstuvwxyz0123456789", 6);

/** form_versions.schema is validated end-to-end by FormSchemaV1 before
 * it's ever written (see docs/form-schema.md); this cast is only about
 * `logic[].value` being `z.unknown()` at the type level (it holds a
 * respondent-comparable answer value, which is always JSON-serializable
 * by construction, just not provably so to the type checker). */
function toJson(schema: FormSchemaV1): Json {
  return schema as unknown as Json;
}

/** Draft: never published. Live: a published version is serving.
 * Unpublished: it was live, then taken down (versions archived). */
/** "archived": set by the form pages from the form itself, never by
 * publishStateFrom (QA FC17-P16). */
export type PublishState = "draft" | "live" | "unpublished" | "archived";

/** Whether a version counts toward the publish state: an import's
 * snapshot of past responses (P3 spec 60) is archived but was never
 * published, so it doesn't make a form "Unpublished". */
export const everLive = (v: { status: string; published_at: string | null }) =>
  v.status !== "archived" || v.published_at !== null;

export function publishStateFrom(versionStatuses: string[]): PublishState {
  if (versionStatuses.includes("published")) return "live";
  return versionStatuses.includes("archived") ? "unpublished" : "draft";
}

export type FormListItem = {
  id: string;
  title: string;
  slug: string;
  updatedAt: string;
  hasPublishedVersion: boolean;
  publishState: PublishState;
  /** Submitted responses. */
  responseCount: number;
  /** Respondents who answered something but never submitted. */
  incompleteCount: number;
  /** Submitted, and nobody on the team has opened them yet (P1-7). */
  newCount: number;
  createdAt: string;
  /** Who made it (for "Created by me"). */
  createdBy: string | null;
  /** The folder it's filed in; null = not in a folder. */
  folderId: string | null;
  /** Enough of the draft to draw the dashboard card's preview. */
  preview: FormPreview;
  /** Live, but past its close date or response cap (F-46, F-47), or
   * not open yet (P1 spec 5). */
  closed: "closed" | "full" | "scheduled" | null;
  /** When a scheduled form opens. */
  opensAt?: string | null;
  /** Archived: hidden from the main list and closed to responses. */
  archived: boolean;
  /** Its last new-response email didn't go (set by the dashboard). */
  emailWarning?: boolean;
};

/** The first real question of a form, drawn in the form's own theme on
 * dashboard and template cards. */
export type FormPreview = {
  theme: FormSchemaV1["theme"];
  question: string;
  /** Up to four answer chips (options, scale numbers, Yes/No…). */
  chips: string[];
};

const DEFAULT_PREVIEW_THEME: FormSchemaV1["theme"] = {
  primaryColor: "#0f172a",
  backgroundColor: "#ffffff",
  fontFamily: "inter",
  buttonStyle: "rounded",
};

/** Builds a card preview from a schema without trusting its shape —
 * a malformed draft still gets a sensible card. */
export function previewFromSchema(raw: unknown): FormPreview {
  const schema = (raw ?? {}) as Partial<FormSchemaV1>;
  // An old default look shows as Haikuform's, as the form itself does
  // (phone fixes P2-11: navy OK buttons on older forms' cards).
  const theme = upgradeDefaultTheme({
    ...DEFAULT_PREVIEW_THEME,
    ...(schema.theme ?? {}),
  });
  const questions = [...(schema.questions ?? [])].sort(
    (a, b) => (a.order ?? 0) - (b.order ?? 0),
  );
  const first =
    questions.find(
      (q) =>
        q.type !== "welcome_screen" && q.type !== "statement" && q.type !== "page_break",
    ) ?? questions[0];
  if (!first)
    return { theme, question: schema.meta?.title ?? "Untitled form", chips: [] };

  let chips: string[] = [];
  const settings = (first.settings ?? {}) as Record<string, unknown>;
  switch (first.type) {
    case "single_select":
    case "multi_select":
    case "dropdown":
      chips = ((settings.options as { label?: string }[] | undefined) ?? [])
        .map((o) => o.label ?? "")
        .filter(Boolean);
      break;
    case "yes_no":
      chips = [
        (settings.yesLabel as string | undefined) || "Yes",
        (settings.noLabel as string | undefined) || "No",
      ];
      break;
    case "rating":
      chips = Array.from({ length: Math.min(Number(settings.scale) || 5, 5) }, (_, i) =>
        String(i + 1),
      );
      break;
    case "opinion_scale": {
      const max = Number(settings.max ?? 10);
      chips = [max - 3, max - 2, max - 1, max].filter((n) => n >= 0).map(String);
      break;
    }
    case "slider":
      chips = [String(settings.min ?? 0), String(settings.max ?? 100)];
      break;
    case "file_upload":
      chips = ["Upload"];
      break;
    case "signature":
      chips = ["Sign here"];
      break;
    case "media":
      chips = [settings.kind === "video" ? "Record video" : "Record audio"];
      break;
    case "products":
      chips = ((settings.items as { label?: string }[] | undefined) ?? [])
        .map((i) => i.label ?? "")
        .filter(Boolean)
        .slice(0, 3);
      break;
    case "contact_info":
      chips = ["Name", "Email"];
      break;
    case "ranking":
      chips = ((settings.options as { label?: string }[] | undefined) ?? [])
        .map((o, i) => `${i + 1}. ${o.label ?? ""}`)
        .slice(0, 3);
      break;
    case "matrix":
      chips = ((settings.columns as { label?: string }[] | undefined) ?? [])
        .map((c) => c.label ?? "")
        .filter(Boolean);
      break;
    case "address":
      chips = ["Street", "City"];
      break;
  }
  return {
    theme,
    question: readableTitle(first.label ?? "", questions, "Untitled question"),
    chips: chips.slice(0, 4),
  };
}

/** A minimal but valid draft schema for a brand-new form: a welcome
 * screen leads to one starter question, then the default ending. Kept
 * intentionally small — the builder is where a creator actually shapes
 * the form. */
/** A blank form (QA FC4-26): only its welcome screen, for a creator who
 * would rather add every question themselves than reshape the starter. */
export function blankFormSchema(title: string): FormSchemaV1 {
  const starter = starterFormSchema(title);
  return { ...starter, questions: starter.questions.slice(0, 1) };
}

export function starterFormSchema(title: string): FormSchemaV1 {
  return {
    schemaVersion: 1,
    meta: { title },
    // New forms only: ones made before keep white and navy (the
    // "White & navy" preset), as their published versions are frozen.
    theme: { ...HAIKUFORM_DEFAULT, preset: "haikuform" },
    endings: [{ id: "ending_default", title: "Thank you!", isDefault: true }],
    questions: [
      {
        id: "q_welcome",
        type: "welcome_screen",
        order: 0,
        label: title,
        description: "This will only take a minute.",
        required: false,
        settings: { buttonLabel: "Start" },
      },
      {
        id: `q_${nanoid(10)}`,
        type: "long_text",
        order: 1,
        label: "What can we help you with?",
        required: true,
        settings: {},
      },
      // Lead capture sits before the last question: once the respondent
      // moves past it their details are saved, even if they never finish.
      {
        id: `q_${nanoid(10)}`,
        type: "contact_info",
        order: 2,
        label: "Where can we reach you?",
        description: TYPE_HELPER_TEXT.contact_info,
        required: true,
        settings: {
          fields: ["name", "email", "phone"],
          requiredFields: ["name", "email"],
        },
      },
      {
        id: `q_${nanoid(10)}`,
        type: "long_text",
        order: 3,
        label: "Anything else we should know?",
        required: false,
        settings: {},
      },
    ],
    logic: [],
  };
}

export async function listFormsForWorkspace(
  supabase: Client,
  workspaceId: string,
  options: { archived?: boolean } = {},
): Promise<FormListItem[]> {
  let query = supabase
    .from("forms")
    .select(
      "id, title, slug, updated_at, created_at, created_by, folder_id, opens_at, closes_at, response_cap, archived_at, staff_paused_at, form_versions(status, published_at), draft:form_versions(schema), completed:responses(count), incomplete:responses(count), accepted:responses(count), unseen:responses(count)",
    )
    .eq("workspace_id", workspaceId)
    .is("deleted_at", null);
  query = options.archived
    ? query.not("archived_at", "is", null)
    : query.is("archived_at", null);
  const { data, error } = await query
    // These filter the embedded rows, not the forms.
    .eq("draft.status", "draft")
    // Live responses only, as the Responses page counts them: a test
    // response isn't one (round-two retest).
    .eq("completed.status", "completed")
    .eq("completed.is_test", false)
    .eq("incomplete.status", "partial")
    .eq("incomplete.is_test", false)
    // What a response cap counts: completed, not suspected spam.
    .eq("accepted.status", "completed")
    .eq("accepted.spam_suspected", false)
    .eq("unseen.status", "completed")
    .eq("unseen.is_test", false)
    .is("unseen.seen_at", null)
    .order("updated_at", { ascending: false });

  if (error) throw error;

  const now = new Date();
  return (data ?? []).map((form) => {
    const availability = availabilityOf(
      {
        pausedByStaff: form.staff_paused_at !== null,
        opensAt: form.opens_at,
        closesAt: form.closes_at,
        closedMessage: null,
        responseCap: form.response_cap,
        fullMessage: null,
      },
      form.accepted?.[0]?.count ?? 0,
      now,
    );
    return {
      id: form.id,
      title: form.title,
      slug: form.slug,
      updatedAt: form.updated_at,
      hasPublishedVersion: (form.form_versions ?? []).some(
        (v) => v.status === "published",
      ),
      publishState: publishStateFrom(
        (form.form_versions ?? []).filter(everLive).map((v) => v.status),
      ),
      responseCount: form.completed?.[0]?.count ?? 0,
      incompleteCount: form.incomplete?.[0]?.count ?? 0,
      newCount: form.unseen?.[0]?.count ?? 0,
      createdAt: form.created_at,
      createdBy: form.created_by,
      folderId: form.folder_id,
      preview: previewFromSchema(form.draft?.[0]?.schema),
      closed: availability.open ? null : availability.reason,
      opensAt: form.opens_at,
      archived: form.archived_at !== null,
    };
  });
}

/** Archives a form (hidden and closed to responses, nothing deleted) or
 * restores it. Every plan (pricing doc). */
export type UpcomingBooking = {
  id: string;
  starts_at: string;
  attendee_name: string | null;
};

export type ArchiveResult =
  | { ok: true; cancelled: number }
  | { ok: false; code: "denied" | "not_found" }
  | { ok: false; code: "upcoming_bookings"; count: number; bookings: UpcomingBooking[] };

/**
 * Archives a form (developer spec item 4): unpublished, its link shows
 * "no longer available", queued deliveries cancelled, A/B tests stopped.
 * Refused while bookings are coming up unless `keepBookings` (their
 * reminders still go out). The database checks the caller's role.
 */
export async function archiveForm(
  supabase: Client,
  formId: string,
  keepBookings = false,
): Promise<ArchiveResult> {
  const { data, error } = await supabase.rpc("archive_form", {
    p_form_id: formId,
    p_keep_bookings: keepBookings,
  });
  if (error) throw error;
  return data as unknown as ArchiveResult;
}

/** Restores an archived form, unpublished, with everything it had. */
export async function restoreForm(
  supabase: Client,
  formId: string,
): Promise<{ ok: true } | { ok: false; code: "denied" | "not_found" }> {
  const { data, error } = await supabase.rpc("restore_form", { p_form_id: formId });
  if (error) throw error;
  return data as unknown as { ok: true } | { ok: false; code: "denied" | "not_found" };
}

/**
 * Creates a form + its initial draft version. `initialSchema` defaults
 * to the blank starter schema; passing a template's schema instead
 * (see @/domains/templates) reuses this exact same slug-allocation and
 * insert logic rather than duplicating it — a template-created form is
 * just a form whose first draft didn't start blank.
 */
export async function createFormWithDraft(
  supabase: Client,
  workspaceId: string,
  userId: string,
  title: string,
  initialSchema?: FormSchemaV1,
): Promise<{ id: string }> {
  // Slugs are globally unique (the public URL is /f/<slug> with no
  // workspace in it), so a readable prefix alone can't work: counting
  // up "untitled-form", "-1", "-2"… collides across every customer who
  // ever leaves a form untitled and ran out after five. A random
  // suffix makes collisions vanishingly rare; the loop only covers
  // that rare case.
  const baseSlug = slugify(title).slice(0, 48) || "form";
  // "One response per browser" in a template (polls) is now duplicate
  // blocking's "Same browser", a setting on the form (P1 spec 8).
  const oneEach = initialSchema?.meta.oneResponsePerPerson === true;
  const schema = initialSchema
    ? {
        ...initialSchema,
        meta: { ...initialSchema.meta, oneResponsePerPerson: undefined },
      }
    : undefined;

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const slug = `${baseSlug}-${slugSuffix()}`;
    // One transaction: the form and its first draft exist together or
    // not at all (a failure can't leave a draft-less form behind).
    const { data: formId, error } = await supabase.rpc("create_form_with_draft", {
      p_workspace_id: workspaceId,
      p_title: title,
      p_slug: slug,
      p_schema: toJson(schema ?? starterFormSchema(title)),
      p_created_by: userId,
    });

    if (error) {
      if (error.code === "23505") continue; // slug taken — try another suffix
      throw error;
    }
    if (oneEach) {
      const { error: settingError } = await supabase
        .from("forms")
        .update({ duplicate_blocking: { method: "browser", window: "all" } })
        .eq("id", formId)
        .eq("workspace_id", workspaceId);
      if (settingError) throw settingError;
    }
    return { id: formId };
  }

  throw new Error("failed to allocate a unique form slug after 5 attempts");
}

export type DraftForEdit = {
  formId: string;
  formTitle: string;
  draftVersionId: string;
  revision: number;
  schema: FormSchemaV1;
};

/** Loads a form's draft version for the builder. Returns null if the
 * form doesn't exist, isn't in this workspace, is soft-deleted, or (in
 * practice never, given the draft-uniqueness constraint) has no draft
 * row. RLS still scopes the underlying query — this is belt-and-braces
 * against a forged id in the route param. */
export async function getDraftForEdit(
  supabase: Client,
  formId: string,
  workspaceId: string,
): Promise<DraftForEdit | null> {
  // The form and its draft in one request.
  const { data: form, error } = await supabase
    .from("forms")
    .select("id, title, draft:form_versions(id, schema, revision)")
    .eq("id", formId)
    .eq("workspace_id", workspaceId)
    .is("deleted_at", null)
    .eq("draft.status", "draft")
    .maybeSingle();

  if (error) throw error;
  const draft = form?.draft?.[0];
  if (!form || !draft) return null;

  return {
    formId: form.id,
    formTitle: form.title,
    draftVersionId: draft.id,
    revision: draft.revision,
    schema: parseFormSchema(draft.schema),
  };
}

export class StaleDraftError extends Error {
  constructor() {
    super("the draft was changed elsewhere — reload before saving again");
    this.name = "StaleDraftError";
  }
}

/**
 * Compare-and-set draft save: only applies if `expectedRevision` still
 * matches what's stored (see migration 00000000000008 and
 * ARCHITECTURE.md's autosave section). Validates structurally +
 * semantically before writing — publish-time compilation (reachability/
 * cycle checks) happens separately, only at publish, so an in-progress
 * edit (e.g. a logic rule pointing at a question not yet added) can be
 * saved as a draft without blocking the creator.
 */
export async function saveDraftSchema(
  supabase: Client,
  draftVersionId: string,
  expectedRevision: number,
  schema: FormSchemaV1,
): Promise<{ revision: number }> {
  const parsed = parseFormSchema(schema);
  validateSemantics(parsed);
  // Copies of shared blocks are locked (F-09): checked against the
  // block's version in the form's own workspace.
  if (parsed.questions.some((q) => q.block)) {
    const { data: owner } = await supabase
      .from("form_versions")
      .select("forms!inner(workspace_id)")
      .eq("id", draftVersionId)
      .maybeSingle();
    const workspaceId = (owner?.forms as { workspace_id: string } | undefined)
      ?.workspace_id;
    if (workspaceId) await assertBlockLocks(supabase, workspaceId, parsed);
  }

  const { data, error } = await supabase
    .from("form_versions")
    .update({ schema: toJson(parsed), revision: expectedRevision + 1 })
    .eq("id", draftVersionId)
    .eq("status", "draft")
    .eq("revision", expectedRevision)
    .select("revision")
    .maybeSingle();

  if (error) throw error;
  if (!data) throw new StaleDraftError();

  return { revision: data.revision };
}

export type PublishInfo = {
  slug: string;
  isPublished: boolean;
  publishedAt: string | null;
  publishedVersionNumber: number | null;
  /** The draft has edits respondents can't see until the next publish. */
  hasUnpublishedChanges: boolean;
  /** What respondents see now, for the builder to tell whether an edit
   * undone brings the draft back to it. */
  publishedSchema: Json | null;
};

export async function getPublishInfo(
  supabase: Client,
  formId: string,
): Promise<PublishInfo | null> {
  const [{ data: form, error: formError }, { data: versions, error: versionsError }] =
    await Promise.all([
      supabase.from("forms").select("slug").eq("id", formId).maybeSingle(),
      supabase
        .from("form_versions")
        .select("status, schema, published_at, version_number")
        .eq("form_id", formId)
        .in("status", ["published", "draft"]),
    ]);
  if (formError) throw formError;
  if (!form) return null;
  if (versionsError) throw versionsError;

  const published = versions?.find((v) => v.status === "published");
  const draft = versions?.find((v) => v.status === "draft");

  return {
    slug: form.slug,
    isPublished: Boolean(published),
    publishedAt: published?.published_at ?? null,
    publishedVersionNumber: published?.version_number ?? null,
    hasUnpublishedChanges:
      published !== undefined &&
      draft !== undefined &&
      !sameFormSchema(published.schema, draft.schema),
    publishedSchema: published?.schema ?? null,
  };
}

/**
 * Publishing pipeline: load the draft, run it through the full
 * validation chain (structural → semantic → publication compile — the
 * last stage is the strict one, checking reachability and inescapable
 * loops per docs/form-schema.md), then archive the current published
 * version and insert the new one atomically via the
 * publish_form_version RPC. The draft row is never touched — publish
 * only ever reads it.
 */
export type PublishResult = {
  compiled: CompiledFormV1;
  versionNumber: number;
  publishedAt: string;
};

export async function publishForm(
  supabase: Client,
  formId: string,
  /** Service-role client. Publishing isn't available to end users'
   * sessions (they could publish arbitrary JSON); the caller's own
   * client is only used to prove they can read this form's draft. */
  admin: Client,
  publishedBy?: string,
): Promise<PublishResult> {
  const { data: draft, error: draftError } = await supabase
    .from("form_versions")
    .select("schema, forms!inner(workspace_id, archived_at)")
    .eq("form_id", formId)
    .eq("status", "draft")
    .single();
  if (draftError) throw draftError;
  // An archived form is restored before it's published (QA FC17-01; the
  // database refuses it too).
  if ((draft.forms as { archived_at: string | null }).archived_at) {
    throw new FormSchemaError("form is archived", "form_archived", {
      message: "This form is archived. Restore it first, then publish.",
    });
  }

  const parsed = parseFormSchema(draft.schema);
  validateForPublish(parsed);
  await assertBlockLocks(
    supabase,
    (draft.forms as { workspace_id: string }).workspace_id,
    parsed,
  );
  // Paid features inside the form must be on the workspace's plan.
  const { entitlements } = await getWorkspacePlan(
    admin,
    (draft.forms as { workspace_id: string }).workspace_id,
  );
  const blocked = publishBlockedBy(parsed, entitlements);
  if (blocked) throw new FormSchemaError(blocked, "not_on_plan");
  // Outcome quizzes (P3 spec 56): outcomes responses have stay, by key.
  {
    const { missingUsedOutcome, usedOutcomeKeys } =
      await import("@/domains/quiz/outcome-results");
    const missing = missingUsedOutcome(parsed, await usedOutcomeKeys(admin, formId));
    if (missing)
      throw new FormSchemaError("outcome in use", "outcome_in_use", { message: missing });
  }
  // A reward game (P3 spec 58) publishes only when it passes its checks:
  // chances add to 100%, the legal tick, the promoter, no payment step.
  const rewards = await import("@/domains/gamification/game");
  {
    const problems = await rewards.gameProblems(admin, formId, entitlements, parsed);
    if (problems.length)
      throw new FormSchemaError("reward game not ready", "reward_not_ready", {
        message: problems[0],
      });
  }
  const compiled = compileFormSchema(parsed);

  const { data, error } = await admin.rpc("publish_form_version", {
    target_form_id: formId,
    compiled_schema: toJson(compiled.schema),
  });
  if (error) throw error;
  if (!data) throw new Error("publish_form_version returned no row");
  if (publishedBy) {
    await admin
      .from("form_versions")
      .update({ published_by: publishedBy })
      .eq("id", data.id);
  }
  // The reward game goes live with the form (P3 spec 58).
  await rewards.markGameLive(admin, formId);
  // The form's email templates, kept against this version (spec item 2).
  await admin
    .rpc("snapshot_email_templates", { p_form_id: formId, p_form_version_id: data.id })
    .then(
      () => undefined,
      () => undefined,
    );
  // Limits per option (P2 spec 12) follow the version now live. Without
  // them limits wouldn't be enforced, so a failure here is the publish's.
  {
    const { syncOptionLimits } = await import("@/domains/limits/server");
    await syncOptionLimits(admin, formId, compiled.schema);
  }
  // Link preview settings go live with the publish (developer spec 1).
  try {
    const { publishSeo } = await import("./seo-publish");
    await publishSeo(admin, {
      formId,
      workspaceId: (draft.forms as { workspace_id: string }).workspace_id,
      schema: compiled.schema,
      entitlements,
    });
  } catch {
    // The form is live; its preview falls back to the defaults.
  }

  return {
    compiled,
    // As Version history numbers it: the first publish is 1 (QA FC15-24).
    versionNumber:
      (await publishedVersionNumber(admin, formId, data.id)) ?? data.version_number,
    publishedAt: data.published_at!,
  };
}

/** The schema respondents are currently being served, or null when the
 * form isn't live. */
export async function getPublishedSchema(
  supabase: Client,
  formId: string,
): Promise<FormSchemaV1 | null> {
  const { data, error } = await supabase
    .from("form_versions")
    .select("schema")
    .eq("form_id", formId)
    .eq("status", "published")
    .maybeSingle();
  if (error) throw error;
  return data ? parseFormSchema(data.schema) : null;
}

/** Unpublish = archive the currently published version, no
 * replacement. The public runtime treats an unpublished form as
 * unavailable (no `published` row to read) rather than deleting
 * anything. */
export async function unpublishForm(supabase: Client, formId: string): Promise<void> {
  const { error } = await supabase.rpc("unpublish_form", { target_form_id: formId });
  if (error) throw error;
}

export const MAX_FORM_TITLE_LENGTH = 200;

/** Renames the form as creators see it on the dashboard. The slug (and
 * so any shared public link) deliberately never changes on rename. */
/**
 * Renames a form. A form that has never been published also gets a link
 * that matches its new name — as long as its link is still the one made
 * from its old name (a link someone chose themselves is never changed,
 * and once a form has been live its link may be out in the world).
 * Returns the form's link, changed or not.
 */
export async function renameForm(
  supabase: Client,
  formId: string,
  workspaceId: string,
  title: string,
): Promise<{ slug: string; previousTitle: string }> {
  const { data: form, error: readError } = await supabase
    .from("forms")
    .select("title, slug, form_versions(status)")
    .eq("id", formId)
    .eq("workspace_id", workspaceId)
    .is("deleted_at", null)
    .maybeSingle();
  if (readError) throw readError;
  if (!form) throw new Error("form not found");

  const everLive = (form.form_versions ?? []).some((v) => v.status !== "draft");
  const madeFromOldName = new RegExp(
    `^${slugify(form.title).slice(0, 48) || "form"}-[a-z0-9]{6}$`,
  ).test(form.slug);
  const prefix = slugify(title).slice(0, 48) || "form";
  const followName = !everLive && madeFromOldName && !form.slug.startsWith(`${prefix}-`);

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const slug = followName ? `${prefix}-${slugSuffix()}` : form.slug;
    const { error } = await supabase
      .from("forms")
      .update(followName ? { title, slug } : { title })
      .eq("id", formId)
      .eq("workspace_id", workspaceId)
      .is("deleted_at", null);
    if (!error) return { slug, previousTitle: form.title };
    if (!(followName && error.code === "23505")) throw error;
  }
  throw new Error("failed to allocate a unique form slug after 5 attempts");
}

/** A form renamed from the dashboard: the draft takes the new name (bug
 * list HF-74: the builder and its theme preview showed the old one), and
 * a copy's welcome title, if it's still the original form's name, takes
 * it too (QA FC5-11). */
export async function renameCopiedWelcome(
  supabase: Client,
  formId: string,
  previousTitle: string,
  title: string,
): Promise<void> {
  const { data: draft } = await supabase
    .from("form_versions")
    .select("id, revision, schema")
    .eq("form_id", formId)
    .eq("status", "draft")
    .maybeSingle();
  if (!draft) return;
  const schema = parseFormSchema(draft.schema);
  const welcome = schema.questions.find((q) => q.type === "welcome_screen");
  const welcomeFollows = !!welcome && welcomeTakesNewName(welcome.label, previousTitle);
  if (!welcomeFollows && schema.meta.title === title) return;
  await saveDraftSchema(supabase, draft.id, draft.revision, {
    ...schema,
    meta: { ...schema.meta, title },
    questions: welcomeFollows
      ? schema.questions.map((q) =>
          q.id === welcome.id ? { ...q, label: title.slice(0, 1000) } : q,
        )
      : schema.questions,
  });
}

/** Copies a form's current *draft* into a brand-new, unpublished form,
 * along with how it treats unfinished responses (a copy of a form that
 * deliberately doesn't keep them shouldn't start keeping them).
 * Responses, integrations, and publish state are never copied. */
export async function duplicateForm(
  supabase: Client,
  formId: string,
  workspaceId: string,
  userId: string,
): Promise<{ id: string } | null> {
  const draft = await getDraftForEdit(supabase, formId, workspaceId);
  if (!draft) return null;
  const title = `${draft.formTitle} (copy)`.slice(0, MAX_FORM_TITLE_LENGTH);
  const settings = await getFormSettings(supabase, formId, workspaceId);
  const copy = await createFormWithDraft(supabase, workspaceId, userId, title, {
    ...draft.schema,
    meta: { ...draft.schema.meta, title },
  });
  if (copy && settings) {
    await updatePartialResponseSettings(supabase, copy.id, workspaceId, {
      savePartialResponses: settings.savePartialResponses,
      partialRetentionDays: settings.partialRetentionDays,
    });
  }
  // The copy sits next to the original, so a folder view shows it too
  // (QA FC11-14).
  // Duplicate blocking (P1 spec 8) is a setting too; fingerprints, like
  // responses, stay with the original.
  const { data: source } = await supabase
    .from("forms")
    .select("folder_id, duplicate_blocking")
    .eq("id", formId)
    .eq("workspace_id", workspaceId)
    .maybeSingle();
  if (copy && (source?.folder_id || source?.duplicate_blocking)) {
    await supabase
      .from("forms")
      .update({
        ...(source.folder_id ? { folder_id: source.folder_id } : {}),
        ...(source.duplicate_blocking
          ? { duplicate_blocking: source.duplicate_blocking }
          : {}),
      })
      .eq("id", copy.id)
      .eq("workspace_id", workspaceId);
  }
  return copy;
}

export type PublicForm = {
  formId: string;
  formVersionId: string;
  /** The draft's save count, when the draft was loaded (P3 spec 55). */
  draftRevision: number | null;
  compiled: CompiledFormV1;
  /** Creator setting: autosave answers from respondents who don't finish. */
  savePartialResponses: boolean;
  /** Creator setting: respondents can get a link to finish later (P2.8). */
  resumeLinksEnabled: boolean;
  workspaceId: string;
  /** Analytics / pixel identifiers (P2.12); shown only on a plan with them. */
  tracking: {
    ga: string | null;
    gtm: string | null;
    meta: string | null;
    linkedin: string | null;
    linkedinConversion: string | null;
    tiktok: string | null;
  };
  /** Pixels wait for the respondent's consent (F-44). */
  pixelConsent: "none" | "ask";
  /** Creator setting: submitting needs a CAPTCHA (F-26). */
  captchaRequired: boolean;
  /** Duplicate response blocking (P1 spec 8), or null when off. */
  duplicateBlocking: DuplicateBlocking | null;
  /** Kiosk mode's settings (F-15); null when it's off. */
  kiosk: KioskConfig | null;
  /** Link preview and SEO as published (custom fields only on a plan
   * with them), with the share card made at publish. */
  seo: FormSeoLive;
  slug: string;
  /** The form's name as it is now (bug list HF-74): a rename shows on
   * the live page at once, without publishing again. */
  name: string;
  closesAt: string | null;
  archived: boolean;
};

export type FormSettings = {
  title: string;
  slug: string;
  savePartialResponses: boolean;
  /** Days after last activity before unfinished responses are deleted; null = keep. */
  partialRetentionDays: number | null;
  /** Respondents can get a link to finish later (P2.8). */
  resumeLinksEnabled: boolean;
};

export async function getFormSettings(
  supabase: Client,
  formId: string,
  workspaceId: string,
): Promise<FormSettings | null> {
  const { data, error } = await supabase
    .from("forms")
    .select(
      "title, slug, save_partial_responses, partial_retention_days, resume_links_enabled",
    )
    .eq("id", formId)
    .eq("workspace_id", workspaceId)
    .is("deleted_at", null)
    .maybeSingle();
  if (error) throw error;
  return data
    ? {
        title: data.title,
        slug: data.slug,
        savePartialResponses: data.save_partial_responses,
        partialRetentionDays: data.partial_retention_days,
        resumeLinksEnabled: data.resume_links_enabled,
      }
    : null;
}

export async function setResumeLinksEnabled(
  supabase: Client,
  formId: string,
  workspaceId: string,
  enabled: boolean,
): Promise<void> {
  const { error } = await supabase
    .from("forms")
    .update({ resume_links_enabled: enabled })
    .eq("id", formId)
    .eq("workspace_id", workspaceId);
  if (error) throw error;
}

export async function updatePartialResponseSettings(
  supabase: Client,
  formId: string,
  workspaceId: string,
  settings: { savePartialResponses: boolean; partialRetentionDays: number | null },
): Promise<void> {
  const { error } = await supabase
    .from("forms")
    .update({
      save_partial_responses: settings.savePartialResponses,
      partial_retention_days: settings.partialRetentionDays,
    })
    .eq("id", formId)
    .eq("workspace_id", workspaceId);
  if (error) throw error;
}

/**
 * What the public respondent runtime reads — the currently published
 * version for a slug, resolved via the anon-readable RLS policies
 * (see migration 2), never via a workspace-scoped query. Returns null
 * for a slug with no form, or a form with no published version (both
 * render the same "not available" state — see ARCHITECTURE.md).
 */
export async function getPublicFormBySlug(
  supabase: Client,
  slug: string,
  /** A draft test link (P3 spec 55): the draft as saved now. It's
   * compiled like a publish would, so a draft that couldn't be published
   * throws FormSchemaError with what to fix. */
  options: { draft?: boolean } = {},
): Promise<PublicForm | null> {
  const { data: form, error: formError } = await supabase
    .from("forms")
    .select(
      "id, workspace_id, save_partial_responses, resume_links_enabled, ga_measurement_id, gtm_container_id, meta_pixel_id, linkedin_partner_id, linkedin_conversion_id, tiktok_pixel_id, pixel_consent, captcha_required, kiosk_config, seo_live, slug, title, closes_at, archived_at, duplicate_blocking",
    )
    .eq("slug", slug)
    .is("deleted_at", null)
    .maybeSingle();
  if (formError) throw formError;
  if (!form) return null;

  const { data: version, error: versionError } = await supabase
    .from("form_versions")
    .select("id, schema, revision")
    .eq("form_id", form.id)
    .eq("status", options.draft ? "draft" : "published")
    .maybeSingle();
  if (versionError) throw versionError;
  if (!version) return null;

  // Choices from a sheet (P2 spec 11): the latest snapshot.
  const parsed = parseFormSchema(version.schema);
  if (options.draft) validateForPublish(parsed);
  // Dependent dropdowns (P3 spec 57): small lists go in whole.
  const compiled = compileFormSchema(
    await withDependentChoices(
      supabase,
      form.workspace_id,
      await withChoiceSnapshots(supabase, form.id, parsed),
    ),
  );
  return {
    formId: form.id,
    formVersionId: version.id,
    draftRevision: options.draft ? version.revision : null,
    compiled,
    savePartialResponses: form.save_partial_responses,
    resumeLinksEnabled: form.resume_links_enabled,
    workspaceId: form.workspace_id,
    tracking: {
      ga: form.ga_measurement_id,
      gtm: form.gtm_container_id,
      meta: form.meta_pixel_id,
      linkedin: form.linkedin_partner_id,
      linkedinConversion: form.linkedin_conversion_id,
      tiktok: form.tiktok_pixel_id,
    },
    pixelConsent: form.pixel_consent === "ask" ? "ask" : "none",
    captchaRequired: form.captcha_required,
    kiosk: readKioskConfig(form.kiosk_config),
    seo: readSeoLive(form.seo_live),
    slug: form.slug,
    name: form.title,
    closesAt: form.closes_at,
    archived: form.archived_at !== null,
    duplicateBlocking: readDuplicateBlocking(form.duplicate_blocking),
  };
}

export class SlugTakenError extends Error {
  constructor() {
    super("slug already in use");
    this.name = "SlugTakenError";
  }
}

/** Changes a form's public link. Slugs are globally unique (the public
 * URL has no workspace in it), so a collision is reported, not retried. */
export async function updateFormSlug(
  supabase: Client,
  formId: string,
  workspaceId: string,
  slug: string,
): Promise<void> {
  const { error } = await supabase
    .from("forms")
    .update({ slug })
    .eq("id", formId)
    .eq("workspace_id", workspaceId);
  if (error) {
    if (error.code === "23505") throw new SlugTakenError();
    throw error;
  }
}

/** What a form's phone header and tab bar show (phone fixes P1-3): its
 * name, whether it's live, and how many responses it has. */
export type FormPhoneSummary = {
  title: string;
  slug: string;
  state: PublishState;
  responseCount: number;
};

export async function getFormPhoneSummary(
  supabase: Client,
  formId: string,
  workspaceId: string,
): Promise<FormPhoneSummary | null> {
  const { data, error } = await supabase
    .from("forms")
    .select(
      "title, slug, archived_at, form_versions(status, published_at), completed:responses(count)",
    )
    .eq("id", formId)
    .eq("workspace_id", workspaceId)
    .eq("completed.status", "completed")
    .eq("completed.is_test", false)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    title: data.title,
    slug: data.slug,
    state: data.archived_at
      ? "archived"
      : publishStateFrom(
          (data.form_versions ?? []).filter(everLive).map((v) => v.status),
        ),
    responseCount: data.completed?.[0]?.count ?? 0,
  };
}
