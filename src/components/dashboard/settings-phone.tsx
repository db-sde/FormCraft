import Link from "next/link";
import { ChevronLeft, ChevronRight, LogOut } from "lucide-react";
import { logOutAction } from "@/app/(auth)/actions";
import { LEGAL } from "@/domains/marketing/legal";
import { cn } from "cn";

/**
 * Settings on a phone (phone fixes P1-9): a list, like a phone's own
 * settings, where each row opens one section on a page of its own.
 * Desktop keeps its tabs.
 */

function initials(name: string): string {
  const parts = name
    .trim()
    .split(/[\s@._-]+/)
    .filter(Boolean);
  return ((parts[0]?.[0] ?? "?") + (parts[1]?.[0] ?? "")).toUpperCase();
}

const ROW =
  "fc-focus hover:bg-hover-wash flex min-h-[52px] items-center gap-3 px-3.5 text-[15px]";

function Row({ href, label, value }: { href: string; label: string; value?: string }) {
  return (
    <li>
      <Link href={href} className={ROW}>
        <span className="flex-1">{label}</span>
        {value && <span className="text-muted-foreground text-[14px]">{value}</span>}
        <ChevronRight
          className="text-muted-foreground size-[18px] shrink-0"
          aria-hidden
        />
      </Link>
    </li>
  );
}

function Group({ label, children }: { label?: string; children: React.ReactNode }) {
  return (
    <section aria-label={label} className="flex flex-col gap-2">
      {label && (
        <h2 className="text-muted-foreground px-1 text-[13px] font-bold">{label}</h2>
      )}
      <ul className="border-border bg-card divide-border flex flex-col divide-y overflow-hidden rounded-[14px] border">
        {children}
      </ul>
    </section>
  );
}

function Bar({
  label,
  used,
  limit,
}: {
  label: string;
  used: number;
  limit: number | null;
}) {
  const percent = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  return (
    <span className="flex flex-col gap-1.5">
      <span className="flex justify-between gap-3 text-[13.5px]">
        <span>{label}</span>
        <b className="tabular-nums">
          {used.toLocaleString()} of{" "}
          {limit === null ? "Unlimited" : limit.toLocaleString()}
        </b>
      </span>
      {limit !== null && (
        <span
          role="meter"
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={limit}
          aria-valuenow={used}
          className="bg-muted block h-2 overflow-hidden rounded-full"
        >
          <span className="bg-indigo block h-full" style={{ width: `${percent}%` }} />
        </span>
      )}
    </span>
  );
}

export function SettingsPhoneList({
  name,
  email,
  plan,
  members,
  domains,
  connections,
  showAdvanced,
  managedBy,
  whiteLabel,
}: {
  /** The agency's team admins (P1 spec 3): on or off, else no row. */
  whiteLabel?: boolean | null;
  /** A client workspace (P1 spec 1): its agency, in place of the plan. */
  managedBy?: string | null;
  name: string;
  email: string;
  plan: {
    name: string;
    free: boolean;
    responses: number;
    responseLimit: number | null;
    members: number;
    memberLimit: number | null;
  };
  members: number;
  domains: number;
  connections: number;
  showAdvanced: boolean;
}) {
  return (
    <div className="flex flex-col gap-5 md:hidden">
      <Link
        href="/settings?tab=account"
        className="fc-focus border-border bg-card hover:bg-hover-wash flex min-h-[72px] items-center gap-3 rounded-[14px] border px-3.5"
      >
        <span
          aria-hidden
          className="bg-indigo grid size-11 shrink-0 place-items-center rounded-full text-[15px] font-bold text-white"
        >
          {initials(name || email)}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-[16px] font-bold">{name || email}</span>
          <span className="text-muted-foreground text-[13px]">
            Name, email and password
          </span>
        </span>
        <ChevronRight
          className="text-muted-foreground size-[18px] shrink-0"
          aria-hidden
        />
      </Link>

      {managedBy ? (
        <Link
          href="/settings?tab=plan"
          className="fc-focus border-border bg-card hover:bg-hover-wash flex min-h-[72px] items-center gap-3 rounded-[14px] border px-4"
        >
          <span className="flex min-w-0 flex-1 flex-col">
            <span className="text-[16px] font-bold">Plan and billing</span>
            <span className="text-muted-foreground text-[13px]">
              Managed by {managedBy}
            </span>
          </span>
          <ChevronRight
            className="text-muted-foreground size-[18px] shrink-0"
            aria-hidden
          />
        </Link>
      ) : (
        <Link
          href="/settings?tab=plan"
          className="fc-focus border-border bg-card hover:bg-hover-wash flex flex-col gap-3 rounded-[14px] border p-4"
        >
          <span className="flex items-baseline justify-between gap-3">
            <span className="text-[16px] font-bold">Plan and billing</span>
            <span className="text-muted-foreground text-[14px]">{plan.name}</span>
          </span>
          <Bar
            label="Responses this month"
            used={plan.responses}
            limit={plan.responseLimit}
          />
          <Bar label="Members" used={plan.members} limit={plan.memberLimit} />
          <span
            className={cn(
              "text-[14px] font-bold",
              plan.free ? "text-primary" : "text-muted-foreground",
            )}
          >
            {plan.free ? "See upgrade options" : "Manage plan and invoices"}
          </span>
        </Link>
      )}

      <Group label="Workspace">
        <Row href="/settings?tab=workspace" label="Workspace name and logo" />
        <Row
          href="/settings?tab=members"
          label="Members"
          value={members <= 1 ? "Just you" : members.toLocaleString()}
        />
        <Row
          href="/settings?tab=domains"
          label="Custom domains"
          value={domains === 0 ? "None" : domains.toLocaleString()}
        />
        {whiteLabel != null && (
          <Row
            href="/settings?tab=white-label"
            label="White-label"
            value={whiteLabel ? "On" : "Off"}
          />
        )}
        <Row href="/settings?tab=email" label="Email sending" />
        <Row href="/settings?tab=portal" label="Respondent portal" />
        <Row
          href="/settings?tab=connections"
          label="Connected apps"
          value={connections === 0 ? "None" : connections.toLocaleString()}
        />
      </Group>

      {showAdvanced && (
        <Group label="Advanced">
          <Row href="/settings?tab=api" label="API keys" />
          <Row href="/settings?tab=security" label="Security and sign-in" />
          <Row href="/settings?tab=audit" label="Audit log" />
        </Group>
      )}

      <Group>
        <li>
          <a href={`mailto:${LEGAL.contactEmail}`} className={ROW}>
            <span className="flex-1">Help and contact</span>
            <ChevronRight
              className="text-muted-foreground size-[18px] shrink-0"
              aria-hidden
            />
          </a>
        </li>
        <li>
          <form action={logOutAction}>
            <button type="submit" className={cn(ROW, "text-primary w-full font-bold")}>
              <LogOut className="size-5" aria-hidden />
              Sign out
            </button>
          </form>
        </li>
      </Group>
    </div>
  );
}

/** A section's page on a phone: back to the list, and its name. */
export function SettingsPhoneBack({ title }: { title: string }) {
  return (
    <div className="-mt-2 flex items-center gap-1 md:hidden">
      <Link
        href="/settings"
        aria-label="Back to settings"
        className="fc-focus hover:bg-hover-wash -ml-2 grid size-11 place-items-center rounded-full"
      >
        <ChevronLeft className="size-[22px]" aria-hidden />
      </Link>
      <h2 className="text-[20px] font-bold">{title}</h2>
    </div>
  );
}
