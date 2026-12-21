import Link from "next/link";
import { cn } from "cn";
import { cookies } from "next/headers";
import { adminCall, requireStaff } from "@/lib/admin/staff";
import { VIEWER_COOKIE, parseViewer } from "@/lib/time/viewer";
import { count, planName, planTone, plural, usd } from "@/lib/admin/format";
import {
  healthChecks,
  overdueDrillAlert,
  type Alert,
  type OpsHealth,
  type OpsJobs,
} from "@/lib/admin/health";
import {
  actionLabel,
  requestTitle,
  roleLabel,
  type RequestLike,
} from "@/lib/admin/requests";
import { permissionLabel } from "@/lib/admin/permission-labels";
import { AdminTime, ExpiresIn } from "@/components/admin/admin-time";
import { BarChart } from "@/components/admin/bar-chart";
import {
  Banner,
  Card,
  Pill,
  SectionTitle,
  StatTile,
  buttonClass,
  td,
  th,
} from "@/components/admin/ui";
import type { PortalCounts } from "./counts";

type Home = {
  active_7d?: number;
  active_prev_7d?: number;
  workspaces?: number;
  responses_today?: number;
  by_day?: { day: string; count: number }[];
  paying?: number;
  /** Agency clients: not counted as customers (bug list HF-92). */
  client_workspaces?: number;
  subscriptions_new_7d?: number;
  subscriptions_cancelled_7d?: number;
  ai_month_micros?: number;
  ai_daily_ceiling_usd?: number | null;
  signups?: {
    id: string;
    name: string;
    plan_id: string;
    plan_name: string | null;
    created_at: string;
    owner_email: string | null;
  }[];
};

type Pending = RequestLike & {
  id: string;
  mine: boolean;
  can_decide: boolean;
  expires_at: string;
};

function greeting(hour: number) {
  return hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}

/** What each permission opens, for "Your role can't open …". */
const DENIED_PAGE: Record<string, string> = {
  "customers.read": "Customers and Forms",
  "plans.read": "Plans",
  "ops.read": "Operations, AI and Usage",
  "audit.read": "the Audit trail",
  "staff.manage": "Staff",
  "privacy.manage": "Privacy requests",
  "comms.send": "Notices",
  "approvals.decide": "Approvals",
  "responses.read": "a customer's responses",
};

/** Where a health check is explained on Operations (HOME-3). */
const CHECK_LINK: Record<string, { href: string; cta: string }> = {
  backups: { href: "/admin/operations#backups", cta: "See restore drills" },
  jobs: { href: "/admin/operations#jobs", cta: "See scheduled jobs" },
  deliveries: { href: "/admin/operations#failing", cta: "See failing webhooks" },
  ai: { href: "/admin/ai", cta: "Open AI" },
};

/** Home (admin handoff §5.1): one page to start the day. */
export default async function StaffHome({
  searchParams,
}: {
  searchParams: Promise<{ denied?: string }>;
}) {
  const { denied } = await searchParams;
  const { staff } = await requireStaff();
  const can = (p: Parameters<typeof staff.permissions.includes>[0]) =>
    staff.permissions.includes(p);
  const viewer = parseViewer((await cookies()).get(VIEWER_COOKIE)?.value) ?? {
    timeZone: "UTC",
    locale: "en-US",
  };
  const [countsResult, home, pending, health, jobs, alerts] = await Promise.all([
    adminCall<PortalCounts>("admin_portal_counts"),
    adminCall<Home>("admin_home", { p_tz: viewer.timeZone }),
    can("approvals.decide")
      ? adminCall<{ requests: Pending[] }>("admin_list_change_requests", {
          p_status: "pending",
        })
      : null,
    can("ops.read") ? adminCall<OpsHealth>("admin_ops_health") : null,
    can("ops.read") ? adminCall<OpsJobs>("admin_ops_jobs") : null,
    can("ops.read") ? adminCall<{ alerts: Alert[] }>("admin_open_alerts") : null,
  ]);
  // A load that failed says so, with a retry, instead of empty defaults
  // reading as "Nothing needs you" and "Not set up" (round-two retest).
  const failedLoad = [countsResult, home, pending, health, jobs, alerts].some(
    (r) => r !== null && !r.ok && r.code === "error",
  );
  const healthFailed = [health, jobs, alerts].some(
    (r) => r !== null && !r.ok && r.code === "error",
  );
  const counts: PortalCounts = countsResult.ok ? countsResult : {};
  const h: Home = home.ok ? home : {};
  const waiting = pending?.ok
    ? pending.requests.filter((r) => r.can_decide && !r.mine)
    : [];
  // An overdue restore drill counts as Operations counts it (round-two
  // retest: Home said nothing while Operations raised it).
  const openAlerts = [
    ...(counts.drill_overdue && counts.drill_due
      ? [overdueDrillAlert(counts.drill_due)]
      : []),
    ...(alerts?.ok ? alerts.alerts.filter((a) => a.severity !== "info") : []),
  ];
  const checks = can("ops.read")
    ? healthChecks(health?.ok ? health : null, jobs?.ok ? jobs : null, openAlerts)
    : [];
  const degraded = checks.filter((c) => c.degraded);

  const now = new Date();
  const hour = Number(
    now.toLocaleString("en-US", {
      hour: "numeric",
      hour12: false,
      timeZone: viewer.timeZone,
    }),
  );
  const today = now.toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: viewer.timeZone,
  });
  const firstName = staff.displayName.split(/\s+/)[0];

  const cards: {
    key: string;
    pill: string;
    tone: "warn" | "bad" | "info" | "neutral";
    body: React.ReactNode;
    href: string;
    cta: string;
  }[] = [];
  if (waiting.length > 0) {
    const kinds = [...new Set(waiting.map((r) => actionLabel(r.action).toLowerCase()))];
    const nearest = waiting.reduce((a, b) => (a.expires_at < b.expires_at ? a : b));
    cards.push({
      key: "approvals",
      pill: plural(waiting.length, "approval") + " waiting",
      tone: "warn",
      body: (
        <>
          {waiting.length === 1
            ? requestTitle(waiting[0]!)
            : `${kinds.slice(0, 2).join(" and ")}${kinds.length > 2 ? " and more" : ""}`}
          . The first one: <ExpiresIn iso={nearest.expires_at} />.
        </>
      ),
      href: "/admin/approvals",
      cta: "Review",
    });
  }
  if (openAlerts.length > 0) {
    cards.push({
      key: "alerts",
      pill: plural(openAlerts.length, "alert") + " open",
      tone: "bad",
      body: openAlerts[0]!.message,
      href: "/admin/operations#alerts",
      cta: "Check alerts",
    });
  }
  if (counts.privacy && counts.privacy_oldest) {
    const days = Math.floor(
      (now.getTime() - new Date(counts.privacy_oldest).getTime()) / 86_400_000,
    );
    cards.push({
      key: "privacy",
      pill: plural(counts.privacy, "privacy request"),
      tone: "info",
      body: `The oldest is ${days === 0 ? "from today" : plural(days, "day") + " old"}. Each is due within 30 days.`,
      href: "/admin/privacy",
      cta: "Open requests",
    });
  }
  for (const c of degraded.slice(0, Math.max(0, 4 - cards.length))) {
    cards.push({
      key: c.key,
      pill: `${c.label}: ${c.state.toLowerCase()}`,
      tone: "neutral",
      body: c.detail,
      href: CHECK_LINK[c.key]?.href ?? "/admin/operations",
      cta: CHECK_LINK[c.key]?.cta ?? "See operations",
    });
  }
  const need = cards.length;
  const soleOwner = staff.role === "owner" && counts.owners === 1;
  const active = h.active_7d ?? 0;
  const prev = h.active_prev_7d ?? 0;
  const change = prev ? ((active - prev) / prev) * 100 : null;
  const byDay = (h.by_day ?? []).map((d) => ({ day: d.day, value: d.count }));
  const last = byDay.at(-1)?.value ?? 0;

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <h1 className="text-[32px] leading-tight font-bold tracking-[-0.02em] max-sm:text-[26px]">
            {greeting(hour)}, {firstName}
          </h1>
          <p className="text-[15px] text-[#5E626B]">
            {today} ·{" "}
            {failedLoad && need === 0
              ? "Some of today's checks didn't load"
              : need === 0
                ? "Nothing needs you right now"
                : `${plural(need, "thing")} ${need === 1 ? "needs" : "need"} you today`}
          </p>
        </div>
        {waiting.length > 0 && (
          <Link href="/admin/approvals" className={buttonClass("primary")}>
            Review approvals
          </Link>
        )}
      </div>

      {/* Every refusal says why, whatever the permission (Billing's
          refused page had no note). */}
      {denied && (
        <Banner tone="bad" title="That page isn't open to you.">
          Your role ({roleLabel(staff.role)}) can&apos;t open{" "}
          {DENIED_PAGE[denied] ?? "that page"}
          {DENIED_PAGE[denied] ? "" : ` (it needs “${permissionLabel(denied)}”)`}. Ask an
          owner to change your role if you need it.
        </Banner>
      )}

      {failedLoad && (
        <Banner
          tone="bad"
          title="Some of this page didn't load."
          // Loads the page again (dynamic, so every check runs again).
          action={
            <Link href="/admin" prefetch={false}>
              Retry
            </Link>
          }
        >
          What&apos;s shown may be missing items. Nothing has changed on the service
          because of this.
        </Banner>
      )}

      {soleOwner && (
        <Banner
          title="You're the only owner."
          action={
            can("staff.manage") ? <Link href="/admin/staff">Add owner</Link> : undefined
          }
        >
          If you lose your authenticator, nobody can restore your access. Add a second
          owner.
        </Banner>
      )}

      <section aria-labelledby="attention" className="flex flex-col gap-3">
        <SectionTitle id="attention">Needs your attention</SectionTitle>
        {cards.length === 0 ? (
          <Card className="p-5 text-sm text-[#3D4048]">
            {failedLoad
              ? "Couldn't check what needs you. Retry above."
              : "Nothing needs you right now."}
          </Card>
        ) : (
          // As many columns as cards (up to four), so one card fills the
          // row rather than leaving it mostly empty (phone fixes P2-10).
          <div
            className={cn(
              "grid gap-4",
              cards.length >= 2 && "sm:grid-cols-2",
              cards.length === 3 && "xl:grid-cols-3",
              cards.length >= 4 && "xl:grid-cols-4",
            )}
          >
            {cards.map((c) => (
              <Card key={c.key} className="flex flex-col items-start gap-3 p-5">
                <Pill tone={c.tone}>{c.pill}</Pill>
                <p className="text-sm leading-relaxed text-[#17181C]">{c.body}</p>
                <Link href={c.href} className={`${buttonClass()} mt-auto`}>
                  {c.cta}
                </Link>
              </Card>
            ))}
          </div>
        )}
      </section>

      {can("ops.read") && home.ok && (
        <section aria-labelledby="week" className="flex flex-col gap-3">
          <SectionTitle id="week">This week</SectionTitle>
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
            <StatTile
              label="Active workspaces"
              value={count(active)}
              sub={
                change === null
                  ? `Of ${count(h.workspaces)} in all`
                  : `${change >= 0 ? "Up" : "Down"} ${Math.round(Math.abs(change))}% on last week`
              }
              subTone={change !== null && change >= 0 ? "good" : "muted"}
            />
            <StatTile
              label="Responses today"
              value={count(h.responses_today)}
              sub="Completed, previews left out"
            />
            <StatTile
              label="Paying customers"
              value={count(h.paying)}
              sub={`${count(h.subscriptions_new_7d)} new, ${count(h.subscriptions_cancelled_7d)} cancelled this week${h.client_workspaces ? `. Plus ${count(h.client_workspaces)} agency client workspaces, paid for by their agency` : ""}`}
            />
            <StatTile
              label={`AI spend, ${now.toLocaleDateString("en-GB", { month: "long", timeZone: "UTC" })}`}
              value={usd((h.ai_month_micros ?? 0) / 1_000_000, 2)}
              sub={
                h.ai_daily_ceiling_usd
                  ? `Capped at ${usd(Number(h.ai_daily_ceiling_usd))} a day`
                  : "No daily cap set"
              }
            />
          </div>
        </section>
      )}

      {can("ops.read") && (
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_360px]">
          {home.ok && byDay.length > 0 && (
            <Card
              as="section"
              aria-labelledby="per-day"
              className="flex flex-col gap-3 p-5"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <SectionTitle id="per-day" className="text-base">
                  Responses per day
                </SectionTitle>
                <span className="text-[13px] text-[#5E626B]">
                  {new Date(`${byDay[0]!.day}T12:00:00Z`).toLocaleDateString("en-GB", {
                    day: "numeric",
                    month: "short",
                    timeZone: "UTC",
                  })}{" "}
                  to{" "}
                  {new Date(`${byDay.at(-1)!.day}T12:00:00Z`).toLocaleDateString(
                    "en-GB",
                    { day: "numeric", month: "short", timeZone: "UTC" },
                  )}
                </span>
              </div>
              <BarChart
                data={byDay}
                units={["response", "responses"]}
                label={`Completed responses per day for the last 14 days. Today so far: ${count(last)}.`}
              />
            </Card>
          )}
          <Card as="section" aria-labelledby="health" className="flex flex-col p-5">
            <SectionTitle id="health" className="mb-2 text-base">
              System health
            </SectionTitle>
            {healthFailed && (
              <p className="pb-2 text-sm text-[#B42318]">
                Couldn&apos;t load the checks, so these may be wrong.{" "}
                <Link href="/admin" prefetch={false} className="font-bold underline">
                  Retry
                </Link>
              </p>
            )}
            <ul className="flex flex-col">
              {checks.map((c) => (
                <li
                  key={c.key}
                  className="flex items-center justify-between gap-3 border-b border-[#E6E3DD] py-2.5 text-sm last:border-b-0"
                  title={c.detail}
                >
                  <span>{c.label}</span>
                  <Pill tone={c.tone}>{c.state}</Pill>
                </li>
              ))}
            </ul>
            <Link
              href="/admin/operations"
              className="hk-focus mt-3 self-start rounded-xs text-sm font-bold underline"
            >
              Open operations
            </Link>
          </Card>
        </div>
      )}

      {can("customers.read") && (h.signups?.length ?? 0) > 0 && (
        <Card as="section" aria-labelledby="signups" className="overflow-hidden">
          <div className="flex items-baseline justify-between px-5 pt-5 pb-2">
            <SectionTitle id="signups" className="text-base">
              Recent sign-ups
            </SectionTitle>
            <Link
              href="/admin/customers"
              className="hk-focus rounded-xs text-sm font-bold underline"
            >
              All customers
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className={th}>Workspace</th>
                  <th className={th}>Plan</th>
                  <th className={th}>Signed up</th>
                </tr>
              </thead>
              <tbody>
                {h.signups!.map((s) => (
                  <tr key={s.id}>
                    <td className={td}>
                      <Link
                        href={`/admin/customers/${s.id}`}
                        className="hk-focus rounded-xs font-bold underline"
                      >
                        {s.name}
                      </Link>
                      <div className="text-xs text-[#5E626B]">
                        {s.owner_email ?? "No owner"}
                      </div>
                    </td>
                    <td className={td}>
                      <Pill tone={planTone(s.plan_id)}>
                        {planName(s.plan_id, s.plan_name)}
                      </Pill>
                    </td>
                    <td className={td}>
                      <AdminTime iso={s.created_at} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      <p className="text-[13px] text-[#5E626B]">
        Everything you do here is recorded in the audit trail, including what you look at.
        Risky changes wait in Approvals for a second person.
      </p>
    </>
  );
}
