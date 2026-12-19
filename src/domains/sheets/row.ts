import type { SupabaseClient } from "@supabase/supabase-js";
import {
  QUIZ_RESPONSE_COLUMNS,
  OUTCOME_RESPONSE_COLUMNS,
  outcomeOutput,
  outcomePointColumns,
  type OutcomeRow,
  quizFields,
  quizOutput,
  type QuizResponseRow,
} from "@/domains/quiz/outputs";
import type { Database } from "@/lib/supabase/database.types";
import { parseFormSchema } from "@/domains/forms/schema";
import type { AnswerMap } from "@/domains/logic";
import { answerCells, questionColumnLabels } from "@/domains/responses/format";
import { NON_ANSWERABLE_TYPES } from "@/domains/forms/schema/question-types";
import { shownSchema } from "@/domains/responses/results";
import { hasPipes } from "@/domains/logic/pipes";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import {
  readCompany,
  readSettings as readEnrichmentSettings,
} from "@/domains/enrichment/settings";
import { gameFields, gameOutput } from "@/domains/gamification/output";
import { consentCertificateUrl } from "@/domains/leads/certificate-url";

type Client = SupabaseClient<Database>;

export type SheetRow = { header: string[]; values: string[] };

/**
 * Builds the header + one data row for a just-completed response, the
 * same column set CSV export uses (the *latest* form_version's
 * questions, excluding welcome_screen/statement — see
 * "CSV export column set comes from the latest form_version" in
 * DECISIONS.md) so a form's Sheet and its CSV export never disagree
 * about columns. `answers` is the raw submitted map already in hand
 * at the call site (the /complete route), so this never re-queries
 * the `answers` table for data it was already given.
 */
export async function buildResponseRowForSheet(
  supabase: Client,
  formId: string,
  responseId: string,
  answers: AnswerMap,
  endingId: string | null,
): Promise<SheetRow> {
  const { data: latestVersion, error: latestVersionError } = await supabase
    .from("form_versions")
    .select("schema")
    .eq("form_id", formId)
    .order("version_number", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (latestVersionError) throw latestVersionError;

  const schema = latestVersion ? parseFormSchema(latestVersion.schema) : null;
  const referenceQuestions = (schema?.questions ?? []).filter(
    (q) => !NON_ANSWERABLE_TYPES.has(q.type),
  );

  const { data: response } = await supabase
    .from("responses")
    .select(
      `completed_at, form_version_id, hidden_fields, random_seed, ${QUIZ_RESPONSE_COLUMNS}, ${OUTCOME_RESPONSE_COLUMNS}`,
    )
    .eq("id", responseId)
    .maybeSingle();
  // Choices as the respondent saw them (P1 spec 14), from the version
  // they answered: the columns still come from the latest one.
  let shown: FormSchemaV1 | null = null;
  if (response?.form_version_id) {
    const { data: own } = await supabase
      .from("form_versions")
      .select("schema")
      .eq("id", response.form_version_id)
      .maybeSingle();
    if (own) {
      const ownSchema = parseFormSchema(own.schema);
      if (ownSchema.questions.some(hasPipes))
        shown = shownSchema(ownSchema, {
          answers,
          hidden: response.hidden_fields,
          completedAt: response.completed_at,
          seed: response.random_seed,
        });
    }
  }

  const endingTitle = schema?.endings.find((e) => e.id === endingId)?.title ?? "";

  // File answers store an upload id; show the respondent's file name.
  const uploadNames = new Map<string, string>();
  if (referenceQuestions.some((q) => q.type === "file_upload")) {
    const { data: uploads } = await supabase
      .from("uploads")
      .select("id, original_filename")
      .eq("response_id", responseId);
    for (const upload of uploads ?? []) {
      uploadNames.set(upload.id, upload.original_filename);
    }
  }

  // A timed quiz (P3 spec 49): the same fields as the CSV, at the end.
  const timed = !!schema?.meta.quizTimer;
  const quiz = response ? quizOutput(response as QuizResponseRow) : null;
  const quizCells = quiz ? quizFields(quiz) : null;
  // An outcome quiz (P3 spec 56): Outcome, Outcome key and each
  // outcome's points, after the ending.
  const outcomes = !!schema?.outcomes?.on && schema.outcomes.list.length > 0;
  const outcome = response ? outcomeOutput(response as OutcomeRow, schema) : null;
  const pointColumns = outcomes ? outcomePointColumns(schema) : [];
  // Lead enrichment (P3 spec 59): four company columns at the end, on
  // forms that enrich.
  const { data: formRow } = await supabase
    .from("forms")
    .select("enrichment, keep_consent_certificates")
    .eq("id", formId)
    .maybeSingle();
  const enriches = readEnrichmentSettings(formRow?.enrichment).on;
  // Consent certificates (bug list HF-44): their link, on forms that keep
  // them, the same column as the CSV.
  const certifies = !!formRow?.keep_consent_certificates;
  const { data: certificate } = certifies
    ? await supabase
        .from("consent_certificates")
        .select("id")
        .eq("response_id", responseId)
        .maybeSingle()
    : { data: null };
  const { data: enrichment } = enriches
    ? await supabase
        .from("response_enrichments")
        .select("status, data")
        .eq("response_id", responseId)
        .maybeSingle()
    : { data: null };
  const company = enrichment?.status === "enriched" ? readCompany(enrichment.data) : null;
  // Points, badges and the reward game (P3 spec 58): the same four
  // fields as the CSV, last, on any form with Rewards set up (so the
  // columns don't come and go as a game starts and stops).
  const { data: rewardGame } = await supabase
    .from("reward_games")
    .select("id")
    .eq("form_id", formId)
    .maybeSingle();
  const gameCells = rewardGame
    ? gameFields(await gameOutput(supabase, formId, responseId))
    : null;
  return {
    header: [
      // The time in UTC, as Sheets reads a date (QA FC15-53).
      "Submitted at (UTC)",
      "Ending shown",
      ...(outcomes
        ? [
            "Outcome",
            "Outcome key",
            ...pointColumns.map(([, label]) => `Points: ${label}`),
          ]
        : []),
      ...referenceQuestions.flatMap(questionColumnLabels),
      ...(timed
        ? ["time_taken_seconds", "timed_out", "timed_out_questions", "extra_time"]
        : []),
      ...(enriches ? SHEET_COMPANY_COLUMNS : []),
      ...(gameCells ? Object.keys(gameCells) : []),
      ...(certifies ? ["Consent certificate"] : []),
    ],
    values: [
      sheetDateTime(response?.completed_at ?? new Date().toISOString()),
      endingTitle,
      ...(outcomes
        ? [
            outcome?.label ?? "",
            outcome?.key ?? "",
            ...pointColumns.map(([key]) =>
              outcome?.points[key] !== undefined ? String(outcome.points[key]) : "",
            ),
          ]
        : []),
      ...referenceQuestions.flatMap((q) =>
        answerCells(q, shown?.questions.find((x) => x.id === q.id) ?? q, answers[q.id], {
          uploadNames,
        }),
      ),
      ...(timed
        ? [
            quizCells?.time_taken_seconds != null
              ? String(quizCells.time_taken_seconds)
              : "",
            quizCells ? (quizCells.timed_out ? "yes" : "no") : "",
            (quizCells?.timed_out_questions ?? [])
              .map((id) => {
                const q = schema?.questions.find((x) => x.id === id);
                return q ? (questionColumnLabels(q)[0] ?? id) : id;
              })
              .join("; "),
            quizCells?.extra_time ?? "",
          ]
        : []),
      ...(enriches
        ? [
            company?.name ?? "",
            company?.size ?? "",
            company?.industry ?? "",
            company?.location ?? "",
          ]
        : []),
      ...(gameCells
        ? Object.values(gameCells).map((v) => (v === null ? "" : String(v)))
        : []),
      ...(certifies
        ? [
            certificate
              ? consentCertificateUrl(
                  process.env.NEXT_PUBLIC_APP_URL ?? "",
                  formId,
                  responseId,
                )
              : "",
          ]
        : []),
    ],
  };
}

/** The company columns a Sheet gets with lead enrichment on (P3 spec 59). */
export const SHEET_COMPANY_COLUMNS = [
  "Company",
  "Company size",
  "Company industry",
  "Company location",
];

/** "2026-11-28 07:22:28": a UTC time Google Sheets reads as a date and
 * time, unlike the database's ISO form with its offset. */
export function sheetDateTime(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toISOString().slice(0, 19).replace("T", " ");
}
