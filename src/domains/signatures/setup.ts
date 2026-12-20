import { z } from "zod";

/**
 * E-signature workflows (P3 spec 28): a form's signing setup (what gets
 * signed, who signs in what order, where their fields go, and the
 * request's settings). Pure: no database, so the builder, the server and
 * the tests share one set of rules.
 */

/**
 * The question a respondent signer's name comes from by default (bug
 * list HF-105): a contact question, else the first question titled like
 * a name, else the first short text. Never a welcome or statement
 * screen, which have no answer.
 */
export function defaultNameQuestion(
  questions: { id: string; label: string; type: string }[],
): string {
  const answerable = questions.filter(
    (q) => !["welcome_screen", "statement", "page_break"].includes(q.type),
  );
  const named = (q: { label: string }) => /\bname\b/i.test(q.label);
  return (
    answerable.find((q) => q.type === "contact_info")?.id ??
    answerable.find((q) => q.type === "short_text" && named(q))?.id ??
    answerable.find((q) => q.type === "short_text")?.id ??
    ""
  );
}

export const SOURCE_KINDS = [
  "generated_document",
  "pdf_template",
  "upload",
  "response_pdf",
] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

export const SOURCE_LABEL: Record<SourceKind, string> = {
  generated_document: "A document from a template",
  pdf_template: "A fillable PDF filled from the response",
  upload: "A fixed PDF you upload",
  response_pdf: "The response as a PDF",
};

export const START_WHEN = ["every_response", "automation", "manual"] as const;
export type StartWhen = (typeof START_WHEN)[number];
export const START_LABEL: Record<StartWhen, string> = {
  every_response: "Every new response",
  automation: "When an automation asks",
  manual: "Only by hand, from the response",
};

export const FIELD_KINDS = [
  "signature",
  "initials",
  "date_signed",
  "full_name",
  "text",
  "checkbox",
] as const;
export type FieldKind = (typeof FIELD_KINDS)[number];
export const FIELD_LABEL: Record<FieldKind, string> = {
  signature: "Signature",
  initials: "Initials",
  date_signed: "Date signed",
  full_name: "Full name",
  text: "Text box",
  checkbox: "Checkbox",
};
/** A new field's size in PDF points. */
export const FIELD_SIZE: Record<FieldKind, [number, number]> = {
  signature: [170, 50],
  initials: [70, 40],
  date_signed: [110, 22],
  full_name: [160, 22],
  text: [160, 22],
  checkbox: [16, 16],
};
/** What the signer fills in themselves (the rest fill on their own). */
export const SIGNER_FILLS: FieldKind[] = ["signature", "initials", "text", "checkbox"];

/** Colours for signers 1–10 (setup, request page, signing page). */
export const SIGNER_COLORS = [
  "#e8603c",
  "#2f6fde",
  "#1f9d6b",
  "#9b51e0",
  "#d4a017",
  "#d6336c",
  "#0f8b8d",
  "#6c757d",
  "#8d5524",
  "#3a3f99",
];

export const MAX_SIGNERS = 10;
export const MAX_FIELDS = 200;
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;
export const MAX_PAGES = 50;
/** Signed copies under this go as attachments; larger ones as a link. */
export const ATTACH_LIMIT = 10 * 1024 * 1024;
export const LINK_DAYS = 30;
export const CODE_MINUTES = 10;
export const CODE_TRIES = 5;
export const MIN_DECLINE = 5;

export const LEGAL_NOTE =
  "Haikuform signatures are simple electronic signatures. In India, some documents need Aadhaar eSign or a digital signature certificate under the IT Act, 2000, and some, such as wills and property sale deeds, can't be signed electronically. Check before you use it.";

export const CONSENT_TEXT =
  "I agree to sign this document electronically, and that my electronic signature is as valid as my handwritten one.";

const email = z.string().trim().toLowerCase().email().max(254);

/** Where a signer's name or email comes from. */
const From = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("answer"), questionId: z.string().min(1).max(100) }),
  z.object({ kind: z.literal("fixed"), value: z.string().trim().max(254) }),
]);
export type From = z.infer<typeof From>;

export const SignerInput = z.object({
  /** 1–10: whose fields, and the colour. */
  slot: z.number().int().min(1).max(MAX_SIGNERS),
  /** Signers with the same number sign at the same time. */
  position: z.number().int().min(1).max(MAX_SIGNERS),
  /** The respondent (name and email from their answers). */
  respondent: z.boolean().default(false),
  name: From,
  email: From,
  /** "Admissions head". */
  label: z.string().trim().max(80).default(""),
});
export type SignerInput = z.infer<typeof SignerInput>;

/** [x, y, width, height] in PDF points, from the page's bottom left. */
const Rect = z.tuple([
  z.number().min(-5000).max(5000),
  z.number().min(-5000).max(5000),
  z.number().min(4).max(2000),
  z.number().min(4).max(2000),
]);

export const FieldInput = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,40}$/),
  slot: z.number().int().min(1).max(MAX_SIGNERS),
  kind: z.enum(FIELD_KINDS),
  /** 1-based; a page past the document's end moves to its last page. */
  page: z.number().int().min(1).max(MAX_PAGES),
  rect: Rect,
  required: z.boolean().default(true),
  /** A text box's label ("Bank account for refunds"). */
  label: z.string().trim().max(80).optional(),
});
export type FieldInput = z.infer<typeof FieldInput>;

export const SigningSetup = z.object({
  enabled: z.boolean().default(false),
  source: z
    .object({
      kind: z.enum(SOURCE_KINDS),
      /** The document template, fillable PDF or uploaded file. */
      ref: z.string().max(200).nullable().default(null),
      /** The uploaded file's name, for the setup page. */
      name: z.string().max(200).nullable().default(null),
    })
    .default({ kind: "response_pdf", ref: null, name: null }),
  /** The request's title, like the document's: "Offer letter". */
  title: z.string().trim().max(120).default(""),
  startWhen: z.enum(START_WHEN).default("every_response"),
  signers: z.array(SignerInput).max(MAX_SIGNERS),
  fields: z.array(FieldInput).max(MAX_FIELDS),
  respondentOnEnding: z.boolean().default(true),
  requireCode: z.boolean().default(false),
  signatureTypes: z.enum(["both", "typed", "drawn"]).default("both"),
  expiryDays: z.number().int().min(1).max(90).default(30),
  reminderDays: z.number().int().min(1).max(7).default(3),
  reminderMax: z.number().int().min(0).max(5).default(3),
  sendCopies: z.boolean().default(true),
  drive: z.boolean().default(false),
});
export type SigningSetup = z.infer<typeof SigningSetup>;

export const DEFAULT_SETUP: SigningSetup = SigningSetup.parse({
  signers: [
    {
      slot: 1,
      position: 1,
      respondent: true,
      name: { kind: "fixed", value: "" },
      email: { kind: "fixed", value: "" },
    },
  ],
  fields: [],
});

/** The stored setup, or the default when there is none (or it's broken). */
export function parseSetup(raw: unknown): SigningSetup {
  const parsed = SigningSetup.safeParse(raw);
  return parsed.success ? parsed.data : DEFAULT_SETUP;
}

/** The settings a request keeps from the setup when it starts. */
export type RequestSettings = Pick<
  SigningSetup,
  | "requireCode"
  | "signatureTypes"
  | "reminderDays"
  | "reminderMax"
  | "sendCopies"
  | "drive"
  | "expiryDays"
>;
export function requestSettings(setup: SigningSetup): RequestSettings {
  return {
    requireCode: setup.requireCode,
    signatureTypes: setup.signatureTypes,
    reminderDays: setup.reminderDays,
    reminderMax: setup.reminderMax,
    sendCopies: setup.sendCopies,
    drive: setup.drive,
    expiryDays: setup.expiryDays,
  };
}
export function parseRequestSettings(raw: unknown): RequestSettings {
  const base = requestSettings(DEFAULT_SETUP);
  if (!raw || typeof raw !== "object") return base;
  const parsed = SigningSetup.pick({
    requireCode: true,
    signatureTypes: true,
    reminderDays: true,
    reminderMax: true,
    sendCopies: true,
    drive: true,
    expiryDays: true,
  }).safeParse({ ...base, ...(raw as object) });
  return parsed.success ? parsed.data : base;
}

/** "Pro allows 5 signers. Business allows 10." */
export function signerLimitProblem(
  setup: SigningSetup,
  limit: number | null,
): string | null {
  if (limit === null || setup.signers.length <= limit) return null;
  return limit >= MAX_SIGNERS
    ? `Up to ${MAX_SIGNERS} signers.`
    : `Pro allows ${limit} signers. Business allows ${MAX_SIGNERS}.`;
}

/**
 * What's wrong with a setup, in the setup page's words. `tagSlots` are
 * signers a template places with {{sign.signerN}} tags (they need no
 * dragged signature field).
 */
export function setupProblems(
  setup: SigningSetup,
  ctx: {
    questionIds: Set<string>;
    emailQuestionIds: Set<string>;
    tagSlots?: Set<number>;
  },
): string[] {
  const problems: string[] = [];
  if (setup.signers.length === 0) problems.push("Add at least one signer.");
  const slots = new Set<number>();
  setup.signers.forEach((s, i) => {
    const who = `Signer ${i + 1}`;
    if (slots.has(s.slot)) problems.push(`${who} is listed twice.`);
    slots.add(s.slot);
    if (s.respondent) {
      if (s.email.kind !== "answer") {
        problems.push(`${who} is the respondent: pick the question with their email.`);
      }
    }
    for (const [what, from] of [
      ["name", s.name],
      ["email", s.email],
    ] as const) {
      if (from.kind === "answer" && !ctx.questionIds.has(from.questionId)) {
        problems.push(`${who}'s ${what} uses a question that's no longer on the form.`);
      }
      if (from.kind === "fixed" && !from.value.trim()) {
        problems.push(`Give ${who} a ${what}.`);
      }
    }
    if (s.email.kind === "fixed" && s.email.value.trim()) {
      if (!email.safeParse(s.email.value).success) {
        problems.push(`${who}'s email isn't an email address.`);
      }
    }
    if (s.email.kind === "answer" && ctx.questionIds.has(s.email.questionId)) {
      if (!ctx.emailQuestionIds.has(s.email.questionId)) {
        problems.push(`${who}'s email must come from an email question.`);
      }
    }
    const hasSignature =
      setup.fields.some((f) => f.slot === s.slot && f.kind === "signature") ||
      Boolean(ctx.tagSlots?.has(s.slot));
    if (!hasSignature) problems.push(`${who} needs at least one Signature field.`);
  });
  for (const f of setup.fields) {
    if (!slots.has(f.slot)) {
      problems.push("A field belongs to a signer who was removed. Move or delete it.");
      break;
    }
  }
  if (setup.source.kind !== "response_pdf" && !setup.source.ref) {
    problems.push(
      setup.source.kind === "upload"
        ? "Upload the PDF to sign."
        : "Pick the document to sign.",
    );
  }
  if (setup.respondentOnEnding && !setup.signers.some((s) => s.respondent)) {
    // Quietly fine: the switch only applies when signer 1 is the respondent.
  }
  return [...new Set(problems)];
}

/** Signers sorted by their order, then slot. */
export function ordered<T extends { position: number; slot: number }>(list: T[]): T[] {
  return [...list].sort((a, b) => a.position - b.position || a.slot - b.slot);
}

/** Whether the first signer is the respondent signing on the ending page. */
export function respondentSignsOnEnding(setup: SigningSetup): boolean {
  const first = ordered(setup.signers)[0];
  return Boolean(setup.respondentOnEnding && first?.respondent);
}

/** "You've used 50 of 50 signing requests this month." */
export function quotaMessage(limit: number): string {
  return `You've used ${limit} of ${limit} signing requests this month.`;
}

/** The signer's fields that they fill in themselves. */
export function fieldsToFill<T extends { kind: FieldKind }>(fields: T[]): T[] {
  return fields.filter((f) => SIGNER_FILLS.includes(f.kind));
}

/**
 * Checks a signer's submitted values against their fields: every
 * required one filled, nothing for anyone else's fields. Returns the
 * clean values or the first problem.
 */
export function checkValues(
  fields: { id: string; kind: FieldKind; required: boolean }[],
  values: Record<string, unknown>,
  hasSignature: boolean,
  hasInitials: boolean,
):
  | { ok: true; values: Record<string, string | boolean> }
  | { ok: false; message: string } {
  const clean: Record<string, string | boolean> = {};
  for (const f of fields) {
    const v = values[f.id];
    if (f.kind === "signature") {
      if (!hasSignature) return { ok: false, message: "Add your signature." };
      continue;
    }
    if (f.kind === "initials") {
      if (!hasInitials) return { ok: false, message: "Add your initials." };
      continue;
    }
    if (f.kind === "text") {
      const text = typeof v === "string" ? v.trim().slice(0, 200) : "";
      if (f.required && !text) return { ok: false, message: "Fill in every text box." };
      clean[f.id] = text;
      continue;
    }
    if (f.kind === "checkbox") {
      const ticked = v === true;
      if (f.required && !ticked)
        return { ok: false, message: "Tick every required box." };
      clean[f.id] = ticked;
    }
  }
  return { ok: true, values: clean };
}

/** A page past the end of the document moves to its last page. */
export function clampPage(page: number, pages: number): number {
  return Math.max(1, Math.min(page, pages));
}

export const STATUS_LABEL: Record<string, string> = {
  preparing: "Preparing",
  sent: "Sent",
  in_progress: "In progress",
  sealing: "Sealing",
  completed: "Completed",
  declined: "Declined",
  expired: "Expired",
  voided: "Cancelled",
  paused: "Paused",
  failed: "Failed",
};

/** Statuses a request can still change from. */
export const LIVE_STATUSES = [
  "preparing",
  "sent",
  "in_progress",
  "paused",
  "failed",
] as const;
