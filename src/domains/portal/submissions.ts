import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
import { readableTitle } from "@/domains/logic/recall-pattern";
import { parseFormSchema } from "@/domains/forms/schema";
import { answerDetailValue } from "@/domains/responses/format";
import { portalEditState, type PortalEdit } from "@/domains/responses/edits";
import { respondentApproval, type RespondentApproval } from "@/domains/approvals/pages";
import { STATUS_LABEL } from "@/domains/approvals/flow";
import { deliverySettings, templateIdOf } from "@/domains/doc-templates/jobs";
import { answerQuestions } from "./settings";
import { portalFormIds, type Portal, type PortalSession } from "./portal";

type Client = SupabaseClient<Database>;

/**
 * What a signed-in respondent sees (P3 spec 31, screens portal-02 and
 * portal-m1): their completed responses to the portal's forms, newest
 * first, with status, documents and Edit. A response is theirs only
 * when its chosen email answer is the session's email; anything else is
 * "not found" (404), never "forbidden".
 */

export const PAGE_SIZE = 20;
export const STATUS_FILTERS = ["all", "in_review", "approved", "rejected"] as const;
export type StatusFilter = (typeof STATUS_FILTERS)[number];

type PortalFormRow = Database["public"]["Tables"]["portal_forms"]["Row"];

export type SubmissionRow = {
  id: string;
  formTitle: string;
  number: number | null;
  sentAt: string;
  statusLabel: string;
  status: string;
  /** "Step 2 of 3: Principal" while in review. */
  where: string | null;
  /** A comment shared with the respondent: "Finance, 15 Dec: …". */
  note: string | null;
  documents: number;
  edit: PortalEdit;
};

export type SubmissionList = {
  attention: SubmissionRow[];
  rest: SubmissionRow[];
  total: number;
  page: number;
  pages: number;
};

const day = (iso: string) =>
  new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(iso));

async function portalForms(
  admin: Client,
  portal: Portal,
): Promise<Map<string, PortalFormRow>> {
  const ids = await portalFormIds(admin, portal.workspaceId);
  if (ids.length === 0) return new Map();
  const { data } = await admin.from("portal_forms").select("*").in("form_id", ids);
  return new Map((data ?? []).map((r) => [r.form_id, r]));
}

/** The respondent's documents that may be downloaded, by response. */
async function documentsFor(
  admin: Client,
  responseIds: string[],
): Promise<Map<string, Database["public"]["Tables"]["generated_documents"]["Row"][]>> {
  const out = new Map<
    string,
    Database["public"]["Tables"]["generated_documents"]["Row"][]
  >();
  if (responseIds.length === 0) return out;
  const { data } = await admin
    .from("generated_documents")
    .select("*")
    .in("response_id", responseIds)
    .eq("status", "ready")
    .eq("is_test", false)
    .not("storage_path", "is", null)
    .order("created_at");
  const rows = data ?? [];
  const settings = await deliverySettings(admin, rows);
  for (const row of rows) {
    const id = templateIdOf(row);
    if (!id || !settings.get(id)?.respondentDownload || !row.response_id) continue;
    out.set(row.response_id, [...(out.get(row.response_id) ?? []), row]);
  }
  return out;
}

function statusOf(
  approval: RespondentApproval | null,
  form: PortalFormRow,
): Pick<SubmissionRow, "status" | "statusLabel" | "where" | "note"> {
  if (!form.show_status || !approval) {
    return { status: "received", statusLabel: "Received", where: null, note: null };
  }
  const shared = [...approval.history].reverse().find((h) => h.comment);
  const stepName =
    shared?.step != null
      ? approval.steps.find((s) => s.position === shared.step)?.name
      : null;
  return {
    status: approval.status,
    statusLabel: approval.statusLabel,
    where: approval.where,
    note:
      approval.status === "changes_requested" && shared?.comment
        ? `${stepName ? `${stepName}, ` : ""}${day(shared.at)}: ${shared.comment}`
        : null,
  };
}

export async function listSubmissions(
  admin: Client,
  portal: Portal,
  session: PortalSession,
  options: { status?: StatusFilter; q?: string; page?: number } = {},
): Promise<SubmissionList> {
  const forms = await portalForms(admin, portal);
  const empty = { attention: [], rest: [], total: 0, page: 1, pages: 1 };
  if (forms.size === 0) return empty;
  let formIds = [...forms.keys()];
  const q = options.q?.trim().toLowerCase();
  const { data: titles } = await admin
    .from("forms")
    .select("id, title")
    .in("id", formIds);
  const titleOf = new Map((titles ?? []).map((f) => [f.id, f.title || "Untitled form"]));
  if (q) formIds = formIds.filter((id) => titleOf.get(id)!.toLowerCase().includes(q));
  if (formIds.length === 0) return empty;
  const page = Math.max(1, Math.floor(options.page ?? 1));
  let query = admin
    .from("responses")
    .select("id, form_id, completed_at, approval_status", { count: "exact" })
    .in("form_id", formIds)
    .eq("identity_email", session.email)
    .eq("status", "completed")
    .eq("is_preview", false);
  const status = options.status ?? "all";
  if (status !== "all") query = query.eq("approval_status", status);
  const { data: rows, count } = await query
    .order("completed_at", { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  const list = rows ?? [];
  const ids = list.map((r) => r.id);
  const [{ data: numbers }, documents, approvals, edits] = await Promise.all([
    ids.length
      ? admin
          .from("response_numbers")
          .select("response_id, number")
          .in("response_id", ids)
      : Promise.resolve({ data: [] as { response_id: string; number: number }[] }),
    documentsFor(admin, ids),
    Promise.all(
      list.map((r) =>
        r.approval_status && r.approval_status !== "none"
          ? respondentApproval(admin, r.id)
          : Promise.resolve(null),
      ),
    ),
    Promise.all(list.map((r) => portalEditState(admin, r.id))),
  ]);
  const numberOf = new Map((numbers ?? []).map((n) => [n.response_id, n.number]));
  const all: SubmissionRow[] = list.map((r, i) => {
    const form = forms.get(r.form_id)!;
    return {
      id: r.id,
      formTitle: titleOf.get(r.form_id) ?? "Untitled form",
      number: numberOf.get(r.id) ?? null,
      sentAt: r.completed_at!,
      ...statusOf(approvals[i], form),
      documents: form.show_documents ? (documents.get(r.id)?.length ?? 0) : 0,
      edit: edits[i],
    };
  });
  return {
    attention: all.filter((r) => r.status === "changes_requested"),
    rest: all.filter((r) => r.status !== "changes_requested"),
    total: count ?? all.length,
    page,
    pages: Math.max(1, Math.ceil((count ?? 0) / PAGE_SIZE)),
  };
}

export type SubmissionDetail = SubmissionRow & {
  showAnswers: boolean;
  answers: {
    questionId: string;
    label: string;
    value: string;
    file?: { id: string; size: number };
  }[];
  editedAt: string | null;
  steps: RespondentApproval["steps"] | null;
  history: RespondentApproval["history"];
  decidedAt: string | null;
  documentFiles: { id: string; name: string; size: number | null }[];
};

/** A response is the session's only when its form is in the portal and its email matches. */
async function ownResponse(
  admin: Client,
  portal: Portal,
  session: PortalSession,
  responseId: string,
) {
  if (!/^[0-9a-f-]{36}$/i.test(responseId)) return null;
  const forms = await portalForms(admin, portal);
  if (forms.size === 0) return null;
  const { data: r } = await admin
    .from("responses")
    .select(
      "id, form_id, completed_at, approval_status, last_edited_at, form_versions!inner(schema), forms!inner(title)",
    )
    .eq("id", responseId)
    .in("form_id", [...forms.keys()])
    .eq("identity_email", session.email)
    .eq("status", "completed")
    .eq("is_preview", false)
    .maybeSingle();
  if (!r) return null;
  return { r, form: forms.get(r.form_id)! };
}

/** True when the response is the session's own (for Edit). */
export async function ownResponseId(
  admin: Client,
  portal: Portal,
  session: PortalSession,
  responseId: string,
): Promise<boolean> {
  return (await ownResponse(admin, portal, session, responseId)) !== null;
}

export async function submissionDetail(
  admin: Client,
  portal: Portal,
  session: PortalSession,
  responseId: string,
): Promise<SubmissionDetail | null> {
  const own = await ownResponse(admin, portal, session, responseId);
  if (!own) return null;
  const { r, form } = own;
  const [approval, edit, documents, { data: number }, { data: respondentEdit }] =
    await Promise.all([
      r.approval_status && r.approval_status !== "none"
        ? respondentApproval(admin, r.id)
        : Promise.resolve(null),
      portalEditState(admin, r.id),
      documentsFor(admin, [r.id]),
      admin
        .from("response_numbers")
        .select("number")
        .eq("response_id", r.id)
        .maybeSingle(),
      admin
        .from("response_versions")
        .select("created_at")
        .eq("response_id", r.id)
        .eq("changed_by", "respondent")
        .order("version", { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);
  const docs = form.show_documents ? (documents.get(r.id) ?? []) : [];
  // Answers are read only when shown, and hidden ones never leave the
  // server.
  let answers: SubmissionDetail["answers"] = [];
  if (form.show_answers) {
    const schema = parseFormSchema(
      (r.form_versions as unknown as { schema: unknown }).schema,
    );
    const hidden = new Set(form.hidden_question_ids);
    const questions = answerQuestions(schema).filter(
      (q) => !hidden.has(q.id) && !q.hiddenFromRespondents,
    );
    const [{ data: rows }, { data: uploads }] = await Promise.all([
      admin
        .from("answers")
        .select("question_id, value")
        .eq("response_id", r.id)
        .in(
          "question_id",
          questions.map((q) => q.id),
        ),
      admin
        .from("uploads")
        .select("id, question_id, original_filename, size_bytes, status")
        .eq("response_id", r.id),
    ]);
    const live = (uploads ?? []).filter(
      (u) => u.status !== "deleted" && u.status !== "quarantined",
    );
    const uploadNames = new Map(live.map((u) => [u.id, u.original_filename ?? "file"]));
    const valueOf = new Map((rows ?? []).map((a) => [a.question_id, a.value]));
    answers = questions.flatMap((q) => {
      if (!valueOf.has(q.id)) return [];
      const value = answerDetailValue(q, valueOf.get(q.id), { uploadNames });
      if (!value) return [];
      const upload = live.find(
        (u) => u.question_id === q.id && u.id === valueOf.get(q.id),
      );
      return [
        {
          questionId: q.id,
          label: readableTitle(q.label, schema.questions, "Question"),
          value,
          ...(upload ? { file: { id: upload.id, size: upload.size_bytes ?? 0 } } : {}),
        },
      ];
    });
  }
  return {
    id: r.id,
    formTitle: (r.forms as unknown as { title: string }).title || "Untitled form",
    number: number?.number ?? null,
    sentAt: r.completed_at!,
    ...statusOf(approval, form),
    documents: docs.length,
    edit,
    showAnswers: form.show_answers,
    answers,
    editedAt: respondentEdit?.created_at ?? null,
    steps: form.show_status && approval ? approval.steps : null,
    history: form.show_status && approval ? approval.history : [],
    decidedAt: approval?.decidedAt ?? null,
    documentFiles: docs.map((d) => ({ id: d.id, name: d.file_name, size: d.size_bytes })),
  };
}

/** A document of the session's own response, for download. */
export async function ownDocument(
  admin: Client,
  portal: Portal,
  session: PortalSession,
  documentId: string,
) {
  if (!/^[0-9a-f-]{36}$/i.test(documentId)) return null;
  const { data: doc } = await admin
    .from("generated_documents")
    .select("id, response_id")
    .eq("id", documentId)
    .maybeSingle();
  if (!doc?.response_id) return null;
  const detail = await submissionDetail(admin, portal, session, doc.response_id);
  if (!detail?.documentFiles.some((d) => d.id === documentId)) return null;
  const { data: row } = await admin
    .from("generated_documents")
    .select("storage_path, file_name, format")
    .eq("id", documentId)
    .single();
  return row;
}

/** A file the respondent uploaded, on their own response, when answers show. */
export async function ownUpload(
  admin: Client,
  portal: Portal,
  session: PortalSession,
  responseId: string,
  uploadId: string,
) {
  const detail = await submissionDetail(admin, portal, session, responseId);
  const answer = detail?.answers.find((a) => a.file?.id === uploadId);
  if (!answer) return null;
  const { data } = await admin
    .from("uploads")
    .select("storage_path, original_filename, mime_type")
    .eq("id", uploadId)
    .eq("response_id", responseId)
    .maybeSingle();
  return data;
}

export { STATUS_LABEL };
