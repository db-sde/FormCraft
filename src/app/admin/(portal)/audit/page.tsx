import type { Metadata } from "next";
import { requestNow } from "@/lib/time/now";
import Link from "next/link";
import { cookies } from "next/headers";
import { adminCall, requireStaff } from "@/lib/admin/staff";
import { VIEWER_COOKIE, parseViewer } from "@/lib/time/viewer";
import { describe, type AuditEntry } from "@/lib/admin/events";
import { count, plural } from "@/lib/admin/format";
import { AdminTime } from "@/components/admin/admin-time";
import { FilterForm } from "@/components/admin/filter-form";
import { Card, Diff, Empty, PageHead, Pill, inputClass } from "@/components/admin/ui";
import { ExportAudit } from "./export-button";
import { cn } from "cn";

export const metadata: Metadata = { title: "Audit trail" };

const PAGE = 50;
const UUID = /^[0-9a-f-]{36}$/i;
const SINCE: Record<string, { label: string; ms: number }> = {
  "24h": { label: "Last 24 hours", ms: 86_400_000 },
  "7d": { label: "Last 7 days", ms: 7 * 86_400_000 },
  "30d": { label: "Last 30 days", ms: 30 * 86_400_000 },
  "90d": { label: "Last 90 days", ms: 90 * 86_400_000 },
};

type Search = {
  q?: string;
  staff?: string;
  views?: string;
  since?: string;
  workspace?: string;
  before?: string;
};

type Feed = {
  entries: AuditEntry[];
  hidden_views: number | null;
  /** Sign-ins "Changes only" leaves out (AU-2, migration 170). */
  hidden_sign_ins?: number | null;
  staff: { user_id: string; display_name: string }[];
};

function href(base: Search, change: Partial<Search>): string {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...base, ...change })) if (v) params.set(k, v);
  const q = params.toString();
  return q ? `/admin/audit?${q}` : "/admin/audit";
}

/** Audit trail (admin handoff §5.7): every staff view and change, in
 * plain words, grouped by day. Page views are hidden unless asked for. */
export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  await requireStaff("audit.read");
  const sp = await searchParams;
  const viewer = parseViewer((await cookies()).get(VIEWER_COOKIE)?.value) ?? {
    timeZone: "UTC",
    locale: "en-US",
  };
  const q = (sp.q ?? "").trim().slice(0, 120);
  const staffId = sp.staff && UUID.test(sp.staff) ? sp.staff : undefined;
  const workspace = sp.workspace && UUID.test(sp.workspace) ? sp.workspace : undefined;
  const changesOnly = sp.views !== "1";
  const since = sp.since && SINCE[sp.since] ? sp.since : undefined;
  // Rounded to the minute, so the export asks for the same window.
  const sinceIso = since
    ? new Date(
        Math.floor((requestNow() - SINCE[since]!.ms) / 60_000) * 60_000,
      ).toISOString()
    : undefined;
  const before = sp.before && /^\d+$/.test(sp.before) ? Number(sp.before) : null;
  const current: Search = {
    q: q || undefined,
    staff: staffId,
    views: changesOnly ? undefined : "1",
    since,
    workspace,
  };

  const [status, feed] = await Promise.all([
    adminCall<{ first_broken_id: number | null; entries: number }>("admin_audit_status"),
    adminCall<Feed>("admin_audit_feed", {
      p_limit: PAGE,
      p_before: before,
      p_query: q || null,
      p_staff: staffId ?? null,
      p_changes_only: changesOnly,
      p_since: sinceIso ?? null,
      p_workspace: workspace ?? null,
    }),
  ]);
  const entries = feed.ok ? feed.entries : [];
  const staff = feed.ok ? feed.staff : [];
  const workspaceName = workspace
    ? entries.find((e) => e.workspace_id === workspace)?.workspace_name
    : null;

  // Group by the viewer's calendar day.
  const dayKey = (iso: string) =>
    new Date(iso).toLocaleDateString("en-CA", { timeZone: viewer.timeZone });
  const days: { key: string; first: string; items: AuditEntry[] }[] = [];
  for (const e of entries) {
    const key = dayKey(e.at);
    const last = days[days.length - 1];
    if (last && last.key === key) last.items.push(e);
    else days.push({ key, first: e.at, items: [e] });
  }
  const todayKey = dayKey(new Date().toISOString());
  const yesterdayKey = dayKey(new Date(requestNow() - 86_400_000).toISOString());
  const dayTitle = (key: string, iso: string) => {
    const date = new Date(iso).toLocaleDateString("en-GB", {
      weekday: "long",
      day: "numeric",
      month: "long",
      timeZone: viewer.timeZone,
    });
    return key === todayKey
      ? `Today, ${date}`
      : key === yesterdayKey
        ? `Yesterday, ${date}`
        : date;
  };

  return (
    <>
      <PageHead
        crumbs={[{ label: "Trust and compliance" }, { label: "Audit trail" }]}
        title="Audit trail"
        subtitle="Every staff view and change, in plain words."
        actions={
          <>
            {status.ok && (
              <Pill
                tone={status.first_broken_id === null ? "good" : "bad"}
                title={`${count(status.entries)} entries, each linked to the one before`}
              >
                {status.first_broken_id === null
                  ? "Record chain checked: no gaps"
                  : `Entry ${status.first_broken_id} was changed. Tell an owner now.`}
              </Pill>
            )}
            <ExportAudit
              filter={{
                q: q || undefined,
                staff: staffId,
                changesOnly,
                since: sinceIso,
                workspace,
              }}
            />
          </>
        }
      />

      <Card className="overflow-hidden">
        <FilterForm
          action="/admin/audit"
          label="Filter the audit trail"
          className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-[#E6E3DD] p-4"
        >
          {workspace && <input type="hidden" name="workspace" value={workspace} />}
          <label className="sr-only" htmlFor="audit-q">
            Search the audit trail
          </label>
          <input
            id="audit-q"
            name="q"
            type="search"
            defaultValue={q}
            maxLength={120}
            placeholder="Search the audit trail"
            className={`${inputClass} min-w-[220px] flex-1`}
          />
          <label className="flex items-center gap-2 text-[13px] text-[#5E626B]">
            Who
            <select
              name="staff"
              defaultValue={staffId ?? ""}
              className={`${inputClass} w-auto`}
            >
              <option value="">Anyone</option>
              {staff.map((s) => (
                <option key={s.user_id} value={s.user_id}>
                  {s.display_name}
                </option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-2 text-[13px] text-[#5E626B]">
            Type
            <select
              name="views"
              defaultValue={changesOnly ? "" : "1"}
              className={`${inputClass} w-auto`}
            >
              <option value="">Changes only</option>
              <option value="1">Changes, views and sign-ins</option>
            </select>
          </label>
          <label className="flex items-center gap-2 text-[13px] text-[#5E626B]">
            When
            <select
              name="since"
              defaultValue={since ?? ""}
              className={`${inputClass} w-auto`}
            >
              <option value="">Any time</option>
              {Object.entries(SINCE).map(([id, s]) => (
                <option key={id} value={id}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
        </FilterForm>
        {workspace && (
          <div className="flex flex-wrap items-center gap-3 border-b border-[#E6E3DD] px-4 py-2.5 text-sm">
            <span>
              Showing one workspace:{" "}
              <Link
                href={`/admin/customers/${workspace}`}
                className="hk-focus rounded-xs font-bold underline"
              >
                {workspaceName ?? "this workspace"}
              </Link>
            </span>
            <Link
              href={href(current, { workspace: undefined })}
              className="hk-focus rounded-xs underline"
            >
              Show every workspace
            </Link>
          </div>
        )}

        {!feed.ok ? (
          <Empty>Couldn&apos;t load the audit trail. Refresh to try again.</Empty>
        ) : entries.length === 0 ? (
          <Empty>
            {q ? `Nothing matches “${q}”.` : "Nothing recorded for these filters."}
            {changesOnly
              ? " Page views and sign-ins are hidden; choose Changes, views and sign-ins to see them."
              : ""}
          </Empty>
        ) : (
          <div className="flex flex-col">
            {days.map((day) => (
              <section key={day.key} aria-label={dayTitle(day.key, day.first)}>
                <h2 className="sticky top-0 z-[1] border-b border-[#E6E3DD] bg-[#FBFAF8] px-5 py-2 text-[13px] font-bold text-[#3D4048]">
                  {dayTitle(day.key, day.first)}
                </h2>
                <ol className="flex flex-col">
                  {day.items.map((e) => {
                    const d = describe(e);
                    return (
                      <li
                        key={e.id}
                        className={cn(
                          "grid grid-cols-[104px_minmax(0,1fr)_auto] gap-x-4 gap-y-2 border-b border-[#E6E3DD] px-5 py-3.5 last:border-b-0 max-sm:grid-cols-[minmax(0,1fr)_auto]",
                          e.is_view && "bg-[#FBFAF8]",
                        )}
                      >
                        <span className="text-[13px] text-[#5E626B] tabular-nums max-sm:col-span-2">
                          <AdminTime iso={e.at} mode="time" />
                        </span>
                        <div className="flex min-w-0 flex-col gap-2">
                          <p className="text-sm [overflow-wrap:anywhere]">
                            <b className="font-bold">{d.actor}</b>{" "}
                            {d.parts.map((p, i) =>
                              typeof p === "string" ? (
                                <span key={i}>{p}</span>
                              ) : (
                                <Link
                                  key={i}
                                  href={p.href}
                                  className="hk-focus rounded-xs font-medium underline"
                                >
                                  {p.text}
                                </Link>
                              ),
                            )}
                            {e.outcome !== "succeeded" &&
                              e.action !== "staff.session_expired" && (
                                <Pill tone="bad" className="ml-2">
                                  {e.outcome === "denied" ? "Refused" : "Failed"}
                                </Pill>
                              )}
                          </p>
                          {(d.rows.length > 0 || e.reason) && (
                            <Diff
                              rows={[
                                ...d.rows,
                                ...(e.reason
                                  ? [{ label: "Reason", after: e.reason }]
                                  : []),
                              ]}
                              className="max-w-xl rounded-[10px] border border-[#E6E3DD] px-3.5"
                            />
                          )}
                          <details className="text-[13px]">
                            <summary className="hk-focus inline-flex cursor-pointer rounded-xs text-[#5E626B] underline">
                              View raw record
                            </summary>
                            <pre className="mt-2 overflow-x-auto rounded-[10px] bg-[#F4F2EE] p-3 text-xs leading-relaxed [overflow-wrap:anywhere] whitespace-pre-wrap">
                              {JSON.stringify(
                                {
                                  id: e.id,
                                  at: e.at,
                                  action: e.action,
                                  outcome: e.outcome,
                                  target: e.target_type
                                    ? `${e.target_type}:${e.target_id ?? ""}`
                                    : null,
                                  workspace_id: e.workspace_id,
                                  details: e.details,
                                },
                                null,
                                2,
                              )}
                            </pre>
                          </details>
                        </div>
                        <Pill tone={d.type.tone} className="self-start">
                          {d.type.label}
                        </Pill>
                      </li>
                    );
                  })}
                </ol>
              </section>
            ))}
          </div>
        )}
        {feed.ok && (
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#E6E3DD] px-5 py-3 text-[13px] text-[#5E626B]">
            <span>
              {plural(
                entries.length,
                changesOnly ? "change" : "entry",
                changesOnly ? "changes" : "entries",
              )}{" "}
              shown
              {changesOnly && (feed.hidden_views || feed.hidden_sign_ins)
                ? ` · ${[
                    feed.hidden_views ? plural(feed.hidden_views, "page view") : "",
                    feed.hidden_sign_ins ? plural(feed.hidden_sign_ins, "sign-in") : "",
                  ]
                    .filter(Boolean)
                    .join(" and ")} hidden`
                : ""}
            </span>
            <span className="flex gap-2">
              {before !== null && (
                <Link
                  href={href(current, {})}
                  className="hk-focus rounded-xs font-medium text-[#17181C] underline"
                >
                  Back to newest
                </Link>
              )}
              {entries.length === PAGE && (
                <Link
                  href={href(current, {
                    before: String(entries[entries.length - 1]!.id),
                  })}
                  className="hk-focus rounded-xs font-bold text-[#17181C] underline"
                >
                  Show earlier
                </Link>
              )}
            </span>
          </div>
        )}
      </Card>
    </>
  );
}
