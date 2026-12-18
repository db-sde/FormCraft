import type { AnswerMap } from "@/domains/logic";
import { outgoingAnswer } from "@/domains/choice-lists/model";
import type { EnrichmentPayload } from "@/domains/enrichment/settings";
import { isEncryptedMarker } from "@/domains/encryption/marker";

/** What an endpoint can be sent (F-53). Without its own list an endpoint
 * gets completed responses only. */
export const WEBHOOK_EVENTS = [
  "response.completed",
  "response.partial_saved",
  "response.abandoned",
  "response.resumed",
  // P1 spec 11: Trash.
  "form.deleted",
  "form.restored",
  "response.deleted",
  "response.restored",
  // P2 spec 12: an option with a limit has no places left.
  "option.full",
  // P2 spec 6: a respondent changed their answers from their edit link.
  "response.updated",
  // P3 spec 26: an approver approved, rejected or asked for changes.
  "approval.decided",
  // P3 spec 28: a signing request changed (sent, signed, declined,
  // completed, cancelled, expired, paused).
  "signature.updated",
  // P3 spec 59: the company details arrived after response.completed left.
  "response.enriched",
] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

export type WebhookPayload = {
  eventId: string;
  eventType: WebhookEvent;
  formId: string;
  responseId: string;
  /** When it was submitted; null for an event about an unfinished one. */
  submittedAt: string | null;
  /** Unfinished-response events: when it happened, the response's state
   * and the last question reached. */
  occurredAt?: string;
  status?: "in_progress" | "partial" | "completed";
  lastQuestionId?: string | null;
  endingId: string | null;
  answers: AnswerMap;
  /** Computed results (scores, totals, segments), by variable name. */
  variables: Record<string, unknown>;
  /** The URL / hidden-field values the response started with. */
  hidden: Record<string, string>;
  /** Kept calculations (Formflow features), by name: `{ total: 24780 }`.
   * Absent on events about unfinished responses. */
  calculations?: Record<string, number>;
  /** Each choice answer's labels as the respondent saw them, by question
   * id (P1 spec 14): `{ "q7": ["New listings in Baner"] }`, next to the
   * choice ids in `answers`. */
  shownLabels?: Record<string, string[]>;
  /** response.updated (P2 spec 6): the response's version now (2 after
   * the first edit), when it was edited, and the questions whose answers
   * changed. `answers` is the full new set. */
  version?: number;
  editedAt?: string;
  changed?: string[];
  /** approval.decided (P3 spec 26): one approver's decision, and where
   * the response's approval stands after it. */
  approval?: ApprovalPayload;
  /** signature.updated (P3 spec 28): the signing request as it now is. */
  signature?: SignaturePayload;
  /** The response's consent certificate (P2 spec 5), when it has one. */
  consentCertificateId?: string;
  /** A test response (P3 spec 55); absent on real ones. */
  test?: true;
  /** Brought back by a recovery email (P3 spec 62); absent otherwise. */
  recovered?: true;
  /** A timed quiz (P3 spec 49); absent on untimed responses. */
  quiz?: QuizPayload;
  /** An outcome quiz (P3 spec 56): `{key, label, points: {explorer: 11,
   * foodie: 7}, tie}`. A null key: no clear outcome. */
  outcome?: OutcomePayload;
  /** Lead enrichment (P3 spec 59): the company found from the work
   * email's domain. On response.completed when it finished first, and
   * on response.enriched when it finished after. */
  enrichment?: EnrichmentPayload;
  /** Reward games (P3 spec 58): the play's prize and code; absent when
   * the response didn't play. */
  reward?: RewardPayload;
  /** Points and badges (P3 spec 58); absent when the form has none. */
  game?: { points: number | null; badges: string[] };
  /** AI chat-agent forms (P3 spec 51): on every response of a form set
   * to chat style (or with any chat): `chat` or `classic`, the chat's AI
   * credits (0 for classic) and whether it finished in the classic form.
   * Absent on forms that never used the chat. */
  form_style?: "chat" | "classic";
  chat_credits?: number;
  chat_switched_to_classic?: boolean;
  /** Encrypted forms (P3 spec 38): `{ v, kid, epk, iv, ct }`, for owners
   * who decrypt it themselves. Each encrypted answer is
   * `{ "encrypted": true }` in `answers`. */
  encrypted_payload?: unknown;
};

export type SignaturePayload = {
  requestId: string;
  title: string;
  /** preparing, sent, in_progress, sealing, completed, declined, expired,
   * voided, paused, failed. */
  status: string;
  sealedSha256: string | null;
  completedAt: string | null;
  signers: { position: number; name: string; status: string; signedAt: string | null }[];
};

export type ApprovalPayload = {
  decisionId: string;
  step: number;
  stepName: string;
  round: number;
  status: "approved" | "rejected" | "changes_requested";
  /** The response's approval after this decision: in_review, approved,
   * rejected, changes_requested. */
  responseStatus: string;
  approver: string;
  comment: string | null;
  decidedAt: string;
};

export type RewardPayload = { prize: string; code: string | null; play_id: string };

export type OutcomePayload = {
  key: string | null;
  label: string;
  points: Record<string, number>;
  tie: boolean;
};

export type QuizPayload = {
  time_taken_seconds: number | null;
  timed_out: boolean;
  /** Question ids whose own time ran out. */
  timed_out_questions: string[];
  /** "2x (link for Farah Qureshi)", or null without extra time. */
  extra_time: string | null;
};

/** Deterministic key ordering so the same logical event always
 * serializes identically — not load-bearing for signature
 * verification (the signature covers whatever string is actually
 * sent), but keeps deliveries reproducible/diffable for debugging. */
export function buildWebhookPayload(input: {
  eventId: string;
  formId: string;
  responseId: string;
  submittedAt: string;
  endingId: string | null;
  answers: AnswerMap;
  variables?: Record<string, unknown>;
  hidden?: Record<string, string>;
  calculations?: Record<string, number>;
  shownLabels?: Record<string, string[]>;
  consentCertificateId?: string | null;
  test?: boolean;
  recovered?: boolean;
  quiz?: QuizPayload | null;
  outcome?: OutcomePayload | null;
  reward?: RewardPayload | null;
  game?: { points: number | null; badges: string[] } | null;
  chat?: {
    form_style: "chat" | "classic";
    chat_credits: number;
    chat_switched_to_classic: boolean;
  } | null;
  /** Encrypted forms (P3 spec 38): the ciphertext envelope. */
  encryptedPayload?: unknown;
}): WebhookPayload {
  return {
    eventId: input.eventId,
    eventType: "response.completed",
    formId: input.formId,
    responseId: input.responseId,
    submittedAt: input.submittedAt,
    endingId: input.endingId,
    // Dependent dropdowns (P3 spec 57): `{value, label}` (+ not_listed).
    answers: Object.fromEntries(
      Object.entries(input.answers).map(([id, v]) => [
        id,
        // Encrypted forms (P3 spec 38): never the answer, only that it is.
        isEncryptedMarker(v) ? { encrypted: true } : outgoingAnswer(v),
      ]),
    ) as AnswerMap,
    variables: input.variables ?? {},
    hidden: input.hidden ?? {},
    calculations: input.calculations ?? {},
    shownLabels: input.shownLabels ?? {},
    ...(input.consentCertificateId
      ? { consentCertificateId: input.consentCertificateId }
      : {}),
    ...(input.test ? { test: true as const } : {}),
    ...(input.recovered ? { recovered: true as const } : {}),
    ...(input.quiz ? { quiz: input.quiz } : {}),
    ...(input.outcome ? { outcome: input.outcome } : {}),
    ...(input.reward ? { reward: input.reward } : {}),
    ...(input.game ? { game: input.game } : {}),
    ...(input.chat
      ? {
          form_style: input.chat.form_style,
          chat_credits: input.chat.chat_credits,
          chat_switched_to_classic: input.chat.chat_switched_to_classic,
        }
      : {}),
    ...(input.encryptedPayload ? { encrypted_payload: input.encryptedPayload } : {}),
  };
}

/** The exact string that gets sent and signed — one function, so the
 * two can never drift apart. */
export function serializeWebhookPayload(payload: WebhookPayload): string {
  return JSON.stringify(payload);
}
