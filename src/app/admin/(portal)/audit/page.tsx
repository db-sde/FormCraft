import type { Metadata } from "next";
import Link from "next/link";
import { adminCall, requireStaff } from "@/lib/admin/staff";
import { LocalTime } from "@/components/local-time";

export const metadata: Metadata = { title: "Audit trail" };

type Entry = {
  id: number;
  at: string;
  action: string;
  outcome: string;
  reason: string | null;
  target_type: string | null;
  target_id: string | null;
  staff_id: string | null;
  staff_name: string | null;
  actor_user_id: string | null;
  actor_email: string | null;
  approval_id: string | null;
  ip: string | null;
  details: Record<string, unknown>;
};

const PAGE = 100;
const UUID = /^[0-9a-f-]{36}$/;
const OUTCOMES = ["succeeded", "failed", "denied"] as const;

/** Who an entry is about: the staff member, else the account (a sign-in
 * attempt), else the system (an expiry, a scheduled job). */
function who(e: Entry) {
  if (e.staff_name) return e.staff_name;
  const typed = typeof e.details.email === "string" ? e.details.email : null;
  if (e.actor_email ?? typed) return e.actor_email ?? typed;
  return e.action === "change.expired" ? "System (expired)" : "System";
}

/** The details worth reading, without repeating the reason. */
function detail(e: Entry) {
  const rest: Record<string, unknown> = { ...e.details };
  delete rest.email;
  const parts: string[] = [];
  if (e.reason) parts.push(`“${e.reason}”`);
  if (Object.keys(rest).length) parts.push(JSON.stringify(rest));
  return parts.join(" · ") || "—";
}

export default async function AuditPage({
  searchParams,
}: {
  searchParams: Promise<{
    before?: string;
    action?: string;
    staff?: string;
    outcome?: string;
  }>;
}) {
  await requireStaff("audit.read");
  const params = await searchParams;
  const beforeId =
    params.before && /^\d+$/.test(params.before) ? Number(params.before) : null;
  const action = (params.action ?? "").trim().slice(0, 60);
  const staffId = params.staff && UUID.test(params.staff) ? params.staff : "";
  const outcome = OUTCOMES.find((o) => o === params.outcome) ?? "";
  const [status, trail] = await Promise.all([
    adminCall<{
      first_broken_id: number | null;
      entries: number;
      head_hash: string | null;
    }>("admin_audit_status"),
    adminCall<{ entries: Entry[]; staff: { user_id: string; display_name: string }[] }>(
      "admin_read_audit",
      {
        p_limit: PAGE,
        p_before: beforeId,
        p_action: action || null,
        p_staff: staffId || null,
        p_outcome: outcome || null,
      },
    ),
  ]);
  const entries = trail.ok ? trail.entries : [];
  const staff = trail.ok ? trail.staff : [];
  const filtered = Boolean(action || staffId || outcome);
  const keep = new URLSearchParams({
    ...(action ? { action } : {}),
    ...(staffId ? { staff: staffId } : {}),
    ...(outcome ? { outcome } : {}),
  });
  const field = "border-input bg-field h-9 rounded-sm border-[1.5px] px-2 text-sm";
  return (
    <main className="flex flex-col gap-4">
      <h1 className="font-heading text-2xl font-bold">Audit trail</h1>
      {status.ok && (
        <p
          role="status"
          className={
            status.first_broken_id === null
              ? "rounded-sm border-[1.5px] border-[var(--alert-success-border)] bg-[var(--alert-success-bg)] px-3 py-2 text-sm"
              : "rounded-sm border-[1.5px] border-[var(--alert-error-border)] bg-[var(--alert-error-bg)] px-3 py-2 text-sm"
          }
        >
          {status.first_broken_id === null
            ? `Intact: ${status.entries} entries, each linked to the one before.`
            : `Entry ${status.first_broken_id} was changed after it was written. Tell an owner now.`}{" "}
          {status.head_hash && (
            <span className="text-muted-foreground break-all">
              Latest fingerprint <code>{status.head_hash.slice(0, 16)}…</code>
            </span>
          )}
        </p>
      )}
      <form action="/admin/audit" className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Action contains
          <input
            name="action"
            defaultValue={action}
            maxLength={60}
            placeholder="sign_in, change., staff."
            className={`${field} w-48`}
          />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Who
          <select name="staff" defaultValue={staffId} className={field}>
            <option value="">Anyone</option>
            {staff.map((s) => (
              <option key={s.user_id} value={s.user_id}>
                {s.display_name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold">
          Outcome
          <select name="outcome" defaultValue={outcome} className={field}>
            <option value="">Any</option>
            {OUTCOMES.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          className="fc-focus border-ink h-9 rounded-sm border-[1.5px] px-4 text-sm font-semibold"
        >
          Filter
        </button>
        {filtered && (
          <Link className="h-9 self-end text-sm leading-9 underline" href="/admin/audit">
            Clear
          </Link>
        )}
      </form>
      <div className="border-border rounded-lg border-[1.5px] sm:overflow-x-auto">
        <table className="fc-stack-table w-full text-left text-sm">
          <thead className="bg-background text-muted-foreground text-xs uppercase">
            <tr>
              <th className="px-3 py-2">When</th>
              <th className="px-3 py-2">Who</th>
              <th className="px-3 py-2">Action</th>
              <th className="px-3 py-2">Outcome</th>
              <th className="px-3 py-2">Target</th>
              <th className="px-3 py-2">Reason / detail</th>
              <th className="px-3 py-2">IP</th>
            </tr>
          </thead>
          <tbody>
            {entries.length === 0 && (
              <tr>
                <td colSpan={7} data-label="" className="text-muted-foreground px-3 py-4">
                  {filtered ? "No entries match." : "No entries yet."}
                </td>
              </tr>
            )}
            {entries.map((e) => (
              <tr key={e.id} className="border-border border-t align-top">
                <td data-label="When" className="px-3 py-2 whitespace-nowrap">
                  <LocalTime iso={e.at} />
                </td>
                <td data-label="Who" className="px-3 py-2">
                  {who(e)}
                </td>
                <td data-label="Action" className="px-3 py-2">
                  <code>{e.action}</code>
                </td>
                <td data-label="Outcome" className="px-3 py-2">
                  {e.outcome}
                </td>
                <td data-label="Target" className="px-3 py-2">
                  {e.target_type
                    ? `${e.target_type} ${e.target_id?.slice(0, 8) ?? ""}`
                    : "—"}
                  {e.approval_id && (
                    <div className="text-muted-foreground text-xs">
                      request {e.approval_id.slice(0, 8)}
                    </div>
                  )}
                </td>
                <td
                  data-label="Reason / detail"
                  className="px-3 py-2 [overflow-wrap:anywhere]"
                >
                  {detail(e)}
                </td>
                <td data-label="IP" className="text-muted-foreground px-3 py-2">
                  {e.ip ?? "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex gap-4 text-sm">
        {beforeId !== null && (
          <Link className="underline" href={`/admin/audit${keep.size ? `?${keep}` : ""}`}>
            Newest entries
          </Link>
        )}
        {entries.length === PAGE && (
          <Link
            className="underline"
            href={`/admin/audit?${new URLSearchParams({ ...Object.fromEntries(keep), before: String(entries[PAGE - 1].id) })}`}
          >
            Older entries
          </Link>
        )}
      </div>
    </main>
  );
}
