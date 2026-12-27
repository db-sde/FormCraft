import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/lib/supabase/database.types";
import { readableTitle } from "@/domains/logic/recall-pattern";
import { parseFormSchema } from "@/domains/forms/schema";
import type { FormSchemaV1 } from "@/domains/forms/schema/v1";
import { hiddenQuestionIds } from "@/domains/forms/hidden-ids";
import { yesNoLabels } from "@/domains/forms/toggles";
import { getWorkspacePlan } from "@/domains/billing/entitlements";
import { effectiveWhiteLabel, type WhiteLabel } from "@/domains/white-label";
import {
  CACHE_SECONDS,
  MAX_REPORT_RESPONSES,
  ReportConfig,
  SLUG_PATTERN,
  type ReportAccess,
} from "./config";
import {
  buildReport,
  type ReportData,
  type SourceRow,
  type SourceStats,
} from "./aggregate";

/**
 * Shareable results reports (P2 spec 9), the server side of reading one.
 * The public page and its data and PDF routes read with the service role
 * but only through `report_source`, which refuses a revoked or ended
 * report and keeps to the report's questions, range and allowed filters.
 */

type Admin = SupabaseClient<Database>;

export type ReportRow = {
  id: string;
  workspace_id: string;
  form_id: string;
  slug: string;
  title: string;
  config: ReportConfig;
  access: ReportAccess;
  password_hash: string | null;
  allowed_emails: string[] | null;
  expires_at: string | null;
  revoked_at: string | null;
  updated_at: string;
};

export type PublicReportState =
  | { state: "missing" }
  | { state: "revoked" }
  | { state: "ended" }
  | { state: "paused" }
  | {
      state: "open";
      report: ReportRow;
      formTitle: string;
      workspaceName: string;
      brand: ReportBrand;
    };

/** Whose report it is, as the header shows it. */
export type ReportBrand = {
  /** "LD" for Lotus Dental, when there's no logo. */
  initials: string;
  name: string;
  logoUrl: string | null;
  /** Bars use the form's button colour; text its text colour. */
  accent: string;
  text: string;
  /** "Made with Haikuform": off on white-label (Agency). */
  showMark: boolean;
};

const COLUMNS =
  "id, workspace_id, form_id, slug, title, config, access, password_hash, allowed_emails, expires_at, revoked_at, updated_at";

function asRow(data: Record<string, unknown>): ReportRow | null {
  const config = ReportConfig.safeParse(data.config);
  if (!config.success) return null;
  return { ...(data as unknown as ReportRow), config: config.data };
}

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  const letters = (
    words.length > 1 ? [words[0]![0], words[1]![0]] : [name.trim().slice(0, 2)]
  )
    .join("")
    .toUpperCase();
  return letters || "R";
}

/** The newest published schema (the latest version when none is). */
export async function reportSchema(
  admin: Admin,
  formId: string,
): Promise<FormSchemaV1 | null> {
  const { data } = await admin
    .from("form_versions")
    .select("schema, status")
    .eq("form_id", formId)
    .in("status", ["published", "draft", "archived"])
    .order("version_number", { ascending: false })
    .limit(20);
  const versions = data ?? [];
  const pick = versions.find((v) => v.status === "published") ?? versions[0];
  if (!pick) return null;
  try {
    return parseFormSchema(pick.schema);
  } catch {
    return null;
  }
}

export async function reportBrand(
  admin: Admin,
  workspaceId: string,
  workspaceName: string,
  schema: FormSchemaV1 | null,
  whiteLabelAllowed: boolean,
): Promise<ReportBrand> {
  const whiteLabel: WhiteLabel | null = whiteLabelAllowed
    ? await effectiveWhiteLabel(admin, workspaceId).catch(() => null)
    : null;
  const { data: ws } = await admin
    .from("workspaces")
    .select("email_branding")
    .eq("id", workspaceId)
    .maybeSingle();
  const branding = (ws?.email_branding ?? {}) as { logoUrl?: unknown };
  const ownLogo = typeof branding.logoUrl === "string" ? branding.logoUrl : null;
  const theme = schema?.theme;
  const agency = whiteLabel?.enabled ? whiteLabel : null;
  return {
    initials: initials(agency ? agency.productName : workspaceName),
    name: agency ? agency.productName : workspaceName,
    logoUrl: agency?.logoUrl ?? ownLogo ?? theme?.logoUrl ?? null,
    accent: theme?.primaryColor ?? "#C93A23",
    text: theme?.textColor ?? "#17181c",
    showMark: !agency,
  };
}

/** A report by its link, and whether it may be shown. */
export async function loadPublicReport(
  admin: Admin,
  slug: string,
): Promise<PublicReportState> {
  if (!SLUG_PATTERN.test(slug)) return { state: "missing" };
  const { data } = await admin
    .from("reports")
    .select(`${COLUMNS}, forms!inner(title, deleted_at), workspaces!inner(name)`)
    .eq("slug", slug)
    .maybeSingle();
  if (!data) return { state: "missing" };
  const form = data.forms as unknown as { title: string; deleted_at: string | null };
  const workspace = data.workspaces as unknown as { name: string };
  const report = asRow(data as unknown as Record<string, unknown>);
  if (!report || form.deleted_at) return { state: "missing" };
  if (report.revoked_at) return { state: "revoked" };
  if (report.expires_at && Date.parse(report.expires_at) <= Date.now())
    return { state: "ended" };
  const plan = await getWorkspacePlan(admin, report.workspace_id);
  if (!plan.entitlements.shared_reports) return { state: "paused" };
  const schema = await reportSchema(admin, report.form_id);
  return {
    state: "open",
    report,
    formTitle: form.title,
    workspaceName: workspace.name,
    brand: await reportBrand(
      admin,
      report.workspace_id,
      workspace.name,
      schema,
      plan.entitlements.white_label,
    ),
  };
}

/** Viewer filters from a query string: only the report's own, one value
 * each, as short plain strings. */
export function parseFilters(
  config: ReportConfig,
  read: (name: string) => string | null,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const id of config.viewerFilters) {
    const value = read(`f_${id}`);
    if (value && value.length <= 200) out[id] = value;
  }
  return out;
}

function cacheKey(report: ReportRow, filters: Record<string, string>): string {
  const sorted = Object.keys(filters)
    .sort()
    .map((k) => [k, filters[k]]);
  return createHash("sha256")
    .update(JSON.stringify([report.updated_at, report.config, sorted]))
    .digest("base64url");
}

type Cached = { data: ReportData; computedAt: string };

/**
 * The report's aggregates for these filters: from the cache when it's
 * under 5 minutes old, else read and stored. The owner's builder reads
 * fresh (`forOwner`), with response ids on open-text answers so they can
 * be hidden one by one; that copy is never cached or sent to a viewer.
 */
export async function reportData(
  admin: Admin,
  report: ReportRow,
  filters: Record<string, string>,
  options: { forOwner?: boolean } = {},
): Promise<Cached> {
  const forOwner = options.forOwner ?? false;
  const key = cacheKey(report, filters);
  if (!forOwner) {
    const { data: hit } = await admin
      .from("report_cache")
      .select("payload, computed_at")
      .eq("report_id", report.id)
      .eq("cache_key", key)
      .maybeSingle();
    if (hit && Date.now() - Date.parse(hit.computed_at) < CACHE_SECONDS * 1000) {
      return { data: hit.payload as unknown as ReportData, computedAt: hit.computed_at };
    }
  }

  const rows: SourceRow[] = [];
  let stats: SourceStats | null = null;
  for (let offset = 0; offset < MAX_REPORT_RESPONSES; offset += 1000) {
    const { data, error } = await admin.rpc("report_source", {
      p_report_id: report.id,
      p_filters: filters as unknown as Json,
      p_offset: offset,
      p_limit: 1000,
      // The owner's page opens with the link off or ended (HF-40).
      p_owner: forOwner,
    });
    if (error) throw new ReportUnavailableError(error.message);
    const page = data as unknown as { rows: SourceRow[]; stats: SourceStats | null };
    if (page.stats) stats = page.stats;
    rows.push(...page.rows);
    if (page.rows.length < 1000) break;
  }
  const schema = await reportSchema(admin, report.form_id);
  // Options with a limit of places (P2 spec 12): "17 of 20 places taken".
  const { data: limitRows } = await admin
    .from("option_limits")
    .select("question_id, option_id, max_count, taken")
    .eq("form_id", report.form_id);
  const limits = new Map<string, Map<string, { taken: number; max: number }>>();
  for (const l of limitRows ?? []) {
    const byOption = limits.get(l.question_id) ?? new Map();
    byOption.set(l.option_id, { taken: l.taken, max: l.max_count });
    limits.set(l.question_id, byOption);
  }
  const totals: SourceStats = stats ?? {
    completed: 0,
    started: 0,
    avgSeconds: null,
    firstAt: null,
    lastAt: null,
    payments: {},
  };
  const data = schema
    ? buildReport({
        schema,
        config: report.config,
        rows,
        stats: totals,
        hidden: hiddenQuestionIds(schema),
        filtered: Object.keys(filters).length > 0,
        capped: totals.completed > rows.length,
        forOwner,
        limits,
      })
    : buildReport({
        schema: { questions: [] } as unknown as FormSchemaV1,
        config: report.config,
        rows: [],
        stats: totals,
        filtered: false,
        capped: false,
      });
  const computedAt = new Date().toISOString();
  if (!forOwner) {
    await admin.from("report_cache").upsert(
      {
        report_id: report.id,
        cache_key: key,
        payload: data as unknown as Json,
        computed_at: computedAt,
      },
      { onConflict: "report_id,cache_key" },
    );
    // Old filter sets of this report.
    await admin
      .from("report_cache")
      .delete()
      .eq("report_id", report.id)
      .lt("computed_at", new Date(Date.now() - 3600_000).toISOString());
  }
  return { data, computedAt };
}

export class ReportUnavailableError extends Error {}

/** One view of the page, with the visitor's country when the host says. */
export async function countView(admin: Admin, reportId: string, country: string | null) {
  await admin.from("report_views").insert({
    report_id: reportId,
    country: country && /^[A-Z]{2}$/.test(country) ? country : null,
  });
}

/** The choices a viewer filter offers. */
export function filterChoices(
  schema: FormSchemaV1 | null,
  config: ReportConfig,
): { questionId: string; label: string; choices: { value: string; label: string }[] }[] {
  if (!schema) return [];
  return config.viewerFilters.flatMap((id) => {
    const question = schema.questions.find((q) => q.id === id);
    if (!question) return [];
    if (question.type === "single_select" || question.type === "dropdown")
      return [
        {
          questionId: id,
          label: readableTitle(question.label, schema.questions, ""),
          choices: question.settings.options.map((o) => ({
            value: o.id,
            label: o.label,
          })),
        },
      ];
    if (question.type === "yes_no") {
      const words = yesNoLabels(question);
      return [
        {
          questionId: id,
          label: readableTitle(question.label, schema.questions, ""),
          choices: [
            { value: "true", label: words.yes },
            { value: "false", label: words.no },
          ],
        },
      ];
    }
    return [];
  });
}
