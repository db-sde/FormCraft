import { z } from "zod";
import { CONSENT_MODES } from "./consent";
import { DEFAULT_MATCH_FIELDS, MATCH_FIELDS, type MatchFields } from "./matching";

/**
 * Meta Conversions API settings (Formflow features, stage 3), shared by
 * the server and the Integrations page. The token itself never appears
 * here: only its masked hint.
 */

export const META_EVENTS = [
  "Lead",
  "Purchase",
  "ViewContent",
  "CompleteRegistration",
] as const;
export type MetaEvent = (typeof META_EVENTS)[number];
export type MetaEvents = Record<MetaEvent, boolean>;
/** What the server sends: ViewContent is the browser pixel's only. */
export type ServerEvent = "Lead" | "Purchase" | "CompleteRegistration";

export const DEFAULT_EVENTS: MetaEvents = {
  Lead: true,
  Purchase: true,
  ViewContent: false,
  CompleteRegistration: false,
};

/** A new form's events: Purchase is on only when the form takes a
 * payment (Formflow spec 04, Owner setup 3; QA NF26-03). */
export function defaultEvents(hasPayment: boolean): MetaEvents {
  return { ...DEFAULT_EVENTS, Purchase: hasPayment };
}

/** Meta refuses events older than this. */
export const META_MAX_EVENT_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export function graphBase(): string {
  return (process.env.META_GRAPH_BASE || "https://graph.facebook.com").replace(
    /\/+$/,
    "",
  );
}

/** Updated when Meta retires a version: in the environment, not here. */
export function graphVersion(): string {
  const v = process.env.META_GRAPH_VERSION?.trim();
  return v && /^v\d+\.\d+$/.test(v) ? v : "v24.0";
}

export function tokenContext(formId: string): string {
  return `meta-capi:${formId}`;
}

/** "EAAG…Zk4": enough to recognise it, never enough to use it. */
export function tokenHint(token: string): string {
  return `${token.slice(0, 4)}…${token.slice(-3)}`;
}

export function defaultConsentText(ownerName: string): string {
  const who = ownerName.trim().slice(0, 120) || "the form's owner";
  return `I agree that ${who} may share my email and phone, hashed, with Meta to measure its ads.`;
}

/** The event sent on submit: CompleteRegistration replaces Lead. */
export function submitEvent(events: MetaEvents): "Lead" | "CompleteRegistration" | null {
  if (events.CompleteRegistration) return "CompleteRegistration";
  return events.Lead ? "Lead" : null;
}

/** The ids the browser pixel and the server share, so Meta counts once. */
export const leadEventId = (responseId: string) => `lead_${responseId}`;
export const purchaseEventId = (responseId: string) => `pay_${responseId}`;

/** Stored jsonb, read defensively: anything odd falls back to defaults. */
export function readEvents(raw: unknown): MetaEvents {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return Object.fromEntries(
    META_EVENTS.map((e) => [e, typeof o[e] === "boolean" ? o[e] : DEFAULT_EVENTS[e]]),
  ) as MetaEvents;
}

export function readMatchFields(raw: unknown): MatchFields {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return Object.fromEntries(
    MATCH_FIELDS.map((f) => [
      f,
      typeof o[f] === "boolean" ? o[f] : DEFAULT_MATCH_FIELDS[f],
    ]),
  ) as MatchFields;
}

/** The owner's changes from the Setup and Privacy tabs. */
export const MetaSettingsInput = z.object({
  enabled: z.boolean(),
  events: z.object({
    Lead: z.boolean(),
    Purchase: z.boolean(),
    ViewContent: z.boolean(),
    CompleteRegistration: z.boolean(),
  }),
  matchFields: z.object({
    em: z.boolean(),
    ph: z.boolean(),
    fn: z.boolean(),
    ln: z.boolean(),
    ct: z.boolean(),
    zp: z.boolean(),
  }),
  /** Which questions give the email, phone and name (NF26-04). */
  questionMap: z
    .object({
      em: z
        .string()
        .regex(/^[A-Za-z0-9_-]{1,64}$/)
        .optional(),
      ph: z
        .string()
        .regex(/^[A-Za-z0-9_-]{1,64}$/)
        .optional(),
      name: z
        .string()
        .regex(/^[A-Za-z0-9_-]{1,64}$/)
        .optional(),
    })
    .default({}),
  testEventCode: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]{0,40}$/, "Test codes are letters and numbers, like TEST42817."),
  consentMode: z.enum(CONSENT_MODES),
  consentText: z
    .string()
    .trim()
    .min(10, "Write at least a short sentence.")
    .max(500, "Keep it under 500 characters."),
  privacyUrl: z
    .string()
    .trim()
    .max(500)
    .refine((v) => v === "" || /^https:\/\/\S{3,}$/.test(v), "Use a full https:// link."),
  defaultCountryCode: z
    .string()
    .trim()
    .regex(/^[0-9]{1,3}$/, "Digits only, like 91."),
});
export type MetaSettingsInput = z.infer<typeof MetaSettingsInput>;

/** An access token as pasted: Meta's are long and have no spaces. */
export const MetaTokenInput = z
  .string()
  .trim()
  .min(20, "That doesn't look like a Conversions API access token.")
  .max(1000)
  .regex(/^[A-Za-z0-9_\-.|]+$/, "That doesn't look like a Conversions API access token.");

/** What the browser sends with the final submit. */
export const MetaSubmitSignals = z.object({
  consent: z.boolean().optional(),
  fbp: z
    .string()
    .max(200)
    .regex(/^fb\.\d\.\d+\.\d+$/)
    .optional()
    .catch(undefined),
  fbc: z
    .string()
    .max(600)
    .regex(/^fb\.\d\.\d+\.[\w-]+$/)
    .optional()
    .catch(undefined),
  pixelFired: z.boolean().optional(),
  url: z.string().max(2000).optional(),
});
export type MetaSubmitSignals = z.infer<typeof MetaSubmitSignals>;
