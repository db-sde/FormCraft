import type { Metadata } from "next";
import { adminCall, requireStaff } from "@/lib/admin/staff";
import { RequestList, type ChangeRequest } from "./request-list";

export const metadata: Metadata = { title: "Approvals" };

export default async function ApprovalsPage() {
  const { staff } = await requireStaff("approvals.decide");
  const [pending, approved] = await Promise.all([
    adminCall<{ requests: ChangeRequest[] }>("admin_list_change_requests", {
      p_status: "pending",
    }),
    adminCall<{ requests: ChangeRequest[] }>("admin_list_change_requests", {
      p_status: "approved",
    }),
  ]);
  return (
    <main className="flex flex-col gap-6">
      <h1 className="font-heading text-2xl font-bold">Approvals</h1>
      <p className="text-muted-foreground text-sm">
        High-risk changes need a second person. Approving, rejecting and applying need a
        code from your authenticator in the last 10 minutes: if yours is older,
        you&apos;re asked for a new one first. Rejecting needs a reason. Requests expire
        after 24 hours; you can withdraw your own before then.
      </p>
      <section className="flex flex-col gap-3">
        <h2 className="font-semibold">Waiting for a decision</h2>
        <RequestList
          requests={pending.ok ? pending.requests : []}
          mode="pending"
          isOwner={staff.role === "owner"}
        />
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="font-semibold">Approved, ready to apply</h2>
        <RequestList
          requests={approved.ok ? approved.requests : []}
          mode="approved"
          isOwner={staff.role === "owner"}
        />
      </section>
    </main>
  );
}
