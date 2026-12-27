import { EncryptedAnswers } from "@/components/encryption/encrypted-answers";
import { getViewer } from "@/lib/time/viewer-server";
import type { Envelope } from "@/domains/encryption/crypto";
import { ResponseApproval } from "@/components/approvals/response-approval";
import {
  responseApprovalPanel,
  timeline as approvalTimeline,
} from "@/domains/approvals/pages";
import { ResponseSignatures } from "@/components/signatures/response-signatures";
import {
  editorSetup as signingSetupOf,
  responseSignatures,
} from "@/domains/signatures/manage";
import { canAdmin } from "@/domains/workspaces/team";
import { canEdit } from "@/domains/workspaces";
import { formatAmount, PROVIDER_LABEL } from "@/domains/payments/config";
import { takenText } from "@/domains/quiz/outputs";
import { NO_ANSWER_TIMED_OUT } from "@/domains/quiz/timer";
import { ConsentCertificateCard } from "@/components/responses/consent-certificate-card";
import { CompanyCard } from "@/components/enrichment/company-card";
import { responseEnrichment } from "@/domains/enrichment/manage";
import { logoUrl } from "@/domains/enrichment/engine";
import { certificateRows, type CertificateBody } from "@/domains/leads/certificates";
import { appBaseUrlFor } from "@/domains/white-label/app-host";
import { createAdminClient } from "@/lib/supabase/admin";
import { gameOutput } from "@/domains/gamification/output";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ChevronDown, ChevronUp, Download, FileText } from "lucide-react";
import {
  describeSource,
  formatDuration,
  getAdjacentResponseIds,
  getResponseDetail,
  responseActivity,
} from "@/domains/responses";
import {
  CONTACT_FIELD_LABELS,
  CONTACT_FIELDS,
} from "@/domains/forms/schema/question-types";
import { getUploadSignedUrl } from "@/domains/uploads";
import { TestChip } from "@/components/responses/test-switch";
import { formatValue } from "@/domains/logic/recall";
import { DeleteResponseButton } from "@/components/responses/delete-response-button";
import {
  MarkSeen,
  ResponsePhoneMenu,
  StarButton,
} from "@/components/responses/response-actions";
import { ResponseInsightCard } from "@/components/responses/ai-insights-panel";
import { insightsFor } from "@/domains/responses/ai-insights";
import { aiConfigured } from "@/domains/ai/config";
import { ActivityChip } from "@/components/responses/activity-chip";
import { LocalTime } from "@/components/local-time";
import {
  ResponseEditsCard,
  type EditLinkState,
  type VersionEntry,
} from "@/components/responses/response-edits";
import { changedQuestions, readEditSettings } from "@/domains/responses/edit-settings";
import { cn } from "cn";
import { getResponseTimeline, withRespondentEdits } from "@/domains/responses/timeline";
import { getOrder } from "@/domains/responses/orders";
import { formatMoney } from "@/domains/forms/products";
import { documentApplies, listFormDocuments } from "@/domains/documents/issue";
import {
  ResponseDocuments,
  type ResponseDocument,
} from "@/components/doc-templates/response-documents";
import {
  DOCUMENT_KIND_LABEL,
  documentNumber,
  type DocumentKind,
} from "@/domains/documents/settings";
import { loadResponseContext } from "@/domains/responses/context";
import { assignableMembers, listComments } from "@/domains/responses/records";
import { hasPermission } from "@/domains/workspaces/permissions";
import { isCorrectable, listRevisions } from "@/domains/responses/corrections";
import { getWorkspacePlan } from "@/domains/billing";
import { notOnPlanMessage } from "@/domains/billing/entitlements";
import { formatAnswerValue } from "@/domains/responses/format";
import { CorrectAnswer } from "@/components/responses/correct-answer";
import { verifiedEmails } from "@/domains/verification/email-code";
import {
  RecordControls,
  ResponseComments,
  ResponseTimeline,
} from "@/components/responses/record-panel";
import { loadFormForPage } from "../../../load-form";
import { TapWord } from "@/components/shared/tap-word";
import {
  ChatTabs,
  ChatTag,
  ChatTranscript,
} from "@/components/responses/chat-transcript";
import { loadTranscript } from "@/domains/chat-forms/records";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const { form } = await loadFormForPage(id);
  return { title: `Response · ${form.title}` };
}

function contactRecord(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).filter(
      (e): e is [string, string] => typeof e[1] === "string" && e[1].trim() !== "",
    ),
  );
}

const NAV =
  "fc-focus inline-flex h-9 max-md:h-11 max-md:px-3.5 items-center gap-1.5 rounded-sm border px-3 text-[13.5px] font-semibold";

function NavLink({
  href,
  label,
  icon,
  children,
}: {
  href: string | null;
  label: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  // A disabled <Link> still navigates — render an inert span instead.
  return href ? (
    <Link
      href={href}
      title={label}
      className={cn(NAV, "border-ink bg-card hover:bg-accent")}
    >
      {icon}
      <span className="max-sm:sr-only">{children}</span>
    </Link>
  ) : (
    <span
      aria-disabled
      title={label}
      className={cn(NAV, "border-disabled-border text-subtle-foreground border-dashed")}
    >
      {icon}
      <span className="max-sm:sr-only">{children}</span>
    </span>
  );
}

/** Where a response's edit link stands (P2 spec 6); null when the form
 * doesn't offer edits. */
function editLinkState(
  editsOn: boolean,
  record: {
    edit_token_hash: string | null;
    edits_disabled: boolean;
    edit_expires_at: string | null;
  } | null,
): EditLinkState | null {
  if (!editsOn) return null;
  if (!record?.edit_token_hash) return "none";
  if (record.edits_disabled) return "stopped";
  if (record.edit_expires_at && Date.parse(record.edit_expires_at) <= Date.now())
    return "expired";
  return "active";
}

export default async function ResponseDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; responseId: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const { id: formId, responseId } = await params;
  const { tab } = await searchParams;
  const { supabase, form, viewOnly, workspace } = await loadFormForPage(formId);
  const { data: payment } = await supabase
    .from("payments")
    .select(
      "amount, currency, status, livemode, provider, discount, coupon_code, refunded_amount, provider_payment_id",
    )
    .eq("response_id", responseId)
    .maybeSingle();

  const detail = await getResponseDetail(supabase, responseId, await getViewer());
  // Points, badges and the reward game (P3 spec 58), read as the member.
  const game = detail
    ? await gameOutput(supabase, formId, responseId).catch(() => null)
    : null;
  if (!detail || detail.formId !== formId) notFound();
  // Encrypted forms (P3 spec 38): answers only the reader's browser opens.
  const { data: sealed } = await supabase
    .from("responses")
    .select("encrypted_question_ids, encrypted_payload")
    .eq("id", responseId)
    .maybeSingle();
  const encryptedIds = new Set(sealed?.encrypted_question_ids ?? []);

  const completed = detail.status === "completed";
  const activity = responseActivity(detail);
  // AI chat-agent forms (P3 spec 51): the chat it began as.
  const transcript = await loadTranscript(supabase, responseId);
  const showTranscript = !!transcript && tab === "transcript";
  const [insights, { data: followUpRows }] = await Promise.all([
    insightsFor(supabase, [responseId]),
    supabase
      .from("response_followups")
      .select("question_id, prompt, answer")
      .eq("response_id", responseId),
  ]);
  const insight = insights.get(responseId) ?? null;
  // Lead enrichment (P3 spec 59): the Company card, with the logo from
  // our own storage. The row is read with the member's client (RLS: who
  // may see the response); its logo is signed by the server, since a
  // moved form's logos stay under the old workspace's folder.
  const enrichment = await responseEnrichment(supabase, responseId);
  const companyLogo = await logoUrl(createAdminClient(), enrichment?.data?.logo_path);
  const followUps = new Map((followUpRows ?? []).map((f) => [f.question_id, f]));
  const adjacent = await getAdjacentResponseIds(supabase, formId, detail);
  const [
    { data: record },
    comments,
    members,
    timeline,
    canReplay,
    order,
    revisions,
    mayCorrect,
    verified,
    { entitlements },
  ] = await Promise.all([
    supabase
      .from("responses")
      .select(
        "review_status, assignee_id, starred_at, edit_count, edits_disabled, edit_token_hash, edit_expires_at, last_edited_at, forms!inner(response_edits)",
      )
      .eq("id", responseId)
      .single(),
    listComments(supabase, responseId),
    assignableMembers(supabase, workspace.id),
    getResponseTimeline(
      supabase,
      {
        id: responseId,
        startedAt: detail.startedAt,
        lastActiveAt: detail.lastActiveAt,
        completedAt: detail.completedAt,
        status: detail.status,
      },
      new Map(detail.answers.map((a) => [a.questionId, a.label])),
      // Approval decisions in the main timeline too (HF-113).
      await approvalTimeline(supabase, responseId, { names: true }).catch(() => []),
    ),
    viewOnly
      ? Promise.resolve(false)
      : hasPermission(supabase, workspace.id, "manage_integrations"),
    getOrder(supabase, responseId),
    listRevisions(supabase, responseId),
    viewOnly || !completed
      ? Promise.resolve(false)
      : hasPermission(supabase, workspace.id, "edit_responses"),
    verifiedEmails(supabase, responseId),
    getWorkspacePlan(supabase, workspace.id),
  ]);
  // Approvals (P3 spec 26): where this response stands, and the signed-in
  // member's own decision when they're an approver of the current step.
  const {
    data: { user: me },
  } = await supabase.auth.getUser();
  const approval = me
    ? await responseApprovalPanel(createAdminClient(), responseId, {
        userId: me.id,
        email: me.email ?? "",
      })
    : null;
  // E-signatures (P3 spec 28): this response's signing requests, and
  // "Send for signing" when the form has a setup.
  const [signingRows, signingSetup] = await Promise.all([
    responseSignatures(createAdminClient(), responseId),
    signingSetupOf(createAdminClient(), formId),
  ]);
  const canSendForSigning =
    !viewOnly &&
    completed &&
    entitlements.signatures &&
    signingSetup.enabled &&
    canEdit(workspace.role);
  // Paid controls are shown locked, with why, instead of refusing after a
  // click (QA FC15-62, FC15-66).
  const workflowLock = entitlements.response_workflow
    ? null
    : notOnPlanMessage("response_workflow");
  const pdfLock = entitlements.pdf_documents ? null : notOnPlanMessage("pdf_documents");
  // Respondent edits (P2 spec 6): the link's state and each edit's
  // changes, newest first.
  const editsOn =
    completed &&
    entitlements.respondent_edits &&
    readEditSettings(
      (record?.forms as { response_edits: unknown } | undefined)?.response_edits,
    ) !== null;
  const editLink = editLinkState(editsOn, record);
  // A new link is no use once every edit is used (HF-85).
  const maxEdits = editsOn
    ? readEditSettings(
        (record?.forms as { response_edits: unknown } | undefined)?.response_edits,
      )?.maxEdits
    : undefined;
  const editsLeft =
    maxEdits === undefined ? null : Math.max(0, maxEdits - (record?.edit_count ?? 0));
  // Consent certificate (P2 spec 5), shown to whoever may see the response.
  const { data: certificate } = await supabase
    .from("consent_certificates")
    .select("id, body, content_hash")
    .eq("response_id", responseId)
    .maybeSingle();
  const certificateBase = certificate
    ? await appBaseUrlFor(createAdminClient(), workspace.id)
    : null;

  const { data: versionRows } = await supabase
    .from("response_versions")
    .select("version, answers, changed_by, created_at")
    .eq("response_id", responseId)
    .order("version", { ascending: true });
  const versionEntries: VersionEntry[] = (versionRows ?? [])
    .map((row, i, all) => {
      const before = (row.answers ?? {}) as Record<string, unknown>;
      const after =
        (all[i + 1]?.answers as Record<string, unknown> | undefined) ??
        Object.fromEntries(detail.answers.map((a) => [a.questionId, a.value]));
      return {
        version: row.version + 1,
        at: row.created_at,
        by: row.changed_by === "respondent" ? "Respondent" : "A teammate",
        changes: changedQuestions(before, after).flatMap((questionId) => {
          const question = detail.answers.find((a) => a.questionId === questionId);
          if (!question) return [];
          return [
            {
              questionId,
              label: question.label,
              before: formatAnswerValue(question.question, before[questionId]),
              after: formatAnswerValue(question.question, after[questionId]),
            },
          ];
        }),
      };
    })
    .reverse();

  // Corrections to submitted answers (roadmap #55), by question.
  const revisionsByQuestion = new Map<string, typeof revisions>();
  for (const r of revisions) {
    revisionsByQuestion.set(r.questionId, [
      ...(revisionsByQuestion.get(r.questionId) ?? []),
      r,
    ]);
  }

  // Show the respondent's original file name, not the internal upload
  // reference the answer value stores.
  const uploads = new Map<
    string,
    { url: string | null; name: string; size: number | null }
  >();
  // Signatures (F-10): the drawn image and when it was signed.
  const signatures = new Map<string, { url: string | null; signedAt: string }>();
  // Video and audio answers (roadmap #21).
  const recordings = new Map<
    string,
    {
      url: string | null;
      kind: "audio" | "video";
      mimeType: string;
      size: number | null;
      recordedAt: string;
    }
  >();
  const fileQuestionIds = detail.answers
    .filter(
      (a) =>
        (a.question.type === "file_upload" ||
          a.question.type === "signature" ||
          a.question.type === "media") &&
        a.formatted,
    )
    .map((a) => a.questionId);
  if (fileQuestionIds.length > 0) {
    const { data: rows } = await supabase
      .from("uploads")
      .select(
        "id, question_id, storage_path, original_filename, size_bytes, created_at, mime_type",
      )
      .eq("response_id", responseId)
      .in("question_id", fileQuestionIds);
    for (const row of rows ?? []) {
      const answer = detail.answers.find((a) => a.questionId === row.question_id);
      if (answer?.question.type === "media") {
        if (answer.value !== row.id) continue;
        // Roadmap #21: played here through a link that lasts half an
        // hour; only people who can see this response get one.
        recordings.set(row.question_id, {
          url: await getUploadSignedUrl(
            supabase,
            row.storage_path,
            1800,
            row.original_filename || true,
          ),
          kind: answer.question.settings.kind,
          mimeType: row.mime_type,
          size: row.size_bytes,
          recordedAt: row.created_at,
        });
        continue;
      }
      if (answer?.question.type === "signature") {
        if (answer.value !== row.id) continue;
        signatures.set(row.question_id, {
          // An <img> shows it; the download disposition only matters if
          // someone opens the link itself.
          url: await getUploadSignedUrl(
            supabase,
            row.storage_path,
            3600,
            "signature.png",
          ),
          signedAt: row.created_at,
        });
        continue;
      }
      uploads.set(row.question_id, {
        url: await getUploadSignedUrl(
          supabase,
          row.storage_path,
          3600,
          row.original_filename || true,
        ),
        name: row.original_filename,
        size: row.size_bytes,
      });
    }
  }

  // PDF documents (F-07): the summary always; set-up ones this response
  // qualifies for, with their number once issued.
  const documents: { kind: DocumentKind; label: string; number: string | null }[] = [];
  if (completed) {
    const [configured, { data: issued }] = await Promise.all([
      listFormDocuments(supabase, formId),
      supabase
        .from("response_documents")
        .select("number, form_documents!inner(kind)")
        .eq("response_id", responseId),
    ]);
    const enabled = configured.filter((d) => d.enabled);
    const ctx = enabled.some((d) => d.kind !== "summary" && d.kind !== "registration")
      ? await loadResponseContext(supabase, responseId)
      : null;
    const numberOf = (kind: DocumentKind) => {
      const row = (issued ?? []).find(
        (r) => (r.form_documents as { kind: string }).kind === kind,
      );
      const doc = configured.find((d) => d.kind === kind);
      return row && doc ? documentNumber(doc.settings, row.number) : null;
    };
    if (!enabled.some((d) => d.kind === "summary")) {
      documents.push({
        kind: "summary",
        label: DOCUMENT_KIND_LABEL.summary,
        number: null,
      });
    }
    for (const doc of enabled) {
      const applies =
        doc.kind === "summary" || doc.kind === "registration"
          ? true
          : ctx
            ? documentApplies(doc.kind, doc.settings, ctx)
            : false;
      if (applies) {
        documents.push({
          kind: doc.kind,
          label: DOCUMENT_KIND_LABEL[doc.kind],
          number: numberOf(doc.kind),
        });
      }
    }
  }

  // Documents from the owner's own templates (P3 spec 29).
  // Fillable PDFs (spec 30) are made again the same way.
  const [{ data: madeDocs }, { data: htmlTemplates }, { data: pdfTemplates }] = completed
    ? await Promise.all([
        supabase
          .from("generated_documents")
          .select(
            "id, file_name, format, status, error, size_bytes, document_template_id, pdf_template_id, template_name, template_version, made_by, created_at",
          )
          .eq("response_id", responseId)
          .order("created_at", { ascending: false }),
        supabase
          .from("document_templates")
          .select("id, name, version")
          .eq("form_id", formId)
          .order("created_at"),
        supabase
          .from("pdf_templates")
          .select("id, name, version")
          .eq("form_id", formId)
          .order("created_at"),
      ])
    : [{ data: [] }, { data: [] }, { data: [] }];
  const docTemplates = [...(htmlTemplates ?? []), ...(pdfTemplates ?? [])];
  const templateDocuments: ResponseDocument[] = (madeDocs ?? []).map((d) => ({
    id: d.id,
    fileName: d.file_name,
    format: d.format,
    status: d.status as ResponseDocument["status"],
    error: d.error,
    sizeBytes: d.size_bytes,
    templateId: d.document_template_id ?? d.pdf_template_id,
    templateName: d.template_name,
    templateVersion: d.template_version,
    madeBy: d.made_by,
    createdAt: d.created_at,
  }));

  const listHref = `/forms/${formId}/responses${completed ? "" : "?view=incomplete"}`;
  const detailHref = (id: string | null) =>
    id ? `/forms/${formId}/responses/${id}` : null;
  const contactAnswer = detail.answers.find(
    (a) => a.question.type === "contact_info" && a.formatted,
  );
  const who = contactAnswer ? contactRecord(contactAnswer.value).name : undefined;
  const answeredCount = detail.answers.filter((a) => a.formatted).length;
  const endedAt = completed
    ? (detail.completedAt ?? detail.lastActiveAt)
    : detail.lastActiveAt;
  const source = describeSource({
    utmSource: detail.utmSource,
    referrer: detail.referrer,
  });
  const utm = (
    [
      ["Referrer", detail.referrer],
      ["UTM source", detail.utmSource],
      ["UTM medium", detail.utmMedium],
      ["UTM campaign", detail.utmCampaign],
      ["UTM term", detail.utmTerm],
      ["UTM content", detail.utmContent],
    ] as const
  ).filter(([, value]) => value);

  return (
    <div className="mx-auto flex w-full max-w-[880px] flex-col gap-5">
      {completed && <MarkSeen formId={formId} responseId={responseId} />}
      {/* On a phone the answers come first, after who and when (P1-7). */}
      <div className="flex items-center gap-2.5 max-md:-order-3 max-md:gap-1.5">
        <Link
          href={listHref}
          className="text-muted-foreground hover:text-foreground flex min-w-0 items-center gap-1.5 text-sm font-semibold"
        >
          <ArrowLeft className="size-4 shrink-0" />
          <span className="truncate">{form.title}</span>
        </Link>
        <span className="flex-1" />
        {!viewOnly && (
          <StarButton
            formId={formId}
            responseId={responseId}
            starred={Boolean(record?.starred_at)}
            className="md:size-9 md:rounded-sm"
          />
        )}
        <NavLink
          href={detailHref(adjacent.newerId)}
          label="Newer response"
          icon={<ChevronUp className="size-3.5" />}
        >
          Newer
        </NavLink>
        <NavLink
          href={detailHref(adjacent.olderId)}
          label="Older response"
          icon={<ChevronDown className="size-3.5" />}
        >
          Older
        </NavLink>
        {!viewOnly && (
          <>
            <span className="max-md:hidden">
              <DeleteResponseButton
                formId={formId}
                responseId={responseId}
                redirectTo={listHref}
                who={who}
                variant="outline"
                hasCertificate={!!certificate}
              />
            </span>
            <span className="md:hidden">
              <ResponsePhoneMenu
                formId={formId}
                responseId={responseId}
                listHref={listHref}
              />
            </span>
          </>
        )}
      </div>

      <div className="border-ink flex flex-col gap-2.5 border-b pb-[18px] max-md:-order-2">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-heading text-[30px] leading-[1.05] font-bold tracking-[-0.015em] sm:text-[40px] sm:leading-none">
            {/* Its number, as the list shows it (retest HF-45). */}
            {detail.number !== null && (
              <span className="text-muted-foreground" data-testid="response-number">
                #{detail.number}{" "}
              </span>
            )}
            {completed ? <LocalTime iso={endedAt} /> : "Not submitted yet"}
          </h1>
          <span>
            <ActivityChip activity={activity} size="default" />
          </span>
        </div>
        <div className="text-muted-foreground flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {completed ? (
            detail.endingTitle && (
              <span>
                Reached ending: <b className="text-foreground">{detail.endingTitle}</b>
              </span>
            )
          ) : (
            <span>
              Last active <LocalTime iso={detail.lastActiveAt} variant="relative" /> ·
              answered {answeredCount} of {detail.answers.length}
              {detail.lastQuestionLabel && (
                <>
                  {" "}
                  · stopped at{" "}
                  <b className="text-foreground">{detail.lastQuestionLabel}</b>
                </>
              )}
            </span>
          )}
          <span>
            Took{" "}
            {detail.quiz?.timeTakenMs != null
              ? takenText(detail.quiz.timeTakenMs)
              : formatDuration(detail.startedAt, endedAt)}
          </span>
          {/* A timed quiz (P3 spec 49). */}
          {detail.quiz?.timedOut && (
            <b data-testid="timed-out" className="text-[#b42318]">
              Timed out
            </b>
          )}
          {detail.quiz?.extraTime && <span>{detail.quiz.extraTime}</span>}
          {/* An outcome quiz (P3 spec 56): the outcome and every
              outcome's points. */}
          {detail.outcome && (
            <span data-testid="response-outcome">
              Outcome: <b className="text-foreground">{detail.outcome.label}</b>
              {outcomePointsText(detail.outcome.points, detail.outcomeNames) && (
                <span className="tabular-nums">
                  {" "}
                  ({outcomePointsText(detail.outcome.points, detail.outcomeNames)})
                </span>
              )}
            </span>
          )}
          {game && (game.points !== null || game.badges.length > 0) && (
            <span data-testid="response-game">
              Game points:{" "}
              <b className="text-foreground tabular-nums">{game.points ?? "n/a"}</b>
              {game.badges.length > 0 && ` · ${game.badges.join(", ")}`}
            </span>
          )}
          {game?.played && (
            <span data-testid="response-prize">
              Prize: <b className="text-foreground">{game.played.prize}</b>
              {game.played.code && (
                <>
                  {" "}
                  · <span className="font-mono">{game.played.code}</span>
                </>
              )}
            </span>
          )}
          {transcript && <ChatTag />}
          {detail.test ? (
            <TestChip revision={detail.test.revision} linkName={detail.test.linkName} />
          ) : (
            <span>Version {detail.versionNumber}</span>
          )}
          {(record?.edit_count ?? 0) > 0 && (
            <span data-testid="edited-count">
              <b className="text-foreground">
                Edited {record!.edit_count} {record!.edit_count === 1 ? "time" : "times"}
              </b>
              {record?.last_edited_at && (
                <>
                  , last <LocalTime iso={record.last_edited_at} variant="relative" />
                </>
              )}
            </span>
          )}
          <span>Source: {source}</span>
        </div>
      </div>

      {documents.length > 0 && (
        <nav
          aria-label="Documents"
          className="text-muted-foreground -mt-1 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm"
        >
          <span className="font-semibold">PDF:</span>
          {pdfLock && <span>{pdfLock}</span>}
          {!pdfLock &&
            documents.map((d) => (
              <a
                key={d.kind}
                href={`/api/forms/${formId}/responses/${responseId}/documents/${d.kind}`}
                download
                className="text-foreground inline-flex items-center gap-1.5 font-semibold underline-offset-2 hover:underline"
              >
                <Download className="size-3.5" />
                {d.label}
                {d.number && (
                  <span className="text-muted-foreground font-normal">{d.number}</span>
                )}
              </a>
            ))}
        </nav>
      )}

      {(templateDocuments.length > 0 || docTemplates.length > 0) && (
        <ResponseDocuments
          formId={formId}
          responseId={responseId}
          documents={templateDocuments}
          templates={entitlements.document_templates ? docTemplates : []}
          canMake={!viewOnly && entitlements.document_templates}
        />
      )}

      {(signingRows.length > 0 || canSendForSigning) && (
        <ResponseSignatures
          formId={formId}
          responseId={responseId}
          rows={signingRows}
          canSend={canSendForSigning}
        />
      )}

      {approval && (
        <ResponseApproval
          formId={formId}
          responseId={responseId}
          panel={approval}
          canOverride={!viewOnly && canAdmin(workspace.role)}
        />
      )}

      <RecordControls
        formId={formId}
        responseId={responseId}
        status={record?.review_status ?? "new"}
        assigneeId={record?.assignee_id ?? null}
        members={members}
        canChange={!viewOnly && !workflowLock}
        lockedReason={viewOnly ? null : workflowLock}
      />

      {payment && (
        <section className="border-ink bg-card flex flex-wrap items-center gap-3 rounded-lg border px-[18px] py-3 text-sm">
          <b>Payment</b>
          <span className="font-heading text-lg font-bold">
            {formatAmount(payment.amount, payment.currency)}
          </span>
          <span
            className={
              payment.status === "paid"
                ? "rounded-full bg-[var(--chip-live-bg)] px-2.5 py-0.5 text-[12px] font-bold text-[var(--chip-live-fg)]"
                : "rounded-full bg-[var(--chip-draft-bg)] px-2.5 py-0.5 text-[12px] font-bold text-[var(--chip-draft-fg)]"
            }
          >
            {payment.status === "paid"
              ? payment.refunded_amount
                ? "Paid, partly refunded"
                : "Paid"
              : payment.status === "refunded"
                ? "Refunded"
                : payment.status === "pending"
                  ? "Not paid yet"
                  : payment.status === "expired"
                    ? "Expired"
                    : "Failed"}
          </span>
          <span className="text-muted-foreground text-xs">
            {[
              PROVIDER_LABEL[payment.provider as keyof typeof PROVIDER_LABEL] ??
                payment.provider,
              payment.coupon_code
                ? `coupon ${payment.coupon_code} (−${formatAmount(payment.discount, payment.currency)})`
                : null,
              payment.refunded_amount
                ? `${formatAmount(payment.refunded_amount, payment.currency)} refunded`
                : null,
              payment.provider_payment_id,
              payment.provider !== "coupon" && !payment.livemode ? "test mode" : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          </span>
        </section>
      )}

      {order && (
        <section className="border-ink bg-card rounded-lg border px-[18px] py-4">
          <h2 className="text-muted-foreground mb-2.5 text-[11.5px] font-bold tracking-[0.1em] uppercase">
            Order
          </h2>
          <table className="w-full text-sm">
            <tbody>
              {order.lines.map((line) => (
                <tr key={line.itemId} className="border-border border-b">
                  <td className="py-1.5 pr-3">
                    {line.quantity} × {line.label}
                  </td>
                  <td className="text-muted-foreground py-1.5 pr-3 text-right">
                    {formatMoney(line.unitAmount, order.currency)} each
                  </td>
                  <td className="py-1.5 text-right font-semibold">
                    {formatMoney(line.amount, order.currency)}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={2} className="pt-2 font-bold">
                  Total
                </td>
                <td className="font-heading pt-2 text-right text-lg font-bold">
                  {formatMoney(order.total, order.currency)}
                </td>
              </tr>
            </tfoot>
          </table>
        </section>
      )}

      {enrichment && (
        <CompanyCard
          formId={formId}
          responseId={responseId}
          enrichment={enrichment}
          logoUrl={companyLogo}
          canLookUp={!viewOnly}
        />
      )}

      {completed && (
        <ResponseInsightCard
          formId={formId}
          responseId={responseId}
          enabled={aiConfigured()}
          canRun={!viewOnly}
          insight={insight}
        />
      )}

      {(Object.keys(detail.results.variables).length > 0 ||
        Object.keys(detail.results.calculationText).length > 0 ||
        Object.keys(detail.results.hidden).length > 0) && (
        <section className="border-ink bg-card rounded-lg border px-[18px] py-4">
          <h2 className="text-muted-foreground mb-2.5 text-[11.5px] font-bold tracking-[0.1em] uppercase">
            Results
          </h2>
          <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-3">
            {Object.entries(detail.results.variables).map(([name, value]) => (
              <div key={name} className="flex min-w-0 flex-col">
                <dt className="text-muted-foreground font-mono text-xs">{name}</dt>
                <dd className="font-heading truncate text-xl font-bold">
                  {formatValue(value) || "—"}
                </dd>
              </div>
            ))}
            {Object.entries(detail.results.calculationText).map(([name, text]) => (
              <div key={`c-${name}`} className="flex min-w-0 flex-col">
                <dt className="text-muted-foreground font-mono text-xs">{name}</dt>
                <dd className="font-heading truncate text-xl font-bold tabular-nums">
                  {text}
                </dd>
              </div>
            ))}
            {Object.entries(detail.results.hidden).map(([name, value]) => (
              <div key={`h-${name}`} className="flex min-w-0 flex-col">
                <dt className="text-muted-foreground font-mono text-xs">{name} (URL)</dt>
                <dd className="truncate text-[15px] font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {transcript && (
        <div className="flex flex-col gap-4 max-md:-order-1">
          <ChatTabs
            base={`/forms/${formId}/responses/${responseId}`}
            active={showTranscript ? "transcript" : "answers"}
          />
          {showTranscript && (
            <ChatTranscript
              transcript={transcript}
              values={detail.answers.map((a) => ({
                questionId: a.questionId,
                label: a.label,
                formatted: a.formatted,
              }))}
            />
          )}
        </div>
      )}
      {encryptedIds.size > 0 && (
        <div className="max-md:-order-1">
          <EncryptedAnswers
            responseId={responseId}
            envelope={(sealed?.encrypted_payload as Envelope | null) ?? null}
            questions={detail.answers
              .filter((a) => encryptedIds.has(a.questionId))
              // Titles with their pipes in words, as the other answers show.
              .map((a) => ({ ...a.question, label: a.label }))}
          />
        </div>
      )}
      <div
        className={cn(
          "grid gap-3.5 max-md:-order-1 md:grid-cols-2",
          showTranscript && "hidden",
        )}
      >
        {detail.answers.map((answer, index) => {
          if (encryptedIds.has(answer.questionId)) return null;
          const upload = uploads.get(answer.questionId);
          const signature = signatures.get(answer.questionId);
          const recording = recordings.get(answer.questionId);
          const wide =
            answer.question.type === "long_text" ||
            answer.question.type === "contact_info" ||
            answer.question.type === "file_upload" ||
            answer.question.type === "signature" ||
            answer.question.type === "media" ||
            answer.formatted.length > 60;
          const contact =
            answer.question.type === "contact_info" ? contactRecord(answer.value) : null;
          return (
            <section
              key={answer.questionId}
              className={cn(
                "border-border bg-card flex min-w-0 flex-col gap-2 rounded-lg border px-[18px] py-4",
                wide && "md:col-span-2",
              )}
            >
              <h2 className="text-muted-foreground flex items-start gap-2 text-[13px] font-normal">
                <b className="text-foreground">{answer.number ?? index + 1}</b>
                <span className="min-w-0">{answer.label}</span>
                {answer.question.type === "email" &&
                  typeof answer.value === "string" &&
                  verified.get(answer.questionId) ===
                    answer.value.trim().toLowerCase() && (
                    <span className="rounded-full bg-[var(--chip-live-bg)] px-2 py-0.5 text-[11.5px] font-semibold text-[var(--chip-live-fg)]">
                      Confirmed by code
                    </span>
                  )}
                {mayCorrect &&
                  entitlements.submission_editing &&
                  isCorrectable(answer.question) && (
                    <CorrectAnswer
                      formId={formId}
                      responseId={responseId}
                      question={answer.question}
                      label={answer.label}
                      value={answer.value}
                    />
                  )}
              </h2>
              {recording ? (
                <figure className="flex flex-col gap-1.5">
                  {recording.url ? (
                    recording.kind === "video" ? (
                      <video
                        controls
                        preload="metadata"
                        playsInline
                        className="border-border aspect-video w-full max-w-[560px] rounded-[8px] border bg-black"
                      >
                        <source src={recording.url} type={recording.mimeType} />
                      </video>
                    ) : (
                      <audio controls preload="metadata" className="w-full max-w-[460px]">
                        <source src={recording.url} type={recording.mimeType} />
                      </audio>
                    )
                  ) : (
                    <p className="text-subtle-foreground text-sm italic">
                      Recording unavailable
                    </p>
                  )}
                  <figcaption className="text-muted-foreground text-xs">
                    Recorded <LocalTime iso={recording.recordedAt} />
                    {recording.size
                      ? ` · ${(recording.size / (1024 * 1024)).toFixed(1)} MB`
                      : ""}
                  </figcaption>
                </figure>
              ) : signature ? (
                <figure className="flex flex-col gap-1.5">
                  {signature.url ? (
                    // eslint-disable-next-line @next/next/no-img-element -- short-lived signed storage URL
                    <img
                      src={signature.url}
                      alt={`Signature for “${answer.label}”`}
                      className="border-border h-auto max-h-[140px] w-auto max-w-full self-start rounded-[8px] border bg-white"
                    />
                  ) : (
                    <p className="text-subtle-foreground text-sm italic">
                      Signature image unavailable
                    </p>
                  )}
                  <figcaption className="text-muted-foreground text-xs">
                    Signed <LocalTime iso={signature.signedAt} /> · electronic signature,
                    not certified
                  </figcaption>
                </figure>
              ) : upload ? (
                <a
                  href={upload.url ?? undefined}
                  target="_blank"
                  rel="noreferrer"
                  className={cn(
                    "border-ink bg-background flex items-center gap-2.5 self-start rounded-[8px] border py-2 pr-3 pl-2",
                    !upload.url && "pointer-events-none",
                  )}
                >
                  <span className="grid size-8 place-items-center rounded-[6px] bg-[var(--qt-other-bg)] text-[var(--qt-other-fg)]">
                    <FileText className="size-4" />
                  </span>
                  <span className="flex flex-col leading-tight">
                    <b className="text-sm">{upload.name}</b>
                    <span className="text-muted-foreground text-xs">
                      {upload.size
                        ? `${Math.max(1, Math.round(upload.size / 1024))} KB · `
                        : ""}
                      {upload.url ? (
                        <>
                          <TapWord /> to download
                        </>
                      ) : (
                        "file unavailable"
                      )}
                    </span>
                  </span>
                  {upload.url && <Download className="ml-2 size-4" />}
                </a>
              ) : contact && Object.keys(contact).length > 0 ? (
                <dl className="grid gap-x-6 gap-y-1.5 sm:grid-cols-2">
                  {CONTACT_FIELDS.filter((f) => contact[f]).map((field) => (
                    <div key={field} className="flex min-w-0 flex-col">
                      <dt className="text-muted-foreground text-xs">
                        {CONTACT_FIELD_LABELS[field]}
                      </dt>
                      <dd className="truncate text-[17px] font-semibold">
                        {field === "email" ? (
                          <a
                            href={`mailto:${contact[field]}`}
                            className="hover:underline"
                          >
                            {contact[field]}
                          </a>
                        ) : field === "phone" ? (
                          <a href={`tel:${contact[field]}`} className="hover:underline">
                            {contact[field]}
                          </a>
                        ) : (
                          contact[field]
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
              ) : answer.formatted ? (
                // pre-wrap: long-text answers keep their line breaks.
                <p
                  dir="auto"
                  className="text-[17px] leading-[1.45] font-semibold break-words whitespace-pre-wrap"
                >
                  {answer.formatted}
                </p>
              ) : (
                <p className="text-subtle-foreground text-[17px] leading-[1.45] font-semibold italic">
                  {completed &&
                  detail.quiz &&
                  (detail.quiz.timedOut ||
                    detail.quiz.timedOutQuestions.includes(answer.questionId))
                    ? NO_ANSWER_TIMED_OUT
                    : completed
                      ? "Skipped"
                      : "Not answered yet"}
                </p>
              )}
              {revisionsByQuestion.get(answer.questionId) && (
                <details className="border-border mt-1 border-t pt-2 text-[13px]">
                  <summary className="text-muted-foreground cursor-pointer">
                    Corrected{" "}
                    {revisionsByQuestion.get(answer.questionId)!.length === 1
                      ? "once"
                      : `${revisionsByQuestion.get(answer.questionId)!.length} times`}{" "}
                    · history
                  </summary>
                  <ol className="mt-1.5 flex flex-col gap-1.5">
                    <li>
                      <span className="text-muted-foreground">
                        Respondent&apos;s answer:{" "}
                      </span>
                      {formatAnswerValue(
                        answer.question,
                        revisionsByQuestion.get(answer.questionId)![0].previousValue,
                      ) || <i>none</i>}
                    </li>
                    {revisionsByQuestion.get(answer.questionId)!.map((r) => (
                      <li key={r.id}>
                        <span className="text-muted-foreground">
                          <LocalTime iso={r.editedAt} /> · {r.editedBy ?? "A teammate"}
                          :{" "}
                        </span>
                        {formatAnswerValue(answer.question, r.newValue) || <i>cleared</i>}
                        <span className="text-muted-foreground"> · “{r.reason}”</span>
                      </li>
                    ))}
                  </ol>
                </details>
              )}
              {followUps.get(answer.questionId) && (
                <div className="border-border mt-1 border-t pt-2.5">
                  <p className="text-muted-foreground text-[13px]">
                    Follow-up (written by AI): {followUps.get(answer.questionId)!.prompt}
                  </p>
                  <p
                    dir="auto"
                    className="mt-1 text-[15px] leading-[1.45] font-semibold break-words whitespace-pre-wrap"
                  >
                    {followUps.get(answer.questionId)!.answer || (
                      <span className="text-subtle-foreground italic">Skipped</span>
                    )}
                  </p>
                </div>
              )}
            </section>
          );
        })}
      </div>

      {certificate && certificateBase && (
        <ConsentCertificateCard
          id={certificate.id}
          rows={certificateRows(certificate.body as unknown as CertificateBody, {
            formTitle: form.title,
            version: detail.versionNumber,
            ...(await getViewer()),
          })}
          contentHash={certificate.content_hash}
          downloadBase={`/api/forms/${formId}/responses/${responseId}/consent-certificate`}
          verifyUrl={`${certificateBase}/consent/verify?id=${certificate.id}`}
        />
      )}

      <ResponseEditsCard
        formId={formId}
        responseId={responseId}
        link={editLink}
        expiresAt={record?.edit_expires_at ?? null}
        editsLeft={editsLeft}
        maxEdits={maxEdits ?? null}
        canManage={mayCorrect}
        versions={versionEntries}
      />

      <div className="grid items-start gap-3.5 md:grid-cols-2">
        <ResponseComments
          formId={formId}
          responseId={responseId}
          comments={comments}
          canComment={!viewOnly && !workflowLock}
          // The plan message is shown once, by the status controls above
          // (QA FC17-R02); here, just where comments stand.
          lockedReason={
            viewOnly
              ? null
              : workflowLock
                ? "Comments come with status and assignees."
                : null
          }
        />
        <ResponseTimeline
          formId={formId}
          responseId={responseId}
          entries={withRespondentEdits(
            timeline,
            versionEntries.map((v) => ({
              version: v.version,
              at: v.at,
              byRespondent: v.by === "Respondent",
              changed: v.changes.map((c) => c.label),
            })),
          )}
          canReplay={canReplay}
        />
      </div>

      {(utm.length > 0 || detail.metaConsent !== null) && (
        <dl className="text-muted-foreground grid gap-1 text-xs sm:grid-cols-2">
          {utm.map(([label, value]) => (
            <div key={label} className="truncate">
              <dt className="inline">{label}: </dt>
              <dd className="inline">{value}</dd>
            </div>
          ))}
          {detail.metaConsent !== null && (
            <div className="truncate" data-testid="meta-consent">
              <dt className="inline">Meta consent: </dt>
              <dd className="inline">
                {detail.metaConsent ? "Agreed" : "Not agreed"}
                {detail.metaConsentAt && (
                  <>
                    {" "}
                    · <LocalTime iso={detail.metaConsentAt} />
                  </>
                )}
              </dd>
            </div>
          )}
        </dl>
      )}
    </div>
  );
}

/** "Explorer 5, Foodie 2": by outcome name, not key (HF-117). */
function outcomePointsText(
  points: Record<string, number>,
  names: Record<string, string>,
): string {
  return Object.entries(points)
    .sort(([, a], [, b]) => b - a)
    .map(([key, n]) => `${names[key] ?? key} ${n}`)
    .join(", ");
}
