import type { Metadata } from "next";
import Link from "next/link";
import { adminCall, requireStaff } from "@/lib/admin/staff";
import { count, planName, planTone, workspaceStatus } from "@/lib/admin/format";
import { megabytes } from "@/lib/admin/entitlements";
import { BarChart } from "@/components/admin/bar-chart";
import {
  Card,
  Empty,
  PageHead,
  Pill,
  SectionTitle,
  StatTile,
  ViewTabs,
  num,
  stack,
  td,
  th,
} from "@/components/admin/ui";
import { cn } from "cn";
import { PLAN_ENTITLEMENTS, type PlanId } from "@/domains/billing/catalog";

/** The plan's fair-use response level (pricing doc), or null. Responses
 * are never refused; above it, Haikuform may suggest a bigger plan. */
function fairUse(planId: string): number | null {
  const plan = PLAN_ENTITLEMENTS[planId as PlanId];
  return plan ? plan.responses_per_month : null;
}

export const metadata: Metadata = { title: "Usage" };

const TIERS = ["free", "starter", "pro", "business", "agency", "enterprise"];
const tierOf = (plan: string) => {
  const i = TIERS.indexOf(plan);
  return i < 0 ? TIERS.length : i;
};

type Overview = {
  /** The database's date (UTC): the charts end on it. */
  today: string;
  totals: Record<
    "workspaces" | "users" | "forms" | "live_forms" | "responses",
    number
  > & {
    /** Agency clients, counted apart (bug list HF-92). */
    client_workspaces?: number;
  };
  active: Record<"7d" | "30d", { users: number; workspaces: number }>;
  signups_by_day: { day: string; count: number }[];
  submissions_by_day: { day: string; count: number }[];
  adoption: Record<string, number>;
  plans: Record<string, number>;
  statuses: Record<string, number>;
};

type Heavy = {
  id: string;
  name: string;
  plan_id: string;
  status: string;
  /** "client": an agency's client workspace (migration 177). */
  kind?: string;
  responses: number;
  ai_credits: number;
  storage: number;
  forms: number;
};

const ADOPTION_LABEL: Record<string, string> = {
  webhooks: "Webhooks",
  n8n: "n8n",
  slack: "Slack",
  apps: "Apps (CRM, Notion…)",
  sheets: "Google Sheets",
  payments: "Payments",
  custom_domains: "Custom domains",
  api_keys: "API keys",
  sso: "Single sign-on",
  bookings: "Bookings",
  experiments: "A/B tests",
  // Workspaces that spent AI credits this month: not the AI page's call count.
  ai_this_month: "Spent AI credits this month",
};

/** The last 30 days, missing days as zero, ending on the database's day. */
function last30(data: { day: string; count: number }[], today: string) {
  const byDay = new Map(data.map((d) => [d.day, Number(d.count)]));
  return Array.from({ length: 30 }, (_, i) => {
    const day = new Date(Date.parse(`${today}T00:00:00Z`) - (29 - i) * 86_400_000)
      .toISOString()
      .slice(0, 10);
    return { day, value: byDay.get(day) ?? 0 };
  });
}

function Breakdown({
  id,
  title,
  rows,
}: {
  id: string;
  title: string;
  rows: [React.ReactNode, number, string][];
}) {
  return (
    <Card as="section" aria-labelledby={id} className="flex flex-col gap-2 p-5">
      <SectionTitle id={id} className="text-base">
        {title}
      </SectionTitle>
      <ul className="flex flex-col text-sm">
        {rows.map(([label, n, key]) => (
          <li
            key={key}
            className="flex items-center justify-between gap-3 border-b border-[#E6E3DD] py-2 last:border-b-0"
          >
            <span>{label}</span>
            <b className="tabular-nums">{count(n)}</b>
          </li>
        ))}
      </ul>
    </Card>
  );
}

type IntegrationRequests = {
  by_service: {
    service: string;
    requests: number;
    workspaces: number;
    last_at: string;
  }[];
  recent: {
    id: string;
    service: string;
    details: string | null;
    created_at: string;
    workspace_id: string;
    workspace_name: string;
  }[];
};

const SORTS = [
  ["responses", "Responses"],
  ["ai_credits", "AI credits"],
  ["storage", "Storage"],
  ["forms", "Forms"],
] as const;

/** Usage (admin handoff §6 Usage): totals, 30-day charts with axes and
 * dates, adoption and the heaviest workspaces, from the real tables. */
export default async function UsagePage({
  searchParams,
}: {
  searchParams: Promise<{ sort?: string }>;
}) {
  await requireStaff("ops.read");
  const { sort: rawSort } = await searchParams;
  const sort = SORTS.some(([k]) => k === rawSort) ? rawSort! : "responses";
  const [overview, heavy, requests] = await Promise.all([
    adminCall<Overview>("admin_usage_overview"),
    adminCall<{ workspaces: Heavy[] }>("admin_resource_usage", {
      p_sort: sort,
      p_limit: 25,
    }),
    // "Ask for an integration" on the catalogue (P2 spec 1).
    adminCall<IntegrationRequests>("admin_integration_requests", { p_days: 90 }),
  ]);
  if (!overview.ok)
    return (
      <>
        <PageHead title="Usage" />
        <Card>
          <Empty>Couldn&apos;t load usage. Refresh to try again.</Empty>
        </Card>
      </>
    );
  const t = overview.totals;
  const a = overview.active;
  const submissions = last30(overview.submissions_by_day, overview.today);
  const signups = last30(overview.signups_by_day, overview.today);
  const sum = (d: { value: number }[]) => d.reduce((n, x) => n + x.value, 0);
  return (
    <>
      <PageHead
        crumbs={[{ label: "Platform" }, { label: "Usage" }]}
        title="Usage"
        subtitle="Counted from the live tables, ending today."
      />
      <section aria-label="Totals" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <StatTile
          label="Workspaces"
          value={count(t.workspaces)}
          sub={`${count(t.users)} users${t.client_workspaces ? `, plus ${count(t.client_workspaces)} agency client workspaces` : ""}`}
        />
        <StatTile
          label="Forms"
          value={count(t.forms)}
          sub={`${count(t.live_forms)} live`}
        />
        <StatTile label="Responses, all time" value={count(t.responses)} />
        <StatTile
          label="Active workspaces"
          value={count(a["7d"].workspaces)}
          sub={`This week · ${count(a["30d"].workspaces)} this month`}
        />
      </section>
      <p className="text-[13px] text-[#5E626B]">
        Active users: {count(a["7d"].users)} signed in this week, {count(a["30d"].users)}{" "}
        this month. A workspace is active when it received a response, changed a form or
        had a member sign in.
      </p>
      <section className="grid gap-4 lg:grid-cols-2">
        <Card as="figure" className="flex flex-col gap-3 p-5">
          <figcaption className="flex flex-wrap items-baseline justify-between gap-2">
            <b>Responses per day</b>
            <span className="text-[13px] text-[#5E626B]">
              {count(sum(submissions))} in 30 days
            </span>
          </figcaption>
          <BarChart
            data={submissions}
            label="Responses per day, last 30 days"
            units={["response", "responses"]}
          />
        </Card>
        <Card as="figure" className="flex flex-col gap-3 p-5">
          <figcaption className="flex flex-wrap items-baseline justify-between gap-2">
            <b>Sign-ups per day</b>
            <span className="text-[13px] text-[#5E626B]">
              {count(sum(signups))} in 30 days
            </span>
          </figcaption>
          <BarChart
            data={signups}
            label="Sign-ups per day, last 30 days"
            units={["sign-up", "sign-ups"]}
          />
        </Card>
      </section>
      <section className="grid gap-4 lg:grid-cols-3">
        <Breakdown
          id="adoption"
          title="Feature adoption (workspaces)"
          rows={Object.entries(overview.adoption).map(([k, n]) => [
            ADOPTION_LABEL[k] ?? k,
            n,
            k,
          ])}
        />
        <Breakdown
          id="by-plan"
          title="Workspaces by plan"
          // By tier, cheapest first (bug list HF-92).
          rows={Object.entries(overview.plans)
            .sort(([a], [b]) => tierOf(a) - tierOf(b))
            .map(([k, n]) => [
              <Pill key={k} tone={planTone(k)}>
                {planName(k)}
              </Pill>,
              n,
              k,
            ])}
        />
        <Breakdown
          id="by-status"
          title="Workspaces by status"
          rows={Object.entries(overview.statuses).map(([k, n]) => {
            const s = workspaceStatus(k);
            return [
              <Pill key={k} tone={s.tone}>
                {s.label}
              </Pill>,
              n,
              k,
            ];
          })}
        />
      </section>
      <Card as="section" aria-labelledby="heaviest" className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5 pb-3">
          <SectionTitle id="heaviest">Heaviest workspaces this month</SectionTitle>
          <ViewTabs
            label="Sort by"
            items={SORTS.map(([key, label]) => ({
              href: key === "responses" ? "/admin/usage" : `/admin/usage?sort=${key}`,
              label,
              on: sort === key,
            }))}
          />
        </div>
        {!heavy.ok ? (
          <Empty>Couldn&apos;t load the list.</Empty>
        ) : heavy.workspaces.length === 0 ? (
          <Empty>No usage this month yet.</Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className={cn("w-full min-w-[720px] border-collapse", stack.table)}>
              <thead className={stack.head}>
                <tr>
                  <th className={th}>Workspace</th>
                  <th className={th}>Plan</th>
                  <th className={cn(th, num)}>Responses</th>
                  <th className={cn(th, num)}>AI credits</th>
                  <th className={cn(th, num)}>Storage</th>
                  <th className={cn(th, num)}>Forms</th>
                </tr>
              </thead>
              <tbody className={stack.body}>
                {heavy.workspaces.map((w) => {
                  const fair = fairUse(w.plan_id);
                  return (
                    <tr
                      key={w.id}
                      className={cn("relative hover:bg-[#FBFAF8]", stack.row)}
                    >
                      <td className={cn(td, stack.cell)}>
                        <Link
                          className="hk-focus rounded-xs font-bold underline after:absolute after:inset-0"
                          href={`/admin/customers/${w.id}`}
                        >
                          {w.name}
                        </Link>
                      </td>
                      <td className={cn(td, stack.cell)}>
                        <Pill tone={planTone(w.plan_id)}>{planName(w.plan_id)}</Pill>
                        {/* Counted apart in the totals; said here too
                            (round-two retest). */}
                        {w.kind === "client" && (
                          <Pill tone="neutral" className="ml-1.5">
                            Agency client
                          </Pill>
                        )}
                      </td>
                      <td
                        className={cn(
                          td,
                          num,
                          stack.cell,
                          stack.full,
                          "max-[820px]:text-left max-[820px]:text-[13px]",
                        )}
                      >
                        <span className={stack.label}>Responses </span>
                        {count(w.responses)}
                        {fair !== null && w.responses > fair && (
                          <Pill
                            tone="warn"
                            className="ml-2"
                            title={`Above the plan's fair-use level of ${count(fair)}`}
                          >
                            Over fair use
                          </Pill>
                        )}
                      </td>
                      <td
                        className={cn(
                          td,
                          num,
                          stack.cell,
                          stack.full,
                          "max-[820px]:text-left max-[820px]:text-[13px]",
                        )}
                      >
                        <span className={stack.label}>AI credits </span>
                        {count(w.ai_credits)}
                      </td>
                      <td
                        className={cn(
                          td,
                          num,
                          stack.cell,
                          stack.full,
                          "max-[820px]:text-left max-[820px]:text-[13px]",
                        )}
                      >
                        <span className={stack.label}>Storage </span>
                        {megabytes(Math.round(Number(w.storage) / 100_000) / 10)}
                      </td>
                      <td
                        className={cn(
                          td,
                          num,
                          stack.cell,
                          stack.full,
                          "max-[820px]:text-left max-[820px]:text-[13px]",
                        )}
                      >
                        <span className={stack.label}>Forms </span>
                        {count(w.forms)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Card
        as="section"
        aria-labelledby="integration-requests"
        className="overflow-hidden"
      >
        <div className="px-5 pt-5 pb-3">
          <SectionTitle id="integration-requests">
            Integrations customers asked for (90 days)
          </SectionTitle>
        </div>
        {!requests.ok ? (
          <Empty>Couldn&apos;t load the requests.</Empty>
        ) : requests.by_service.length === 0 ? (
          <Empty>No requests yet.</Empty>
        ) : (
          <div className="grid gap-0 lg:grid-cols-2">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th className={th}>App</th>
                    <th className={cn(th, num)}>Requests</th>
                    <th className={cn(th, num)}>Workspaces</th>
                  </tr>
                </thead>
                <tbody>
                  {requests.by_service.map((r) => (
                    <tr key={r.service}>
                      <td className={cn(td, "font-bold")}>{r.service}</td>
                      <td className={cn(td, num)}>{count(r.requests)}</td>
                      <td className={cn(td, num)}>{count(r.workspaces)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <ul aria-label="Latest requests" className="flex flex-col px-5 pb-5">
              {requests.recent.slice(0, 15).map((r) => (
                <li
                  key={r.id}
                  className="flex flex-col gap-0.5 border-b border-[#E6E3DD] py-2 text-[13.5px] last:border-b-0"
                >
                  <span>
                    <b>{r.service}</b> ·{" "}
                    <Link
                      className="underline"
                      href={`/admin/customers/${r.workspace_id}`}
                    >
                      {r.workspace_name}
                    </Link>{" "}
                    <span className="text-[#6B675F]">{r.created_at.slice(0, 10)}</span>
                  </span>
                  {r.details && <span className="text-[#6B675F]">{r.details}</span>}
                </li>
              ))}
            </ul>
          </div>
        )}
      </Card>
    </>
  );
}
