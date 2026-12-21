import { getViewer } from "@/lib/time/viewer-server";
import type { Viewer } from "@/lib/time/viewer";
import { formatDateTime } from "@/lib/time/format";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { currentSession, portalOf } from "@/domains/portal/request";
import {
  STATUS_FILTERS,
  listSubmissions,
  submissionDetail,
  type StatusFilter,
  type SubmissionDetail,
  type SubmissionRow,
} from "@/domains/portal/submissions";
import type { Portal } from "@/domains/portal/portal";
import { PortalSignIn, PortalSignOut } from "@/components/portal/portal-sign-in";
import { cn } from "cn";

/**
 * The respondent portal (P3 spec 31, screens portal-02 and portal-m1):
 * sign in with an emailed code, then everything this email sent to the
 * workspace's portal forms. On the app at /portal/{slug}, and at
 * /portal on a form's own domain. No Haikuform name anywhere when the
 * workspace is white-labelled.
 */
export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const found = await portalOf(slug);
  const name = found?.portal.name ?? "Portal";
  return {
    title: { absolute: name },
    description: found?.portal.welcome ?? "",
    referrer: "no-referrer",
    robots: { index: false, follow: false },
    openGraph: { title: name, siteName: name, images: [] },
    twitter: { card: "summary", title: name },
  };
}

// The app's one date style in the visitor's own zone (round-two retest
// HF-38): "21 Dec 2026", "21 Dec 2026, 6:26 AM".
const dayIn = (viewer: Viewer) => (iso: string) =>
  formatDateTime(iso, { ...viewer, style: "date" });
const momentIn = (viewer: Viewer) => (iso: string) =>
  formatDateTime(iso, { ...viewer, style: "datetime" });

const TONE: Record<string, string> = {
  received: "bg-[#ecebe8]",
  in_review: "bg-[#fff6d6]",
  changes_requested: "bg-[#fdecc8]",
  approved: "bg-[#e3f1dd]",
  rejected: "bg-[#fbe0dc]",
  cancelled: "bg-[#ecebe8]",
};

const FILTER_LABEL: Record<StatusFilter, string> = {
  all: "All",
  in_review: "In review",
  approved: "Approved",
  rejected: "Rejected",
};

function Chip({ status, label }: { status: string; label: string }) {
  return (
    <span
      data-testid="portal-status"
      className={cn(
        "inline-flex shrink-0 items-center rounded-full px-2.5 py-0.5 text-[12px] font-bold text-[#17181c]",
        TONE[status] ?? TONE.received,
      )}
    >
      {label}
    </span>
  );
}

function size(bytes: number | null): string {
  if (!bytes) return "";
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function Shell({
  portal,
  email,
  children,
}: {
  portal: Portal;
  email?: string;
  children: React.ReactNode;
}) {
  const accent =
    portal.accent && /^#[0-9a-fA-F]{6}$/.test(portal.accent) ? portal.accent : null;
  return (
    <main
      className="min-h-dvh bg-[#f6f4f1] text-[#17181c]"
      style={
        accent
          ? ({
              "--primary": accent,
              "--primary-foreground": "#ffffff",
            } as React.CSSProperties)
          : undefined
      }
    >
      <header className="border-b border-[#e4e1dc] bg-white">
        <div className="mx-auto flex max-w-[1080px] items-center gap-3 px-4 py-3">
          {portal.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={portal.logoUrl}
              alt=""
              className="h-9 w-auto max-w-[140px] object-contain"
            />
          ) : (
            <span
              aria-hidden
              className="bg-primary text-primary-foreground grid size-9 place-items-center rounded-[10px] text-[14px] font-bold"
            >
              {portal.initials}
            </span>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-[16px] font-bold" data-testid="portal-name">
              {portal.name}
            </p>
            <p className="text-muted-foreground hidden truncate text-[13px] sm:block">
              {portal.welcome}
            </p>
          </div>
          {email && (
            <div className="flex items-center gap-3 text-[13px]">
              <span className="text-muted-foreground hidden sm:inline">Signed in as</span>
              <span
                className="max-w-[160px] truncate font-medium"
                data-testid="portal-email"
              >
                {email}
              </span>
              <PortalSignOut
                basePath={portal.basePath}
                className="fc-focus rounded-md border border-[#d9d5cf] px-2.5 py-1 font-semibold"
              >
                Sign out
              </PortalSignOut>
            </div>
          )}
        </div>
      </header>
      <div className="mx-auto max-w-[1080px] px-4 py-6">{children}</div>
      <footer className="text-muted-foreground mx-auto flex max-w-[1080px] flex-wrap items-center gap-x-4 gap-y-1 px-4 pb-8 text-[13px]">
        {portal.helpEmail && (
          <span>
            Questions? Email{" "}
            <a
              className="underline underline-offset-2"
              href={`mailto:${portal.helpEmail}`}
            >
              {portal.helpEmail}
            </a>
          </span>
        )}
        {email && (
          <PortalSignOut
            basePath={portal.basePath}
            everywhere
            className="fc-focus underline underline-offset-2"
          >
            Sign out on all devices
          </PortalSignOut>
        )}
      </footer>
    </main>
  );
}

function EditButton({
  portal,
  row,
  label,
}: {
  portal: Portal;
  row: Pick<SubmissionRow, "id">;
  label: string;
}) {
  return (
    <form method="post" action={`${portal.basePath}/edit/${row.id}`}>
      <button
        type="submit"
        className="bg-primary text-primary-foreground fc-focus rounded-md px-3 py-1.5 text-[13px] font-bold"
      >
        {label}
      </button>
    </form>
  );
}

function Row({
  portal,
  row,
  href,
  open,
  viewer,
}: {
  portal: Portal;
  row: SubmissionRow;
  href: string;
  open: boolean;
  viewer: Viewer;
}) {
  const day = dayIn(viewer);
  return (
    <li
      className={cn(
        "rounded-[12px] border bg-white p-3.5",
        open ? "border-[#17181c]" : "border-[#e4e1dc]",
      )}
      data-testid="portal-row"
    >
      <div className="flex items-start gap-2">
        <Link href={href} scroll={false} className="fc-focus min-w-0 flex-1">
          <span className="block truncate font-bold">{row.formTitle}</span>
          <span className="text-muted-foreground block text-[13px]">
            {row.number ? `#${String(row.number).padStart(4, "0")} · ` : ""}sent{" "}
            {day(row.sentAt)}
            {row.documents > 0 &&
              ` · ${row.documents} document${row.documents === 1 ? "" : "s"}`}
          </span>
        </Link>
        <Chip status={row.status} label={row.statusLabel} />
      </div>
      {row.where && <p className="mt-1.5 text-[13px]">{row.where}</p>}
      {row.note && (
        <p className="mt-1.5 rounded-md bg-[#fdf3dd] px-2 py-1 text-[13px]">{row.note}</p>
      )}
      {row.edit.ok && (
        <div className="mt-2 flex items-center justify-between gap-2">
          <span className="text-muted-foreground text-[13px]">
            {row.edit.changesAsked
              ? ""
              : row.edit.until
                ? `You can edit until ${day(row.edit.until)}`
                : "You can edit this"}
          </span>
          <EditButton
            portal={portal}
            row={row}
            label={row.edit.changesAsked ? "Change your answers" : "Edit"}
          />
        </div>
      )}
    </li>
  );
}

function Detail({
  portal,
  d,
  viewer,
}: {
  portal: Portal;
  d: SubmissionDetail;
  viewer: Viewer;
}) {
  const day = dayIn(viewer);
  const stepDate = (position: number) =>
    [...d.history].reverse().find((h) => h.step === position)?.at ?? null;
  return (
    <article
      className="flex flex-col gap-4 rounded-[14px] border border-[#e4e1dc] bg-white p-5"
      data-testid="portal-detail"
    >
      <header className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-[18px] leading-tight font-bold">{d.formTitle}</h2>
          <p className="text-muted-foreground text-[13px]">
            {d.number ? `#${String(d.number).padStart(4, "0")} · ` : ""}sent{" "}
            {momentIn(viewer)(d.sentAt)}
            {d.editedAt && ` · Edited ${day(d.editedAt)}`}
          </p>
        </div>
        <Chip status={d.status} label={d.statusLabel} />
      </header>
      {d.note && (
        <p className="rounded-md bg-[#fdf3dd] px-3 py-2 text-[14px]">{d.note}</p>
      )}

      {d.showAnswers && d.answers.length > 0 && (
        <dl
          className="flex flex-col divide-y divide-[#efede9]"
          data-testid="portal-answers"
        >
          {d.answers.map((a) => (
            <div key={a.questionId} className="py-2.5">
              <dt className="text-muted-foreground text-[13px]">{a.label}</dt>
              <dd className="text-[15px] whitespace-pre-line">
                {a.file ? (
                  <a
                    className="underline underline-offset-2"
                    href={`${portal.basePath}/files/${d.id}/${a.file.id}`}
                  >
                    {a.value}
                  </a>
                ) : (
                  a.value
                )}
                {a.file && (
                  <span className="text-muted-foreground ml-2 text-[13px]">
                    {size(a.file.size)}
                  </span>
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#efede9] pt-3">
        <p className="text-muted-foreground text-[13px]" data-testid="portal-edit-state">
          {d.edit.ok
            ? d.edit.changesAsked
              ? "You were asked to change your answers."
              : d.edit.until
                ? `You can edit until ${day(d.edit.until)}.`
                : "You can edit this."
            : d.edit.why}
          {portal.helpEmail && ` Questions? Email ${portal.helpEmail}`}
        </p>
        {d.edit.ok && (
          <EditButton
            portal={portal}
            row={d}
            label={d.edit.changesAsked ? "Change your answers" : "Edit"}
          />
        )}
      </div>

      {d.steps && (
        <section>
          <h3 className="mb-2 text-[14px] font-bold">Where it stands</h3>
          <ol className="flex flex-col gap-2 text-[14px]" data-testid="portal-timeline">
            <li className="flex justify-between gap-2">
              <span>Sent</span>
              <span className="text-muted-foreground">{day(d.sentAt)}</span>
            </li>
            {d.steps.map((s) => {
              const at = stepDate(s.position);
              return (
                <li key={s.position} className="flex justify-between gap-2">
                  <span>
                    {s.number
                      ? `Step ${s.number} of ${d.steps!.filter((x) => x.number).length}: `
                      : ""}
                    {s.name}
                  </span>
                  <span className="text-muted-foreground">
                    {s.state === "skipped"
                      ? "Skipped"
                      : s.state === "done"
                        ? `Approved${at ? ` ${day(at)}` : ""}`
                        : s.state === "current"
                          ? d.status === "changes_requested"
                            ? "Changes requested"
                            : "In review"
                          : "Not started"}
                  </span>
                </li>
              );
            })}
          </ol>
        </section>
      )}

      {d.documentFiles.length > 0 && (
        <section>
          <h3 className="mb-2 text-[14px] font-bold">
            Documents · {d.documentFiles.length}
          </h3>
          <ul className="flex flex-col gap-2" data-testid="portal-documents">
            {d.documentFiles.map((f) => (
              <li
                key={f.id}
                className="flex items-center justify-between gap-2 rounded-md border border-[#e4e1dc] px-3 py-2 text-[14px]"
              >
                <span className="min-w-0 truncate">
                  {f.name}
                  <span className="text-muted-foreground ml-2 text-[12px]">
                    {size(f.size)}
                  </span>
                </span>
                <a
                  className="fc-focus font-bold underline underline-offset-2"
                  href={`${portal.basePath}/documents/${f.id}`}
                >
                  Download
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
    </article>
  );
}

export default async function PortalPage({ params, searchParams }: Props) {
  const { slug } = await params;
  const query = await searchParams;
  const one = (k: string) =>
    typeof query[k] === "string" ? (query[k] as string) : undefined;
  const found = await portalOf(slug);
  if (!found) notFound();
  const { admin, portal } = found;
  const viewer = await getViewer();
  if (!portal.open) {
    return (
      <Shell portal={portal}>
        <div className="mx-auto max-w-[440px] rounded-[14px] border bg-white p-6 text-center">
          <h1 className="text-[18px] font-bold">This portal is closed.</h1>
          {portal.helpEmail && (
            <p className="text-muted-foreground mt-2 text-[14px]">
              Contact {portal.helpEmail}.
            </p>
          )}
        </div>
      </Shell>
    );
  }
  const session = await currentSession(admin, portal);
  if (!session) {
    return (
      <Shell portal={portal}>
        <div className="mx-auto max-w-[440px] rounded-[14px] border bg-white p-6">
          <p className="text-muted-foreground mb-4 text-[14px] sm:hidden">
            {portal.welcome}
          </p>
          <PortalSignIn
            basePath={portal.basePath}
            sharedComputers={portal.sharedComputers}
          />
        </div>
      </Shell>
    );
  }
  const status = (STATUS_FILTERS as readonly string[]).includes(one("status") ?? "")
    ? (one("status") as StatusFilter)
    : "all";
  const q = one("q")?.slice(0, 80);
  const page = Number(one("page") ?? "1") || 1;
  const openId = one("open");
  const [list, detail] = await Promise.all([
    listSubmissions(admin, portal, session, { status, q, page }),
    openId ? submissionDetail(admin, portal, session, openId) : Promise.resolve(null),
  ]);
  if (openId && !detail) notFound();
  const href = (patch: Record<string, string | number | undefined>) => {
    const params = new URLSearchParams();
    const next = { status, q, page: page > 1 ? page : undefined, open: openId, ...patch };
    for (const [k, v] of Object.entries(next)) {
      if (v !== undefined && v !== "" && !(k === "status" && v === "all"))
        params.set(k, String(v));
    }
    const s = params.toString();
    return s ? `${portal.basePath}?${s}` : portal.basePath;
  };
  const nothing = list.total === 0 && status === "all" && !q;
  return (
    <Shell portal={portal} email={session.email}>
      {nothing ? (
        <div
          className="mx-auto max-w-[520px] rounded-[14px] border bg-white p-6 text-center"
          data-testid="portal-empty"
        >
          <p className="text-[15px]">
            We couldn&apos;t find anything sent from {session.email}. If you used another
            email, sign out and try that one.
          </p>
        </div>
      ) : (
        <div className={cn("grid gap-5", detail && "lg:grid-cols-[minmax(0,1fr)_480px]")}>
          <section className={cn("flex flex-col gap-3", detail && "order-2 lg:order-1")}>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-[18px] font-bold">
                Your submissions{" "}
                <span
                  className="text-muted-foreground font-normal"
                  data-testid="portal-total"
                >
                  {list.total}
                </span>
              </h1>
              <form method="get" action={portal.basePath} className="ml-auto">
                {status !== "all" && <input type="hidden" name="status" value={status} />}
                <input
                  type="search"
                  name="q"
                  defaultValue={q}
                  placeholder="Search forms"
                  aria-label="Search forms"
                  className="h-9 w-[180px] rounded-md border border-[#d9d5cf] bg-white px-2 text-[14px]"
                />
              </form>
            </div>
            <nav className="flex gap-1.5" aria-label="Filter">
              {STATUS_FILTERS.map((f) => (
                <Link
                  key={f}
                  href={href({ status: f, page: undefined, open: undefined })}
                  aria-current={status === f ? "page" : undefined}
                  className={cn(
                    "fc-focus rounded-full border px-3 py-1 text-[13px] font-semibold",
                    status === f
                      ? "border-[#17181c] bg-[#17181c] text-white"
                      : "border-[#d9d5cf] bg-white",
                  )}
                >
                  {FILTER_LABEL[f]}
                </Link>
              ))}
            </nav>
            {list.attention.length > 0 && (
              <div className="flex flex-col gap-2">
                <h2 className="text-[13px] font-bold">
                  Needs your attention · {list.attention.length}
                </h2>
                <ul className="flex flex-col gap-2">
                  {list.attention.map((r) => (
                    <Row
                      viewer={viewer}
                      key={r.id}
                      portal={portal}
                      row={r}
                      href={href({ open: r.id })}
                      open={r.id === openId}
                    />
                  ))}
                </ul>
              </div>
            )}
            <div className="flex flex-col gap-2">
              {list.attention.length > 0 && (
                <h2 className="text-[13px] font-bold">
                  Everything else · {list.rest.length}
                </h2>
              )}
              {list.rest.length === 0 && list.attention.length === 0 ? (
                <p className="text-muted-foreground text-[14px]">Nothing matches.</p>
              ) : (
                <ul className="flex flex-col gap-2">
                  {list.rest.map((r) => (
                    <Row
                      viewer={viewer}
                      key={r.id}
                      portal={portal}
                      row={r}
                      href={href({ open: r.id })}
                      open={r.id === openId}
                    />
                  ))}
                </ul>
              )}
            </div>
            {list.pages > 1 && (
              <nav
                className="flex items-center justify-between text-[14px]"
                aria-label="Pages"
              >
                {page > 1 ? (
                  <Link href={href({ page: page - 1, open: undefined })}>Newer</Link>
                ) : (
                  <span />
                )}
                <span className="text-muted-foreground">
                  Page {page} of {list.pages}
                </span>
                {page < list.pages ? (
                  <Link href={href({ page: page + 1, open: undefined })}>Older</Link>
                ) : (
                  <span />
                )}
              </nav>
            )}
          </section>
          {detail && (
            <div className="order-1 lg:order-2">
              <Link
                href={href({ open: undefined })}
                scroll={false}
                className="text-muted-foreground mb-2 inline-block text-[13px] lg:hidden"
              >
                ← All submissions
              </Link>
              <Detail portal={portal} d={detail} viewer={viewer} />
            </div>
          )}
        </div>
      )}
    </Shell>
  );
}
