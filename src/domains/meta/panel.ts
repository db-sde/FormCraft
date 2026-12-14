import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import {
  defaultConsentText,
  readEvents,
  readMatchFields,
  type MetaEvents,
} from "./config";
import type { ConsentMode } from "./consent";
import {
  matchCandidates,
  readQuestionMap,
  type MapRole,
  type MatchFields,
  type QuestionMap,
} from "./matching";
import { parseFormSchema } from "@/domains/forms/schema";
import { readPaymentConfig } from "@/domains/payments/config";

/**
 * What the Integrations page's Meta card shows (Formflow features, stage
 * 3). Read with the server's client after the page checked the person
 * may manage this form's integrations; never the token, only its hint.
 */

type Client = SupabaseClient<Database>;

export type MetaPanelSettings = {
  enabled: boolean;
  events: MetaEvents;
  matchFields: MatchFields;
  questionMap: QuestionMap;
  testEventCode: string;
  consentMode: ConsentMode;
  consentText: string;
  privacyUrl: string;
  defaultCountryCode: string;
  status: "ok" | "needs_token" | "paused";
  lastError: string | null;
  tokenHint: string | null;
  lastEventAt: string | null;
};

export type MetaLogRow = {
  id: string;
  createdAt: string;
  eventName: string;
  responseId: string | null;
  status: string;
  httpStatus: number | null;
  errorMessage: string | null;
  /** Which details went with it: Email, Phone, Name, City, Click ID… */
  sentWith: string[];
  pixelFired: boolean | null;
  payload: Json;
  metaResponse: Json | null;
};

export type MetaStats = {
  sent: number;
  received: number;
  pixelBlocked: number;
  failed: number;
  /** Received submit events, for "x% of leads". */
  leads: number;
};

export type MetaPanelData = {
  pixelId: string;
  /** Null until the owner first saves anything. */
  settings: MetaPanelSettings | null;
  defaultConsentText: string;
  stats: MetaStats;
  log: MetaLogRow[];
  /** Held while the token is expired. */
  waiting: number;
  /** Other forms in the workspace with settings to copy. */
  copyFrom: { id: string; title: string }[];
  /** Whether the form takes a payment: Purchase starts on only then. */
  hasPayment: boolean;
  /** The questions the email, phone and name can come from. */
  candidates: Record<MapRole, { id: string; label: string }[]>;
};

const SENT_WITH: [string, string][] = [
  ["em", "Email"],
  ["ph", "Phone"],
  ["fn", "Name"],
  ["ct", "City"],
  ["zp", "Postcode"],
  ["fbc", "Click ID"],
];

export function sentWith(payload: unknown): string[] {
  const user = ((payload as { user_data?: unknown } | null)?.user_data ?? {}) as Record<
    string,
    unknown
  >;
  return SENT_WITH.filter(([key]) => user[key] !== undefined).map(([, label]) => label);
}

export function readPanelSettings(
  row: Database["public"]["Tables"]["meta_capi_settings"]["Row"],
): MetaPanelSettings {
  return {
    enabled: row.enabled,
    events: readEvents(row.events),
    matchFields: readMatchFields(row.match_fields),
    questionMap: readQuestionMap(row.question_map),
    testEventCode: row.test_event_code ?? "",
    consentMode: row.consent_mode as ConsentMode,
    consentText: row.consent_text,
    privacyUrl: row.privacy_url ?? "",
    defaultCountryCode: row.default_country_code,
    status: row.status as MetaPanelSettings["status"],
    lastError: row.last_error,
    tokenHint: row.token ? row.token_hint : null,
    lastEventAt: row.last_event_at,
  };
}

/** 7-day totals, from the rows themselves. */
export function metaStats(
  rows: {
    status: string;
    event_name: string;
    response_id: string | null;
    http_status: number | null;
    pixel_fired: boolean | null;
  }[],
): MetaStats {
  const real = rows.filter((r) => r.response_id !== null);
  const received = real.filter((r) => r.status === "sent");
  return {
    // Held rows (waiting for a token) haven't gone anywhere yet, though
    // Meta's refusal of the old token left a status on them (QA NF26-05).
    sent: real.filter(
      (r) =>
        r.status !== "held" &&
        (r.status === "sent" || r.status === "retrying" || r.http_status !== null),
    ).length,
    received: received.length,
    pixelBlocked: received.filter((r) => r.pixel_fired === false).length,
    failed: real.filter((r) => r.status === "failed").length,
    leads: received.filter((r) => r.event_name !== "Purchase").length,
  };
}

export async function loadMetaPanel(
  admin: Client,
  formId: string,
  workspace: { id: string; name: string },
): Promise<MetaPanelData> {
  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString();
  const [
    { data: form },
    { data: settings },
    { data: week },
    { data: log },
    { data: others },
    { data: draft },
  ] = await Promise.all([
    admin
      .from("forms")
      .select("meta_pixel_id, payment_config")
      .eq("id", formId)
      .maybeSingle(),
    admin.from("meta_capi_settings").select("*").eq("form_id", formId).maybeSingle(),
    admin
      .from("meta_capi_deliveries")
      .select("status, event_name, response_id, http_status, pixel_fired")
      .eq("form_id", formId)
      .gte("created_at", weekAgo)
      .limit(10_000),
    admin
      .from("meta_capi_deliveries")
      .select(
        "id, created_at, event_name, response_id, status, http_status, error_message, pixel_fired, payload, meta_response",
      )
      .eq("form_id", formId)
      .order("created_at", { ascending: false })
      .limit(50),
    admin
      .from("meta_capi_settings")
      .select("form_id, forms!inner(title, workspace_id)")
      .eq("forms.workspace_id", workspace.id)
      .neq("form_id", formId)
      .limit(50),
    admin
      .from("form_versions")
      .select("schema")
      .eq("form_id", formId)
      .eq("status", "draft")
      .maybeSingle(),
  ]);
  let schema: ReturnType<typeof parseFormSchema> | null = null;
  try {
    schema = draft ? parseFormSchema(draft.schema) : null;
  } catch {
    schema = null;
  }
  const { count: waiting } = await admin
    .from("meta_capi_deliveries")
    .select("id", { count: "exact", head: true })
    .eq("form_id", formId)
    .eq("status", "held");
  return {
    pixelId: form?.meta_pixel_id ?? "",
    settings: settings ? readPanelSettings(settings) : null,
    defaultConsentText: defaultConsentText(workspace.name),
    stats: metaStats(week ?? []),
    log: (log ?? []).map((r) => ({
      id: r.id,
      createdAt: r.created_at,
      eventName: r.event_name,
      responseId: r.response_id,
      status: r.status,
      httpStatus: r.http_status,
      errorMessage: r.error_message,
      sentWith: sentWith(r.payload),
      pixelFired: r.pixel_fired,
      payload: r.payload,
      metaResponse: r.meta_response,
    })),
    waiting: waiting ?? 0,
    copyFrom: (others ?? []).map((o) => ({
      id: o.form_id,
      title: (o.forms as { title: string }).title,
    })),
    hasPayment: !!readPaymentConfig(form?.payment_config ?? null),
    candidates: schema ? matchCandidates(schema) : { em: [], ph: [], name: [] },
  };
}
