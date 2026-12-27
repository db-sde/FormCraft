import Link from "next/link";
import { auditActor, type AuditFilters, type AuditRecord } from "@/domains/audit";
import { AUDIT_GROUPS, auditLabel } from "@/domains/audit/labels";
import { SettingsSection } from "@/components/dashboard/account-settings";
import { LocalTime } from "@/components/local-time";

const field =
  "border-input bg-background h-9 rounded-md border px-2.5 text-[13.5px] outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** Narrow the log: who, which kind of action, which days, and text
 * (P2 spec 13). A plain GET form, so the address can be shared. */
function AuditFilterBar({
  filters,
  people,
}: {
  filters: AuditFilters;
  people: { id: string; name: string }[];
}) {
  const exportHref = `/settings/audit/export.csv?${new URLSearchParams(
    Object.entries({
      person: filters.actorId,
      action: filters.action,
      from: filters.from,
      to: filters.to,
      q: filters.search,
    }).filter((e): e is [string, string] => Boolean(e[1])),
  )}`;
  return (
    <form
      method="get"
      action="/settings"
      role="search"
      aria-label="Filter the audit log"
      className="flex flex-wrap items-end gap-2"
    >
      <input type="hidden" name="tab" value="audit" />
      <label className="flex flex-col gap-1 text-[12.5px] font-medium">
        Person
        <select name="person" defaultValue={filters.actorId ?? ""} className={field}>
          <option value="">Anyone</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-[12.5px] font-medium">
        Action
        <select name="action" defaultValue={filters.action ?? ""} className={field}>
          <option value="">Everything</option>
          {AUDIT_GROUPS.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-[12.5px] font-medium">
        From
        <input type="date" name="from" defaultValue={filters.from} className={field} />
      </label>
      <label className="flex flex-col gap-1 text-[12.5px] font-medium">
        To
        <input type="date" name="to" defaultValue={filters.to} className={field} />
      </label>
      <label className="flex min-w-[160px] flex-1 flex-col gap-1 text-[12.5px] font-medium">
        Search
        <input
          type="search"
          name="q"
          defaultValue={filters.search}
          placeholder="Email, id or reason"
          className={field}
        />
      </label>
      <button
        type="submit"
        className="bg-secondary text-secondary-foreground h-9 rounded-md px-3.5 text-[13.5px] font-semibold"
      >
        Apply
      </button>
      <a
        href={exportHref}
        download
        className="border-ink h-9 rounded-md border px-3.5 text-[13.5px] leading-9 font-semibold"
      >
        Export CSV
      </a>
    </form>
  );
}

const ISO_MOMENT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

/** An entry's details; times read the app's way, not as raw ISO
 * (round-two retest HF-38). */
function details(record: AuditRecord): [string, string][] {
  return Object.entries(record.metadata)
    .filter(([, v]) => v !== null && v !== "")
    .map(([k, v]) => [k.replaceAll("_", " "), String(v)]);
}

function Details({ record }: { record: AuditRecord }) {
  const parts = details(record);
  if (parts.length === 0) return null;
  return (
    <span className="text-muted-foreground block truncate text-[12.5px]">
      {parts.map(([k, v], i) => (
        <span key={k}>
          {i > 0 && " · "}
          {k}: {ISO_MOMENT.test(v) ? <LocalTime iso={v} /> : v}
        </span>
      ))}
    </span>
  );
}

/** Settings → Audit log (P3.14): who did what, newest first. */
export function AuditLog({
  records,
  olderHref,
  supportOnly = false,
  filters = {},
  people = [],
}: {
  records: AuditRecord[];
  olderHref: string | null;
  filters?: AuditFilters;
  /** Members, for the person filter. */
  people?: { id: string; name: string }[];
  /** The plan lacks the full log: only Haikuform support's access is
   * listed, and the panel says so (QA FC15-15). */
  supportOnly?: boolean;
}) {
  return (
    <SettingsSection
      title={supportOnly ? "Support access" : "Audit log"}
      description={
        supportOnly
          ? "Anything Haikuform support does in this workspace, on every plan. Entries can't be edited."
          : "Security and admin activity in this workspace. Only owners and admins can see it; entries can't be edited."
      }
      wide
      last
    >
      {!supportOnly && <AuditFilterBar filters={filters} people={people} />}
      {records.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          {supportOnly
            ? "Haikuform support hasn't accessed this workspace."
            : Object.values(filters).some(Boolean)
              ? "Nothing matches these filters."
              : "Nothing recorded yet."}
        </p>
      ) : (
        <ol className="border-ink bg-card overflow-hidden rounded-lg border text-[13.5px]">
          {records.map((r) => (
            <li
              key={r.id}
              className="border-border grid gap-1 border-b px-3.5 py-2.5 last:border-b-0 sm:grid-cols-[170px_minmax(0,1fr)]"
            >
              <LocalTime
                className="text-muted-foreground text-[12.5px]"
                iso={r.createdAt}
              />
              <span className="min-w-0">
                <b>{auditActor(r)}</b> {auditLabel(r.action).toLowerCase()}
                {/* The chip only when the words don't say it already: not
                    "failed to sign in failed" (round-two retest). */}
                {r.outcome !== "succeeded" &&
                  !auditLabel(r.action).toLowerCase().includes(r.outcome) && (
                    <>
                      {" "}
                      <span className="ml-1 rounded-sm bg-[var(--chip-changes-bg)] px-1.5 py-px text-[11.5px] font-semibold">
                        {r.outcome}
                      </span>
                    </>
                  )}
                {r.reason && (
                  <span className="block text-[12.5px]">Reason: {r.reason}</span>
                )}
                <Details record={r} />
                {(r.ip || r.requestId) && (
                  <span className="text-muted-foreground block truncate font-mono text-[11px]">
                    {[r.ip && `from ${r.ip}`, r.requestId && `request ${r.requestId}`]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                )}
              </span>
            </li>
          ))}
        </ol>
      )}
      {olderHref && (
        <Link
          href={olderHref}
          className="self-start text-sm font-semibold underline underline-offset-2"
        >
          Older entries
        </Link>
      )}
    </SettingsSection>
  );
}
