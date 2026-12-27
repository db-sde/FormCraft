import { getViewer } from "@/lib/time/viewer-server";
import type { Metadata } from "next";
import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { adminCall, requireStaff } from "@/lib/admin/staff";
import { requestNow } from "@/lib/time/now";
import { trialDaysLeft, trialLeft } from "@/lib/admin/format";
import {
  count,
  formsBreakdown,
  planName,
  planTone,
  workspaceStatus,
} from "@/lib/admin/format";
import { megabytes, type Values } from "@/lib/admin/entitlements";
import { customerSentence, type CustomerEvent } from "@/lib/admin/customer-events";
import {
  actionLabel,
  decisionNote,
  outcome,
  requestDiff,
  requestTitle,
} from "@/lib/admin/requests";
import { AdminTime } from "@/components/admin/admin-time";
import {
  Card,
  Diff,
  Empty,
  PageHead,
  Pagination,
  Pill,
  SectionTitle,
  StatTile,
  UnderlineTabs,
  buttonClass,
  td,
  th,
  stack,
} from "@/components/admin/ui";
import { cn } from "cn";
import { PlanChange, type PlanOption } from "./plan-change";
import { CopyId, StatusActions } from "./status-actions";
import { EndTrial } from "./end-trial";

type Profile = {
  workspace: {
    id: string;
    name: string;
    slug: string;
    created_at: string;
    plan_id: string;
    overrides: Values;
    status: string;
    status_message: string | null;
    status_changed_at: string | null;
  };
  plan: { id: string; name: string; entitlements: Values } | null;
  members: {
    email: string;
    role: string;
    joined_at: string;
    last_sign_in_at: string | null;
    second_factor: boolean;
  }[];
  usage: Record<string, number>;
  counts: {
    forms: number;
    live_forms: number;
    /** Of live_forms (migration 175); missing before it runs. */
    paused_forms?: number;
    closed_forms?: number;
    responses: number;
    responses_30d: number;
    storage_bytes: number;
  };
  integrations: {
    webhooks: Record<string, number>;
    connections: string[];
    custom_domains: string[];
  };
};

type AgencyInfo = {
  kind?: string;
  archived_at?: string | null;
  agency: {
    id: string;
    name: string;
    status: string;
    home_workspace_id: string;
    extra_slots: number;
    used: number;
    allowed: number;
  } | null;
};

type Trial = {
  paying: boolean;
  trial: {
    ends_at: string;
    return_plan_id: string;
    return_plan_name: string | null;
  } | null;
};

/** Activity entries on one page of the Activity tab (CD-7). */
const ACTIVITY_PAGE = 25;
/** How many the overview shows. */
const RECENT = 6;

type WorkspaceRequest = {
  id: string;
  action: string;
  status: string;
  payload: Record<string, unknown>;
  reason: string;
  requested_at: string;
  requested_by_name: string | null;
  decided_by_name: string | null;
  decided_at: string | null;
  decision_note: string | null;
  emergency: boolean;
};

const UUID = /^[0-9a-f-]{36}$/i;

/** One read of the profile for the tab title and the page (opening it
 * is recorded, so not twice). */
const loadProfile = cache((id: string) =>
  adminCall<Profile>("admin_customer_profile", { p_workspace_id: id }),
);

/** The tab says which customer, not "Customer" (CD-1). */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  if (!UUID.test(id)) return { title: "Customer" };
  await requireStaff("customers.read");
  const profile = await loadProfile(id);
  return { title: profile.ok ? profile.workspace.name : "Customer" };
}

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "plan", label: "Plan and limits" },
  { id: "activity", label: "Activity" },
  { id: "team", label: "Team" },
] as const;

const APP_NAME: Record<string, string> = {
  webhook: "Webhook",
  n8n: "n8n",
  slack: "Slack",
  stripe: "Stripe",
  razorpay: "Razorpay",
  google_sheets: "Google Sheets",
  airtable: "Airtable",
  hubspot: "HubSpot",
  notion: "Notion",
};

function over(used: number, limit: number | null | undefined): string | null {
  if (limit === null || limit === undefined || limit <= 0 || used <= limit) return null;
  return `over by ${Math.round(((used - limit) / limit) * 100)}%`;
}

/** One customer (admin handoff §5.3). No answers, files or secrets;
 * opening it is recorded in the audit trail, and shown in the customer's
 * own audit log (P2 spec 13, once an hour). */
export default async function CustomerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; page?: string }>;
}) {
  const { staff } = await requireStaff("customers.read");
  const { id } = await params;
  const { tab: rawTab, page: rawPage } = await searchParams;
  if (!UUID.test(id)) notFound();
  const tab = TABS.some((t) => t.id === rawTab) ? rawTab! : "overview";
  const page = Math.max(1, Number.parseInt(rawPage ?? "1", 10) || 1);
  const can = (p: Parameters<typeof staff.permissions.includes>[0]) =>
    staff.permissions.includes(p);
  const [profile, plans, history, activity, trialInfo, agencyInfo] = await Promise.all([
    loadProfile(id),
    can("plans.read") ? adminCall<{ plans: PlanOption[] }>("admin_list_plans") : null,
    adminCall<{ requests: WorkspaceRequest[] }>("admin_workspace_requests", {
      p_workspace_id: id,
    }),
    adminCall<{ activity: CustomerEvent[]; total: number }>("admin_customer_activity", {
      p_workspace_id: id,
      p_limit: tab === "activity" ? ACTIVITY_PAGE : RECENT,
      p_offset: tab === "activity" ? (page - 1) * ACTIVITY_PAGE : 0,
    }),
    adminCall<Trial>("admin_workspace_trial", { p_workspace_id: id }),
    adminCall<AgencyInfo>("admin_workspace_agency", { p_workspace_id: id }),
  ]);
  const agency = agencyInfo.ok ? agencyInfo : null;
  if (!profile.ok) notFound();
  const { workspace: w, counts, integrations } = profile;
  const effective: Values = {
    ...(profile.plan?.entitlements ?? {}),
    ...(w.overrides ?? {}),
  };
  const status = workspaceStatus(w.status);
  const owner = profile.members.find((m) => m.role === "owner");
  const responsesMonth = Number(profile.usage.completed_responses ?? 0);
  const responseLimit = effective.responses_per_month as number | null | undefined;
  const memberLimit = effective.members as number | null | undefined;
  const storageLimit = effective.storage_mb as number | null | undefined;
  const storageMb = Number(counts.storage_bytes) / 1_000_000;
  const requests = history.ok ? history.requests : [];
  const events = activity.ok ? activity.activity : [];
  const activityTotal = activity.ok ? Number(activity.total ?? events.length) : 0;
  const apps = [
    ...Object.entries(integrations.webhooks).map(
      ([kind, n]) => `${APP_NAME[kind] ?? kind}${n > 1 ? ` (${n})` : ""}`,
    ),
    ...integrations.connections.map((c) => APP_NAME[c] ?? c),
  ];
  const tabHref = (t: string) =>
    t === "overview" ? `/admin/customers/${id}` : `/admin/customers/${id}?tab=${t}`;
  const planText = planName(w.plan_id, profile.plan?.name);
  const trial = trialInfo.ok ? trialInfo.trial : null;
  const paying = trialInfo.ok ? trialInfo.paying : false;
  const daysLeft = trial
    ? trialDaysLeft(trial.ends_at, requestNow(), (await getViewer()).timeZone)
    : 0;

  const activityList = (limit: number) =>
    events.length === 0 ? (
      <Empty>
        {activityTotal > 0
          ? "Nothing on this page. Go back to the first page."
          : "No activity recorded yet."}
      </Empty>
    ) : (
      <ul className="flex flex-col">
        {events.slice(0, limit).map((e, i) => {
          const s = customerSentence(e);
          return (
            <li
              key={`${e.at}-${i}`}
              className="grid grid-cols-[150px_minmax(0,1fr)] gap-3 border-b border-[#E6E3DD] py-2.5 text-sm last:border-b-0 max-sm:grid-cols-1 max-sm:gap-0.5"
            >
              <span className="text-[#5E626B]">
                <AdminTime iso={e.at} mode="day" />
              </span>
              <span className="[overflow-wrap:anywhere]">
                <b className="font-medium">{s.actor}</b> {s.text}
              </span>
            </li>
          );
        })}
      </ul>
    );

  return (
    <>
      <PageHead
        crumbs={[{ href: "/admin/customers", label: "Customers" }, { label: w.name }]}
        title={
          <span className="flex items-center gap-4">
            <span
              aria-hidden
              className="grid size-14 shrink-0 place-items-center rounded-[14px] bg-[#E3EAF3] text-2xl font-bold text-[#1E3A5F]"
            >
              {w.name.trim().charAt(0).toUpperCase() || "?"}
            </span>
            <span className="min-w-0 [overflow-wrap:anywhere]">{w.name}</span>
          </span>
        }
        subtitle={
          <span className="flex flex-wrap items-center gap-2 text-sm">
            <Pill tone={trial ? "info" : planTone(w.plan_id)}>
              {trial ? `${planText} trial` : planText}
            </Pill>
            <Pill tone={status.tone}>{status.label}</Pill>
            <span>Owner: {owner?.email ?? "none"}</span>
            <span aria-hidden>·</span>
            <span>
              Customer since <AdminTime iso={w.created_at} mode="date" />
            </span>
          </span>
        }
        actions={
          <>
            <CopyId id={w.id} />
            {can("audit.read") && (
              <Link href={`/admin/audit?workspace=${w.id}`} className={buttonClass()}>
                View in audit trail
              </Link>
            )}
            {can("responses.read") && (
              <Link href={`/admin/customers/${w.id}/responses`} className={buttonClass()}>
                Responses…
              </Link>
            )}
          </>
        }
      />

      {w.status !== "active" && (
        <div
          role="note"
          className="rounded-[12px] border border-[#B42318] bg-[#FEF5F3] px-[18px] py-3.5 text-sm"
        >
          <b>{status.label}</b>
          {w.status_changed_at && (
            <>
              {" "}
              since <AdminTime iso={w.status_changed_at} mode="day" />
            </>
          )}
          .{w.status_message && <> Told the customer: “{w.status_message}”</>}
        </div>
      )}

      {agency?.agency && (
        <div
          role="note"
          className="rounded-[12px] border border-[#1E3A5F] bg-[#EEF3F9] px-[18px] py-3.5 text-sm"
        >
          {agency.kind === "agency_home" ? (
            <>
              <b>Agency: {agency.agency.name}</b> ({agency.agency.status}).{" "}
              {agency.agency.used} of {agency.agency.allowed} client workspaces used
              {agency.agency.extra_slots > 0
                ? `, ${agency.agency.extra_slots} extra bought`
                : ""}
              . Limits are shared across its workspaces. More slots: a plan override of
              &ldquo;Client workspaces included&rdquo;.
            </>
          ) : (
            <>
              <b>Client workspace</b> of{" "}
              <a
                href={`/admin/customers/${agency.agency.home_workspace_id}`}
                className="underline underline-offset-2"
              >
                {agency.agency.name}
              </a>
              {agency.archived_at ? " (archived: read-only, forms closed)" : ""}. It runs
              on the agency&apos;s plan and shares its limits.
            </>
          )}
        </div>
      )}

      {trial && (
        <div
          role="note"
          className="rounded-[12px] border border-[#1E3A5F] bg-[#EEF3F9] px-[18px] py-3.5 text-sm"
        >
          <b>{trialLeft(daysLeft)}</b> on {planText}, until{" "}
          <AdminTime iso={trial.ends_at} mode="day" />.{" "}
          {paying
            ? "They've started paying, so they keep this plan."
            : `Then they go back to ${planName(trial.return_plan_id, trial.return_plan_name ?? undefined)}, unless they start paying first.`}
          {/* Ending it early is a plan change back, approved like any
              other (PL-11). */}
          {!paying && can("plans.change") && trial.return_plan_id !== w.plan_id && (
            <span className="mt-2 block">
              <EndTrial
                workspaceId={w.id}
                name={w.name}
                backTo={planName(
                  trial.return_plan_id,
                  trial.return_plan_name ?? undefined,
                )}
              />
            </span>
          )}
        </div>
      )}

      <section aria-label="At a glance" className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <StatTile
          label="Forms"
          value={count(counts.forms)}
          sub={formsBreakdown(counts)}
        />
        <StatTile
          label="Responses this month"
          value={count(responsesMonth)}
          sub={
            responseLimit === null || responseLimit === undefined
              ? "No monthly limit"
              : `Of ${count(responseLimit)} included${over(responsesMonth, responseLimit) ? `: ${over(responsesMonth, responseLimit)}` : ""}`
          }
          subTone={over(responsesMonth, responseLimit) ? "bad" : "muted"}
        />
        <StatTile
          label="Team members"
          value={count(profile.members.length)}
          sub={
            memberLimit === null || memberLimit === undefined
              ? `No limit on ${planText}`
              : `Limit is ${count(memberLimit)} on ${planText}${profile.members.length > memberLimit ? ": over" : ""}`
          }
          subTone={
            memberLimit != null && profile.members.length > memberLimit ? "bad" : "muted"
          }
        />
        <StatTile
          label="File storage"
          value={megabytes(Math.round(storageMb * 10) / 10)}
          sub={
            storageLimit === null || storageLimit === undefined
              ? "No storage limit"
              : `Of ${megabytes(storageLimit)}${over(storageMb, storageLimit) ? `: ${over(storageMb, storageLimit)}` : ""}`
          }
          subTone={over(storageMb, storageLimit) ? "bad" : "muted"}
        />
      </section>

      <UnderlineTabs
        label="Customer sections"
        items={TABS.map((t) => ({
          href: tabHref(t.id),
          label: t.label,
          short: t.id === "plan" ? "Plan" : undefined,
          on: tab === t.id,
        }))}
      />

      {tab === "overview" && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card as="section" aria-labelledby="recent" className="flex flex-col gap-2 p-5">
            <SectionTitle id="recent" className="text-base">
              Recent activity
            </SectionTitle>
            {activityList(RECENT)}
            {activityTotal > RECENT && (
              <Link
                href={tabHref("activity")}
                className="hk-focus self-start rounded-xs text-sm font-bold underline"
              >
                All activity
              </Link>
            )}
          </Card>
          <Card as="section" aria-labelledby="apps" className="flex flex-col gap-3 p-5">
            <SectionTitle id="apps" className="text-base">
              Connected apps
            </SectionTitle>
            {apps.length === 0 ? (
              <p className="text-sm text-[#5E626B]">No apps or webhooks connected.</p>
            ) : (
              <ul className="flex flex-wrap gap-2">
                {apps.map((a) => (
                  <li
                    key={a}
                    className="flex min-h-10 items-center gap-2 rounded-full border border-[#E6E3DD] px-3.5 text-sm font-medium"
                  >
                    <span aria-hidden className="size-2.5 rounded-full bg-[#1A6B43]" />
                    {a}
                  </li>
                ))}
              </ul>
            )}
            {integrations.custom_domains.length > 0 && (
              <p className="text-sm text-[#3D4048]">
                Custom domains: {integrations.custom_domains.join(", ")}
              </p>
            )}
          </Card>
        </div>
      )}

      {tab === "plan" &&
        (can("plans.change") && plans?.ok ? (
          <PlanChange
            workspaceId={w.id}
            plans={plans.plans}
            currentPlan={w.plan_id}
            now={effective}
            onTrial={trial !== null}
            paying={paying}
          />
        ) : (
          <Card className="p-5 text-sm text-[#3D4048]">
            {can("plans.change")
              ? "Couldn't load the plans. Refresh to try again."
              : `This workspace is on ${planText}. Your role can't change plans.`}
          </Card>
        ))}

      {(tab === "plan" || tab === "activity") && requests.length > 0 && (
        <Card as="section" aria-labelledby="requests" className="flex flex-col gap-2 p-5">
          <SectionTitle id="requests" className="text-base">
            Change requests
          </SectionTitle>
          <ul className="flex flex-col">
            {requests.map((r) => {
              const o = outcome(r);
              const req = {
                ...r,
                target_type: "workspace",
                target_id: w.id,
                context: { target_name: w.name },
              };
              return (
                <li
                  key={r.id}
                  className="flex flex-col gap-1.5 border-b border-[#E6E3DD] py-3 last:border-b-0"
                >
                  <span className="flex flex-wrap items-center gap-2 text-sm">
                    <b>{requestTitle(req)}</b>
                    <Pill tone={r.status === "pending" ? "warn" : o.tone}>
                      {r.status === "pending" ? "Waiting for approval" : o.label}
                    </Pill>
                    <span className="text-[#5E626B]">
                      <AdminTime iso={r.requested_at} mode="day" />
                    </span>
                  </span>
                  <Diff rows={requestDiff(req)} className="max-w-xl" />
                  <span className="text-[13px] [overflow-wrap:anywhere] text-[#5E626B]">
                    {actionLabel(r.action)} asked by {r.requested_by_name ?? "a teammate"}
                    : “{r.reason}”
                    {r.decision_note ? ` · Note: “${decisionNote(r.decision_note)}”` : ""}
                  </span>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {tab === "activity" && (
        <Card
          as="section"
          aria-labelledby="all-activity"
          className="flex flex-col gap-2 p-5"
        >
          <SectionTitle id="all-activity" className="text-base">
            Activity
          </SectionTitle>
          {activityList(ACTIVITY_PAGE)}
          {activityTotal > ACTIVITY_PAGE && (
            <div className="-mx-5 -mb-5 border-t border-[#E6E3DD]">
              <Pagination
                from={events.length ? (page - 1) * ACTIVITY_PAGE + 1 : 0}
                to={Math.min(activityTotal, (page - 1) * ACTIVITY_PAGE + events.length)}
                total={activityTotal}
                noun="entries"
                prevHref={
                  page > 1
                    ? `${tabHref("activity")}${page > 2 ? `&page=${page - 1}` : ""}`
                    : null
                }
                nextHref={
                  page * ACTIVITY_PAGE < activityTotal
                    ? `${tabHref("activity")}&page=${page + 1}`
                    : null
                }
              />
            </div>
          )}
        </Card>
      )}

      {tab === "team" && (
        <Card as="section" aria-labelledby="team" className="overflow-hidden">
          <SectionTitle id="team" className="px-5 pt-5 pb-2 text-base">
            Team ({profile.members.length})
          </SectionTitle>
          <div className="overflow-x-auto">
            <table className={cn("w-full min-w-[560px] border-collapse", stack.table)}>
              <thead className={stack.head}>
                <tr>
                  <th className={th}>Email</th>
                  <th className={th}>Role</th>
                  <th className={th}>Two-factor</th>
                  <th className={th}>Last sign-in</th>
                </tr>
              </thead>
              <tbody className={stack.body}>
                {profile.members.map((m) => (
                  <tr key={m.email} className={stack.row}>
                    <td
                      className={cn(
                        td,
                        stack.cell,
                        "font-medium [overflow-wrap:anywhere] max-[820px]:col-span-2",
                      )}
                    >
                      {m.email}
                    </td>
                    <td className={cn(td, stack.cell, "max-[820px]:text-[13px]")}>
                      {m.role.charAt(0).toUpperCase() + m.role.slice(1)}
                    </td>
                    <td className={cn(td, stack.cell)}>
                      <Pill tone={m.second_factor ? "good" : "neutral"}>
                        <span className="min-[820px]:hidden">Two-factor&nbsp;</span>
                        {m.second_factor ? "On" : "Off"}
                      </Pill>
                    </td>
                    <td
                      className={cn(
                        td,
                        stack.cell,
                        stack.full,
                        "max-[820px]:text-[13px]",
                      )}
                    >
                      <span className={stack.label}>Last sign-in </span>
                      {m.last_sign_in_at ? (
                        <AdminTime iso={m.last_sign_in_at} />
                      ) : (
                        "Never"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {can("customers.status") && (
        <StatusActions
          workspaceId={w.id}
          name={w.name}
          status={w.status}
          liveForms={counts.live_forms}
          members={profile.members.length}
        />
      )}
    </>
  );
}
