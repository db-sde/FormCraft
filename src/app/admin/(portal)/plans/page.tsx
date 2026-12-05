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
  const result = await adminCall<{ plans: Plan[] }>("admin_list_plans");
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
          {staff.permissions.includes("plans.change") && plans.length > 0 && (
            <PlanEditor plans={plans} />
          )}
        </>
      )}
    </>
  );
}
