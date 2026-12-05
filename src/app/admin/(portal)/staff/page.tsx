import type { Metadata } from "next";
import Link from "next/link";
import { adminCall, requireStaff } from "@/lib/admin/staff";
import { AdminTime } from "@/components/admin/admin-time";
import {
  Banner,
  Card,
  PageHead,
  Pill,
  SectionTitle,
  buttonClass,
  td,
  th,
} from "@/components/admin/ui";
import { roleLabel } from "@/lib/admin/requests";
import { StaffChangeButton } from "./staff-change-form";
import { InviteList, InviteStaffForm, type InviteRow } from "./invite-form";

export const metadata: Metadata = { title: "Staff" };

type Member = {
  user_id: string;
  email: string;
  display_name: string;
  role: string;
  status: string;
  created_at: string;
  disabled_at: string | null;
  second_factor: boolean;
  me: boolean;
  open_request: boolean;
};

/** Staff (admin handoff §6 Staff): each row has its own actions, opened
 * in a dialog; a lone owner is warned to add a second. */
export default async function StaffPage() {
  await requireStaff("staff.manage");
  const [list, invited] = await Promise.all([
    adminCall<{ staff: Member[] }>("admin_list_staff"),
    adminCall<{ invites: InviteRow[] }>("admin_list_staff_invites"),
  ]);
  const staff = list.ok ? list.staff : [];
  const invites = invited.ok ? invited.invites : [];
  const owners = staff.filter(
    (m) => m.role === "owner" && m.status !== "disabled",
  ).length;
  return (
    <>
      <PageHead
        crumbs={[{ label: "Team" }, { label: "Staff" }]}
        title="Staff"
        subtitle="Who can open the staff portal. Every change needs a second person's approval."
        actions={
          <Link href="/admin/staff/review" className={buttonClass()}>
            Access review
          </Link>
        }
      />
      {list.ok && owners <= 1 && (
        <Banner tone="warn" title="Only one owner">
          If that owner loses their authenticator, nobody can approve owner-only changes.
          Invite a second owner below.
        </Banner>
      )}
      <Card className="overflow-hidden">
        {!list.ok ? (
          <p className="p-5 text-sm">Couldn&apos;t load staff. Refresh to try again.</p>
        ) : (
          <div className="sm:overflow-x-auto">
            <table className="fc-stack-table w-full border-collapse">
              <thead>
                <tr>
                  <th className={th}>Name</th>
                  <th className={th}>Role</th>
                  <th className={th}>Status</th>
                  <th className={th}>Authenticator</th>
                  <th className={th}>Since</th>
                  <th className={th}>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {staff.map((m) => (
                  <tr key={m.user_id}>
                    <td data-label="Name" className={td}>
                      <b className="font-bold">{m.display_name}</b>
                      {m.me && <span className="text-[#5E626B]"> (you)</span>}
                      <div className="text-[13px] break-all text-[#5E626B]">
                        {m.email}
                      </div>
                    </td>
                    <td data-label="Role" className={td}>
                      {roleLabel(m.role)}
                    </td>
                    <td data-label="Status" className={td}>
                      <Pill tone={m.status === "disabled" ? "bad" : "good"}>
                        {m.status === "disabled" ? "Disabled" : "Active"}
                      </Pill>
                      {m.disabled_at && (
                        <div className="text-[13px] text-[#5E626B]">
                          since <AdminTime iso={m.disabled_at} mode="date" />
                        </div>
                      )}
                    </td>
                    <td data-label="Authenticator" className={td}>
                      {m.second_factor ? "Set up" : <Pill tone="warn">Not yet</Pill>}
                    </td>
                    <td data-label="Since" className={td}>
                      <AdminTime iso={m.created_at} mode="date" />
                    </td>
                    <td data-label="Actions" className={`${td} text-right`}>
                      {m.me ? (
                        <span className="text-[13px] text-[#5E626B]">
                          Another owner changes yours
                        </span>
                      ) : m.open_request ? (
                        <Link
                          className="hk-focus rounded-xs text-[13px] underline"
                          href="/admin/approvals?tab=mine"
                        >
                          Request open
                        </Link>
                      ) : m.status === "disabled" ? (
                        <StaffChangeButton
                          action="staff.enable"
                          email={m.email}
                          name={m.display_name}
                        />
                      ) : (
                        <span className="inline-flex flex-wrap justify-end gap-2">
                          <StaffChangeButton
                            action="staff.set_role"
                            email={m.email}
                            name={m.display_name}
                            currentRole={m.role}
                          />
                          <StaffChangeButton
                            action="staff.disable"
                            email={m.email}
                            name={m.display_name}
                          />
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <section aria-labelledby="invite" className="flex flex-col gap-3">
        <SectionTitle id="invite">Invite staff</SectionTitle>
        <p className="text-sm text-[#5E626B]">
          A one-time link for one person: they open it, choose a password and set up their
          authenticator. No account needs creating anywhere else.
        </p>
        <InviteStaffForm />
      </section>
      <section aria-labelledby="invites" className="flex flex-col gap-3">
        <SectionTitle id="invites">Invites</SectionTitle>
        <InviteList invites={invites} />
      </section>
      <section aria-labelledby="add-existing" className="flex flex-col items-start gap-2">
        <SectionTitle id="add-existing" className="text-base">
          Already has a staff-only login?
        </SectionTitle>
        <StaffChangeButton action="staff.add" />
      </section>
    </>
  );
}
