import { adminCall, requireStaff, type StaffPermission } from "@/lib/admin/staff";
import { AdminShell, type NavGroup } from "@/components/admin/admin-shell";
import { roleLabel } from "@/lib/admin/requests";
import { portalCountsAction, staffSignOutAction } from "../actions";
import { RefreshToastProvider } from "./use-refresh-then-toast";
import type { PortalCounts } from "./counts";

type Item = {
  href: string;
  label: string;
  permission: StaffPermission;
  badge?: keyof PortalCounts;
};

/** Grouped as the handoff draws it (§3); items a role can't use are hidden. */
const NAV: { label: string; items: Item[] }[] = [
  {
    label: "Overview",
    items: [
      { href: "/admin", label: "Home", permission: "portal.access" },
      {
        href: "/admin/approvals",
        label: "Approvals",
        permission: "approvals.decide",
        badge: "approvals",
      },
      {
        href: "/admin/operations#alerts",
        label: "Alerts",
        permission: "ops.read",
        badge: "alerts",
      },
      { href: "/admin/website", label: "Website inbox", permission: "ops.read" },
    ],
  },
  {
    label: "Customers",
    items: [
      { href: "/admin/customers", label: "Customers", permission: "customers.read" },
      { href: "/admin/forms", label: "Forms", permission: "customers.read" },
      { href: "/admin/plans", label: "Plans", permission: "plans.read" },
    ],
  },
  {
    label: "Platform",
    items: [
      { href: "/admin/operations", label: "Operations", permission: "ops.read" },
      { href: "/admin/ai", label: "AI", permission: "ops.read" },
      { href: "/admin/usage", label: "Usage", permission: "ops.read" },
    ],
  },
  {
    label: "Trust and compliance",
    items: [
      {
        href: "/admin/privacy",
        label: "Privacy requests",
        permission: "privacy.manage",
        badge: "privacy",
      },
      { href: "/admin/messages", label: "Notices", permission: "comms.send" },
      { href: "/admin/staff/review", label: "Access review", permission: "staff.manage" },
      { href: "/admin/audit", label: "Audit trail", permission: "audit.read" },
    ],
  },
  {
    label: "Team",
    items: [{ href: "/admin/staff", label: "Staff", permission: "staff.manage" }],
  },
];

/** Every portal page: signed in as active staff, with a second factor. */
export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const { staff } = await requireStaff();
  const result = await adminCall<PortalCounts>("admin_portal_counts");
  const counts: PortalCounts = result.ok ? result : {};
  const groups: NavGroup[] = NAV.map((g) => ({
    label: g.label,
    items: g.items
      .filter((i) => staff.permissions.includes(i.permission))
      .map((i) => ({
        // Alerts has no page of its own: it opens Operations' alert list.
        href: i.href,
        label: i.label,
        badge: i.badge ? Number(counts[i.badge] ?? 0) : undefined,
        countKey: i.badge,
      })),
  })).filter((g) => g.items.length > 0);
  return (
    <AdminShell
      groups={groups}
      name={staff.displayName}
      role={roleLabel(staff.role)}
      live={process.env.VERCEL_ENV === "production"}
      approvals={Number(counts.approvals ?? 0)}
      signOut={staffSignOutAction}
      refreshCounts={portalCountsAction}
    >
      <RefreshToastProvider>{children}</RefreshToastProvider>
    </AdminShell>
  );
}
