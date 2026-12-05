import type { Metadata } from "next";
import Link from "next/link";
import { adminCall, requireStaff } from "@/lib/admin/staff";
import {
  count,
  planName,
  planTone,
  trialDaysLeft,
  trialLeft,
  usd,
  workspaceStatus,
} from "@/lib/admin/format";
import { requestNow } from "@/lib/time/now";
import { AdminTime } from "@/components/admin/admin-time";
import { FilterForm } from "@/components/admin/filter-form";
import {
  Card,
  Empty,
  PageHead,
  Pagination,
  Pill,
  SectionTitle,
  ViewTabs,
  inputClass,
  num,
  td,
  th,
} from "@/components/admin/ui";
import { ExportCustomers } from "./export-button";

export const metadata: Metadata = { title: "Customers" };

type Customer = {
  id: string;
  name: string;
  plan_id: string;
  plan_name: string | null;
  status: string;
  billing_status: string | null;
  trial_ends_at: string | null;
  created_at: string;
  owner_email: string | null;
  monthly_usd: number | null;
  forms: number;
  responses_30d: number;
};

type Counts = {
  all: number;
  paying: number;
  trial: number;
  payment_failed: number;
  held: number;
};

type UpgradeRequest = {
  id: string;
  workspace_id: string;
  workspace: string;
  current_plan: string;
  plan_id: string;
  note: string | null;
  created_at: string;
};

const PAGE = 25;
const VIEWS = [
  { id: "all", label: "All" },
  { id: "paying", label: "Paying" },
  { id: "trial", label: "On trial" },
  { id: "payment_failed", label: "Payment failed" },
  { id: "held", label: "Suspended or restricted" },
] as const;
const SINCE = [
  { id: "", label: "Any time" },
  { id: "7d", label: "Last 7 days" },
  { id: "30d", label: "Last 30 days" },
  { id: "90d", label: "Last 90 days" },
  { id: "365d", label: "Last year" },
];
const SORTS = [
  { id: "newest", label: "Newest first" },
  { id: "responses", label: "Most responses" },
  { id: "value", label: "Highest monthly price" },
];

type Search = {
  q?: string;
  view?: string;
  plan?: string;
  since?: string;
  sort?: string;
  page?: string;
};

function href(base: Search, change: Partial<Search>): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...base, ...change }))
    if (
      v &&
      !(k === "view" && v === "all") &&
      !(k === "sort" && v === "newest") &&
      !(k === "page" && v === "1")
    )
      params.set(k, v);
  const q = params.toString();
  return q ? `/admin/customers?${q}` : "/admin/customers";
}

/** Customers (admin handoff §5.2): browse, filter, sort; every list is
 * recorded in the audit trail. */
export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const { staff } = await requireStaff("customers.read");
  const sp = await searchParams;
  const q = (sp.q ?? "").trim().slice(0, 120);
  const view = VIEWS.some((v) => v.id === sp.view) ? sp.view! : "all";
  const sort = SORTS.some((s) => s.id === sp.sort) ? sp.sort! : "newest";
  const since = SINCE.some((s) => s.id === sp.since) ? sp.since! : "";
  const page = Math.max(1, Number.parseInt(sp.page ?? "1", 10) || 1);
  const current: Search = {
    q: q || undefined,
    view,
    plan: sp.plan || undefined,
    since: since || undefined,
    sort,
  };

  const [result, plans, upgrades] = await Promise.all([
    adminCall<{ customers: Customer[]; total: number; counts: Counts }>(
      "admin_list_customers",
      {
        p_query: q || null,
        p_view: view,
        p_plan: sp.plan || null,
        p_since: since || null,
        p_sort: sort,
        p_limit: PAGE,
        p_offset: (page - 1) * PAGE,
      },
    ),
    staff.permissions.includes("plans.read")
      ? adminCall<{ plans: { id: string; name: string }[] }>("admin_list_plans")
      : null,
    adminCall<{ requests: UpgradeRequest[] }>("admin_list_upgrade_requests"),
  ]);
  const rows = result.ok ? result.customers : [];
  const total = result.ok ? result.total : 0;
  const counts = result.ok
    ? result.counts
    : { all: 0, paying: 0, trial: 0, payment_failed: 0, held: 0 };
  const requests = upgrades.ok ? upgrades.requests : [];
  const now = requestNow();
  const planList = plans?.ok ? plans.plans : [];
  const from = total === 0 ? 0 : (page - 1) * PAGE + 1;
  const to = Math.min(total, page * PAGE);

  return (
    <>
      <PageHead
        title="Customers"
        subtitle={`${count(counts.all)} workspaces${q || sp.plan || since ? " match" : ""} · ${count(counts.paying)} paying`}
        actions={
          <ExportCustomers
            filter={{
              q: q || undefined,
              view,
              plan: sp.plan || undefined,
              since: since || undefined,
            }}
          />
        }
      />

      {requests.length > 0 && (
        <Card
          as="section"
          aria-labelledby="upgrade-requests"
          className="flex flex-col gap-2 p-5"
        >
          <SectionTitle id="upgrade-requests" className="text-base">
            Upgrade requests ({requests.length})
          </SectionTitle>
          <ul className="flex flex-col text-sm">
            {requests.map((r) => (
              <li
                key={r.id}
                className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-[#E6E3DD] py-2 last:border-b-0"
              >
                <Link
                  className="hk-focus rounded-xs font-bold underline"
                  href={`/admin/customers/${r.workspace_id}`}
                >
                  {r.workspace}
                </Link>
                <span>
                  {planName(r.current_plan)} → <b>{planName(r.plan_id)}</b>
                </span>
                <span className="text-xs text-[#5E626B]">
                  <AdminTime iso={r.created_at} />
                </span>
                {r.note && <span className="w-full text-[#3D4048]">{r.note}</span>}
              </li>
            ))}
          </ul>
          <p className="text-[13px] text-[#5E626B]">
            Change the plan on the customer&apos;s page; the request closes when the plan
            changes.
          </p>
        </Card>
      )}

      <ViewTabs
        label="Saved views"
        items={VIEWS.map((v) => ({
          href: href(current, { view: v.id, page: "1" }),
          label: v.label,
          count: counts[v.id as keyof Counts],
          on: view === v.id,
        }))}
      />

      <Card className="overflow-hidden">
        <FilterForm
          action="/admin/customers"
          label="Filter customers"
          className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-[#E6E3DD] p-4"
        >
          {view !== "all" && <input type="hidden" name="view" value={view} />}
          <label className="sr-only" htmlFor="customers-q">
            Search by workspace name, owner email or workspace id
          </label>
          <input
            id="customers-q"
            name="q"
            type="search"
            defaultValue={q}
            maxLength={120}
            placeholder="Workspace, owner email or workspace id"
            className={`${inputClass} min-w-[220px] flex-1`}
          />
          {planList.length > 0 && (
            <label className="flex items-center gap-2 text-[13px] text-[#5E626B]">
              Plan
              <select
                name="plan"
                defaultValue={sp.plan ?? ""}
                className={`${inputClass} w-auto`}
              >
                <option value="">Any plan</option>
                {planList.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="flex items-center gap-2 text-[13px] text-[#5E626B]">
            Signed up
            <select name="since" defaultValue={since} className={`${inputClass} w-auto`}>
              {SINCE.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-[13px] text-[#5E626B]">
            Sort
            <select name="sort" defaultValue={sort} className={`${inputClass} w-auto`}>
              {SORTS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        </FilterForm>

        {!result.ok ? (
          <Empty>Couldn&apos;t load customers. Refresh to try again.</Empty>
        ) : rows.length === 0 ? (
          <Empty>
            {q
              ? `No workspace matches “${q}”. Try an email or workspace id.`
              : "No workspace fits these filters. Try Any plan or Any time."}
          </Empty>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] border-collapse">
              <thead>
                <tr>
                  <th className={th}>Workspace</th>
                  <th className={th}>Plan</th>
                  <th className={`${th} ${num}`}>Forms</th>
                  <th className={`${th} ${num}`}>Responses, 30 days</th>
                  <th className={`${th} ${num}`}>Monthly</th>
                  <th className={th}>Status</th>
                  <th className={th}>Signed up</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((c) => {
                  const status = c.trial_ends_at
                    ? c.status === "active"
                      ? {
                          label: trialLeft(trialDaysLeft(c.trial_ends_at, now)),
                          tone: "info" as const,
                        }
                      : workspaceStatus(c.status)
                    : workspaceStatus(c.status, c.billing_status);
                  return (
                    <tr key={c.id} className="relative hover:bg-[#FBFAF8]">
                      <td className={td}>
                        <Link
                          href={`/admin/customers/${c.id}`}
                          className="hk-focus rounded-xs font-bold underline after:absolute after:inset-0"
                        >
                          {c.name}
                        </Link>
                        <div className="text-xs text-[#5E626B]">
                          {c.owner_email ?? "No owner"}
                        </div>
                      </td>
                      <td className={td}>
                        <Pill tone={c.trial_ends_at ? "info" : planTone(c.plan_id)}>
                          {planName(c.plan_id, c.plan_name)}
                          {c.trial_ends_at ? " trial" : ""}
                        </Pill>
                      </td>
                      <td className={`${td} ${num}`}>{count(c.forms)}</td>
                      <td className={`${td} ${num}`}>{count(c.responses_30d)}</td>
                      <td className={`${td} ${num}`} title="The plan's list price">
                        {c.monthly_usd === null ? "Custom" : usd(c.monthly_usd)}
                      </td>
                      <td className={td}>
                        <Pill tone={status.tone}>{status.label}</Pill>
                      </td>
                      <td className={td}>
                        <AdminTime iso={c.created_at} mode="date" />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination
          from={from}
          to={to}
          total={total}
          prevHref={page > 1 ? href(current, { page: String(page - 1) }) : null}
          nextHref={to < total ? href(current, { page: String(page + 1) }) : null}
        />
      </Card>
    </>
  );
}
