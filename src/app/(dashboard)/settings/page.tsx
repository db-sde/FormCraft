import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { ConnectedAccounts } from "@/components/dashboard/connected-accounts";
import { listOAuthConnections } from "@/domains/connectors/workspace-connections";
import { agencyUpsellFor } from "@/domains/workspaces/agency-upsell";
import { SettingsSection } from "@/components/dashboard/account-settings";
import { PlanLockNote } from "@/components/shared/plan-gate";
import { TestPaymentKeys } from "@/components/dashboard/test-payment-keys";
import { CustomCodePanel } from "@/components/forms/custom-code-panel";
import { readCustomCode } from "@/domains/custom-code/rules";
import { recentCodeChanges } from "@/domains/custom-code/server";
import { saveWorkspaceCustomCodeAction } from "./actions";
import { ScrollStrip } from "@/components/shared/scroll-strip";
import { PortalSettings } from "@/components/portal/portal-settings";
import { portalOverview } from "@/domains/portal/manage";
import { SmtpSettings } from "@/components/dashboard/smtp-settings";
import { smtpOverview } from "@/domains/smtp/manage";
import { featureEnabled } from "@/domains/flags";
import { aiConfigured } from "@/domains/ai/config";
import Link from "next/link";
import { getCurrentWorkspace } from "@/lib/auth/current-workspace";
import {
  AccountSettings,
  WorkspaceSettings,
} from "@/components/dashboard/account-settings";
import { cn } from "cn";
import { PlanUsage } from "@/components/dashboard/plan-usage";
import { TeamSettings } from "@/components/dashboard/team-settings";
import { canAdmin, listTeam } from "@/domains/workspaces";
import { dnsInstructions, listDomains } from "@/domains/domains";
import { listFormsForWorkspace } from "@/domains/forms";
import { DomainSettings } from "@/components/dashboard/domain-settings";
import { ApiKeySettings } from "@/components/dashboard/api-key-settings";
import { ApiUsage, type ApiUsageSummary } from "@/components/dashboard/api-usage";
import { ConnectionSettings } from "@/components/dashboard/connection-settings";
import {
  paymentProviderUsage,
  stripeAccountSummary,
  stripeConnectConfig,
} from "@/domains/payments/stripe-connect";
import { RetentionSettings } from "@/components/dashboard/retention-settings";
import { AuditLog } from "@/components/dashboard/audit-log";
import { listAuditLog, parseAuditFilters, workspaceSecurity } from "@/domains/audit";
import { listApiKeys } from "@/domains/api";
import { getUsage, getWorkspacePlan } from "@/domains/billing";
import {
  agencyOf,
  agencySlots,
  pooledUsageNumbers,
  workspaceManager,
} from "@/domains/agencies";
import { ManagedPlan } from "@/components/agency/managed-plan";
import { remainingRecoveryCodes, verifiedTotpFactor } from "@/domains/identity/mfa";
import { createAdminClient } from "@/lib/supabase/admin";
import { currentAppHost } from "@/lib/white-label/current-app-host";
import { billingProviders, gstPercent } from "@/domains/billing/checkout/config";
import { requestCurrency } from "@/lib/http/visitor-currency";
import { parseBilling } from "@/domains/billing/currency";
import { syncStripeCheckout } from "@/domains/billing/checkout/stripe";
import { SecuritySettings } from "@/components/dashboard/security-settings";
import { getSsoSettings } from "@/domains/identity/sso";
import { notOnPlanMessage } from "@/domains/billing/entitlements";
import {
  PLAN_NAMES,
  PLAN_PRICES,
  PLAN_PRICES_INR,
  PUBLIC_PLAN_IDS,
} from "@/domains/billing/catalog";
import { EmailBrandingSettings } from "@/components/dashboard/email-branding-settings";
import { WhiteLabelSettings } from "@/components/dashboard/white-label-settings";
import { WhiteLabelEmailDomain } from "@/components/dashboard/white-label-email-domain";
import { WhiteLabelClientLogin } from "@/components/dashboard/white-label-client-login";
import { appHostForAgency, appHostRecords } from "@/domains/white-label/app-host";
import { emailDomainsFor, sendingHealth } from "@/domains/white-label/email-domains";
import {
  canManageWhiteLabel,
  defaultProductName,
  whiteLabelSettings,
} from "@/domains/white-label";
import { customDomainOf, customDomainsServing } from "@/domains/domains/custom-domains";
import { readEmailBranding } from "@/domains/notifications/branding";
import {
  SettingsPhoneBack,
  SettingsPhoneList,
} from "@/components/dashboard/settings-phone";

const TITLES = {
  account: "Account settings",
  workspace: "Workspace settings",
  members: "Members",
  plan: "Plan and usage",
  domains: "Domains",
  api: "API keys",
  connections: "Connections",
  audit: "Audit log",
  security: "Security",
  "white-label": "White-label",
  code: "Custom code",
  portal: "Respondent portal",
  email: "Email",
};

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}): Promise<Metadata> {
  const { tab } = await searchParams;
  return { title: TITLES[tab as keyof typeof TITLES] ?? TITLES.account };
}

const TABS = [
  ["account", "Account"],
  ["workspace", "Workspace"],
  ["members", "Members"],
  ["domains", "Domains"],
  ["email", "Email"],
  ["white-label", "White-label"],
  ["portal", "Respondent portal"],
  ["connections", "Connections"],
  ["api", "API"],
  ["code", "Custom code"],
  ["plan", "Plan"],
  ["security", "Security"],
  ["audit", "Audit log"],
] as const;
type Tab = (typeof TABS)[number][0];

/** What a section is called on its own page on a phone (P1-9). */
const PHONE_TITLES: Record<Tab, string> = {
  account: "Account",
  workspace: "Workspace name and logo",
  members: "Members",
  domains: "Custom domains",
  "white-label": "White-label",
  portal: "Respondent portal",
  email: "Email sending",
  connections: "Connected apps",
  api: "API keys",
  plan: "Plan and billing",
  security: "Security and sign-in",
  audit: "Audit log",
  code: "Custom code",
};

export default async function SettingsPage({
  searchParams,
}: {
  searchParams: Promise<{
    tab?: string;
    before?: string;
    notice?: string;
    person?: string;
    action?: string;
    from?: string;
    to?: string;
    q?: string;
    connect_error?: string;
    checkout?: string;
    session_id?: string;
    plan?: string;
    billing?: string;
    currency?: string;
    stripe_connect?: string;
  }>;
}) {
  const query = await searchParams;
  const {
    tab: askedTab,
    before,
    connect_error: connectError,
    checkout: checkoutReturn,
    session_id: checkoutSession,
    plan: wantedPlan,
    billing: wantedBilling,
    currency: wantedCurrency,
    stripe_connect: stripeConnectResult,
  } = query;
  // Older links say "billing" for the Plan tab (retest HF-15): send
  // them to the Plan tab's own address, so its title and highlighted
  // tab are right on every plan.
  if (askedTab === "billing") {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query))
      if (typeof value === "string") params.set(key, value);
    params.set("tab", "plan");
    redirect(`/settings?${params.toString()}`);
  }
  const rawTab = askedTab;
  // The plan, billing period and currency picked on Pricing (P0-2, P0-3).
  const wantedInterval = parseBilling(wantedBilling) === "monthly" ? "month" : "year";
  const { supabase, user, workspace, workspaces } = await getCurrentWorkspace();
  // White-label (P1 spec 3): only the agency's team admins see the tab.
  const showWhiteLabel = canManageWhiteLabel(workspace);
  // Outside an agency, owners and admins see it locked with the Agency
  // badge rather than not at all (bug list HF-11).
  const whiteLabelLocked = !showWhiteLabel && agencyUpsellFor(workspace, workspaces);
  const tabs = TABS.filter(
    ([key]) => key !== "white-label" || showWhiteLabel || whiteLabelLocked,
  );
  const tab: Tab = tabs.some(([key]) => key === rawTab) ? (rawTab as Tab) : "account";
  const name = (user.user_metadata?.full_name as string | undefined) ?? "";
  // A phone opens on the list of sections (P1-9); a section is ?tab=.
  const phoneList = tabs.some(([key]) => key === rawTab)
    ? null
    : await Promise.all([
        getWorkspacePlan(supabase, workspace.id),
        getUsage(supabase, workspace.id),
        listDomains(supabase, workspace.id),
        supabase.rpc("integration_status", { p_workspace_id: workspace.id }),
        workspace.kind === "client"
          ? workspaceManager(supabase, workspace.id)
          : Promise.resolve(null),
        workspace.agencyId
          ? pooledUsageNumbers(createAdminClient(), workspace.id)
          : Promise.resolve(null),
        showWhiteLabel
          ? whiteLabelSettings(createAdminClient(), workspace.id)
          : Promise.resolve(null),
      ]);

  // The respondent portal (P3 spec 31).
  const portalData = tab === "portal" ? await portalOverview(workspace.id) : null;
  // Email sending: Haikuform's email or the workspace's own server (P3 spec 39).
  const smtpData =
    tab === "email" && canAdmin(workspace.role)
      ? await smtpOverview(createAdminClient(), workspace.id)
      : null;

  const team =
    tab === "members"
      ? await Promise.all([
          listTeam(supabase, workspace.id),
          getWorkspacePlan(supabase, workspace.id),
        ])
      : null;

  const domainData =
    tab === "domains"
      ? await Promise.all([
          listDomains(supabase, workspace.id),
          listFormsForWorkspace(supabase, workspace.id),
          getWorkspacePlan(supabase, workspace.id),
        ])
      : null;

  const whiteLabelData =
    tab === "white-label" && showWhiteLabel
      ? await (async () => {
          const admin = createAdminClient();
          const [settings, customHost, found, domains, branding, login] =
            await Promise.all([
              whiteLabelSettings(admin, workspace.id),
              customDomainOf(supabase, workspace.id).catch(() => null),
              agencyOf(admin, workspace.id),
              emailDomainsFor(admin, workspace.id, workspace.agencyId!),
              admin
                .from("workspaces")
                .select("email_branding")
                .eq("id", workspace.id)
                .maybeSingle(),
              appHostForAgency(admin, workspace.agencyId!),
            ]);
          // The agency's own workspace manages the shared domain; a client
          // workspace its own, with the shared one shown alongside.
          const isHome = workspace.kind === "agency_home";
          const own = isHome ? domains.shared : domains.own;
          const shared = isHome ? null : domains.shared;
          const sending = own ?? shared;
          return {
            settings,
            customHost,
            agencyName: found?.agency.name ?? workspace.name,
            own,
            shared,
            health: own ? await sendingHealth(admin, own.id) : null,
            ownSender: !!readEmailBranding(branding.data?.email_branding).fromName,
            senderName:
              readEmailBranding(branding.data?.email_branding).fromName ||
              settings?.productName ||
              workspace.name,
            login: login
              ? {
                  host: login.host,
                  status: login.status,
                  lastError: login.lastError,
                  records: (() => {
                    const r = appHostRecords(login);
                    return [
                      { type: "CNAME", purpose: "Points the address at us", ...r.cname },
                      { type: "TXT", purpose: "Proves it's yours", ...r.txt },
                    ];
                  })(),
                }
              : null,
            emailFrom: sending
              ? {
                  address: sending.fromAddress,
                  status: sending.pausedAt ? ("paused" as const) : sending.status,
                }
              : null,
          };
        })()
      : null;

  const apiData =
    tab === "api" && canAdmin(workspace.role)
      ? await Promise.all([
          listApiKeys(supabase, workspace.id),
          getWorkspacePlan(supabase, workspace.id),
          supabase.rpc("api_usage_summary", { p_workspace_id: workspace.id }),
        ])
      : null;

  const connectionData =
    tab === "connections"
      ? await Promise.all([
          supabase.rpc("integration_status", { p_workspace_id: workspace.id }),
          getWorkspacePlan(supabase, workspace.id),
          paymentProviderUsage(supabase, workspace.id),
          stripeAccountSummary(createAdminClient(), workspace.id),
          listOAuthConnections(createAdminClient(), workspace.id).catch(() => []),
        ])
      : null;

  // The full audit log is a Business feature (pricing doc). On every plan,
  // what Haikuform support did to the workspace stays visible.
  const fullAudit =
    tab === "audit" &&
    (await getWorkspacePlan(supabase, workspace.id)).entitlements.audit_log;
  const auditFilters = fullAudit ? parseAuditFilters(query) : {};
  const auditRecords =
    tab === "audit" && canAdmin(workspace.role)
      ? (
          await listAuditLog(
            supabase,
            workspace.id,
            before ? Number(before) || undefined : undefined,
            auditFilters,
          )
        ).filter(
          (r) => fullAudit || r.actorType === "staff" || r.action.startsWith("support."),
        )
      : null;
  const auditPeople =
    tab === "audit" && fullAudit && canAdmin(workspace.role)
      ? (await listTeam(supabase, workspace.id)).members.map((m) => ({
          id: m.userId,
          name: m.name || m.email,
        }))
      : [];
  const workspaceRow =
    tab === "workspace"
      ? (
          await supabase
            .from("workspaces")
            .select("response_retention_days, email_branding")
            .eq("id", workspace.id)
            .single()
        ).data
      : null;
  const retentionDays = workspaceRow?.response_retention_days ?? null;
  const workspaceEntitlements =
    tab === "workspace"
      ? (await getWorkspacePlan(supabase, workspace.id)).entitlements
      : null;

  // Custom code (P2 spec 7): owners and admins.
  const codeData =
    tab === "code" && canAdmin(workspace.role)
      ? await (async () => {
          const admin = createAdminClient();
          const [{ data: ws }, { data: domains }, plan, changes] = await Promise.all([
            admin
              .from("workspaces")
              .select("custom_code")
              .eq("id", workspace.id)
              .single(),
            admin
              .from("custom_domains")
              .select("hostname")
              .eq("workspace_id", workspace.id)
              .eq("status", "verified")
              .order("created_at")
              .limit(1),
            getWorkspacePlan(supabase, workspace.id),
            recentCodeChanges(admin, workspace.id, {
              type: "workspace",
              id: workspace.id,
            }),
          ]);
          return {
            code: readCustomCode(ws?.custom_code),
            domain: domains?.[0]?.hostname ?? null,
            allowed: plan.entitlements.custom_code,
            changes,
          };
        })()
      : null;
  const twoFactorEnabled = tab === "account" && !!(await verifiedTotpFactor(supabase));
  const twoFactor = {
    enabled: twoFactorEnabled,
    remaining: twoFactorEnabled
      ? await remainingRecoveryCodes(createAdminClient(), user.id)
      : 0,
  };

  const securityData =
    tab === "security" && canAdmin(workspace.role)
      ? await Promise.all([
          getSsoSettings(supabase, workspace.id),
          supabase.rpc("scim_status", { p_workspace_id: workspace.id }),
          getWorkspacePlan(supabase, workspace.id),
          workspaceSecurity(supabase, workspace.id),
        ])
      : null;

  // Back from Stripe Checkout: ask Stripe what happened before showing
  // the plan (the webhook does the same; whichever is first applies).
  if (
    tab === "plan" &&
    checkoutReturn === "stripe" &&
    checkoutSession &&
    canAdmin(workspace.role)
  ) {
    await syncStripeCheckout(createAdminClient(), checkoutSession, workspace.id).catch(
      () => false,
    );
  }
  // P1 spec 1: a client workspace's plan is its agency's; an agency's
  // usage is the total across its workspaces.
  const agencyFound =
    tab === "plan" && workspace.agencyId
      ? await agencyOf(createAdminClient(), workspace.id)
      : null;
  const managedBy =
    agencyFound?.kind === "client" && agencyFound.agency.status === "active"
      ? await workspaceManager(supabase, workspace.id)
      : null;
  const pooledUsage =
    agencyFound?.agency.status === "active"
      ? await pooledUsageNumbers(createAdminClient(), workspace.id)
      : null;
  // The open plan request, shown until staff settle it (bug list HF-14).
  const pendingRequest =
    tab === "plan" && canAdmin(workspace.role)
      ? await supabase
          .rpc("pending_plan_request", { p_workspace_id: workspace.id })
          .then(({ data }) => {
            const r = data as { plan_id: string; created_at: string } | null;
            return r
              ? {
                  planName: PLAN_NAMES[r.plan_id as keyof typeof PLAN_NAMES] ?? r.plan_id,
                  createdAt: r.created_at,
                }
              : null;
          })
      : null;
  const homeSlots =
    agencyFound?.kind === "agency_home" && agencyFound.agency.status === "active"
      ? await agencySlots(createAdminClient(), agencyFound.agency.id)
      : null;
  const planData =
    tab === "plan" && !managedBy
      ? await Promise.all([
          getWorkspacePlan(supabase, workspace.id),
          getUsage(supabase, workspace.id),
          canAdmin(workspace.role)
            ? supabase
                .from("billing_subscriptions")
                .select(
                  "provider, plan_id, billing_interval, status, current_period_end, cancel_at_period_end",
                )
                .eq("workspace_id", workspace.id)
                .in("status", ["active", "past_due", "pending"])
                .order("updated_at", { ascending: false })
                .limit(1)
                .maybeSingle()
            : Promise.resolve({ data: null }),
          supabase.rpc("public_plans"),
        ])
      : null;
  const providers =
    tab === "plan" && (await featureEnabled("checkout", workspace.id))
      ? billingProviders()
      : [];
  const currency = tab === "plan" ? await requestCurrency(wantedCurrency) : "USD";
  const gst = gstPercent();
  // On an agency's own sign-in address (white-label phase C) there's no
  // checkout, upgrade or pricing: the agency runs the plan.
  const onAppHost = (await currentAppHost()).onAppHost;
  const checkout =
    planData &&
    !onAppHost &&
    canAdmin(workspace.role) &&
    providers.length > 0 &&
    planData[0].planId !== "enterprise"
      ? {
          providers,
          currentPlanId: planData[0].planId,
          initialPlan: wantedPlan,
          initialInterval: wantedInterval as "month" | "year",
          currency,
          gst,
          current: planData[2].data
            ? {
                provider: planData[2].data.provider as "stripe" | "razorpay",
                planId: planData[2].data.plan_id,
                interval: planData[2].data.billing_interval as "month" | "year",
                status: planData[2].data.status as "pending" | "active" | "past_due",
                currentPeriodEnd: planData[2].data.current_period_end,
                cancelAtPeriodEnd: planData[2].data.cancel_at_period_end,
              }
            : null,
          plans: (planData[3].data ?? [])
            .filter((p) => p.id !== "free")
            .map((p) => ({
              id: p.id as "starter" | "pro" | "business",
              name: p.name,
              usd: { monthly: Number(p.monthly_usd), annual: Number(p.annual_usd) },
              inr: { monthly: Number(p.monthly_inr), annual: Number(p.annual_inr) },
            })),
        }
      : null;

  return (
    <div className="flex flex-col gap-[26px] max-md:gap-5">
      <h1 className="font-heading text-[38px] leading-none font-bold tracking-[-0.015em] max-md:sr-only sm:text-[56px] sm:tracking-[-0.015em]">
        Settings
      </h1>
      <nav
        aria-label="Settings sections"
        className="bg-silk max-w-full self-start rounded-full p-1 text-[14.5px] whitespace-nowrap max-md:hidden dark:bg-white/10"
      >
        <ScrollStrip className="no-scrollbar flex gap-0.5 overflow-x-auto">
          {tabs.map(([key, label]) => (
            <Link
              key={key}
              href={key === "account" ? "/settings" : `/settings?tab=${key}`}
              aria-current={tab === key ? "page" : undefined}
              className={cn(
                "fc-focus shrink-0 rounded-full px-4 py-1.5",
                tab === key
                  ? "bg-sumi font-bold text-white dark:text-[#17181c]"
                  : "text-ink-2 hover:bg-card hover:text-foreground",
              )}
            >
              {label}
            </Link>
          ))}
        </ScrollStrip>
      </nav>

      {connectError && (
        <p
          role="alert"
          className="rounded-lg border border-[var(--alert-error-border)] bg-[var(--alert-error-bg)] p-3 text-sm text-[var(--alert-error-fg)]"
        >
          {connectError === "expired"
            ? "That app connection took too long, or was finished in another browser, so nothing was connected. Start it again from where you began: a form's Integrations page, or Bookings for your calendar."
            : "That app couldn't be connected. Please try again."}
        </p>
      )}
      {phoneList ? (
        <SettingsPhoneList
          name={name}
          email={user.email ?? ""}
          plan={{
            name: phoneList[0].planName,
            free: phoneList[0].planId === "free",
            responses:
              phoneList[5]?.completedResponses ?? phoneList[1].completedResponses,
            responseLimit: phoneList[0].entitlements.responses_per_month,
            members: phoneList[1].members,
            memberLimit: phoneList[0].entitlements.members,
          }}
          members={phoneList[1].members}
          domains={phoneList[2].length}
          connections={
            (phoneList[3].data ?? []).filter((c) => c.status !== "invalid").length
          }
          showAdvanced={canAdmin(workspace.role)}
          managedBy={phoneList[4]?.agencyName ?? null}
          whiteLabel={showWhiteLabel ? phoneList[6]?.enabled === true : null}
        />
      ) : (
        <SettingsPhoneBack title={PHONE_TITLES[tab]} />
      )}
      <div className={cn("contents", phoneList && "max-md:hidden")}>
        {tab === "account" && (
          <AccountSettings name={name} email={user.email ?? ""} twoFactor={twoFactor} />
        )}

        {tab === "workspace" && (
          <WorkspaceSettings
            workspaceId={workspace.id}
            name={workspace.name}
            isOwner={workspace.role === "owner"}
          />
        )}
        {tab === "workspace" && workspaceEntitlements && (
          <EmailBrandingSettings
            workspaceId={workspace.id}
            initial={readEmailBranding(workspaceRow?.email_branding)}
            allowed={workspaceEntitlements.email_templates}
            isAdmin={canAdmin(workspace.role)}
          />
        )}
        {tab === "workspace" && (
          <RetentionSettings
            days={retentionDays}
            isAdmin={canAdmin(workspace.role)}
            lockedReason={
              workspaceEntitlements && !workspaceEntitlements.auto_deletion
                ? notOnPlanMessage("auto_deletion")
                : null
            }
          />
        )}
        {tab === "security" &&
          (securityData ? (
            <SecuritySettings
              security={securityData[3]}
              securityAllowed={securityData[2].entitlements.security_controls}
              sso={securityData[0]}
              ssoAllowed={securityData[2].entitlements.sso}
              scim={
                securityData[1].data?.[0]
                  ? {
                      prefix: securityData[1].data[0].prefix,
                      createdAt: securityData[1].data[0].created_at,
                      lastUsedAt: securityData[1].data[0].last_used_at,
                    }
                  : null
              }
              scimAllowed={securityData[2].entitlements.scim}
              appUrl={process.env.NEXT_PUBLIC_APP_URL ?? ""}
              supabaseUrl={process.env.NEXT_PUBLIC_SUPABASE_URL ?? ""}
            />
          ) : (
            <p className="text-muted-foreground text-sm">
              Only the owner and admins can see security settings.
            </p>
          ))}
        {tab === "code" &&
          (codeData ? (
            <CustomCodePanel
              scope="workspace"
              initial={codeData.code}
              save={saveWorkspaceCustomCodeAction}
              upgrade={codeData.allowed ? null : notOnPlanMessage("custom_code")}
              canManage
              domain={codeData.domain}
              changes={codeData.changes}
            />
          ) : (
            <p className="text-muted-foreground text-sm">
              Only the owner and admins can see custom code.
            </p>
          ))}
        {tab === "audit" && auditRecords && !fullAudit && (
          <div className="flex flex-col gap-1.5">
            <PlanLockNote feature="audit_log" reason={notOnPlanMessage("audit_log")} />
            <p className="text-muted-foreground text-sm">
              Changes made by Haikuform support are always shown here.
            </p>
          </div>
        )}
        {tab === "audit" &&
          (auditRecords ? (
            <AuditLog
              records={auditRecords}
              supportOnly={!fullAudit}
              filters={auditFilters}
              people={auditPeople}
              olderHref={
                auditRecords.length === 50
                  ? `/settings?${new URLSearchParams({
                      tab: "audit",
                      ...Object.fromEntries(
                        (["person", "action", "from", "to", "q"] as const)
                          .map((k) => [k, query[k]] as const)
                          .filter((e): e is [(typeof e)[0], string] => Boolean(e[1])),
                      ),
                      before: String(auditRecords[auditRecords.length - 1].id),
                    })}`
                  : null
              }
            />
          ) : (
            <p className="text-muted-foreground text-sm">
              Only owners and admins can see the audit log.
            </p>
          ))}

        {tab === "plan" && managedBy && (
          <ManagedPlan
            agencyName={managedBy.agencyName}
            supportEmail={managedBy.supportEmail}
            agencyTeam={workspace.viaAgency}
          />
        )}
        {planData && homeSlots && (
          <div className="border-border bg-card mb-4 flex flex-wrap items-center gap-3 rounded-lg border p-4">
            <span className="flex min-w-0 flex-1 flex-col">
              <b className="text-[15px]">
                {homeSlots.used} of {homeSlots.allowed} client workspaces used
              </b>
              <span className="text-muted-foreground text-[13px]">
                {homeSlots.extra > 0 ? `${homeSlots.extra} extra bought. ` : ""}
                The numbers below are shared by all of your workspaces.
              </span>
            </span>
            <Link href="/clients" className="fc-focus text-primary text-[14px] font-bold">
              Manage clients and slots
            </Link>
          </div>
        )}
        {planData && (
          <PlanUsage
            plan={planData[0]}
            usage={pooledUsage ? { ...planData[1], ...pooledUsage } : planData[1]}
            aiAvailable={aiConfigured()}
            checkout={checkout}
            upgradeCurrency={currency}
            initialPlan={wantedPlan}
            initialInterval={wantedInterval as "month" | "year"}
            justPaid={checkoutReturn === "stripe" && planData[0].planId !== "free"}
            onAppHost={onAppHost}
            pendingRequest={pendingRequest}
            upgradeOptions={
              // Every other public plan, bigger or smaller (bug list HF-13).
              !onAppHost &&
              canAdmin(workspace.role) &&
              PUBLIC_PLAN_IDS.includes(planData[0].planId as never)
                ? PUBLIC_PLAN_IDS.filter((id) => id !== planData[0].planId).map((id) => {
                    // The same numbers as Pricing (P0-2): the plans table first.
                    const row = (planData[3].data ?? []).find((p) => p.id === id);
                    return {
                      id,
                      direction:
                        PUBLIC_PLAN_IDS.indexOf(id) >
                        PUBLIC_PLAN_IDS.indexOf(planData[0].planId as never)
                          ? ("up" as const)
                          : ("down" as const),
                      name: row?.name ?? PLAN_NAMES[id],
                      monthly: row ? Number(row.monthly_usd) : PLAN_PRICES[id].monthly,
                      annual: row ? Number(row.annual_usd) : PLAN_PRICES[id].annual,
                      monthlyInr: row
                        ? Number(row.monthly_inr)
                        : PLAN_PRICES_INR[id].monthly,
                      annualInr: row
                        ? Number(row.annual_inr)
                        : PLAN_PRICES_INR[id].annual,
                    };
                  })
                : []
            }
          />
        )}

        {connectionData && (
          <ConnectionSettings
            stripe={connectionData[0].data?.find((c) => c.provider === "stripe") ?? null}
            hubspot={
              connectionData[0].data?.find((c) => c.provider === "hubspot") ?? null
            }
            razorpay={
              connectionData[0].data?.find((c) => c.provider === "razorpay") ?? null
            }
            payments={connectionData[1].entitlements.payments}
            crm={connectionData[1].entitlements.business_apps}
            isAdmin={canAdmin(workspace.role)}
            stripeAccount={connectionData[3]}
            usage={connectionData[2]}
            stripeConnect={stripeConnectConfig() !== null}
            connectResult={stripeConnectResult ?? null}
            stripeWebhookUrl={`${process.env.NEXT_PUBLIC_APP_URL ?? ""}/api/payments/stripe/${workspace.id}`}
            razorpayWebhookUrl={`${process.env.NEXT_PUBLIC_APP_URL ?? ""}/api/payments/razorpay/${workspace.id}`}
          />
        )}

        {connectionData && (
          <ConnectedAccounts
            connections={connectionData[4]}
            isAdmin={canAdmin(workspace.role)}
          />
        )}

        {connectionData && connectionData[1].entitlements.payments && (
          <TestPaymentKeys
            stripe={
              connectionData[0].data?.find((c) => c.provider === "stripe_test") ?? null
            }
            razorpay={
              connectionData[0].data?.find((c) => c.provider === "razorpay_test") ?? null
            }
            isAdmin={canAdmin(workspace.role)}
          />
        )}

        {tab === "white-label" && whiteLabelLocked && (
          <SettingsSection
            title="White-label"
            description="Your own product name, logo, sign-in address and email domain, with no Haikuform anywhere your clients look."
            last
          >
            <PlanLockNote feature="white_label" />
          </SettingsSection>
        )}
        {tab === "white-label" && whiteLabelData && (
          <WhiteLabelSettings
            initial={whiteLabelData.settings}
            workspaceId={workspace.id}
            workspaceName={workspace.name}
            agencyName={whiteLabelData.agencyName}
            isHome={workspace.kind === "agency_home"}
            customHost={whiteLabelData.customHost}
            appHost={appHostName()}
            emailFrom={whiteLabelData.emailFrom}
            clientLogin={whiteLabelData.login}
          />
        )}
        {tab === "white-label" && whiteLabelData && (
          <WhiteLabelClientLogin
            login={whiteLabelData.login}
            isHome={workspace.kind === "agency_home"}
            productName={
              whiteLabelData.settings?.productName ??
              defaultProductName(whiteLabelData.agencyName)
            }
            agencyName={whiteLabelData.agencyName}
            enabled={!!whiteLabelData.settings?.enabled}
          />
        )}
        {tab === "white-label" && whiteLabelData && (
          <WhiteLabelEmailDomain
            own={whiteLabelData.own}
            shared={whiteLabelData.shared}
            isHome={workspace.kind === "agency_home"}
            senderName={whiteLabelData.senderName}
            ownSender={whiteLabelData.ownSender}
            agencyName={whiteLabelData.agencyName}
            health={whiteLabelData.health}
            configured={!!process.env.RESEND_API_KEY}
          />
        )}

        {tab === "email" &&
          (smtpData ? (
            <SmtpSettings
              data={smtpData}
              canManage={canAdmin(workspace.role)}
              memberEmail={user.email ?? ""}
            />
          ) : (
            <p className="text-muted-foreground text-sm">
              Only the owner and admins can see email sending.
            </p>
          ))}

        {tab === "portal" && portalData && (
          <PortalSettings
            data={portalData}
            canManage={canAdmin(workspace.role)}
            workspaceName={workspace.name}
          />
        )}

        {tab === "api" && (
          <ApiKeySettings
            keys={apiData?.[0] ?? []}
            allowed={apiData?.[1].entitlements.api_access ?? false}
            isAdmin={canAdmin(workspace.role)}
            appUrl={process.env.NEXT_PUBLIC_APP_URL ?? ""}
            agencyHome={workspace.kind === "agency_home"}
          />
        )}
        {tab === "api" && apiData && (
          <ApiUsage
            entitlements={apiData[1].entitlements}
            usage={
              (apiData[2].data as { ok?: boolean } | null)?.ok
                ? (apiData[2].data as unknown as ApiUsageSummary)
                : null
            }
          />
        )}

        {domainData && (
          <DomainSettings
            domains={domainData[0].map((d) => ({
              id: d.id,
              hostname: d.hostname,
              status: d.status,
              defaultFormId: d.defaultFormId,
              lastError: d.lastError,
              dns: dnsInstructions(d),
            }))}
            forms={domainData[1].map((f) => ({ id: f.id, title: f.title }))}
            isAdmin={canAdmin(workspace.role)}
            limit={domainData[2].entitlements.custom_domains}
            autoConnect={customDomainsServing()}
          />
        )}

        {team && (
          <TeamSettings
            members={team[0].members}
            invitations={team[0].invitations}
            currentUserId={user.id}
            myRole={workspace.role}
            seatLimit={team[1].entitlements.members}
          />
        )}
      </div>
    </div>
  );
}

/** Haikuform's own host, where forms live without a custom domain. */
function appHostName(): string {
  try {
    return new URL(process.env.NEXT_PUBLIC_APP_URL ?? "").host || "haikuform.com";
  } catch {
    return "haikuform.com";
  }
}
