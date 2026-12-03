import type { Metadata } from "next";
import Link from "next/link";
import { adminCall, requireStaff } from "@/lib/admin/staff";
import { LocalTime } from "@/components/local-time";
import { StaffChangeForm, type StaffChange } from "./staff-change-form";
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

const CHANGES: StaffChange[] = [
  "staff.add",
  "staff.set_role",
  "staff.disable",
  "staff.enable",
];

/** A row action: the change form below, filled in for this person. */
function changeLink(change: StaffChange, email: string) {
  return `/admin/staff?change=${change}&email=${encodeURIComponent(email)}#ask-change`;
}

export default async function StaffPage({
  searchParams,
}: {
  searchParams: Promise<{ change?: string; email?: string }>;
}) {
  await requireStaff("staff.manage");
  const params = await searchParams;
  const initialAction = CHANGES.find((c) => c === params.change);
  const initialEmail = (params.email ?? "").slice(0, 254);
  const [list, invited] = await Promise.all([
    adminCall<{ staff: Member[] }>("admin_list_staff"),
    adminCall<{ invites: InviteRow[] }>("admin_list_staff_invites"),
  ]);
  const staff = list.ok ? list.staff : [];
  const invites = invited.ok ? invited.invites : [];
  return (
    <main className="flex flex-col gap-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="font-heading text-2xl font-bold">Staff</h1>
        <Link href="/admin/staff/review" className="text-sm underline">
          Access review
        </Link>
      </div>
      <div className="border-border rounded-lg border-[1.5px] sm:overflow-x-auto">
        <table className="fc-stack-table w-full text-left text-sm">
          <thead className="bg-background text-muted-foreground text-xs uppercase">
            <tr>
              <th className="px-3 py-2">Name</th>
              <th className="px-3 py-2">Email</th>
              <th className="px-3 py-2">Role</th>
              <th className="px-3 py-2">Status</th>
              <th className="px-3 py-2">Authenticator</th>
              <th className="px-3 py-2">Since</th>
              <th className="px-3 py-2">
                <span className="sr-only">Actions</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {staff.map((m) => (
              <tr key={m.user_id} className="border-border border-t">
                <td data-label="Name" className="px-3 py-2">
                  {m.display_name}
                  {m.me && <span className="text-muted-foreground"> (you)</span>}
                </td>
                <td data-label="Email" className="px-3 py-2 break-all">
                  {m.email}
                </td>
                <td data-label="Role" className="px-3 py-2">
                  {m.role.replace("_", " ")}
                </td>
                <td data-label="Status" className="px-3 py-2">
                  {m.status === "disabled" ? (
                    <b className="text-[var(--alert-error-fg)]">disabled</b>
                  ) : (
                    m.status
                  )}
                  {m.disabled_at && (
                    <div className="text-muted-foreground text-xs">
                      since <LocalTime iso={m.disabled_at} variant="date" />
                    </div>
                  )}
                </td>
                <td data-label="Authenticator" className="px-3 py-2">
                  {m.second_factor ? "Set up" : "Not yet"}
                </td>
                <td data-label="Since" className="px-3 py-2">
                  <LocalTime iso={m.created_at} variant="date" />
                </td>
                <td data-label="Actions" className="px-3 py-2 whitespace-nowrap">
                  {m.me ? (
                    <span className="text-muted-foreground text-xs">
                      Another owner changes yours
                    </span>
                  ) : m.open_request ? (
                    <Link className="text-xs underline" href="/admin/approvals">
                      Request open
                    </Link>
                  ) : m.status === "disabled" ? (
                    <Link
                      className="text-xs underline"
                      href={changeLink("staff.enable", m.email)}
                    >
                      Re-enable…
                    </Link>
                  ) : (
                    <span className="flex gap-3 text-xs">
                      <Link
                        className="underline"
                        href={changeLink("staff.set_role", m.email)}
                      >
                        Change role…
                      </Link>
                      <Link
                        className="underline"
                        href={changeLink("staff.disable", m.email)}
                      >
                        Disable…
                      </Link>
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <section className="flex flex-col gap-3">
        <h2 className="font-semibold">Invite staff</h2>
        <p className="text-muted-foreground text-sm">
          A one-time link for one person: they open it, choose a password and set up their
          authenticator. No account needs creating anywhere else.
        </p>
        <InviteStaffForm />
      </section>
      <section className="flex flex-col gap-3">
        <h2 className="font-semibold">Invites</h2>
        <InviteList invites={invites} />
      </section>
      <section id="ask-change" className="flex scroll-mt-4 flex-col gap-3">
        <h2 className="font-semibold">Ask for a change</h2>
        <p className="text-muted-foreground text-sm">
          Changing a role, disabling or re-enabling an account needs a second
          person&apos;s approval. Nobody changes their own account. Add staff is for an
          existing staff-only login that isn&apos;t staff yet; for someone new, invite
          them above.
        </p>
        <StaffChangeForm
          key={`${initialAction ?? ""}:${initialEmail}`}
          initialAction={initialAction}
          initialEmail={initialEmail}
        />
      </section>
    </main>
  );
}
