import type { Metadata } from "next";
import { adminCall, requireStaff } from "@/lib/admin/staff";
import { outcome, requestTitle } from "@/lib/admin/requests";
import { AdminTime } from "@/components/admin/admin-time";
import {
  Card,
  Empty,
  PageHead,
  Pill,
  SectionTitle,
  UnderlineTabs,
  stack,
  td,
  th,
} from "@/components/admin/ui";
import { cn } from "cn";
import { RequestCards, type ChangeRequest } from "./request-list";

export const metadata: Metadata = { title: "Approvals" };

const TABS = ["waiting", "mine", "history"] as const;
type Tab = (typeof TABS)[number];

/** Approvals (admin handoff §5.5): risky changes need two people. */
export default async function ApprovalsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { staff } = await requireStaff("approvals.decide");
  const { tab: raw } = await searchParams;
  const tab: Tab = TABS.includes(raw as Tab) ? (raw as Tab) : "waiting";
  const isOwner = staff.role === "owner";
  const [pending, approved, history] = await Promise.all([
    adminCall<{ requests: ChangeRequest[] }>("admin_list_change_requests", {
      p_status: "pending",
    }),
    adminCall<{ requests: ChangeRequest[] }>("admin_list_change_requests", {
      p_status: "approved",
    }),
    adminCall<{ requests: ChangeRequest[] }>("admin_list_change_requests", {
      p_status: "history",
    }),
  ]);
  const open = [
    ...(pending.ok ? pending.requests : []),
    ...(approved.ok ? approved.requests : []),
  ];
  // Waiting for me: someone else's request I can decide, or an approved
  // one I can carry out. Mine: what I asked for, until it's done.
  const waiting = open.filter(
    (r) =>
      !r.mine && (r.status === "pending" || (r.can_apply && r.action !== "staff.invite")),
  );
  const mine = open.filter((r) => r.mine);
  const actionable = waiting.filter((r) =>
    r.status === "pending" ? r.can_decide : r.can_apply,
  ).length;
  const past = history.ok ? history.requests : [];
  const failed = !pending.ok || !approved.ok;

  return (
    <>
      <PageHead
        crumbs={[{ href: "/admin", label: "Overview" }, { label: "Approvals" }]}
        title="Approvals"
        subtitle="Risky changes need two people. Approving asks for your authenticator code."
      />
      <UnderlineTabs
        label="Approval lists"
        items={[
          {
            href: "/admin/approvals",
            label: "Waiting for me",
            short: "For me",
            badge: actionable,
            on: tab === "waiting",
          },
          {
            href: "/admin/approvals?tab=mine",
            label: `Asked by me (${mine.length})`,
            short: `Asked by me (${mine.length})`,
            on: tab === "mine",
          },
          {
            href: "/admin/approvals?tab=history",
            label: "History",
            on: tab === "history",
          },
        ]}
      />
      {failed && tab !== "history" ? (
        <Card>
          <Empty>Couldn&apos;t load approvals. Refresh to try again.</Empty>
        </Card>
      ) : tab === "waiting" ? (
        <RequestCards
          requests={waiting}
          isOwner={isOwner}
          empty="Nothing is waiting for you."
        />
      ) : tab === "mine" ? (
        <RequestCards
          requests={mine}
          isOwner={isOwner}
          empty="You haven't asked for anything that's still open."
        />
      ) : null}

      {(tab === "history" || tab === "waiting") && (
        <Card as="section" aria-labelledby="decided" className="overflow-hidden">
          <SectionTitle id="decided" className="px-5 pt-5 pb-2 text-base">
            {tab === "history" ? "History" : "Recently decided"}
          </SectionTitle>
          {!history.ok ? (
            <Empty>Couldn&apos;t load the history. Refresh to try again.</Empty>
          ) : past.length === 0 ? (
            <Empty>Nothing decided yet.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className={cn("w-full min-w-[640px] border-collapse", stack.table)}>
                <thead className={stack.head}>
                  <tr>
                    <th className={th}>When</th>
                    <th className={th}>Request</th>
                    <th className={th}>Outcome</th>
                  </tr>
                </thead>
                <tbody className={stack.body}>
                  {(tab === "history" ? past : past.slice(0, 5)).map((r) => {
                    const o = outcome(r);
                    return (
                      <tr key={r.id} className={stack.row}>
                        <td
                          className={cn(
                            td,
                            stack.cell,
                            "whitespace-nowrap text-[#3D4048] max-[820px]:order-3 max-[820px]:col-span-2 max-[820px]:text-[13px]",
                          )}
                        >
                          <AdminTime
                            iso={r.executed_at ?? r.decided_at ?? r.expires_at}
                            mode="day"
                          />
                        </td>
                        <td
                          className={cn(
                            td,
                            stack.cell,
                            "[overflow-wrap:anywhere] max-[820px]:order-1 max-[820px]:font-medium",
                          )}
                        >
                          {requestTitle(r)}
                          {r.decision_note && (
                            <div className="text-[13px] text-[#5E626B]">
                              Note: “{r.decision_note}”
                            </div>
                          )}
                        </td>
                        <td className={cn(td, stack.cell, "max-[820px]:order-2")}>
                          <Pill tone={o.tone}>{o.label}</Pill>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      )}
    </>
  );
}
