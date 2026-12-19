import type { Metadata } from "next";
import { customersEmpty } from "@/lib/admin/empty";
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
import { PhoneFilterSheet } from "@/components/admin/phone-filter-sheet";
import { cn } from "cn";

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
  /** Agency clients: not customers of their own (bug list HF-92). */
  clients?: number;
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
  { id: "clients", label: "Agency clients" },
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

/** The views a phone shows as chips; the rest are in "Filter and sort". */
const PHONE_CHIPS = ["all", "paying", "payment_failed"];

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
    : { all: 0, paying: 0, trial: 0, payment_failed: 0, held: 0, clients: 0 };
  const requests = upgrades.ok ? upgrades.requests : [];
  const now = requestNow();
  const planList = plans?.ok ? plans.plans : [];
  const statusOf = (c: Customer) =>
    c.trial_ends_at
      ? c.status === "active"
        ? { label: trialLeft(trialDaysLeft(c.trial_ends_at, now)), tone: "info" as const }
        : workspaceStatus(c.status)
      : workspaceStatus(c.status, c.billing_status);
  const phoneFilters =
    (sp.plan ? 1 : 0) +
    (since ? 1 : 0) +
    (sort !== "newest" ? 1 : 0) +
    (PHONE_CHIPS.includes(view) ? 0 : 1);
  const from = total === 0 ? 0 : (page - 1) * PAGE + 1;
  const to = Math.min(total, page * PAGE);

  return (
    <>
      <PageHead
        title="Customers"
        subtitle={`${count(counts.all)} ${counts.all === 1 ? "workspace" : "workspaces"}${q || sp.plan || since ? " match" : ""} · ${count(counts.paying)} paying`}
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

      <div className="max-[820px]:hidden">
        <ViewTabs
          label="Saved views"
          items={VIEWS.map((v) => ({
            href: href(current, { view: v.id, page: "1" }),
            label: v.label,
            count: counts[v.id as keyof Counts],
            on: view === v.id,
          }))}
        />
      </div>

      {/* Phones (P1-10): search, three chips and "Filter and sort". */}
      <div className="flex flex-col gap-3 min-[820px]:hidden">
        <FilterForm action="/admin/customers" label="Search customers">
          {view !== "all" && <input type="hidden" name="view" value={view} />}
          {sp.plan && <input type="hidden" name="plan" value={sp.plan} />}
          {since && <input type="hidden" name="since" value={since} />}
          {sort !== "newest" && <input type="hidden" name="sort" value={sort} />}
          <input
            name="q"
            type="search"
            defaultValue={q}
            maxLength={120}
            aria-label="Search customers"
            placeholder="Search name or email"
            className={cn(inputClass, "text-base")}
          />
        </FilterForm>
        <div className="flex items-center gap-2">
          <nav
            aria-label="Customer views"
            className="flex min-w-0 flex-1 [scrollbar-width:none] gap-2 overflow-x-auto"
          >
            {VIEWS.filter((v) => PHONE_CHIPS.includes(v.id)).map((v) => (
              <Link
                key={v.id}
                href={href(current, { view: v.id, page: "1" })}
                aria-current={view === v.id ? "true" : undefined}
                className={cn(
                  "hk-focus inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-medium whitespace-nowrap",
                  view === v.id
                    ? "border-[#17181C] bg-[#17181C] text-white"
                    : "border-[#C9C6BF] bg-white",
                )}
              >
                {v.label}
                <span className={view === v.id ? "text-white/80" : "text-[#5E626B]"}>
                  {count(counts[v.id as keyof Counts])}
                </span>
              </Link>
            ))}
          </nav>
          <PhoneFilterSheet active={phoneFilters}>
            <FilterForm
              action="/admin/customers"
              label="Filter and sort customers"
              className="flex flex-col gap-4 pb-2"
            >
              {q && <input type="hidden" name="q" value={q} />}
              <label className="flex flex-col gap-1.5 text-[13px] font-bold">
                Show
                <select
                  name="view"
                  defaultValue={view}
                  className={cn(inputClass, "text-base")}
                >
                  {VIEWS.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label} ({count(counts[v.id as keyof Counts])})
                    </option>
                  ))}
                </select>
              </label>
              {planList.length > 0 && (
                <label className="flex flex-col gap-1.5 text-[13px] font-bold">
                  Plan
                  <select
                    name="plan"
                    defaultValue={sp.plan ?? ""}
                    className={cn(inputClass, "text-base")}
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
              <label className="flex flex-col gap-1.5 text-[13px] font-bold">
                Signed up
                <select
                  name="since"
                  defaultValue={since}
                  className={cn(inputClass, "text-base")}
                >
                  {SINCE.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1.5 text-[13px] font-bold">
                Sort
                <select
                  name="sort"
                  defaultValue={sort}
                  className={cn(inputClass, "text-base")}
                >
                  {SORTS.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </select>
              </label>
            </FilterForm>
          </PhoneFilterSheet>
        </div>
      </div>

      <Card className="overflow-hidden max-[820px]:overflow-visible max-[820px]:border-0 max-[820px]:bg-transparent max-[820px]:shadow-none">
        <FilterForm
          action="/admin/customers"
          label="Filter customers"
          className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-[#E6E3DD] p-4 max-[820px]:hidden"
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
            {customersEmpty({
              q,
              view,
              viewLabel: VIEWS.find((v) => v.id === view)?.label ?? "All",
              plan: Boolean(sp.plan),
              since: Boolean(since),
            })}
          </Empty>
        ) : (
          <>
            <ul aria-label="Customers" className="flex flex-col gap-3 min-[820px]:hidden">
              {rows.map((c) => {
                const status = statusOf(c);
                return (
                  <li key={c.id}>
                    <Link
                      href={`/admin/customers/${c.id}`}
                      className="hk-focus flex flex-col gap-1.5 rounded-[14px] border border-[#E6E3DD] bg-white p-4 shadow-[0_1px_2px_rgba(23,24,28,.04)]"
                    >
                      <span className="flex items-start justify-between gap-3">
                        <b className="min-w-0 text-[16px] [overflow-wrap:anywhere]">
                          {c.name}
                        </b>
                        <Pill tone={status.tone}>{status.label}</Pill>
                      </span>
                      <span className="text-[13.5px] [overflow-wrap:anywhere] text-[#3D4048]">
                        {c.owner_email ?? "No owner"} · {planName(c.plan_id, c.plan_name)}
                        {c.trial_ends_at ? " trial" : ""} ·{" "}
                        {c.monthly_usd === null
                          ? "Custom price"
                          : `${usd(c.monthly_usd)} a month`}
                      </span>
                      <span className="text-[13px] text-[#5E626B]">
                        {count(c.forms)} {c.forms === 1 ? "form" : "forms"} ·{" "}
                        {count(c.responses_30d)}{" "}
                        {c.responses_30d === 1 ? "response" : "responses"}, 30 days
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
            <div className="overflow-x-auto max-[820px]:hidden">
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
                    const status = statusOf(c);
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
          </>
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
