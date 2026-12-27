import { ApprovalFlowBuilder } from "@/components/approvals/flow-builder";
import { PlanLockNote } from "@/components/shared/plan-gate";
import { recallChoices } from "@/domains/logic/recall";
import { readableTitle } from "@/domains/logic/recall-pattern";
import { templateForSend } from "@/domains/email-templates/queries";
import {
  COMPANY_SOURCES,
  readSettings as readEnrichmentSettings,
} from "@/domains/enrichment/settings";
import { AutomationsList } from "@/components/automations/automations-list";
import { listAutomations } from "@/domains/automations/manage";
import { editorFlow } from "@/domains/approvals/manage";
import { SigningSetupEditor } from "@/components/signatures/signing-setup";
import { editorSetup as editorSigningSetup } from "@/domains/signatures/manage";
import { CONNECTOR_PLAN_FEATURE } from "@/domains/connectors/plans";
import { notOnPlanMessage } from "@/domains/billing/entitlements";
import { UPLOAD_ANSWER_TYPES } from "@/domains/forms/schema/question-types";
import type { Metadata } from "next";
import {
  Bell,
  CircleAlert,
  CircleCheck,
  Megaphone,
  Sheet,
  ShieldX,
  Webhook,
} from "lucide-react";
import {
  buildWebhookPayload,
  lastTestDeliveries,
  listDeliveries,
  listDeliveryLog,
  listWebhookEndpoints,
  maskedCustomHeaders,
  parseDeliveryQuery,
  RETRY_RULES,
} from "@/domains/webhooks";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  WebhookDetail,
  type WebhookHealth,
} from "@/components/integrations/webhook-detail";
import {
  getConnectionForForm,
  listSyncLog,
  isGoogleOAuthConfigured,
} from "@/domains/sheets";
import {
  getEmailRecipientIds,
  getNotificationsEnabled,
  getOpeningEmailEnabled,
  getOwnerEmailHealth,
} from "@/domains/notifications";
import { minimumPlan } from "@/domains/billing/entitlements";
import { describeInZone, opensLater } from "@/domains/forms/schedule";
import {
  EmailHealthPanel,
  IntegrationsNav,
  IntegrationsPhoneList,
  integrationSectionLabel,
  IntegrationsOverview,
  hostOf,
  isSectionKey,
  sectionStatuses,
  type SectionKey,
} from "@/components/integrations/integrations-overview";
import { WebhooksPanel } from "@/components/integrations/webhooks-panel";
import { SheetsPanel } from "@/components/integrations/sheets-panel";
import { NotificationsPanel } from "@/components/integrations/notifications-panel";
import { FormSectionHeader } from "@/components/forms/form-top-bar";
import { PhoneSectionBack } from "@/components/forms/phone-section-list";
import { FormPageActions } from "@/components/forms/form-page-actions";
import { cn } from "cn";
import {
  ChartLine,
  Contact,
  FileText,
  CreditCard,
  DatabaseZap,
  ListChecks,
  MailCheck,
  PenLine,
  MessageSquare,
  Workflow,
} from "lucide-react";
import { PaymentPanel } from "@/components/integrations/payment-panel";
import { HubspotPanel } from "@/components/integrations/hubspot-panel";
import { readPaymentConfig } from "@/domains/payments/config";
import { couponFromRow } from "@/domains/payments/coupons";
import { formCurrencies } from "@/domains/forms/products";
import { SlackPanel } from "@/components/integrations/slack-panel";
import { ChatAlertsPanel } from "@/components/integrations/chat-alerts-panel";
import { alertable } from "@/domains/webhooks/chat-alerts";
import { ConfirmationPanel } from "@/components/integrations/confirmation-panel";
import { TrackingPanel } from "@/components/integrations/tracking-panel";
import { MetaCapiPanel } from "@/components/integrations/meta-capi-panel";
import { currentAppHost } from "@/lib/white-label/current-app-host";
import { PlanBadge } from "@/components/shared/plan-badge";
import { loadMetaPanel } from "@/domains/meta/panel";
import { LookupsPanel } from "@/components/integrations/lookups-panel";
import { listLookups } from "@/domains/integrations/lookups";
import { getWorkspacePlan } from "@/domains/billing";
import { parseFormSchema } from "@/domains/forms/schema";
import {
  emailQuestions,
  getConfirmationSettings,
} from "@/domains/notifications/confirmation";
import { loadFormForPage } from "../../load-form";
import { ReconnectNote } from "@/components/integrations/reconnect-note";
import { DocumentsPanel } from "@/components/integrations/documents-panel";
import { TemplatesList } from "@/components/doc-templates/templates-list";
import { FillablePdfList } from "@/components/fillable-pdfs/pdf-list";
import {
  linkedCount,
  parseFields,
  parseLinks,
  parsePdfSettings,
} from "@/domains/fillable-pdfs/fields";
import { knownTags, type SavedKeys } from "@/domains/doc-templates/keys";
import { parseDocSettings } from "@/domains/doc-templates/settings";
import { NotificationRulesPanel } from "@/components/integrations/notification-rules-panel";
import { listNotificationRules } from "@/domains/notifications/rules";
import { listFormDocuments } from "@/domains/documents/issue";
import { assignableMembers } from "@/domains/responses/records";
import {
  AppCatalogue,
  type BrokenConnection,
  type CatalogueTile,
  type OnFormItem,
} from "@/components/integrations/app-catalogue";
import { AppDetail } from "@/components/integrations/app-detail";
import { APPS } from "@/domains/connectors/catalog";
import { TILES } from "@/domains/connectors/directory";
import {
  listConnectorLog,
  linkPreview,
  parseLogQuery,
  weekStatsByLink,
} from "@/domains/connectors/log";
import { listLinks } from "@/domains/connectors/links";
import { sourceOptions } from "@/domains/connectors/mapping";
import { isConfigured } from "@/domains/connectors/oauth";
import { canAdmin } from "@/domains/workspaces";
import { hasPermission, INTEGRATIONS_DENIED } from "@/domains/workspaces/permissions";
import { NotSetUpYet } from "@/components/not-set-up-yet";
import { notSetUpMessage } from "@/lib/not-set-up";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const { form } = await loadFormForPage(id);
  return { title: `${form.title} · Integrations` };
}

// Outcomes the app-connection routes redirect back here with.
const CONNECT_ERRORS: Record<string, string> = {
  not_configured: notSetUpMessage("That app"),
  forbidden: "You need permission to manage integrations to connect apps.",
  not_on_plan: "That app isn't included in your plan. See Settings → Plan.",
  declined: "The app wasn't connected because access was declined.",
  workspace: "That connection was started in another workspace. Try again here.",
  expired:
    "That took too long, or was finished in another browser, so nothing was connected. Try again.",
  exchange_failed: "The app couldn't be connected. Please try again.",
};

// Outcomes the Google OAuth routes redirect back here with.
const SHEETS_ERRORS: Record<string, { text: string; tone: "warning" | "error" }> = {
  not_configured: {
    text: notSetUpMessage("Google Sheets"),
    tone: "warning",
  },
  declined: {
    text: "Google Sheets wasn't connected because access was declined. You can try again whenever you're ready.",
    tone: "warning",
  },
  exchange_failed: {
    text: "Google Sheets couldn't be connected. Please try again.",
    tone: "error",
  },
};

function Section({
  icon,
  tint,
  title,
  description,
  badge,
  children,
}: {
  icon: React.ReactNode;
  tint: "choice" | "live" | "text";
  title: string;
  /** Next to the heading: the plan it's on (QA NF26-23). */
  badge?: React.ReactNode;
  description: React.ReactNode;
  first?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-4">
      <div>
        <div className="flex items-center gap-2.5">
          <span
            className={cn(
              "border-ink grid size-[34px] shrink-0 place-items-center rounded-[8px] border [&_svg]:size-[17px]",
              tint === "choice" && "bg-[var(--qt-choice-bg)] text-[var(--qt-choice-fg)]",
              tint === "live" && "bg-[var(--chip-live-bg)] text-[var(--chip-live-fg)]",
              tint === "text" && "bg-[var(--qt-text-bg)] text-[var(--qt-text-fg)]",
            )}
          >
            {icon}
          </span>
          <h2 className="font-heading text-2xl font-bold">{title}</h2>
          {badge}
        </div>
        <div className="text-muted-foreground mt-2.5 max-w-[640px] text-sm leading-[1.55]">
          {description}
        </div>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

export default async function IntegrationsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{
    sheets_error?: string;
    sheets_connected?: string;
    connected?: string;
    connect_error?: string;
    section?: string;
    webhook?: string;
    app?: string;
    tab?: string;
    reconnect?: string;
    filter?: string;
    range?: string;
    q?: string;
    before?: string;
  }>;
}) {
  const { id: formId } = await params;
  const {
    sheets_error: sheetsError,
    sheets_connected: sheetsConnected,
    connected: appConnected,
    connect_error: connectError,
    section: sectionParam,
    webhook: webhookParam,
    app: appParam,
    tab: tabParam,
    reconnect: reconnectParam,
    ...logParams
  } = await searchParams;
  const { supabase, user, workspace, form, isLive, publishState, hasUnpublishedChanges } =
    await loadFormForPage(formId, { editorsOnly: true });

  const [
    allEndpoints,
    sheetsConnection,
    notificationsEnabled,
    { entitlements },
    confirmation,
    { data: draft },
    { data: tracking },
  ] = await Promise.all([
    listWebhookEndpoints(supabase, formId),
    getConnectionForForm(supabase, formId),
    getNotificationsEnabled(supabase, formId),
    getWorkspacePlan(supabase, workspace.id),
    getConfirmationSettings(supabase, formId),
    supabase
      .from("form_versions")
      .select("schema")
      .eq("form_id", formId)
      .eq("status", "draft")
      .maybeSingle(),
    supabase
      .from("forms")
      .select(
        "ga_measurement_id, gtm_container_id, meta_pixel_id, linkedin_partner_id, linkedin_conversion_id, tiktok_pixel_id, pixel_consent, payment_config, confidential, save_partial_responses, opens_at, schedule_tz, reconnect_after_restore, moved_from, enrichment",
      )
      .eq("id", formId)
      .single(),
  ]);
  // Lead enrichment (P3 spec 59): "Company details" sources to map.
  const companyOn = readEnrichmentSettings(tracking?.enrichment).on;
  // Where a moved form came from, and payments waiting (P1 spec 12).
  const movedNote = tracking?.moved_from as {
    workspace_name?: string;
    payment_config?: unknown;
  } | null;
  // "Email me when it opens" (P1 spec 5), while an opening is ahead.
  const openingAhead = opensLater(tracking?.opens_at);
  const openingEmailOn = openingAhead
    ? await getOpeningEmailEnabled(supabase, formId)
    : true;
  const { data: connections } = await supabase.rpc("integration_status", {
    p_workspace_id: workspace.id,
  });
  const hubspotEndpoint = allEndpoints.find((e) => e.kind === "hubspot");
  const { data: hubspotConfig } = hubspotEndpoint
    ? await supabase
        .from("webhook_endpoints")
        .select("config")
        .eq("id", hubspotEndpoint.id)
        .single()
    : { data: null };
  // The editor's own access: the header value is never readable
  // (migration 58 grants every other column).
  const lookups = await listLookups(supabase, formId);
  // Documents from the owner's own templates (P3 spec 29).
  // ... and from fillable PDFs (P3 spec 30).
  const [{ data: docTemplates }, { data: tagKeyRow }, { data: pdfTemplates }] =
    await Promise.all([
      supabase
        .from("document_templates")
        .select("id, name, kind, settings, version, tags_used")
        .eq("form_id", formId)
        .order("created_at"),
      supabase.from("forms").select("document_tag_keys").eq("id", formId).single(),
      supabase
        .from("pdf_templates")
        .select("id, name, source_name, page_count, fields, links, settings, version")
        .eq("form_id", formId)
        .order("created_at"),
    ]);
  // Approvals (P3 spec 26): the flow, and who can be asked.
  const [approvalFlow, { data: memberRows }, signingSetup, automations] =
    await Promise.all([
      editorFlow(createAdminClient(), formId),
      supabase
        .from("workspace_members")
        .select("user_id, profiles(full_name, email)")
        .eq("workspace_id", workspace.id),
      // E-signatures (P3 spec 28).
      editorSigningSetup(createAdminClient(), formId),
      // Automations (P3 spec 27).
      listAutomations(createAdminClient(), formId),
    ]);
  const approvalMembers = (memberRows ?? []).flatMap((m) => {
    const p = m.profiles as { full_name: string | null; email: string | null } | null;
    return p?.email
      ? [{ id: m.user_id, name: p.full_name || p.email, email: p.email }]
      : [];
  });
  const [documents, members, rules, { data: digest }, { data: coupons }] =
    await Promise.all([
      listFormDocuments(supabase, formId),
      assignableMembers(supabase, workspace.id),
      listNotificationRules(supabase, formId),
      supabase
        .from("notification_digests")
        .select("enabled, member_ids, time_zone, frequency")
        .eq("form_id", formId)
        .maybeSingle(),
      supabase.from("coupons").select("*").eq("form_id", formId).order("created_at"),
    ]);
  // Business apps (Phase 6): those set up on this server, and every app
  // connected with a pasted key (P2 spec 1). The rest are named as not set
  // up on this site yet, with no Connect button.
  const offeredApps = APPS.filter((a) => a.keyAuth || isConfigured(a.provider));
  const [links, mayManageApps, { data: appConnections }] = await Promise.all([
    listLinks(supabase, formId),
    canAdmin(workspace.role)
      ? Promise.resolve(true)
      : hasPermission(supabase, workspace.id, "manage_integrations"),
    supabase.rpc("connector_status", { p_workspace_id: workspace.id }),
  ]);
  const workspaceConnectionOf = (provider: string) =>
    appConnections?.find(
      (c) => c.provider === provider && c.user_id === null && c.status !== "revoked",
    );
  // The last 7 days of each app this form sends to (the strip, the tiles).
  const statsByLink = await weekStatsByLink(
    supabase,
    links.map((l) => l.id),
  );
  const appPlanLock = (provider: string) => {
    const feature = CONNECTOR_PLAN_FEATURE[provider];
    return feature && !entitlements[feature] ? minimumPlan(feature) : null;
  };
  // Webhooks and n8n (F-49): the same signed requests.
  const endpoints = allEndpoints.filter((e) => e.kind === "webhook" || e.kind === "n8n");
  const slackEndpoints = allEndpoints.filter((e) => e.kind === "slack");
  const chatEndpoints = allEndpoints.filter(
    (e) => e.kind === "teams" || e.kind === "discord",
  );
  const schema = draft ? parseFormSchema(draft.schema) : null;
  let n = 0;
  const numbered = (schema?.questions ?? [])
    .slice()
    .sort((a, b) => a.order - b.order)
    .filter((q) => q.type !== "welcome_screen" && q.type !== "page_break")
    .map((q) => ({ question: q, number: ++n }));
  const deliveriesByEndpoint = Object.fromEntries(
    await Promise.all(
      endpoints.map(async (e) => [e.id, await listDeliveries(supabase, e.id)] as const),
    ),
  );
  const lastTests = await lastTestDeliveries(
    supabase,
    endpoints.map((e) => e.id),
  ).catch(() => ({}) as Awaited<ReturnType<typeof lastTestDeliveries>>);
  const sheetsSyncLog = sheetsConnection
    ? await listSyncLog(supabase, sheetsConnection.id)
    : [];
  // Features that need server setup show a "not set up on this site yet" note
  // instead of settings until it's done.
  const sheetsAvailable = isGoogleOAuthConfigured();
  const emailAvailable = Boolean(process.env.RESEND_API_KEY);
  const sheetsBanner = sheetsError
    ? (SHEETS_ERRORS[sheetsError] ?? SHEETS_ERRORS.exchange_failed)
    : null;
  const [emailHealth, emailRecipientIds] = await Promise.all([
    getOwnerEmailHealth(supabase, formId, {
      configured: emailAvailable,
      enabled: notificationsEnabled,
    }),
    getEmailRecipientIds(supabase, formId),
  ]);

  // Which section is open (other screens §3): the overview unless one is
  // asked for, or an app or Google sign-in has just come back.
  const section: SectionKey = isSectionKey(sectionParam)
    ? sectionParam
    : sheetsError || sheetsConnected
      ? "sheets"
      : appConnected || connectError
        ? "apps"
        : "overview";
  const lastOf = <T extends { status: string; createdAt: string }>(log: T[]) => log[0];

  // One webhook's page (other screens §4): its delivery log and settings.
  const openEndpoint =
    section === "webhooks" ? endpoints.find((e) => e.id === webhookParam) : undefined;
  const mayManage =
    canAdmin(workspace.role) ||
    (await hasPermission(supabase, workspace.id, "manage_integrations"));
  const webhookDetail = openEndpoint
    ? await (async () => {
        const query = parseDeliveryQuery(logParams);
        const [log, headers] = await Promise.all([
          listDeliveryLog(supabase, openEndpoint.id, formId, query),
          maskedCustomHeaders(createAdminClient(), openEndpoint.id),
        ]);
        // A test counts for the header until a real delivery is made
        // (retest HF-86: "No deliveries yet" after Send test).
        const last =
          lastOf(deliveriesByEndpoint[openEndpoint.id] ?? []) ??
          log.rows.find((r) => r.isTest);
        const health: WebhookHealth = openEndpoint.pausedAt
          ? "paused"
          : !openEndpoint.enabled
            ? "off"
            : !last
              ? "new"
              : last.status === "failed" || last.status === "exhausted"
                ? "failing"
                : "healthy";
        return { query, log, headers, health };
      })()
    : null;
  // Meta Conversions API (stage 3): server-only tables, read once the
  // page has checked this person edits the form.
  const { data: metaRow } = await createAdminClient()
    .from("meta_capi_settings")
    .select("enabled, status, token_hint")
    .eq("form_id", formId)
    .maybeSingle();
  const metaPanel =
    section === "meta"
      ? await loadMetaPanel(createAdminClient(), formId, workspace)
      : null;
  // A saved design sets the confirmation's subject (HF-87).
  const confirmationDesigned =
    section === "confirmation" &&
    (await templateForSend(
      createAdminClient(),
      workspace.id,
      { kind: "confirmation", formId },
      entitlements,
    )) !== null;
  const statuses = sectionStatuses({
    emailHealth,
    endpoints: endpoints.map((e) => ({
      enabled: e.enabled,
      last: lastOf(deliveriesByEndpoint[e.id] ?? []),
    })),
    sheets: sheetsConnection
      ? {
          on: sheetsConnection.enabled && !!sheetsConnection.spreadsheetId,
          failing: ["failed", "exhausted"].includes(sheetsSyncLog[0]?.status ?? ""),
        }
      : null,
    slack: slackEndpoints.length > 0,
    alerts: chatEndpoints.filter((e) => e.enabled).length,
    confirmation: confirmation.enabled,
    payments: !!readPaymentConfig(tracking?.payment_config ?? null),
    hubspot: !!hubspotEndpoint,
    apps: links.filter((l) => l.enabled && !l.pausedReason).length,
    lookups: lookups.length,
    pdf: documents.some((d) => d.enabled),
    approvals: approvalFlow.saved && approvalFlow.flow.enabled,
    signatures: signingSetup.enabled,
    automations: {
      on: automations.filter((a) => a.enabled && !a.pausedReason).length,
      failing: automations.filter((a) => a.enabled && a.last?.status === "failed").length,
    },
    analytics: !!(
      tracking?.ga_measurement_id ||
      tracking?.gtm_container_id ||
      tracking?.meta_pixel_id ||
      tracking?.linkedin_partner_id ||
      tracking?.tiktok_pixel_id
    ),
    meta: !metaRow?.token_hint
      ? "off"
      : metaRow.status === "needs_token"
        ? "needs_token"
        : metaRow.enabled && metaRow.status === "ok"
          ? "on"
          : "off",
    locks: {
      slack: entitlements.slack ? null : minimumPlan("slack"),
      confirmation: entitlements.confirmation_emails
        ? null
        : minimumPlan("confirmation_emails"),
      payments: entitlements.payments ? null : minimumPlan("payments"),
      hubspot: entitlements.business_apps ? null : minimumPlan("business_apps"),
      lookups: entitlements.data_lookups ? null : minimumPlan("data_lookups"),
      pdf: entitlements.pdf_documents ? null : minimumPlan("pdf_documents"),
      approvals: entitlements.approvals ? null : minimumPlan("approvals"),
      signatures: entitlements.signatures ? null : minimumPlan("signatures"),
      automations: entitlements.automations ? null : minimumPlan("automations"),
      analytics: entitlements.tracking_pixels ? null : minimumPlan("tracking_pixels"),
      meta: entitlements.meta_capi ? null : minimumPlan("meta_capi"),
    },
  });
  const sectionHref = (key: SectionKey) =>
    key === "overview"
      ? `/forms/${formId}/integrations`
      : `/forms/${formId}/integrations?section=${key}`;

  // The catalogue (P2 spec 1, int-01) and one app's page (int-02).
  const appHref = (provider: string) =>
    `/forms/${formId}/integrations?section=apps&app=${provider}`;
  const catalogue =
    section === "apps"
      ? (() => {
          const tiles: CatalogueTile[] = [];
          const onForm: OnFormItem[] = [];
          for (const t of TILES) {
            const base = {
              key: t.key,
              name: t.name,
              blurb: t.blurb,
              category: t.category,
              isNew: t.isNew,
              popular: t.popular,
              initials: t.initials,
              color: t.color,
            };
            const lockedPlan =
              t.feature && !entitlements[t.feature] ? minimumPlan(t.feature) : null;
            if (t.target.kind === "app") {
              const provider = t.target.provider;
              const offered = offeredApps.some((a) => a.provider === provider);
              const link = links.find((l) => l.provider === provider);
              const connection = workspaceConnectionOf(provider);
              const stats = link ? statsByLink.get(link.id) : undefined;
              const failed = stats?.failed ?? 0;
              const live = !!link && link.enabled;
              const badge = !link
                ? ""
                : // Broken, or disconnected in Settings (HF-84).
                  !connection || connection.status === "invalid"
                  ? "Reconnect"
                  : link.pausedReason
                    ? "Paused"
                    : !link.enabled
                      ? "Off"
                      : failed
                        ? `${failed} failed`
                        : "On";
              const tone =
                badge === "On"
                  ? ("ok" as const)
                  : badge === "Off"
                    ? ("off" as const)
                    : badge === "Reconnect"
                      ? ("err" as const)
                      : ("warn" as const);
              tiles.push({
                ...base,
                href: appHref(provider),
                lockedPlan: connection || link ? null : appPlanLock(provider),
                state: !offered
                  ? "not_set_up"
                  : live
                    ? "on_form"
                    : connection
                      ? "connected"
                      : "available",
                note: live
                  ? failed
                    ? `${failed} failed`
                    : stats?.delivered
                      ? "all delivered"
                      : "nothing sent yet"
                  : null,
                noteTone: failed ? "err" : "muted",
              });
              if (link)
                onForm.push({
                  key: t.key,
                  name: t.name,
                  initials: t.initials,
                  color: t.color,
                  href: appHref(provider),
                  detail: failed
                    ? `${failed} failed · ${stats?.delivered ?? 0} sent this week`
                    : `${stats?.delivered ?? 0} sent this week`,
                  badge,
                  tone,
                  provider,
                  failed,
                });
              continue;
            }
            const href =
              t.target.kind === "section"
                ? sectionHref(t.target.section as SectionKey)
                : t.target.href;
            const status =
              t.target.kind === "section"
                ? statuses[t.target.section as Exclude<SectionKey, "overview">]
                : null;
            // Stripe and Razorpay share the Payments section: only the one
            // in use counts as on the form.
            const paymentProvider = readPaymentConfig(
              tracking?.payment_config ?? null,
            )?.provider;
            const active =
              !!status?.active &&
              (t.target.kind !== "section" ||
                t.target.section !== "payments" ||
                paymentProvider === t.key);
            tiles.push({
              ...base,
              href,
              lockedPlan: active ? null : lockedPlan,
              state: active ? "on_form" : "available",
              note: active ? (status?.text ?? "On") : null,
              noteTone: status?.tone === "err" ? "err" : "muted",
            });
            if (active && t.key !== "email")
              onForm.push({
                key: t.key,
                name: t.name,
                initials: t.initials,
                color: t.color,
                href,
                detail: t.blurb,
                badge: status?.text ?? "On",
                tone:
                  status?.tone === "err"
                    ? "err"
                    : status?.tone === "warn"
                      ? "warn"
                      : status?.tone === "off"
                        ? "off"
                        : "ok",
                failed: 0,
              });
          }
          const broken: BrokenConnection[] = links
            .filter(
              (l) => l.enabled && workspaceConnectionOf(l.provider)?.status === "invalid",
            )
            .map((l) => ({
              provider: l.provider,
              name: TILES.find((t) => t.key === l.provider)?.name ?? l.provider,
              href: `${appHref(l.provider)}&reconnect=1`,
              waiting: statsByLink.get(l.id)?.waiting ?? 0,
            }));
          return { tiles, onForm, broken };
        })()
      : null;
  const openApp =
    section === "apps" && appParam
      ? (offeredApps.find((a) => a.provider === appParam) ??
        APPS.find((a) => a.provider === appParam && a.keyAuth))
      : undefined;
  // Points, badges and reward games (P3 spec 58) are mappable too.
  const hasRewards = openApp
    ? await supabase
        .from("reward_games")
        .select("id")
        .eq("form_id", formId)
        .maybeSingle()
        .then((r) => !!r.data)
    : false;
  const appDetail = openApp
    ? await (async () => {
        const link = links.find((l) => l.provider === openApp.provider) ?? null;
        const connection = workspaceConnectionOf(openApp.provider);
        const tile = TILES.find((t) => t.key === openApp.provider);
        const query = parseLogQuery(logParams);
        const mayReadResponses =
          canAdmin(workspace.role) ||
          (await hasPermission(supabase, workspace.id, "view_responses"));
        const [log, { data: usedRows }, { data: brokenRow }, preview] = await Promise.all(
          [
            link ? listConnectorLog(supabase, link.id, query) : Promise.resolve(null),
            supabase
              .from("connector_links")
              .select("form_id, forms!inner(title, workspace_id, deleted_at)")
              .eq("provider", openApp.provider)
              .eq("enabled", true)
              .eq("forms.workspace_id", workspace.id)
              .is("forms.deleted_at", null)
              .limit(50),
            connection
              ? createAdminClient()
                  .from("connector_connections")
                  .select("broken_at")
                  .eq("id", connection.id)
                  .maybeSingle()
              : Promise.resolve({ data: null }),
            // What the app gets from the newest response (spec 2).
            link &&
            mayReadResponses &&
            link.mapping.length + (link.settings.emailSource ? 1 : 0)
              ? linkPreview(createAdminClient(), link).catch(() => null)
              : Promise.resolve(null),
          ],
        );
        return {
          app: openApp,
          initials: tile?.initials ?? openApp.label.slice(0, 2).toUpperCase(),
          color: tile?.color ?? "#3d3d3d",
          connection: connection
            ? {
                label: connection.label,
                status:
                  connection.status === "ok" ? ("ok" as const) : ("invalid" as const),
                brokenAt: brokenRow?.broken_at ?? null,
              }
            : null,
          connectHref:
            !openApp.keyAuth && isConfigured(openApp.provider)
              ? `/api/connectors/${openApp.provider}/authorize?returnTo=${encodeURIComponent(appHref(openApp.provider))}`
              : null,
          lockedPlan: appPlanLock(openApp.provider),
          link: link
            ? {
                enabled: link.enabled,
                settings: link.settings,
                mapping: link.mapping,
                condition: link.condition,
                sendEdits: link.sendEdits,
                pausedReason: link.pausedReason,
                pausedAt: link.pausedAt,
              }
            : null,
          stats: link ? (statsByLink.get(link.id) ?? null) : null,
          preview,
          log,
          query,
          usedBy: (usedRows ?? []).map((r) => ({
            id: r.form_id,
            title: (r.forms as { title: string } | null)?.title ?? "Untitled",
          })),
        };
      })()
    : null;

  // No upgrade or pricing links on an agency's own address.
  const { onAppHost } = await currentAppHost();
  const renderSection = (key: Exclude<SectionKey, "overview">) => {
    switch (key) {
      case "webhooks":
        if (openEndpoint && webhookDetail) {
          return (
            <WebhookDetail
              formId={formId}
              endpoint={openEndpoint}
              health={webhookDetail.health}
              log={webhookDetail.log}
              query={webhookDetail.query}
              baseHref={`/forms/${formId}/integrations?section=webhooks&webhook=${openEndpoint.id}`}
              headers={webhookDetail.headers}
              retryRules={RETRY_RULES}
              samplePayload={JSON.stringify(
                buildWebhookPayload({
                  eventId: "6f1c2b9e-0d3a-4c55-9a51-8f2e7d4c1a90",
                  formId,
                  responseId: "3b7e9a12-5c4d-4e8f-a1b2-c3d4e5f60718",
                  submittedAt: "2026-12-04T10:42:00.000Z",
                  endingId: null,
                  answers: Object.fromEntries(
                    numbered
                      .slice(0, 3)
                      .map(({ question }) => [
                        question.id,
                        question.type === "contact_info"
                          ? { name: "Asha Rao", email: "asha@example.com" }
                          : "Example answer",
                      ]),
                  ),
                }),
                null,
                2,
              )}
              keepsUnfinished={
                !!tracking?.save_partial_responses && entitlements.partial_responses
              }
              unfinishedOnPlan={entitlements.partial_responses}
              unfinishedPlan={minimumPlan("partial_responses") ?? "Starter"}
              canManage={mayManage}
            />
          );
        }
        return (
          <Section
            icon={<Webhook />}
            tint="choice"
            title="Webhooks"
            description="Send responses to your own server, or to an n8n workflow, as signed JSON requests. Completed ones by default; unfinished ones if you choose. A failed delivery never loses a response; it's always kept here too."
          >
            <WebhooksPanel
              formId={formId}
              initialEndpoints={endpoints}
              initialDeliveries={deliveriesByEndpoint}
              lastTests={lastTests}
            />
          </Section>
        );
      case "sheets":
        return (
          <Section
            icon={<Sheet />}
            tint="live"
            title="Google Sheets"
            description="Add a row to a spreadsheet each time someone completes this form."
          >
            {!sheetsAvailable ? (
              <NotSetUpYet feature="Google Sheets">
                Meanwhile, you can download every response as a CSV from Responses.
              </NotSetUpYet>
            ) : (
              <div className="flex flex-col gap-3.5">
                {sheetsConnected && (
                  <div
                    role="status"
                    className="flex gap-2.5 rounded-sm border border-[var(--alert-success-border)] bg-[var(--alert-success-bg)] px-3 py-[11px] text-[13.5px] text-[var(--alert-success-fg)]"
                  >
                    <CircleCheck className="mt-px size-[17px] shrink-0" />
                    <span>
                      <b>Google Sheets connected.</b> Add a spreadsheet ID below to start
                      syncing.
                    </span>
                  </div>
                )}
                {sheetsBanner && (
                  <div
                    role="alert"
                    className={cn(
                      "flex gap-2.5 rounded-sm border px-3 py-[11px] text-[13.5px] leading-[1.45]",
                      sheetsBanner.tone === "warning"
                        ? "border-warning bg-[var(--chip-draft-bg)] text-[var(--chip-draft-fg)]"
                        : "border-[var(--alert-error-border)] bg-[var(--alert-error-bg)] text-[var(--alert-error-fg)]",
                    )}
                  >
                    {sheetsBanner.tone === "warning" ? (
                      <ShieldX className="mt-px size-[17px] shrink-0" />
                    ) : (
                      <CircleAlert className="mt-px size-[17px] shrink-0" />
                    )}
                    <span>{sheetsBanner.text}</span>
                  </div>
                )}
                <SheetsPanel
                  formId={formId}
                  configured={sheetsAvailable}
                  connection={sheetsConnection}
                  initialSyncLog={sheetsSyncLog}
                />
              </div>
            )}
          </Section>
        );
      case "slack":
        return (
          <Section
            icon={<MessageSquare />}
            tint="choice"
            title="Slack"
            description="Post each completed response to a Slack channel."
          >
            <SlackPanel
              formId={formId}
              endpoints={slackEndpoints}
              allowed={entitlements.slack}
              questions={numbered
                .filter(({ question: q }) => q.type !== "statement")
                .map(({ question: q, number }) => ({
                  id: q.id,
                  number,
                  label: readableTitle(q.label, schema?.questions ?? []),
                }))}
            />
          </Section>
        );
      case "alerts":
        return (
          <Section
            icon={<MessageSquare />}
            tint="choice"
            title="Teams and Discord"
            description="Alerts for new responses, in the channels your team already uses."
          >
            <ChatAlertsPanel
              formId={formId}
              endpoints={chatEndpoints}
              schema={schema}
              canManage={mayManageApps}
              questions={numbered
                .filter(({ question: q }) => alertable(q))
                .map(({ question: q, number }) => ({
                  id: q.id,
                  number,
                  label: readableTitle(q.label, schema?.questions ?? []),
                }))}
            />
          </Section>
        );
      case "payments":
        return (
          <Section
            icon={<CreditCard />}
            tint="live"
            title="Payment"
            description="Charge respondents when they submit, with your Razorpay (INR: cards, UPI…) or Stripe account — a fixed price, a calculated total or their order, with coupons."
          >
            <PaymentPanel
              formId={formId}
              initial={readPaymentConfig(tracking?.payment_config ?? null)}
              allowed={entitlements.payments}
              stripeConnected={!!connections?.some((c) => c.provider === "stripe")}
              razorpayConnected={!!connections?.some((c) => c.provider === "razorpay")}
              orderCurrency={
                schema ? (formCurrencies(schema.questions)[0] ?? null) : null
              }
              coupons={(coupons ?? []).map(couponFromRow)}
              numberVariables={[
                // Calculations shown as money first (Formflow features).
                ...(schema?.calculations ?? [])
                  .filter((c) => c.format.kind === "currency")
                  .map((c) => ({
                    id: c.id,
                    name: `${c.name} (calculation)`,
                    currency: c.format.currency?.toLowerCase(),
                  })),
                ...(schema?.variables ?? [])
                  .filter((v) => v.type === "number")
                  .map((v) => ({ id: v.id, name: v.name })),
              ]}
            />
          </Section>
        );
      case "hubspot":
        return (
          <Section
            icon={<Contact />}
            tint="choice"
            title="HubSpot"
            description="Create or update a HubSpot contact for each response."
          >
            <HubspotPanel
              formId={formId}
              allowed={entitlements.business_apps}
              connected={!!connections?.some((c) => c.provider === "hubspot")}
              initial={
                (hubspotConfig?.config as { mapping?: Record<string, string> } | null)
                  ?.mapping ?? null
              }
              sources={numbered
                .flatMap(({ question: q, number }) => {
                  const label = `${number} · ${readableTitle(q.label, schema?.questions ?? [])}`;
                  if (q.type === "contact_info") {
                    return ((q.settings as { fields?: string[] }).fields ?? []).map(
                      (field) => ({
                        value: `${q.id}.${field}`,
                        label: `${label} → ${field}`,
                      }),
                    );
                  }
                  if (q.type === "address") {
                    return ((q.settings as { fields?: string[] }).fields ?? []).map(
                      (field) => ({
                        value: `${q.id}.${field}`,
                        label: `${label} → ${field}`,
                      }),
                    );
                  }
                  if (
                    q.type === "statement" ||
                    UPLOAD_ANSWER_TYPES.has(q.type) ||
                    q.type === "matrix"
                  )
                    return [];
                  return [{ value: q.id, label }];
                })
                .concat(
                  companyOn
                    ? COMPANY_SOURCES.map((c) => ({
                        value: c.value,
                        label: `Company details: ${c.label}`,
                      }))
                    : [],
                )}
            />
          </Section>
        );
      case "apps":
        if (appDetail)
          return (
            <AppDetail
              formId={formId}
              {...appDetail}
              canManage={mayManageApps}
              tab={tabParam === "log" ? "log" : "setup"}
              reconnect={reconnectParam === "1"}
              schema={schema}
              sources={
                schema
                  ? sourceOptions(schema, { company: companyOn, rewards: hasRewards })
                  : []
              }
              questions={numbered.map(({ question: q, number }) => ({
                id: q.id,
                type: q.type,
                label: `${number} · ${readableTitle(q.label, schema?.questions ?? [])}`,
              }))}
            />
          );
        return (
          <div className="flex flex-col gap-3.5">
            {appConnected && (
              <div
                role="status"
                className="flex gap-2.5 rounded-sm border border-[var(--alert-success-border)] bg-[var(--alert-success-bg)] px-3 py-[11px] text-[13.5px] text-[var(--alert-success-fg)]"
              >
                <CircleCheck className="mt-px size-[17px] shrink-0" />
                <span>
                  <b>Connected.</b> Open the app to choose where this form&apos;s
                  responses go.
                </span>
              </div>
            )}
            {connectError && (
              <div
                role="alert"
                className="flex gap-2.5 rounded-sm border border-[var(--alert-error-border)] bg-[var(--alert-error-bg)] px-3 py-[11px] text-[13.5px] text-[var(--alert-error-fg)]"
              >
                <CircleAlert className="mt-px size-[17px] shrink-0" />
                <span>
                  {CONNECT_ERRORS[connectError] ?? CONNECT_ERRORS.exchange_failed}
                </span>
              </div>
            )}
            {catalogue && (
              <AppCatalogue
                formId={formId}
                tiles={catalogue.tiles}
                onForm={catalogue.onForm}
                broken={catalogue.broken}
                canManage={mayManageApps}
              />
            )}
          </div>
        );
      case "lookups":
        return (
          <Section
            icon={<DatabaseZap />}
            tint="choice"
            title="Data lookups"
            description="Call your own API after a question and use what it returns in the form's logic."
          >
            <LookupsPanel
              formId={formId}
              allowed={entitlements.data_lookups}
              lookups={lookups}
              questions={numbered
                .filter(({ question: q }) => q.type !== "statement")
                .map(({ question: q, number }) => ({
                  id: q.id,
                  number,
                  label: readableTitle(q.label, schema?.questions ?? []),
                }))}
              fields={(schema?.hiddenFields ?? []).map((f) => f.name)}
            />
          </Section>
        );
      case "confirmation":
        return (
          <Section
            icon={<MailCheck />}
            tint="text"
            title="Confirmation email"
            description="Email respondents a copy or a thank-you after they submit."
          >
            {!emailAvailable ? (
              <NotSetUpYet feature="Confirmation email">
                Respondents still see your thank-you screen as soon as they submit.
              </NotSetUpYet>
            ) : (
              <ConfirmationPanel
                formId={formId}
                initial={confirmation}
                customDesign={confirmationDesigned}
                allowed={entitlements.confirmation_emails}
                emailConfigured={emailAvailable}
                recall={schema ? recallChoices(schema) : []}
                emailQuestions={(schema ? emailQuestions(schema) : []).map((q) => ({
                  id: q.id,
                  label: `${numbered.find((x) => x.question.id === q.id)?.number ?? ""} · ${readableTitle(q.label, schema?.questions ?? [])}`,
                }))}
              />
            )}
          </Section>
        );
      case "pdf":
        return (
          <Section
            icon={<FileText />}
            tint="choice"
            title="PDF documents"
            description="A response summary, order confirmation, registration confirmation or certificate, numbered per form. Download any of them from a response, or email them on submit."
          >
            <DocumentsPanel
              formId={formId}
              workspaceId={workspace.id}
              emailConfigured={emailAvailable}
              initial={documents.map((d) => ({
                kind: d.kind,
                enabled: d.enabled,
                settings: d.settings,
                recipients: d.recipients,
                memberIds: d.memberIds,
              }))}
              emailQuestions={(schema ? emailQuestions(schema) : []).map((q) => ({
                id: q.id,
                label: `${numbered.find((x) => x.question.id === q.id)?.number ?? ""} · ${readableTitle(q.label, schema?.questions ?? [])}`,
              }))}
              nameQuestions={numbered
                .filter(
                  ({ question: q }) =>
                    q.type === "short_text" ||
                    (q.type === "contact_info" && q.settings.fields.includes("name")),
                )
                .map(({ question: q, number }) => ({
                  id: q.id,
                  label: `${number} · ${readableTitle(q.label, schema?.questions ?? [])}`,
                }))}
              endings={(schema?.endings ?? []).map((e) => ({
                id: e.id,
                label: readableTitle(e.title, schema?.questions ?? [], "Untitled ending"),
              }))}
              variables={(schema?.variables ?? [])
                .filter((v) => v.type === "number")
                .map((v) => ({ id: v.id, label: v.name }))}
              members={members.map((m) => ({ id: m.id, label: m.name }))}
            />
            <TemplatesList
              formId={formId}
              allowed={entitlements.document_templates}
              limit={entitlements.document_templates_per_form}
              templates={(docTemplates ?? []).map((t) => {
                const known = new Set(
                  schema
                    ? knownTags(schema, (tagKeyRow?.document_tag_keys ?? {}) as SavedKeys)
                    : [],
                );
                return {
                  id: t.id,
                  name: t.name,
                  kind: t.kind === "docx" ? "docx" : "html",
                  trigger: parseDocSettings(t.settings).trigger,
                  version: t.version,
                  missing: schema ? t.tags_used.filter((x) => !known.has(x)).length : 0,
                };
              })}
            />
            <FillablePdfList
              formId={formId}
              allowed={entitlements.document_templates}
              limit={entitlements.pdf_templates_per_form}
              pdfs={(pdfTemplates ?? []).map((t) => {
                const fields = parseFields(t.fields);
                const questionIds = new Set((schema?.questions ?? []).map((q) => q.id));
                return {
                  id: t.id,
                  name: t.name,
                  sourceName: t.source_name,
                  pages: t.page_count,
                  fields: fields.length,
                  linked: linkedCount(
                    fields,
                    Object.fromEntries(
                      Object.entries(parseLinks(t.links)).filter(
                        ([, l]) =>
                          l.source.kind !== "question" ||
                          questionIds.has(l.source.questionId),
                      ),
                    ),
                  ),
                  trigger: parsePdfSettings(t.settings).trigger,
                  version: t.version,
                };
              })}
            />
          </Section>
        );
      case "automations":
        return (
          <Section
            icon={<Workflow />}
            tint="choice"
            title="Automations"
            description="Chain steps after a response: emails, Sheets, HubSpot, webhooks, apps, documents, approvals, signatures and waits. Each automation has conditions, a run log and retries."
          >
            <AutomationsList
              formId={formId}
              formTitle={form.title}
              automations={automations}
              allowed={entitlements.automations}
              limit={entitlements.automations_per_form}
              runLimit={entitlements.automation_runs_per_month}
              lockedPlan={entitlements.automations ? null : minimumPlan("automations")}
            />
          </Section>
        );
      case "approvals":
        return (
          <Section
            icon={<ListChecks />}
            tint="choice"
            title="Approvals"
            description="Send each response through one or more approval steps. Approvers decide from an email link or the response page; the respondent sees where it stands."
          >
            {!entitlements.approvals && (
              <p className="text-muted-foreground text-sm">
                {notOnPlanMessage("approvals")}
              </p>
            )}
            {schema && (
              <ApprovalFlowBuilder
                formId={formId}
                schema={schema}
                initial={approvalFlow.flow}
                saved={approvalFlow.saved}
                onEarlierVersion={approvalFlow.onEarlierVersion}
                members={approvalMembers}
                allowed={entitlements.approvals}
                limits={{
                  steps: entitlements.approval_steps,
                  approvers: entitlements.approvers_per_step,
                }}
              />
            )}
          </Section>
        );
      case "signatures":
        return (
          <Section
            icon={<PenLine />}
            tint="choice"
            title="E-signatures"
            description="After a response, have a document signed: the respondent first, then the people you list, in order. Everyone gets the sealed PDF with its audit trail."
          >
            {!entitlements.signatures && <PlanLockNote feature="signatures" />}
            {schema && (
              <SigningSetupEditor
                formId={formId}
                initial={signingSetup}
                questions={schema.questions
                  .filter(
                    (q) =>
                      !["welcome_screen", "statement", "page_break"].includes(
                        q.type as string,
                      ),
                  )
                  .map((q) => ({ id: q.id, label: q.label, type: q.type }))}
                templates={(docTemplates ?? []).map((t) => ({ id: t.id, name: t.name }))}
                fillablePdfs={(pdfTemplates ?? []).map((t) => ({
                  id: t.id,
                  name: t.name,
                }))}
                allowed={entitlements.signatures}
                signerLimit={Number(entitlements.signers_per_request ?? 0) || 1}
              />
            )}
          </Section>
        );
      case "analytics":
        return (
          <Section
            icon={<ChartLine />}
            tint="live"
            title="Analytics and ad pixels"
            description="Measure visits, starts and submissions in Google Analytics, Tag Manager, Meta, LinkedIn or TikTok."
          >
            <TrackingPanel
              formId={formId}
              allowed={entitlements.tracking_pixels}
              advancedAllowed={entitlements.advanced_pixels}
              initial={{
                gaMeasurementId: tracking?.ga_measurement_id ?? "",
                gtmContainerId: tracking?.gtm_container_id ?? "",
                metaPixelId: tracking?.meta_pixel_id ?? "",
                linkedinPartnerId: tracking?.linkedin_partner_id ?? "",
                linkedinConversionId: tracking?.linkedin_conversion_id ?? "",
                tiktokPixelId: tracking?.tiktok_pixel_id ?? "",
                consent: tracking?.pixel_consent === "ask" ? "ask" : "none",
              }}
            />
          </Section>
        );
      case "meta":
        return (
          <Section
            icon={<Megaphone />}
            tint="choice"
            title="Meta Pixel and Conversions API"
            badge={
              <PlanBadge
                plan={minimumPlan("meta_capi") ?? "Pro"}
                locked={!entitlements.meta_capi}
              />
            }
            description="Send leads and payments to Meta from the browser and from Haikuform's server, so ad reporting still works when browsers block the pixel."
          >
            {metaPanel && (
              <MetaCapiPanel
                onAppHost={onAppHost}
                formId={formId}
                allowed={entitlements.meta_capi}
                canManage={mayManage}
                data={metaPanel}
              />
            )}
          </Section>
        );
      case "email":
        return (
          <Section
            icon={<Bell />}
            tint="text"
            title="Email notifications"
            description="An email to you for each response, rules that email teammates when answers match, and a daily digest."
          >
            <EmailHealthPanel
              formId={formId}
              health={emailHealth}
              configured={emailAvailable}
              ownerEmail={user.email ?? ""}
            />
            {emailAvailable && (
              <div className="mt-4 flex flex-col gap-4">
                <NotificationsPanel
                  formId={formId}
                  initialEnabled={notificationsEnabled}
                  ownerEmail={user.email ?? ""}
                  emailConfigured={emailAvailable}
                  teammates={members
                    .filter((m) => !m.isOwner)
                    .map((m) => ({ id: m.id, label: m.name }))}
                  initialRecipientIds={emailRecipientIds}
                  teammatesLocked={
                    entitlements.team_notifications
                      ? null
                      : notOnPlanMessage("team_notifications")
                  }
                  confidential={Boolean(tracking?.confidential)}
                  opening={
                    openingAhead && tracking?.opens_at
                      ? {
                          enabled: openingEmailOn,
                          when: describeInZone(
                            tracking.opens_at,
                            tracking.schedule_tz || "UTC",
                          ),
                        }
                      : null
                  }
                />
                <NotificationRulesPanel
                  lockedReason={
                    entitlements.team_notifications
                      ? null
                      : notOnPlanMessage("team_notifications")
                  }
                  formId={formId}
                  schema={schema}
                  members={members.map((m) => ({ id: m.id, label: m.name }))}
                  documents={documents
                    .filter((d) => d.enabled && d.kind !== "receipt")
                    .map((d) => d.kind as Exclude<typeof d.kind, "receipt">)}
                  initialRules={rules}
                  initialDigest={
                    digest
                      ? {
                          enabled: digest.enabled,
                          memberIds: digest.member_ids,
                          timeZone: digest.time_zone,
                          frequency: digest.frequency === "weekly" ? "weekly" : "daily",
                        }
                      : null
                  }
                />
              </div>
            )}
          </Section>
        );
    }
  };

  // A phone opens on the list of sections (P1-9) instead of the overview.
  const phoneList = section === "overview";

  return (
    <div className="flex flex-col gap-6 max-md:gap-5">
      {phoneList ? (
        <>
          <PhoneSectionBack
            href={`/forms/${formId}/settings`}
            back="Back to settings"
            title="Integrations"
          />
          <IntegrationsPhoneList statuses={statuses} hrefFor={sectionHref} />
        </>
      ) : (
        <PhoneSectionBack
          href={
            section === "webhooks" && openEndpoint
              ? sectionHref("webhooks")
              : appDetail
                ? sectionHref("apps")
                : `/forms/${formId}/integrations`
          }
          back={
            section === "webhooks" && openEndpoint
              ? "Back to webhooks"
              : appDetail
                ? "Back to apps"
                : "Back to integrations"
          }
          title={
            section === "webhooks" && openEndpoint
              ? openEndpoint.name || hostOf(openEndpoint.url)
              : appDetail
                ? appDetail.app.label
                : integrationSectionLabel(section)
          }
        />
      )}
      <FormSectionHeader
        formId={formId}
        title={form.title}
        active="integrations"
        state={publishState}
        hasChanges={hasUnpublishedChanges}
        actions={
          <FormPageActions
            formId={formId}
            isLive={isLive}
            archived={publishState === "archived"}
          />
        }
      />
      {tracking?.confidential ? (
        <p className="rounded-sm bg-[var(--alert-warning-bg)] px-3 py-2.5 text-sm text-[var(--alert-warning-fg)]">
          This form&apos;s responses are confidential, so webhooks (and Slack, HubSpot and
          Zapier), Google Sheets, apps, PDF documents and notification rules don&apos;t
          run for it. Your new-response alert and respondents&apos; own confirmations
          still do.
        </p>
      ) : null}
      {tracking &&
      (tracking.reconnect_after_restore.length > 0 || movedNote?.payment_config) ? (
        <ReconnectNote
          formId={formId}
          names={tracking.reconnect_after_restore}
          movedFrom={movedNote?.workspace_name ?? null}
          paymentsWaiting={Boolean(movedNote?.payment_config)}
        />
      ) : null}

      {/* Without "Manage integrations" it's read-only, and says why
          (bug list HF-25); the server refuses changes either way. */}
      {!mayManageApps && (
        <p
          data-testid="integrations-read-only"
          className="rounded-sm bg-[var(--alert-warning-bg)] px-3 py-2.5 text-sm text-[var(--alert-warning-fg)]"
        >
          {INTEGRATIONS_DENIED}
        </p>
      )}

      <div
        className={cn(
          "grid gap-6 lg:gap-8",
          // One app's page (int-02) takes the width, with its own back arrow.
          !appDetail && "lg:grid-cols-[220px_minmax(0,1fr)]",
          phoneList && "max-md:hidden",
        )}
      >
        {!appDetail && (
          <IntegrationsNav current={section} statuses={statuses} hrefFor={sectionHref} />
        )}
        <fieldset
          disabled={!mayManageApps}
          aria-disabled={!mayManageApps || undefined}
          className="min-w-0"
        >
          {section === "overview" ? (
            <IntegrationsOverview
              statuses={statuses}
              hrefFor={sectionHref}
              emailHealth={emailHealth}
              notificationsOn={notificationsEnabled}
              ownerEmail={user.email ?? ""}
              webhooks={endpoints.map((e) => ({
                id: e.id,
                name: e.name || hostOf(e.url),
                enabled: e.enabled,
                events: e.events,
                deliveries: deliveriesByEndpoint[e.id] ?? [],
                lastTest: lastTests[e.id] ?? null,
              }))}
              sheets={
                sheetsConnection?.spreadsheetId
                  ? {
                      on: sheetsConnection.enabled,
                      spreadsheetId: sheetsConnection.spreadsheetId,
                      last: sheetsSyncLog[0] ?? null,
                    }
                  : null
              }
            />
          ) : (
            renderSection(section)
          )}
        </fieldset>
      </div>
    </div>
  );
}
