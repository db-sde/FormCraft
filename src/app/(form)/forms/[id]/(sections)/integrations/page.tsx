import Link from "next/link";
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
  MailCheck,
  MessageSquare,
} from "lucide-react";
import { PaymentPanel } from "@/components/integrations/payment-panel";
import { HubspotPanel } from "@/components/integrations/hubspot-panel";
import { readPaymentConfig } from "@/domains/payments/config";
import { couponFromRow } from "@/domains/payments/coupons";
import { formCurrencies } from "@/domains/forms/products";
import { SlackPanel } from "@/components/integrations/slack-panel";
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
import { NotificationRulesPanel } from "@/components/integrations/notification-rules-panel";
import { listNotificationRules } from "@/domains/notifications/rules";
import { listFormDocuments } from "@/domains/documents/issue";
import { assignableMembers } from "@/domains/responses/records";
import { AppsPanel, type AppState } from "@/components/integrations/apps-panel";
import { APPS } from "@/domains/connectors/catalog";
import { listLinks } from "@/domains/connectors/links";
import { sourceOptions } from "@/domains/connectors/mapping";
import { isConfigured } from "@/domains/connectors/oauth";
import { canAdmin } from "@/domains/workspaces";
import { hasPermission } from "@/domains/workspaces/permissions";
import { Blocks } from "lucide-react";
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
        "ga_measurement_id, gtm_container_id, meta_pixel_id, linkedin_partner_id, linkedin_conversion_id, tiktok_pixel_id, pixel_consent, payment_config, confidential, save_partial_responses, opens_at, schedule_tz, reconnect_after_restore, moved_from",
      )
      .eq("id", formId)
      .single(),
  ]);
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
  // Business apps (Phase 6): only those set up on this server can be
  // connected; the rest are named as not set up on this site yet,
  // with no Connect button.
  const offeredApps = APPS.filter((a) => isConfigured(a.provider));
  const comingApps = APPS.filter((a) => !isConfigured(a.provider)).map((a) => a.label);
  const [links, mayManageApps, { data: appConnections }] = offeredApps.length
    ? await Promise.all([
        listLinks(supabase, formId),
        canAdmin(workspace.role)
          ? Promise.resolve(true)
          : hasPermission(supabase, workspace.id, "manage_integrations"),
        supabase.rpc("connector_status", { p_workspace_id: workspace.id }),
      ])
    : [[], false, { data: [] }];
  const appStates: AppState[] = offeredApps.map((app) => {
    const connection = appConnections?.find(
      (c) => c.provider === app.provider && c.user_id === null && c.status !== "revoked",
    );
    const link = links.find((l) => l.provider === app.provider);
    const feature = CONNECTOR_PLAN_FEATURE[app.provider];
    return {
      provider: app.provider,
      // Not on the plan: said on the card, not after a click (QA FC15-71).
      lockedReason: feature && !entitlements[feature] ? notOnPlanMessage(feature) : null,
      connection: connection
        ? {
            label: connection.label,
            status: connection.status === "ok" ? "ok" : "invalid",
          }
        : null,
      link: link
        ? {
            enabled: link.enabled,
            settings: link.settings,
            mapping: link.mapping,
            condition: link.condition,
          }
        : null,
    };
  });
  // Webhooks and n8n (F-49): the same signed requests.
  const endpoints = allEndpoints.filter((e) => e.kind === "webhook" || e.kind === "n8n");
  const slackEndpoints = allEndpoints.filter((e) => e.kind === "slack");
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
        const last = lastOf(deliveriesByEndpoint[openEndpoint.id] ?? []);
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
    confirmation: confirmation.enabled,
    payments: !!readPaymentConfig(tracking?.payment_config ?? null),
    hubspot: !!hubspotEndpoint,
    apps: appStates.filter((a) => a.link?.enabled).length,
    lookups: lookups.length,
    pdf: documents.some((d) => d.enabled),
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
      analytics: entitlements.tracking_pixels ? null : minimumPlan("tracking_pixels"),
      meta: entitlements.meta_capi ? null : minimumPlan("meta_capi"),
    },
  });
  const sectionHref = (key: SectionKey) =>
    key === "overview"
      ? `/forms/${formId}/integrations`
      : `/forms/${formId}/integrations?section=${key}`;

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
              keepsUnfinished={!!tracking?.save_partial_responses}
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
                  label: q.label.trim() || "Untitled",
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
              sources={numbered.flatMap(({ question: q, number }) => {
                const label = `${number} · ${q.label.trim() || "Untitled"}`;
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
              })}
            />
          </Section>
        );
      case "apps":
        return (
          <Section
            icon={<Blocks />}
            tint="live"
            title="Apps"
            description="Send each completed response to Airtable, Notion, Mailchimp or your CRM. Connect an app once for the workspace, then choose here where this form's responses go. A failed sync never loses a response; it's on the response's timeline, where you can send it again."
          >
            {appStates.length === 0 ? (
              <NotSetUpYet feature="Apps" plural>
                That&apos;s {new Intl.ListFormat("en").format(comingApps)}. Webhooks
                (above) work now, including to an n8n workflow.
              </NotSetUpYet>
            ) : (
              <div className="flex flex-col gap-3.5">
                {appConnected && appStates.some((a) => a.provider === appConnected) && (
                  <div
                    role="status"
                    className="flex gap-2.5 rounded-sm border border-[var(--alert-success-border)] bg-[var(--alert-success-bg)] px-3 py-[11px] text-[13.5px] text-[var(--alert-success-fg)]"
                  >
                    <CircleCheck className="mt-px size-[17px] shrink-0" />
                    <span>
                      <b>Connected.</b> Choose where this form&apos;s responses go below.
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
                <AppsPanel
                  formId={formId}
                  apps={appStates}
                  canManage={mayManageApps}
                  schema={schema}
                  sources={schema ? sourceOptions(schema) : []}
                  questions={numbered.map(({ question: q, number }) => ({
                    id: q.id,
                    type: q.type,
                    label: `${number} · ${q.label.trim() || "Untitled"}`,
                  }))}
                />
                {comingApps.length > 0 && (
                  <p className="text-muted-foreground text-[13px]">
                    Not set up on this site yet (no Connect button until they are):{" "}
                    {new Intl.ListFormat("en").format(comingApps)}.
                  </p>
                )}
              </div>
            )}
            {/* Google Calendar belongs to bookings (#43 is part of #27): each
                  host connects their own calendar there (QA run 14). */}
            <p className="text-muted-foreground mt-3 text-[13px]">
              Looking for Google Calendar? Each host connects their own calendar in{" "}
              <Link
                href="/bookings"
                className="text-foreground underline underline-offset-2"
              >
                Bookings
              </Link>
              , for forms with a Booking question.
            </p>
          </Section>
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
                  label: q.label.trim() || "Untitled",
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
                allowed={entitlements.confirmation_emails}
                emailConfigured={emailAvailable}
                emailQuestions={(schema ? emailQuestions(schema) : []).map((q) => ({
                  id: q.id,
                  label: `${numbered.find((x) => x.question.id === q.id)?.number ?? ""} · ${q.label.trim() || "Untitled"}`,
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
                label: `${numbered.find((x) => x.question.id === q.id)?.number ?? ""} · ${q.label.trim() || "Untitled"}`,
              }))}
              nameQuestions={numbered
                .filter(
                  ({ question: q }) =>
                    q.type === "short_text" ||
                    (q.type === "contact_info" && q.settings.fields.includes("name")),
                )
                .map(({ question: q, number }) => ({
                  id: q.id,
                  label: `${number} · ${q.label.trim() || "Untitled"}`,
                }))}
              endings={(schema?.endings ?? []).map((e) => ({
                id: e.id,
                label: e.title.trim() || "Untitled ending",
              }))}
              variables={(schema?.variables ?? [])
                .filter((v) => v.type === "number")
                .map((v) => ({ id: v.id, label: v.name }))}
              members={members.map((m) => ({ id: m.id, label: m.name }))}
            />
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
              : `/forms/${formId}/integrations`
          }
          back={
            section === "webhooks" && openEndpoint
              ? "Back to webhooks"
              : "Back to integrations"
          }
          title={
            section === "webhooks" && openEndpoint
              ? openEndpoint.name || hostOf(openEndpoint.url)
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

      <div
        className={cn(
          "grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)] lg:gap-8",
          phoneList && "max-md:hidden",
        )}
      >
        <IntegrationsNav current={section} statuses={statuses} hrefFor={sectionHref} />
        <div className="min-w-0">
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
        </div>
      </div>
    </div>
  );
}
