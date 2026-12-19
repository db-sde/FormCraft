import type { Metadata } from "next";
import { adminCall, requireStaff } from "@/lib/admin/staff";
import { roleLabel } from "@/lib/admin/requests";
import { humanize } from "@/lib/admin/format";
import { permissionLabel } from "@/lib/admin/permission-labels";
import { AdminTime } from "@/components/admin/admin-time";
import { PageHead } from "@/components/admin/ui";
import { AccessReviewForm } from "./review-form";

export const metadata: Metadata = { title: "Access review" };

type Review = {
  now: string;
  due_at: string | null;
  last_review: {
    reviewed_at: string;
    reviewer: string | null;
    notes: string | null;
  } | null;
  staff: {
    user_id: string;
    display_name: string;
    email: string;
    role: string;
    status: string;
    added_at: string;
    last_seen_at: string | null;
    actions_30d: number;
    denied_30d: number;
    addresses: number;
    removed_permissions: string[];
  }[];
};

/** The owner's monthly look at who has staff access, and why. */
export default async function AccessReviewPage() {
  await requireStaff("staff.manage");
  const review = await adminCall<Review>("admin_access_review");
  const head = (
    <PageHead
      crumbs={[
        { label: "Trust and compliance" },
        { href: "/admin/staff", label: "Staff" },
        { label: "Access review" },
      ]}
      title="Access review"
    />
  );
  if (!review.ok)
    return (
      <>
        {head}
        <p>Couldn&apos;t load the review. Refresh to try again.</p>
      </>
    );
  const now = Date.parse(review.now);
  const due = review.due_at ? Date.parse(review.due_at) : null;
  const active = review.staff.filter((s) => s.status === "active");

  return (
    // Inside the portal's own <main>: no second one (HF-96).
    <div className="flex flex-col gap-5">
      {head}
      <p className="text-sm">
        {review.last_review ? (
          <>
            Last reviewed <AdminTime iso={review.last_review.reviewed_at} mode="day" /> by{" "}
            {review.last_review.reviewer ?? "—"}.{" "}
          </>
        ) : (
          "Not reviewed yet. "
        )}
        {due !== null &&
          (due < now ? (
            <b className="text-destructive">A review is due now.</b>
          ) : (
            // A month after the last review (QA AR1-26): the date, and how far off.
            <>
              Next one due by <AdminTime iso={review.due_at!} mode="day" /> (in{" "}
              {Math.max(1, Math.ceil((due - now) / 86_400_000))} days).
            </>
          ))}
      </p>

      <p className="text-muted-foreground text-sm">
        “Worth a look” flags what to check: an owner (full control, so confirm it&apos;s
        still needed), anyone not seen for 30 days, many refusals, a disabled account.
      </p>
      <div className="border-border rounded-lg border sm:overflow-x-auto">
        <table className="fc-stack-table w-full text-left text-sm">
          <thead className="bg-background text-muted-foreground text-xs uppercase">
            <tr>
              <th className="px-3 py-2">Name</th>
              <th className="px-3 py-2">Role</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Last seen</th>
              <th className="px-3 py-2">Actions (30 d)</th>
              <th className="px-3 py-2">Refused (30 d)</th>
              <th className="px-3 py-2">Addresses</th>
              <th className="px-3 py-2">Worth a look</th>
            </tr>
          </thead>
          <tbody>
            {review.staff.map((s) => {
              const seen = s.last_seen_at ? Date.parse(s.last_seen_at) : null;
              const flags = [
                s.status === "active" && (seen === null || now - seen > 30 * 86_400_000)
                  ? "not seen for 30 days"
                  : null,
                s.denied_30d > 20 ? "more than 20 refusals in 30 days" : null,
                s.role === "owner"
                  ? "owner: full control, including staff. Still needed?"
                  : null,
                s.status === "disabled" ? "disabled: re-enable or leave off" : null,
              ].filter(Boolean);
              return (
                <tr key={s.user_id} className="border-border border-t">
                  <td data-label="Name" className="px-3 py-2">
                    {s.display_name}
                    <div className="text-muted-foreground text-xs">{s.email}</div>
                  </td>
                  <td data-label="Role" className="px-3 py-2">
                    {roleLabel(s.role)}
                    {s.removed_permissions.length > 0 && (
                      <div className="text-muted-foreground text-xs">
                        Without:{" "}
                        {s.removed_permissions.map((p) => permissionLabel(p)).join(", ")}
                      </div>
                    )}
                  </td>
                  <td data-label="Status" className="px-3 py-2">
                    {humanize(s.status)}
                  </td>
                  <td data-label="Last seen" className="px-3 py-2">
                    {s.last_seen_at ? (
                      <AdminTime iso={s.last_seen_at} mode="day" />
                    ) : (
                      "Never"
                    )}
                  </td>
                  <td data-label="Actions (30 d)" className="px-3 py-2">
                    {s.actions_30d}
                  </td>
                  <td data-label="Refused (30 d)" className="px-3 py-2">
                    {s.denied_30d}
                  </td>
                  <td data-label="Addresses" className="px-3 py-2">
                    {s.addresses}
                  </td>
                  <td data-label="Worth a look" className="px-3 py-2">
                    {flags.join(", ") || "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <AccessReviewForm people={active} />
    </div>
  );
}
