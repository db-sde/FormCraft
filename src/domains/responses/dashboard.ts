import { consentCertificateUrl } from "@/domains/leads/certificate-url";
import type { ZoneOptions } from "@/lib/time/format";
import {
  CSV_COLUMNS as ENRICHMENT_CSV_COLUMNS,
  csvCells as enrichmentCsvCells,
  readCompany,
  type CompanyData,
} from "@/domains/enrichment/settings";
import { chatColumnsFor, formUsesChat } from "@/domains/chat-forms/records";
import { ENCRYPTED_MARKER } from "@/domains/encryption/marker";
import { localParts } from "@/domains/surveys/model";
import {
  APPROVAL_STATUSES,
  STATUS_LABEL as APPROVAL_LABEL,
  type ApprovalStatus,
} from "@/domains/approvals/flow";

const APPROVAL_DECISION_LABEL: Record<string, string> = {
  approved: "Approved",
  rejected: "Rejected",
  changes_requested: "Asked for changes",
};
import { revisionLabel } from "@/domains/testing/settings";
import { isChoicePick } from "@/domains/choice-lists/model";
import {
  QUIZ_RESPONSE_COLUMNS,
  OUTCOME_RESPONSE_COLUMNS,
  outcomeOutput,
  outcomePointColumns,
  type OutcomeOutput,
  type OutcomeRow,
  quizFields,
  quizOutput,
  type QuizOutput,
  type QuizResponseRow,
} from "@/domains/quiz/outputs";
import { publishedVersionNumber } from "@/domains/forms/versions/history";
import { withKnownOptions } from "@/domains/sources/serve";
import { displayPhone } from "@/domains/leads/phone-checks";
import { mediaNote } from "@/domains/forms/media";
import { UPLOAD_ANSWER_TYPES } from "@/domains/forms/schema/question-types";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  EMPTY_GAME_OUTPUT,
  gameFields,
  gameOutputs,
  type GameOutput,
} from "@/domains/gamification/output";
import type { Database } from "@/lib/supabase/database.types";
import { parseFormSchema } from "@/domains/forms/schema";
import type { FormSchemaV1, QuestionV1 } from "@/domains/forms/schema/v1";
import { keptDefault } from "@/domains/forms/defaults";
import {
  previewAnswerValue,
  consentTime,
  answerDetailValue,
  questionColumnLabel,
  questionColumnLabels,
  exportColumnLabels,
  exportAnswerCells,
} from "./format";
import { hasAnswer } from "@/domains/logic/validate-answer";
import { formatCalculation } from "@/domains/logic/calculations";
import { questionNumbers } from "@/domains/forms/question-numbers";
import { isReviewStatus } from "./review";
import { respondentOf } from "./respondent";
import { ABANDONED_AFTER_MINUTES, describeSource } from "./activity";
import {
  computeResponseResults,
  NO_RESULTS,
  renderForResponse,
  shownSchema,
  type ResponseResults,
} from "./results";
import { buildInsights, type Insight } from "@/domains/analytics/insights";
import {
  toCsv,
  ExportTooLargeError,
  MAX_SYNCHRONOUS_EXPORT_ROWS,
} from "@/domains/exports";
import { NON_ANSWERABLE_TYPES } from "@/domains/forms/schema/question-types";
import { isHiddenQuestion } from "@/domains/forms/hidden-ids";

type Client = SupabaseClient<Database>;

const PAGE_SIZE = 25;
/** Rows per request — must not exceed PostgREST's max_rows (1000). */
const FETCH_PAGE = 1000;
/** Response ids per `.in()` filter, keeping request URLs short. */
const ID_BATCH = 100;

export type ResponseView = "completed" | "incomplete";

/** "Responses whose answer to this choice question includes this value"
 * — an option id, or true/false for a yes/no question. */
export type AnswerFilter = { questionId: string; value: string | boolean };

/** Date ranges offered on the responses page (`?period=`). */
export const RESPONSE_PERIODS = [
  { id: "7d", label: "Last 7 days", days: 7 },
  { id: "30d", label: "Last 30 days", days: 30 },
  { id: "90d", label: "Last 90 days", days: 90 },
  { id: "all", label: "Any time", days: 0 },
] as const;

/** Longest search the responses page accepts. */
export const MAX_RESPONSE_SEARCH = 100;

/** Most rows one "selected" export or bulk action takes by id. */
export const MAX_SELECTED_IDS = 100;

/** "Delete all matching" stops here, so one request stays quick. */
export const MAX_BULK_DELETE = 5000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The responses page's filters from its URL (`period`, `ending`, `q` +
 * `a`, `search`) — shared with the exports so they hold exactly what's
 * shown. Unknown ids simply match nothing; access is still scoped by RLS. */
/** A size or industry to filter by: plain text, capped. */
function companyFilterValue(raw: string | null | undefined): string | undefined {
  const v = raw?.trim().slice(0, 120);
  return v && /^[\p{L}\p{N} ,.&+/()'-]+$/u.test(v) ? v : undefined;
}

export function filtersFromParams(params: {
  period?: string | null;
  ending?: string | null;
  q?: string | null;
  a?: string | null;
  search?: string | null;
  source?: string | null;
  /** The records view (F-03): a review status, and "none" or a member id. */
  status?: string | null;
  assignee?: string | null;
  /** Chosen rows, comma-separated (export selected). */
  ids?: string | null;
  /** Live (the default), test or all responses (P3 spec 55). */
  kind?: string | null;
  /** An outcome's key, or "none" for no clear outcome (P3 spec 56). */
  outcome?: string | null;
  /** An approval status (P3 spec 26). */
  approval?: string | null;
  /** A recurring survey's wave, by its send id (P3 spec 42). */
  wave?: string | null;
  /** A company size band or industry (P3 spec 59). */
  size?: string | null;
  industry?: string | null;
}): ResponseFilters {
  const period = RESPONSE_PERIODS.find((p) => p.id === params.period);
  const search = params.search?.trim().slice(0, MAX_RESPONSE_SEARCH);
  const source = params.source?.trim().slice(0, 100);
  const ids = params.ids
    ?.split(",")
    .map((id) => id.trim())
    .filter((id) => UUID.test(id))
    .slice(0, MAX_SELECTED_IDS);
  return {
    kind: params.kind === "test" || params.kind === "all" ? params.kind : undefined,
    ids: ids?.length ? ids : undefined,
    reviewStatus: isReviewStatus(params.status) ? params.status : undefined,
    approvalStatus:
      params.approval &&
      (APPROVAL_STATUSES as readonly string[]).includes(params.approval) &&
      params.approval !== "none"
        ? params.approval
        : undefined,
    assigneeId:
      params.assignee === "none" || (params.assignee && UUID.test(params.assignee))
        ? params.assignee
        : undefined,
    search: search || undefined,
    wave: params.wave && UUID.test(params.wave) ? params.wave : undefined,
    companySize: companyFilterValue(params.size),
    companyIndustry: companyFilterValue(params.industry),
    source: source && /^[\w .:/-]+$/.test(source) ? source : undefined,
    since: period?.days ? new Date(Date.now() - period.days * 86_400_000) : undefined,
    endingId: params.ending || undefined,
    outcome:
      params.outcome && /^[a-z0-9_]{1,40}$/.test(params.outcome)
        ? params.outcome
        : undefined,
    answer:
      params.q && params.a
        ? {
            questionId: params.q,
            value: params.a === "true" ? true : params.a === "false" ? false : params.a,
          }
        : undefined,
  };
}

/** Responses with this outcome, or "none": scored, with no clear one. */
export function withOutcome<Q extends OutcomeFilterable<Q>>(
  query: Q,
  outcome: string,
): Q {
  return outcome === "none"
    ? query.is("outcome_key", null).not("outcome_points", "is", null)
    : query.eq("outcome_key", outcome);
}

type OutcomeFilterable<Q> = {
  is(column: string, value: null): Q;
  not(column: string, operator: string, value: null): Q;
  eq(column: string, value: string): Q;
};

/** Filters shared by the response table and the summary charts. */
export type ResponseFilters = {
  /** Submitted (completed) or last active (incomplete) on/after this. */
  since?: Date;
  /** Completed responses that reached this ending. */
  endingId?: string;
  /** Outcome quizzes (P3 spec 56): completed responses with this
   * outcome's key, or "none" (no clear outcome). */
  outcome?: string;
  answer?: AnswerFilter;
  /** Text any answer contains (case-insensitive). */
  search?: string;
  /** The records view (F-03): review status, and assignee ("none" for
   * unassigned). */
  reviewStatus?: string;
  assigneeId?: string;
  /** Approvals (P3 spec 26): in_review, approved… */
  approvalStatus?: string;
  /** Where respondents came from (F-30): a UTM source, "direct" (no
   * source, no referrer) or "referral" (another site, no UTM source). */
  source?: string;
  /** Only these responses (the rows someone ticked). */
  ids?: string[];
  /** The phone inbox's chips (phone fixes P1-7): finished responses
   * nobody on the team has opened yet, or starred ones. */
  inbox?: InboxFilter;
  /** Test responses (P3 spec 55) are left out unless asked for. */
  kind?: ResponseKind;
  /** A recurring survey's wave (P3 spec 42): responses through that
   * wave's links (its send's id). */
  wave?: string;
  /** Lead enrichment (P3 spec 59): the company's size band or industry. */
  companySize?: string;
  companyIndustry?: string;
};

/** Responses whose company has this size or industry (P3 spec 59). */
export const COMPANY_JOIN =
  "company_match:response_enrichments!inner(company_size, company_industry)";

/** Responses through one wave's links (P3 spec 42). */
export const WAVE_JOIN = "wave_match:survey_send_recipients!inner(send_id)";

export type ResponseKind = "live" | "test" | "all";

export const INBOX_FILTERS = ["new", "starred"] as const;
export type InboxFilter = (typeof INBOX_FILTERS)[number];
export function isInboxFilter(value: unknown): value is InboxFilter {
  return (INBOX_FILTERS as readonly unknown[]).includes(value);
}

/** Narrows a responses query to one source (see ResponseFilters.source). */
export function withSource<
  Q extends {
    is: (c: string, v: null) => Q;
    not: (c: string, op: string, v: null) => Q;
    eq: (c: string, v: string) => Q;
  },
>(query: Q, source: string | undefined): Q {
  if (!source) return query;
  if (source === "direct") return query.is("utm_source", null).is("referrer", null);
  if (source === "referral")
    return query.is("utm_source", null).not("referrer", "is", null);
  return query.eq("utm_source", source);
}

/** The sources a form's responses came from, most common first. */
export async function listSources(supabase: Client, formId: string): Promise<string[]> {
  const { data } = await supabase
    .from("responses")
    .select("utm_source")
    .eq("form_id", formId)
    .eq("status", "completed")
    .eq("is_test", false)
    .not("utm_source", "is", null)
    .order("completed_at", { ascending: false })
    .limit(1000);
  const counts = new Map<string, number>();
  for (const r of data ?? []) {
    if (r.utm_source) counts.set(r.utm_source, (counts.get(r.utm_source) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 20)
    .map(([s]) => s);
}

/**
 * Free-text search (QA EN-01): responses with any answer containing the
 * text, case-insensitively — what people typed, contact details, numbers
 * and dates (a choice is stored as its option id, so filter those with
 * "Filter by answer"). Matched in the database against each answer's
 * `search_text`, a lower-cased copy kept by Postgres with a trigram
 * index. LIKE's own wildcards in the text are matched literally.
 */
export const SEARCH_JOIN = "search_match:answers!inner(question_id)";

export function searchPattern(search: string): string {
  const literal = search
    .trim()
    .toLowerCase()
    .slice(0, MAX_RESPONSE_SEARCH)
    .replace(/[\\%_]/g, (c) => `\\${c}`);
  return `%${literal}%`;
}

export type ResponseListItem = {
  id: string;
  /** "#12": the form's count, in the order responses were completed
   * (retest HF-45). Null until completed, and for tests. */
  number: number | null;
  status: "in_progress" | "partial" | "completed";
  startedAt: string;
  completedAt: string | null;
  lastActiveAt: string;
  endingTitle: string | null;
  /** Formatted answers for `previewColumns`, keyed by question id. */
  preview: Record<string, string>;
  /** Where a file or signature answer opens, keyed by question id
   * (QA FC4-17): a sign-in-protected link, as in the exports. */
  previewLinks: Record<string, string>;
  /** A time to show in the viewer's own zone after the cell's text
   * (when a consent was recorded). */
  previewTimes: Record<string, string>;
  /** Score and result values for `resultColumns`, keyed by variable name
   * (completed responses only). */
  results: Record<string, string>;
  /** How far the respondent got: answered questions / answerable ones. */
  progress: { answered: number; total: number };
  /** Where an unfinished respondent stopped. */
  lastQuestionLabel: string | null;
  /** Campaign source / referring site / "Direct". */
  source: string;
  reviewStatus: string;
  assigneeId: string | null;
  /** Approvals (P3 spec 26): "none" without one. */
  approvalStatus: string;
  /** The phone inbox (P1-7): finished and not opened by the team yet. */
  isNew: boolean;
  starred: boolean;
  /** Changed by the respondent from their edit link (P2 spec 6). */
  edited: boolean;
  /** Unfinished, started from an answer tapped in a survey email (P3
   * spec 41). */
  answeredInEmail: boolean;
  /** Brought back by a recovery email (P3 spec 62). */
  recovered: boolean;
  /** Began as a chat with the AI agent (P3 spec 51). */
  chat?: boolean;
  /** Has a consent certificate (P2 spec 5). */
  consentCertificate: boolean;
  /** Who answered (a name or an email), if they said. */
  respondent: { name: string; initials: string | null } | null;
  /** A few answers in one line, the name left out. */
  previewLine: string;
  /** Where an unfinished respondent stopped: the question's place among
   * the ones they could answer. */
  stoppedAt: { number: number; total: number } | null;
  /** A test response (P3 spec 55): its link and what it tested. */
  test: { linkName: string | null; revision: string | null } | null;
  /** A timed quiz (P3 spec 49): time taken, timed out, extra time. */
  quiz: QuizOutput | null;
  /** An outcome quiz's outcome (P3 spec 56). */
  outcome: OutcomeOutput | null;
  /** Lead enrichment (P3 spec 59): the company, or why there's none. */
  enrichment: {
    status: string;
    reason: string | null;
    domain: string | null;
    data: CompanyData | null;
  } | null;
};

export type ResponseListPage = {
  items: ResponseListItem[];
  totalCount: number;
  page: number;
  pageCount: number;
  previewColumns: {
    questionId: string;
    number: number | null;
    label: string;
    /** Hidden on the form (P1 spec 10). */
    hiddenOnForm?: boolean;
  }[];
  /** The form's scores and results (variables), a column each, so the
   * creator sees why someone got their ending (QA FC4-12). */
  resultColumns: string[];
};

const ATTRIBUTION_COLUMNS = [
  "Referrer",
  "UTM source",
  "UTM medium",
  "UTM campaign",
  "UTM term",
  "UTM content",
];

function isAnswerable(q: QuestionV1): boolean {
  return !NON_ANSWERABLE_TYPES.has(q.type);
}

export async function getLatestSchema(
  supabase: Client,
  formId: string,
): Promise<FormSchemaV1 | null> {
  const { data, error } = await supabase
    .from("form_versions")
    .select("schema")
    .eq("form_id", formId)
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data ? parseFormSchema(data.schema) : null;
}

/** Columns shown in the list: every answerable question, in form order
 * with the builder's numbers (other screens §1), so a column reads the
 * same as the question it came from. People can reorder and hide them;
 * every answer the single response shows is in it. */
function pickPreviewQuestions(schema: FormSchemaV1 | null): QuestionV1[] {
  return (schema?.questions ?? []).filter(isAnswerable);
}

/**
 * The base query for a form's completed or unfinished responses with
 * the shared filters applied. An answer filter joins `answers`
 * (inner, so only matching responses remain) and uses jsonb
 * containment, which matches a single-choice option id, an option id
 * inside a multi-choice array, and a yes/no boolean alike.
 */
function filteredResponses<Row = ResponseRow>(
  supabase: Client,
  formId: string,
  view: ResponseView,
  filters: ResponseFilters,
  columns: string,
  count: "exact" | undefined = "exact",
) {
  let select = filters.answer
    ? `${columns}, answer_match:answers!inner(question_id)`
    : columns;
  if (filters.search) select = `${select}, ${SEARCH_JOIN}`;
  if (filters.wave) select = `${select}, ${WAVE_JOIN}`;
  if (filters.companySize || filters.companyIndustry)
    select = `${select}, ${COMPANY_JOIN}`;
  let query = supabase
    .from("responses")
    .select(select, count ? { count } : undefined)
    .eq("form_id", formId)
    .eq("status", view === "completed" ? "completed" : "partial");
  if (filters.kind !== "all") query = query.eq("is_test", filters.kind === "test");
  if (filters.since) {
    query = query.gte(
      view === "completed" ? "completed_at" : "last_active_at",
      filters.since.toISOString(),
    );
  }
  if (filters.endingId && view === "completed") {
    query = query.eq("ending_id", filters.endingId);
  }
  if (filters.outcome && view === "completed")
    query = withOutcome(query, filters.outcome);
  if (filters.answer) {
    query = query
      .eq("answer_match.question_id", filters.answer.questionId)
      .contains("answer_match.value", JSON.stringify(filters.answer.value));
  }
  if (filters.search) {
    query = query.ilike("search_match.search_text", searchPattern(filters.search));
  }
  query = withSource(query, filters.source);
  if (filters.wave) query = query.eq("wave_match.send_id", filters.wave);
  if (filters.companySize)
    query = query.eq("company_match.company_size", filters.companySize);
  if (filters.companyIndustry)
    query = query.eq("company_match.company_industry", filters.companyIndustry);
  if (filters.ids) query = query.in("id", filters.ids);
  if (filters.reviewStatus) query = query.eq("review_status", filters.reviewStatus);
  if (filters.approvalStatus) query = query.eq("approval_status", filters.approvalStatus);
  if (filters.assigneeId === "none") query = query.is("assignee_id", null);
  else if (filters.assigneeId) query = query.eq("assignee_id", filters.assigneeId);
  if (filters.inbox === "new") query = query.is("seen_at", null);
  else if (filters.inbox === "starred") query = query.not("starred_at", "is", null);
  return query.returns<Row[]>();
}

type ResponseRow = {
  id: string;
  number: number | null;
  status: "in_progress" | "partial" | "completed";
  started_at: string;
  completed_at: string | null;
  last_active_at: string;
  last_question_id: string | null;
  ending_id: string | null;
  form_version_id: string;
  referrer: string | null;
  utm_source: string | null;
  hidden_fields: unknown;
  random_seed: string | null;
  review_status: string;
  approval_status: string;
  assignee_id: string | null;
  seen_at: string | null;
  starred_at: string | null;
  calculations: unknown;
  edit_count: number;
  is_test: boolean;
  started_in_email: boolean;
  recovered_by_email: boolean;
  form_revision: string | null;
  form_test_links: { name: string } | null;
} & QuizResponseRow &
  OutcomeRow;

/**
 * Creator-facing response list — always scoped by the caller's own
 * session (RLS via `responses: members can read via form`), never the
 * admin client. Bounded pagination — never an unbounded fetch (spec).
 *
 * - "completed": submitted responses, newest submission first.
 * - "incomplete": respondents who answered at least one question but
 *   never submitted (status partial), most recently active first. A
 *   visitor who opened the form and answered nothing (in_progress) isn't
 *   listed — there's nothing to show — but is counted in Starts.
 */
export async function listResponses(
  supabase: Client,
  formId: string,
  options: { page?: number; view?: ResponseView } & ResponseFilters = {},
): Promise<ResponseListPage> {
  const page = Math.max(1, options.page ?? 1);
  const from = (page - 1) * PAGE_SIZE;
  const to = from + PAGE_SIZE - 1;
  const view = options.view ?? "completed";

  let query = filteredResponses(
    supabase,
    formId,
    view,
    options,
    `id, number, status, started_at, completed_at, last_active_at, last_question_id, ending_id, form_version_id, referrer, utm_source, hidden_fields, random_seed, review_status, approval_status, assignee_id, seen_at, starred_at, calculations, edit_count, is_test, started_in_email, recovered_by_email, form_revision, form_test_links(name), ${QUIZ_RESPONSE_COLUMNS}, ${OUTCOME_RESPONSE_COLUMNS}`,
  );
  query =
    view === "completed"
      ? query
          .order("completed_at", { ascending: false })
          .order("id", { ascending: false })
      : query
          .order("last_active_at", { ascending: false })
          .order("id", { ascending: false });

  const { data, error, count } = await query.range(from, to);
  if (error) throw error;
  const rows = data ?? [];

  // Same column rule as CSV export: the latest version's questions.
  const latest = await getLatestSchema(supabase, formId);
  const previewQuestions = pickPreviewQuestions(latest);
  const numbers = questionNumbers(latest?.questions ?? []);
  const variableColumns =
    view === "completed" ? (latest?.variables ?? []).map((v) => v.name) : [];
  // Stored calculations (Formflow features), as the latest version
  // formats them: the value the server kept at submission.
  const storedCalcs =
    view === "completed" ? (latest?.calculations ?? []).filter((c) => c.store) : [];
  const resultColumns = [...variableColumns, ...storedCalcs.map((c) => c.name)];

  // Every answer for this page (not just preview columns) — progress
  // needs the full count. 25 responses × up to 200 questions can exceed
  // the 1000 rows one request returns, so page through all of them.
  const answersByResponse = new Map<string, Map<string, unknown>>();
  const responseIds = rows.map((r) => r.id);
  for (let from = 0; responseIds.length > 0; from += FETCH_PAGE) {
    const { data: answerRows, error: answersError } = await supabase
      .from("answers")
      .select("response_id, question_id, value")
      .in("response_id", responseIds)
      .order("response_id")
      .order("question_id")
      .range(from, from + FETCH_PAGE - 1);
    if (answersError) throw answersError;
    for (const a of answerRows ?? []) {
      const forResponse = answersByResponse.get(a.response_id) ?? new Map();
      forResponse.set(a.question_id, a.value);
      answersByResponse.set(a.response_id, forResponse);
    }
    if ((answerRows?.length ?? 0) < FETCH_PAGE) break;
  }
  // Lead enrichment (P3 spec 59): each row's company.
  const companies = new Map<string, ResponseListItem["enrichment"]>();
  if (responseIds.length > 0 && view === "completed") {
    const { data: enriched } = await supabase
      .from("response_enrichments")
      .select("response_id, status, reason, domain, data")
      .in("response_id", responseIds);
    for (const e of enriched ?? [])
      companies.set(e.response_id, {
        status: e.status,
        reason: e.reason,
        domain: e.domain,
        data: readCompany(e.data),
      });
  }
  // Which began as a chat (P3 spec 51): the "Chat" tag.
  const chats = responseIds.length
    ? await chatColumnsFor(supabase, responseIds).catch(() => new Map())
    : new Map();
  // Which have a consent certificate (P2 spec 5): the shield in the row.
  const certified = new Set<string>();
  if (responseIds.length > 0) {
    const { data: certificates } = await supabase
      .from("consent_certificates")
      .select("response_id")
      .in("response_id", responseIds);
    for (const c of certificates ?? []) certified.add(c.response_id);
  }
  // File names for upload answers, so the table shows "cv.pdf", not
  // "Uploaded file" (QA FC4-17).
  const uploadNames = new Map<string, string>();
  if (responseIds.length > 0 && previewQuestions.some((q) => q.type === "file_upload")) {
    const { data: uploads } = await supabase
      .from("uploads")
      .select("id, original_filename")
      .in("response_id", responseIds)
      .limit(FETCH_PAGE);
    for (const upload of uploads ?? [])
      uploadNames.set(upload.id, upload.original_filename);
  }

  // Ending titles and answer formatting come from each response's own
  // form_version (not necessarily the current one) — cached per
  // form_version_id so a page of same-version responses only parses
  // that schema once.
  const items: ResponseListItem[] = [];
  const schemaCache = new Map<string, FormSchemaV1>();

  for (const row of rows) {
    const versionSchema = await getSchemaForVersion(
      supabase,
      row.form_version_id,
      schemaCache,
    );
    const answers = answersByResponse.get(row.id);
    // Choices as this respondent saw them (P1 spec 14).
    const schema = versionSchema
      ? shownSchema(versionSchema, {
          answers: Object.fromEntries(answers ?? new Map()),
          hidden: row.hidden_fields,
          completedAt: row.completed_at,
          seed: row.random_seed,
        })
      : versionSchema;
    const rawEnding = row.ending_id
      ? (schema?.endings.find((e) => e.id === row.ending_id)?.title ?? null)
      : null;
    // As the respondent saw it: "Your score: 10", not "{{score}}".
    const endingTitle =
      rawEnding !== null && schema
        ? renderForResponse(rawEnding, {
            schema,
            answers: Object.fromEntries(answers ?? new Map()),
            hidden: row.hidden_fields,
            completedAt: row.completed_at,
            seed: row.random_seed,
            outcome: outcomeOutput(row, schema),
          })
        : rawEnding;

    const results: Record<string, string> = {};
    const kept = (row.calculations ?? {}) as Record<string, unknown>;
    for (const calc of storedCalcs) {
      const v = kept[calc.name];
      results[calc.name] = typeof v === "number" ? formatCalculation(v, calc.format) : "";
    }
    if (variableColumns.length > 0 && schema) {
      const { variables } = computeResponseResults({
        schema,
        answers: Object.fromEntries(answers ?? new Map()),
        hidden: row.hidden_fields,
        completedAt: row.completed_at,
        seed: row.random_seed,
      });
      for (const name of variableColumns) {
        const value = variables[name];
        results[name] = value === null || value === undefined ? "" : String(value);
      }
    }

    const preview: Record<string, string> = {};
    const previewLinks: Record<string, string> = {};
    const previewTimes: Record<string, string> = {};
    for (const ref of previewQuestions) {
      const own = schema?.questions.find((q) => q.id === ref.id) ?? ref;
      const value = answers?.get(ref.id);
      preview[ref.id] =
        own.type === "phone" && typeof value === "string"
          ? displayPhone(value)
          : previewAnswerValue(own, value, { uploadNames });
      const at = consentTime(own, value);
      if (at) previewTimes[ref.id] = at;
      if (
        UPLOAD_ANSWER_TYPES.has(own.type) &&
        typeof value === "string" &&
        /^[0-9a-f-]{36}$/i.test(value)
      ) {
        previewLinks[ref.id] = `/api/uploads/${value}`;
      }
    }

    const ownAnswerable = (schema?.questions ?? []).filter(isAnswerable);
    const answered = ownAnswerable.filter((q) => hasAnswer(q, answers?.get(q.id))).length;
    const lastQuestion = schema?.questions.find((q) => q.id === row.last_question_id);
    const respondent = respondentOf(schema?.questions ?? [], answers);
    const stoppedIndex = lastQuestion
      ? ownAnswerable.findIndex((q) => q.id === lastQuestion.id)
      : -1;
    const previewLine = previewQuestions
      .filter((q) => q.id !== respondent?.questionId && q.type !== "email")
      .map((q) => preview[q.id])
      .filter((v) => typeof v === "string" && v.trim() !== "")
      .slice(0, 3)
      .join(" · ");

    items.push({
      id: row.id,
      number: row.number ?? null,
      status: row.status,
      startedAt: row.started_at,
      completedAt: row.completed_at,
      lastActiveAt: row.last_active_at,
      endingTitle,
      preview,
      previewLinks,
      previewTimes,
      results,
      progress: { answered, total: ownAnswerable.length },
      lastQuestionLabel: lastQuestion
        ? questionColumnLabel(lastQuestion, latest?.questions ?? [])
        : null,
      source: describeSource({ utmSource: row.utm_source, referrer: row.referrer }),
      reviewStatus: row.review_status,
      assigneeId: row.assignee_id,
      approvalStatus: row.approval_status ?? "none",
      isNew: row.status === "completed" && row.seen_at === null,
      starred: row.starred_at !== null,
      edited: (row.edit_count ?? 0) > 0,
      answeredInEmail: row.started_in_email && row.status !== "completed",
      recovered: row.recovered_by_email === true,
      chat: chats.has(row.id),
      consentCertificate: certified.has(row.id),
      respondent: respondent
        ? { name: respondent.name, initials: respondent.initials }
        : null,
      previewLine,
      stoppedAt:
        stoppedIndex >= 0
          ? { number: stoppedIndex + 1, total: ownAnswerable.length }
          : null,
      test: row.is_test
        ? {
            linkName: row.form_test_links?.name ?? null,
            revision: revisionLabel(row.form_revision),
          }
        : null,
      quiz: quizOutput(row),
      outcome: outcomeOutput(row, latest),
      enrichment: companies.get(row.id) ?? null,
    });
  }

  return {
    items,
    totalCount: count ?? 0,
    page,
    pageCount: Math.max(1, Math.ceil((count ?? 0) / PAGE_SIZE)),
    previewColumns: previewQuestions.map((q) => ({
      questionId: q.id,
      number: numbers.get(q.id) ?? null,
      label: questionColumnLabel(q, latest?.questions ?? []),
      hiddenOnForm: latest ? isHiddenQuestion(latest, q.id) : false,
    })),
    resultColumns,
  };
}

/** The responses immediately newer/older than the given one, in the
 * same order its list uses — for prev/next on the detail page. Ordered
 * by (timestamp, id): comparing the timestamp alone skipped any response
 * sharing the exact same instant. */
export async function getAdjacentResponseIds(
  supabase: Client,
  formId: string,
  current: {
    id: string;
    status: string;
    completedAt: string | null;
    lastActiveAt: string;
    /** Tests page among tests, live among live (P3 spec 55). */
    isTest?: boolean;
  },
): Promise<{ newerId: string | null; olderId: string | null }> {
  const completed = current.status === "completed";
  const column = completed ? "completed_at" : "last_active_at";
  const at = completed ? current.completedAt : current.lastActiveAt;
  if (!at) return { newerId: null, olderId: null };

  const base = () =>
    supabase
      .from("responses")
      .select("id")
      .eq("form_id", formId)
      .eq("status", completed ? "completed" : "partial")
      .eq("is_test", current.isTest ?? false);

  const [newer, older] = await Promise.all([
    base()
      .or(`${column}.gt.${at},and(${column}.eq.${at},id.gt.${current.id})`)
      .order(column, { ascending: true })
      .order("id", { ascending: true })
      .limit(1),
    base()
      .or(`${column}.lt.${at},and(${column}.eq.${at},id.lt.${current.id})`)
      .order(column, { ascending: false })
      .order("id", { ascending: false })
      .limit(1),
  ]);
  if (newer.error) throw newer.error;
  if (older.error) throw older.error;

  return {
    newerId: newer.data?.[0]?.id ?? null,
    olderId: older.data?.[0]?.id ?? null,
  };
}

async function getSchemaForVersion(
  supabase: Client,
  formVersionId: string,
  cache: Map<string, FormSchemaV1>,
): Promise<FormSchemaV1 | null> {
  const cached = cache.get(formVersionId);
  if (cached) return cached;

  const { data, error } = await supabase
    .from("form_versions")
    .select("schema, form_id")
    .eq("id", formVersionId)
    .single();
  if (error || !data) return null;

  // Every option a sheet ever gave (P2 spec 11), for old answers' labels.
  const parsed = await withKnownOptions(
    supabase,
    data.form_id,
    parseFormSchema(data.schema),
  );
  cache.set(formVersionId, parsed);
  return parsed;
}

export type ResponseDetail = {
  /** "#12" (retest HF-45). */
  number: number | null;
  id: string;
  formId: string;
  status: "in_progress" | "partial" | "completed";
  startedAt: string;
  completedAt: string | null;
  lastActiveAt: string;
  endingTitle: string | null;
  /** Label of the question an unfinished respondent stopped on. */
  lastQuestionLabel: string | null;
  referrer: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmTerm: string | null;
  utmContent: string | null;
  /** The Meta consent line (Formflow features, stage 3): null when it
   * wasn't asked. */
  metaConsent: boolean | null;
  metaConsentAt: string | null;
  answers: {
    questionId: string;
    label: string;
    formatted: string;
    /** The raw stored answer (e.g. a contact block's field object). */
    value: unknown;
    question: QuestionV1;
    /** The number the Responses list shows on this question's column
     * (bug list HF-45): the latest version's, else this version's. */
    number: number | null;
  }[];
  /** Computed variables (by name) and URL values; empty when the form
   * has none. Re-derived for completed responses only. */
  results: ResponseResults;
  /** The published version this response was given on (P3.10). */
  versionNumber: number;
  /** A test response (P3 spec 55): what it tested, and its link. */
  isTest: boolean;
  test: { linkName: string | null; revision: string | null } | null;
  /** A timed quiz (P3 spec 49). */
  quiz: QuizOutput | null;
  /** An outcome quiz's outcome (P3 spec 56). */
  outcome: OutcomeOutput | null;
  /** Each outcome's name by key, for its points (HF-117). */
  outcomeNames: Record<string, string>;
};

export async function getResponseDetail(
  supabase: Client,
  responseId: string,
  /** The viewer's zone, for times written into answers (retest HF-38). */
  zone?: ZoneOptions,
): Promise<ResponseDetail | null> {
  const { data: response, error } = await supabase
    .from("responses")
    .select(
      `id, number, form_id, status, started_at, completed_at, last_active_at, last_question_id, ending_id, form_version_id, referrer, utm_source, utm_medium, utm_campaign, utm_term, utm_content, hidden_fields, random_seed, meta_consent, meta_consent_at, is_test, form_revision, form_test_links(name), ${QUIZ_RESPONSE_COLUMNS}, ${OUTCOME_RESPONSE_COLUMNS}`,
    )
    .eq("id", responseId)
    .maybeSingle();
  if (error) throw error;
  if (!response) return null;

  const { data: versionRow, error: versionError } = await supabase
    .from("form_versions")
    .select("schema, version_number")
    .eq("id", response.form_version_id)
    .single();
  if (versionError) throw versionError;
  const schema = await withKnownOptions(
    supabase,
    response.form_id,
    parseFormSchema(versionRow.schema),
  );

  const { data: answerRows, error: answersError } = await supabase
    .from("answers")
    .select("question_id, value")
    .eq("response_id", responseId);
  if (answersError) throw answersError;

  const answersByQuestion = new Map(
    (answerRows ?? []).map((a) => [a.question_id, a.value]),
  );
  // Choices as this respondent saw them (P1 spec 14).
  const shown = shownSchema(schema, {
    answers: Object.fromEntries(answersByQuestion),
    hidden: response.hidden_fields,
    completedAt: response.completed_at,
    seed: response.random_seed,
  });

  // Numbered as the list's columns are, so both say the same number.
  const latestNumbers = questionNumbers(
    (await getLatestSchema(supabase, response.form_id))?.questions ?? [],
  );
  const ownNumbers = questionNumbers(schema.questions);
  const answers = shown.questions
    .filter((q) => !NON_ANSWERABLE_TYPES.has(q.type))
    .map((q) => ({
      number: latestNumbers.get(q.id) ?? ownNumbers.get(q.id) ?? null,
      questionId: q.id,
      // "(video)" / "(GIF)": no player here (P1 spec 2).
      label: questionColumnLabel(q, shown.questions) + mediaNote(q),
      formatted:
        q.type === "phone" && typeof answersByQuestion.get(q.id) === "string"
          ? displayPhone(answersByQuestion.get(q.id) as string)
          : answerDetailValue(q, answersByQuestion.get(q.id), { zone }),
      value: answersByQuestion.get(q.id),
      question: q,
    }));

  return {
    id: response.id,
    number: response.number ?? null,
    formId: response.form_id,
    status: response.status,
    startedAt: response.started_at,
    completedAt: response.completed_at,
    lastActiveAt: response.last_active_at,
    endingTitle: (() => {
      const title = schema.endings.find((e) => e.id === response.ending_id)?.title;
      if (title === undefined) return null;
      return renderForResponse(title, {
        schema,
        answers: Object.fromEntries(answersByQuestion),
        hidden: response.hidden_fields,
        completedAt: response.completed_at,
        seed: response.random_seed,
        outcome: outcomeOutput(response as OutcomeRow, schema),
      });
    })(),
    lastQuestionLabel: (() => {
      const q = schema.questions.find((x) => x.id === response.last_question_id);
      return q ? questionColumnLabel(q, schema.questions) : null;
    })(),
    referrer: response.referrer,
    utmSource: response.utm_source,
    utmMedium: response.utm_medium,
    utmCampaign: response.utm_campaign,
    utmTerm: response.utm_term,
    utmContent: response.utm_content,
    metaConsent: response.meta_consent,
    metaConsentAt: response.meta_consent_at,
    quiz: quizOutput(response as QuizResponseRow),
    outcome: outcomeOutput(response as OutcomeRow, schema),
    outcomeNames: Object.fromEntries(
      (schema.outcomes?.list ?? []).map((o) => [o.key, o.label]),
    ),
    answers,
    // In publish order, as Version history numbers it (QA FC15-24).
    versionNumber:
      (await publishedVersionNumber(
        supabase,
        response.form_id,
        response.form_version_id,
      )) ?? versionRow.version_number,
    results:
      response.status === "completed"
        ? withoutUnusedScores(
            computeResponseResults({
              schema: versionRow.schema,
              answers: Object.fromEntries(answersByQuestion),
              hidden: response.hidden_fields,
              completedAt: response.completed_at,
              seed: response.random_seed,
            }),
            schema,
          )
        : NO_RESULTS,
    isTest: response.is_test,
    test: response.is_test
      ? {
          linkName: (response.form_test_links as { name: string } | null)?.name ?? null,
          revision: revisionLabel(response.form_revision),
        }
      : null,
  };
}

/**
 * Deletes a response and its uploaded files. Authorization is the
 * caller's own session (RLS only lets a member delete their workspace's
 * responses); the files can't be removed by that session, so the
 * service-role client does that after the database row is gone. Returns
 * false if there was nothing the caller could delete.
 */
export async function deleteResponse(
  supabase: Client,
  responseId: string,
  admin: Client,
): Promise<boolean> {
  // Visible to the caller only if they're a member — an unauthorised id
  // finds nothing here and nothing is touched.
  const { data: uploads, error: uploadsError } = await supabase
    .from("uploads")
    .select("storage_path")
    .eq("response_id", responseId);
  if (uploadsError) throw uploadsError;

  const { data: deleted, error } = await supabase
    .from("responses")
    .delete()
    .eq("id", responseId)
    .select("id");
  if (error) throw error;
  if (!deleted?.length) return false;

  if (uploads?.length) {
    await removeFromBucketSafely(
      admin,
      uploads.map((u) => u.storage_path),
    );
  }
  return true;
}

/**
 * Deletes several responses and their uploaded files, the same way as
 * `deleteResponse`: the caller's session decides what may go (RLS), the
 * service-role client only removes the files afterwards. Returns the ids
 * that were deleted; an id the caller can't touch is simply left out.
 */
export async function deleteResponses(
  supabase: Client,
  responseIds: string[],
  admin: Client,
): Promise<string[]> {
  const deleted: string[] = [];
  for (let i = 0; i < responseIds.length; i += ID_BATCH) {
    const batch = responseIds.slice(i, i + ID_BATCH);
    const { data: uploads, error: uploadsError } = await supabase
      .from("uploads")
      .select("storage_path, response_id")
      .in("response_id", batch);
    if (uploadsError) throw uploadsError;

    const { data, error } = await supabase
      .from("responses")
      .delete()
      .in("id", batch)
      .select("id");
    if (error) throw error;
    const gone = new Set((data ?? []).map((r) => r.id));
    deleted.push(...gone);

    const paths = (uploads ?? [])
      .filter((u) => u.response_id && gone.has(u.response_id))
      .map((u) => u.storage_path);
    if (paths.length) await removeFromBucketSafely(admin, paths);
  }
  return deleted;
}

/** The ids of every response the filters match (for "delete all
 * matching"), up to `limit`. */
export async function matchingResponseIds(
  supabase: Client,
  formId: string,
  view: ResponseView,
  filters: ResponseFilters,
  limit = MAX_BULK_DELETE,
): Promise<string[]> {
  const ids: string[] = [];
  for (let from = 0; from < limit; from += FETCH_PAGE) {
    const { data, error } = await filteredResponses<{ id: string }>(
      supabase,
      formId,
      view,
      filters,
      "id",
      undefined,
    )
      .order("id", { ascending: true })
      .range(from, Math.min(from + FETCH_PAGE, limit) - 1);
    if (error) throw error;
    ids.push(...data.map((r) => r.id));
    if (data.length < FETCH_PAGE) break;
  }
  return ids;
}

async function removeFromBucketSafely(admin: Client, paths: string[]) {
  for (let i = 0; i < paths.length; i += 100) {
    const { error } = await admin.storage
      .from("response-uploads")
      .remove(paths.slice(i, i + 100));
    if (error) throw error;
  }
}

export type ResponseCounts = {
  completed: number;
  partial: number;
  inProgress: number;
  /** Finished, and nobody on the team has opened them yet (P1-7). */
  unseen: number;
  /** Finished test responses (P3 spec 55), counted apart. */
  test: number;
};

export async function getResponseCounts(
  supabase: Client,
  formId: string,
): Promise<ResponseCounts> {
  const [completed, partial, inProgress, unseen, test] = await Promise.all([
    supabase
      .from("responses")
      .select("id", { count: "exact", head: true })
      .eq("form_id", formId)
      .eq("is_test", false)
      .eq("status", "completed"),
    supabase
      .from("responses")
      .select("id", { count: "exact", head: true })
      .eq("form_id", formId)
      .eq("is_test", false)
      .eq("status", "partial"),
    supabase
      .from("responses")
      .select("id", { count: "exact", head: true })
      .eq("form_id", formId)
      .eq("is_test", false)
      .eq("status", "in_progress"),
    supabase
      .from("responses")
      .select("id", { count: "exact", head: true })
      .eq("form_id", formId)
      .eq("is_test", false)
      .eq("status", "completed")
      .is("seen_at", null),
    supabase
      .from("responses")
      .select("id", { count: "exact", head: true })
      .eq("form_id", formId)
      .eq("is_test", true)
      .eq("status", "completed"),
  ]);

  if (completed.error) throw completed.error;
  if (unseen.error) throw unseen.error;
  if (partial.error) throw partial.error;
  if (inProgress.error) throw inProgress.error;

  return {
    completed: completed.count ?? 0,
    partial: partial.count ?? 0,
    inProgress: inProgress.count ?? 0,
    unseen: unseen.count ?? 0,
    test: test.count ?? 0,
  };
}

/**
 * Builds the CSV export for a form's completed responses. Column set
 * comes from the most recently created form_version's questions (the
 * closest thing to "current"), but each response's own cells are
 * resolved against *that response's own* form_version schema (matched
 * by stable question id) — so a response from an older version still
 * shows correct option labels even if a question's options changed
 * later, and a question added after that response was submitted is
 * simply blank for it rather than misattributed.
 */
export async function buildResponsesCsv(
  supabase: Client,
  formId: string,
  view: ResponseView = "completed",
  filters: ResponseFilters = {},
): Promise<string> {
  const { columns, rows } = await buildResponsesTable(supabase, formId, view, filters);
  return toCsv(columns, rows);
}

/** The rows and columns behind the CSV and Excel exports (one table, two
 * file formats, so they always agree). */
export async function buildResponsesTable(
  supabase: Client,
  formId: string,
  view: ResponseView = "completed",
  filters: ResponseFilters = {},
  /** Also a "(choice ids)" column per choice question: the fixed ids
   * behind the labels shown (P1 spec 14). Not offered in the app; for
   * `?choice_ids=1` on the export link. */
  options: { choiceIds?: boolean } = {},
): Promise<{ columns: string[]; rows: Record<string, unknown>[] }> {
  const { data: latestVersion, error: latestVersionError } = await supabase
    .from("form_versions")
    .select("schema")
    .eq("form_id", formId)
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (latestVersionError) throw latestVersionError;

  const latestSchema = latestVersion ? parseFormSchema(latestVersion.schema) : null;
  const referenceQuestions = (latestSchema?.questions ?? []).filter(
    (q) => !NON_ANSWERABLE_TYPES.has(q.type),
  );
  // Scores and other results get a column each (completed responses
  // only: an unfinished one hasn't got a result).
  const variableNames =
    view === "completed" ? (latestSchema?.variables ?? []).map((v) => v.name) : [];
  // Stored calculations (Formflow features): the raw number the server
  // kept, as `calc:total`.
  const calcColumns =
    view === "completed"
      ? (latestSchema?.calculations ?? []).filter((c) => c.store).map((c) => c.name)
      : [];
  // "Kept the default" (P1 spec 15): yes/no for each question with a
  // default, completed responses only.
  const defaultQuestions =
    view === "completed" ? referenceQuestions.filter((q) => q.default) : [];
  const keptColumn = (q: QuestionV1) =>
    `${exportColumnLabels(q)[0] ?? q.label} (kept the default)`;
  const choiceIdQuestions = referenceQuestions.filter(
    (q) =>
      q.type === "single_select" ||
      q.type === "multi_select" ||
      (q.type === "dropdown" && !q.settings.dependent),
  );
  // Dependent dropdowns (P3 spec 57): the label in the question's column,
  // and "{Question} value" beside it when a value differs from its label.
  const valueColumn = (q: QuestionV1) => `${exportColumnLabels(q)[0] ?? q.label} value`;
  const valuesDiffer = new Set<string>();
  const choiceIdColumn = (q: QuestionV1) =>
    `${exportColumnLabels(q)[0] ?? q.label} (choice ids)`;
  const questionLabels = new Set(referenceQuestions.flatMap(questionColumnLabels));
  // Named after the variable; marked only if a question has that label.
  const variableColumn = (name: string) =>
    questionLabels.has(name) ? `${name} (result)` : name;

  // PostgREST caps every request at max_rows (1000 by default, locally
  // and on hosted Supabase), so a single select would silently truncate
  // larger exports — page explicitly instead.
  const responses: ({
    id: string;
    completed_at: string | null;
    last_active_at: string;
    started_at: string;
    ending_id: string | null;
    form_version_id: string;
    referrer: string | null;
    utm_source: string | null;
    utm_medium: string | null;
    utm_campaign: string | null;
    utm_term: string | null;
    utm_content: string | null;
    hidden_fields: unknown;
    random_seed: string | null;
    calculations: unknown;
    last_edited_at: string | null;
    edit_count: number;
    language: string | null;
    is_test: boolean;
    recovered_by_email: boolean;
    approval_status: string;
    approval_decided_at: string | null;
    encrypted_question_ids: string[] | null;
  } & QuizResponseRow &
    OutcomeRow)[] = [];
  for (let from = 0; ; from += FETCH_PAGE) {
    const { data, error } = await filteredResponses<(typeof responses)[number]>(
      supabase,
      formId,
      view,
      filters,
      `id, completed_at, last_active_at, started_at, ending_id, form_version_id, referrer, utm_source, utm_medium, utm_campaign, utm_term, utm_content, hidden_fields, random_seed, calculations, last_edited_at, edit_count, language, is_test, recovered_by_email, approval_status, approval_decided_at, encrypted_question_ids, ${QUIZ_RESPONSE_COLUMNS}, ${OUTCOME_RESPONSE_COLUMNS}`,
      undefined,
    )
      .order(view === "completed" ? "completed_at" : "last_active_at", {
        ascending: true,
      })
      .order("id", { ascending: true })
      .range(from, from + FETCH_PAGE - 1);
    if (error) throw error;
    responses.push(...data);
    if (responses.length > MAX_SYNCHRONOUS_EXPORT_ROWS) {
      throw new ExportTooLargeError(responses.length);
    }
    if (data.length < FETCH_PAGE) break;
  }

  // The language each was filled in (P2 spec 10), on forms that offer
  // more than one, or whose responses came in more than one.
  const languageColumn =
    (latestSchema?.languages?.others.length ?? 0) > 0 ||
    new Set(responses.map((r) => r.language).filter(Boolean)).size > 1;
  const schemaCache = new Map<string, FormSchemaV1>();
  const answersByResponse = new Map<string, Map<string, unknown>>();
  const uploadNames = new Map<string, string>();

  // Batched by response id (not one query per response), and each batch
  // is itself paged since a batch can hold more than max_rows answers.
  // Consent certificate ids (P2 spec 5): a column only when there are any.
  const certificateIds = new Map<string, string>();
  // Approvals (P3 spec 26): the status, when it was decided, and each
  // step's decision in the latest round, once the form has a flow.
  const { data: approvalFlow } =
    view === "completed"
      ? await supabase
          .from("approval_flows")
          .select("id")
          .eq("form_id", formId)
          .maybeSingle()
      : { data: null };
  const stepDecisions = new Map<string, Map<number, string>>();
  let approvalSteps = 0;
  if (approvalFlow) {
    const { data: stepRows } = await supabase
      .from("approval_steps")
      .select("position")
      .eq("flow_id", approvalFlow.id);
    approvalSteps = Math.max(0, ...(stepRows ?? []).map((st) => st.position));
    for (let i = 0; i < responses.length; i += ID_BATCH) {
      const ids = responses.slice(i, i + ID_BATCH).map((r) => r.id);
      const { data, error } = await supabase
        .from("approval_decisions")
        .select(
          "response_id, step_position, round, status, approver_name, approver_email",
        )
        .in("response_id", ids)
        .in("status", ["approved", "rejected", "changes_requested", "skipped"])
        .order("round")
        .order("decided_at");
      if (error) throw error;
      const latest = new Map<string, number>();
      for (const d of data)
        latest.set(d.response_id, Math.max(latest.get(d.response_id) ?? 0, d.round));
      for (const d of data) {
        if (d.round !== latest.get(d.response_id)) continue;
        const byStep = stepDecisions.get(d.response_id) ?? new Map<number, string>();
        const before = byStep.get(d.step_position);
        if (d.status === "skipped") {
          // Skipped people (or a step that didn't run) only when nobody decided.
          if (!before) byStep.set(d.step_position, "Skipped");
        } else {
          const text = `${APPROVAL_DECISION_LABEL[d.status] ?? d.status} by ${d.approver_name ?? d.approver_email}`;
          byStep.set(
            d.step_position,
            before && before !== "Skipped" ? `${before}; ${text}` : text,
          );
        }
        stepDecisions.set(d.response_id, byStep);
        approvalSteps = Math.max(approvalSteps, d.step_position);
      }
    }
  }
  const approvalColumns = approvalFlow
    ? [
        "Approval",
        "Approval decided at (UTC)",
        ...Array.from({ length: approvalSteps }, (_, i) => `Step ${i + 1} decision`),
      ]
    : [];

  for (let i = 0; i < responses.length; i += ID_BATCH) {
    const ids = responses.slice(i, i + ID_BATCH).map((r) => r.id);
    const { data, error } = await supabase
      .from("consent_certificates")
      .select("id, response_id")
      .in("response_id", ids);
    if (error) throw error;
    for (const c of data) certificateIds.set(c.response_id, c.id);
  }
  // AI chat-agent forms (P3 spec 51): form_style, chat_credits and
  // chat_switched_to_classic on a form that uses the chat, whatever the
  // filter picked.
  const chatColumns = await chatColumnsFor(
    supabase,
    responses.map((r) => r.id),
  );
  const withChat = chatColumns.size > 0 || (await formUsesChat(supabase, formId));
  // Recurring surveys (P3 spec 42): each response's wave, once the form
  // has any.
  const waves = new Map<string, { no: number; date: string }>();
  const { count: waveCount } = await supabase
    .from("survey_sends")
    .select("id", { count: "exact", head: true })
    .eq("form_id", formId)
    .not("schedule_id", "is", null);
  if (waveCount) {
    for (let i = 0; i < responses.length; i += ID_BATCH) {
      const ids = responses.slice(i, i + ID_BATCH).map((r) => r.id);
      const { data, error } = await supabase
        .from("survey_send_recipients")
        .select("response_id, survey_sends!inner(wave_no, scheduled_at, time_zone)")
        .in("response_id", ids)
        .not("survey_sends.wave_no", "is", null);
      if (error) throw error;
      for (const r of data) {
        const send = r.survey_sends as {
          wave_no: number | null;
          scheduled_at: string | null;
          time_zone: string;
        };
        if (r.response_id && send.wave_no)
          waves.set(r.response_id, {
            no: send.wave_no,
            date: send.scheduled_at
              ? localParts(Date.parse(send.scheduled_at), send.time_zone).date
              : "",
          });
      }
    }
  }
  // Lead enrichment (P3 spec 59): company columns once any response has
  // been looked up (completed responses only).
  const enrichments = new Map<
    string,
    { status: string; source: string | null; data: CompanyData | null }
  >();
  if (view === "completed") {
    for (let i = 0; i < responses.length; i += ID_BATCH) {
      const ids = responses.slice(i, i + ID_BATCH).map((r) => r.id);
      const { data, error } = await supabase
        .from("response_enrichments")
        .select("response_id, status, source, data")
        .in("response_id", ids);
      if (error) throw error;
      for (const e of data)
        enrichments.set(e.response_id, { ...e, data: readCompany(e.data) });
    }
  }
  // Consent certificates (bug list HF-44): a column with each one's
  // link, once any response has one.
  const certificates = new Set<string>();
  if (view === "completed") {
    for (let i = 0; i < responses.length; i += ID_BATCH) {
      const ids = responses.slice(i, i + ID_BATCH).map((r) => r.id);
      const { data, error } = await supabase
        .from("consent_certificates")
        .select("response_id")
        .in("response_id", ids);
      if (error) throw error;
      for (const c of data) certificates.add(c.response_id);
    }
  }
  for (let i = 0; i < responses.length; i += ID_BATCH) {
    const ids = responses.slice(i, i + ID_BATCH).map((r) => r.id);
    for (let from = 0; ; from += FETCH_PAGE) {
      const { data, error } = await supabase
        .from("answers")
        .select("response_id, question_id, value")
        .in("response_id", ids)
        .order("response_id")
        .order("question_id")
        .range(from, from + FETCH_PAGE - 1);
      if (error) throw error;
      for (const answer of data) {
        let byQuestion = answersByResponse.get(answer.response_id);
        if (!byQuestion) {
          byQuestion = new Map();
          answersByResponse.set(answer.response_id, byQuestion);
        }
        byQuestion.set(answer.question_id, answer.value);
      }
      if (data.length < FETCH_PAGE) break;
    }

    const { data: uploads, error: uploadsError } = await supabase
      .from("uploads")
      .select("id, original_filename")
      .in("response_id", ids)
      .limit(FETCH_PAGE);
    if (uploadsError) throw uploadsError;
    for (const upload of uploads) uploadNames.set(upload.id, upload.original_filename);
  }

  const rows: Record<string, unknown>[] = [];
  // Questions answered in an earlier version but gone from the latest one
  // keep their column, marked "(deleted)", so editing the form never
  // drops old answers from the export (QA FC4-11).
  const referenceIds = new Set(referenceQuestions.map((q) => q.id));
  const deletedColumns = new Set<string>();
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "";
  let quizColumns = false;
  // Outcome quizzes (P3 spec 56): filled in once every row's points are
  // known, so the columns cover outcomes only old responses have.
  const outcomeRows: [Record<string, unknown>, OutcomeOutput][] = [];
  // Recovery emails (P3 spec 62): a column once any response came back.
  const anyRecovered = responses.some((r) => r.recovered_by_email);
  for (const response of responses) {
    const versionSchema = await getSchemaForVersion(
      supabase,
      response.form_version_id,
      schemaCache,
    );
    const answersByQuestion = answersByResponse.get(response.id);
    // Choices as this respondent saw them (P1 spec 14).
    const schema = versionSchema
      ? shownSchema(versionSchema, {
          answers: Object.fromEntries(answersByQuestion ?? new Map()),
          hidden: response.hidden_fields,
          completedAt: response.completed_at,
          seed: response.random_seed,
        })
      : versionSchema;

    const resultsInput = {
      schema,
      answers: Object.fromEntries(answersByQuestion ?? new Map()),
      hidden: response.hidden_fields,
      completedAt: response.completed_at,
      seed: response.random_seed,
    };
    const endingTitle = schema?.endings.find((e) => e.id === response.ending_id)?.title;
    const row: Record<string, unknown> =
      view === "completed"
        ? {
            // To the second, in UTC, as spreadsheets read a date (QA FC17-27).
            "Submitted at (UTC)": exportTime(response.completed_at),
            ...(waveCount
              ? {
                  Wave: waves.get(response.id)?.no ?? "",
                  "Wave date": waves.get(response.id)?.date ?? "",
                }
              : {}),
            ...(anyRecovered
              ? { recovered_by_email: response.recovered_by_email ? "true" : "false" }
              : {}),
            Ending:
              endingTitle && schema ? renderForResponse(endingTitle, resultsInput) : "",
            // Respondent edits (P2 spec 6).
            "Last edited at (UTC)": response.last_edited_at
              ? exportTime(response.last_edited_at)
              : "",
            "Edit count": response.edit_count ?? 0,
            ...(approvalFlow
              ? {
                  Approval:
                    response.approval_status === "none"
                      ? ""
                      : (APPROVAL_LABEL[response.approval_status as ApprovalStatus] ??
                        response.approval_status),
                  "Approval decided at (UTC)": response.approval_decided_at
                    ? exportTime(response.approval_decided_at)
                    : "",
                  ...Object.fromEntries(
                    Array.from({ length: approvalSteps }, (_, i) => [
                      `Step ${i + 1} decision`,
                      stepDecisions.get(response.id)?.get(i + 1) ?? "",
                    ]),
                  ),
                }
              : {}),
            ...(certificateIds.size > 0
              ? { "Consent certificate": certificateIds.get(response.id) ?? "" }
              : {}),
          }
        : { "Last active (UTC)": exportTime(response.last_active_at) };
    if (variableNames.length > 0 && schema) {
      const { variables } = computeResponseResults(resultsInput);
      for (const name of variableNames) row[variableColumn(name)] = variables[name] ?? "";
    }

    for (const refQuestion of referenceQuestions) {
      const ownQuestion =
        schema?.questions.find((q) => q.id === refQuestion.id) ?? refQuestion;
      const labels = exportColumnLabels(refQuestion);
      // Encrypted forms (P3 spec 38): "Encrypted" here; the decrypted
      // export is made in the reader's browser.
      const cells = exportAnswerCells(
        refQuestion,
        ownQuestion,
        response.encrypted_question_ids?.includes(refQuestion.id)
          ? ENCRYPTED_MARKER
          : answersByQuestion?.get(refQuestion.id),
        { uploadNames, appUrl },
      );
      labels.forEach((label, i) => (row[label] = cells[i]));
      const pick = answersByQuestion?.get(refQuestion.id);
      if (
        refQuestion.type === "dropdown" &&
        refQuestion.settings.dependent &&
        isChoicePick(pick)
      ) {
        row[valueColumn(refQuestion)] = pick.notListed ? "" : pick.value;
        if (!pick.notListed && pick.value !== pick.label)
          valuesDiffer.add(refQuestion.id);
      }
    }
    for (const own of schema?.questions ?? []) {
      if (referenceIds.has(own.id) || NON_ANSWERABLE_TYPES.has(own.type)) continue;
      const value = answersByQuestion?.get(own.id);
      if (value === undefined) continue;
      const cells = exportAnswerCells(own, own, value, { uploadNames, appUrl });
      exportColumnLabels(own).forEach((label, i) => {
        const column = `${label} (deleted)`;
        deletedColumns.add(column);
        row[column] = cells[i];
      });
    }

    for (const q of defaultQuestions) {
      const own = schema?.questions.find((x) => x.id === q.id) ?? q;
      const value = answersByQuestion?.get(q.id);
      const kept =
        value === undefined
          ? null
          : keptDefault(own, value, response.started_at.slice(0, 10));
      row[keptColumn(q)] = kept === null ? "" : kept ? "yes" : "no";
    }

    if (calcColumns.length > 0) {
      const stored = (response.calculations ?? {}) as Record<string, unknown>;
      for (const name of calcColumns) {
        const v = stored[name];
        row[`calc:${name}`] = typeof v === "number" ? v : "";
      }
    }

    if (options.choiceIds) {
      for (const q of choiceIdQuestions) {
        const value = answersByQuestion?.get(q.id);
        const ids = Array.isArray(value)
          ? value
          : typeof value === "string"
            ? [value]
            : [];
        row[choiceIdColumn(q)] = ids
          .filter((v): v is string => typeof v === "string" && !v.startsWith("other:"))
          .join("; ");
      }
    }

    if (languageColumn) row.Language = response.language ?? "";
    // A timed quiz (P3 spec 49).
    const quiz = quizOutput(response);
    if (quiz) {
      quizColumns = true;
      const fields = quizFields(quiz);
      row.time_taken_seconds = fields.time_taken_seconds ?? "";
      row.timed_out = fields.timed_out ? "yes" : "no";
      row.timed_out_questions = quiz.timedOutQuestions
        .map((id) => {
          const q = schema?.questions.find((x) => x.id === id);
          return q ? questionColumnLabel(q, schema?.questions ?? []) : id;
        })
        .join("; ");
      row.extra_time = fields.extra_time ?? "";
    }
    const outcome = view === "completed" ? outcomeOutput(response, latestSchema) : null;
    if (outcome) outcomeRows.push([row, outcome]);
    if (withChat) {
      const chat = chatColumns.get(response.id);
      row.form_style = chat ? "chat" : "classic";
      row.chat_credits = chat?.chat_credits ?? 0;
      row.chat_switched_to_classic = chat?.chat_switched_to_classic ? "yes" : "no";
    }
    // "Include test responses" (P3 spec 55): which ones are tests.
    if (filters.kind === "all" || filters.kind === "test")
      row["Is test"] = response.is_test ? "yes" : "no";
    if (enrichments.size > 0)
      Object.assign(row, enrichmentCsvCells(enrichments.get(response.id) ?? null));
    if (certificates.size > 0)
      row[CERTIFICATE_COLUMN] = certificates.has(response.id)
        ? consentCertificateUrl(appUrl, formId, response.id)
        : "";
    Object.assign(row, {
      Referrer: response.referrer ?? "",
      "UTM source": response.utm_source ?? "",
      "UTM medium": response.utm_medium ?? "",
      "UTM campaign": response.utm_campaign ?? "",
      "UTM term": response.utm_term ?? "",
      "UTM content": response.utm_content ?? "",
    });

    rows.push(row);
  }

  const pointColumns = outcomePointColumns(
    latestSchema,
    outcomeRows.map(([, o]) => o),
  );
  // Points, badges and the reward game (P3 spec 58).
  const games =
    view === "completed"
      ? await gameOutputs(
          supabase,
          formId,
          responses.map((r) => r.id),
        )
      : new Map<string, GameOutput>();
  if (games.size > 0)
    responses.forEach((r, i) => {
      if (rows[i])
        Object.assign(rows[i], gameFields(games.get(r.id) ?? EMPTY_GAME_OUTPUT));
    });
  for (const [row, outcome] of outcomeRows) {
    row.Outcome = outcome.label;
    row["Outcome key"] = outcome.key ?? "";
    for (const [key, label] of pointColumns)
      row[`Points: ${label}`] = outcome.points[key] ?? "";
  }
  const columns = [
    ...(view === "completed"
      ? [
          "Submitted at (UTC)",
          ...(waveCount ? ["Wave", "Wave date"] : []),
          ...(anyRecovered ? ["recovered_by_email"] : []),
          "Ending",
          "Last edited at (UTC)",
          "Edit count",
          ...approvalColumns,
        ]
      : ["Last active (UTC)"]),
    ...(outcomeRows.length > 0
      ? ["Outcome", "Outcome key", ...pointColumns.map(([, label]) => `Points: ${label}`)]
      : []),
    ...(games.size > 0 ? ["Game points", "Badges", "Prize", "Coupon code"] : []),
    ...referenceQuestions.flatMap((q) => [
      ...exportColumnLabels(q),
      ...(valuesDiffer.has(q.id) ? [valueColumn(q)] : []),
    ]),
    ...deletedColumns,
    ...variableNames.map(variableColumn),
    ...calcColumns.map((name) => `calc:${name}`),
    ...defaultQuestions.map(keptColumn),
    ...(options.choiceIds ? choiceIdQuestions.map(choiceIdColumn) : []),
    ...(languageColumn ? ["Language"] : []),
    ...(quizColumns
      ? ["time_taken_seconds", "timed_out", "timed_out_questions", "extra_time"]
      : []),
    ...(filters.kind === "all" || filters.kind === "test" ? ["Is test"] : []),
    ...(enrichments.size > 0 ? ENRICHMENT_CSV_COLUMNS : []),
    ...(certificates.size > 0 ? [CERTIFICATE_COLUMN] : []),
    ...(withChat ? ["form_style", "chat_credits", "chat_switched_to_classic"] : []),
    ...ATTRIBUTION_COLUMNS,
  ];
  if (rows.length > MAX_SYNCHRONOUS_EXPORT_ROWS) {
    throw new ExportTooLargeError(rows.length);
  }
  return { columns, rows };
}

const CERTIFICATE_COLUMN = "Consent certificate";

export type DropoffStep = {
  questionId: string;
  /** The number people see; none for a statement (round-two retest N-2). */
  number: number | null;
  label: string;
  required: boolean;
  /** Abandoned respondents whose last step was this question. */
  stopped: number;
};

/**
 * Where abandoned respondents stopped, in form order (latest version's
 * questions). Only sessions idle past the abandonment threshold count —
 * someone mid-answer hasn't dropped off. Aggregated in the database
 * (response_dropoff), scoped by RLS to the caller's forms.
 */
export async function getDropoff(
  supabase: Client,
  formId: string,
): Promise<{ steps: DropoffStep[]; total: number }> {
  const [{ data, error }, latest] = await Promise.all([
    supabase.rpc("response_dropoff", {
      target_form_id: formId,
      idle_minutes: ABANDONED_AFTER_MINUTES,
    }),
    getLatestSchema(supabase, formId),
  ]);
  if (error) throw error;

  const counts = new Map((data ?? []).map((row) => [row.question_id, row.stopped]));
  const ordered = [...(latest?.questions ?? [])].sort((a, b) => a.order - b.order);
  const numbers = questionNumbers(ordered);
  const steps = ordered
    .filter((q) => q.type !== "welcome_screen" && q.type !== "page_break")
    .map((q) => ({
      questionId: q.id,
      number: numbers.get(q.id) ?? null,
      label: questionColumnLabel(q, ordered),
      required: q.required,
      stopped: counts.get(q.id) ?? 0,
    }));
  return { steps, total: steps.reduce((sum, s) => sum + s.stopped, 0) };
}

export type ReachStep = {
  questionId: string;
  /** The form's own number; none for a statement (retest N-2). */
  number: number | null;
  label: string;
  /** Respondents who got as far as this question. */
  reached: number;
  /** Of those, how many left on it without finishing (or are still there). */
  stopped: number;
};

export type Reach = {
  /** Everyone who started (preview traffic never counts). */
  starts: number;
  completed: number;
  /** Started but left before the first question (e.g. on the welcome screen). */
  beforeFirst: number;
  steps: ReachStep[];
};

/**
 * How far respondents got, question by question (QA EN-03): the drop-off
 * chart in Summary. A response that didn't finish stopped on the question
 * it was last on. A response reached a question when it answered it, was
 * shown it or stopped on it, so a question that logic skipped for some
 * people doesn't count them (QA FC11-08). Aggregated in the database
 * (response_reach, response_question_reach), scoped by RLS.
 */
export async function getReach(
  supabase: Client,
  formId: string,
  since?: Date,
): Promise<Reach> {
  const [{ data, error }, { data: reachRows, error: reachError }, latest] =
    await Promise.all([
      supabase.rpc("response_reach", {
        target_form_id: formId,
        since: since?.toISOString(),
      }),
      supabase.rpc("response_question_reach", {
        target_form_id: formId,
        since: since?.toISOString(),
      }),
      getLatestSchema(supabase, formId),
    ]);
  if (error) throw error;
  if (reachError) throw reachError;
  const reachedBy = new Map((reachRows ?? []).map((r) => [r.question_id, r.reached]));

  const questions = (latest?.questions ?? []).filter((q) => q.type !== "welcome_screen");
  const known = new Set(questions.map((q) => q.id));
  let starts = 0;
  let completed = 0;
  let beforeFirst = 0;
  const stoppedAt = new Map<string, number>();
  for (const row of data ?? []) {
    // A start is the Starts card's: a response with an answer saved. One
    // that is still in_progress opened the form and answered nothing
    // (round-two retest: Starts 2 beside "3 people started").
    if (row.status === "in_progress") continue;
    starts += row.responses;
    if (row.status === "completed") {
      completed += row.responses;
    } else if (row.last_question_id && known.has(row.last_question_id)) {
      stoppedAt.set(
        row.last_question_id,
        (stoppedAt.get(row.last_question_id) ?? 0) + row.responses,
      );
    } else {
      // On the welcome screen, or on a question that has since been
      // removed: they never reached one of today's questions.
      beforeFirst += row.responses;
    }
  }

  const numbers = questionNumbers([...questions].sort((a, b) => a.order - b.order));
  const steps = questions.map((q) => ({
    questionId: q.id,
    number: numbers.get(q.id) ?? null,
    label: questionColumnLabel(q, questions),
    // Of those who started: someone who saw the first question and
    // answered nothing isn't one of them.
    reached: Math.min(reachedBy.get(q.id) ?? 0, starts),
    stopped: stoppedAt.get(q.id) ?? 0,
  }));
  // Someone who reached a later question went past this one, unless logic
  // can skip it. So, where none can, reach never rises down the form: an
  // optional question passed by without an answer still counts (QA FC17-11).
  const jumps =
    (latest?.logic ?? []).length > 0 ||
    (latest?.rules ?? []).some((r) =>
      r.then.some((a) => a.type === "jump_to_question" || a.type === "jump_to_ending"),
    );
  if (!jumps) {
    for (let i = steps.length - 2; i >= 0; i -= 1) {
      if (questions[i].visibleIf) continue;
      steps[i].reached = Math.max(steps[i].reached, steps[i + 1].reached);
    }
  }
  return { starts, completed, beforeFirst, steps };
}

/** Conversion insights (P3.8) for a form: where people leave and which
 * traffic sources finish, turned into plain-language observations. */
export async function getConversionInsights(
  supabase: Client,
  formId: string,
  since?: Date,
): Promise<Insight[]> {
  const [dropoff, { data: sources, error }] = await Promise.all([
    getDropoff(supabase, formId),
    supabase.rpc("response_source_conversion", {
      target_form_id: formId,
      since: since?.toISOString(),
    }),
  ]);
  if (error) throw error;
  return buildInsights({ steps: dropoff.steps, sources: sources ?? [] });
}

/** "2026-11-29T04:16:27Z": ISO 8601 in UTC, to the second (QA FC17-27).
 * Spreadsheets read it as a time; the microseconds are dropped. */
function exportTime(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : `${d.toISOString().slice(0, 19)}Z`;
}

/**
 * An outcome quiz's views leave out a score nothing adds to (HF-117):
 * "score 0" from a template, when no option, rule or text uses it.
 */
export function withoutUnusedScores(
  results: ResponseResults,
  schema: FormSchemaV1,
): ResponseResults {
  if (!schema.outcomes?.on) return results;
  const rest = JSON.stringify({ ...schema, variables: [] });
  const unused = new Set(
    (schema.variables ?? [])
      .filter((v) => !rest.includes(v.id) && !rest.includes(`{{${v.name}}}`))
      .map((v) => v.name),
  );
  if (unused.size === 0) return results;
  return {
    ...results,
    variables: Object.fromEntries(
      Object.entries(results.variables).filter(
        ([name, value]) => !unused.has(name) || (value !== 0 && value !== null),
      ),
    ),
  };
}
