import type { Metadata } from "next";
import { adminCall, requireStaff } from "@/lib/admin/staff";
import {
  ENTITLEMENT_KEYS,
  ENTITLEMENTS,
  label,
  normal,
  show,
  type Values,
} from "@/lib/admin/entitlements";
import { count, usd } from "@/lib/admin/format";
import { Card, Empty, PageHead, SectionTitle, td, th } from "@/components/admin/ui";
import { PlanEditor } from "./plan-editor";
import { cn } from "cn";

export const metadata: Metadata = { title: "Plans" };

type AgencyRow = {
  id: string | null;
  name: string;
  status: string;
  home_workspace_id: string;
  plan_id: string;
  trial_ends_at: string | null;
  extra_slots: number;
  used: number;
  allowed: number | null;
};

type Plan = {
  id: string;
  name: string;
  entitlements: Values;
  workspaces: number;
  monthly_usd: number | null;
  is_public: boolean;
};

/** Plans and what they include (admin handoff §6 Plans): limits in
 * words, side by side, and a typed editor instead of JSON. */
export default async function PlansPage() {
  const { staff } = await requireStaff("plans.read");
  const [result, agencyResult] = await Promise.all([
    adminCall<{ plans: Plan[] }>("admin_list_plans"),
    adminCall<{ agencies: AgencyRow[] }>("admin_list_agencies"),
  ]);
  const agencies = agencyResult.ok ? agencyResult.agencies : [];
  const plans = result.ok ? result.plans : [];
  const keys = ENTITLEMENT_KEYS;
  const limits = keys.filter((k) => ENTITLEMENTS[k]!.kind === "limit");
  const features = keys.filter((k) => ENTITLEMENTS[k]!.kind === "feature");

  const table = (rows: string[], caption: string) => (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] border-collapse">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th className={th}>{caption}</th>
            {plans.map((p) => (
              <th key={p.id} className={th}>
                {p.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((k) => (
            <tr key={k}>
              <th scope="row" className={cn(td, "text-left font-medium")}>
                {label(k)}
              </th>
              {plans.map((p) => {
                const v = normal(k, p.entitlements[k]);
                return (
                  <td key={p.id} className={cn(td, v === false && "text-[#5E626B]")}>
                    {show(k, v)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <>
      <PageHead
        crumbs={[{ label: "Customers" }, { label: "Plans" }]}
        title="Plans"
        subtitle="What each plan includes. Changing one applies to every workspace on it."
      />
      {!result.ok ? (
        <Card>
          <Empty>Couldn&apos;t load the plans. Refresh to try again.</Empty>
        </Card>
      ) : (
        <>
          <section
            aria-label="Plans at a glance"
            className="grid grid-cols-2 gap-4 lg:grid-cols-4"
          >
            {plans.map((p) => (
              <Card key={p.id} className="flex flex-col gap-1 p-5">
                <span className="text-[13px] font-bold text-[#5E626B]">
                  {p.name}
                  {p.is_public ? "" : " (not listed)"}
                </span>
                <span className="text-[24px] font-bold tabular-nums">
                  {p.monthly_usd === null ? "Custom" : `${usd(p.monthly_usd)}`}
                  {p.monthly_usd !== null && (
                    <span className="text-sm font-medium text-[#5E626B]"> a month</span>
                  )}
                </span>
                <span className="text-[13px] text-[#3D4048]">
                  {count(p.workspaces)} {p.workspaces === 1 ? "workspace" : "workspaces"}
                </span>
              </Card>
            ))}
          </section>
          <Card as="section" aria-labelledby="plan-limits" className="overflow-hidden">
            <SectionTitle id="plan-limits" className="px-5 pt-5 pb-2">
              Limits
            </SectionTitle>
            {table(limits, "Limit")}
          </Card>
          <Card as="section" className="overflow-hidden">
            <details className="group">
              <summary className="hk-focus flex min-h-14 cursor-pointer items-center justify-between rounded-[14px] px-5 text-lg font-bold">
                Features
                <span
                  aria-hidden
                  className="text-base text-[#5E626B] group-open:rotate-180"
                >
                  ▾
                </span>
              </summary>
              {table(features, "Feature")}
            </details>
          </Card>
          <Card as="section" aria-labelledby="agencies" className="overflow-hidden">
            <SectionTitle id="agencies" className="px-5 pt-5 pb-2">
              Agencies
            </SectionTitle>
            {agencies.length === 0 ? (
              <Empty>No agencies yet.</Empty>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] border-collapse">
                  <caption className="sr-only">Agencies</caption>
                  <thead>
                    <tr>
                      <th className={th}>Agency</th>
                      <th className={th}>Plan</th>
                      <th className={th}>Client workspaces</th>
                      <th className={th}>Extra slots</th>
                      <th className={th}>Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {agencies.map((a) => (
                      <tr key={a.id ?? a.home_workspace_id}>
                        <th scope="row" className={cn(td, "text-left font-medium")}>
                          <a
                            href={`/admin/customers/${a.home_workspace_id}`}
                            className="underline underline-offset-2"
                          >
                            {a.name}
                          </a>
                        </th>
                        <td className={td}>
                          {/* The plan's name, "Agency trial" (retest HF-92). */}
                          {plans.find((p) => p.id === a.plan_id)?.name ?? a.plan_id}
                          {a.trial_ends_at ? " trial" : ""}
                        </td>
                        <td className={cn(td, "tabular-nums")}>
                          {a.allowed === null
                            ? "—"
                            : `${count(a.used)} of ${count(a.allowed)}`}
                        </td>
                        <td className={cn(td, "tabular-nums")}>{count(a.extra_slots)}</td>
                        <td className={td}>
                          {a.status === "active"
                            ? "Active"
                            : a.status === "not_set_up"
                              ? "On the plan, agency not set up"
                              : "Ended"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
          {staff.permissions.includes("plans.change") && plans.length > 0 && (
            <PlanEditor plans={plans} />
          )}
        </>
      )}
    </>
  );
}
