import type { Metadata } from "next";
import { requestNow } from "@/lib/time/now";
import Link from "next/link";
import { notFound } from "next/navigation";
import { adminCall, requireStaff } from "@/lib/admin/staff";
import { plural } from "@/lib/admin/plural";
import { LocalTime } from "@/components/local-time";
import { PageHead, Pill } from "@/components/admin/ui";
import { CopyText } from "./copy-text";
import {
  CloseForm,
  ErasureForm,
  ExportButton,
  FindButton,
  VerifyForm,
} from "../privacy-forms";
import { TYPE_LABEL } from "../labels";

export const metadata: Metadata = { title: "Privacy request" };

type Scope = {
  responses: number;
  bookings: number;
  account_exists: boolean;
  workspaces: {
    id: string;
    name: string;
    slug: string;
    owner_email?: string | null;
    responses: number;
    bookings: number;
  }[];
};

type Request = {
  id: string;
  type: "access" | "erasure" | "rectification";
  requester_email: string;
  received_at: string;
  due_at: string;
  note: string | null;
  identity_verified_at: string | null;
  identity_note: string | null;
  scope: Scope | null;
  scoped_at: string | null;
  status: "open" | "completed" | "rejected";
  outcome_note: string | null;
  evidence: Record<string, unknown> | null;
  completed_at: string | null;
  created_by_name: string | null;
  handled_by_name: string | null;
  erasure_pending: boolean;
};

/** In the viewer's time zone, like every other time in the portal. */
const when = (iso: string | null) => (iso ? <LocalTime iso={iso} /> : "—");

/** One request, step by step: check identity, find the data, then export,
 * erase (with approval) or close. */
export default async function PrivacyRequestPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireStaff("privacy.manage");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const result = await adminCall<{ request: Request }>("admin_privacy_get", { p_id: id });
  if (!result.ok) notFound();
  const r = result.request;
  const open = r.status === "open";
  const verified = Boolean(r.identity_verified_at);
  // Older searches may lack a field: read them as empty, never crash.
  const scope: Scope | null = r.scope
    ? {
        responses: Number(r.scope.responses ?? 0),
        bookings: Number(r.scope.bookings ?? 0),
        account_exists: Boolean(r.scope.account_exists),
        workspaces: Array.isArray(r.scope.workspaces) ? r.scope.workspaces : [],
      }
    : null;
  const daysLeft = Math.ceil((new Date(r.due_at).getTime() - requestNow()) / 86_400_000);

  return (
    <>
      <PageHead
        crumbs={[
          { href: "/admin/privacy", label: "Privacy requests" },
          { label: r.requester_email },
        ]}
        title={
          <span className="[overflow-wrap:anywhere]">{TYPE_LABEL[r.type] ?? r.type}</span>
        }
        subtitle={
          <span className="flex flex-wrap items-center gap-2">
            <span className="[overflow-wrap:anywhere]">{r.requester_email}</span>
            <Pill
              tone={
                open
                  ? daysLeft < 0
                    ? "bad"
                    : daysLeft <= 7
                      ? "warn"
                      : "info"
                  : r.status === "completed"
                    ? "good"
                    : "neutral"
              }
            >
              {open
                ? daysLeft < 0
                  ? `Overdue by ${plural(-daysLeft, "day")}`
                  : daysLeft === 0
                    ? "Due today"
                    : `${plural(daysLeft, "day")} left`
                : r.status === "completed"
                  ? "Done"
                  : "Refused"}
            </Pill>
          </span>
        }
      />
      <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[max-content_1fr]">
        <dt className="text-muted-foreground">Received</dt>
        <dd>{when(r.received_at)}</dd>
        <dt className="text-muted-foreground">Due</dt>
        <dd>{when(r.due_at)}</dd>
        <dt className="text-muted-foreground">Status</dt>
        <dd>
          {open ? "Open" : r.status === "completed" ? "Done" : "Refused"}
          {/* An element, not a string: "Done on [object Object]" (QA RT2-02). */}
          {r.completed_at && <> on {when(r.completed_at)}</>}
        </dd>
        <dt className="text-muted-foreground">Logged by</dt>
        <dd>{r.created_by_name ?? "—"}</dd>
        {r.note && (
          <>
            <dt className="text-muted-foreground">Note</dt>
            <dd className="whitespace-pre-wrap">{r.note}</dd>
          </>
        )}
        <dt className="text-muted-foreground">Identity</dt>
        <dd>
          {verified ? (
            <>
              Checked {when(r.identity_verified_at)}: {r.identity_note}
            </>
          ) : (
            "Not checked yet"
          )}
        </dd>
      </dl>

      {open && !verified ? (
        <VerifyForm id={r.id} />
      ) : (
        // Step 1 stays in the list once done (or closed), so the steps
        // read 1, 2, 3 rather than starting at "2." (round-two retest).
        <section className="flex flex-col gap-1 rounded-[14px] border border-[#E6E3DD] bg-white p-5 shadow-[0_1px_2px_rgba(23,24,28,.04),0_6px_20px_rgba(23,24,28,.06)]">
          <h2 className="font-semibold">1. Check it&apos;s really them</h2>
          <p className="text-sm text-[#3D4048]">
            {verified ? (
              <>Done {when(r.identity_verified_at)}.</>
            ) : (
              "Not checked: the request was closed first."
            )}
          </p>
        </section>
      )}

      <section className="flex flex-col gap-3 rounded-[14px] border border-[#E6E3DD] bg-white p-5 shadow-[0_1px_2px_rgba(23,24,28,.04),0_6px_20px_rgba(23,24,28,.06)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">2. Where their data is</h2>
          {open && <FindButton id={r.id} again={Boolean(scope)} />}
        </div>
        {!scope ? (
          <p className="text-muted-foreground text-sm">Not searched yet.</p>
        ) : (
          <>
            <p className="text-sm">
              {plural(scope.responses, "response")} and{" "}
              {plural(scope.bookings, "booking")} in{" "}
              {plural(scope.workspaces.length, "workspace")}, searched {when(r.scoped_at)}
              .
              {scope.account_exists &&
                " They also have a Haikuform account: they delete it themselves in Settings, or ask support."}
            </p>
            {scope.workspaces.length > 0 && (
              <ul className="text-sm">
                {scope.workspaces.map((w) => (
                  <li key={w.id} className="flex justify-between gap-2 border-b py-1">
                    <span>
                      <Link className="underline" href={`/admin/customers/${w.id}`}>
                        {w.name}
                      </Link>
                      {w.owner_email && (
                        <span className="text-muted-foreground">
                          {" "}
                          · owner {w.owner_email}
                        </span>
                      )}
                    </span>
                    <span className="text-muted-foreground">
                      {plural(w.responses, "response")} · {plural(w.bookings, "booking")}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-muted-foreground text-sm">
              The workspace owns these responses (it collected them). Tell its owner when
              you act on a request; an erasure also appears in its own audit log.
            </p>
          </>
        )}
      </section>

      {/* The download step is always there for an open access request,
          and says what it waits for (HF-96). */}
      {open && r.type === "access" && (
        <section className="flex flex-col gap-3 rounded-[14px] border border-[#E6E3DD] bg-white p-5 shadow-[0_1px_2px_rgba(23,24,28,.04),0_6px_20px_rgba(23,24,28,.06)]">
          <h2 className="font-semibold">3. Download their data and send it</h2>
          <p className="text-muted-foreground text-sm">
            Every response and booking with their address, as JSON. Downloading it is
            logged. Send it to them, then close the request below.
          </p>
          {verified ? (
            <div>
              <ExportButton id={r.id} email={r.requester_email} />
            </div>
          ) : (
            <p className="text-sm font-semibold">
              Check it&apos;s really them first (step 1); the download opens then.
            </p>
          )}
        </section>
      )}

      {/* Closed, the step still shows, and why there's no download now
          (retest HF-96: it disappeared). */}
      {!open && r.type === "access" && (
        <section className="flex flex-col gap-3 rounded-[14px] border border-[#E6E3DD] bg-white p-5 shadow-[0_1px_2px_rgba(23,24,28,.04),0_6px_20px_rgba(23,24,28,.06)]">
          <h2 className="font-semibold">3. Download their data and send it</h2>
          <p className="text-muted-foreground text-sm">
            This request is closed, so its download is off. If they ask again, log a new
            request.
          </p>
        </section>
      )}

      {open && verified && scope && r.type === "rectification" && (
        // QA AR1-11: corrections are made by whoever collected the data.
        <section className="flex flex-col gap-3 rounded-[14px] border border-[#E6E3DD] bg-white p-5 shadow-[0_1px_2px_rgba(23,24,28,.04),0_6px_20px_rgba(23,24,28,.06)]">
          <h2 className="font-semibold">3. Get it corrected</h2>
          <p className="text-sm">
            Haikuform doesn&apos;t edit a customer&apos;s responses: the workspace that
            collected them corrects them (it owns that data). Send each workspace owner
            listed above the note below with what the person wants changed, and tell the
            person who will make the change. Write what they asked for in the box below
            and it goes into the note. Their own Haikuform account details (name, email)
            they change themselves in Settings.
          </p>
          <CopyText
            label="Copy note for the workspace owner"
            when={r.received_at}
            fill={{
              label: "What they want changed",
              placeholder:
                "For example: their name in the March booking form should be Priya Shah, not Priya Sha.",
            }}
            text={`Hello,

A person who answered one of your Haikuform forms has asked for their data to be corrected (a data protection request, received {when}). Their email: ${r.requester_email}. What they want changed: {fill}

You can edit or delete their responses in Haikuform under the form's Responses. Please make the change and reply to confirm, so we can let them know.

Thank you,
Haikuform support`}
          />
          <p className="text-muted-foreground text-sm">
            When the owners have confirmed, close the request below as done, saying what
            was changed and who made the change.
          </p>
        </section>
      )}

      {open &&
        verified &&
        scope &&
        r.type === "erasure" &&
        (r.erasure_pending ? (
          <p className="text-sm font-semibold">
            Erasure requested. Once someone else approves it on{" "}
            <Link className="underline" href="/admin/approvals">
              Approvals
            </Link>
            , apply it there.
          </p>
        ) : (
          <ErasureForm id={r.id} email={r.requester_email} />
        ))}

      {r.evidence && (
        <section className="flex flex-col gap-2 rounded-[14px] border border-[#E6E3DD] bg-white p-5">
          <h2 className="font-semibold">What was erased</h2>
          <ul className="text-sm">
            {[
              ["Responses", r.evidence.responses],
              ["Files queued for removal", r.evidence.files_queued],
              ["Webhook payloads", r.evidence.webhook_payloads],
              ["Remembered answers", r.evidence.remembered_answers],
              ["Bookings anonymised", r.evidence.bookings_anonymised],
              ["Their other requests closed", r.evidence.other_requests_closed],
            ].map(([label, n]) => (
              <li key={String(label)} className="flex justify-between border-b py-1">
                <span>{String(label)}</span>
                <b>{String(n ?? 0)}</b>
              </li>
            ))}
          </ul>
          <p className="text-muted-foreground text-sm">
            {String(r.evidence.backups ?? "")}
          </p>
        </section>
      )}

      {r.outcome_note && (
        <p className="text-sm">
          <b>Outcome:</b> {r.outcome_note}
        </p>
      )}

      {open && <CloseForm id={r.id} canComplete={r.type !== "erasure"} />}
    </>
  );
}
